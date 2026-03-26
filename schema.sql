-- ============================================================
--  DATABASE SCHEMA — Client Interaction Log (CIL)
--  Versi     : 1.0
--  Deskripsi : Skema relasional untuk menyimpan semua data
--              input dari aplikasi Client Interaction Log.
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- 1. COMPANIES  (Master data perusahaan pelanggan)
-- ────────────────────────────────────────────────────────────
CREATE TABLE companies (
    id          SERIAL          PRIMARY KEY,
    name        VARCHAR(255)    NOT NULL UNIQUE,
    created_at  TIMESTAMP       NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP       NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────
-- 2. SALESPEOPLE  (Master data tim sales)
-- ────────────────────────────────────────────────────────────
CREATE TABLE salespeople (
    id          SERIAL          PRIMARY KEY,
    name        VARCHAR(255)    NOT NULL UNIQUE,
    created_at  TIMESTAMP       NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMP       NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────
-- 3. COMMUNICATION_RECORDS  (Log komunikasi utama)
--    Satu baris = satu sesi komunikasi dengan satu perusahaan.
-- ────────────────────────────────────────────────────────────
CREATE TABLE communication_records (
    id                  VARCHAR(20)     PRIMARY KEY,           -- pakai timestamp string (misal "1712345678901")
    company_id          INT             NOT NULL REFERENCES companies(id)   ON DELETE RESTRICT,
    sales_rep_id        INT             NOT NULL REFERENCES salespeople(id) ON DELETE RESTRICT,
    contact_person      VARCHAR(255)    NOT NULL,              -- nama kontak di perusahaan klien
    channel             VARCHAR(30)     NOT NULL               -- 'whatsapp' | 'offline' | 'phone' | 'zoom'
                        CHECK (channel IN ('whatsapp','offline','phone','zoom')),
    comm_date           DATE            NOT NULL,
    comm_time           TIME,
    location            VARCHAR(255),                          -- hanya diisi jika channel = 'offline'
    urgent_follow_up    BOOLEAN         NOT NULL DEFAULT FALSE,
    follow_up_note      TEXT,
    follow_up_deadline  DATE,
    created_at          TIMESTAMP       NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP       NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────
-- 4. COMM_PARTICIPANTS  (Daftar peserta/attendee per komunikasi)
--    Relasi N ke 1 dengan communication_records.
-- ────────────────────────────────────────────────────────────
CREATE TABLE comm_participants (
    id              SERIAL          PRIMARY KEY,
    comm_record_id  VARCHAR(20)     NOT NULL REFERENCES communication_records(id) ON DELETE CASCADE,
    participant_name VARCHAR(255)   NOT NULL,
    sort_order      SMALLINT        NOT NULL DEFAULT 0
);

-- ────────────────────────────────────────────────────────────
-- 5. COMM_DISCUSSIONS  (Topik diskusi per komunikasi)
--    Setiap komunikasi bisa punya banyak topik diskusi.
-- ────────────────────────────────────────────────────────────
CREATE TABLE comm_discussions (
    id              SERIAL          PRIMARY KEY,
    comm_record_id  VARCHAR(20)     NOT NULL REFERENCES communication_records(id) ON DELETE CASCADE,
    topic           VARCHAR(500),                              -- judul topik diskusi
    sort_order      SMALLINT        NOT NULL DEFAULT 0
);

-- ────────────────────────────────────────────────────────────
-- 6. DISCUSSION_POINTS  (Poin-poin detail per topik diskusi)
--    Setiap topik bisa punya banyak bullet points.
-- ────────────────────────────────────────────────────────────
CREATE TABLE discussion_points (
    id              SERIAL          PRIMARY KEY,
    discussion_id   INT             NOT NULL REFERENCES comm_discussions(id) ON DELETE CASCADE,
    point_text      TEXT            NOT NULL,
    sort_order      SMALLINT        NOT NULL DEFAULT 0
);

-- ────────────────────────────────────────────────────────────
-- 7. COMPLAINTS  (Log keluhan / complaint pelanggan)
-- ────────────────────────────────────────────────────────────
CREATE TABLE complaints (
    id              VARCHAR(20)     PRIMARY KEY,               -- timestamp string
    company_id      INT             NOT NULL REFERENCES companies(id)   ON DELETE RESTRICT,
    assigned_to_id  INT             NOT NULL REFERENCES salespeople(id) ON DELETE RESTRICT,
    contact_person  VARCHAR(255)    NOT NULL,
    priority        VARCHAR(20)     NOT NULL DEFAULT 'medium'
                    CHECK (priority IN ('critical','high','medium','low')),
    status          VARCHAR(20)     NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open','in_progress','resolved')),
    detail          TEXT            NOT NULL,
    date_in         DATE            NOT NULL,
    time_in         TIME,
    next_follow_up  DATE,
    created_at      TIMESTAMP       NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP       NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────
-- 8. COMPLAINT_RESPONSES  (Riwayat respon/tindak lanjut complaint)
--    Timeline internal untuk setiap complaint.
-- ────────────────────────────────────────────────────────────
CREATE TABLE complaint_responses (
    id              VARCHAR(20)     PRIMARY KEY,               -- timestamp string
    complaint_id    VARCHAR(20)     NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    responded_by_id INT             NOT NULL REFERENCES salespeople(id) ON DELETE RESTRICT,
    response_date   DATE            NOT NULL,
    response_time   TIME,
    note            TEXT            NOT NULL,
    created_at      TIMESTAMP       NOT NULL DEFAULT NOW()
);

-- ============================================================
--  INDEXES  — untuk performa query yang sering dipakai
-- ============================================================

-- Cari record berdasarkan perusahaan (paling sering dipakai)
CREATE INDEX idx_comm_records_company    ON communication_records(company_id);
-- Cari follow-up yang urgent & belum lewat deadline
CREATE INDEX idx_comm_records_followup   ON communication_records(urgent_follow_up, follow_up_deadline);
-- Filter komunikasi berdasarkan tanggal
CREATE INDEX idx_comm_records_date       ON communication_records(comm_date DESC);
-- Cari complaint berdasarkan perusahaan
CREATE INDEX idx_complaints_company      ON complaints(company_id);
-- Filter complaint by status (open / in_progress)
CREATE INDEX idx_complaints_status       ON complaints(status);
-- Urut complaint berdasarkan tanggal masuk
CREATE INDEX idx_complaints_date_in      ON complaints(date_in DESC);
-- Cari respon per complaint
CREATE INDEX idx_complaint_resp_comp     ON complaint_responses(complaint_id);

-- ============================================================
--  VIEWS  — ringkasan data yang sering ditampilkan di UI
-- ============================================================

-- Statistik ringkas per perusahaan
CREATE VIEW v_company_summary AS
SELECT
    c.id                                            AS company_id,
    c.name                                          AS company_name,
    COUNT(DISTINCT cr.id)                           AS total_communications,
    MAX(cr.comm_date)                               AS last_comm_date,
    SUM(CASE WHEN cr.urgent_follow_up THEN 1 ELSE 0 END)  AS pending_followups,
    COUNT(DISTINCT cpl.id)                          AS total_complaints,
    SUM(CASE WHEN cpl.status != 'resolved' THEN 1 ELSE 0 END) AS open_complaints
FROM companies c
LEFT JOIN communication_records cr  ON cr.company_id = c.id
LEFT JOIN complaints cpl            ON cpl.company_id = c.id
GROUP BY c.id, c.name;

-- Semua follow-up yang masih pending (untuk tab Follow-Up di UI)
CREATE VIEW v_pending_followups AS
SELECT
    cr.id,
    c.name          AS company_name,
    sp.name         AS sales_rep,
    cr.contact_person,
    cr.channel,
    cr.comm_date,
    cr.follow_up_note,
    cr.follow_up_deadline,
    (cr.follow_up_deadline - CURRENT_DATE) AS days_until_deadline
FROM communication_records cr
JOIN companies   c  ON c.id  = cr.company_id
JOIN salespeople sp ON sp.id = cr.sales_rep_id
WHERE cr.urgent_follow_up = TRUE
ORDER BY cr.follow_up_deadline ASC NULLS LAST;

-- Semua complaint yang belum selesai
CREATE VIEW v_open_complaints AS
SELECT
    cpl.id,
    c.name          AS company_name,
    sp.name         AS assigned_to,
    cpl.contact_person,
    cpl.priority,
    cpl.status,
    cpl.detail,
    cpl.date_in,
    cpl.next_follow_up,
    COUNT(resp.id)  AS response_count,
    MAX(resp.response_date) AS last_response_date
FROM complaints cpl
JOIN companies   c  ON c.id  = cpl.company_id
JOIN salespeople sp ON sp.id = cpl.assigned_to_id
LEFT JOIN complaint_responses resp ON resp.complaint_id = cpl.id
WHERE cpl.status != 'resolved'
GROUP BY cpl.id, c.name, sp.name, cpl.contact_person, cpl.priority,
         cpl.status, cpl.detail, cpl.date_in, cpl.next_follow_up
ORDER BY
    CASE cpl.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
    cpl.date_in DESC;

-- ============================================================
--  CONTOH DATA AWAL (SEED)
-- ============================================================

INSERT INTO companies (name) VALUES
    ('Berkat Jaya Mandiri'),
    ('Bilah Baja Makmur Abadi'),
    ('Bukit Jaya Perkasa'),
    ('Hanwa Indonesia'),
    ('Kapuk Molek'),
    ('Karyawaja Eka Mulia'),
    ('Lautan Metal Indonesia'),
    ('Mlion Indonesia'),
    ('Nusa Indah Metalindo'),
    ('Samudra Baja Dunia'),
    ('Sapta Sumber Lancar');

INSERT INTO salespeople (name) VALUES
    ('Angely S'),
    ('Anne'),
    ('David A.N'),
    ('Hendra S'),
    ('Irma'),
    ('Jeri K'),
    ('Jordan'),
    ('Luzya');

-- ============================================================
--  CATATAN DESAIN
-- ============================================================
--
--  TABEL UTAMA & RELASINYA:
--
--    companies
--      │
--      ├─── communication_records  (1 company → banyak record)
--      │         │
--      │         ├─── comm_participants   (1 record → banyak peserta)
--      │         │
--      │         └─── comm_discussions   (1 record → banyak topik)
--      │                   │
--      │                   └─── discussion_points  (1 topik → banyak poin)
--      │
--      └─── complaints  (1 company → banyak complaint)
--                │
--                └─── complaint_responses  (1 complaint → banyak respon)
--
--    salespeople
--      ├─── communication_records.sales_rep_id
--      ├─── complaints.assigned_to_id
--      └─── complaint_responses.responded_by_id
--
--  PILIHAN ID:
--    - companies & salespeople menggunakan SERIAL (auto-increment integer)
--    - Tabel transaksional (comm_records, complaints, responses) menggunakan
--      VARCHAR(20) yang diisi dengan timestamp JS (Date.now().toString())
--      agar mudah dimigrasi dari data in-browser yang sudah ada.
--
--  NORMALISASI:
--    - Participants, discussions, dan discussion_points dipisah ke tabel
--      sendiri (1NF) alih-alih disimpan sebagai JSON/array dalam satu kolom.
--    - Ini memudahkan pencarian ("cari semua komunikasi yang membahas topik X")
--      dan query analitik.
--
--  MIGRASI DARI BROWSER:
--    Karena aplikasi asal menyimpan data di memori JS (array), untuk migrasi
--    ke database ini, data perlu di-export via fitur Excel/JSON terlebih dulu,
--    lalu di-import dengan script ETL yang memetakan struktur JSON ke tabel ini.
--
-- ============================================================

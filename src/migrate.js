'use strict';
require('dotenv').config();
const db = require('../config/db');

async function migrate() {
  const client = await db.connect();
  console.log('🔗 Connected to database...');

  try {
    await client.query('BEGIN');

    // ── 1. TABLES ─────────────────────────────────────────────

    await client.query(`
      CREATE TABLE IF NOT EXISTS companies (
        id         SERIAL       PRIMARY KEY,
        name       VARCHAR(255) NOT NULL UNIQUE,
        created_at TIMESTAMP    NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP    NOT NULL DEFAULT NOW()
      )
    `);
    console.log('✅ Table: companies');

    await client.query(`
      CREATE TABLE IF NOT EXISTS salespeople (
        id         SERIAL       PRIMARY KEY,
        name       VARCHAR(255) NOT NULL UNIQUE,
        created_at TIMESTAMP    NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP    NOT NULL DEFAULT NOW()
      )
    `);
    console.log('✅ Table: salespeople');

    await client.query(`
      CREATE TABLE IF NOT EXISTS communication_records (
        id                 VARCHAR(20)  PRIMARY KEY,
        company_id         INT          NOT NULL REFERENCES companies(id)   ON DELETE RESTRICT,
        sales_rep_id       INT          NOT NULL REFERENCES salespeople(id) ON DELETE RESTRICT,
        contact_person     VARCHAR(255) NOT NULL,
        channel            VARCHAR(30)  NOT NULL CHECK (channel IN ('whatsapp','offline','phone','zoom')),
        comm_date          DATE         NOT NULL,
        comm_time          TIME,
        location           VARCHAR(255),
        urgent_follow_up   BOOLEAN      NOT NULL DEFAULT FALSE,
        follow_up_note     TEXT,
        follow_up_deadline DATE,
        created_at         TIMESTAMP    NOT NULL DEFAULT NOW(),
        updated_at         TIMESTAMP    NOT NULL DEFAULT NOW()
      )
    `);
    console.log('✅ Table: communication_records');

    await client.query(`
      CREATE TABLE IF NOT EXISTS comm_participants (
        id               SERIAL       PRIMARY KEY,
        comm_record_id   VARCHAR(20)  NOT NULL REFERENCES communication_records(id) ON DELETE CASCADE,
        participant_name VARCHAR(255) NOT NULL,
        sort_order       SMALLINT     NOT NULL DEFAULT 0
      )
    `);
    console.log('✅ Table: comm_participants');

    await client.query(`
      CREATE TABLE IF NOT EXISTS comm_discussions (
        id             SERIAL      PRIMARY KEY,
        comm_record_id VARCHAR(20) NOT NULL REFERENCES communication_records(id) ON DELETE CASCADE,
        topic          VARCHAR(500),
        sort_order     SMALLINT    NOT NULL DEFAULT 0
      )
    `);
    console.log('✅ Table: comm_discussions');

    await client.query(`
      CREATE TABLE IF NOT EXISTS discussion_points (
        id            SERIAL   PRIMARY KEY,
        discussion_id INT      NOT NULL REFERENCES comm_discussions(id) ON DELETE CASCADE,
        point_text    TEXT     NOT NULL,
        sort_order    SMALLINT NOT NULL DEFAULT 0
      )
    `);
    console.log('✅ Table: discussion_points');

    await client.query(`
      CREATE TABLE IF NOT EXISTS complaints (
        id             VARCHAR(20)  PRIMARY KEY,
        company_id     INT          NOT NULL REFERENCES companies(id)   ON DELETE RESTRICT,
        assigned_to_id INT          NOT NULL REFERENCES salespeople(id) ON DELETE RESTRICT,
        contact_person VARCHAR(255) NOT NULL,
        priority       VARCHAR(20)  NOT NULL DEFAULT 'medium' CHECK (priority IN ('critical','high','medium','low')),
        status         VARCHAR(20)  NOT NULL DEFAULT 'open'   CHECK (status   IN ('open','in_progress','resolved')),
        detail         TEXT         NOT NULL,
        date_in        DATE         NOT NULL,
        time_in        TIME,
        next_follow_up DATE,
        created_at     TIMESTAMP    NOT NULL DEFAULT NOW(),
        updated_at     TIMESTAMP    NOT NULL DEFAULT NOW()
      )
    `);
    console.log('✅ Table: complaints');

    await client.query(`
      CREATE TABLE IF NOT EXISTS complaint_responses (
        id              VARCHAR(20) PRIMARY KEY,
        complaint_id    VARCHAR(20) NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
        responded_by_id INT         NOT NULL REFERENCES salespeople(id) ON DELETE RESTRICT,
        response_date   DATE        NOT NULL,
        response_time   TIME,
        note            TEXT        NOT NULL,
        created_at      TIMESTAMP   NOT NULL DEFAULT NOW()
      )
    `);
    console.log('✅ Table: complaint_responses');

    // ── 2. INDEXES ────────────────────────────────────────────

    const indexes = [
      ['idx_comm_records_company',  'communication_records(company_id)'],
      ['idx_comm_records_followup', 'communication_records(urgent_follow_up, follow_up_deadline)'],
      ['idx_comm_records_date',     'communication_records(comm_date DESC)'],
      ['idx_complaints_company',    'complaints(company_id)'],
      ['idx_complaints_status',     'complaints(status)'],
      ['idx_complaints_date_in',    'complaints(date_in DESC)'],
      ['idx_complaint_resp_comp',   'complaint_responses(complaint_id)'],
    ];

    for (const [name, def] of indexes) {
      await client.query(`CREATE INDEX IF NOT EXISTS ${name} ON ${def}`);
    }
    console.log('✅ Indexes created');

    // ── 3. SEED: Companies ────────────────────────────────────

    const companies = [
      'Berkat Jaya Mandiri',
      'Bilah Baja Makmur Abadi',
      'Bukit Jaya Perkasa',
      'Hanwa Indonesia',
      'Kapuk Molek',
      'Karyawaja Eka Mulia',
      'Lautan Metal Indonesia',
      'Mlion Indonesia',
      'Nusa Indah Metalindo',
      'Samudra Baja Dunia',
      'Sapta Sumber Lancar',
    ];

    for (const name of companies) {
      await client.query(
        'INSERT INTO companies (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
        [name]
      );
    }
    console.log(`✅ Seed: ${companies.length} companies`);

    // ── 4. SEED: Salespeople ──────────────────────────────────

    const salespeople = [
      'Angely S',
      'Anne',
      'David A.N',
      'Hendra S',
      'Irma',
      'Jeri K',
      'Jordan',
      'Luzya',
    ];

    for (const name of salespeople) {
      await client.query(
        'INSERT INTO salespeople (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
        [name]
      );
    }
    console.log(`✅ Seed: ${salespeople.length} salespeople`);

    await client.query('COMMIT');

    // ── 5. Summary ────────────────────────────────────────────
    const { rows: [{ count: compCount }] } = await db.query('SELECT COUNT(*) FROM companies');
    const { rows: [{ count: salesCount }] } = await db.query('SELECT COUNT(*) FROM salespeople');
    console.log('');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('🎉 Migration selesai!');
    console.log(`   Companies  : ${compCount} rows`);
    console.log(`   Salespeople: ${salesCount} rows`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Migration error:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await db.end();
  }
}

migrate();
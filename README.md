# Client Interaction Log (CIL)

Aplikasi pencatatan komunikasi dan complaint pelanggan untuk tim sales.

---

## Struktur Folder

```
cil-heroku/
├── public/                  # Static files (diserve langsung ke browser)
│   ├── index.html           # Halaman utama aplikasi
│   └── assets/
│       ├── css/
│       │   └── styles.css   # Semua styling aplikasi
│       └── js/
│           └── app.js       # Semua logic aplikasi (JavaScript)
│
├── src/
│   └── server.js            # Express web server
│
├── config/                  # Konfigurasi tambahan (kosong, siap dipakai)
│
├── schema.sql               # Skema database PostgreSQL (referensi)
├── Procfile                 # Instruksi start untuk Heroku
├── package.json             # Dependensi Node.js
├── .env.example             # Contoh environment variables
├── .gitignore
└── README.md
```

---

## Cara Deploy ke Heroku

### Prasyarat
- Akun [Heroku](https://heroku.com)
- [Heroku CLI](https://devcenter.heroku.com/articles/heroku-cli) terinstall
- Git terinstall

### Langkah-langkah

**1. Install dependensi**
```bash
npm install
```

**2. Inisialisasi Git (jika belum)**
```bash
git init
git add .
git commit -m "Initial commit"
```

**3. Login ke Heroku**
```bash
heroku login
```

**4. Buat aplikasi Heroku baru**
```bash
heroku create nama-aplikasi-kamu
# Contoh: heroku create cil-sales-tracker
```

**5. Deploy**
```bash
git push heroku main
```

**6. Buka aplikasi**
```bash
heroku open
```

---

## Menjalankan Secara Lokal

```bash
# Install dependensi
npm install

# Mode development (auto-restart saat ada perubahan file)
npm run dev

# Mode production
npm start
```

Buka browser di: `http://localhost:3000`

---

## Teknologi

| Komponen | Teknologi |
|---|---|
| Frontend | HTML, CSS, Vanilla JS |
| Backend / Server | Node.js + Express |
| Export PDF | jsPDF |
| Export Excel | SheetJS (xlsx) |
| Platform | Heroku |

---

## Catatan

- Saat ini data disimpan **di memori browser** (tidak persisten setelah refresh).
- Untuk menyimpan data secara permanen, lihat `schema.sql` dan integrasikan dengan **Heroku Postgres**.

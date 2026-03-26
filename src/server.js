'use strict';
require('dotenv').config();

const express = require('express');
const path    = require('path');
const app     = express();
const PORT    = process.env.PORT || 3000;

// ── Security headers (anti-crawl, anti-index) ────────────────
app.use((req, res, next) => {
  res.setHeader('X-Robots-Tag',                'noindex, nofollow, noarchive, nosnippet');
  res.setHeader('X-Frame-Options',             'DENY');
  res.setHeader('X-Content-Type-Options',      'nosniff');
  res.setHeader('Strict-Transport-Security',   'max-age=31536000; includeSubDomains');
  res.setHeader('Referrer-Policy',             'no-referrer');
  next();
});

// ── Body parser ───────────────────────────────────────────────
app.use(express.json());

// ── API Routes ────────────────────────────────────────────────
app.use('/api/companies',   require('./routes/companies'));
app.use('/api/salespeople', require('./routes/salespeople'));
app.use('/api/records',     require('./routes/records'));
app.use('/api/complaints',  require('./routes/complaints'));

// ── Static files ──────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '..', 'public')));

// ── SPA fallback ──────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`CIL server running on port ${PORT}`);
});
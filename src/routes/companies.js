'use strict';
const express = require('express');
const router  = express.Router();
const db      = require('../../config/db');

// GET /api/companies — ambil semua perusahaan
router.get('/', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT id, name FROM companies ORDER BY name ASC');
    res.json(rows);
  } catch (err) {
    console.error('GET /companies:', err.message);
    res.status(500).json({ error: 'Gagal mengambil data perusahaan' });
  }
});

// POST /api/companies — tambah perusahaan baru
router.post('/', async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nama perusahaan wajib diisi' });
  try {
    const { rows } = await db.query(
      'INSERT INTO companies (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id, name',
      [name.trim()]
    );
    if (!rows.length) {
      const existing = await db.query('SELECT id, name FROM companies WHERE name = $1', [name.trim()]);
      return res.json(existing.rows[0]);
    }
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error('POST /companies:', err.message);
    res.status(500).json({ error: 'Gagal menambah perusahaan' });
  }
});

// DELETE /api/companies/:id — hapus perusahaan
router.delete('/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM companies WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /companies:', err.message);
    res.status(500).json({ error: 'Gagal menghapus perusahaan' });
  }
});

module.exports = router;
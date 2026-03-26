'use strict';
const express = require('express');
const router  = express.Router();
const db      = require('../../config/db');

// GET /api/salespeople
router.get('/', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT id, name FROM salespeople ORDER BY name ASC');
    res.json(rows);
  } catch (err) {
    console.error('GET /salespeople:', err.message);
    res.status(500).json({ error: 'Gagal mengambil data sales' });
  }
});

// POST /api/salespeople
router.post('/', async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nama sales wajib diisi' });
  try {
    const { rows } = await db.query(
      'INSERT INTO salespeople (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id, name',
      [name.trim()]
    );
    if (!rows.length) {
      const existing = await db.query('SELECT id, name FROM salespeople WHERE name = $1', [name.trim()]);
      return res.json(existing.rows[0]);
    }
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error('POST /salespeople:', err.message);
    res.status(500).json({ error: 'Gagal menambah sales' });
  }
});

// DELETE /api/salespeople/:id
router.delete('/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM salespeople WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /salespeople:', err.message);
    res.status(500).json({ error: 'Gagal menghapus sales' });
  }
});

module.exports = router;
'use strict';
const express = require('express');
const router  = express.Router();
const db      = require('../../config/db');

// ── Helper: ambil full complaint dengan responses ────────────
async function fetchFullComplaint(id) {
  const { rows: [c] } = await db.query(`
    SELECT cpl.*, co.name AS company, sp.name AS "assignedTo"
    FROM complaints cpl
    JOIN companies   co ON co.id = cpl.company_id
    JOIN salespeople sp ON sp.id = cpl.assigned_to_id
    WHERE cpl.id = $1`, [id]);
  if (!c) return null;

  const { rows: responses } = await db.query(`
    SELECT cr.id, cr.response_date, cr.response_time, cr.note, sp.name AS by
    FROM complaint_responses cr
    JOIN salespeople sp ON sp.id = cr.responded_by_id
    WHERE cr.complaint_id = $1
    ORDER BY cr.response_date ASC, cr.created_at ASC`, [id]);

  return {
    id:            c.id,
    company:       c.company,
    assignedTo:    c.assignedTo,
    contactPerson: c.contact_person,
    priority:      c.priority,
    status:        c.status,
    detail:        c.detail,
    dateIn:        c.date_in?.toISOString().split('T')[0],
    timeIn:        c.time_in || '',
    nextFollowUp:  c.next_follow_up?.toISOString().split('T')[0] || '',
    createdAt:     c.created_at,
    responses:     responses.map(r => ({
      id:   r.id,
      date: r.response_date?.toISOString().split('T')[0],
      time: r.response_time || '',
      note: r.note,
      by:   r.by,
    })),
  };
}

// GET /api/complaints
router.get('/', async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT id FROM complaints ORDER BY date_in DESC, created_at DESC');
    const full = await Promise.all(rows.map(r => fetchFullComplaint(r.id)));
    res.json(full.filter(Boolean));
  } catch (err) {
    console.error('GET /complaints:', err.message);
    res.status(500).json({ error: 'Gagal mengambil complaint' });
  }
});

// POST /api/complaints — buat complaint baru
router.post('/', async (req, res) => {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const b = req.body;

    let { rows: [comp] } = await client.query('SELECT id FROM companies WHERE name=$1', [b.company]);
    if (!comp) {
      ({ rows: [comp] } = await client.query(
        'INSERT INTO companies (name) VALUES ($1) RETURNING id', [b.company]));
    }
    let { rows: [sales] } = await client.query('SELECT id FROM salespeople WHERE name=$1', [b.assignedTo]);
    if (!sales) {
      ({ rows: [sales] } = await client.query(
        'INSERT INTO salespeople (name) VALUES ($1) RETURNING id', [b.assignedTo]));
    }

    const id = b.id || Date.now().toString();
    await client.query(`
      INSERT INTO complaints
        (id, company_id, assigned_to_id, contact_person, priority, status,
         detail, date_in, time_in, next_follow_up)
      VALUES ($1,$2,$3,$4,$5,'open',$6,$7,$8,$9)`,
      [id, comp.id, sales.id, b.contactPerson, b.priority || 'medium',
       b.detail, b.dateIn, b.timeIn || null, b.nextFollowUp || null]);

    // initial response jika ada
    if (b.initialResponse && b.initialResponse.trim()) {
      const respId = (Date.now() + 1).toString();
      await client.query(`
        INSERT INTO complaint_responses (id, complaint_id, responded_by_id, response_date, response_time, note)
        VALUES ($1,$2,$3,$4,$5,$6)`,
        [respId, id, sales.id, b.dateIn, b.timeIn || null, b.initialResponse.trim()]);
    }

    await client.query('COMMIT');
    const result = await fetchFullComplaint(id);
    res.status(201).json(result);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /complaints:', err.message);
    res.status(500).json({ error: 'Gagal menyimpan complaint' });
  } finally {
    client.release();
  }
});

// PUT /api/complaints/:id — edit complaint
router.put('/:id', async (req, res) => {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const b = req.body;
    const { id } = req.params;

    let { rows: [comp] } = await client.query('SELECT id FROM companies WHERE name=$1', [b.company]);
    if (!comp) {
      ({ rows: [comp] } = await client.query(
        'INSERT INTO companies (name) VALUES ($1) RETURNING id', [b.company]));
    }
    let { rows: [sales] } = await client.query('SELECT id FROM salespeople WHERE name=$1', [b.assignedTo]);
    if (!sales) {
      ({ rows: [sales] } = await client.query(
        'INSERT INTO salespeople (name) VALUES ($1) RETURNING id', [b.assignedTo]));
    }

    await client.query(`
      UPDATE complaints SET
        company_id=$1, assigned_to_id=$2, contact_person=$3, priority=$4,
        detail=$5, date_in=$6, time_in=$7, next_follow_up=$8, updated_at=NOW()
      WHERE id=$9`,
      [comp.id, sales.id, b.contactPerson, b.priority || 'medium',
       b.detail, b.dateIn, b.timeIn || null, b.nextFollowUp || null, id]);

    await client.query('COMMIT');
    const result = await fetchFullComplaint(id);
    res.json(result);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('PUT /complaints:', err.message);
    res.status(500).json({ error: 'Gagal update complaint' });
  } finally {
    client.release();
  }
});

// PATCH /api/complaints/:id/status — ubah status (open/in_progress/resolved)
router.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  const allowed = ['open', 'in_progress', 'resolved'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Status tidak valid' });
  try {
    await db.query(
      'UPDATE complaints SET status=$1, updated_at=NOW() WHERE id=$2',
      [status, req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('PATCH /complaints/status:', err.message);
    res.status(500).json({ error: 'Gagal update status' });
  }
});

// POST /api/complaints/:id/responses — tambah respon baru
router.post('/:id/responses', async (req, res) => {
  const { note, by, date, time } = req.body;
  if (!note || !by) return res.status(400).json({ error: 'Note dan by wajib diisi' });
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    let { rows: [sales] } = await client.query('SELECT id FROM salespeople WHERE name=$1', [by]);
    if (!sales) {
      ({ rows: [sales] } = await client.query(
        'INSERT INTO salespeople (name) VALUES ($1) RETURNING id', [by]));
    }
    const respId = Date.now().toString();
    await client.query(`
      INSERT INTO complaint_responses (id, complaint_id, responded_by_id, response_date, response_time, note)
      VALUES ($1,$2,$3,$4,$5,$6)`,
      [respId, req.params.id, sales.id, date || new Date().toISOString().split('T')[0], time || null, note]);
    // auto update status ke in_progress jika masih open
    await client.query(`
      UPDATE complaints SET status='in_progress', updated_at=NOW()
      WHERE id=$1 AND status='open'`, [req.params.id]);
    await client.query('COMMIT');
    const result = await fetchFullComplaint(req.params.id);
    res.status(201).json(result);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /complaints/responses:', err.message);
    res.status(500).json({ error: 'Gagal menyimpan respon' });
  } finally {
    client.release();
  }
});

// DELETE /api/complaints/:id
router.delete('/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM complaints WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /complaints:', err.message);
    res.status(500).json({ error: 'Gagal menghapus complaint' });
  }
});

module.exports = router;
'use strict';
const express = require('express');
const router  = express.Router();
const db      = require('../../config/db');

// ── Helper: ambil full record dengan relasi ──────────────────
async function fetchFullRecord(id) {
  const { rows: [rec] } = await db.query(`
    SELECT cr.*, c.name AS company, sp.name AS "salesRep"
    FROM communication_records cr
    JOIN companies   c  ON c.id  = cr.company_id
    JOIN salespeople sp ON sp.id = cr.sales_rep_id
    WHERE cr.id = $1`, [id]);
  if (!rec) return null;

  const { rows: participants } = await db.query(
    'SELECT participant_name FROM comm_participants WHERE comm_record_id=$1 ORDER BY sort_order',
    [id]);
  const { rows: discussions } = await db.query(
    'SELECT id, topic FROM comm_discussions WHERE comm_record_id=$1 ORDER BY sort_order',
    [id]);

  const discussionsWithPoints = await Promise.all(discussions.map(async (d) => {
    const { rows: points } = await db.query(
      'SELECT point_text FROM discussion_points WHERE discussion_id=$1 ORDER BY sort_order',
      [d.id]);
    return { topic: d.topic, points: points.map(p => p.point_text) };
  }));

  return {
    id:               rec.id,
    company:          rec.company,
    salesRep:         rec.salesRep,
    contactPerson:    rec.contact_person,
    channel:          rec.channel,
    date:             rec.comm_date?.toISOString().split('T')[0],
    time:             rec.comm_time || '',
    location:         rec.location || '',
    urgentFollowUp:   rec.urgent_follow_up,
    followUpNote:     rec.follow_up_note || '',
    followUpDeadline: rec.follow_up_deadline?.toISOString().split('T')[0] || '',
    participants:     participants.map(p => p.participant_name),
    discussions:      discussionsWithPoints,
  };
}

// ── Shared upsert logic (dipakai POST dan PUT) ───────────────
async function upsertRecord(b, res) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // resolve company_id
    let { rows: [comp] } = await client.query('SELECT id FROM companies WHERE name=$1', [b.company]);
    if (!comp) {
      ({ rows: [comp] } = await client.query(
        'INSERT INTO companies (name) VALUES ($1) RETURNING id', [b.company]));
    }

    // resolve sales_rep_id
    let { rows: [sales] } = await client.query('SELECT id FROM salespeople WHERE name=$1', [b.salesRep]);
    if (!sales) {
      ({ rows: [sales] } = await client.query(
        'INSERT INTO salespeople (name) VALUES ($1) RETURNING id', [b.salesRep]));
    }

    const id = b.id || Date.now().toString();

    await client.query(`
      INSERT INTO communication_records
        (id, company_id, sales_rep_id, contact_person, channel,
         comm_date, comm_time, location,
         urgent_follow_up, follow_up_note, follow_up_deadline)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT (id) DO UPDATE SET
        company_id=$2, sales_rep_id=$3, contact_person=$4, channel=$5,
        comm_date=$6, comm_time=$7, location=$8,
        urgent_follow_up=$9, follow_up_note=$10, follow_up_deadline=$11,
        updated_at=NOW()`,
      [id, comp.id, sales.id, b.contactPerson, b.channel,
       b.date, b.time || null, b.location || null,
       b.urgentFollowUp || false, b.followUpNote || null,
       b.followUpDeadline || null]);

    // participants
    await client.query('DELETE FROM comm_participants WHERE comm_record_id=$1', [id]);
    for (let i = 0; i < (b.participants || []).length; i++) {
      const p = b.participants[i];
      if (p && p.trim()) {
        await client.query(
          'INSERT INTO comm_participants (comm_record_id, participant_name, sort_order) VALUES ($1,$2,$3)',
          [id, p.trim(), i]);
      }
    }

    // discussions + points
    await client.query('DELETE FROM comm_discussions WHERE comm_record_id=$1', [id]);
    for (let di = 0; di < (b.discussions || []).length; di++) {
      const d = b.discussions[di];
      if (!d.topic && !(d.points || []).some(Boolean)) continue;
      const { rows: [disc] } = await client.query(
        'INSERT INTO comm_discussions (comm_record_id, topic, sort_order) VALUES ($1,$2,$3) RETURNING id',
        [id, d.topic || '', di]);
      for (let pi = 0; pi < (d.points || []).length; pi++) {
        const pt = d.points[pi];
        if (pt && pt.trim()) {
          await client.query(
            'INSERT INTO discussion_points (discussion_id, point_text, sort_order) VALUES ($1,$2,$3)',
            [disc.id, pt.trim(), pi]);
        }
      }
    }

    await client.query('COMMIT');
    const result = await fetchFullRecord(id);
    res.status(201).json(result);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('upsertRecord:', err.message);
    res.status(500).json({ error: 'Gagal menyimpan record' });
  } finally {
    client.release();
  }
}

// GET /api/records
router.get('/', async (req, res) => {
  try {
    const { rows } = await db.query(`
      SELECT cr.id FROM communication_records cr
      ORDER BY cr.comm_date DESC, cr.created_at DESC`);
    const full = await Promise.all(rows.map(r => fetchFullRecord(r.id)));
    res.json(full.filter(Boolean));
  } catch (err) {
    console.error('GET /records:', err.message);
    res.status(500).json({ error: 'Gagal mengambil records' });
  }
});

// POST /api/records — buat baru
router.post('/', async (req, res) => {
  await upsertRecord(req.body, res);
});

// PUT /api/records/:id — edit (upsert dengan id dari param)
router.put('/:id', async (req, res) => {
  await upsertRecord({ ...req.body, id: req.params.id }, res);
});

// PATCH /api/records/:id/followup
router.patch('/:id/followup', async (req, res) => {
  const { urgentFollowUp, followUpNote, followUpDeadline } = req.body;
  try {
    await db.query(`
      UPDATE communication_records
      SET urgent_follow_up=$1, follow_up_note=$2, follow_up_deadline=$3, updated_at=NOW()
      WHERE id=$4`,
      [urgentFollowUp, followUpNote || null, followUpDeadline || null, req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('PATCH /records/followup:', err.message);
    res.status(500).json({ error: 'Gagal update follow-up' });
  }
});

// DELETE /api/records/:id
router.delete('/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM communication_records WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /records:', err.message);
    res.status(500).json({ error: 'Gagal menghapus record' });
  }
});

module.exports = router;
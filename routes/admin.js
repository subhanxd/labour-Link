// Everything on the admin dashboard
const express = require('express');
const db = require('../db');
const check = require('../helpers/validate');
const { httpError } = require('../helpers/errors');
const { BOOKING_STATUSES, COMPLAINT_STATUSES } = require('../helpers/lists');
const { notify } = require('../helpers/notify');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('admin'));

// ---------- Overview ----------

router.get('/stats', async (req, res) => {
  const [stats] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM users WHERE role = 'customer') AS customers,
       (SELECT COUNT(*) FROM users WHERE role = 'labourer') AS labourers,
       (SELECT COUNT(*) FROM bookings WHERE status IN ('Pending', 'Accepted', 'In Progress')) AS active_bookings,
       (SELECT COUNT(*) FROM bookings WHERE status = 'Completed') AS completed_bookings,
       (SELECT COUNT(*) FROM verification_requests WHERE status = 'Pending') AS pending_verifications,
       (SELECT COUNT(*) FROM complaints WHERE status IN ('Open', 'Investigating')) AS open_complaints`
  );
  const rows = await db.query('SELECT status, COUNT(*) AS total FROM bookings GROUP BY status');
  const byStatus = {};
  for (const status of BOOKING_STATUSES) byStatus[status] = 0;
  for (const row of rows) byStatus[row.status] = row.total;
  res.json({ ...stats, bookings_by_status: byStatus });
});

// ---------- Users ----------

router.get('/users', async (req, res) => {
  const users = await db.query(
    `SELECT id, full_name, email, phone, role, is_active, created_at
     FROM users ORDER BY created_at DESC, id DESC`
  );
  res.json({ users });
});

router.post('/users/:id/active', async (req, res) => {
  const id = check.idNumber(req.params.id);
  const isActive = check.trueOrFalse(req.body.is_active, 'Active');

  await db.transaction(async (tx) => {
    const [user] = await tx.query('SELECT role FROM users WHERE id = $1 FOR UPDATE', [id]);
    if (!user) throw httpError(404, 'User not found.');
    if (user.role === 'admin') throw httpError(403, 'An admin account cannot be suspended.');
    await tx.query('UPDATE users SET is_active = $1 WHERE id = $2', [isActive, id]);
    if (!isActive) await tx.query('DELETE FROM sessions WHERE user_id = $1', [id]);
  });
  res.json({ ok: true });
});

// ---------- Verification ----------

router.get('/verifications', async (req, res) => {
  const requests = await db.query(
    `SELECT v.id, v.labourer_id, u.full_name AS labourer_name, s.name AS service, v.document_type,
            v.file_name, v.status, v.admin_notes, v.created_at
     FROM verification_requests v
     JOIN users u ON u.id = v.labourer_id
     JOIN labourer_profiles p ON p.user_id = v.labourer_id
     JOIN services s ON s.id = p.service_id
     ORDER BY (v.status = 'Pending') DESC, v.created_at DESC, v.id DESC`
  );
  res.json({ requests });
});

router.get('/verifications/:id/file', async (req, res) => {
  const id = check.idNumber(req.params.id);
  const [found] = await db.query(
    'SELECT file_name, file_type, file_data FROM verification_requests WHERE id = $1', [id]
  );
  if (!found) throw httpError(404, 'Document not found.');

  const safeName = found.file_name.replace(/[^\w. -]/g, '_');
  // The page policy can stop the browser's own PDF viewer. The file type is
  // already checked and nosniff is on, so the policy is not needed here.
  res.removeHeader('Content-Security-Policy');
  res.set({
    'Content-Type': found.file_type,
    'Content-Disposition': 'inline; filename="' + safeName + '"'
  });
  res.send(Buffer.from(found.file_data));
});

router.post('/verifications/:id/decision', async (req, res) => {
  const id = check.idNumber(req.params.id);
  const status = check.oneOf(req.body.status, 'Status', ['Verified', 'Rejected']);
  const notes = check.optionalText(req.body.notes, 'Notes', 1000);
  if (status === 'Rejected' && !notes) {
    throw httpError(400, 'Please write a note so the labourer knows why it was rejected.');
  }

  await db.transaction(async (tx) => {
    const [request] = await tx.query(
      `UPDATE verification_requests
       SET status = $1, admin_notes = $2, reviewed_by = $3, reviewed_at = now()
       WHERE id = $4 AND status = 'Pending' RETURNING labourer_id`,
      [status, notes, req.user.id, id]
    );
    if (!request) {
      const exists = await tx.query('SELECT id FROM verification_requests WHERE id = $1', [id]);
      if (exists.length === 0) throw httpError(404, 'Request not found.');
      throw httpError(409, 'This request has already been decided.');
    }
    await tx.query(
      'UPDATE labourer_profiles SET verification_status = $1 WHERE user_id = $2', [status, request.labourer_id]
    );
    const message = status === 'Verified'
      ? 'Your document was approved. You are now a verified labourer.'
      : 'Your document was rejected: ' + notes;
    await notify(tx, request.labourer_id, message, 'labourer.html#verification');
  });
  res.json({ ok: true });
});

// ---------- Complaints ----------

router.get('/complaints', async (req, res) => {
  const complaints = await db.query(
    `SELECT x.id, x.booking_id, b.title AS booking_title, c.full_name AS customer_name,
            l.full_name AS labourer_name, x.subject, x.details, x.status, x.decision, x.created_at
     FROM complaints x
     JOIN bookings b ON b.id = x.booking_id
     JOIN users c ON c.id = x.customer_id
     JOIN users l ON l.id = b.labourer_id
     ORDER BY x.created_at DESC, x.id DESC`
  );
  res.json({ complaints });
});

router.post('/complaints/:id', async (req, res) => {
  const id = check.idNumber(req.params.id);
  const status = check.oneOf(req.body.status, 'Status', COMPLAINT_STATUSES);
  const decision = check.optionalText(req.body.decision, 'Decision', 1000);
  if ((status === 'Resolved' || status === 'Dismissed') && !decision) {
    throw httpError(400, 'Please write the decision before closing the complaint.');
  }

  await db.transaction(async (tx) => {
    const [complaint] = await tx.query('SELECT * FROM complaints WHERE id = $1 FOR UPDATE', [id]);
    if (!complaint) throw httpError(404, 'Complaint not found.');
    await tx.query(
      'UPDATE complaints SET status = $1, decision = $2, updated_at = now() WHERE id = $3',
      [status, decision, id]
    );
    if (complaint.status !== status) {
      await notify(tx, complaint.customer_id,
        'Your complaint "' + complaint.subject + '" is now ' + status + '.', 'customer.html');
    }
  });
  res.json({ ok: true });
});

// ---------- Services ----------

router.post('/services', async (req, res) => {
  const name = check.requiredText(req.body.name, 'Service name', 50);
  const same = await db.query('SELECT id FROM services WHERE lower(name) = lower($1)', [name]);
  if (same.length > 0) throw httpError(409, 'This service already exists.');
  const [service] = await db.query(
    'INSERT INTO services (name) VALUES ($1) ON CONFLICT (name) DO NOTHING RETURNING id, name', [name]
  );
  if (!service) throw httpError(409, 'This service already exists.');
  res.status(201).json({ ok: true, service });
});

router.delete('/services/:id', async (req, res) => {
  const id = check.idNumber(req.params.id);
  const used = await db.query('SELECT 1 AS found FROM labourer_profiles WHERE service_id = $1 LIMIT 1', [id]);
  if (used.length > 0) throw httpError(409, 'This service is used by a labourer, so it cannot be deleted.');
  const deleted = await db.query('DELETE FROM services WHERE id = $1 RETURNING id', [id]);
  if (deleted.length === 0) throw httpError(404, 'Service not found.');
  res.json({ ok: true });
});

// ---------- Database viewer (read only) ----------

// Only these tables and columns can be seen. sessions, password_hash and file_data are left out.
const TABLES = {
  users: ['id', 'full_name', 'email', 'phone', 'role', 'is_active', 'created_at'],
  services: ['id', 'name'],
  labourer_profiles: ['user_id', 'service_id', 'city', 'skills', 'experience_years', 'bio', 'daily_rate',
    'is_available', 'verification_status'],
  availability: ['id', 'labourer_id', 'weekday', 'start_time', 'end_time'],
  verification_requests: ['id', 'labourer_id', 'document_type', 'file_name', 'file_type', 'status',
    'admin_notes', 'reviewed_by', 'created_at', 'reviewed_at'],
  bookings: ['id', 'customer_id', 'labourer_id', 'title', 'details', 'address', 'job_date', 'job_time',
    'agreed_price', 'status', 'created_at', 'updated_at'],
  quotations: ['id', 'booking_id', 'amount', 'note', 'status', 'created_at'],
  messages: ['id', 'sender_id', 'receiver_id', 'body', 'is_read', 'created_at'],
  reviews: ['id', 'booking_id', 'customer_id', 'labourer_id', 'rating', 'comment', 'created_at'],
  notifications: ['id', 'user_id', 'message', 'link', 'is_read', 'created_at'],
  complaints: ['id', 'booking_id', 'customer_id', 'subject', 'details', 'status', 'decision',
    'created_at', 'updated_at']
};

router.get('/tables', async (req, res) => {
  const tables = [];
  for (const name of Object.keys(TABLES)) {
    const [count] = await db.query('SELECT COUNT(*) AS total FROM ' + name);
    tables.push({ name, rows: count.total });
  }
  res.json({ tables });
});

router.get('/tables/:name', async (req, res) => {
  const name = req.params.name;
  if (!Object.hasOwn(TABLES, name)) throw httpError(404, 'Table not found.');
  const columns = TABLES[name];
  // Safe to join into the SQL: both come from the list above, not from the user
  const rows = await db.query(
    'SELECT ' + columns.join(', ') + ' FROM ' + name + ' ORDER BY ' + columns[0] + ' DESC LIMIT 100'
  );
  res.json({ columns, rows });
});

module.exports = router;

// Messages between a customer and a labourer
const express = require('express');
const db = require('../db');
const check = require('../helpers/validate');
const { httpError } = require('../helpers/errors');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
const bothRoles = requireRole('customer', 'labourer');

router.get('/conversations', bothRoles, async (req, res) => {
  // DISTINCT ON keeps the first row for each person, which is their newest message
  const conversations = await db.query(
    `SELECT * FROM (
       SELECT DISTINCT ON (u.id) u.id AS user_id, u.full_name, u.role,
              m.body AS last_message, m.created_at AS last_at,
              (SELECT COUNT(*) FROM messages
               WHERE sender_id = u.id AND receiver_id = $1 AND NOT is_read) AS unread
       FROM messages m
       JOIN users u ON u.id = CASE WHEN m.sender_id = $1 THEN m.receiver_id ELSE m.sender_id END
       WHERE m.sender_id = $1 OR m.receiver_id = $1
       ORDER BY u.id, m.id DESC
     ) AS conversation
     ORDER BY last_at DESC, user_id`,
    [req.user.id]
  );
  res.json({ conversations });
});

// Finds the other person and checks that these two people may talk to each other
async function findOtherPerson(me, otherId) {
  const [other] = await db.query('SELECT id, full_name, role, is_active FROM users WHERE id = $1', [otherId]);
  if (!other) throw httpError(404, 'User not found.');

  const wantedRole = me.role === 'customer' ? 'labourer' : 'customer';
  if (other.role !== wantedRole) throw httpError(403, 'You can only message a ' + wantedRole + '.');

  if (me.role === 'labourer') {
    const contact = await db.query(
      `SELECT 1 AS found FROM messages WHERE sender_id = $1 AND receiver_id = $2
       UNION ALL
       SELECT 1 FROM bookings WHERE customer_id = $1 AND labourer_id = $2
       LIMIT 1`,
      [otherId, me.id]
    );
    if (contact.length === 0) {
      throw httpError(403, 'You can message a customer after they message or book you.');
    }
  }
  return other;
}

router.get('/messages/:userId', bothRoles, async (req, res) => {
  const otherId = check.idNumber(req.params.userId);
  const other = await findOtherPerson(req.user, otherId);

  // The newest 500, shown oldest first
  const messages = await db.query(
    `SELECT * FROM (
       SELECT id, sender_id, body, created_at FROM messages
       WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
       ORDER BY id DESC LIMIT 500
     ) AS latest ORDER BY id`,
    [req.user.id, otherId]
  );
  if (!other.is_active && messages.length === 0) throw httpError(404, 'User not found.');

  if (messages.length > 0) {
    await db.query(
      `UPDATE messages SET is_read = TRUE
       WHERE sender_id = $1 AND receiver_id = $2 AND NOT is_read AND id <= $3`,
      [otherId, req.user.id, messages[messages.length - 1].id]
    );
  }
  res.json({ user: { id: other.id, full_name: other.full_name, role: other.role }, messages });
});

router.post('/messages/:userId', bothRoles, async (req, res) => {
  const otherId = check.idNumber(req.params.userId);
  const body = check.requiredText(req.body.body, 'Message', 2000);
  const other = await findOtherPerson(req.user, otherId);
  if (!other.is_active) throw httpError(403, 'This account is not active, so you cannot message it.');

  const [message] = await db.query(
    `INSERT INTO messages (sender_id, receiver_id, body) VALUES ($1, $2, $3)
     RETURNING id, sender_id, body, created_at`,
    [req.user.id, otherId, body]
  );
  res.status(201).json({ message });
});

module.exports = router;

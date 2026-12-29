const express = require('express');
const db = require('../db');
const { requireLogin } = require('../middleware/auth');

const router = express.Router();
router.use(requireLogin);

router.get('/', async (req, res) => {
  const notifications = await db.query(
    `SELECT id, message, link, is_read, created_at FROM notifications
     WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 30`,
    [req.user.id]
  );
  res.json({ notifications });
});

router.post('/read', async (req, res) => {
  await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND NOT is_read', [req.user.id]);
  res.json({ ok: true });
});

module.exports = router;

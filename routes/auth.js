const express = require('express');
const db = require('../db');
const check = require('../helpers/validate');
const { httpError } = require('../helpers/errors');
const { CITIES } = require('../helpers/lists');
const { hashPassword, checkPassword } = require('../helpers/password');
const { startSession, endSession, clearSessionCookie, requireLogin } = require('../middleware/auth');
const { countLoginTry, clearLoginTries } = require('../middleware/loginLimit');

const router = express.Router();

// Compared with when the email is unknown, so both cases take the same time
const fakeHash = hashPassword('nobody has this password');

async function createLabourerProfile(tx, userId, serviceId, city) {
  await tx.query(
    'INSERT INTO labourer_profiles (user_id, service_id, city) VALUES ($1, $2, $3)',
    [userId, serviceId, city]
  );
  // Monday (1) to Saturday (6), 9 to 6
  for (let weekday = 1; weekday <= 6; weekday++) {
    await tx.query(
      `INSERT INTO availability (labourer_id, weekday, start_time, end_time)
       VALUES ($1, $2, '09:00', '18:00')`,
      [userId, weekday]
    );
  }
}

router.post('/register', async (req, res) => {
  const fullName = check.personName(req.body.full_name);
  const email = check.emailAddress(req.body.email);
  const phone = check.phoneNumber(req.body.phone);
  const password = check.newPassword(req.body.password);
  const role = check.oneOf(req.body.role, 'Role', ['customer', 'labourer']);

  let serviceId, city;
  if (role === 'labourer') {
    serviceId = check.idNumber(req.body.service_id, 'Service');
    city = check.oneOf(req.body.city, 'City', CITIES);
    const found = await db.query('SELECT id FROM services WHERE id = $1', [serviceId]);
    if (found.length === 0) throw httpError(400, 'Please choose a service from the list.');
  }

  const passwordHash = await hashPassword(password);
  const user = await db.transaction(async (tx) => {
    const rows = await tx.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO NOTHING
       RETURNING id, full_name, email, phone, role`,
      [fullName, email, phone, passwordHash, role]
    );
    if (rows.length === 0) throw httpError(409, 'An account with this email already exists.');
    if (role === 'labourer') await createLabourerProfile(tx, rows[0].id, serviceId, city);
    return rows[0];
  });

  await startSession(req, res, user.id);
  res.status(201).json({ user });
});

router.post('/login', async (req, res) => {
  const email = check.requiredText(req.body.email, 'Email', 254).toLowerCase();
  const password = req.body.password;
  if (typeof password !== 'string' || !password || password.length > 200) {
    throw httpError(400, 'Password is required.');
  }

  countLoginTry(email);
  const [found] = await db.query('SELECT * FROM users WHERE email = $1', [email]);
  const passwordIsRight = await checkPassword(password, found ? found.password_hash : await fakeHash);
  if (!found || !passwordIsRight) throw httpError(401, 'Wrong email or password.');
  clearLoginTries(email);
  if (!found.is_active) throw httpError(403, 'This account has been suspended. Please contact support.');

  await startSession(req, res, found.id);
  const { id, full_name, phone, role } = found;
  res.json({ user: { id, full_name, email, phone, role } });
});

router.post('/logout', async (req, res) => {
  await endSession(req);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', async (req, res) => {
  if (!req.user) return res.json({ user: null, unread_notifications: 0, unread_messages: 0 });
  const [counts] = await db.query(
    `SELECT
       (SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND NOT is_read) AS unread_notifications,
       (SELECT COUNT(*) FROM messages WHERE receiver_id = $1 AND NOT is_read) AS unread_messages`,
    [req.user.id]
  );
  res.json({ user: req.user, ...counts });
});

router.patch('/me', requireLogin, async (req, res) => {
  const fullName = check.personName(req.body.full_name);
  const phone = check.phoneNumber(req.body.phone);
  const [user] = await db.query(
    `UPDATE users SET full_name = $1, phone = $2 WHERE id = $3
     RETURNING id, full_name, email, phone, role`,
    [fullName, phone, req.user.id]
  );
  res.json({ user });
});

module.exports = router;

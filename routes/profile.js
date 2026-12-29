// The labourer's own profile, working week and verification document
const express = require('express');
const db = require('../db');
const check = require('../helpers/validate');
const { httpError } = require('../helpers/errors');
const { CITIES, DOCUMENT_TYPES } = require('../helpers/lists');
const { notifyAdmins } = require('../helpers/notify');
const { requireRole } = require('../middleware/auth');
const { splitSkills } = require('./labourers');

const router = express.Router();

const MAX_FILE_BYTES = 3 * 1024 * 1024;

router.use(requireRole('labourer'));

router.get('/profile', async (req, res) => {
  const [profile] = await db.query(
    `SELECT service_id, city, skills, experience_years, bio, daily_rate, is_available, verification_status
     FROM labourer_profiles WHERE user_id = $1`,
    [req.user.id]
  );
  const availability = await db.query(
    'SELECT weekday, start_time, end_time FROM availability WHERE labourer_id = $1 ORDER BY weekday',
    [req.user.id]
  );
  const [latestRequest] = await db.query(
    `SELECT document_type, file_name, status, admin_notes, created_at
     FROM verification_requests WHERE labourer_id = $1 ORDER BY id DESC LIMIT 1`,
    [req.user.id]
  );
  res.json({
    profile: {
      ...profile,
      skills: splitSkills(profile.skills),
      availability,
      latest_request: latestRequest || null
    }
  });
});

function cleanSkills(value) {
  if (!Array.isArray(value)) throw httpError(400, 'Skills must be a list.');
  if (value.length > 15) throw httpError(400, 'You can add up to 15 skills.');
  const skills = value.map((skill) => check.optionalText(skill, 'Each skill', 40)).filter(Boolean);
  if (skills.some((skill) => skill.includes(','))) throw httpError(400, 'A skill cannot contain a comma.');
  return [...new Set(skills)];
}

router.put('/profile', async (req, res) => {
  const serviceId = check.idNumber(req.body.service_id, 'Service');
  const city = check.oneOf(req.body.city, 'City', CITIES);
  const skills = cleanSkills(req.body.skills);
  const experience = check.wholeNumber(req.body.experience_years, 'Experience', 0, 60);
  const bio = check.optionalText(req.body.bio, 'Bio', 1000);
  const dailyRate = check.wholeNumber(req.body.daily_rate, 'Daily rate', 0, 1000000);

  const found = await db.query('SELECT id FROM services WHERE id = $1', [serviceId]);
  if (found.length === 0) throw httpError(400, 'Please choose a service from the list.');

  await db.query(
    `UPDATE labourer_profiles
     SET service_id = $1, city = $2, skills = $3, experience_years = $4, bio = $5, daily_rate = $6
     WHERE user_id = $7`,
    [serviceId, city, skills.join(', '), experience, bio, dailyRate, req.user.id]
  );
  res.json({ ok: true });
});

function cleanDays(value) {
  if (!Array.isArray(value) || value.length > 7) throw httpError(400, 'Days must be a list of up to 7 days.');
  const days = value.map((day) => {
    const { weekday, start_time, end_time } = day || {};
    return {
      weekday: check.wholeNumber(weekday, 'Weekday', 0, 6),
      start: check.timeText(start_time, 'Start time'),
      end: check.timeText(end_time, 'End time')
    };
  });
  if (days.some((day) => day.end <= day.start)) {
    throw httpError(400, 'The end time must be after the start time.');
  }
  if (new Set(days.map((day) => day.weekday)).size !== days.length) {
    throw httpError(400, 'Each day can only be listed once.');
  }
  return days;
}

router.put('/availability', async (req, res) => {
  const isAvailable = check.trueOrFalse(req.body.is_available, 'Available');
  const days = cleanDays(req.body.days);

  await db.transaction(async (tx) => {
    // This UPDATE also locks the profile, so two saves cannot mix their days
    await tx.query('UPDATE labourer_profiles SET is_available = $1 WHERE user_id = $2', [isAvailable, req.user.id]);
    await tx.query('DELETE FROM availability WHERE labourer_id = $1', [req.user.id]);
    for (const day of days) {
      await tx.query(
        'INSERT INTO availability (labourer_id, weekday, start_time, end_time) VALUES ($1, $2, $3, $4)',
        [req.user.id, day.weekday, day.start, day.end]
      );
    }
  });
  res.json({ ok: true });
});

// Looks at the first bytes of the file, because a file name can be anything
function detectFileType(file) {
  const start = file.subarray(0, 8).toString('hex');
  if (start.startsWith('255044462d')) return 'application/pdf'; // %PDF-
  if (start.startsWith('ffd8ff')) return 'image/jpeg';
  if (start === '89504e470d0a1a0a') return 'image/png';
  return null;
}

function decodeFile(value) {
  if (typeof value !== 'string' || !value) throw httpError(400, 'Please choose a file.');
  if (value.length > Math.ceil(MAX_FILE_BYTES / 3) * 4) throw httpError(400, 'The file must be 3 MB or smaller.');
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw httpError(400, 'The file could not be read. Please choose it again.');
  }
  return Buffer.from(value, 'base64');
}

router.post('/verification', async (req, res) => {
  const documentType = check.oneOf(req.body.document_type, 'Document type', DOCUMENT_TYPES);
  const fileName = check.requiredText(req.body.file_name, 'File name', 200);
  const file = decodeFile(req.body.file_data);
  const fileType = detectFileType(file);
  if (!fileType) throw httpError(400, 'The file must be a PDF, JPG or PNG.');

  await db.transaction(async (tx) => {
    const [profile] = await tx.query(
      'SELECT verification_status FROM labourer_profiles WHERE user_id = $1 FOR UPDATE', [req.user.id]
    );
    if (profile.verification_status === 'Pending') {
      throw httpError(409, 'Your last document is still being checked.');
    }
    if (profile.verification_status === 'Verified') throw httpError(409, 'You are already verified.');

    await tx.query(
      `INSERT INTO verification_requests (labourer_id, document_type, file_name, file_type, file_data)
       VALUES ($1, $2, $3, $4, $5)`,
      [req.user.id, documentType, fileName, fileType, file]
    );
    await tx.query(
      "UPDATE labourer_profiles SET verification_status = 'Pending' WHERE user_id = $1", [req.user.id]
    );
    await notifyAdmins(tx, 'New verification request from ' + req.user.full_name + '.', 'admin.html#verification');
  });
  res.status(201).json({ ok: true });
});

module.exports = router;

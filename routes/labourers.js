// Public pages: the lists for the forms, searching, and one labourer's profile.
const express = require('express');
const db = require('../db');
const check = require('../helpers/validate');
const { httpError } = require('../helpers/errors');
const { CITIES } = require('../helpers/lists');

const router = express.Router();

// Every active labourer with their rating. Email and phone are left out on purpose.
const LABOURERS_SQL = `
  SELECT u.id, u.full_name, s.name AS service, p.service_id, p.city, p.skills, p.experience_years,
         p.daily_rate, p.is_available, p.verification_status, p.bio,
         (SELECT ROUND(AVG(rating), 1) FROM reviews WHERE labourer_id = u.id) AS rating,
         (SELECT COUNT(*) FROM reviews WHERE labourer_id = u.id) AS review_count
  FROM users u
  JOIN labourer_profiles p ON p.user_id = u.id
  JOIN services s ON s.id = p.service_id
  WHERE u.role = 'labourer' AND u.is_active`;

function splitSkills(skills) {
  return skills.split(',').map((skill) => skill.trim()).filter(Boolean);
}

function toCard(row) {
  return {
    id: row.id,
    full_name: row.full_name,
    service: row.service,
    city: row.city,
    skills: splitSkills(row.skills),
    experience_years: row.experience_years,
    daily_rate: row.daily_rate,
    is_available: row.is_available,
    verification_status: row.verification_status,
    rating: row.rating,
    review_count: row.review_count
  };
}

router.get('/meta', async (req, res) => {
  const services = await db.query('SELECT id, name FROM services ORDER BY name');
  res.json({ services, cities: CITIES });
});

router.get('/labourers', async (req, res) => {
  const search = check.optionalText(req.query.q, 'Search', 100);
  const city = check.optionalText(req.query.city, 'City', 50);
  const serviceId = req.query.service_id ? check.idNumber(req.query.service_id, 'Service') : null;
  const verifiedOnly = req.query.verified === '1';
  const minRating = Number(check.optionalText(req.query.min_rating, 'Rating', 5) || 0);
  if (!(minRating >= 0 && minRating <= 5)) throw httpError(400, 'Rating must be from 0 to 5.');

  const rows = await db.query(
    `SELECT * FROM (${LABOURERS_SQL}) AS labourer
     WHERE ($1::text = '' OR strpos(lower(full_name || ' | ' || skills || ' | ' || service), lower($1::text)) > 0)
       AND ($2::integer IS NULL OR service_id = $2::integer)
       AND ($3::text = '' OR city = $3::text)
       AND ($4::numeric = 0 OR rating >= $4::numeric)
       AND (NOT $5::boolean OR verification_status = 'Verified')
     ORDER BY rating DESC NULLS LAST, review_count DESC, full_name, id`,
    [search, serviceId, city, minRating, verifiedOnly]
  );
  res.json({ labourers: rows.map(toCard) });
});

router.get('/labourers/:id', async (req, res) => {
  const id = check.idNumber(req.params.id);
  const [row] = await db.query(LABOURERS_SQL + ' AND u.id = $1', [id]);
  if (!row) throw httpError(404, 'Labourer not found.');

  const availability = await db.query(
    'SELECT weekday, start_time, end_time FROM availability WHERE labourer_id = $1 ORDER BY weekday',
    [id]
  );
  const [jobs] = await db.query(
    "SELECT COUNT(*) AS total FROM bookings WHERE labourer_id = $1 AND status = 'Completed'",
    [id]
  );
  const reviews = await db.query(
    `SELECT r.rating, r.comment, u.full_name AS customer_name, r.created_at
     FROM reviews r JOIN users u ON u.id = r.customer_id
     WHERE r.labourer_id = $1 ORDER BY r.created_at DESC, r.id DESC LIMIT 100`,
    [id]
  );
  res.json({
    labourer: {
      ...toCard(row),
      bio: row.bio,
      service_id: row.service_id,
      availability,
      completed_jobs: jobs.total,
      reviews
    }
  });
});

module.exports = router;
module.exports.splitSkills = splitSkills;

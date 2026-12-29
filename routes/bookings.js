// Bookings, quotes, reviews and complaints
const express = require('express');
const db = require('../db');
const check = require('../helpers/validate');
const { httpError } = require('../helpers/errors');
const { WEEKDAYS } = require('../helpers/lists');
const { todayInPakistan, weekdayOf } = require('../helpers/dates');
const { notify, notifyAdmins } = require('../helpers/notify');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

const MAX_PRICE = 10000000;
const PHONE_VISIBLE = ['Accepted', 'In Progress', 'Completed'];
const CAN_COMPLAIN = ['Accepted', 'In Progress', 'Completed', 'Cancelled'];

// Who can change a booking to what: ALLOWED_MOVES[role][new status] = statuses it can come from
const ALLOWED_MOVES = {
  labourer: {
    Accepted: ['Pending'],
    Declined: ['Pending'],
    'In Progress': ['Accepted'],
    Completed: ['In Progress']
  },
  customer: {
    Cancelled: ['Pending', 'Accepted']
  }
};

// ---------- Reading ----------

// The filters are fixed text. The value for $1 is always passed separately.
const FILTERS = {
  one: 'b.id = $1',
  customer: 'b.customer_id = $1',
  labourer: 'b.labourer_id = $1',
  admin: '$1::integer IS NOT NULL' // all bookings
};

async function findBookings(user, filter, value) {
  const bookings = await db.query(
    `SELECT b.id, b.customer_id, c.full_name AS customer_name, b.labourer_id, l.full_name AS labourer_name,
            s.name AS service, b.title, b.details, b.address, b.job_date, b.job_time,
            b.agreed_price, b.status, b.created_at,
            c.phone AS customer_phone, l.phone AS labourer_phone
     FROM bookings b
     JOIN users c ON c.id = b.customer_id
     JOIN users l ON l.id = b.labourer_id
     JOIN labourer_profiles p ON p.user_id = b.labourer_id
     JOIN services s ON s.id = p.service_id
     WHERE ${filter}
     ORDER BY b.created_at DESC, b.id DESC`,
    [value]
  );
  const quotes = await db.query(
    `SELECT q.id, q.booking_id, q.amount, q.note, q.status, q.created_at
     FROM quotations q JOIN bookings b ON b.id = q.booking_id
     WHERE ${filter} ORDER BY q.created_at, q.id`,
    [value]
  );
  const reviews = await db.query(
    `SELECT r.booking_id, r.rating, r.comment
     FROM reviews r JOIN bookings b ON b.id = r.booking_id WHERE ${filter}`,
    [value]
  );
  const complaints = await db.query(
    `SELECT x.booking_id, x.id, x.subject, x.status, x.decision
     FROM complaints x JOIN bookings b ON b.id = x.booking_id
     WHERE ${filter} ORDER BY x.created_at, x.id`,
    [value]
  );

  // Takes the rows of one booking and removes the booking_id column
  function rowsFor(rows, bookingId) {
    return rows
      .filter((row) => row.booking_id === bookingId)
      .map(({ booking_id, ...rest }) => rest);
  }

  return bookings.map(({ customer_phone, labourer_phone, ...booking }) => {
    let otherPhone = null;
    if (PHONE_VISIBLE.includes(booking.status)) {
      if (user.id === booking.customer_id) otherPhone = labourer_phone;
      if (user.id === booking.labourer_id) otherPhone = customer_phone;
    }
    return {
      ...booking,
      quotes: rowsFor(quotes, booking.id),
      review: rowsFor(reviews, booking.id)[0] || null,
      complaints: rowsFor(complaints, booking.id),
      other_phone: otherPhone
    };
  });
}

async function findBooking(user, id) {
  const [booking] = await findBookings(user, FILTERS.one, id);
  return booking;
}

// Gets a booking that belongs to this user. FOR UPDATE makes other changes to the
// same booking wait until this transaction ends, so two clicks cannot both succeed.
async function lockOwnBooking(tx, user, id) {
  const [booking] = await tx.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id]);
  if (!booking) throw httpError(404, 'Booking not found.');
  if (booking.customer_id !== user.id && booking.labourer_id !== user.id) {
    throw httpError(403, 'This is not your booking.');
  }
  return booking;
}

// ---------- Bookings ----------

router.get('/bookings', requireLogin, async (req, res) => {
  const bookings = await findBookings(req.user, FILTERS[req.user.role], req.user.id);
  res.json({ bookings });
});

async function checkAvailability(tx, labourerId, date, time) {
  const [labourer] = await tx.query(
    `SELECT p.is_available FROM users u JOIN labourer_profiles p ON p.user_id = u.id
     WHERE u.id = $1 AND u.role = 'labourer' AND u.is_active`,
    [labourerId]
  );
  if (!labourer) throw httpError(404, 'Labourer not found.');
  if (!labourer.is_available) throw httpError(400, 'This labourer is not taking bookings right now.');

  const weekday = weekdayOf(date);
  const [day] = await tx.query(
    'SELECT start_time, end_time FROM availability WHERE labourer_id = $1 AND weekday = $2',
    [labourerId, weekday]
  );
  if (!day) throw httpError(400, 'This labourer does not work on ' + WEEKDAYS[weekday] + '.');
  // Times are HH:MM text, so comparing them as text gives the right order
  if (time < day.start_time || time >= day.end_time) {
    throw httpError(400, 'On ' + WEEKDAYS[weekday] + ' this labourer works from ' +
      day.start_time + ' to ' + day.end_time + '.');
  }
}

router.post('/bookings', requireRole('customer'), async (req, res) => {
  const labourerId = check.idNumber(req.body.labourer_id, 'Labourer');
  const title = check.requiredText(req.body.title, 'Title', 120);
  const details = check.requiredText(req.body.details, 'Details', 2000);
  const address = check.requiredText(req.body.address, 'Address', 300);
  const jobDate = check.dateText(req.body.job_date, 'Date');
  const jobTime = check.timeText(req.body.job_time, 'Time');
  if (jobDate < todayInPakistan()) throw httpError(400, 'The date cannot be in the past.');

  const id = await db.transaction(async (tx) => {
    // Locking the customer's row makes a double click wait, so the check below sees the first booking
    await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
    await checkAvailability(tx, labourerId, jobDate, jobTime);

    const same = await tx.query(
      `SELECT id FROM bookings WHERE customer_id = $1 AND labourer_id = $2
         AND job_date = $3 AND job_time = $4 AND title = $5 AND status = 'Pending'`,
      [req.user.id, labourerId, jobDate, jobTime, title]
    );
    if (same.length > 0) throw httpError(409, 'You have already sent this booking request.');

    const [booking] = await tx.query(
      `INSERT INTO bookings (customer_id, labourer_id, title, details, address, job_date, job_time)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [req.user.id, labourerId, title, details, address, jobDate, jobTime]
    );
    await notify(tx, labourerId, 'New booking request from ' + req.user.full_name + ': ' + title, 'labourer.html');
    return booking.id;
  });
  res.status(201).json({ booking: await findBooking(req.user, id) });
});

router.post('/bookings/:id/status', requireRole('customer', 'labourer'), async (req, res) => {
  const id = check.idNumber(req.params.id);
  const newStatus = check.oneOf(req.body.status, 'Status',
    ['Accepted', 'Declined', 'In Progress', 'Completed', 'Cancelled']);

  await db.transaction(async (tx) => {
    const booking = await lockOwnBooking(tx, req.user, id);
    const allowedFrom = ALLOWED_MOVES[req.user.role][newStatus];
    if (!allowedFrom) {
      throw httpError(403, 'A ' + req.user.role + ' cannot change a booking to ' + newStatus + '.');
    }
    if (!allowedFrom.includes(booking.status)) {
      throw httpError(409, 'This booking is ' + booking.status + ', so it cannot be changed to ' + newStatus + '.');
    }
    if (newStatus === 'Accepted') {
      const waiting = await tx.query(
        "SELECT id FROM quotations WHERE booking_id = $1 AND status = 'Pending'", [id]
      );
      if (waiting.length > 0) {
        throw httpError(409, 'Your quote is waiting for the customer to answer.');
      }
    }

    const changed = await tx.query(
      'UPDATE bookings SET status = $1, updated_at = now() WHERE id = $2 AND status = $3 RETURNING id',
      [newStatus, id, booking.status]
    );
    if (changed.length === 0) throw httpError(409, 'This booking has just been changed. Refresh the page.');

    if (newStatus === 'Declined' || newStatus === 'Cancelled') {
      await tx.query(
        "UPDATE quotations SET status = 'Declined' WHERE booking_id = $1 AND status = 'Pending'", [id]
      );
    }

    const message = 'Booking "' + booking.title + '" is now ' + newStatus + '.';
    if (req.user.role === 'labourer') await notify(tx, booking.customer_id, message, 'customer.html');
    else await notify(tx, booking.labourer_id, message, 'labourer.html');
  });
  res.json({ booking: await findBooking(req.user, id) });
});

// ---------- Quotes ----------

router.post('/bookings/:id/quotes', requireRole('labourer'), async (req, res) => {
  const id = check.idNumber(req.params.id);
  const amount = check.wholeNumber(req.body.amount, 'Amount', 1, MAX_PRICE);
  const note = check.optionalText(req.body.note, 'Note', 500);

  await db.transaction(async (tx) => {
    const booking = await lockOwnBooking(tx, req.user, id);
    if (booking.status !== 'Pending') {
      throw httpError(409, 'You can only send a quote while the booking is Pending.');
    }
    const waiting = await tx.query(
      "SELECT id FROM quotations WHERE booking_id = $1 AND status = 'Pending'", [id]
    );
    if (waiting.length > 0) throw httpError(409, 'You already have a quote waiting for an answer.');

    await tx.query('INSERT INTO quotations (booking_id, amount, note) VALUES ($1, $2, $3)', [id, amount, note]);
    await notify(tx, booking.customer_id,
      req.user.full_name + ' sent a quote of Rs ' + amount.toLocaleString('en-US') + ' for "' + booking.title + '".',
      'customer.html');
  });
  res.status(201).json({ ok: true });
});

router.post('/quotes/:id/respond', requireRole('customer'), async (req, res) => {
  const quoteId = check.idNumber(req.params.id);
  const accept = check.trueOrFalse(req.body.accept, 'Accept');
  const answer = accept ? 'Accepted' : 'Declined';

  await db.transaction(async (tx) => {
    const [found] = await tx.query('SELECT booking_id FROM quotations WHERE id = $1', [quoteId]);
    if (!found) throw httpError(404, 'Quote not found.');
    const booking = await lockOwnBooking(tx, req.user, found.booking_id);
    if (booking.status !== 'Pending') throw httpError(409, 'This booking is no longer Pending.');

    const [quote] = await tx.query(
      "UPDATE quotations SET status = $1 WHERE id = $2 AND status = 'Pending' RETURNING amount",
      [answer, quoteId]
    );
    if (!quote) throw httpError(409, 'This quote has already been answered.');

    if (accept) {
      await tx.query(
        `UPDATE bookings SET status = 'Accepted', agreed_price = $1, updated_at = now()
         WHERE id = $2 AND status = 'Pending'`,
        [quote.amount, booking.id]
      );
    }
    await notify(tx, booking.labourer_id,
      req.user.full_name + ' ' + answer.toLowerCase() + ' your quote for "' + booking.title + '".',
      'labourer.html');
  });
  res.json({ ok: true });
});

// ---------- Reviews and complaints ----------

router.post('/bookings/:id/review', requireRole('customer'), async (req, res) => {
  const id = check.idNumber(req.params.id);
  const rating = check.wholeNumber(req.body.rating, 'Rating', 1, 5);
  const comment = check.optionalText(req.body.comment, 'Comment', 1000);

  await db.transaction(async (tx) => {
    const booking = await lockOwnBooking(tx, req.user, id);
    if (booking.status !== 'Completed') {
      throw httpError(409, 'You can only review a booking after it is Completed.');
    }
    // booking_id is UNIQUE in reviews, so a second review adds nothing
    const added = await tx.query(
      `INSERT INTO reviews (booking_id, customer_id, labourer_id, rating, comment)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (booking_id) DO NOTHING RETURNING id`,
      [id, req.user.id, booking.labourer_id, rating, comment]
    );
    if (added.length === 0) throw httpError(409, 'You have already reviewed this booking.');
    await notify(tx, booking.labourer_id,
      req.user.full_name + ' gave you ' + rating + ' out of 5 for "' + booking.title + '".',
      'labourer.html');
  });
  res.status(201).json({ ok: true });
});

router.post('/bookings/:id/complaints', requireRole('customer'), async (req, res) => {
  const id = check.idNumber(req.params.id);
  const subject = check.requiredText(req.body.subject, 'Subject', 120);
  const details = check.requiredText(req.body.details, 'Details', 2000);

  await db.transaction(async (tx) => {
    const booking = await lockOwnBooking(tx, req.user, id);
    if (!CAN_COMPLAIN.includes(booking.status)) {
      throw httpError(409, 'You cannot complain about a booking that is ' + booking.status + '.');
    }
    const same = await tx.query(
      `SELECT id FROM complaints
       WHERE booking_id = $1 AND subject = $2 AND details = $3 AND status IN ('Open', 'Investigating')`,
      [id, subject, details]
    );
    if (same.length > 0) throw httpError(409, 'You have already sent this complaint.');

    await tx.query(
      'INSERT INTO complaints (booking_id, customer_id, subject, details) VALUES ($1, $2, $3, $4)',
      [id, req.user.id, subject, details]
    );
    await notifyAdmins(tx, 'New complaint from ' + req.user.full_name + ': ' + subject, 'admin.html#complaints');
  });
  res.status(201).json({ ok: true });
});

module.exports = router;

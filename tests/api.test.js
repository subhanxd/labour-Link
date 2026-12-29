// Tests for the whole API. Run with: npm test
// They use a temporary database and a free port, so your own data is not touched.
delete process.env.DATABASE_URL;

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { start } = require('../server');
const { DEMO_PASSWORD } = require('../seed');
const db = require('../db');
const { todayInPakistan, addDays, weekdayOf } = require('../helpers/dates');

const TEST_PASSWORD = 'test-password-1';
const SECRET_FIELDS = /password|file_data|token_hash|scrypt/i;
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
const PDF = Buffer.from('%PDF-1.4\n%%EOF').toString('base64');

let app, address, tempFolder, meta;
let admin, sara, ahmed; // logged in demo accounts

// A small browser: it remembers its cookie. Example: await user.get('/bookings')
class Client {
  async send(method, url, body, rawBody) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (body !== undefined || rawBody !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(address + '/api' + url, {
      method, headers, body: rawBody !== undefined ? rawBody : JSON.stringify(body)
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0];
    const text = await response.text();
    const isJson = (response.headers.get('content-type') || '').includes('json');
    if (isJson) assert.doesNotMatch(text, SECRET_FIELDS_IN_KEYS, method + ' ' + url + ' leaked a private field');
    return { status: response.status, headers: response.headers, text, body: isJson ? JSON.parse(text) : null };
  }
  get(url) { return this.send('GET', url); }
  post(url, body) { return this.send('POST', url, body); }
  put(url, body) { return this.send('PUT', url, body); }
}
// Looks for private names used as JSON keys, on every single answer
const SECRET_FIELDS_IN_KEYS = /"(password|password_hash|file_data|token_hash|sessions)"\s*:/i;

async function expectStatus(promise, status) {
  const answer = await promise;
  assert.equal(answer.status, status, answer.text.slice(0, 300));
  if (status >= 400) assert.equal(typeof answer.body.error, 'string');
  return answer.body;
}

async function login(email, password = DEMO_PASSWORD) {
  const client = new Client();
  client.user = (await expectStatus(client.post('/auth/login', { email, password }), 200)).user;
  return client;
}

let userNumber = 0;
async function register(role, extra = {}) {
  userNumber += 1;
  const client = new Client();
  const details = {
    full_name: 'Test ' + role + ' ' + userNumber,
    email: 'test' + userNumber + '@example.test',
    phone: '0300 1234567',
    password: TEST_PASSWORD,
    role
  };
  if (role === 'labourer') Object.assign(details, { service_id: meta.services[0].id, city: 'Lahore' });
  client.user = (await expectStatus(client.post('/auth/register', { ...details, ...extra }), 201)).user;
  return client;
}

// The next date (from tomorrow) that is, or is not, a Sunday
function nextDate(sunday) {
  let date = addDays(todayInPakistan(), 1);
  while ((weekdayOf(date) === 0) !== sunday) date = addDays(date, 1);
  return date;
}

function jobFor(labourer, extra = {}) {
  return {
    labourer_id: labourer.user.id, title: 'Fix a switch', details: 'It does not work',
    address: 'House 1, Lahore', job_date: nextDate(false), job_time: '10:00', ...extra
  };
}

async function book(customer, labourer, extra) {
  return (await expectStatus(customer.post('/bookings', jobFor(labourer, extra)), 201)).booking;
}

function setStatus(client, booking, status) {
  return client.post('/bookings/' + booking.id + '/status', { status });
}

async function completedBooking(customer, labourer) {
  const booking = await book(customer, labourer);
  for (const status of ['Accepted', 'In Progress', 'Completed']) {
    await expectStatus(setStatus(labourer, booking, status), 200);
  }
  return booking;
}

async function readBooking(client, id) {
  return (await client.get('/bookings')).body.bookings.find((booking) => booking.id === id);
}

async function messagesOf(client) {
  return (await client.get('/notifications')).body.notifications.map((note) => note.message);
}

before(async () => {
  tempFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'labour-link-test-'));
  app = await start(0, path.join(tempFolder, 'data'));
  address = 'http://127.0.0.1:' + app.port;
  meta = (await new Client().get('/meta')).body;
  admin = await login('admin@labourlink.test');
  sara = await login('customer@labourlink.test');
  ahmed = await login('labourer@labourlink.test');
});

after(async () => {
  if (app) await app.stop();
  fs.rmSync(tempFolder, { recursive: true, force: true });
});

test('demo data: meta, accounts and a booking in every status', async () => {
  assert.equal(meta.services.length, 8);
  assert.equal(meta.cities.length, 8);
  const stats = await expectStatus(admin.get('/admin/stats'), 200);
  assert.equal(stats.customers, 3);
  assert.equal(stats.labourers, 12);
  assert.equal(stats.pending_verifications, 1);
  assert.equal(stats.open_complaints, 1);
  for (const [status, total] of Object.entries(stats.bookings_by_status)) assert.ok(total > 0, status);

  const { bookings } = (await admin.get('/bookings')).body;
  const today = todayInPakistan();
  for (const booking of bookings) {
    assert.match(booking.job_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(booking.job_time, /^\d{2}:\d{2}$/);
    assert.notEqual(weekdayOf(booking.job_date), 0);
    assert.equal(booking.other_phone, null, 'admin does not get phones here');
    if (['Pending', 'Accepted'].includes(booking.status)) assert.ok(booking.job_date > today);
    else assert.ok(booking.job_date < today);
  }
});

test('register, log in and log out', async () => {
  const visitor = new Client();
  assert.deepEqual((await visitor.get('/auth/me')).body,
    { user: null, unread_notifications: 0, unread_messages: 0 });

  const customer = await register('customer', { email: 'Mixed.Case@Example.test' });
  assert.deepEqual(Object.keys(customer.user).sort(), ['email', 'full_name', 'id', 'phone', 'role']);
  assert.equal(customer.user.email, 'mixed.case@example.test');
  assert.equal((await customer.get('/auth/me')).body.user.id, customer.user.id);

  const oldCookie = customer.cookie;
  await expectStatus(customer.post('/auth/logout'), 200);
  customer.cookie = oldCookie; // the old cookie must be useless now
  assert.equal((await customer.get('/auth/me')).body.user, null);

  await expectStatus(visitor.post('/auth/login', { email: 'mixed.case@example.test', password: 'wrong-one' }), 401);
  await expectStatus(visitor.post('/auth/login', { email: 'nobody@example.test', password: 'wrong-one' }), 401);
  await login('MIXED.case@example.test', TEST_PASSWORD);

  const answer = await visitor.post('/auth/login', { email: 'mixed.case@example.test', password: TEST_PASSWORD });
  const cookie = answer.headers.get('set-cookie');
  assert.match(cookie, /^ll_session=[a-f0-9]{64};/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
});

test('register checks its input', async () => {
  const visitor = new Client();
  const good = { full_name: 'New Person', email: 'new@example.test', phone: '03001234567', password: TEST_PASSWORD, role: 'customer' };
  const bad = [
    { role: 'admin' }, { password: 'short' }, { email: 'not-an-email' }, { phone: 'abc' }, { full_name: '' },
    { full_name: 'x'.repeat(81) }, { full_name: { a: 1 } }, { full_name: 'a\u0000b' }, { role: 'labourer' },
    { role: 'labourer', service_id: 9999, city: 'Lahore' },
    { role: 'labourer', service_id: meta.services[0].id, city: 'London' }
  ];
  for (const change of bad) await expectStatus(visitor.post('/auth/register', { ...good, ...change }), 400);
  await expectStatus(visitor.post('/auth/register', { ...good, email: 'Customer@labourlink.test' }), 409);

  // The same new email sent twice at once: one works and one is refused
  const both = await Promise.all([visitor.post('/auth/register', good), visitor.post('/auth/register', good)]);
  assert.deepEqual(both.map((answer) => answer.status).sort(), [201, 409]);
});

test('a new labourer works Monday to Saturday, 9 to 6', async () => {
  const labourer = await register('labourer');
  const { profile } = (await labourer.get('/me/profile')).body;
  assert.deepEqual(profile.availability.map((day) => day.weekday), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(profile.availability[0], { weekday: 1, start_time: '09:00', end_time: '18:00' });
  assert.equal(profile.verification_status, 'Not submitted');
  assert.equal(profile.latest_request, null);
});

test('updating your own account', async () => {
  const customer = await register('customer');
  const { user } = await expectStatus(
    customer.send('PATCH', '/auth/me', { full_name: 'New Name', phone: '+92 300 7654321', role: 'admin' }), 200);
  assert.equal(user.full_name, 'New Name');
  assert.equal(user.role, 'customer');
  await expectStatus(new Client().send('PATCH', '/auth/me', { full_name: 'A B', phone: '03001234567' }), 401);
});

test('too many wrong passwords are stopped for that email only', async () => {
  const customer = await register('customer');
  const visitor = new Client();
  for (let i = 0; i < 10; i++) {
    await expectStatus(visitor.post('/auth/login', { email: customer.user.email, password: 'wrong-one' }), 401);
  }
  await expectStatus(visitor.post('/auth/login', { email: customer.user.email, password: TEST_PASSWORD }), 429);
  await login('customer@labourlink.test');
});

test('every private route needs a login and the right role', async () => {
  const visitor = new Client();
  const adminGets = ['/admin/stats', '/admin/users', '/admin/verifications', '/admin/verifications/1/file',
    '/admin/complaints', '/admin/tables', '/admin/tables/users'];
  const privateGets = ['/bookings', '/me/profile', '/conversations', '/messages/2', '/notifications', ...adminGets];
  for (const url of privateGets) await expectStatus(visitor.get(url), 401);
  for (const url of adminGets) {
    await expectStatus(sara.get(url), 403);
    await expectStatus(ahmed.get(url), 403);
  }

  const privatePosts = ['/bookings', '/bookings/1/status', '/bookings/1/quotes', '/bookings/1/review',
    '/bookings/1/complaints', '/quotes/1/respond', '/me/verification', '/messages/2', '/notifications/read'];
  const adminPosts = ['/admin/services', '/admin/users/2/active', '/admin/complaints/1', '/admin/verifications/1/decision'];
  for (const url of [...privatePosts, ...adminPosts]) await expectStatus(visitor.post(url, {}), 401);
  for (const url of adminPosts) {
    await expectStatus(sara.post(url, {}), 403);
    await expectStatus(ahmed.post(url, {}), 403);
  }
  await expectStatus(sara.send('DELETE', '/admin/services/1'), 403);

  await expectStatus(ahmed.post('/bookings', {}), 403);
  await expectStatus(admin.post('/bookings', {}), 403);
  await expectStatus(sara.post('/bookings/1/quotes', {}), 403);
  await expectStatus(ahmed.post('/bookings/1/review', {}), 403);
  await expectStatus(ahmed.post('/bookings/1/complaints', {}), 403);
  await expectStatus(ahmed.post('/quotes/1/respond', { accept: true }), 403);
  await expectStatus(admin.post('/bookings/1/status', { status: 'Accepted' }), 403);
  await expectStatus(sara.get('/me/profile'), 403);
  await expectStatus(sara.put('/me/profile', {}), 403);
  await expectStatus(sara.put('/me/availability', {}), 403);
  await expectStatus(admin.get('/conversations'), 403);
});

test('search filters', async () => {
  const visitor = new Client();
  const search = async (query) => (await expectStatus(visitor.get('/labourers?' + query), 200)).labourers;
  const service = (name) => meta.services.find((item) => item.name === name).id;

  const all = await search('q=&service_id=&city=&min_rating=');
  assert.ok(all.length >= 12);
  const ratings = all.map((card) => card.rating ?? -1);
  assert.deepEqual(ratings, [...ratings].sort((a, b) => b - a), 'best rated first, no rating last');
  assert.deepEqual(Object.keys(all[0]).sort(), ['city', 'daily_rate', 'experience_years', 'full_name', 'id',
    'is_available', 'rating', 'review_count', 'service', 'skills', 'verification_status']);

  assert.equal((await search('q=ahmed'))[0].full_name, 'Ahmed Khan');
  assert.ok((await search('q=GEYSER')).some((card) => card.full_name === 'Bilal Hussain'), 'skill');
  assert.ok((await search('q=weld')).every((card) => card.service === 'Welder'), 'service');
  assert.deepEqual(await search('q=%25'), [], '% is normal text');
  assert.deepEqual(await search("q=' OR 1=1 --"), []);
  assert.ok((await search('service_id=' + service('Plumber') + '&city=Multan')).every((card) => card.city === 'Multan'));
  assert.equal((await search('service_id=' + service('Plumber') + '&city=Multan'))[0].full_name, 'Shahid Afzal');
  const good = await search('min_rating=4.5');
  assert.ok(good.length > 0 && good.every((card) => typeof card.rating === 'number' && card.rating >= 4.5));
  const verified = await search('verified=1');
  assert.ok(verified.length > 0 && verified.every((card) => card.verification_status === 'Verified'));

  for (const query of ['service_id=abc', 'min_rating=9', 'min_rating=x', 'q=a&q=b', 'q=' + 'x'.repeat(101)]) {
    await expectStatus(visitor.get('/labourers?' + query), 400);
  }
});

test('a labourer page shows reviews but no email or phone', async () => {
  const answer = await new Client().get('/labourers/' + ahmed.user.id);
  const { labourer } = answer.body;
  assert.equal(labourer.review_count, 3);
  assert.equal(labourer.rating, 4.7);
  assert.equal(labourer.reviews.length, 3);
  assert.equal(labourer.completed_jobs, 4);
  assert.equal(labourer.availability.length, 6);
  assert.ok(!('email' in labourer) && !('phone' in labourer));
  assert.ok(!answer.text.includes(ahmed.user.phone) && !answer.text.includes('@'));
  await expectStatus(new Client().get('/labourers/' + sara.user.id), 404);
});

test('booking from request to finished', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const booking = await book(customer, labourer);
  assert.equal(booking.status, 'Pending');
  assert.equal(booking.job_date, nextDate(false), 'the date did not move');
  assert.equal(booking.job_time, '10:00');
  assert.equal(booking.other_phone, null);
  assert.ok((await messagesOf(labourer)).some((text) => text.includes('New booking request')));

  for (const status of ['Accepted', 'In Progress', 'Completed']) {
    const answer = await expectStatus(setStatus(labourer, booking, status), 200);
    assert.equal(answer.booking.status, status);
    assert.equal(answer.booking.other_phone, customer.user.phone);
    assert.ok((await messagesOf(customer)).some((text) => text.includes('now ' + status)));
  }
  assert.equal((await readBooking(customer, booking.id)).other_phone, labourer.user.phone);
});

test('moves that are not allowed', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const booking = await book(customer, labourer);

  await expectStatus(setStatus(labourer, booking, 'Pending'), 400);
  await expectStatus(setStatus(labourer, booking, 'Finished'), 400);
  await expectStatus(setStatus(labourer, booking, 'In Progress'), 409);
  await expectStatus(setStatus(labourer, booking, 'Completed'), 409);
  await expectStatus(setStatus(labourer, booking, 'Cancelled'), 403);
  for (const status of ['Accepted', 'Declined', 'In Progress', 'Completed']) {
    await expectStatus(setStatus(customer, booking, status), 403);
  }

  // Other people cannot touch it
  await expectStatus(setStatus(sara, booking, 'Cancelled'), 403);
  await expectStatus(setStatus(ahmed, booking, 'Accepted'), 403);
  await expectStatus(ahmed.post('/bookings/' + booking.id + '/quotes', { amount: 100 }), 403);
  assert.equal(await readBooking(sara, booking.id), undefined);

  await expectStatus(setStatus(labourer, booking, 'Accepted'), 200);
  await expectStatus(setStatus(labourer, booking, 'Declined'), 409);
  await expectStatus(setStatus(labourer, booking, 'In Progress'), 200);
  await expectStatus(setStatus(customer, booking, 'Cancelled'), 409);
  await expectStatus(setStatus(labourer, booking, 'Completed'), 200);
  await expectStatus(setStatus(customer, booking, 'Cancelled'), 409);

  const second = await book(customer, labourer);
  await expectStatus(setStatus(customer, second, 'Cancelled'), 200);
  await expectStatus(setStatus(labourer, second, 'Accepted'), 409);
  const third = await book(customer, labourer);
  assert.equal((await setStatus(labourer, third, 'Declined')).body.booking.other_phone, null);
});

test('double clicks only work once', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const twice = async (action) => (await Promise.all([action(), action()])).map((answer) => answer.status).sort();

  assert.deepEqual(await twice(() => customer.post('/bookings', jobFor(labourer))), [201, 409]);
  const booking = (await customer.get('/bookings')).body.bookings[0];
  const url = '/bookings/' + booking.id;
  assert.deepEqual(await twice(() => labourer.post(url + '/quotes', { amount: 500 })), [201, 409]);
  const quote = (await readBooking(customer, booking.id)).quotes[0];
  assert.deepEqual(await twice(() => customer.post('/quotes/' + quote.id + '/respond', { accept: true })), [200, 409]);
  assert.deepEqual(await twice(() => setStatus(labourer, booking, 'In Progress')), [200, 409]);
  assert.deepEqual(await twice(() => setStatus(labourer, booking, 'Completed')), [200, 409]);
  assert.deepEqual(await twice(() => customer.post(url + '/review', { rating: 5 })), [201, 409]);
  assert.deepEqual(await twice(() => customer.post(url + '/complaints', { subject: 'A', details: 'B' })), [201, 409]);
  const upload = { document_type: 'CNIC', file_name: 'a.png', file_data: PNG };
  assert.deepEqual(await twice(() => labourer.post('/me/verification', upload)), [201, 409]);
});

test('bookings are refused for bad dates, days off and missing fields', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const refuse = async (extra, status = 400) =>
    (await expectStatus(customer.post('/bookings', jobFor(labourer, extra)), status)).error;

  assert.match(await refuse({ job_date: addDays(todayInPakistan(), -1) }), /past/);
  assert.match(await refuse({ job_date: nextDate(true) }), /Sunday/);
  assert.match(await refuse({ job_time: '08:59' }), /09:00 to 18:00/);
  await refuse({ job_time: '18:00' });
  await refuse({ job_date: '2030-02-31' });
  await refuse({ job_date: 'tomorrow' });
  await refuse({ job_time: '25:00' });
  await refuse({ title: '   ' });
  await refuse({ title: 'x'.repeat(121) });
  await refuse({ details: undefined });
  await refuse({ address: null });
  await refuse({ labourer_id: 'abc' });
  await refuse({ labourer_id: 999999 }, 404);
  await refuse({ labourer_id: sara.user.id }, 404);

  // The labourer takes a break, then works on Sundays only
  await expectStatus(labourer.put('/me/availability', { is_available: false, days: [] }), 200);
  assert.match(await refuse({}), /not taking bookings/);
  await expectStatus(labourer.put('/me/availability',
    { is_available: true, days: [{ weekday: 0, start_time: '12:00', end_time: '14:00' }] }), 200);
  await refuse({});
  await book(customer, labourer, { job_date: nextDate(true), job_time: '12:00' });
});

test('today is a valid booking date', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const days = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start_time: '00:00', end_time: '23:59' }));
  await expectStatus(labourer.put('/me/availability', { is_available: true, days }), 200);
  await book(customer, labourer, { job_date: todayInPakistan() });
});

test('quotes: declined, sent again and accepted', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const booking = await book(customer, labourer);
  const url = '/bookings/' + booking.id + '/quotes';

  for (const amount of [0, -5, 1.5, 'abc', null, 99999999999]) await expectStatus(labourer.post(url, { amount }), 400);
  await expectStatus(labourer.post(url, { amount: 5000, note: 'With parts' }), 201);
  await expectStatus(labourer.post(url, { amount: 4000 }), 409);
  await expectStatus(setStatus(labourer, booking, 'Accepted'), 409);

  let [quote] = (await readBooking(customer, booking.id)).quotes;
  assert.equal(quote.status, 'Pending');
  await expectStatus(sara.post('/quotes/' + quote.id + '/respond', { accept: true }), 403);
  await expectStatus(customer.post('/quotes/' + quote.id + '/respond', { accept: 'yes' }), 400);
  await expectStatus(customer.post('/quotes/' + quote.id + '/respond', { accept: false }), 200);
  await expectStatus(customer.post('/quotes/' + quote.id + '/respond', { accept: true }), 409);

  let after = await readBooking(customer, booking.id);
  assert.equal(after.status, 'Pending');
  assert.equal(after.agreed_price, null);

  await expectStatus(labourer.post(url, { amount: 4000 }), 201);
  quote = (await readBooking(customer, booking.id)).quotes[1];
  await expectStatus(customer.post('/quotes/' + quote.id + '/respond', { accept: true }), 200);
  after = await readBooking(customer, booking.id);
  assert.equal(after.status, 'Accepted');
  assert.equal(after.agreed_price, 4000);
  assert.deepEqual(after.quotes.map((item) => item.status), ['Declined', 'Accepted']);
  assert.ok((await messagesOf(labourer)).some((text) => text.includes('accepted your quote')));
  await expectStatus(labourer.post(url, { amount: 3000 }), 409);
});

test('cancelling a booking declines its waiting quote', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const booking = await book(customer, labourer);
  await expectStatus(labourer.post('/bookings/' + booking.id + '/quotes', { amount: 900 }), 201);
  const answer = await expectStatus(setStatus(customer, booking, 'Cancelled'), 200);
  assert.equal(answer.booking.quotes[0].status, 'Declined');
  await expectStatus(customer.post('/quotes/' + answer.booking.quotes[0].id + '/respond', { accept: true }), 409);
});

test('reviews: only when completed, only once', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const waiting = await book(customer, labourer, { job_time: '11:00' });
  await expectStatus(customer.post('/bookings/' + waiting.id + '/review', { rating: 5 }), 409);

  const booking = await completedBooking(customer, labourer);
  const url = '/bookings/' + booking.id + '/review';
  for (const rating of [0, 6, 4.5, undefined]) await expectStatus(customer.post(url, { rating }), 400);
  await expectStatus(sara.post(url, { rating: 1 }), 403);
  await expectStatus(customer.post(url, { rating: 4, comment: 'Good' }), 201);
  await expectStatus(customer.post(url, { rating: 1 }), 409);

  assert.deepEqual((await readBooking(customer, booking.id)).review, { rating: 4, comment: 'Good' });
  const page = (await new Client().get('/labourers/' + labourer.user.id)).body.labourer;
  assert.equal(page.rating, 4);
  assert.equal(page.review_count, 1);
});

test('complaints from the customer to a decision', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const booking = await book(customer, labourer);
  const url = '/bookings/' + booking.id + '/complaints';
  await expectStatus(customer.post(url, { subject: 'Late', details: 'Very late' }), 409);
  await expectStatus(setStatus(labourer, booking, 'Accepted'), 200);
  await expectStatus(customer.post(url, { subject: '', details: 'Very late' }), 400);
  await expectStatus(sara.post(url, { subject: 'Late', details: 'Very late' }), 403);
  await expectStatus(customer.post(url, { subject: 'Late', details: 'Very late' }), 201);
  assert.ok((await messagesOf(admin)).some((text) => text.includes('New complaint from ' + customer.user.full_name)));

  const complaint = (await admin.get('/admin/complaints')).body.complaints[0];
  assert.equal(complaint.booking_title, 'Fix a switch');
  const adminUrl = '/admin/complaints/' + complaint.id;
  await expectStatus(admin.post(adminUrl, { status: 'Resolved', decision: '' }), 400);
  await expectStatus(admin.post(adminUrl, { status: 'Closed' }), 400);
  await expectStatus(admin.post(adminUrl, { status: 'Investigating' }), 200);
  await expectStatus(admin.post(adminUrl, { status: 'Resolved', decision: 'Refund agreed' }), 200);
  await expectStatus(admin.post('/admin/complaints/999999', { status: 'Investigating' }), 404);

  const [saved] = (await readBooking(customer, booking.id)).complaints;
  assert.equal(saved.status, 'Resolved');
  assert.equal(saved.decision, 'Refund agreed');
  assert.equal((await messagesOf(customer)).filter((text) => text.includes('Your complaint')).length, 2);
});

test('verification: upload, reject, upload again, approve', async () => {
  const labourer = await register('labourer');
  const upload = (extra) => labourer.post('/me/verification',
    { document_type: 'CNIC', file_name: 'my "cnic".png', file_data: PNG, ...extra });
  const decide = (id, body) => admin.post('/admin/verifications/' + id + '/decision', body);
  const newest = async () => (await admin.get('/admin/verifications')).body.requests
    .find((request) => request.labourer_id === labourer.user.id);

  await expectStatus(upload({ document_type: 'Passport' }), 400);
  await expectStatus(upload({ file_data: '' }), 400);
  await expectStatus(upload({ file_data: 'data:image/png;base64,' + PNG }), 400);
  await expectStatus(upload({ file_data: Buffer.from('<script>alert(1)</script>').toString('base64') }), 400);
  await expectStatus(upload({ file_data: Buffer.alloc(3 * 1024 * 1024 + 1, 1).toString('base64') }), 400);
  await expectStatus(upload({ file_data: 'A'.repeat(6 * 1024 * 1024) }), 413);

  await expectStatus(upload(), 201);
  await expectStatus(upload(), 409);
  assert.equal((await labourer.get('/me/profile')).body.profile.verification_status, 'Pending');

  let request = await newest();
  const file = await admin.get('/admin/verifications/' + request.id + '/file');
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/png');
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
  await expectStatus(labourer.get('/admin/verifications/' + request.id + '/file'), 403);

  await expectStatus(decide(request.id, { status: 'Rejected', notes: ' ' }), 400);
  await expectStatus(decide(request.id, { status: 'Pending' }), 400);
  await expectStatus(decide(request.id, { status: 'Rejected', notes: 'Not clear' }), 200);
  await expectStatus(decide(request.id, { status: 'Verified' }), 409);
  let { profile } = (await labourer.get('/me/profile')).body;
  assert.equal(profile.verification_status, 'Rejected');
  assert.equal(profile.latest_request.admin_notes, 'Not clear');

  // The biggest file that is allowed: 3 MB
  const bigPdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(3 * 1024 * 1024 - 9, 7)]);
  await expectStatus(upload({ document_type: 'Trade certificate', file_name: 'c.pdf', file_data: bigPdf.toString('base64') }), 201);
  request = await newest();
  const response = await fetch(address + '/api/admin/verifications/' + request.id + '/file', { headers: { Cookie: admin.cookie } });
  assert.equal(response.headers.get('content-type'), 'application/pdf');
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(bigPdf), 'the same file comes back');

  const both = await Promise.all([decide(request.id, { status: 'Verified' }), decide(request.id, { status: 'Verified' })]);
  assert.deepEqual(both.map((answer) => answer.status).sort(), [200, 409]);
  profile = (await labourer.get('/me/profile')).body.profile;
  assert.equal(profile.verification_status, 'Verified');
  await expectStatus(upload({ file_data: PDF }), 409);
  assert.equal((await messagesOf(labourer)).filter((text) => text.includes('Your document')).length, 2);
  await expectStatus(decide(999999, { status: 'Verified' }), 404);
});

test('editing the labourer profile', async () => {
  const labourer = await register('labourer');
  const good = { service_id: meta.services[1].id, city: 'Quetta', skills: ['Doors', ' Windows ', 'Doors', ''],
    experience_years: 4, bio: 'Hello', daily_rate: 2500 };
  await expectStatus(labourer.put('/me/profile', good), 200);
  const { profile } = (await labourer.get('/me/profile')).body;
  assert.deepEqual(profile.skills, ['Doors', 'Windows']);
  assert.equal(profile.daily_rate, 2500);

  const bad = [{ service_id: 9999 }, { city: 'Paris' }, { skills: 'Doors' }, { skills: ['a,b'] }, { skills: [5] },
    { experience_years: 61 }, { daily_rate: -1 }, { bio: 'x'.repeat(1001) }];
  for (const change of bad) await expectStatus(labourer.put('/me/profile', { ...good, ...change }), 400);

  const day = { weekday: 1, start_time: '09:00', end_time: '17:00' };
  for (const days of ['x', [null], [day, day], [{ ...day, end_time: '09:00' }], [{ ...day, weekday: 7 }]]) {
    await expectStatus(labourer.put('/me/availability', { is_available: true, days }), 400);
  }
  assert.equal((await labourer.get('/me/profile')).body.profile.availability.length, 6, 'nothing was lost');
});

test('a suspended user is locked out until activated again', async () => {
  const labourer = await register('labourer');
  const url = '/admin/users/' + labourer.user.id + '/active';
  await expectStatus(admin.post(url, { is_active: 'no' }), 400);
  await expectStatus(admin.post(url, { is_active: false }), 200);

  await expectStatus(labourer.get('/me/profile'), 401);
  await expectStatus(new Client().post('/auth/login', { email: labourer.user.email, password: TEST_PASSWORD }), 403);
  await expectStatus(new Client().get('/labourers/' + labourer.user.id), 404);
  const { labourers } = (await new Client().get('/labourers')).body;
  assert.ok(!labourers.some((card) => card.id === labourer.user.id));
  await expectStatus(sara.post('/bookings', jobFor(labourer)), 404);
  await expectStatus(sara.post('/messages/' + labourer.user.id, { body: 'Hello' }), 403);

  await expectStatus(admin.post(url, { is_active: true }), 200);
  await login(labourer.user.email, TEST_PASSWORD);
  await expectStatus(admin.post('/admin/users/' + admin.user.id + '/active', { is_active: false }), 403);
  await expectStatus(admin.post('/admin/users/999999/active', { is_active: false }), 404);
});

test('message rules', async () => {
  const customer = await register('customer');
  const labourer = await register('labourer');
  const toLabourer = '/messages/' + labourer.user.id;
  const toCustomer = '/messages/' + customer.user.id;

  await expectStatus(labourer.post(toCustomer, { body: 'Hi' }), 403);
  await expectStatus(labourer.get(toCustomer), 403);
  await expectStatus(customer.post(toLabourer, { body: ' ' }), 400);
  await expectStatus(customer.post(toLabourer, { body: 'x'.repeat(2001) }), 400);
  const { message } = await expectStatus(customer.post(toLabourer, { body: 'Hello <b>' }), 201);
  assert.equal(message.sender_id, customer.user.id);

  assert.equal((await labourer.get('/auth/me')).body.unread_messages, 1);
  const [conversation] = (await labourer.get('/conversations')).body.conversations;
  assert.equal(conversation.user_id, customer.user.id);
  assert.equal(conversation.last_message, 'Hello <b>');
  assert.equal(conversation.unread, 1);

  const chat = await expectStatus(labourer.get(toCustomer), 200);
  assert.deepEqual(Object.keys(chat.user).sort(), ['full_name', 'id', 'role']);
  assert.equal(chat.messages.length, 1);
  assert.equal((await labourer.get('/auth/me')).body.unread_messages, 0);
  await expectStatus(labourer.post(toCustomer, { body: 'Hi' }), 201);

  // A booking also opens the conversation
  const other = await register('customer');
  await book(other, labourer);
  await expectStatus(labourer.post('/messages/' + other.user.id, { body: 'Hi' }), 201);

  await expectStatus(customer.post('/messages/' + sara.user.id, { body: 'Hi' }), 403);
  await expectStatus(customer.post('/messages/' + admin.user.id, { body: 'Hi' }), 403);
  await expectStatus(customer.post('/messages/' + customer.user.id, { body: 'Hi' }), 403);
  await expectStatus(customer.post('/messages/999999', { body: 'Hi' }), 404);
  await expectStatus(admin.post(toLabourer, { body: 'Hi' }), 403);
});

test('notifications can be marked as read', async () => {
  const labourer = await register('labourer');
  await book(await register('customer'), labourer);
  assert.equal((await labourer.get('/auth/me')).body.unread_notifications, 1);
  const [note] = (await labourer.get('/notifications')).body.notifications;
  assert.equal(note.link, 'labourer.html');
  assert.equal(note.is_read, false);
  await expectStatus(labourer.post('/notifications/read'), 200);
  assert.equal((await labourer.get('/auth/me')).body.unread_notifications, 0);
});

test('services can be added and removed', async () => {
  const { service } = await expectStatus(admin.post('/admin/services', { name: 'Tiler' }), 201);
  await expectStatus(admin.post('/admin/services', { name: 'tiler' }), 409);
  await expectStatus(admin.post('/admin/services', { name: '' }), 400);
  await expectStatus(admin.send('DELETE', '/admin/services/' + service.id), 200);
  await expectStatus(admin.send('DELETE', '/admin/services/' + service.id), 404);
  await expectStatus(admin.send('DELETE', '/admin/services/' + meta.services[0].id), 409);
});

test('the database viewer hides private data', async () => {
  const { tables } = await expectStatus(admin.get('/admin/tables'), 200);
  assert.equal(tables.length, 11);
  assert.ok(!tables.some((table) => table.name === 'sessions'));
  for (const { name, rows } of tables) {
    const table = await expectStatus(admin.get('/admin/tables/' + name), 200);
    assert.equal(table.rows.length, Math.min(rows, 100), name);
    assert.ok(!table.columns.some((column) => SECRET_FIELDS.test(column)), name);
    if (table.rows.length > 0) assert.deepEqual(Object.keys(table.rows[0]), table.columns);
  }
  for (const name of ['sessions', 'pg_shadow', 'constructor', '__proto__', 'users;drop table users', 'USERS']) {
    await expectStatus(admin.get('/admin/tables/' + encodeURIComponent(name)), 404);
  }

  // Compare with the real hashes, in case one hides under another name
  const [{ password_hash }] = await db.query('SELECT password_hash FROM users WHERE id = $1', [sara.user.id]);
  for (const url of ['/admin/users', '/admin/tables/users', '/bookings']) {
    assert.ok(!(await admin.get(url)).text.includes(password_hash));
  }
});

test('bad requests give a clear JSON error, never a 500', async () => {
  for (const id of ['abc', '0', '-1', '1.5', '99999999999', '%00', '1%20OR%201=1']) {
    await expectStatus(new Client().get('/labourers/' + id), 400);
    await expectStatus(sara.post('/bookings/' + id + '/status', { status: 'Cancelled' }), 400);
    await expectStatus(sara.get('/messages/' + id), 400);
    await expectStatus(admin.get('/admin/verifications/' + id + '/file'), 400);
  }
  await expectStatus(new Client().get('/labourers/%E0%A4%A'), 400);
  await expectStatus(sara.post('/bookings/999999/status', { status: 'Cancelled' }), 404);
  await expectStatus(sara.post('/quotes/999999/respond', { accept: true }), 404);
  await expectStatus(admin.get('/admin/verifications/999999/file'), 404);
  await expectStatus(new Client().get('/nothing-here'), 404);

  for (const raw of ['{bad json', 'null', '"text"', '[]', '']) {
    await expectStatus(new Client().send('POST', '/auth/login', undefined, raw), 400);
    await expectStatus(sara.send('POST', '/bookings', undefined, raw), 400);
  }
  await expectStatus(new Client().post('/auth/login', { email: 'a', password: 'x'.repeat(60000) }), 413);
});

test('security headers and files outside public', async () => {
  const answer = await new Client().get('/meta');
  assert.equal(answer.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(answer.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.ok(answer.headers.get('content-security-policy'));
  assert.equal(answer.headers.get('x-powered-by'), null);

  // http.get keeps the ".." that fetch would remove
  const status = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: app.port, path: '/../seed.js' }, (res) => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject);
  });
  assert.ok(status >= 400);
});

test('a second program cannot open the same database', () => {
  assert.throws(() => db.lockDataFolder(path.join(tempFolder, 'data')), /already in use/);
});

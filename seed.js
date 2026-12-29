// Demo data. server.js calls seedIfEmpty() when it starts.
// "npm run reset" deletes the local database and fills it again.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const db = require('./db');
const crypto = require('crypto');
const { hashPassword } = require('./helpers/password');
const { IS_ONLINE } = require('./helpers/online');
const { todayInPakistan, addDays, weekdayOf } = require('./helpers/dates');

// Every demo account uses this password. Demo only: never use it for a real website.
const DEMO_PASSWORD = 'Labour123!';

const SERVICES = ['Electrician', 'Plumber', 'Painter', 'Carpenter', 'Mason', 'AC Technician', 'Welder', 'Gardener'];

const ADMIN = { name: 'Labour Link Admin', email: 'admin@labourlink.test', phone: '0300 5550100' };

const CUSTOMERS = [
  { key: 'sara', name: 'Sara Malik', email: 'customer@labourlink.test', phone: '0300 5550101' },
  { key: 'hamza', name: 'Hamza Siddiqui', email: 'hamza.siddiqui@labourlink.test', phone: '0321 5550102' },
  { key: 'ayesha', name: 'Ayesha Farooq', email: 'ayesha.farooq@labourlink.test', phone: '0333 5550103' }
];

const LABOURERS = [
  { key: 'ahmed', name: 'Ahmed Khan', email: 'labourer@labourlink.test', service: 'Electrician', city: 'Islamabad',
    skills: 'House wiring, UPS installation, Fan repair, Breaker boards', years: 9, rate: 3500, status: 'Verified',
    bio: 'I have done house wiring in Islamabad for nine years, mostly in G and F sectors. I bring my own tools and tell you the cost before I start.' },
  { key: 'bilal', name: 'Bilal Hussain', email: 'bilal.hussain@labourlink.test', service: 'Plumber', city: 'Rawalpindi',
    skills: 'Leak repair, Water motor fitting, Bathroom fitting, Geyser installation', years: 7, rate: 2800, status: 'Verified',
    bio: 'Plumber based in Satellite Town. I repair leaks, fit water motors and install geysers. Emergency calls are welcome.' },
  { key: 'usman', name: 'Usman Tariq', email: 'usman.tariq@labourlink.test', service: 'Painter', city: 'Lahore',
    skills: 'Interior painting, Exterior weather coat, Wall putty, Polish work', years: 12, rate: 3000, status: 'Verified',
    bio: 'My brother and I paint houses and shops across Lahore. We cover the furniture and clean up when the work is done.' },
  { key: 'ghulam', name: 'Ghulam Rasool', email: 'ghulam.rasool@labourlink.test', service: 'Carpenter', city: 'Lahore',
    skills: 'Kitchen cabinets, Doors, Wardrobes, Furniture repair', years: 21, rate: 4000, status: 'Verified',
    bio: 'I learned carpentry from my father in Ichhra. I make cabinets, doors and wardrobes, and I also repair old furniture.' },
  { key: 'zahid', name: 'Zahid Mehmood', email: 'zahid.mehmood@labourlink.test', service: 'Mason', city: 'Rawalpindi',
    skills: 'Brick work, Plaster, Tile fixing, Boundary walls', years: 15, rate: 2700, status: 'Not submitted',
    bio: 'Mason for brick work, plaster and floor tiles. I can bring one or two helpers for bigger jobs.' },
  { key: 'faisal', name: 'Faisal Qureshi', email: 'faisal.qureshi@labourlink.test', service: 'AC Technician', city: 'Karachi',
    skills: 'AC installation, Gas refill, AC service, Fridge repair', years: 8, rate: 4500, status: 'Verified',
    bio: 'I install and service split ACs in Gulshan, Clifton and DHA. I check the gas pressure in front of you.' },
  { key: 'imran', name: 'Imran Shah', email: 'imran.shah@labourlink.test', service: 'Welder', city: 'Peshawar',
    skills: 'Gates, Window grills, Steel stairs', years: 5, rate: 3200, status: 'Rejected',
    bio: 'I make and repair gates, window grills and steel stairs at my workshop near Kohat Road, or at your home.' },
  { key: 'rashid', name: 'Rashid Ali', email: 'rashid.ali@labourlink.test', service: 'Gardener', city: 'Islamabad',
    skills: 'Lawn care, Hedge cutting, Seasonal plants, Kitchen garden', years: 11, rate: 2000, status: 'Verified',
    bio: 'I look after home gardens in Islamabad. I can visit once or keep a weekly day for your lawn.' },
  { key: 'nadeem', name: 'Nadeem Abbas', email: 'nadeem.abbas@labourlink.test', service: 'Electrician', city: 'Faisalabad',
    skills: 'House wiring, Solar panels, Motor winding', years: 6, rate: 3000, status: 'Pending',
    bio: 'Electrician in Faisalabad. I do home wiring and fit small solar systems with batteries.' },
  { key: 'shahid', name: 'Shahid Afzal', email: 'shahid.afzal@labourlink.test', service: 'Plumber', city: 'Multan',
    skills: 'Pipe fitting, Drain cleaning, Water tank cleaning', years: 4, rate: 2200, status: 'Not submitted',
    bio: 'I do pipe fitting, blocked drains and water tank cleaning in Multan Cantt and nearby areas.' },
  { key: 'samad', name: 'Abdul Samad', email: 'abdul.samad@labourlink.test', service: 'AC Technician', city: 'Quetta',
    skills: 'Gas heater repair, AC service, Geyser repair', years: 10, rate: 3300, status: 'Verified',
    bio: 'In summer I service ACs and in winter I repair heaters and geysers. I have worked all over Quetta.' },
  { key: 'kamran', name: 'Kamran Yousaf', email: 'kamran.yousaf@labourlink.test', service: 'Painter', city: 'Karachi',
    skills: 'Interior painting, Wallpaper, Stencil design', years: 3, rate: 2500, status: 'Not submitted', available: false,
    bio: 'I paint rooms and do stencil designs on feature walls. I am busy with a large project at the moment.' }
];

// day: days from today (minus = past). price: agreed price. quote: a quote still waiting.
// refused: an earlier quote that the customer declined.
const BOOKINGS = [
  // Finished jobs
  { customer: 'sara', labourer: 'ahmed', day: -48, time: '10:00', status: 'Completed', price: 7000,
    title: 'Rewire two bedrooms', details: 'The wiring in two bedrooms is old and the breaker trips. Please replace the wires and sockets.',
    address: 'House 14, Street 32, G-10/2, Islamabad', review: [5, 'Very neat work and he explained everything. The breaker has not tripped since.'] },
  { customer: 'hamza', labourer: 'ahmed', day: -35, time: '11:30', status: 'Completed', price: 3500,
    title: 'Install UPS and batteries', details: 'New UPS and one battery to connect to the fans and lights on the ground floor.',
    address: 'Flat 6, Al-Safa Heights, F-11, Islamabad', review: [5, 'Came on time and finished in three hours.'] },
  { customer: 'ayesha', labourer: 'ahmed', day: -20, time: '15:00', status: 'Completed', price: 2500,
    title: 'Repair three ceiling fans', details: 'Three fans are slow and one makes a noise.',
    address: 'House 9, Street 11, I-8/3, Islamabad', review: [4, 'Good work, he was a little late because of traffic.'] },
  { customer: 'sara', labourer: 'bilal', day: -31, time: '09:30', status: 'Completed', price: 3200,
    title: 'Fix leaking kitchen pipe', details: 'Water is leaking under the kitchen sink and the cabinet is wet.',
    address: 'House 14, Street 32, G-10/2, Islamabad', review: [5, 'Found the leak quickly and changed the pipe the same day.'] },
  { customer: 'hamza', labourer: 'bilal', day: -16, time: '12:00', status: 'Completed', price: 4500,
    title: 'Install new geyser', details: 'A 35 gallon gas geyser needs to be fitted on the roof.',
    address: 'House 220, Block D, Satellite Town, Rawalpindi', review: [4, 'The geyser works well. Fair price.'] },
  { customer: 'ayesha', labourer: 'usman', day: -40, time: '09:00', status: 'Completed', price: 26000,
    title: 'Paint drawing room and lounge', details: 'Two rooms, off white colour, walls need putty first.',
    address: 'House 51, Block J, Johar Town, Lahore', review: [5, 'Beautiful finish and they cleaned everything afterwards.'] },
  { customer: 'hamza', labourer: 'usman', day: -12, time: '10:00', status: 'Completed', price: 14000,
    title: 'Paint shop front', details: 'Shop front and shutter need fresh paint before opening.',
    address: 'Shop 3, Main Market, Gulberg II, Lahore', review: [3, 'The paint is fine but it took one day more than planned.'] },
  { customer: 'ayesha', labourer: 'ghulam', day: -27, time: '10:30', status: 'Completed', price: 38000,
    title: 'Build bedroom wardrobe', details: 'Three door wardrobe, 7 feet high, with two drawers.',
    address: 'House 51, Block J, Johar Town, Lahore', review: [5, 'Excellent carpenter. The wardrobe is strong and looks great.'] },
  { customer: 'hamza', labourer: 'faisal', day: -23, time: '14:00', status: 'Completed', price: 6000,
    title: 'Service two split ACs', details: 'Full service of two 1.5 ton ACs and a gas check.',
    address: 'Flat 12B, Block 5, Clifton, Karachi', review: [5, 'Both ACs cool properly now. Very professional.'] },
  { customer: 'sara', labourer: 'rashid', day: -10, time: '09:00', status: 'Completed', price: 2000,
    title: 'Trim hedges and cut the lawn', details: 'Front lawn and the hedge along the wall.',
    address: 'House 14, Street 32, G-10/2, Islamabad', review: [4, 'The garden looks tidy again.'] },
  { customer: 'ayesha', labourer: 'zahid', day: -18, time: '09:00', status: 'Completed', price: 11000,
    title: 'Fix bathroom tiles', details: 'About 12 tiles are loose in the bathroom.',
    address: 'House 78, Lane 4, Chaklala Scheme 3, Rawalpindi', review: [4, 'Strong work and reasonable price.'] },
  // No review yet, so it can be reviewed in a demo
  { customer: 'sara', labourer: 'ahmed', day: -4, time: '16:00', status: 'Completed', price: 1800,
    title: 'Change main breaker', details: 'The main breaker is hot and needs to be changed.',
    address: 'House 14, Street 32, G-10/2, Islamabad' },
  // Work going on now
  { customer: 'sara', labourer: 'ghulam', day: -1, time: '10:00', status: 'In Progress', price: 22000,
    title: 'Repair kitchen cabinets', details: 'Four cabinet doors are broken and the hinges need changing.',
    address: 'House 7, Block C, Model Town, Lahore', refused: 28000 },
  { customer: 'hamza', labourer: 'ahmed', day: -1, time: '11:00', status: 'In Progress', price: 5500,
    title: 'Fit new lights in the lounge', details: 'Eight ceiling lights and one dimmer switch.',
    address: 'Flat 6, Al-Safa Heights, F-11, Islamabad' },
  // Coming up
  { customer: 'sara', labourer: 'ahmed', day: 3, time: '10:00', status: 'Accepted', price: 4000,
    title: 'Wiring for new water motor', details: 'A new line and switch are needed for the water motor on the roof.',
    address: 'House 14, Street 32, G-10/2, Islamabad' },
  { customer: 'ayesha', labourer: 'samad', day: 5, time: '12:00', status: 'Accepted', price: 3000,
    title: 'Repair two gas heaters', details: 'Two heaters do not light properly.',
    address: 'House 19, Jinnah Town, Quetta' },
  // Waiting for an answer
  { customer: 'sara', labourer: 'bilal', day: 4, time: '11:00', status: 'Pending', quote: [5200, 'Price includes the new mixer and fitting.'],
    title: 'Replace bathroom mixer and shower', details: 'The old mixer drips and the shower head is broken.',
    address: 'House 14, Street 32, G-10/2, Islamabad' },
  { customer: 'ayesha', labourer: 'ahmed', day: 6, time: '14:00', status: 'Pending',
    title: 'Check wiring before Eid lights', details: 'Please check the outside sockets and the breaker board.',
    address: 'House 9, Street 11, I-8/3, Islamabad' },
  { customer: 'hamza', labourer: 'faisal', day: 7, time: '10:00', status: 'Pending',
    title: 'Move AC to another room', details: 'One split AC has to be moved from the lounge to the bedroom.',
    address: 'Flat 12B, Block 5, Clifton, Karachi' },
  // Did not go ahead
  { customer: 'sara', labourer: 'usman', day: -8, time: '09:00', status: 'Cancelled',
    title: 'Paint boundary wall', details: 'Outside wall, about 60 feet long, weather coat.',
    address: 'House 7, Block C, Model Town, Lahore' },
  { customer: 'hamza', labourer: 'imran', day: -14, time: '13:00', status: 'Declined',
    title: 'Repair main gate', details: 'The lower hinge of the main gate is broken.',
    address: 'House 33, Street 6, Hayatabad Phase 2, Peshawar' }
];

// hours: how long ago the message was sent. The newest ones are left unread.
const MESSAGES = [
  { from: 'sara', to: 'ahmed', hours: 80, text: 'Assalam o alaikum, can you also do the wiring for a new water motor?' },
  { from: 'ahmed', to: 'sara', hours: 79, text: 'Walaikum assalam. Yes, I can. How far is the motor from the main board?' },
  { from: 'sara', to: 'ahmed', hours: 78, text: 'About 40 feet, it is on the roof.' },
  { from: 'ahmed', to: 'sara', hours: 77, text: 'Fine, I will bring the wire with me. Please send a booking for the day you like.' },
  { from: 'sara', to: 'ahmed', hours: 5, text: 'Booking sent. Please come before 11 if possible.', unread: true },
  { from: 'bilal', to: 'sara', hours: 3, text: 'I have sent the quote for the bathroom. The mixer is a good local brand.', unread: true },
  { from: 'ayesha', to: 'samad', hours: 30, text: 'Do you bring the heater parts yourself?' },
  { from: 'samad', to: 'ayesha', hours: 29, text: 'Yes, I carry the common parts. You only pay for what is used.' },
  { from: 'hamza', to: 'faisal', hours: 9, text: 'Will moving the AC need new copper pipe?', unread: true }
];

// ---------- Small demo documents ----------

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([size, body, checksum]);
}

// A plain picture of a card: a green band, a photo box and some grey lines
function makeDemoPng() {
  const width = 320;
  const height = 200;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3, 245); // near white
    row[0] = 0; // no PNG filter on this row
    for (let x = 0; x < width; x++) {
      let colour = null;
      if (y < 36) colour = [22, 101, 72];
      else if (x > 20 && x < 100 && y > 60 && y < 160) colour = [170, 180, 185];
      else if (x > 125 && x < 290 && y > 60 && y % 24 < 6) colour = [120, 130, 135];
      if (colour) row.set(colour, 1 + x * 3);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits per colour, RGB
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

// A one page PDF with a few lines of text
function makeDemoPdf(lines) {
  const text = lines.map((line) => '(' + line.replace(/[()\\]/g, '\\$&') + ') Tj T*').join('\n');
  const content = 'BT /F1 16 Tf 24 TL 60 760 Td\n' + text + '\nET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let pdf = '%PDF-1.4\n';
  const positions = [];
  objects.forEach((object, index) => {
    positions.push(pdf.length);
    pdf += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
  });
  const tableStart = pdf.length;
  pdf += 'xref\n0 6\n0000000000 65535 f \n';
  for (const position of positions) pdf += String(position).padStart(10, '0') + ' 00000 n \n';
  pdf += 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + tableStart + '\n%%EOF\n';
  return Buffer.from(pdf, 'latin1');
}

// ---------- Adding the rows ----------

async function addUser(tx, person, role, passwordHash, daysAgo) {
  const [user] = await tx.query(
    `INSERT INTO users (full_name, email, phone, password_hash, role, created_at)
     VALUES ($1, $2, $3, $4, $5, now() - $6::integer * interval '1 day') RETURNING id`,
    [person.name, person.email, person.phone, passwordHash, role, daysAgo]
  );
  return user.id;
}

async function addNotification(tx, userId, message, link, hoursAgo, isRead) {
  await tx.query(
    `INSERT INTO notifications (user_id, message, link, is_read, created_at)
     VALUES ($1, $2, $3, $4, now() - $5::integer * interval '1 hour')`,
    [userId, message, link, isRead, hoursAgo]
  );
}

async function addLabourerDetails(tx, person, userId, serviceId, adminId) {
  await tx.query(
    `INSERT INTO labourer_profiles
       (user_id, service_id, city, skills, experience_years, bio, daily_rate, is_available, verification_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [userId, serviceId, person.city, person.skills, person.years, person.bio, person.rate,
      person.available !== false, person.status]
  );
  for (let weekday = 1; weekday <= 6; weekday++) {
    await tx.query(
      `INSERT INTO availability (labourer_id, weekday, start_time, end_time) VALUES ($1, $2, '09:00', '18:00')`,
      [userId, weekday]
    );
  }
  if (person.status === 'Not submitted') return;

  const isRejected = person.status === 'Rejected';
  const isPending = person.status === 'Pending';
  const document = isRejected
    ? { type: 'CNIC', name: 'cnic-front.png', mime: 'image/png', data: makeDemoPng() }
    : { type: 'Trade certificate', name: 'trade-certificate.pdf', mime: 'application/pdf',
        data: makeDemoPdf(['DEMO DOCUMENT - NOT REAL', 'Trade certificate', 'Name: ' + person.name,
          'Trade: ' + person.service, 'City: ' + person.city]) };
  const notes = isRejected ? 'The picture is not clear. Please upload a sharper photo of your CNIC.' : '';
  await tx.query(
    `INSERT INTO verification_requests
       (labourer_id, document_type, file_name, file_type, file_data, status, admin_notes, reviewed_by, created_at, reviewed_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() - $9::integer * interval '1 day',
             CASE WHEN $6::text = 'Pending' THEN NULL ELSE now() - ($9::integer - 1) * interval '1 day' END)`,
    [userId, document.type, document.name, document.mime, document.data, person.status, notes,
      isPending ? null : adminId, isPending ? 1 : 60]
  );
}

// Nobody in the demo works on Sunday, so move the job by one day if needed
function demoDate(day) {
  const date = addDays(todayInPakistan(), day);
  if (weekdayOf(date) !== 0) return date;
  return addDays(date, day < 0 ? -1 : 1);
}

async function addBooking(tx, job, ids) {
  // Old jobs were booked four days before the work, new ones a day or two ago
  const bookedDaysAgo = job.day < 0 ? 4 - job.day : 1 + (job.day % 2);
  const [booking] = await tx.query(
    `INSERT INTO bookings (customer_id, labourer_id, title, details, address, job_date, job_time,
                           agreed_price, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() - $10::integer * interval '1 day',
             now() - $11::integer * interval '1 day') RETURNING id`,
    [ids[job.customer], ids[job.labourer], job.title, job.details, job.address, demoDate(job.day), job.time,
      job.price || null, job.status, bookedDaysAgo, Math.max(0, -job.day)]
  );

  const quotes = [];
  if (job.refused) quotes.push([job.refused, 'Includes all material.', 'Declined']);
  if (job.price) quotes.push([job.price, 'Includes material and labour.', 'Accepted']);
  if (job.quote) quotes.push([job.quote[0], job.quote[1], 'Pending']);
  for (let i = 0; i < quotes.length; i++) {
    const [amount, note, status] = quotes[i];
    await tx.query(
      `INSERT INTO quotations (booking_id, amount, note, status, created_at)
       VALUES ($1, $2, $3, $4, now() - $5::integer * interval '1 day' + $6::integer * interval '2 hours')`,
      [booking.id, amount, note, status, bookedDaysAgo, i + 1]
    );
  }

  if (job.review) {
    await tx.query(
      `INSERT INTO reviews (booking_id, customer_id, labourer_id, rating, comment, created_at)
       VALUES ($1, $2, $3, $4, $5, now() - $6::integer * interval '1 day')`,
      [booking.id, ids[job.customer], ids[job.labourer], job.review[0], job.review[1], -job.day - 1]
    );
  }
  return booking.id;
}

async function addComplaint(tx, bookingId, customerId, subject, details, status, decision, daysAgo) {
  await tx.query(
    `INSERT INTO complaints (booking_id, customer_id, subject, details, status, decision, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() - $7::integer * interval '1 day', now() - $7::integer * interval '1 day')`,
    [bookingId, customerId, subject, details, status, decision, daysAgo]
  );
}

async function seed(tx, passwordHash, admin, adminHash) {
  const serviceIds = {};
  for (const name of SERVICES) {
    // The services may already be there if only the users were removed
    const [service] = await tx.query(
      'INSERT INTO services (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = excluded.name RETURNING id',
      [name]
    );
    serviceIds[name] = service.id;
  }

  const adminId = await addUser(tx, admin, 'admin', adminHash, 120);
  const ids = {}; // key -> user id
  for (const person of CUSTOMERS) ids[person.key] = await addUser(tx, person, 'customer', passwordHash, 75);
  for (let i = 0; i < LABOURERS.length; i++) {
    const person = { ...LABOURERS[i], phone: '0345 55502' + String(i + 1).padStart(2, '0') };
    ids[person.key] = await addUser(tx, person, 'labourer', passwordHash, 100 - i);
    await addLabourerDetails(tx, person, ids[person.key], serviceIds[person.service], adminId);
  }

  const bookingIds = {}; // title -> booking id
  for (const job of BOOKINGS) bookingIds[job.title] = await addBooking(tx, job, ids);

  await addComplaint(tx, bookingIds['Paint shop front'], ids.hamza, 'Work finished late',
    'The painting was agreed for one day but it took two, and my shop opened late.', 'Open', '', 2);
  await addComplaint(tx, bookingIds['Trim hedges and cut the lawn'], ids.sara, 'Garden waste was left behind',
    'The cut branches were left near the gate and I had to call someone to take them away.', 'Resolved',
    'Rashid came back and collected the waste. Both sides agreed.', 9);

  for (const message of MESSAGES) {
    await tx.query(
      `INSERT INTO messages (sender_id, receiver_id, body, is_read, created_at)
       VALUES ($1, $2, $3, $4, now() - $5::integer * interval '1 hour')`,
      [ids[message.from], ids[message.to], message.text, !message.unread, message.hours]
    );
  }

  await addNotification(tx, ids.sara, 'Booking "Change main breaker" is now Completed.', 'customer.html', 90, true);
  await addNotification(tx, ids.sara, 'Bilal Hussain sent a quote of Rs 5,200 for "Replace bathroom mixer and shower".',
    'customer.html', 4, false);
  await addNotification(tx, ids.ahmed, 'New booking request from Ayesha Farooq: Check wiring before Eid lights',
    'labourer.html', 20, false);
  await addNotification(tx, ids.imran, 'Your document was rejected: The picture is not clear. Please upload a sharper photo of your CNIC.',
    'labourer.html#verification', 24 * 59, false);
  await addNotification(tx, adminId, 'New complaint from Hamza Siddiqui: Work finished late', 'admin.html#complaints', 48, false);
  await addNotification(tx, adminId, 'New verification request from Nadeem Abbas.', 'admin.html#verification', 24, false);
}

async function seedIfEmpty() {
  const [users] = await db.query('SELECT COUNT(*) AS total FROM users');
  if (users.total > 0) return;
  console.log('Adding demo data...');
  let passwordHash = await hashPassword(DEMO_PASSWORD);
  let admin = ADMIN;
  let adminHash = passwordHash;
  if (IS_ONLINE) {
    // Online, the admin login is private and nobody can log in as the sample people
    passwordHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
    admin = { ...ADMIN, email: process.env.ADMIN_EMAIL.trim().toLowerCase() };
    adminHash = await hashPassword(process.env.ADMIN_PASSWORD);
  }
  await db.transaction((tx) => seed(tx, passwordHash, admin, adminHash)); // all of it or none of it
}

// ---------- npm run reset ----------

async function reset() {
  if (process.env.DATABASE_URL) {
    throw new Error('Reset only works on the built-in database. To reset your own PostgreSQL server,\n' +
      'delete and create its database yourself, then run "npm start".');
  }
  const folderHasDatabase = fs.existsSync(path.join(db.DATA_DIR, 'PG_VERSION'));
  if (fs.existsSync(db.DATA_DIR) && fs.readdirSync(db.DATA_DIR).length > 0 && !folderHasDatabase) {
    throw new Error('This folder does not look like a Labour Link database, so it was not deleted: ' + db.DATA_DIR);
  }

  const unlock = db.lockDataFolder(db.DATA_DIR); // stops here if the server is running
  fs.rmSync(db.DATA_DIR, { recursive: true, force: true });
  unlock();

  await db.open();
  try {
    await db.applySchema();
    await seedIfEmpty();
  } finally {
    await db.close();
  }
  console.log('The database is new again. Run "npm start" to open the site.');
}

if (require.main === module) {
  if (process.argv.includes('--reset')) {
    reset().catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    });
  } else {
    console.log('Use "npm run reset" to delete the local database and add the demo data again.');
  }
}

module.exports = { seedIfEmpty, DEMO_PASSWORD };

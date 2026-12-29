// Worker profile page and the booking form

const address = new URLSearchParams(location.search);
const workerId = address.get('id');
const stateBox = document.getElementById('worker-state');
const profileBox = document.getElementById('worker-profile');
const actionBox = document.getElementById('worker-actions');
const bookingDialog = document.getElementById('booking-dialog');
const bookingForm = document.getElementById('booking-form');
const bookingHint = document.getElementById('booking-hint');
let worker = null;
let me = null;

// The working hours for a day (0 = Sunday), or undefined if it is a day off
function findSlot(weekday) {
  return worker.availability.find(function (slot) { return Number(slot.weekday) === weekday; });
}

function showNotFound() {
  stateBox.innerHTML = '<div class="state"><h1>Worker not found</h1>' +
    '<a class="btn" href="search.html">Find workers</a></div>';
}

async function loadWorker() {
  showLoading(stateBox);
  if (!/^[0-9]+$/.test(workerId || '')) {
    showNotFound();
    return;
  }
  try {
    const data = await api('/labourers/' + workerId);
    worker = data.labourer;
  } catch (error) {
    if (error.status === 404) showNotFound();
    else showLoadError(stateBox, error, loadWorker);
    return;
  }

  stateBox.innerHTML = '';
  profileBox.hidden = false;
  showDetails();
  showHours();
  showReviews();
  showActions();

  // Coming back from the login page with "book=1" opens the form again
  if (address.get('book') === '1' && me.user && me.user.role === 'customer' && worker.is_available) {
    history.replaceState(null, '', 'worker.html?id=' + worker.id);
    openBooking();
  }
}

function showDetails() {
  document.title = worker.full_name + ' - Labour Link';
  document.getElementById('worker-pass').innerHTML = workerPass(worker, 'h1');
  document.getElementById('worker-bio').textContent = worker.bio || 'No description yet.';

  const years = worker.experience_years === 1 ? ' year' : ' years';
  document.getElementById('worker-facts').innerHTML =
    '<div><dt>Experience</dt><dd>' + esc(worker.experience_years) + years + '</dd></div>' +
    '<div><dt>Jobs completed</dt><dd>' + esc(worker.completed_jobs) + '</dd></div>';

  let skills = '';
  for (const skill of worker.skills) {
    skills += '<li>' + esc(skill) + '</li>';
  }
  document.getElementById('worker-skills').innerHTML = skills || '<li>Not listed yet</li>';
}

function showHours() {
  let html = '';
  for (const weekday of WEEK_ORDER) {
    const slot = findSlot(weekday);
    let hours = '<span class="off">Day off</span>';
    if (slot) {
      hours = '<span>' + esc(formatTime(slot.start_time)) + ' to ' + esc(formatTime(slot.end_time)) + '</span>';
    }
    html += '<li><span>' + DAY_NAMES[weekday] + '</span>' + hours + '</li>';
  }
  document.getElementById('worker-hours').innerHTML = html;
}

function showReviews() {
  const box = document.getElementById('worker-reviews');
  if (worker.reviews.length === 0) {
    showEmpty(box, 'No reviews yet');
    return;
  }
  let html = '';
  for (const review of worker.reviews) {
    html += '<article class="review">' + starRow(review.rating);
    if (review.comment) html += '<p class="pre">' + esc(review.comment) + '</p>';
    html += '<p class="muted">' + esc(review.customer_name) + ', ' + esc(formatStamp(review.created_at)) + '</p></article>';
  }
  box.innerHTML = html;
}

// Which buttons to show depends on who is looking
function showActions() {
  const user = me.user;
  const messageLink = 'messages.html?user=' + encodeURIComponent(worker.id);
  const notAvailable = '<p class="warning">Not taking new bookings at the moment.</p>';
  let html = '';

  if (!user) {
    const bookLink = 'worker.html?id=' + worker.id + '&book=1';
    html = worker.is_available
      ? '<a class="btn btn-accent" href="login.html?next=' + encodeURIComponent(bookLink) + '">Book this worker</a>'
      : notAvailable;
    html += '<a class="btn" href="login.html?next=' + encodeURIComponent(messageLink) + '">Send a message</a>';
    html += '<p class="hint">You will be asked to log in first.</p>';
  } else if (user.role === 'customer') {
    html = worker.is_available
      ? '<button type="button" class="btn btn-accent" id="book-button">Book this worker</button>'
      : notAvailable;
    html += '<a class="btn" href="' + esc(messageLink) + '">Send a message</a>';
  } else if (user.id === worker.id) {
    html = '<p class="notice">This is your public profile.</p>' +
      '<a class="btn" href="labourer.html#profile">Edit profile</a>';
  } else if (user.role === 'labourer') {
    html = '<p class="notice">Log in with a customer account to book a worker.</p>';
  }

  actionBox.innerHTML = html;
  const bookButton = document.getElementById('book-button');
  if (bookButton) bookButton.addEventListener('click', openBooking);
}

// For example "Works Mon, Tue, Wed (9:00 am to 6:00 pm)"
function workingDaysText() {
  const groups = {};
  for (const weekday of WEEK_ORDER) {
    const slot = findSlot(weekday);
    if (!slot) continue;
    const hours = formatTime(slot.start_time) + ' to ' + formatTime(slot.end_time);
    if (!groups[hours]) groups[hours] = [];
    groups[hours].push(DAY_NAMES[weekday].slice(0, 3));
  }

  const parts = Object.keys(groups).map(function (hours) {
    return groups[hours].join(', ') + ' (' + hours + ')';
  });
  if (parts.length === 0) return 'No working days have been set yet.';
  return 'Works ' + parts.join('; ');
}

function openBooking() {
  openDialog(bookingDialog);
  document.getElementById('booking-title').textContent = 'Book ' + worker.full_name;
  document.getElementById('booking-days').textContent = workingDaysText();
  bookingForm.elements.job_date.min = todayString();
  checkDay();
}

// Warn early about a day or time they do not work (the server checks too)
function checkDay() {
  const date = bookingForm.elements.job_date.value;
  const time = bookingForm.elements.job_time.value;
  let message = '';

  if (date) {
    const weekday = parseDay(date).getDay();
    const slot = findSlot(weekday);
    if (!slot) {
      message = worker.full_name + ' does not work on ' + DAY_NAMES[weekday] + 's.';
    } else if (time && (time < slot.start_time.slice(0, 5) || time > slot.end_time.slice(0, 5))) {
      message = 'On ' + DAY_NAMES[weekday] + 's, pick a time from ' +
        formatTime(slot.start_time) + ' to ' + formatTime(slot.end_time) + '.';
    }
  }
  bookingHint.textContent = message;
  bookingHint.hidden = !message;
}

bookingForm.addEventListener('input', checkDay);

handleForm(bookingForm, async function () {
  const fields = bookingForm.elements;
  await api('/bookings', 'POST', {
    labourer_id: worker.id,
    title: fields.title.value.trim(),
    details: fields.details.value.trim(),
    address: fields.address.value.trim(),
    job_date: fields.job_date.value,
    job_time: fields.job_time.value
  });

  bookingDialog.close();
  toast('Booking request sent');
  showActions();
  actionBox.insertAdjacentHTML('afterbegin',
    '<p class="notice">Request sent. <a href="customer.html#bookings">See my bookings</a></p>');
});

async function start() {
  me = await appReady;
  await loadWorker();
}

start();

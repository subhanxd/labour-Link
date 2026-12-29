// Labourer dashboard: jobs, profile, availability, verification and account

const jobList = document.getElementById('job-list');
const quoteDialog = document.getElementById('quote-dialog');
const quoteForm = document.getElementById('quote-form');
const profileForm = document.getElementById('profile-form');
const availabilityForm = document.getElementById('availability-form');
const dayRows = document.getElementById('day-rows');
const verificationForm = document.getElementById('verification-form');
let jobs = [];
let quoteJob = null; // the booking the quote is for

// ---------- Jobs ----------

// Only the buttons that make sense for the job's status
function jobCard(job) {
  const quoteWaiting = job.quotes.some(function (quote) { return quote.status === 'Pending'; });
  let buttons = '';

  if (job.status === 'Pending' && !quoteWaiting) {
    buttons += '<button type="button" class="btn btn-primary" data-action="accept">Accept job</button>';
    buttons += '<button type="button" class="btn" data-action="quote">Send a quote</button>';
  }
  if (job.status === 'Accepted') {
    buttons += '<button type="button" class="btn btn-primary" data-action="start">Start job</button>';
  }
  if (job.status === 'In Progress') {
    buttons += '<button type="button" class="btn btn-primary" data-action="complete">Mark as completed</button>';
  }
  buttons += '<a class="btn" href="messages.html?user=' + encodeURIComponent(job.customer_id) + '">Message</a>';
  if (job.status === 'Pending') {
    buttons += '<button type="button" class="btn btn-danger" data-action="decline">Decline job</button>';
  }

  let note = '';
  if (job.status === 'Pending' && quoteWaiting) {
    note = '<p class="notice">Waiting for the customer to answer your quote.</p>';
  }

  return '<article class="card" data-id="' + esc(job.id) + '">' +
    bookingSummary(job, 'for ' + esc(job.customer_name)) +
    quotesHtml(job.quotes) +
    reviewHtml(job.review) +
    complaintsHtml(job.complaints) +
    note +
    '<div class="actions">' + buttons + '</div></article>';
}

async function loadJobs() {
  if (!jobList.querySelector('article')) showLoading(jobList);
  try {
    const data = await api('/bookings');
    jobs = data.bookings;
    if (jobs.length === 0) {
      showEmpty(jobList, 'No jobs yet. New booking requests will show up here.');
      return;
    }
    jobList.innerHTML = jobs.map(jobCard).join('');
  } catch (error) {
    showLoadError(jobList, error, loadJobs);
  }
}

// What each button changes the status to
const STATUS_BUTTONS = {
  accept: { status: 'Accepted', done: 'Job accepted' },
  decline: { status: 'Declined', done: 'Job declined', question: 'Decline this job?' },
  start: { status: 'In Progress', done: 'Job started' },
  complete: { status: 'Completed', done: 'Job marked as completed' }
};

jobList.addEventListener('click', function (event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.closest('article').dataset.id;
  const job = jobs.find(function (item) { return String(item.id) === id; });

  if (button.dataset.action === 'quote') {
    quoteJob = job;
    openDialog(quoteDialog);
    document.getElementById('quote-about').textContent = job.title + ' for ' + job.customer_name;
    return;
  }

  const change = STATUS_BUTTONS[button.dataset.action];
  if (change.question && !confirm(change.question)) return;
  runAction(button, () => api('/bookings/' + job.id + '/status', 'POST', { status: change.status }),
    change.done, loadJobs);
});

handleForm(quoteForm, async function () {
  await api('/bookings/' + quoteJob.id + '/quotes', 'POST', {
    amount: Number(quoteForm.elements.amount.value),
    note: quoteForm.elements.note.value.trim()
  });
  quoteDialog.close();
  toast('Quote sent');
  loadJobs();
});

// ---------- Profile ----------

async function loadProfileForm() {
  const stateBox = document.getElementById('profile-state');
  showLoading(stateBox);
  try {
    const meta = await api('/meta');
    const data = await api('/me/profile');
    const profile = data.profile;
    const fields = profileForm.elements;

    fields.service_id.innerHTML = meta.services.map(function (service) {
      return '<option value="' + esc(service.id) + '">' + esc(service.name) + '</option>';
    }).join('');
    fields.city.innerHTML = meta.cities.map(function (city) {
      return '<option value="' + esc(city) + '">' + esc(city) + '</option>';
    }).join('');

    fields.service_id.value = profile.service_id;
    fields.city.value = profile.city;
    fields.experience_years.value = profile.experience_years;
    fields.daily_rate.value = profile.daily_rate;
    fields.skills.value = profile.skills.join(', ');
    fields.bio.value = profile.bio;

    stateBox.innerHTML = '';
    profileForm.hidden = false;
  } catch (error) {
    showLoadError(stateBox, error, loadProfileForm);
  }
}

handleForm(profileForm, async function () {
  const fields = profileForm.elements;
  const skills = fields.skills.value.split(',')
    .map(function (skill) { return skill.trim(); })
    .filter(function (skill) { return skill !== ''; });

  await api('/me/profile', 'PUT', {
    service_id: Number(fields.service_id.value),
    city: fields.city.value,
    skills: skills,
    experience_years: Number(fields.experience_years.value),
    bio: fields.bio.value.trim(),
    daily_rate: Number(fields.daily_rate.value)
  });
  toast('Profile saved');
});

// ---------- Availability ----------

function dayRow(weekday, slot) {
  const name = DAY_NAMES[weekday];
  const start = slot ? slot.start_time.slice(0, 5) : '09:00';
  const end = slot ? slot.end_time.slice(0, 5) : '18:00';

  return '<div class="day-row" role="group" aria-label="' + name + '" data-weekday="' + weekday + '">' +
    '<label class="check"><input type="checkbox" class="day-check"' + (slot ? ' checked' : '') + '> ' + name + '</label>' +
    '<div class="field"><label for="start-' + weekday + '">From</label>' +
    '<input type="time" class="day-start" id="start-' + weekday + '" value="' + esc(start) + '" required></div>' +
    '<div class="field"><label for="end-' + weekday + '">To</label>' +
    '<input type="time" class="day-end" id="end-' + weekday + '" value="' + esc(end) + '" required></div>' +
    '</div>';
}

// Days that are not ticked have their times switched off
function updateDayRows() {
  dayRows.querySelectorAll('.day-row').forEach(function (row) {
    const working = row.querySelector('.day-check').checked;
    row.querySelector('.day-start').disabled = !working;
    row.querySelector('.day-end').disabled = !working;
  });
}

async function loadAvailabilityForm() {
  const stateBox = document.getElementById('availability-state');
  showLoading(stateBox);
  try {
    const data = await api('/me/profile');
    const profile = data.profile;

    dayRows.innerHTML = WEEK_ORDER.map(function (weekday) {
      const slot = profile.availability.find(function (day) { return Number(day.weekday) === weekday; });
      return dayRow(weekday, slot);
    }).join('');
    availabilityForm.elements.is_available.checked = profile.is_available;
    updateDayRows();

    stateBox.innerHTML = '';
    availabilityForm.hidden = false;
  } catch (error) {
    showLoadError(stateBox, error, loadAvailabilityForm);
  }
}

dayRows.addEventListener('change', updateDayRows);

handleForm(availabilityForm, async function () {
  const days = [];
  dayRows.querySelectorAll('.day-row').forEach(function (row) {
    if (row.querySelector('.day-check').checked) {
      days.push({
        weekday: Number(row.dataset.weekday),
        start_time: row.querySelector('.day-start').value,
        end_time: row.querySelector('.day-end').value
      });
    }
  });

  await api('/me/availability', 'PUT', {
    is_available: availabilityForm.elements.is_available.checked,
    days: days
  });
  toast('Availability saved');
});

// ---------- Verification ----------

function requestHtml(request) {
  let html = '<div class="card form-card"><h3>Your last request</h3><dl class="facts">' +
    '<div><dt>Document</dt><dd>' + esc(request.document_type) + '</dd></div>' +
    '<div><dt>File</dt><dd>' + esc(request.file_name) + '</dd></div>' +
    '<div><dt>Sent on</dt><dd>' + esc(formatStamp(request.created_at)) + '</dd></div>' +
    '<div><dt>Result</dt><dd>' + statusPill(request.status) + '</dd></div></dl>';
  if (request.admin_notes) {
    html += '<p class="pre">Note from the admin: ' + esc(request.admin_notes) + '</p>';
  }
  return html + '</div>';
}

async function loadVerification() {
  const box = document.getElementById('verification-info');
  if (!box.firstElementChild) showLoading(box);
  try {
    const data = await api('/me/profile');
    const profile = data.profile;
    const status = profile.verification_status;

    let html = '<p>Your status: ' + statusPill(status) + '</p>';
    if (status === 'Verified') {
      html += '<p class="notice">You are verified. Customers see a Verified stamp on your card.</p>';
    } else if (status === 'Pending') {
      html += '<p class="notice">An admin still has to check your document.</p>';
    } else {
      html += '<p class="notice">Send a document to get the Verified stamp on your card.</p>';
    }
    if (profile.latest_request) html += requestHtml(profile.latest_request);
    box.innerHTML = html;

    // A new document can only be sent when nothing is waiting or approved
    verificationForm.hidden = status === 'Pending' || status === 'Verified';
  } catch (error) {
    verificationForm.hidden = true;
    showLoadError(box, error, loadVerification);
  }
}

// The server wants the file as base64 text, without the "data:...," part
function readAsBase64(file) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () { resolve(reader.result.split(',')[1]); };
    reader.onerror = function () { reject(new Error('Could not read that file.')); };
    reader.readAsDataURL(file);
  });
}

handleForm(verificationForm, async function () {
  const file = verificationForm.elements.file.files[0];
  if (file.size > 3 * 1024 * 1024) {
    throw new Error('That file is bigger than 3 MB. Please choose a smaller one.');
  }
  await api('/me/verification', 'POST', {
    document_type: verificationForm.elements.document_type.value,
    file_name: file.name,
    file_data: await readAsBase64(file)
  });
  verificationForm.reset();
  toast('Document sent for checking');
  loadVerification();
});

// ---------- Start ----------

appReady.then(function (me) {
  if (!requireRole(me, ['labourer'])) return;
  setupAccountForm(me.user);
  document.getElementById('public-link').href = 'worker.html?id=' + encodeURIComponent(me.user.id);

  setupTabs(function (tab) {
    if (tab === 'jobs') loadJobs();
    // Forms are only filled once, so half finished changes are not wiped
    if (tab === 'profile' && profileForm.hidden) loadProfileForm();
    if (tab === 'availability' && availabilityForm.hidden) loadAvailabilityForm();
    if (tab === 'verification') loadVerification();
  });
});

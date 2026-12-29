// Admin dashboard

const overviewBox = document.getElementById('overview-box');
const verificationBox = document.getElementById('verification-box');
const complaintBox = document.getElementById('complaint-box');
const userBox = document.getElementById('user-box');
const bookingBox = document.getElementById('booking-box');
const serviceBox = document.getElementById('service-box');
const serviceForm = document.getElementById('service-form');
const tableSelect = document.getElementById('table-select');
const tableBox = document.getElementById('table-box');
const rejectDialog = document.getElementById('reject-dialog');
const rejectForm = document.getElementById('reject-form');
const decisionDialog = document.getElementById('decision-dialog');
const decisionForm = document.getElementById('decision-form');
let requests = [];
let complaints = [];
let rejectId = null;
let complaintId = null;

// Get some data and draw it in a box, with loading and error messages
async function loadInto(box, path, draw) {
  if (!box.firstElementChild) showLoading(box);
  try {
    draw(await api(path));
  } catch (error) {
    showLoadError(box, error, function () { loadInto(box, path, draw); });
  }
}

// A table that scrolls inside its own box. Rows are ready made <tr> strings.
function tableHtml(label, headings, rows, className) {
  const head = headings.map(function (heading) { return '<th scope="col">' + esc(heading) + '</th>'; }).join('');
  return '<div class="table-wrap" tabindex="0" role="region" aria-label="' + esc(label) + '">' +
    '<table class="' + (className || '') + '"><thead><tr>' + head + '</tr></thead>' +
    '<tbody>' + rows.join('') + '</tbody></table></div>';
}

// ---------- Overview ----------

function drawOverview(stats) {
  const tiles = [
    ['Customers', stats.customers, '#users'],
    ['Labourers', stats.labourers, '#users'],
    ['Active bookings', stats.active_bookings, '#bookings'],
    ['Completed bookings', stats.completed_bookings, '#bookings'],
    ['Pending verifications', stats.pending_verifications, '#verification'],
    ['Open complaints', stats.open_complaints, '#complaints']
  ];
  const tileHtml = tiles.map(function (tile) {
    return '<a class="stat" href="' + tile[2] + '"><strong>' + esc(tile[1]) + '</strong><span>' + tile[0] + '</span></a>';
  }).join('');

  let counts = '';
  for (const status in stats.bookings_by_status) {
    counts += '<li>' + statusPill(status) + '<strong>' + esc(stats.bookings_by_status[status]) + '</strong></li>';
  }

  overviewBox.innerHTML = '<div class="stats">' + tileHtml + '</div>' +
    '<div class="card form-card"><h3>Bookings by status</h3>' +
    (counts ? '<ul class="status-counts">' + counts + '</ul>' : '<p class="muted">No bookings yet.</p>') +
    '</div>';
}

function loadOverview() {
  loadInto(overviewBox, '/admin/stats', drawOverview);
}

// ---------- Verification ----------

function requestCard(request) {
  let buttons = '<a class="btn" href="/api/admin/verifications/' + encodeURIComponent(request.id) +
    '/file" target="_blank" rel="noopener">Open document</a>';
  if (request.status === 'Pending') {
    buttons += '<button type="button" class="btn btn-primary" data-action="approve">Approve</button>';
    buttons += '<button type="button" class="btn btn-danger" data-action="reject">Reject</button>';
  }
  const notes = request.admin_notes ? '<p class="pre">Notes: ' + esc(request.admin_notes) + '</p>' : '';

  return '<article class="card admin-item" data-id="' + esc(request.id) + '">' +
    '<div class="booking-head"><h3><a href="worker.html?id=' + encodeURIComponent(request.labourer_id) + '">' +
    esc(request.labourer_name) + '</a></h3>' + statusPill(request.status) + '</div>' +
    '<dl class="facts">' +
    '<div><dt>Trade</dt><dd>' + esc(request.service) + '</dd></div>' +
    '<div><dt>Document</dt><dd>' + esc(request.document_type) + '</dd></div>' +
    '<div><dt>File</dt><dd>' + esc(request.file_name) + '</dd></div>' +
    '<div><dt>Sent on</dt><dd>' + esc(formatStamp(request.created_at)) + '</dd></div>' +
    '</dl>' + notes + '<div class="actions">' + buttons + '</div></article>';
}

function drawVerifications(data) {
  // waiting requests go to the top
  requests = data.requests.slice().sort(function (a, b) {
    return (a.status !== 'Pending') - (b.status !== 'Pending');
  });
  if (requests.length === 0) showEmpty(verificationBox, 'No verification requests yet.');
  else verificationBox.innerHTML = requests.map(requestCard).join('');
}

function loadVerifications() {
  return loadInto(verificationBox, '/admin/verifications', drawVerifications);
}

verificationBox.addEventListener('click', function (event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.closest('article').dataset.id;
  const request = requests.find(function (item) { return String(item.id) === id; });

  if (button.dataset.action === 'approve') {
    runAction(button, () => api('/admin/verifications/' + request.id + '/decision', 'POST', { status: 'Verified', notes: '' }),
      'Labourer verified', loadVerifications);
  } else {
    rejectId = request.id;
    openDialog(rejectDialog);
    document.getElementById('reject-about').textContent = request.document_type + ' from ' + request.labourer_name;
  }
});

handleForm(rejectForm, async function () {
  await api('/admin/verifications/' + rejectId + '/decision', 'POST', {
    status: 'Rejected',
    notes: rejectForm.elements.notes.value.trim()
  });
  rejectDialog.close();
  toast('Document rejected');
  loadVerifications();
});

// ---------- Complaints ----------

function complaintCard(complaint) {
  const decision = complaint.decision ? '<p class="pre"><strong>Decision:</strong> ' + esc(complaint.decision) + '</p>' : '';

  return '<article class="card admin-item" data-id="' + esc(complaint.id) + '">' +
    '<div class="booking-head"><h3>' + esc(complaint.subject) + '</h3>' + statusPill(complaint.status) + '</div>' +
    '<p class="muted">Booking ' + esc(complaint.booking_id) + ': ' + esc(complaint.booking_title) + '</p>' +
    '<dl class="facts">' +
    '<div><dt>Customer</dt><dd>' + esc(complaint.customer_name) + '</dd></div>' +
    '<div><dt>Labourer</dt><dd>' + esc(complaint.labourer_name) + '</dd></div>' +
    '<div><dt>Sent on</dt><dd>' + esc(formatStamp(complaint.created_at)) + '</dd></div>' +
    '</dl><p class="pre">' + esc(complaint.details) + '</p>' + decision +
    '<div class="actions"><button type="button" class="btn btn-primary" data-action="update">Update</button></div></article>';
}

function drawComplaints(data) {
  const isClosed = function (item) { return item.status === 'Resolved' || item.status === 'Dismissed'; };
  complaints = data.complaints.slice().sort(function (a, b) { return isClosed(a) - isClosed(b); });
  if (complaints.length === 0) showEmpty(complaintBox, 'No complaints yet.');
  else complaintBox.innerHTML = complaints.map(complaintCard).join('');
}

function loadComplaints() {
  return loadInto(complaintBox, '/admin/complaints', drawComplaints);
}

// A decision has to be written before closing a complaint
function updateDecisionRequired() {
  const status = decisionForm.elements.status.value;
  decisionForm.elements.decision.required = status === 'Resolved' || status === 'Dismissed';
}

complaintBox.addEventListener('click', function (event) {
  const button = event.target.closest('button[data-action="update"]');
  if (!button) return;
  const id = button.closest('article').dataset.id;
  const complaint = complaints.find(function (item) { return String(item.id) === id; });

  complaintId = complaint.id;
  openDialog(decisionDialog);
  document.getElementById('decision-about').textContent = complaint.subject;
  decisionForm.elements.status.value = complaint.status;
  decisionForm.elements.decision.value = complaint.decision || '';
  updateDecisionRequired();
});

decisionForm.elements.status.addEventListener('change', updateDecisionRequired);

handleForm(decisionForm, async function () {
  await api('/admin/complaints/' + complaintId, 'POST', {
    status: decisionForm.elements.status.value,
    decision: decisionForm.elements.decision.value.trim()
  });
  decisionDialog.close();
  toast('Complaint updated');
  loadComplaints();
});

// ---------- Users ----------

function userRow(user) {
  let button = '';
  if (user.role !== 'admin') {
    button = user.is_active
      ? '<button type="button" class="btn btn-danger" data-active="false">Suspend</button>'
      : '<button type="button" class="btn" data-active="true">Reactivate</button>';
  }
  return '<tr data-id="' + esc(user.id) + '" data-name="' + esc(user.full_name) + '">' +
    '<td>' + esc(user.full_name) + '</td>' +
    '<td>' + esc(user.email) + '</td>' +
    '<td class="nowrap">' + esc(user.phone) + '</td>' +
    '<td>' + esc(user.role) + '</td>' +
    '<td class="nowrap">' + esc(formatStamp(user.created_at)) + '</td>' +
    '<td>' + statusPill(user.is_active ? 'Active' : 'Suspended') + '</td>' +
    '<td>' + button + '</td></tr>';
}

function drawUsers(data) {
  if (data.users.length === 0) {
    showEmpty(userBox, 'No users yet.');
    return;
  }
  userBox.innerHTML = tableHtml('Users', ['Name', 'Email', 'Phone', 'Role', 'Joined', 'Status', 'Action'],
    data.users.map(userRow));
}

function loadUsers() {
  return loadInto(userBox, '/admin/users', drawUsers);
}

userBox.addEventListener('click', function (event) {
  const button = event.target.closest('button[data-active]');
  if (!button) return;
  const row = button.closest('tr');
  const active = button.dataset.active === 'true';
  if (!active && !confirm('Suspend ' + row.dataset.name + '? They will not be able to log in.')) return;

  runAction(button, () => api('/admin/users/' + row.dataset.id + '/active', 'POST', { is_active: active }),
    active ? 'Account reactivated' : 'Account suspended', loadUsers);
});

// ---------- Bookings ----------

function bookingRow(booking) {
  const price = booking.agreed_price ? formatPrice(booking.agreed_price) : '-';
  return '<tr><td>' + esc(booking.id) + '</td>' +
    '<td>' + esc(booking.title) + '</td>' +
    '<td>' + esc(booking.service) + '</td>' +
    '<td>' + esc(booking.customer_name) + '</td>' +
    '<td>' + esc(booking.labourer_name) + '</td>' +
    '<td class="nowrap">' + esc(formatDate(booking.job_date)) + '</td>' +
    '<td class="nowrap">' + esc(formatTime(booking.job_time)) + '</td>' +
    '<td class="nowrap">' + esc(price) + '</td>' +
    '<td>' + statusPill(booking.status) + '</td></tr>';
}

function drawBookings(data) {
  if (data.bookings.length === 0) {
    showEmpty(bookingBox, 'No bookings yet.');
    return;
  }
  bookingBox.innerHTML = tableHtml('All bookings',
    ['No.', 'Job', 'Service', 'Customer', 'Labourer', 'Date', 'Time', 'Price', 'Status'],
    data.bookings.map(bookingRow));
}

function loadBookings() {
  return loadInto(bookingBox, '/bookings', drawBookings);
}

// ---------- Services ----------

function drawServices(data) {
  if (data.services.length === 0) {
    showEmpty(serviceBox, 'No services yet.');
    return;
  }
  const items = data.services.map(function (service) {
    return '<li data-id="' + esc(service.id) + '" data-name="' + esc(service.name) + '">' +
      '<span>' + esc(service.name) + '</span>' +
      '<button type="button" class="btn btn-danger" data-delete>Delete</button></li>';
  }).join('');
  serviceBox.innerHTML = '<div class="card form-card"><ul class="service-list">' + items + '</ul></div>';
}

function loadServices() {
  return loadInto(serviceBox, '/meta', drawServices);
}

handleForm(serviceForm, async function () {
  await api('/admin/services', 'POST', { name: serviceForm.elements.name.value.trim() });
  serviceForm.reset();
  toast('Service added');
  loadServices();
});

serviceBox.addEventListener('click', async function (event) {
  const button = event.target.closest('button[data-delete]');
  if (!button) return;
  const item = button.closest('li');
  if (!confirm('Delete the service "' + item.dataset.name + '"?')) return;

  button.disabled = true;
  showFormError(serviceForm, '');
  try {
    await api('/admin/services/' + item.dataset.id, 'DELETE');
    toast('Service deleted');
    loadServices();
  } catch (error) {
    showFormError(serviceForm, error.message);
    button.disabled = false;
  }
});

// ---------- Database viewer ----------

function cellHtml(value) {
  if (value === null || value === undefined) return '<span class="muted">NULL</span>';
  if (typeof value === 'object') return esc(JSON.stringify(value));
  return esc(value);
}

function drawRows(data) {
  if (data.rows.length === 0) {
    showEmpty(tableBox, 'This table is empty.');
    return;
  }
  const rows = data.rows.map(function (row) {
    const cells = data.columns.map(function (column) { return '<td><div class="cell">' + cellHtml(row[column]) + '</div></td>'; });
    return '<tr>' + cells.join('') + '</tr>';
  });
  tableBox.innerHTML = tableHtml('Rows of ' + tableSelect.value, data.columns, rows, 'data-table');
}

async function loadRows() {
  const name = tableSelect.value;
  showLoading(tableBox);
  try {
    const data = await api('/admin/tables/' + encodeURIComponent(name));
    if (name === tableSelect.value) drawRows(data); // skip if another table was picked
  } catch (error) {
    showLoadError(tableBox, error, loadRows);
  }
}

async function loadTables() {
  if (!tableBox.firstElementChild) showLoading(tableBox);
  try {
    const data = await api('/admin/tables');
    const chosen = tableSelect.value;
    tableSelect.innerHTML = data.tables.map(function (table) {
      return '<option value="' + esc(table.name) + '">' + esc(table.name) + ' (' + esc(table.rows) + ' rows)</option>';
    }).join('');
    if (chosen) tableSelect.value = chosen;
    if (data.tables.length) loadRows();
    else showEmpty(tableBox, 'No tables found.');
  } catch (error) {
    showLoadError(tableBox, error, loadTables);
  }
}

tableSelect.addEventListener('change', loadRows);

// ---------- Start ----------

appReady.then(function (me) {
  if (!requireRole(me, ['admin'])) return;

  const loaders = {
    overview: loadOverview,
    verification: loadVerifications,
    complaints: loadComplaints,
    users: loadUsers,
    bookings: loadBookings,
    services: loadServices,
    database: loadTables
  };
  setupTabs(function (tab) { loaders[tab](); });
});

// Labour Link - code shared by every page

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // show Monday first

// Simple line icons, one for each trade
const TRADE_ICONS = {
  'electrician': '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  'plumber': '<path d="M8 3h6M11 3v5M3 8h11a5 5 0 0 1 5 5v1h-5v-1H3z"/><path d="M16.5 17.5c-1 1.3-1.5 2.1-1.5 2.8a1.5 1.5 0 0 0 3 0c0-.7-.5-1.5-1.5-2.8z"/>',
  'painter': '<rect x="3" y="3" width="15" height="6" rx="1"/><path d="M18 6h3v5h-9v4"/><rect x="10" y="15" width="4" height="6" rx="1"/>',
  'carpenter': '<path d="M9 7l3.5-3.5L20 11l-3.5 3.5z"/><path d="M12.8 10.8 4 20"/>',
  'mason': '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 9.7h18M3 14.3h18M9 5v4.7M15 9.7v4.6M9 14.3V19"/>',
  'ac-technician': '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
  'welder': '<path d="M12 3c1 4 6 5.5 6 11a6 6 0 0 1-12 0c0-2.5 1-4 2.5-5 0 1.5.5 2.5 1.5 3 0-4 .5-6.5 2-9z"/>',
  'gardener': '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-15 14z"/><path d="M4 21c2.5-5 6-8 11-11"/>',
  'other': '<rect x="3" y="8" width="18" height="12" rx="1"/><path d="M9 8V4h6v4M3 13h18M12 11v4"/>'
};

const STAR_PATH = '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>';

const BRAND_MARK = '<svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true">' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#D91C5C" transform="rotate(0 16 16)"/>' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#FFC51F" transform="rotate(45 16 16)"/>' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#D91C5C" transform="rotate(90 16 16)"/>' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#FFC51F" transform="rotate(135 16 16)"/>' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#D91C5C" transform="rotate(180 16 16)"/>' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#FFC51F" transform="rotate(225 16 16)"/>' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#D91C5C" transform="rotate(270 16 16)"/>' +
  '<ellipse cx="16" cy="7.5" rx="4" ry="6.5" fill="#FFC51F" transform="rotate(315 16 16)"/>' +
  '<circle cx="16" cy="16" r="5" fill="#005F6B"/>' +
  '</svg>';

// ---------- Safe text and formatting ----------

// Make text safe to put inside innerHTML
function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPrice(amount) {
  return 'Rs ' + Number(amount).toLocaleString('en-US');
}

// Read "2026-12-28" as a local date so it never moves to another day
function parseDay(value) {
  const parts = String(value).slice(0, 10).split('-');
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function formatDate(value) {
  return parseDay(value).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function todayString() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return now.getFullYear() + '-' + month + '-' + day;
}

// "14:30" becomes "2:30 pm"
function formatTime(value) {
  const parts = String(value).split(':');
  const hour = Number(parts[0]);
  const minute = String(Number(parts[1])).padStart(2, '0');
  return (hour % 12 || 12) + ':' + minute + (hour < 12 ? ' am' : ' pm');
}

// For full timestamps such as created_at
function formatStamp(value) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatClock(value) {
  return new Date(value).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
}

// Time for today, date for older things
function formatWhen(value) {
  const date = new Date(value);
  if (date.toDateString() === new Date().toDateString()) return formatClock(value);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function initials(name) {
  const words = String(name || '').trim().split(/\s+/);
  let letters = words[0].charAt(0);
  if (words.length > 1) letters += words[words.length - 1].charAt(0);
  return letters.toUpperCase();
}

// ---------- Talking to the server ----------

async function api(path, method, body) {
  const options = { method: method || 'GET', headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch('/api' + path, options);
  } catch (error) {
    throw new Error('Could not reach the server. Check that it is running and try again.');
  }

  const data = await response.json().catch(function () { return {}; });
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') goToLogin();
    const error = new Error(data.error || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

// ---------- Pages and logging in ----------

function currentPage() {
  return location.pathname.split('/').pop() || 'index.html';
}

function goToLogin() {
  const here = currentPage() + location.search + location.hash;
  location.replace('login.html?next=' + encodeURIComponent(here));
}

// "next" may only be a page of this site, like worker.html?id=3
function safeNext(value) {
  if (!value) return null;
  if (value.includes(':') || value.includes('/') || value.includes('\\')) return null;
  if (!/^[a-z0-9-]+\.html($|\?|#)/i.test(value)) return null;
  return value;
}

function homePage(role) {
  if (role === 'admin') return 'admin.html';
  if (role === 'labourer') return 'labourer.html';
  return 'customer.html';
}

// Where to go after logging in: "next" if this user is allowed there
function pageAfterLogin(user, next) {
  const allowedRoles = {
    'customer.html': ['customer'],
    'labourer.html': ['labourer'],
    'admin.html': ['admin'],
    'messages.html': ['customer', 'labourer'],
    'login.html': [],
    'register.html': []
  };
  if (next) {
    const roles = allowedRoles[next.split(/[?#]/)[0]];
    if (!roles || roles.includes(user.role)) return next;
  }
  return homePage(user.role);
}

// Pages for one role send everyone else to the login page
function requireRole(me, roles) {
  if (me.error) {
    showLoadError(document.getElementById('main'), me.error, function () { location.reload(); });
    return false;
  }
  if (me.user && roles.includes(me.user.role)) return true;
  goToLogin();
  return false;
}

// ---------- Small pieces used on many pages ----------

function svgIcon(paths, className) {
  return '<svg class="icon ' + (className || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    paths + '</svg>';
}

// "AC Technician" becomes "ac-technician"
function tradeKey(service) {
  return String(service).toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function tradeIcon(service) {
  return svgIcon(TRADE_ICONS[tradeKey(service)] || TRADE_ICONS.other);
}

function starRow(rating) {
  let html = '<span class="stars" role="img" aria-label="' + esc(rating) + ' out of 5">';
  for (let i = 1; i <= 5; i++) {
    html += svgIcon(STAR_PATH, i <= rating ? 'star' : 'star star-empty');
  }
  return html + '</span>';
}

function ratingSummary(worker) {
  if (!worker.review_count) return '<span class="muted">No reviews yet</span>';
  const word = worker.review_count === 1 ? 'review' : 'reviews';
  return '<span class="rating">' + svgIcon(STAR_PATH, 'star') +
    '<strong>' + esc(Number(worker.rating).toFixed(1)) + '</strong>' +
    '<span class="muted">(' + esc(worker.review_count) + ' ' + word + ')</span></span>';
}

// The worker card, drawn like a site ID pass.
// heading is "h1" for the big pass on the profile page.
function workerPass(worker, heading) {
  const large = heading === 'h1';
  let name = esc(worker.full_name);
  if (!large) {
    name = '<a class="pass-link" href="worker.html?id=' + encodeURIComponent(worker.id) + '">' + name + '</a>';
  }
  const stamp = worker.verification_status === 'Verified' ? '<span class="stamp">' + svgIcon('<path d="M7 12.5l3.5 3.5L17 9"/>') + 'Verified</span>' : '';
  const rate = worker.daily_rate
    ? '<span><strong class="rate">' + esc(formatPrice(worker.daily_rate)) + '</strong> per day</span>'
    : '<span class="muted">Rate not set</span>';
  const busy = worker.is_available ? '' : '<span class="muted">Not taking bookings</span>';

  return '<article class="pass ' + (large ? 'pass-large ' : '') + 'trade-' + esc(tradeKey(worker.service)) + '">' +
    '<div class="pass-strip">' + tradeIcon(worker.service) + '</div>' +
    '<div class="pass-body">' +
      '<div class="initials" aria-hidden="true">' + esc(initials(worker.full_name)) + '</div>' +
      '<div class="pass-who"><' + heading + '>' + name + '</' + heading + '>' +
      '<p>' + esc(worker.service) + ', ' + esc(worker.city) + '</p></div>' +
    '</div>' +
    '<div class="pass-rating">' + ratingSummary(worker) + stamp + '</div>' +
    '<div class="pass-foot">' + rate + busy + '</div>' +
    '</article>';
}

function statusPill(status) {
  const text = status === 'In Progress' ? 'In progress' : status;
  return '<span class="pill pill-' + esc(tradeKey(status)) + '">' + esc(text) + '</span>';
}

// Requested > Accepted > In progress > Completed
function stepLine(status) {
  const statuses = ['Pending', 'Accepted', 'In Progress', 'Completed'];
  const labels = ['Requested', 'Accepted', 'In progress', 'Completed'];
  const current = statuses.indexOf(status);
  if (current === -1) return ''; // declined and cancelled bookings have no steps

  let html = '<ol class="steps" aria-label="Booking progress">';
  for (let i = 0; i < labels.length; i++) {
    let attributes = '';
    if (i < current) attributes = ' class="done"';
    if (i === current) attributes = ' class="done current" aria-current="step"';
    html += '<li' + attributes + '>' + labels[i] + '</li>';
  }
  return html + '</ol>';
}

// ---------- Parts of a booking (customer and labourer pages) ----------

function bookingSummary(booking, personHtml) {
  let html = '<div class="booking-head"><h3>' + esc(booking.title) + '</h3>' + statusPill(booking.status) + '</div>';
  html += '<p class="muted">' + esc(booking.service) + ' job ' + personHtml + '</p>';
  html += '<dl class="facts">';
  html += '<div><dt>When</dt><dd>' + esc(formatDate(booking.job_date)) + ' at ' + esc(formatTime(booking.job_time)) + '</dd></div>';
  html += '<div><dt>Where</dt><dd>' + esc(booking.address) + '</dd></div>';
  if (booking.agreed_price) {
    html += '<div><dt>Agreed price</dt><dd>' + esc(formatPrice(booking.agreed_price)) + '</dd></div>';
  }
  if (booking.other_phone) {
    html += '<div><dt>Phone</dt><dd><a href="tel:' + esc(booking.other_phone) + '">' + esc(booking.other_phone) + '</a></dd></div>';
  }
  html += '</dl>';
  html += '<p class="pre">' + esc(booking.details) + '</p>';
  return html + stepLine(booking.status);
}

// buttonsFor(quote) can add buttons under a quote
function quotesHtml(quotes, buttonsFor) {
  if (!quotes || quotes.length === 0) return '';
  let html = '<div class="booking-extra"><h4>Quotes</h4>';
  for (const quote of quotes) {
    html += '<div class="quote"><div class="quote-top"><strong>' + esc(formatPrice(quote.amount)) + '</strong>' +
      statusPill(quote.status) + '</div>';
    if (quote.note) html += '<p class="pre">' + esc(quote.note) + '</p>';
    if (buttonsFor) html += buttonsFor(quote);
    html += '</div>';
  }
  return html + '</div>';
}

function reviewHtml(review) {
  if (!review) return '';
  let html = '<div class="booking-extra"><h4>Review</h4>' + starRow(review.rating);
  if (review.comment) html += '<p class="pre">' + esc(review.comment) + '</p>';
  return html + '</div>';
}

function complaintsHtml(complaints) {
  if (!complaints || complaints.length === 0) return '';
  let html = '<div class="booking-extra"><h4>Complaints</h4>';
  for (const complaint of complaints) {
    html += '<p>' + statusPill(complaint.status) + ' ' + esc(complaint.subject);
    if (complaint.decision) html += '<br><span class="muted">Decision: ' + esc(complaint.decision) + '</span>';
    html += '</p>';
  }
  return html + '</div>';
}

// ---------- Loading, empty and error messages ----------

function showLoading(box) {
  box.innerHTML = '<p class="state">Loading...</p>';
}

function showEmpty(box, message) {
  box.innerHTML = '<p class="state">' + esc(message) + '</p>';
}

function showLoadError(box, error, retry) {
  box.innerHTML = '<div class="state state-error" role="alert"><p>' + esc(error.message) + '</p>' +
    '<button type="button" class="btn">Try again</button></div>';
  box.querySelector('button').addEventListener('click', retry);
}

// Small popup message at the bottom of the screen
const toastBox = document.createElement('div');
toastBox.className = 'toasts';
toastBox.setAttribute('aria-live', 'polite');
document.body.appendChild(toastBox);

function toast(message, type) {
  const item = document.createElement('p');
  item.className = type === 'error' ? 'toast toast-error' : 'toast';
  item.textContent = message;
  toastBox.appendChild(item);
  setTimeout(function () { item.remove(); }, 5000);
}

// ---------- Forms, dialogs and buttons ----------

function showFormError(form, message) {
  const box = form.querySelector('.form-error');
  box.textContent = message;
  box.hidden = !message;
}

// Send a form: lock the button while it runs and show any error under the form
function handleForm(form, action) {
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    showFormError(form, '');
    try {
      await action();
    } catch (error) {
      showFormError(form, error.message);
    }
    button.disabled = false;
  });
}

function openDialog(dialog) {
  const form = dialog.querySelector('form');
  form.reset();
  showFormError(form, '');
  dialog.showModal();
}

// Any button with data-close shuts its dialog
document.addEventListener('click', function (event) {
  const closeButton = event.target.closest('[data-close]');
  if (closeButton) closeButton.closest('dialog').close();
});

// For buttons like Accept or Cancel: lock the card, send the request, then redraw
async function runAction(button, request, successMessage, reload) {
  const card = button.closest('.card, tr, li') || button.parentElement;
  card.querySelectorAll('button').forEach(function (other) { other.disabled = true; });
  try {
    await request();
    toast(successMessage);
  } catch (error) {
    toast(error.message, 'error');
  }
  await reload();
}

// ---------- Dashboard tabs ----------

// The part after # in the address picks which panel is shown
function setupTabs(onShow) {
  const links = Array.from(document.querySelectorAll('.tabs a'));
  let opened = false;

  function showTab() {
    let link = links.find(function (a) { return a.hash === location.hash; });
    if (!link) {
      if (opened) return;
      link = links[0];
    }
    opened = true;

    links.forEach(function (a) {
      const panel = document.getElementById('tab-' + a.hash.slice(1));
      panel.hidden = a !== link;
      if (a === link) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    link.parentElement.scrollLeft = link.offsetLeft - 16;
    onShow(link.hash.slice(1));
  }

  window.addEventListener('hashchange', showTab);
  showTab();
}

// The account form on the customer and labourer dashboards
function setupAccountForm(user) {
  const form = document.getElementById('account-form');
  form.elements.full_name.value = user.full_name;
  form.elements.email.value = user.email;
  form.elements.phone.value = user.phone;

  handleForm(form, async function () {
    await api('/auth/me', 'PATCH', {
      full_name: form.elements.full_name.value.trim(),
      phone: form.elements.phone.value.trim()
    });
    toast('Your details were saved');
  });
}

// ---------- Header and notifications ----------

function navLink(href, label, badgeId) {
  const current = currentPage() === href ? ' aria-current="page"' : '';
  const badge = badgeId ? '<span class="badge" id="' + badgeId + '" hidden></span>' : '';
  return '<a class="nav-link" href="' + href + '"' + current + '>' + label + badge + '</a>';
}

function drawHeader(me) {
  const header = document.getElementById('site-header');
  const user = me.user;
  let links = '';

  if (!user) {
    links = navLink('search.html', 'Find workers') + navLink('login.html', 'Log in') +
      '<a class="btn btn-primary" href="register.html">Sign up</a>';
  } else if (user.role === 'customer') {
    links = navLink('search.html', 'Find workers') + navLink('customer.html', 'My bookings') +
      navLink('messages.html', 'Messages', 'message-count');
  } else if (user.role === 'labourer') {
    links = navLink('labourer.html', 'Dashboard') + navLink('messages.html', 'Messages', 'message-count') +
      navLink('search.html', 'Find workers');
  } else {
    links = navLink('admin.html', 'Admin') + navLink('search.html', 'Find workers');
  }
  if (user) links += '<button type="button" class="nav-link" id="logout-button">Log out</button>';

  let bell = '';
  if (user) {
    bell = '<div class="notify">' +
      '<button type="button" class="icon-button" id="bell-button" aria-expanded="false" aria-controls="notify-panel" aria-label="Notifications">' +
      svgIcon('<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>') +
      '<span class="badge" id="bell-count" hidden></span></button>' +
      '<div class="notify-panel" id="notify-panel" hidden><h2>Notifications</h2><div id="notify-list"></div></div>' +
      '</div>';
  }

  header.innerHTML = '<div class="wrap header-row">' +
    '<a class="brand" href="index.html">' + BRAND_MARK + '<span>Labour Link</span></a>' +
    '<button type="button" class="icon-button menu-button" id="menu-button" aria-expanded="false" aria-controls="site-nav" aria-label="Menu">' +
    svgIcon('<path d="M4 7h16M4 12h16M4 17h16"/>') + '<span class="dot" id="menu-dot" hidden></span></button>' +
    '<nav class="site-nav" id="site-nav" aria-label="Main">' + links + '</nav>' +
    bell + '</div>';

  const menuButton = document.getElementById('menu-button');
  menuButton.addEventListener('click', function () {
    const open = document.getElementById('site-nav').classList.toggle('open');
    menuButton.setAttribute('aria-expanded', String(open));
  });

  if (user) setupHeaderButtons();
}

function setupHeaderButtons() {
  const bellButton = document.getElementById('bell-button');
  const panel = document.getElementById('notify-panel');
  const list = document.getElementById('notify-list');

  function setPanel(open) {
    panel.hidden = !open;
    bellButton.setAttribute('aria-expanded', String(open));
  }

  bellButton.addEventListener('click', function () {
    setPanel(panel.hidden);
    if (!panel.hidden) {
      showLoading(list);
      loadNotifications();
    }
  });
  document.addEventListener('click', function (event) {
    if (!event.target.closest('.notify')) setPanel(false);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !panel.hidden) {
      setPanel(false);
      bellButton.focus();
    }
  });

  // A link to the page we are already on needs a reload to show new data
  list.addEventListener('click', function (event) {
    const link = event.target.closest('a');
    if (link && link.pathname === location.pathname) {
      event.preventDefault();
      history.replaceState(null, '', link.href);
      location.reload();
    }
  });

  document.getElementById('logout-button').addEventListener('click', async function (event) {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/auth/logout', 'POST');
      location.href = 'index.html';
    } catch (error) {
      button.disabled = false;
      toast(error.message, 'error');
    }
  });
}

function setBadge(id, count) {
  const badge = document.getElementById(id);
  if (!badge) return;
  badge.hidden = !count;
  badge.textContent = count > 99 ? '99+' : String(count || '');
}

function showCounts(me) {
  setBadge('bell-count', me.unread_notifications);
  setBadge('message-count', me.unread_messages);
  const bellButton = document.getElementById('bell-button');
  if (bellButton) {
    bellButton.setAttribute('aria-label', 'Notifications, ' + (me.unread_notifications || 0) + ' unread');
  }
  const dot = document.getElementById('menu-dot');
  if (dot) dot.hidden = !me.unread_messages;
}

async function loadNotifications() {
  const list = document.getElementById('notify-list');
  try {
    const data = await api('/notifications');
    if (data.notifications.length === 0) {
      list.innerHTML = '<p class="notify-empty">No notifications yet</p>';
      return;
    }

    let html = '<ul>';
    for (const item of data.notifications) {
      const link = safeNext(item.link);
      const style = item.is_read ? 'notify-item' : 'notify-item unread';
      const inside = '<span>' + esc(item.message) + '</span><time>' + esc(formatWhen(item.created_at)) + '</time>';
      if (link) html += '<li><a class="' + style + '" href="' + esc(link) + '">' + inside + '</a></li>';
      else html += '<li><div class="' + style + '">' + inside + '</div></li>';
    }
    list.innerHTML = html + '</ul>';

    if (data.notifications.some(function (item) { return !item.is_read; })) {
      await api('/notifications/read', 'POST');
      setBadge('bell-count', 0);
    }
  } catch (error) {
    list.innerHTML = '<p class="notify-empty">' + esc(error.message) + '</p>';
  }
}

async function refreshCounts() {
  if (document.visibilityState !== 'visible') return;
  try {
    const me = await api('/auth/me');
    showCounts(me);
    const panel = document.getElementById('notify-panel');
    // do not redraw the list while someone is using it
    if (panel && !panel.hidden && !panel.contains(document.activeElement)) loadNotifications();
  } catch (error) {
    // the next refresh will try again
  }
}

// ---------- Start ----------

// The skip link moves to the content without changing the # in the address
document.querySelector('.skip-link').addEventListener('click', function (event) {
  event.preventDefault();
  document.getElementById('main').focus();
});

async function startApp() {
  let me;
  try {
    me = await api('/auth/me');
  } catch (error) {
    me = { user: null, error: error };
  }
  drawHeader(me);
  if (me.user) {
    showCounts(me);
    setInterval(refreshCounts, 20000);
    document.addEventListener('visibilitychange', refreshCounts);
  }
  return me;
}

// Each page waits for this to find out who is logged in
const appReady = startApp();

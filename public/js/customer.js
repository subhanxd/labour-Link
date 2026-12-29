// Customer dashboard: bookings, complaints and account

const bookingList = document.getElementById('booking-list');
const complaintList = document.getElementById('complaint-list');
const reviewDialog = document.getElementById('review-dialog');
const reviewForm = document.getElementById('review-form');
const complaintDialog = document.getElementById('complaint-dialog');
const complaintForm = document.getElementById('complaint-form');
let bookings = [];
let chosenBooking = null; // the booking a dialog is about

function quoteButtons(booking) {
  return function (quote) {
    if (booking.status !== 'Pending' || quote.status !== 'Pending') return '';
    return '<div class="actions">' +
      '<button type="button" class="btn btn-primary" data-action="accept-quote" data-quote="' + esc(quote.id) + '">Accept quote</button>' +
      '<button type="button" class="btn btn-danger" data-action="decline-quote" data-quote="' + esc(quote.id) + '">Decline quote</button>' +
      '</div>';
  };
}

// Only the buttons that make sense for the booking's status
function bookingCard(booking) {
  const workerLink = 'with <a href="worker.html?id=' + encodeURIComponent(booking.labourer_id) + '">' +
    esc(booking.labourer_name) + '</a>';

  let buttons = '';
  if (booking.status === 'Completed' && !booking.review) {
    buttons += '<button type="button" class="btn btn-accent" data-action="review">Leave a review</button>';
  }
  buttons += '<a class="btn" href="messages.html?user=' + encodeURIComponent(booking.labourer_id) + '">Message</a>';
  if (['Accepted', 'In Progress', 'Completed', 'Cancelled'].includes(booking.status)) {
    buttons += '<button type="button" class="btn" data-action="complain">Make a complaint</button>';
  }
  if (booking.status === 'Pending' || booking.status === 'Accepted') {
    buttons += '<button type="button" class="btn btn-danger" data-action="cancel">Cancel booking</button>';
  }

  return '<article class="card" data-id="' + esc(booking.id) + '">' +
    bookingSummary(booking, workerLink) +
    quotesHtml(booking.quotes, quoteButtons(booking)) +
    reviewHtml(booking.review) +
    complaintsHtml(booking.complaints) +
    '<div class="actions">' + buttons + '</div></article>';
}

async function loadBookings() {
  if (!bookingList.querySelector('article')) showLoading(bookingList);
  try {
    const data = await api('/bookings');
    bookings = data.bookings;
    if (bookings.length === 0) {
      bookingList.innerHTML = '<div class="state"><p>You have no bookings yet.</p>' +
        '<a class="btn btn-primary" href="search.html">Find a worker</a></div>';
      return;
    }
    bookingList.innerHTML = bookings.map(bookingCard).join('');
  } catch (error) {
    showLoadError(bookingList, error, loadBookings);
  }
}

// Complaints come attached to their bookings, so collect them from there
async function loadComplaints() {
  if (!complaintList.querySelector('article')) showLoading(complaintList);
  try {
    const data = await api('/bookings');
    let html = '';
    for (const booking of data.bookings) {
      for (const complaint of booking.complaints) {
        const decision = complaint.decision ? 'Decision: ' + esc(complaint.decision) : 'No decision yet.';
        html += '<article class="card"><div class="booking-head"><h3>' + esc(complaint.subject) + '</h3>' +
          statusPill(complaint.status) + '</div>' +
          '<p class="muted">' + esc(booking.title) + ' with ' + esc(booking.labourer_name) + '</p>' +
          '<p class="pre">' + decision + '</p></article>';
      }
    }
    if (html) complaintList.innerHTML = html;
    else showEmpty(complaintList, 'You have not made any complaints.');
  } catch (error) {
    showLoadError(complaintList, error, loadComplaints);
  }
}

// Five radio buttons drawn as stars
function buildStarInput() {
  let html = '';
  for (let i = 1; i <= 5; i++) {
    html += '<label><input type="radio" name="rating" value="' + i + '" required>' + svgIcon(STAR_PATH, 'star') +
      '<span class="visually-hidden">' + i + ' out of 5</span></label>';
  }
  document.getElementById('star-options').innerHTML = html;
}

function openBookingDialog(dialog, aboutId, booking) {
  chosenBooking = booking;
  openDialog(dialog);
  document.getElementById(aboutId).textContent = booking.title + ' with ' + booking.labourer_name;
}

bookingList.addEventListener('click', function (event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.closest('article').dataset.id;
  const booking = bookings.find(function (item) { return String(item.id) === id; });
  const action = button.dataset.action;

  if (action === 'cancel' && confirm('Cancel this booking?')) {
    runAction(button, () => api('/bookings/' + booking.id + '/status', 'POST', { status: 'Cancelled' }),
      'Booking cancelled', loadBookings);
  }
  if (action === 'accept-quote') {
    runAction(button, () => api('/quotes/' + button.dataset.quote + '/respond', 'POST', { accept: true }),
      'Quote accepted', loadBookings);
  }
  if (action === 'decline-quote' && confirm('Decline this quote?')) {
    runAction(button, () => api('/quotes/' + button.dataset.quote + '/respond', 'POST', { accept: false }),
      'Quote declined', loadBookings);
  }
  if (action === 'review') openBookingDialog(reviewDialog, 'review-about', booking);
  if (action === 'complain') openBookingDialog(complaintDialog, 'complaint-about', booking);
});

handleForm(reviewForm, async function () {
  await api('/bookings/' + chosenBooking.id + '/review', 'POST', {
    rating: Number(reviewForm.elements.rating.value),
    comment: reviewForm.elements.comment.value.trim()
  });
  reviewDialog.close();
  toast('Thank you for your review');
  loadBookings();
});

handleForm(complaintForm, async function () {
  await api('/bookings/' + chosenBooking.id + '/complaints', 'POST', {
    subject: complaintForm.elements.subject.value.trim(),
    details: complaintForm.elements.details.value.trim()
  });
  complaintDialog.close();
  toast('Your complaint was sent');
  loadBookings();
});

appReady.then(function (me) {
  if (!requireRole(me, ['customer'])) return;
  setupAccountForm(me.user);
  buildStarInput();
  setupTabs(function (tab) {
    if (tab === 'bookings') loadBookings();
    if (tab === 'complaints') loadComplaints();
  });
});

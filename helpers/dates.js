// "Today" always means today in Pakistan, whatever the computer's time zone is.
function todayInPakistan() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}

// The helpers below use UTC only, so a date never moves by a day.
function addDays(date, days) {
  const moved = new Date(date + 'T00:00:00Z');
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

// 0 = Sunday ... 6 = Saturday
function weekdayOf(date) {
  return new Date(date + 'T00:00:00Z').getUTCDay();
}

module.exports = { todayInPakistan, addDays, weekdayOf };

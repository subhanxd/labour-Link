// An error that is safe to show to the user, for example httpError(404, 'Booking not found.')
function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  err.showToUser = true;
  return err;
}

module.exports = { httpError };

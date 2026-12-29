// Both functions take the open transaction, so a notification is only saved if the action was.

async function notify(tx, userId, message, link) {
  await tx.query(
    'INSERT INTO notifications (user_id, message, link) VALUES ($1, $2, $3)',
    [userId, message, link]
  );
}

async function notifyAdmins(tx, message, link) {
  await tx.query(
    `INSERT INTO notifications (user_id, message, link)
     SELECT id, $1, $2 FROM users WHERE role = 'admin' AND is_active`,
    [message, link]
  );
}

module.exports = { notify, notifyAdmins };

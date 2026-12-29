// Messages page: the list of people on one side, the open chat on the other

const chat = document.getElementById('chat');
const listBox = document.getElementById('conversation-list');
const placeholder = document.getElementById('thread-placeholder');
const thread = document.getElementById('thread');
const messageBox = document.getElementById('thread-messages');
const messageForm = document.getElementById('message-form');
const messageInput = document.getElementById('message-body');
const sendButton = document.getElementById('send-button');
const profileLink = document.getElementById('profile-link');

let me = null;
let openId = null;          // who the open chat is with
let shownIds = new Set();   // messages already on the screen
let chatLoaded = false;
let chatFailed = false;
let lastDay = '';
let lastListHtml = '';
const drafts = {};          // half typed messages, one for each person

// ---------- Conversation list ----------

function conversationHtml(person) {
  const unread = person.unread
    ? '<span class="badge">' + esc(person.unread) + '<span class="visually-hidden"> unread</span></span>'
    : '';
  return '<button type="button" class="conversation" data-id="' + esc(person.user_id) + '">' +
    '<span class="initials" aria-hidden="true">' + esc(initials(person.full_name)) + '</span>' +
    '<span class="conversation-text"><strong>' + esc(person.full_name) + '</strong>' +
    '<span>' + esc(person.last_message) + '</span></span>' +
    '<span class="conversation-side"><time>' + esc(formatWhen(person.last_at)) + '</time>' + unread + '</span>' +
    '</button>';
}

// Highlight the person whose chat is open
function markOpen() {
  listBox.querySelectorAll('.conversation').forEach(function (button) {
    button.setAttribute('aria-current', String(Number(button.dataset.id) === openId));
  });
}

async function loadConversations() {
  try {
    const data = await api('/conversations');
    let html = data.conversations.map(conversationHtml).join('');
    if (!html) {
      const hint = me.user.role === 'customer'
        ? 'No conversations yet. Open a worker profile to send a message.'
        : 'No conversations yet. Messages from customers will show up here.';
      html = '<p class="state">' + hint + '</p>';
    }

    // Only redraw when something changed, so the list does not flicker or lose focus
    if (html !== lastListHtml) {
      const focusedId = listBox.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      lastListHtml = html;
      listBox.innerHTML = html;
      if (focusedId) {
        const sameButton = listBox.querySelector('[data-id="' + focusedId + '"]');
        if (sameButton) sameButton.focus();
      }
      markOpen();
    }
  } catch (error) {
    if (!lastListHtml) showLoadError(listBox, error, loadConversations);
  }
}

// ---------- The open chat ----------

// Add only the messages that are not on the screen yet
function addMessages(messages) {
  const nearBottom = messageBox.scrollHeight - messageBox.scrollTop - messageBox.clientHeight < 80;
  let added = false;

  for (const message of messages) {
    if (shownIds.has(message.id)) continue;
    if (shownIds.size === 0) messageBox.innerHTML = '';
    shownIds.add(message.id);
    added = true;

    const day = new Date(message.created_at).toDateString();
    if (day !== lastDay) {
      lastDay = day;
      messageBox.insertAdjacentHTML('beforeend', '<p class="day-label">' + esc(formatStamp(message.created_at)) + '</p>');
    }
    const mine = message.sender_id === me.user.id;
    messageBox.insertAdjacentHTML('beforeend', '<div class="message' + (mine ? ' mine' : '') + '">' +
      '<p>' + esc(message.body) + '</p><time>' + esc(formatClock(message.created_at)) + '</time></div>');
  }

  if (shownIds.size === 0 && !messageBox.querySelector('.state')) showEmpty(messageBox, 'No messages yet. Say hello.');
  // Stay where the reader is, unless they were already at the newest message
  if (added && (nearBottom || !chatLoaded)) messageBox.scrollTop = messageBox.scrollHeight;
}

function showPerson(person) {
  document.getElementById('thread-name').textContent = person.full_name;
  document.getElementById('thread-role').textContent = person.role === 'labourer' ? 'Labourer' : 'Customer';
  profileLink.hidden = person.role !== 'labourer';
  profileLink.href = 'worker.html?id=' + encodeURIComponent(person.id);
}

async function loadChat() {
  const id = openId;
  if (!id) return;
  chatFailed = false;

  try {
    const data = await api('/messages/' + id);
    if (id !== openId) return; // another chat was opened while we were waiting

    if (!chatLoaded) {
      showPerson(data.user);
      messageForm.hidden = false;
      messageBox.innerHTML = '';
    }
    addMessages(data.messages);

    if (!chatLoaded) {
      chatLoaded = true;
      // opening a chat marks its messages as read
      loadConversations();
      refreshCounts();
    }
  } catch (error) {
    if (id !== openId || chatLoaded) return; // a missed refresh is tried again later
    chatFailed = true;
    messageForm.hidden = true;
    showLoadError(messageBox, error, loadChat);
  }
}

function openChat(id) {
  if (openId) drafts[openId] = messageInput.value;
  openId = id;
  shownIds = new Set();
  chatLoaded = false;
  lastDay = '';

  messageInput.value = drafts[id] || '';
  showFormError(messageForm, '');
  document.getElementById('thread-name').textContent = '';
  document.getElementById('thread-role').textContent = '';
  profileLink.hidden = true;
  messageForm.hidden = true;
  showLoading(messageBox);

  chat.classList.add('show-thread'); // on phones this swaps the list for the chat
  placeholder.hidden = true;
  thread.hidden = false;
  markOpen();
  loadChat();
}

function closeChat() {
  if (openId) drafts[openId] = messageInput.value;
  openId = null;
  chat.classList.remove('show-thread');
  thread.hidden = true;
  placeholder.hidden = false;
  markOpen();
}

// messages.html?user=5 opens that chat
function openFromAddress() {
  const user = new URLSearchParams(location.search).get('user');
  if (/^[0-9]+$/.test(user || '')) openChat(Number(user));
  else closeChat();
}

listBox.addEventListener('click', function (event) {
  const button = event.target.closest('.conversation');
  if (!button) return;
  const id = Number(button.dataset.id);
  if (id !== openId) history.pushState(null, '', 'messages.html?user=' + id);
  openChat(id);
});

document.getElementById('back-button').addEventListener('click', function () {
  history.pushState(null, '', 'messages.html');
  closeChat();
});

// ---------- Sending ----------

handleForm(messageForm, async function () {
  const id = openId;
  const typed = messageInput.value;
  if (!typed.trim()) return;

  messageInput.value = ''; // they can start typing the next one straight away
  try {
    await api('/messages/' + id, 'POST', { body: typed.trim() });
  } catch (error) {
    if (id === openId) messageInput.value = typed + messageInput.value;
    else drafts[id] = typed;
    throw error;
  }
  await loadChat();
  if (id === openId) messageBox.scrollTop = messageBox.scrollHeight;
  loadConversations();
});

// Enter sends on a computer. On a phone it starts a new line.
messageInput.addEventListener('keydown', function (event) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && matchMedia('(pointer: fine)').matches) {
    event.preventDefault();
    if (!sendButton.disabled) messageForm.requestSubmit();
  }
});

// ---------- Start ----------

// Check for new messages, but only while this tab is on screen
function poll() {
  if (document.visibilityState !== 'visible') return;
  loadConversations();
  if (!chatFailed) loadChat();
}

appReady.then(function (result) {
  me = result;
  if (!requireRole(me, ['customer', 'labourer'])) return;
  loadConversations();
  openFromAddress();
  window.addEventListener('popstate', openFromAddress);
  setInterval(poll, 4000);
  document.addEventListener('visibilitychange', poll);
});

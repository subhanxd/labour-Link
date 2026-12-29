// Log in page

const loginForm = document.getElementById('login-form');
const loginNote = document.getElementById('login-note');
const next = safeNext(new URLSearchParams(location.search).get('next'));

// Keep "next" if the visitor decides to sign up instead
if (next) {
  document.getElementById('register-link').href = 'register.html?next=' + encodeURIComponent(next);
}

appReady.then(function (me) {
  if (me.user) {
    loginNote.innerHTML = 'You are logged in as ' + esc(me.user.full_name) + ' (' + esc(me.user.role) + '). ' +
      'Log in below to use another account, or <a href="' + homePage(me.user.role) + '">go to your dashboard</a>.';
    loginNote.hidden = false;
  } else if (next) {
    loginNote.textContent = 'Please log in to continue.';
    loginNote.hidden = false;
  }
});

handleForm(loginForm, async function () {
  const data = await api('/auth/login', 'POST', {
    email: loginForm.elements.email.value.trim(),
    password: loginForm.elements.password.value
  });
  location.href = pageAfterLogin(data.user, next);
});

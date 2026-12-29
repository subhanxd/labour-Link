// Sign up page for customers and labourers

const registerForm = document.getElementById('register-form');
const labourerFields = document.getElementById('labourer-fields');
const address = new URLSearchParams(location.search);
const next = safeNext(address.get('next'));

if (next) {
  document.getElementById('login-link').href = 'login.html?next=' + encodeURIComponent(next);
}

// Labourers also choose a trade and a city
function showRoleFields() {
  const isLabourer = registerForm.elements.role.value === 'labourer';
  labourerFields.hidden = !isLabourer;
  registerForm.elements.service_id.required = isLabourer;
  registerForm.elements.city.required = isLabourer;
}

async function loadOptions() {
  try {
    const meta = await api('/meta');
    for (const service of meta.services) {
      registerForm.elements.service_id.add(new Option(service.name, service.id));
    }
    for (const city of meta.cities) {
      registerForm.elements.city.add(new Option(city, city));
    }
  } catch (error) {
    showFormError(registerForm, 'Could not load trades and cities. ' + error.message);
  }
}

registerForm.addEventListener('change', showRoleFields);

handleForm(registerForm, async function () {
  const fields = registerForm.elements;
  const details = {
    full_name: fields.full_name.value.trim(),
    email: fields.email.value.trim(),
    phone: fields.phone.value.trim(),
    password: fields.password.value,
    role: fields.role.value
  };
  if (details.role === 'labourer') {
    details.service_id = Number(fields.service_id.value);
    details.city = fields.city.value;
  }

  const data = await api('/auth/register', 'POST', details);

  // Back to where they were, or a sensible first page
  if (next) location.href = pageAfterLogin(data.user, next);
  else if (data.user.role === 'labourer') location.href = 'labourer.html#profile';
  else location.href = 'search.html';
});

// register.html?role=labourer starts on the labourer choice
if (address.get('role') === 'labourer') registerForm.elements.role.value = 'labourer';
showRoleFields();
loadOptions();

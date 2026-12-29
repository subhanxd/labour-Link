// Search page: filters are kept in the address so they can be shared or bookmarked

const filterForm = document.getElementById('filter-form');
const resultBox = document.getElementById('results');
const resultCount = document.getElementById('result-count');
const FILTERS = ['q', 'service_id', 'city', 'min_rating', 'verified'];
let latestSearch = 0;

// The filters that are in the address bar right now
function filtersFromAddress() {
  const address = new URLSearchParams(location.search);
  const filters = new URLSearchParams();
  for (const name of FILTERS) {
    if (address.get(name)) filters.set(name, address.get(name));
  }
  return filters;
}

// Put the values from the address back into the form
function fillForm() {
  const filters = filtersFromAddress();
  for (const name of ['q', 'service_id', 'city', 'min_rating']) {
    filterForm.elements[name].value = filters.get(name) || '';
  }
  filterForm.elements.verified.checked = filters.get('verified') === '1';
}

async function runSearch() {
  const searchNumber = ++latestSearch;
  const filters = filtersFromAddress();
  resultCount.textContent = '';
  showLoading(resultBox);

  try {
    const data = await api('/labourers?' + filters.toString());
    if (searchNumber !== latestSearch) return; // a newer search has started
    showResults(data.labourers, filters.toString() !== '');
  } catch (error) {
    if (searchNumber === latestSearch) showLoadError(resultBox, error, runSearch);
  }
}

function showResults(workers, hasFilters) {
  if (workers.length === 0) {
    resultCount.textContent = 'No workers found';
    resultBox.innerHTML = hasFilters ? '<p class="full-row"><button type="button" class="btn" data-clear>Clear filters</button></p>' : '';
    return;
  }
  resultCount.textContent = workers.length + (workers.length === 1 ? ' worker found' : ' workers found');
  resultBox.innerHTML = workers.map(function (worker) { return workerPass(worker, 'h3'); }).join('');
}

// Save the form into the address, then search
function submitSearch() {
  const filters = new URLSearchParams();
  for (const name of ['q', 'service_id', 'city', 'min_rating']) {
    const value = filterForm.elements[name].value.trim();
    if (value) filters.set(name, value);
  }
  if (filterForm.elements.verified.checked) filters.set('verified', '1');

  const query = filters.toString();
  history.pushState(null, '', 'search.html' + (query ? '?' + query : ''));
  runSearch();
}

function clearFilters() {
  history.pushState(null, '', 'search.html');
  fillForm();
  runSearch();
}

async function loadOptions() {
  try {
    const meta = await api('/meta');
    for (const service of meta.services) {
      filterForm.elements.service_id.add(new Option(service.name, service.id));
    }
    for (const city of meta.cities) {
      filterForm.elements.city.add(new Option(city, city));
    }
  } catch (error) {
    toast(error.message, 'error');
  }
}

filterForm.addEventListener('submit', function (event) {
  event.preventDefault();
  submitSearch();
});

// Drop-downs and the checkbox search straight away
filterForm.addEventListener('change', function (event) {
  if (event.target.name !== 'q') submitSearch();
});

document.getElementById('clear-button').addEventListener('click', clearFilters);
resultBox.addEventListener('click', function (event) {
  if (event.target.closest('[data-clear]')) clearFilters();
});

// Back and forward buttons
window.addEventListener('popstate', function () {
  fillForm();
  runSearch();
});

// The drop-downs need their options before we can select one from the address
loadOptions().then(function () {
  fillForm();
  runSearch();
});

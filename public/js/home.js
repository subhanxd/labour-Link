// Home page: search bar, categories and top-rated workers

const categoryBox = document.getElementById('categories');
const topBox = document.getElementById('top-workers');

// Fill the skill suggestions, the city list and the category tiles
async function loadCategories() {
  showLoading(categoryBox);
  try {
    const meta = await api('/meta');

    let skills = '';
    let tiles = '';
    for (const service of meta.services) {
      skills += '<option value="' + esc(service.name) + '"></option>';
      tiles += '<a class="category trade-' + esc(tradeKey(service.name)) + '" href="search.html?service_id=' + encodeURIComponent(service.id) + '">' +
        '<span class="medal">' + tradeIcon(service.name) + '</span><span>' + esc(service.name) + '</span></a>';
    }

    let cities = '<option value="">Any city</option>';
    for (const city of meta.cities) {
      cities += '<option value="' + esc(city) + '">' + esc(city) + '</option>';
    }

    document.getElementById('skill-list').innerHTML = skills;
    document.getElementById('home-city').innerHTML = cities;
    if (meta.services.length === 0) showEmpty(categoryBox, 'No services yet');
    else categoryBox.innerHTML = tiles;
  } catch (error) {
    showLoadError(categoryBox, error, loadCategories);
  }
}

// The server already sends the best rated first, so take the first six
async function loadTopWorkers() {
  showLoading(topBox);
  try {
    const data = await api('/labourers');
    const top = data.labourers.slice(0, 6);
    if (top.length === 0) {
      showEmpty(topBox, 'No workers yet');
      return;
    }
    topBox.innerHTML = top.map(function (worker) { return workerPass(worker, 'h3'); }).join('');
  } catch (error) {
    showLoadError(topBox, error, loadTopWorkers);
  }
}

// The "join as a worker" box is only for visitors
appReady.then(function (me) {
  if (me.user) document.getElementById('join-section').hidden = true;
});

loadCategories();
loadTopWorkers();

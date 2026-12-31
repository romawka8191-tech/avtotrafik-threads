const API = 'https://graph.threads.com/v1.0';

let userId = '';
let token = '';
let voiceSamples = [];
let selectedThread = null;
let plan = [];

function getParams() {
  userId = document.getElementById('userId').value.trim();
  token = document.getElementById('token').value.trim();
  if (!userId || !token) {
    alert('Введите User ID и Access Token');
    return false;
  }
  return true;
}

async function connectProfile() {
  if (!getParams()) return;
  const info = document.getElementById('profileInfo');
  info.innerHTML = 'Загрузка...';
  try {
    const profileRes = await fetch(`${API}/${userId}?fields=username,name,threads_biography&access_token=${token}`);
    const profile = await profileRes.json();
    if (profile.error) throw new Error(profile.error.message);

    const postsRes = await fetch(`${API}/${userId}/threads?fields=text,timestamp,permalink&limit=20&access_token=${token}`);
    const posts = await postsRes.json();
    if (posts.error) throw new Error(posts.error.message);

    voiceSamples = (posts.data || []).map(p => p.text).filter(Boolean);
    info.innerHTML = `<strong>Профиль:</strong> @${profile.username || '—'} (${profile.name || ''})<br>
      <strong>Голос загружен:</strong> ${voiceSamples.length} постов для анализа стиля.`;
  } catch (e) {
    info.innerHTML = 'Ошибка: ' + e.message + '<br>Проверьте токен и права threads_basic.';
  }
}

async function searchThreads() {
  if (!getParams()) return;
  const q = document.getElementById('keywords').value.trim();
  if (!q) return alert('Введите ключевые слова');
  const results = document.getElementById('searchResults');
  results.innerHTML = 'Поиск...';
  try {
    const url = `${API}/keyword_search?q=${encodeURIComponent(q)}&search_type=TOP&fields=id,text,permalink,username,timestamp&limit=10&access_token=${token}`;
    const res = await fetch(url);
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    const posts = data.data || [];
    if (posts.length === 0) {
      results.innerHTML = 'Ничего не найдено. Возможно, нужно одобрение threads_keyword_search или попробуйте другие слова.';
      return;
    }
    results.innerHTML = posts.map((p, i) => `
      <div class="thread" onclick="selectThread(${i})" data-idx="${i}">
        <strong>@${p.username || '—'}</strong> · ${new Date(p.timestamp).toLocaleDateString('ru')}
        <p>${(p.text || '').slice(0, 280)}${(p.text || '').length > 280 ? '…' : ''}</p>
        <small><a href="${p.permalink}" target="_blank">ссылка</a></small>
      </div>
    `).join('');
    window._searchPosts = posts;
  } catch (e) {
    results.innerHTML = 'Ошибка поиска: ' + e.message;
  }
}

function selectThread(idx) {
  selectedThread = window._searchPosts[idx];
  document.querySelectorAll('.thread').forEach(el => el.classList.remove('selected'));
  document.querySelector(`.thread[data-idx="${idx}"]`).classList.add('selected');
  document.getElementById('selectedThread').innerHTML = `<strong>Выбрано:</strong> ${(selectedThread.text || '').slice(0, 200)}…`;
}

function adaptSelected() {
  if (!selectedThread) return alert('Сначала выберите ветку');
  const original = selectedThread.text || '';
  const samples = voiceSamples.slice(0, 5).join('\n---\n');
  const prompt = `Адаптируй этот успешный тред под мой голос.\n\nМои примеры стиля:\n${samples}\n\nИсходный тред:\n${original}\n\nНапиши новую ветку (3-7 постов), сохрани структуру и пользу, но полностью своим голосом, без копипасты.`;
  const basicAdapted = `Адаптировано под ваш стиль:\n\n${original.replace(/я /gi, 'я ').slice(0, 400)}…\n\n(Полный вариант получите, вставив промпт в Grok/Claude)`;
  document.getElementById('adaptedText').innerHTML = `
    <h3>Базовая адаптация</h3>
    <pre>${basicAdapted}</pre>
    <h3>Промпт для точной адаптации</h3>
    <textarea rows="8" style="width:100%">${prompt}</textarea>
    <button onclick="navigator.clipboard.writeText(this.previousElementSibling.value)">Копировать промпт</button>
  `;
  window._lastAdapted = basicAdapted;
}

function addToPlan() {
  if (!window._lastAdapted && !selectedThread) return alert('Сначала адаптируйте');
  const item = {
    text: window._lastAdapted || selectedThread.text,
    source: selectedThread?.permalink || '',
    added: new Date().toISOString()
  };
  plan.push(item);
  renderPlan();
}

function renderPlan() {
  const ul = document.getElementById('contentPlan');
  ul.innerHTML = plan.map((item, i) => `<li>${i+1}. ${(item.text || '').slice(0, 120)}… <small>${item.source ? '<a href="'+item.source+'" target="_blank">источник</a>' : ''}</small></li>`).join('');
}

async function runAutopilot() {
  if (!getParams()) return;
  const q = document.getElementById('keywords').value.trim() || 'эксперт';
  alert('Автопилот запущен: ищу 5 веток, адаптирую и добавляю в план.');
  await searchThreads();
  setTimeout(() => {
    if (window._searchPosts && window._searchPosts.length) {
      for (let i = 0; i < Math.min(5, window._searchPosts.length); i++) {
        selectedThread = window._searchPosts[i];
        adaptSelected();
        addToPlan();
      }
      alert('Автопилот добавил ветки в план. Проверьте и опубликуйте.');
    }
  }, 1500);
}

async function publishNext() {
  if (plan.length === 0) return alert('План пуст');
  if (!getParams()) return;
  const item = plan[0];
  const text = (item.text || '').slice(0, 500);
  try {
    const containerRes = await fetch(`${API}/${userId}/threads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ media_type: 'TEXT', text, access_token: token })
    });
    const container = await containerRes.json();
    if (container.error) throw new Error(container.error.message);
    await new Promise(r => setTimeout(r, 5000));
    const pubRes = await fetch(`${API}/${userId}/threads_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ creation_id: container.id, access_token: token })
    });
    const published = await pubRes.json();
    if (published.error) throw new Error(published.error.message);
    alert('Опубликовано! ID: ' + published.id);
    plan.shift();
    renderPlan();
  } catch (e) {
    alert('Ошибка публикации: ' + e.message + '\nНужны права threads_content_publish. Лимит 250 постов/сутки.');
  }
}

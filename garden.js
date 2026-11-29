import { SceneController } from './scene.js';
import { installGlass } from './glass.js';

const clip = name => 'assets/scenes/' + name + '.mp4';

const states = {
  intro: {
    src: clip('intro'), view: 'home', after: 'main-idle', speedFor: { transfer: 2.5 }
  },
  'main-idle': {
    src: clip('main-idle'), view: 'home', loop: true, blend: true,
    startFrom: { 'zoom-out': 7 },
    routes: { transfer: 'zoom-in' }
  },
  'zoom-in': {
    src: clip('zoom-in'), view: 'transfer', after: 'macro-idle', blend: true,
    reverseTo: 'zoom-out', frameRate: 24, routes: { home: 'zoom-out' }
  },
  'macro-idle': {
    // Without a separate clip this state keeps the last zoom-in frame.
    // An independent looping clip would leave zoom-out to start at frame zero.
    view: 'transfer', reverseTo: 'zoom-out', frameRate: 24, routes: { home: 'zoom-out' }
  },
  'zoom-out': {
    src: clip('zoom-out'), view: 'returning', after: 'main-idle', blend: true,
    reveal: { view: 'home', remaining: .42 },
    reverseTo: 'zoom-in', frameRate: 24, routes: { transfer: 'zoom-in' }
  }
};

function fitPhone() {
  const stage = document.querySelector('.stage');
  const gap = stage.clientWidth > 600 ? 24 : 0;
  const scale = Math.min(1, (stage.clientWidth - gap) / 450, (stage.clientHeight - gap) / 920);
  document.documentElement.style.setProperty('--fit', scale);
}
fitPhone();
new ResizeObserver(fitPhone).observe(document.querySelector('.stage'));

const screen = document.querySelector('.screen');
const overlay = document.querySelector('.overlay');
const dashboard = document.querySelector('.dashboard');
const content = document.querySelector('#sheet-content');
const title = document.querySelector('#sheet-title');
const closeButton = document.querySelector('.close');
const balance = document.querySelector('#balance');
const transferButton = document.querySelector('[data-open=transfer]');
const titles = { cards: 'Карта GARDEN', profile: 'Профиль', notifications: 'Уведомления', topup: 'Пополнить', transfer: 'Перевести', qr: 'QR карты', staking: 'Стейкинг USDT', history: 'История' };
const transactions = [];
let cents = 1200032;
let opener;
let panel;
const money = value => (value / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const row = (label, value) => '<div class="row"><span>' + label + '</span><strong>' + value + '</strong></div>';

function showPanel(key, trigger) {
  if (key === 'home') return;
  panel = key;
  const isTransfer = key === 'transfer';
  overlay.classList.toggle('transfer-overlay', isTransfer);
  overlay.classList.remove('transfer-leaving');
  overlay.inert = false;
  screen.dataset.view = isTransfer ? 'transfer' : 'home';
  opener = trigger;
  title.textContent = titles[key];
  let html;
  switch (key) {
    case 'cards':
      html = '<div class="card-preview"><small>GARDEN</small><strong>•••• 5312</strong></div>' + row('Баланс', money(cents) + ' $');
      break;
    case 'profile':
      html = row('Профиль', 'Демонстрационный') + row('Основная карта', '•••• 5312');
      break;
    case 'notifications':
      html = '<p>Пока нет новых уведомлений.</p>';
      break;
    case 'history':
      html = transactions.length ? transactions.map(entry => row(titles[entry.kind], (entry.kind === 'topup' ? '+' : '−') + money(entry.amount) + ' $')).join('') : '<p>Операций пока нет.</p>';
      break;
    case 'qr':
      html = '<img class="qr-image" src="assets/card-qr.svg" alt="QR-код со ссылкой на демо-карту GARDEN"><p>Отсканируйте код, чтобы открыть демо-карту GARDEN.</p>';
      break;
    case 'staking':
      html = row('Актив', 'USDT') + row('Ставка в макете', 'до 18%') + '<p>Предпросмотр предложения. Открытие счёта появится в следующей версии.</p>';
      break;
    default:
      html = '<form><label for="amount">Сумма в долларах</label><input id="amount" name="amount" type="text" inputmode="decimal" maxlength="12" required placeholder="0,00" autocomplete="off">' +
        '<p>' + (key === 'topup' ? 'Демо-пополнение карты •••• 5312.' : 'Демо-перевод с карты •••• 5312 на тестовый счёт.') + '</p><button class="primary">' + titles[key] + '</button></form>';
  }
  content.innerHTML = html;
  overlay.hidden = false;
  dashboard.inert = true;
  closeButton.focus({ preventScroll: true });
}
function closePanel(keepDashboardHidden = false) {
  if (panel === 'transfer') {
    screen.dataset.view = keepDashboardHidden ? 'returning' : 'home';
    overlay.inert = true;
    overlay.classList.add('transfer-leaving');
  } else {
    overlay.hidden = true;
  }
  panel = null;
  dashboard.inert = keepDashboardHidden;
  if (!keepDashboardHidden) opener?.focus({ preventScroll: true });
}

overlay.addEventListener('animationend', event => {
  if (event.animationName === 'transfer-overlay-out' && overlay.classList.contains('transfer-leaving')) {
    overlay.hidden = true;
    overlay.classList.remove('transfer-leaving', 'transfer-overlay');
  }
});

function sceneRoute() {
  return location.hash === '#transfer' ? 'transfer' : 'home';
}

async function loadLocalClip(src) {
  // WebKit can seek a local blob even when static hosting returns a full 200
  // response to an MP4 byte-range request.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(src, { signal: controller.signal });
    if (!response.ok) throw new Error('Could not preload video: ' + src);
    return URL.createObjectURL(await response.blob());
  } finally {
    clearTimeout(timeout);
  }
}

const needsLocalClips = navigator.vendor === 'Apple Computer, Inc.' ||
  /iPhone|iPad|iPod/.test(navigator.userAgent);
const scene = new SceneController(document.querySelector('.scene'), {
  states, initial: 'intro', route: sceneRoute(),
  loadSource: needsLocalClips ? loadLocalClip : undefined
});

function syncRoute() {
  const route = sceneRoute();
  if (route === 'transfer' && panel !== 'transfer') transferButton.setAttribute('aria-busy', 'true');
  else transferButton.removeAttribute('aria-busy');
  scene.setRoute(route);
}

scene.addEventListener('statechange', ({ detail: { view } }) => {
  if (view === 'transfer' && sceneRoute() === 'transfer' && panel !== 'transfer') {
    transferButton.removeAttribute('aria-busy');
    showPanel('transfer', transferButton);
  } else if (view === 'returning' && panel === 'transfer') {
    closePanel(true);
  } else if (view === 'home') {
    if (panel === 'transfer') closePanel();
    else if (screen.dataset.view === 'returning') {
      screen.dataset.view = 'home';
      dashboard.inert = false;
      opener?.focus({ preventScroll: true });
    }
  }
});

window.addEventListener('popstate', syncRoute);
window.addEventListener('hashchange', syncRoute);
scene.start();
syncRoute();
installGlass(screen);

function dismiss() {
  if (sceneRoute() === 'transfer') {
    if (history.state?.gardenTransfer) {
      history.back();
    } else {
      history.replaceState(history.state, '', location.pathname + location.search);
      syncRoute();
    }
    return;
  }
  if (panel && panel !== 'transfer') closePanel();
}
document.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => {
  if (button === transferButton) {
    if (sceneRoute() !== 'transfer') {
      history.pushState({ gardenTransfer: true }, '', '#transfer');
      syncRoute();
    }
  } else if (sceneRoute() === 'home' && panel !== 'transfer') {
    showPanel(button.dataset.open, button);
  }
}));
closeButton.addEventListener('click', dismiss);
overlay.addEventListener('click', event => { if (event.target === overlay) dismiss(); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (panel || sceneRoute() === 'transfer')) {
    dismiss();
    return;
  }
  if (overlay.hidden || overlay.inert) return;
  if (event.key !== 'Tab') return;
  const controls = [...overlay.querySelectorAll('button, input')];
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
content.addEventListener('input', event => event.target.setCustomValidity(''));
content.addEventListener('submit', event => {
  event.preventDefault();
  const input = event.target.elements.amount;
  const value = input.value.trim().replace(',', '.');
  const amount = Math.round(Number(value) * 100);
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value) || amount <= 0 || (panel === 'transfer' && amount > cents)) {
    input.setCustomValidity(panel === 'transfer' && amount > cents ? 'Недостаточно средств' : 'Введите положительную сумму с точностью до цента');
    input.reportValidity();
    return;
  }
  cents += panel === 'topup' ? amount : -amount;
  transactions.unshift({ kind: panel, amount });
  balance.textContent = money(cents);
  title.textContent = 'Готово';
  content.innerHTML = row('Сумма', money(amount) + ' $') + '<p>Демо-операция добавлена в историю.</p>';
  closeButton.focus();
});
if (location.hash === '#card-5312') showPanel('cards', document.querySelector('.account'));

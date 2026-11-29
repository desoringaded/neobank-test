import { createScene } from './scene.js';

export const setScene = createScene(document.querySelector('.scene'));

function fitPhone() {
  const stage = document.querySelector('.stage');
  const gap = stage.clientWidth > 600 ? 24 : 0;
  const scale = Math.min(1, (stage.clientWidth - gap) / 450, (stage.clientHeight - gap) / 920);
  document.documentElement.style.setProperty('--fit', scale);
}
fitPhone();
new ResizeObserver(fitPhone).observe(document.querySelector('.stage'));

// Sample a rounded lens normal into R/G. The flat interior samples the original
// backdrop, while pixels in the curved rim are displaced toward the centre.
function installLens(name, width, height, selector) {
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(canvas.width, canvas.height);
  const radius = height / 2;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const px = (x + .5) / 2;
      const dx = px - Math.max(radius, Math.min(width - radius, px));
      const dy = (y + .5) / 2 - radius;
      const distance = Math.hypot(dx, dy);
      const rim = Math.max(0, Math.min(1, 1 - (radius - distance) / 9));
      const bend = Math.sin(rim * Math.PI / 2) ** 2 * 96 / (distance || 1);
      const i = 4 * (y * canvas.width + x);
      pixels.data.set([128 - dx * bend, 128 - dy * bend, 128, 255], i);
    }
  }
  context.putImageData(pixels, 0, 0);
  const ns = 'http://www.w3.org/2000/svg';
  const filter = document.createElementNS(ns, 'filter');
  filter.id = 'lens-' + name;
  const set = (node, props) => Object.entries(props).forEach(([key, value]) => node.setAttribute(key, value));
  set(filter, { x: '0%', y: '0%', width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
  const map = document.createElementNS(ns, 'feImage');
  set(map, { href: canvas.toDataURL(), x: '0%', y: '0%', width: '100%', height: '100%', preserveAspectRatio: 'none', result: 'normals' });
  const refraction = document.createElementNS(ns, 'feDisplacementMap');
  set(refraction, { in: 'SourceGraphic', in2: 'normals', scale: 20, xChannelSelector: 'R', yChannelSelector: 'G' });
  filter.append(map, refraction);
  document.querySelector('.definitions defs').append(filter);
  document.querySelectorAll(selector).forEach(el => el.style.setProperty('--lens', 'url(#' + filter.id + ')'));
}
// WebKit uses the CSS lens surface. Chromium also supports SVG backdrop displacement.
if (window.chrome && CSS.supports('backdrop-filter', 'url(#lens)')) {
  installLens('orb', 57, 57, '.orb');
  installLens('account', 118, 37, '.account');
  installLens('dock', 311, 63, '.dock');
}

const overlay = document.querySelector('.overlay');
const dashboard = document.querySelector('.dashboard');
const content = document.querySelector('#sheet-content');
const title = document.querySelector('#sheet-title');
const closeButton = document.querySelector('.close');
const balance = document.querySelector('#balance');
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
function dismiss() {
  overlay.hidden = true;
  dashboard.inert = false;
  opener?.focus({ preventScroll: true });
}
document.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => showPanel(button.dataset.open, button)));
closeButton.addEventListener('click', dismiss);
overlay.addEventListener('click', event => { if (event.target === overlay) dismiss(); });
document.addEventListener('keydown', event => {
  if (overlay.hidden) return;
  if (event.key === 'Escape') dismiss();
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

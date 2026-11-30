import { SceneController } from './scene.js';
import { bank, installBank, recordOperation, recipients } from './bank.js';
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
const transferButton = document.querySelector('[data-open=transfer]');
const titles = { cards: 'Карта GARDEN', profile: 'Профиль', notifications: 'Уведомления', topup: 'Пополнить', transfer: 'Перевести', qr: 'QR карты', staking: 'Стейкинг USDT', history: 'История' };
let draftTransfer;
const openBank = installBank();
let opener;
let panel;
const money = value => (value / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const row = (label, value) => '<div class="row"><span>' + label + '</span><strong>' + value + '</strong></div>';

function sourceCardField() {
  const available = bank.cards.filter(card => !card.frozen);
  if (available.length === 1) {
    return '<input type="hidden" name="source" value="' + available[0].id + '"><p>С карты •• ' + available[0].id + '</p>';
  }
  return '<label for="source">С карты</label><select id="source" name="source">' +
    available.map(card => '<option value="' + card.id + '">Garden •• ' + card.id + '</option>').join('') + '</select>';
}

function showPanel(key, trigger) {
  if (key === 'home') { document.querySelector('.home-scroll').scrollTo({top:0,behavior:'smooth'}); return; }
  if (key === 'cards' || key === 'history') {
    openBank(trigger.classList.contains('account') ? 'card/5312' : key);
    return;
  }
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
    case 'profile':
      html = row('Профиль', 'Демонстрационный') + row('Основная карта', '•••• 5312');
      break;
    case 'notifications':
      html = '<p>Пока нет новых уведомлений.</p>';
      break;
    case 'qr':
      html = '<img class="qr-image" src="assets/card-qr.svg" alt="QR-код со ссылкой на демо-карту GARDEN"><p>Отсканируйте код, чтобы открыть демо-карту GARDEN.</p>';
      break;
    case 'staking':
      html = row('Актив', 'USDT') + row('Ставка в макете', 'до 18%') + '<p>Предпросмотр предложения. Открытие счёта появится в следующей версии.</p>';
      break;
    default:
      draftTransfer = null;
      if (isTransfer && bank.cards.every(card => card.frozen)) {
        html = '<p>Все карты заморожены. Чтобы сделать перевод, разморозьте карту в разделе «Карты».</p>';
        break;
      }
      html = '<form>' + (isTransfer ? '<label for="recipient">Получатель</label><select id="recipient" name="recipient">'+recipients.map(name=>'<option>'+name+'</option>').join('')+'</select>' : '') + '<label for="amount">Сумма в долларах</label><input id="amount" name="amount" type="text" inputmode="decimal" maxlength="12" required placeholder="0,00" autocomplete="off">' +
        (isTransfer ? sourceCardField() : '<p>Демо-пополнение карты •••• 5312.</p>') + '<button class="primary">' + (isTransfer?'Продолжить':titles[key]) + '</button></form>';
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
    document.querySelector('.home-scroll').scrollTop = 0;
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
  const controls = [...overlay.querySelectorAll('button, input, select')];
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
content.addEventListener('input', event => event.target.setCustomValidity(''));
content.addEventListener('submit', event => {
  event.preventDefault();
  if (panel !== 'transfer' && panel !== 'topup') return;
  if (panel === 'transfer' && draftTransfer) {
    if(draftTransfer.amount > bank.balance || !bank.cards.some(c => c.id === draftTransfer.cardId && !c.frozen)) { showPanel('transfer',transferButton); return; }
    recordOperation('transfer', draftTransfer.amount, draftTransfer.recipient, draftTransfer.cardId);
    title.textContent='Перевод выполнен';
    content.innerHTML=row('Получатель',draftTransfer.recipient)+row('Сумма',money(draftTransfer.amount)+' $')+'<button type="button" class="primary" data-finish>Готово</button>';
    draftTransfer=null; content.querySelector('[data-finish]').addEventListener('click',dismiss);closeButton.focus();return;
  }
  const input = event.target.elements.amount;
  const value = input.value.trim().replace(',', '.');
  const amount = Math.round(Number(value) * 100);
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value) || amount <= 0 || (panel === 'transfer' && amount > bank.balance)) {
    input.setCustomValidity(panel === 'transfer' && amount > bank.balance ? 'Недостаточно средств' : 'Введите положительную сумму с точностью до цента');
    input.reportValidity();
    return;
  }
  if(panel==='transfer'){
    const recipient=event.target.elements.recipient.value;
    if(!recipients.includes(recipient))return;
    const cardId=event.target.elements.source.value;
    if (!bank.cards.some(c => c.id === cardId && !c.frozen)) return;
    draftTransfer={amount,recipient,cardId};title.textContent='Проверить перевод';
    content.innerHTML=row('Получатель',recipient)+row('Сумма',money(amount)+' $')+row('С карты','•• '+cardId)+row('Комиссия','0,00 $')+'<form><button class="primary">Подтвердить перевод</button><button type="button" class="bank-link" data-edit>Изменить</button></form>';
    content.querySelector('[data-edit]').addEventListener('click',()=>{showPanel('transfer',transferButton);content.querySelector('#recipient').value=recipient;content.querySelector('#amount').value=value;content.querySelector('[name=source]').value=cardId;});
    content.querySelector('.primary').focus();return;
  }
  recordOperation('topup', amount);
  title.textContent = 'Готово';
  content.innerHTML = row('Сумма', money(amount) + ' $') + '<p>Демо-операция добавлена в историю.</p>';
  closeButton.focus();
});

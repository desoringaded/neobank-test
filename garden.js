import { SceneController } from './scene.js';
import { bank, installBank, recordOperation, recipients, activeCards, selectedCard, masked } from './bank.js';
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
const titles = { topup: 'Пополнить', transfer: 'Перевести', qr: 'QR карты', staking: 'Стейкинг USDT' };
const bankPanels = new Set(['cards', 'choose', 'history', 'profile', 'notifications']);
let draftTransfer;
const openBank = installBank();
let opener;
let panel;
const money = value => (value / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const row = (label, value) => '<div class="row"><span>' + label + '</span><strong>' + value + '</strong></div>';

function sourceCardField() {
  const available = activeCards().filter(card => !card.frozen);
  const currentId = selectedCard()?.id;
  const options = available.map(card => `<option value="${card.id}" ${card.id === currentId ? 'selected' : ''}>Карта ${masked(card.id)}</option>`);
  return '<label for="source">Карта списания</label><select id="source" name="source">' + options.join('') + '</select>';
}

function moneyForm(isTransfer) {
  const keys = ['1','2','3','4','5','6','7','8','9',',','0','⌫'].map(key =>
    `<button type="button" data-digit="${key}" aria-label="${key === '⌫' ? 'Стереть цифру' : key}">${key}</button>`).join('');
  return `<form novalidate class="money-form">
    <div class="amount-block">
      <label for="amount">Сумма</label>
      <div class="amount-field"><span aria-hidden="true">$</span>
        <input id="amount" name="amount" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="0" aria-describedby="available amount-error">
      </div>
      <small id="available">На основном счёте ${money(bank.balance)} $</small>
      <small id="amount-error" role="status"></small>
    </div>
    ${isTransfer ? '<label for="recipient">Получатель</label><select id="recipient" name="recipient">' +
      recipients.map(name => '<option>' + name + '</option>').join('') + '</select>' + sourceCardField() : ''}
    <button class="primary">${isTransfer ? 'Продолжить' : 'Пополнить счёт'}</button>
    <div class="number-pad" role="group" aria-label="Цифровая клавиатура">${keys}</div>
  </form>`;
}

function showPanel(key, trigger) {
  if (key === 'home') { document.querySelector('.home-scroll').scrollTo({top:0,behavior:'smooth'}); return; }
  if (bankPanels.has(key)) {
    openBank(key);
    return;
  }
  panel = key;
  const isTransfer = key === 'transfer';
  overlay.classList.toggle('transfer-overlay', isTransfer);
  overlay.classList.toggle('money-overlay', isTransfer || key === 'topup');
  overlay.classList.remove('transfer-leaving');
  overlay.inert = false;
  screen.dataset.view = isTransfer ? 'transfer' : 'home';
  opener = trigger;
  title.textContent = titles[key];
  let html;
  switch (key) {
    case 'qr':
      html = '<img class="qr-image" src="assets/card-qr.svg" alt="QR-код со ссылкой на демо-карту GARDEN"><p>Отсканируйте код, чтобы открыть демо-карту GARDEN.</p>';
      break;
    case 'staking':
      html = row('Актив', 'USDT') + row('Ставка в макете', 'до 18%') + '<p>Предпросмотр предложения. Открытие счёта появится в следующей версии.</p>';
      break;
    default:
      draftTransfer = null;
      if (isTransfer && !activeCards().some(card => !card.frozen)) {
        html = '<p>Для перевода нужна активная карта. Откройте раздел «Карты», чтобы выпустить или разморозить её.</p>';
        break;
      }
      html = moneyForm(isTransfer);
  }
  content.innerHTML = html;
  overlay.hidden = false;
  dashboard.inert = true;
  const focusTarget = content.querySelector('#amount') || (overlay.classList.contains('money-overlay') ? closeButton : overlay.querySelector('.sheet-handle'));
  focusTarget.focus({ preventScroll: true });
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
  dashboard.inert = keepDashboardHidden || screen.classList.contains('bank-open');
  if (!dashboard.inert) opener?.focus({ preventScroll: true });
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
  if (route === 'transfer' && panel !== 'transfer') showPanel('transfer', transferButton);
  if (route === 'home' && panel === 'transfer') closePanel();
  scene.setRoute(route);
}

scene.addEventListener('statechange', ({ detail: { view } }) => {
  if (view === 'transfer' && sceneRoute() === 'transfer' && panel !== 'transfer') {
    transferButton.removeAttribute('aria-busy');
    showPanel('transfer', transferButton);
  } else if (view === 'returning' && panel === 'transfer') {
    closePanel(true);
  } else if (view === 'home') {
    if (panel === 'transfer' && sceneRoute() === 'home') closePanel();
    else if (screen.dataset.view === 'returning') {
      screen.dataset.view = 'home';
      dashboard.inert = screen.classList.contains('bank-open');
      if (!dashboard.inert) opener?.focus({ preventScroll: true });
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
  const controls = [...overlay.querySelectorAll('button, input, select')].filter(el => el.getClientRects().length && !el.disabled);
  const first = controls[0], last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
const handle = overlay.querySelector('.sheet-handle');
handle.addEventListener('click', dismiss);
let dragStart;
handle.addEventListener('pointerdown', event => {
  dragStart = event.clientY;
  handle.setPointerCapture(event.pointerId);
});
handle.addEventListener('pointerup', event => {
  if (event.clientY - dragStart > 22) dismiss();
  dragStart = undefined;
});

function updateKeyboardInset() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const bounds = screen.getBoundingClientRect();
  const covered = Math.max(0, bounds.bottom - viewport.height - viewport.offsetTop);
  screen.style.setProperty('--keyboard-inset', covered * screen.clientHeight / bounds.height + 'px');
}
window.visualViewport?.addEventListener('resize', updateKeyboardInset);
window.visualViewport?.addEventListener('scroll', updateKeyboardInset);
content.addEventListener('input', event => {
  if (event.target.id !== 'amount') return;
  event.target.removeAttribute('aria-invalid');
  content.querySelector('#amount-error').textContent = '';
});
content.addEventListener('pointerdown', event => {
  if (event.target.closest('[data-digit]')) event.preventDefault();
});
content.addEventListener('click', event => {
  const key = event.target.closest('[data-digit]')?.dataset.digit;
  if (!key) return;
  const input = content.querySelector('#amount');
  let start = input.selectionStart;
  const end = input.selectionEnd;
  if (key === '⌫' && start === end) start = Math.max(0, start - 1);
  if (key !== '⌫' && input.value.length - (end-start) >= input.maxLength) return;
  input.setRangeText(key === '⌫' ? '' : key, start, end, 'end');
  input.focus({preventScroll:true});
  input.dispatchEvent(new Event('input', {bubbles:true}));
});
content.addEventListener('submit', event => {
  event.preventDefault();
  if (panel !== 'transfer' && panel !== 'topup') return;
  if (panel === 'transfer' && draftTransfer) {
    if(draftTransfer.amount > bank.balance || !activeCards().some(c => c.id === draftTransfer.cardId && !c.frozen)) { showPanel('transfer',transferButton); return; }
    const { amount, recipient, cardId } = draftTransfer;
    draftTransfer = null;
    const entry = recordOperation('transfer', amount, recipient, cardId);
    overlay.inert = true;
    openBank('transfer-complete/' + entry.id, true);
    syncRoute();
    return;
  }
  const input = event.target.elements.amount;
  const value = input.value.trim().replace(',', '.');
  const amount = Math.round(Number(value) * 100);
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value) || amount <= 0 || (panel === 'transfer' && amount > bank.balance)) {
    input.setAttribute('aria-invalid','true');
    content.querySelector('#amount-error').textContent = panel === 'transfer' && amount > bank.balance
      ? 'На счёте недостаточно денег' : 'Введите сумму больше нуля, до двух знаков после запятой';
    input.focus({preventScroll:true});
    return;
  }
  if(panel==='transfer'){
    const recipient=event.target.elements.recipient.value;
    if(!recipients.includes(recipient))return;
    const cardId=event.target.elements.source.value;
    if (!activeCards().some(c => c.id === cardId && !c.frozen)) return;
    draftTransfer={amount,recipient,cardId};title.textContent='Проверить перевод';
    content.innerHTML=row('Получатель',recipient)+row('Сумма',money(amount)+' $')+row('Счёт','Основной · USD')+row('Карта',masked(cardId))+row('Комиссия','0,00 $')+'<form><button class="primary">Подтвердить перевод</button><button type="button" class="bank-link" data-edit>Изменить</button></form>';
    content.querySelector('[data-edit]').addEventListener('click',()=>{showPanel('transfer',transferButton);content.querySelector('#recipient').value=recipient;content.querySelector('#amount').value=value;content.querySelector('[name=source]').value=cardId;});
    content.querySelector('.primary').focus();return;
  }
  recordOperation('topup', amount);
  title.textContent = 'Готово';
  content.innerHTML = row('Сумма', money(amount) + ' $') + '<p>Демо-операция добавлена в историю.</p>';
  closeButton.focus();
});

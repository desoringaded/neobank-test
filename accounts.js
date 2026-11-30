import { getAccount, renderAccountLedger } from './bank.js';

// The posters remain available during video loading and with reduced motion.
// Add the matching loop URL to a scene's video field when its animation is ready.
const pages = [
  {
    id: 'savings', poster: 'assets/scenes/savings.webp', video: null,
    actions: [['Пополнить', 'plus'], ['Снять', 'transfer-up']]
  },
  {
    id: 'main',
    actions: [['Пополнить', 'plus'], ['Перевести', 'transfer'], ['QR', 'qr']]
  },
  {
    id: 'crypto', poster: 'assets/scenes/crypto.webp', video: null,
    actions: [['Получить', 'transfer-down'], ['Отправить', 'transfer-up']]
  }
];

const amountText = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const symbol = currency => currency === 'USD' ? '$' : currency;
const icon = name => name === 'transfer'
  ? '<img src="assets/transfer.svg" width="24" height="24" alt="">'
  : '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';

function addMedia(scene) {
  const players = new Map();
  for (const page of pages) {
    if (!page.poster) continue;
    const frame = document.createElement('div');
    frame.className = 'account-media';
    frame.dataset.accountMedia = page.id;
    const image = new Image();
    image.alt = '';
    image.width = 941;
    image.height = 1672;
    image.decoding = 'async';
    image.src = page.poster;
    frame.append(image);
    if (page.video) {
      const video = document.createElement('video');
      video.preload = 'none';
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.poster = page.poster;
      video.src = page.video;
      video.addEventListener('playing', () => { video.dataset.playing = ''; });
      video.addEventListener('error', () => { delete video.dataset.playing; });
      frame.append(video);
      players.set(page.id, video);
    }
    scene.append(frame);
  }
  return players;
}

export function installAccounts(onAccountChange = () => {}) {
  const screen = document.querySelector('.screen');
  const viewport = screen.querySelector('.home-scroll');
  const scroller = screen.querySelector('.home-content');
  const switcher = screen.querySelector('.account-switch');
  const label = switcher.querySelector('.account-label');
  const balance = switcher.querySelector('.account-balance');
  const options = screen.querySelector('.account-options');
  const actions = [...screen.querySelectorAll('.actions > button')];
  const stakeOffer = screen.querySelector('.offer');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const players = addMedia(screen.querySelector('.scene'));
  let index = 1;
  let gesture;
  let ignoreClickUntil = 0;

  function updatePlayers() {
    for (const [id, video] of players) {
      if (id === pages[index].id && !document.hidden && !reducedMotion.matches) {
        video.play().catch(() => { delete video.dataset.playing; });
      } else {
        video.pause();
        if (reducedMotion.matches) delete video.dataset.playing;
      }
    }
  }

  function refresh() {
    const current = getAccount(pages[index].id);
    const amount = amountText.format(current.balance / 100);
    const unit = symbol(current.currency);
    label.textContent = current.label;
    balance.querySelector('#balance').textContent = amount;
    balance.querySelector('.currency').textContent = unit;
    const length = amount.length + unit.length;
    balance.classList.toggle('wide', length > 11);
    balance.classList.toggle('long', length > 15);
    switcher.setAttribute('aria-label', current.label + ', ' + amount + ' ' + unit + '. Выбрать счёт');
    for (const button of options.children) {
      const option = getAccount(button.dataset.selectAccount);
      button.querySelector('small').textContent = amountText.format(option.balance / 100) + ' ' + symbol(option.currency);
      button.setAttribute('aria-current', String(option.id === current.id));
    }
    renderAccountLedger(current.id);
  }

  function menu(open, restoreFocus = false) {
    options.hidden = !open;
    switcher.setAttribute('aria-expanded', String(open));
    if (open) options.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
    else if (restoreFocus) switcher.focus({ preventScroll: true });
  }

  function select(id, animate = true) {
    const nextIndex = pages.findIndex(page => page.id === id);
    if (nextIndex < 0) return;
    const direction = nextIndex - index;
    index = nextIndex;
    const page = pages[index];
    delete screen.dataset.accountDrag;
    screen.dataset.account = page.id;
    onAccountChange(page.id);
    screen.style.setProperty('--account-shift', (1 - index) * 100 + '%');
    viewport.scrollTop = 0;
    for (let i = 0; i < actions.length; i++) {
      const action = page.actions[i];
      const button = actions[i];
      button.hidden = !action;
      if (!action) continue;
      button.querySelector('.orb').innerHTML = icon(action[1]);
      button.lastElementChild.textContent = action[0];
    }
    stakeOffer.hidden = page.id === 'savings';
    const ledger = screen.querySelector('.home-ledger');
    const ledgerTitle = page.id === 'main' ? 'Последние операции' : 'Операции по счёту';
    ledger.querySelector('h2').textContent = ledgerTitle;
    ledger.setAttribute('aria-label', ledgerTitle);
    ledger.querySelector('[data-bank]').dataset.bank = page.id === 'main' ? 'history' : 'history/' + page.id;
    menu(false);
    updatePlayers();
    refresh();
    if (direction && animate && !reducedMotion.matches) {
      for (const element of [label, balance, screen.querySelector('.actions'), screen.querySelector('.home-ledger')]) {
        element.animate(
          [{ opacity: .3, transform: 'translateX(' + Math.sign(direction) * 12 + 'px)' }, { opacity: 1, transform: 'none' }],
          { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' }
        );
      }
    }
  }

  for (const page of pages) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.selectAccount = page.id;
    button.innerHTML = '<span></span>' + icon('check');
    button.querySelector('span').append(getAccount(page.id).label, document.createElement('small'));
    options.append(button);
  }
  switcher.addEventListener('click', () => menu(options.hidden));
  options.addEventListener('click', event => {
    const button = event.target.closest('[data-select-account]');
    if (!button) return;
    select(button.dataset.selectAccount);
    switcher.focus({ preventScroll: true });
  });
  document.addEventListener('pointerdown', event => {
    if (!options.hidden && !options.contains(event.target) && !switcher.contains(event.target)) menu(false);
  });
  document.addEventListener('focusin', event => {
    if (!options.hidden && !options.contains(event.target) && !switcher.contains(event.target)) menu(false);
  });
  document.addEventListener('keydown', event => {
    if (!options.hidden && event.key === 'Escape') {
      event.preventDefault();
      menu(false, true);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (screen.querySelector('.dashboard').inert || !options.hidden || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target !== document.body && !viewport.contains(event.target)) return;
    const next = pages[index + (event.key === 'ArrowLeft' ? -1 : 1)];
    if (next) { event.preventDefault(); select(next.id); }
  });

  // Browser vertical pan and pinch-zoom stay native. Capture only after the
  // horizontal gesture wins, so taps on the account title still open its menu.
  viewport.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !options.hidden) return;
    if (event.target.closest('button:not(.account-switch), input, select')) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, horizontal: false };
  });
  viewport.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.horizontal) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) { gesture = undefined; return; }
      gesture.horizontal = true;
      viewport.setPointerCapture(event.pointerId);
      screen.dataset.accountDrag = '';
    }
    const width = viewport.getBoundingClientRect().width;
    const progress = Math.max(1 - (pages.length - 1), Math.min(1, (1 - index) + dx / width));
    screen.style.setProperty('--account-shift', progress * 100 + '%');
  });
  function finishGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.horizontal) {
      const dx = event.clientX - gesture.x;
      const width = viewport.getBoundingClientRect().width;
      const fast = Math.abs(dx) > width * .065 && Math.abs(dx) / Math.max(1, event.timeStamp - gesture.time) > .4;
      const change = event.type === 'pointerup' && (Math.abs(dx) > width * .15 || fast);
      const next = change && pages[index - Math.sign(dx)];
      delete screen.dataset.accountDrag;
      ignoreClickUntil = performance.now() + 100;
      if (next) select(next.id);
      else screen.style.setProperty('--account-shift', (1 - index) * 100 + '%');
    }
    gesture = undefined;
  }
  viewport.addEventListener('pointerup', finishGesture);
  viewport.addEventListener('pointercancel', finishGesture);
  viewport.addEventListener('lostpointercapture', event => {
    // On touch, the initial target implicitly captures the pointer. Its loss
    // bubbles here when the scroller takes capture for a horizontal swipe.
    if (event.target === viewport) finishGesture(event);
  });
  scroller.addEventListener('click', event => {
    if (performance.now() < ignoreClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('garden:bankchange', refresh);
  document.addEventListener('visibilitychange', updatePlayers);
  reducedMotion.addEventListener('change', updatePlayers);
  select('main', false);
  return { get id() { return pages[index].id; }, select, refresh };
}

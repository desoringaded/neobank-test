import { installSearchKeyboard } from './search-keyboard.js';
import { fundingBackdrop } from './funding-media.js';
import { SceneController } from './scene.js';
import { installBank } from './bank.js';
import { installAccounts } from './accounts.js';
import { createPayments } from './payments.js';
import { createQr } from './qr.js';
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
const sheet = overlay.querySelector('.sheet');
const bankPanels = new Set(['products', 'cards', 'choose', 'history', 'profile', 'notifications']);
const openBank = installBank();
let scene;
const accounts = installAccounts(id => scene?.setActive(id === 'main' && !document.hidden));
document.addEventListener('garden:selectaccount', event => accounts.select(event.detail.id));
document.addEventListener('visibilitychange', () => scene?.setActive(accounts.id === 'main' && !document.hidden));
let opener;
let panel;

const payments = createPayments({ content, title, overlay, complete, dismiss });
const qr = createQr({ content, title, overlay, complete, dismiss });

function panelRoute() {
  const match = /^#(transfer|topup|qr|staking)(?:\/(main|savings|crypto))?$/.exec(location.hash);
  return match ? { key: match[1], accountId: match[2] || 'main' } : null;
}

function showPanel(key, accountId) {
  accounts.select(accountId);
  panel = key;
  if (key === 'topup') overlay.insertAdjacentHTML('afterbegin', fundingBackdrop(accountId, 'entryClip'));
  overlay.hidden = false;
  overlay.inert = false;
  overlay.classList.remove('transfer-leaving');
  overlay.classList.toggle('transfer-overlay', key === 'transfer' && accountId === 'main');
  overlay.classList.toggle('money-overlay', key === 'transfer' || key === 'topup');
  screen.dataset.view = key === 'transfer' ? 'transfer' : 'sheet';
  dashboard.inert = true;
  sheet.scrollTop = 0;
  if (key === 'transfer' || key === 'topup') payments.open(key, accountId);
  else if (key === 'qr') qr.open();
  else {
    title.textContent = 'Стейкинг USDT';
    content.innerHTML = '<div class="row"><span>Актив</span><strong>USDT</strong></div><div class="row"><span>Ставка в макете</span><strong>до 18%</strong></div><p>Демонстрационное предложение стейкинга USDT.</p>';
  }
  if (!overlay.contains(document.activeElement)) {
    const first = content.querySelector('input,button') || (closeButton.offsetHeight ? closeButton : sheet);
    first.focus({ preventScroll: true });
  }
}

function closePanel(animate = false) {
  overlay.querySelector('.funding-backdrop')?.remove();
  if (panel === 'qr') qr.close();
  const fadeOut = animate && overlay.classList.contains('transfer-overlay');
  overlay.inert = true;
  if (fadeOut) overlay.classList.add('transfer-leaving');
  else overlay.hidden = true;
  panel = null;
  screen.dataset.view = 'home';
  dashboard.inert = screen.classList.contains('bank-open');
  if (!dashboard.inert) opener?.focus({ preventScroll: true });
}

overlay.addEventListener('animationend', event => {
  if (event.animationName === 'transfer-overlay-out' && overlay.classList.contains('transfer-leaving')) {
    overlay.hidden = true;
    overlay.classList.remove('transfer-leaving', 'transfer-overlay');
  }
});

function sceneRoute() {
  const route = panelRoute();
  return route?.key === 'transfer' && route.accountId === 'main' ? 'transfer' : 'home';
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
scene = new SceneController(document.querySelector('.scene'), {
  states, initial: 'intro', route: sceneRoute(),
  loadSource: needsLocalClips ? loadLocalClip : undefined
});

function syncRoute() {
  const route = panelRoute();
  const legacyCrypto = route?.accountId === 'crypto' && ['transfer','topup'].includes(route.key);
  if (route?.key === 'staking' || legacyCrypto) {
    if (panel) closePanel();
    openBank(legacyCrypto ? (route.key === 'transfer' ? 'crypto/hub' : 'crypto/receive') : 'products/new/stake', true);
    return;
  }
  if (route && (panel !== route.key || accounts.id !== route.accountId)) {
    if (panel) closePanel();
    showPanel(route.key, route.accountId);
  } else if (!route && panel) {
    closePanel(!screen.classList.contains('bank-open'));
  }
  scene.setRoute(sceneRoute());
}

function complete(entry) {
  closePanel();
  openBank('transfer-complete/' + entry.id, true);
  syncRoute();
}

function dismiss() {
  if (!panel || overlay.inert) return;
  overlay.inert = true;
  if (history.state?.gardenPanel || history.state?.gardenTransfer) {
    history.back();
  } else {
    history.replaceState(history.state, '', location.pathname + location.search);
    syncRoute();
  }
}

window.addEventListener('popstate', syncRoute);
window.addEventListener('hashchange', syncRoute);
if (location.hash.startsWith('#crypto/')) accounts.select('crypto');
scene.setActive(accounts.id === 'main' && !document.hidden);
scene.start();
syncRoute();
installGlass(screen);
installSearchKeyboard(screen);

dashboard.addEventListener('click', event => {
  const button = event.target.closest('[data-open]');
  if (!button || dashboard.inert || panel) return;
  const key = button.dataset.open;
  if (key === 'home') {
    document.querySelector('.home-scroll').scrollTo({ top: 0, behavior: 'smooth' });
  } else if (key === 'staking') {
    openBank('products/new/stake');
  } else if (accounts.id === 'crypto' && ['transfer', 'topup', 'qr'].includes(key)) {
    openBank({transfer:'crypto/hub', topup:'crypto/receive', qr:'crypto/exchange/USDT'}[key]);
  } else if (bankPanels.has(key)) {
    openBank(key);
  } else if (['transfer', 'topup', 'qr', 'staking'].includes(key)) {
    opener = button;
    const scroll = document.querySelector('.home-scroll');
    scroll.scrollTop = 0;
    const suffix = accounts.id === 'main' ? '' : '/' + accounts.id;
    history.pushState({ gardenPanel: true }, '', '#' + key + suffix);
    syncRoute();
  }
});
content.addEventListener('garden:paymentqr', () => {
  history.pushState({ gardenPanel: true }, '', '#qr');
  syncRoute();
});
closeButton.addEventListener('click', dismiss);
overlay.addEventListener('click', event => { if (event.target === overlay) dismiss(); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && panel) {
    event.preventDefault();
    if ((panel === 'transfer' || panel === 'topup') && payments.back()) return;
    dismiss();
    return;
  }
  if (overlay.hidden || overlay.inert) return;
  if (event.key !== 'Tab') return;
  const controls = [...overlay.querySelectorAll('button, input, select')].filter(el => el.tabIndex >= 0 && el.getClientRects().length && !el.disabled);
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
  const editing = document.activeElement?.matches('input:not([readonly]), textarea:not([readonly])');
  const inset = editing && viewport.scale === 1 && bounds.height ? covered * screen.clientHeight / bounds.height : 0;
  screen.style.setProperty('--native-keyboard-inset', inset + 'px');
}
window.visualViewport?.addEventListener('resize', updateKeyboardInset);
window.visualViewport?.addEventListener('scroll', updateKeyboardInset);

screen.addEventListener('focusin', updateKeyboardInset);
screen.addEventListener('focusout', () => requestAnimationFrame(updateKeyboardInset));

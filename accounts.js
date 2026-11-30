import { accountScenes, scenePoster, sceneVideo } from './funding-media.js';
import { tokenIcon } from './token-icon.js';
import { getAssets } from './asset-data.js';
import { renderAccountOverview } from './account-overview.js';
import { installParticleSwipe } from './particle-swipe.js';
import { getAccount, renderAccountLedger } from './bank.js';

const pages = [
  {
    id: 'savings', idle: accountScenes.savings.idle,
    actions: [['Пополнить', 'plus'], ['Снять', 'transfer-up']]
  },
  {
    id: 'main',
    actions: [['Пополнить', 'plus'], ['Перевести', 'transfer'], ['QR', 'qr']]
  },
  {
    id: 'crypto', idle: accountScenes.crypto.idle,
    actions: [['Получить', 'transfer-down'], ['Перевести', 'transfer-up'], ['Обменять', 'exchange']]
  }
];

const amountText = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const symbol = currency => currency === 'USD' ? '$' : currency;
const icon = name => name === 'transfer'
  ? '<img src="assets/transfer.svg" width="24" height="24" alt="">'
  : '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';

// Each slot keeps its lens and glyphs mounted. Only one caption and glyph
// are shown in a slot, even if a swipe stops between two accounts.
function prepareActions(actions) {
  const variants = pages.map(() => []);
  for (const [slot, button] of actions.entries()) {
    const lens = button.querySelector('.orb');
    const caption = button.lastElementChild;
    caption.classList.add('action-captions');
    for (const [container, part] of [[lens, 1], [caption, 0]]) {
      const nodes = new Map();
      for (const [index, page] of pages.entries()) {
        // An absent slot fades as a whole (the QR action). Keep its single
        // glyph and caption inside the lens until it is fully transparent.
        const value = (page.actions[slot] || pages[1].actions[slot])[part];
        if (!nodes.has(value)) {
          const node = document.createElement('span');
          node.className = 'action-variant';
          node.setAttribute('aria-hidden', 'true');
          node.hidden = true;
          if (part === 1) node.innerHTML = icon(value);
          else node.textContent = value;
          nodes.set(value, node);
        }
        variants[index].push(nodes.get(value));
      }
      container.replaceChildren(...nodes.values());
    }
  }
  let previous = [];
  return index => {
    const visible = variants[index];
    if (previous === visible) return;
    for (const node of previous) if (!visible.includes(node)) node.hidden = true;
    for (const node of visible) node.hidden = false;
    previous = visible;
  };
}

function addMedia(scene) {
  const players = new Map();
  for (const page of pages) {
    if (!page.idle) continue;
    const frame = document.createElement('div');
    frame.className = 'account-media';
    frame.dataset.accountMedia = page.id;
    const image = new Image();
    image.alt = '';
    image.width = 941;
    image.height = 1672;
    image.decoding = 'async';
    image.src = scenePoster(page.idle);
    frame.append(image);
    const video = document.createElement('video');
    video.preload = 'none';
    video.loop = true;
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.poster = image.src;
    video.src = sceneVideo(page.idle);
    video.addEventListener('playing', () => { video.dataset.playing = ''; });
    video.addEventListener('error', () => { delete video.dataset.playing; });
    frame.append(video);
    players.set(page.id, video);
    scene.append(frame);
  }
  return players;
}

export function installAccounts(onAccountChange = () => {}) {
  const screen = document.querySelector('.screen');
  const viewport = screen.querySelector('.home-scroll');
  const switcher = screen.querySelector('.account-switch');
  const label = switcher.querySelector('.account-label');
  const balance = switcher.querySelector('.account-balance');
  const options = screen.querySelector('.account-options');
  const actionBar = screen.querySelector('.actions');
  const actions = [...actionBar.children];
  const showActionVariants = prepareActions(actions);
  const stakeOffer = screen.querySelector('.offer');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const scene = screen.querySelector('.scene');
  const players = addMedia(scene);
  const particles = installParticleSwipe(scene, pages, reducedMotion);
  let index = 1;
  let gesture;
  let suppressSwipeClick = false;

  let progress = 0;
  let animation = 0;

  function position(value) {
    progress = Math.max(-1, Math.min(1, value));
    scene.style.setProperty('--account-progress', reducedMotion.matches ? Math.round(progress) : progress);
    particles.draw(progress);
    actionBar.style.setProperty('--account-progress', progress);
    showActionVariants(Math.round(1 - progress));
  }

  function settle(target) {
    cancelAnimationFrame(animation);
    const start = progress;
    const distance = Math.abs(target - start);
    if (distance < .001 || reducedMotion.matches) {
      position(target);
      return;
    }
    particles.target(start, target);
    const started = performance.now();
    const duration = 140 + 500 * Math.min(distance, 1) + 120 * Math.max(0, distance - 1);
    function step(now) {
      const t = Math.max(0, Math.min(1, (now - started) / duration));
      const eased = t * t * (3 - 2 * t);
      position(t === 1 ? target : start + (target - start) * eased);
      if (t < 1) animation = requestAnimationFrame(step);
    }
    animation = requestAnimationFrame(step);
  }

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
    const portfolio = getAssets().reduce((sum, asset) => sum + asset.balance * asset.price, 0);
    const display = account => amountText.format(account.id === 'crypto' ? portfolio : account.balance / 100);
    const amount = display(current);
    const unit = symbol(current.currency);
    label.textContent = current.label;
    balance.querySelector('#balance').textContent = amount;
    const currency = balance.querySelector('.currency');
    if (current.id === 'crypto') currency.innerHTML = tokenIcon('USDT');
    else currency.textContent = unit;
    const availableWidth = current.id === 'crypto' ? 180 : 204;
    const scaleLength = amount.replace(/[\s.,]/g, '').length * .7 + (amount.match(/[\s.,]/g)?.length || 0) * .3;
    balance.style.setProperty('--balance-size', Math.min(32.768, availableWidth / (scaleLength + .85)) + 'px');
    switcher.setAttribute('aria-label', current.label + ', ' + amount + ' ' + unit + '. Выбрать счёт');
    for (const button of options.querySelectorAll('[data-select-account]')) {
      const option = getAccount(button.dataset.selectAccount);
      button.querySelector('small').textContent = display(option) + ' ' + symbol(option.currency);
      button.setAttribute('aria-current', String(option.id === current.id));
    }
    renderAccountLedger(current.id);
    renderAccountOverview(current.id, screen.querySelector('.account-overview'));
  }

  function menu(open, restoreFocus = false) {
    options.hidden = !open;
    switcher.setAttribute('aria-expanded', String(open));
    if (open) {
      const bounds = screen.getBoundingClientRect();
      if (bounds.height) options.style.top = (switcher.getBoundingClientRect().bottom - bounds.top) * screen.clientHeight / bounds.height + 13 + 'px';
      options.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
    }
    else if (restoreFocus) switcher.focus({ preventScroll: true });
  }

  function select(id) {
    const nextIndex = pages.findIndex(page => page.id === id);
    if (nextIndex < 0) return;
    if (screen.dataset.account === id) { menu(false); return; }
    index = nextIndex;
    const page = pages[index];
    delete screen.dataset.accountDrag;
    screen.dataset.account = page.id;
    onAccountChange(page.id);
    settle(1 - index);
    viewport.scrollTop = 0;
    for (let i = 0; i < actions.length; i++) {
      const action = page.actions[i];
      const button = actions[i];
      button.inert = !action;
      if (action) button.setAttribute('aria-label', action[0]);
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
  }

  for (const page of pages) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.selectAccount = page.id;
    button.innerHTML = '<span></span>' + icon('check');
    button.querySelector('span').append(getAccount(page.id).label, document.createElement('small'));
    options.append(button);
  }
  const newProduct = document.createElement('button');
  newProduct.type = 'button';
  newProduct.dataset.bank = 'products/new';
  newProduct.className = 'account-create';
  newProduct.innerHTML = icon('plus') + '<span>Новый продукт</span>';
  options.append(newProduct);
  newProduct.addEventListener('click', () => menu(false));
  viewport.addEventListener('scroll', () => { if (!options.hidden) menu(false); }, { passive: true });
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
    suppressSwipeClick = false;
    if (!event.isPrimary || event.button !== 0 || !options.hidden) return;
    if (event.target.closest('button:not(.account-switch):not(.actions button), input, select')) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, horizontal: false };
  });
  viewport.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.horizontal) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) { gesture = undefined; return; }
      cancelAnimationFrame(animation);
      gesture.width = viewport.getBoundingClientRect().width;
      gesture.start = progress;
      gesture.horizontal = true;
      viewport.setPointerCapture(event.pointerId);
      screen.dataset.accountDrag = '';
    }
    position(gesture.start + dx / gesture.width);
  });
  function finishGesture(event) {
    if (gesture?.id !== event.pointerId) return;
    if (gesture.horizontal) {
      const dx = event.clientX - gesture.x;
      const width = gesture.width;
      const fast = Math.abs(dx) > width * .065 && Math.abs(dx) / Math.max(1, event.timeStamp - gesture.time) > .4;
      const change = event.type === 'pointerup' && (Math.abs(dx) > width * .15 || fast);
      const next = change && pages[index - Math.sign(dx)];
      delete screen.dataset.accountDrag;
      suppressSwipeClick = true;
      if (next) select(next.id);
      else settle(1 - index);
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
  viewport.addEventListener('click', event => {
    if (suppressSwipeClick && event.detail > 0) {
      suppressSwipeClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('garden:bankchange', refresh);
  document.addEventListener('visibilitychange', updatePlayers);
  reducedMotion.addEventListener('change', updatePlayers);
  select('main');
  return { get id() { return pages[index].id; }, select, refresh };
}

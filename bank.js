import { enterContent, exitSheet, updateRows } from './motion.js';
import { accounts, bank, bankTransaction, getAccount, observeBankStorage, persist as save, saveBank } from './bank-state.js';
import { adjustCryptoCents, formatQuantity, installPaymentExpiry } from './asset-data.js';
import { installCrypto } from './crypto.js';
import { createProducts } from './products.js';
import { fundingBackdrop } from './funding-media.js';
import { applyPurchaseRoundUp, autoSavingsView, saveAutoSavings } from './autosavings.js';
export { bank, getAccount, saveBank };
const palette = { rose: 'Розовый хром', graphite: 'Графит', iris: 'Ирис' };
const contacts = ['Анна К.', 'Илья М.', 'София В.', 'Марк А.'];
const money = cents => (cents / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const esc = s => String(s).replace(/[<>&"']/g, ch => ({ '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;' })[ch]);
const unit = currency => currency === 'USDT' ? 'USDT' : '$';
const accountDescription = id => accounts[id].label + ' · ' + accounts[id].currency;
const debitLabels = { main: 'С основного счёта', savings: 'С накопительного счёта', crypto: 'С криптосчёта' };
const creditLabels = { main: 'На основной счёт', savings: 'На накопительный счёт', crypto: 'На криптосчёт' };
export const activeCards = () => bank.cards.filter(card => !card.closed);
export function selectedCard() {
  const cards = activeCards();
  return cards.find(card => card.id === bank.selectedCardId) ?? cards[0];
}
export const masked = cardId => '··' + cardId;

export function issueCard(tone) {
  const used = new Set(bank.cards.map(card => card.id));
  let lastFour = Math.floor(Math.random() * 10000);
  if (used.size >= 10000) return null;
  while (used.has(String(lastFour).padStart(4, '0'))) lastFour = (lastFour + 1) % 10000;
  const card = { id: String(lastFour).padStart(4, '0'), tone, frozen: false, issuedAt: new Date().toISOString() };
  bank.cards.push(card);
  return card;
}

export const recipients = contacts;
export function recordMovement({ from = null, to = null, accountId, amount, name, detail = '', cardId = null, kind }) {
  const source = from && getAccount(from);
  const destination = to && getAccount(to);
  if (from === to || !accountId || (accountId !== from && accountId !== to)) throw new Error('Проверьте счета операции');
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Проверьте сумму');
  if (source && destination && source.currency !== destination.currency) throw new Error('Валюты счетов должны совпадать');

  const entry = {
    id: crypto.randomUUID(), kind: kind || (source ? 'transfer' : 'topup'),
    name, detail, card: cardId, accountId, from, to,
    currency: getAccount(accountId).currency,
    amount: accountId === from ? -amount : amount,
    date: new Date().toISOString()
  };
  return bankTransaction(draft => {
    if (cardId && !draft.cards.some(card => card.id === cardId && !card.closed && !card.frozen)) throw new Error('Карта недоступна');
    for (const [account, change] of [[source, -amount], [destination, amount]]) {
      if (!account) continue;
      if (account.id === 'crypto') { adjustCryptoCents(draft, change); continue; }
      const value = (account.id === 'main' ? draft.balance : draft.balances[account.id]) + change;
      if (value < 0) throw new Error('На счёте недостаточно средств');
      if (!Number.isSafeInteger(value)) throw new Error('Слишком большая сумма');
      if (account.id === 'main') draft.balance = value;
      else draft.balances[account.id] = value;
    }
    draft.entries.unshift(entry);
    applyPurchaseRoundUp(draft, entry);
    return entry;
  });
}

export function moveSavingsPocket({ id, amount, direction }) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || !['in','out'].includes(direction)) throw new Error('Проверьте сумму');
  return bankTransaction(draft => {
    const pocket = draft.products.savings.find(item => item.id === id);
    if (!pocket) throw new Error('Накопительный счёт не найден');
    const change = direction === 'in' ? amount : -amount;
    const main = draft.balance - change;
    const savings = pocket.balance + change;
    if (main < 0 || savings < 0) throw new Error('Недостаточно средств');
    if (!Number.isSafeInteger(main) || !Number.isSafeInteger(savings)) throw new Error('Слишком большая сумма');
    draft.balance = main;
    pocket.balance = savings;
    const entry = {
      id: crypto.randomUUID(), kind: 'pocket', name: pocket.name, accountId: 'main', amount: -change,
      currency: 'USD', pocketId: id, date: new Date().toISOString(),
      detail: change > 0 ? 'Пополнение накоплений' : 'Вывод из накоплений'
    };
    draft.entries.unshift(entry);
    return entry;
  });
}

function day(date) {
  const d = new Date(date), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate()-1);
  if(d.toDateString()===today.toDateString()) return 'Сегодня';
  if(d.toDateString()===yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
}
const time = date => new Date(date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const cryptoLabels = {
  receive: 'Поступление', external: 'На внешний кошелёк', garden: 'Перевод в GARDEN',
  link: 'Платёжная ссылка', request: 'Запрос платежа', exchange: 'Обмен валюты',
  bridge: 'Межсетевой перевод', stake: 'Стейкинг', own: 'Между своими счетами'
};

function entryDirection(entry) {
  if (!entry.ticker || entry.kind === 'own') return Math.sign(entry.amount);
  if (entry.kind === 'request') return 0;
  return entry.kind === 'receive' ? 1 : -1;
}
function signed(entry) {
  const direction = entryDirection(entry);
  const sign = direction > 0 ? '+' : direction < 0 ? '−' : '';
  if (entry.ticker && entry.currency !== 'USD') {
    const qty = entry.kind === 'exchange' ? entry.quantity + entry.fee : entry.quantity;
    return sign + formatQuantity(qty, entry.ticker) + ' ' + entry.ticker;
  }
  return sign + money(Math.abs(entry.amount)) + ' ' + unit(entry.currency);
}
function entryLabel(e) {
  if (e.ticker) return cryptoLabels[e.kind] || e.name;
  if (e.kind === 'roundup') return 'Автопополнение';
  if (e.from && e.to) return 'Между своими счетами';
  if (e.kind === 'pocket') return e.detail;
  if (e.kind === 'payment') return 'Оплата по QR';
  if (e.kind === 'topup') return 'Пополнение';
  return e.amount > 0 ? 'Входящий перевод' : 'Исходящий перевод';
}

function receiptRoute(entry) {
  return entry.ticker ? 'crypto/operation/' + entry.id : 'receipt/' + entry.id;
}

function entryForAccount(entry, accountId) {
  if ((entry.accountId || 'main') === accountId) return entry;
  if (entry.from !== accountId && entry.to !== accountId) return null;
  return { ...entry, accountId, currency: accounts[accountId].currency, amount: entry.to === accountId ? Math.abs(entry.amount) : -Math.abs(entry.amount) };
}
function entryRow(entry, { direction = entryDirection(entry), amount = signed(entry), route = '' } = {}) {
  const internal = entry.from && entry.to;
  const name = internal ? (entry.amount > 0 ? debitLabels[entry.from] : creditLabels[entry.to]) : entry.name;
  const mark = internal || ['exchange', 'bridge'].includes(entry.kind) ? 'exchange'
    : entry.kind === 'payment' ? 'qr' : direction > 0 ? 'transfer-down' : direction < 0 ? 'transfer-up' : 'history';
  const target = route || receiptRoute(entry) + (internal && !entry.ticker ? '/' + entry.accountId : '');
  const label = entryLabel(entry);
  return `<button type="button" class="entry-row" data-bank="${esc(target)}">
    <i class="entry-mark" aria-hidden="true">${icon(mark)}</i>
    <span><b>${esc(name)}</b><small>${name === label ? '' : esc(label) + ' · '}${time(entry.date)}</small></span>
    <strong class="${direction > 0 ? 'income' : ''}">${esc(amount)}</strong>
  </button>`;
}
export function renderAccountLedger(id) {
  const entries = bank.entries.map(entry => entryForAccount(entry, id)).filter(Boolean).slice(0,3);
  document.querySelector('#home-rows').innerHTML = entries.length ? entries.map(entry => entryRow(entry)).join('') : '<p class="bank-note">По этому счёту пока нет операций.</p>';
}
function renderHome() {
  document.dispatchEvent(new Event('garden:bankchange'));
}
const art = (card, mini=false) => '<div aria-hidden="true" class="plastic '+card.tone+(mini?' miniature':'')+'"><div class="silk"></div><div class="plastic-head"><b>GARDEN</b><span>✳</span></div><div class="plastic-foot"><span>'+(card.type === 'physical' ? 'Debit' : 'Virtual debit')+'</span><b>'+(card.id ? masked(card.id) : '')+'</b></div></div>';
const line=(label,value)=>'<div class="bank-line"><span>'+label+'</span><b>'+value+'</b></div>';
const action=(route,label,primary=true)=>'<button class="'+(primary?'bank-primary':'bank-link')+'" data-bank="'+route+'">'+label+'</button>';
const listButton=(route,label,sub='')=>'<button class="menu-row" data-bank="'+route+'"><span>'+label+(sub?'<small>'+sub+'</small>':'')+'</span><i>›</i></button>';
function title(name, withBack = true) {
  const heading = '<h1 tabindex="-1">' + name + '</h1>';
  if (!withBack) return heading;
  return '<header class="bank-heading"><button type="button" class="title-back" data-back aria-label="Назад">'
    + icon('back-chevron') + '</button>' + heading + '</header>';
}
const isUnread = notice => !bank.readNotices.includes(notice.id);
const noticeCategories = {
  operations: { title: 'Операции', description: 'Переводы, пополнения и покупки' },
  cards: { title: 'Карты', description: 'Выпуск новых карт' }
};
const noticeEnabled = category => bank.profile.notificationPreferences?.[category] !== false;

function notices() {
  const operations = bank.entries.map(entry => ({
    id: 'operation-' + entry.id,
    route: receiptRoute(entry),
    title: entryLabel(entry),
    info: entry.from && entry.to ? accounts[entry.from].label + ' → ' + accounts[entry.to].label : entry.name,
    amount: signed(entry),
    icon: entry.amount > 0 ? 'transfer-down' : 'transfer-up',
    date: entry.date
  }));
  const cards = bank.cards.filter(card => card.issuedAt).map(card => ({
    id: 'issued-' + card.id,
    route: 'card/' + card.id,
    title: 'Карта выпущена',
    info: palette[card.tone] + ' · ' + masked(card.id),
    icon: 'cards',
    date: card.issuedAt
  }));
  return [...(noticeEnabled('operations') ? operations : []), ...(noticeEnabled('cards') ? cards : [])]
    .sort((a, b) => b.date.localeCompare(a.date));
}

function updateBell() {
  const count = notices().filter(isUnread).length;
  document.querySelector('.bell-dot').hidden = count === 0;
  document.querySelector('.bell').setAttribute('aria-label', count ? 'Уведомления, непрочитанных: ' + count : 'Уведомления');
}

function profileLink(route, symbol, label, subtitle) {
  return `<button class="menu-row profile-link" data-bank="${route}">
    <i aria-hidden="true">${icon(symbol)}</i>
    <span>${label}<small>${subtitle}</small></span>
    <b aria-hidden="true">›</b>
  </button>`;
}

function profileView() {
  const name = bank.profile.name;
  const initials = name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('');
  const unread = notices().filter(isUnread).length;
  return `${title('Профиль')}
    <div class="profile-identity">
      <div class="profile-avatar" aria-hidden="true">${esc(initials)}</div>
      <h2>${esc(name)}</h2>
      ${action('profile/edit', 'Изменить имя', false)}
    </div>
    <div class="profile-section">
      ${profileLink('products', 'products', 'Мои продукты', 'Карты, накопления и криптовалюта')}
      ${profileLink('history', 'history', 'История операций', 'По всем счетам')}
      ${profileLink('notifications', 'bell', 'Уведомления', unread ? 'Непрочитанных: ' + unread : 'Нет новых')}
    </div>
    <div class="profile-section">
      ${profileLink('profile/preferences', 'bell', 'Настройки уведомлений', 'Выбор событий для ленты')}
      ${profileLink('profile/about', 'profile', 'О приложении', 'Как устроен прототип GARDEN')}
    </div>`;
}

function profilePreferences() {
  return `${title('Настройки уведомлений')}
    <p class="bank-note">Выберите события, которые появятся в ленте уведомлений и на значке колокольчика.</p>
    <div class="profile-section">${Object.entries(noticeCategories).map(([category, item]) => `
      <button type="button" class="menu-row profile-setting" role="switch" aria-checked="${noticeEnabled(category)}"
        aria-label="${item.title}" data-notice-preference="${category}">
        <span>${item.title}<small>${item.description}</small></span><i class="profile-switch" aria-hidden="true"></i>
      </button>`).join('')}</div>`;
}

function profileAbout() {
  return `${title('О приложении')}
    <div class="profile-section profile-about">
      <strong>GARDEN</strong>
      <p>Интерактивный прототип банка. Счета, карты и операции демонстрационные.</p>
      <p>История, имя профиля и настройки сохраняются в этом браузере.</p>
    </div>`;
}

function notificationsView(unreadOnly) {
  const items = notices();
  const visible = unreadOnly ? items.filter(isUnread) : items;
  let lastDay;
  const rows = visible.map(notice => {
    const group = day(notice.date);
    const heading = group === lastDay ? '' : '<h2>' + group + '</h2>';
    lastDay = group;
    const unread = isUnread(notice);
    return `${heading}<button class="notice-row" data-notice="${esc(notice.id)}" data-bank="${esc(notice.route)}">
      <i class="notice-icon" aria-hidden="true">${icon(notice.icon)}</i>
      <span class="notice-copy"><b>${esc(notice.title)}${unread ? '<span class="notice-dot" aria-label="Непрочитано"></span>' : ''}</b>
      <small>${esc(notice.info)}</small></span>
      <span class="notice-meta">${notice.amount ? '<b>' + notice.amount + '</b>' : ''}<small>${time(notice.date)}</small></span>
    </button>`;
  }).join('');
  return `${title('Уведомления')}
    <div class="notice-toolbar">
      <div class="history-tabs" aria-label="Фильтр уведомлений" role="group">
        <button data-notice-filter="all" aria-pressed="${!unreadOnly}">Все</button>
        <button data-notice-filter="unread" aria-pressed="${unreadOnly}">Новые</button>
      </div>
      ${items.some(isUnread) ? '<button class="bank-link" data-read-all>Прочитать всё</button>' : ''}
    </div>
    ${rows || '<div class="notice-empty">' + icon('bell') + '<p>Новых уведомлений нет</p></div>'}`;
}

const resultMark = `<svg class="result-petal" viewBox="0 0 152 134" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="petal-short" x1=".8" y1="0" x2=".2" y2="1" gradientUnits="objectBoundingBox">
      <stop stop-color="#fff5fa"/><stop offset=".24" stop-color="#ffc0d8"/><stop offset=".49" stop-color="#cf7094"/><stop offset=".82" stop-color="#652242"/><stop offset="1" stop-color="#ab7189"/>
    </linearGradient>
    <linearGradient id="petal-long" x1="0" y1=".1" x2=".88" y2=".84" gradientUnits="objectBoundingBox">
      <stop stop-color="#8f4e70"/><stop offset=".25" stop-color="#eaaec4"/><stop offset=".46" stop-color="#fff3f6"/><stop offset=".57" stop-color="#daa0b8"/><stop offset=".73" stop-color="#86516b"/><stop offset="1" stop-color="#35142c"/>
    </linearGradient>
    <linearGradient id="petal-rim" x1="0" y1="1" x2="1" y2="0">
      <stop stop-color="#cca0b5"/><stop offset=".52" stop-color="#fff8fb"/><stop offset="1" stop-color="#dab3c3"/>
    </linearGradient>
  </defs>
  <g class="petal-left">
    <path d="M15 54C36 53 53 67 69 87l-7 24C49 98 29 78 15 54Z" fill="url(#petal-short)"/>
    <path d="M16 55c17 10 34 31 45 52" fill="none" stroke="#ffe0ef" stroke-opacity=".78" stroke-width="1.3"/>
  </g>
  <g class="petal-right">
    <path d="M61 111c3-29 31-73 77-96-16 35-40 70-67 91-4 3-8 5-10 5Z" fill="url(#petal-long)"/>
    <path d="M62 109c11-24 45-69 75-93" fill="none" stroke="url(#petal-rim)" stroke-width="2.1" stroke-linecap="round" pathLength="1" class="petal-seam"/>
  </g>
</svg>`;

function operationAmount(entry, showSign = false) {
  const text = signed(entry);
  const delimiter = text.lastIndexOf(' ');
  const number = text.slice(0, delimiter).replace(/^[+−]/, sign => showSign ? sign : '');
  const currency = text.slice(delimiter + 1);
  // Reserve room for the widest digits, sign, group separators and small currency.
  const width = (number.length * .63 + currency.length * .43 + .35).toFixed(2);
  return `<strong class="operation-amount result-amount" style="--amount-em:${width}">${number} <em>${currency}</em></strong>`;
}

function operationDate(entry) {
  return new Date(entry.date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + time(entry.date);
}

function transferComplete(entry, animate) {
  const titleText = entry.kind === 'payment' ? 'Оплата прошла' : entry.amount > 0 ? 'Счёт пополнен' : 'Перевод выполнен';
  const account = entry.to || (entry.amount > 0 ? entry.accountId || 'main' : null);
  const caption = account ? 'Зачислено' : entry.kind === 'payment' ? 'Место оплаты' : 'Получатель';
  const destination = account ? creditLabels[account] : entry.name;
  const backdrop = entry.kind === 'payment' ? '' : fundingBackdrop(entry.to || entry.from || entry.accountId || 'main', entry.amount > 0 ? 'topup' : 'transfer');
  return `${backdrop}<div class="transfer-result${animate ? ' result-first-visit' : ''}">
    <div class="result-art">${resultMark}</div>
    <div class="result-summary">
      ${title(titleText, false)}
      ${operationAmount(entry)}
      <p class="result-destination"><span>${caption}</span><b>${esc(destination)}</b></p>
    </div>
  </div>
  <div class="result-actions">
    <button class="result-details" data-bank="receipt/${esc(entry.id)}">
      <i aria-hidden="true">${icon('history')}</i>
      <span>Детали операции<small>${operationDate(entry)}</small></span>
      ${icon('back-chevron')}
    </button>
    <button class="bank-primary" data-bank="">К счёту</button>
  </div>`;
}

function receiptView(entry, details) {
  const incoming = entry.amount > 0;
  // Older history entries have no source or destination account identifiers.
  const owner = entry.accountId || 'main';
  const from = entry.from || (!incoming ? owner : null);
  const to = entry.to || (incoming ? owner : null);
  const source = details?.source || (from ? accountDescription(from) : entry.name);
  const destination = details?.destination || (to ? accountDescription(to) : entry.name);
  const date = operationDate(entry);
  const routePoint = (label, value, endpoint) => `<div class="receipt-point">
    <i aria-hidden="true">${icon(endpoint ? 'transfer-down' : 'transfer-up')}</i>
    <div><dt>${label}</dt><dd>${esc(value)}</dd></div></div>`;
  return title('Детали операции') + `
    <div class="receipt-hero">
      <div class="receipt-meta"><span class="receipt-status">${icon(details?.status && details.status !== 'Выполнено' ? 'history' : 'check')} ${esc(details?.status || 'Выполнено')}</span><time datetime="${esc(entry.date)}">${date}</time></div>
      ${operationAmount(entry, true)}
      <p>${esc(details?.name || entryLabel(entry))}</p>
    </div>
    <section class="receipt-section" aria-labelledby="receipt-route">
      <h2 id="receipt-route">Маршрут</h2>
      <dl class="receipt-route">
        ${routePoint('Откуда', source, false)}
        ${routePoint(entry.kind === 'payment' ? 'Место оплаты' : 'Куда', destination, true)}
      </dl>
    </section>
    <section class="receipt-section" aria-labelledby="receipt-parameters">
      <h2 id="receipt-parameters">Параметры операции</h2>
      <div class="receipt-parameters">
        ${details ? details.parameters.map(([label, value]) => line(esc(label), esc(value))).join('') + (details.extra || '') :
          (entry.card ? line('Карта', esc(masked(entry.card))) : '') +
          (entry.detail ? line('Способ', esc(entry.detail)) : '') + line('Комиссия', '0,00 ' + unit(entry.currency))}
      </div>
    </section>${details?.actions || ''}`;
}
const periods = [['all','За всё время'], ['today','Сегодня'], ['week','7 дней'], ['month','30 дней'], ['custom','Выбрать даты']];
const dateFields = { start:'С', end:'По' };
const localDay = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
function historyDates({period, start, end}) {
  const caption = periods.find(([key]) => key === period)?.[1];
  return `<div class="history-dates"><details class="history-date-menu">
    <summary class="history-period" data-history-period aria-label="Период операций: ${caption}">
      ${icon('calendar')}<span>${caption}</span>${icon('back-chevron')}
    </summary><div class="history-period-options" role="group" aria-label="Периоды операций">
      ${periods.map(([key, text]) => `<button type="button" data-history-value="${key}" aria-label="${text}" aria-pressed="${key === period}">
        <span>${text}</span>${key === period ? icon('check') : ''}</button>`).join('')}
    </div></details>
    ${period === 'custom' ? `<form data-history-dates class="history-date-range">
      ${Object.entries(dateFields).map(([field, label]) => `<label>${label}<input type="date" name="${field}" value="${esc(field === 'start' ? start : end)}"></label>`).join('')}
      <button class="history-apply" type="submit">Применить</button><button type="button" class="bank-link" data-history-reset>Сбросить</button>
      <small role="status" class="history-date-error"></small></form>` : ''}</div>`;
}
function insidePeriod(entry, {period, start, end}) {
  if (period === 'all') return true;
  const date = localDay(new Date(entry.date));
  if (period === 'custom') return (!start || date >= start) && (!end || date <= end);
  const today = new Date();
  const days = {today:0, week:6, month:29}[period];
  const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days);
  return date >= localDay(cutoff) && date <= localDay(today);
}
let chosen = 'rose', filter = 'all', revealed = false;
export function installBank() {
  const page=document.querySelector('.bank-page'), screen=document.querySelector('.screen'), dashboard=document.querySelector('.dashboard');
  const home=document.querySelector('.home-scroll');
  let route='', lastTrigger, unreadOnly = false;
  let sheetContext = null;
  let closingAnimation;
  let openingSheet = false;
  let dates = { period:'all', start:'', end:'' };
  function updateDates(next, focus) {
    dates = next;
    history.replaceState({ ...history.state, dates, filter }, '');
    updateRows(page, '.history-feed .entry-row', draw);
    enterContent(page.querySelector('.history-date-range'), 0);
    page.querySelector(focus)?.focus({ preventScroll:true });
  }
  const isSheet = path => {
    const [section, step] = path.split('/');
    if (!section || path === 'history' || path === 'products') return false;
    if (section === 'transfer-complete') return bank.entries.some(entry => entry.id === step && entry.kind === 'payment');
    return section !== 'crypto' || step !== 'result';
  };
  const shownResults = new Set();
  const cryptoPages = installCrypto({ page, go, back, receiptView, entryRow });
  const products = createProducts({ go, redraw: draw, selectAccount(id) {
    go('');
    document.dispatchEvent(new CustomEvent('garden:selectaccount', { detail: { id } }));
  } });
  function go(next, replace=false) {
    if (next === route) return;
    const url=location.pathname+location.search+(next?'#'+next:'');
    const canGoBack = !replace || history.state?.gardenBank || history.state?.gardenPanel || history.state?.gardenTransfer;
    const fromSheet = isSheet(route);
    const depth = fromSheet ? Number(history.state?.bankSheetDepth || 0) : 0;
    const hasOrigin = fromSheet ? depth > 0 : canGoBack;
    const bankSheetDepth = isSheet(next) && hasOrigin ? depth + (!replace || !fromSheet ? 1 : 0) : 0;
    history[replace?'replaceState':'pushState']({ gardenBank:!!canGoBack, bankSheetDepth, fromIssue:route.startsWith('issued/') },'',url);
    sync();
  }
  function back() {
    if (route.startsWith('issued/') || (route.startsWith('card/') && history.state?.fromIssue)) go('products',true);
    else if(history.state?.gardenBank) history.back();
    else go('',true);
  }
  function closeFlow() {
    const depth = Number(history.state?.bankSheetDepth || 0);
    if (depth > 0) history.go(-depth);
    else go('', true);
  }
  function mountSheet(markup) {
    page.innerHTML = `<section class="bank-flow-sheet"${openingSheet ? ' data-enter' : ''} role="dialog" aria-modal="true">
      <div class="bank-flow-grip"><button type="button" class="sheet-handle" data-flow-close aria-label="Закрыть шторку"></button></div>${markup}</section>`;
    const sheet = page.querySelector('.bank-flow-sheet');
    sheet.setAttribute('aria-label', sheet.querySelector('h1')?.textContent || 'GARDEN');
    if (sheetContext) page.prepend(sheetContext);
    openingSheet = false;
  }
  function dock() {
    return '<nav class="glass dock bank-dock" aria-label="Навигация">'+[['','home','Счёт'],['products','products','Продукты'],['history','history','История']].map(([key,id,label])=>'<button data-bank="'+key+'" '+(route.split('/')[0]===key?'aria-current="page"':'')+'>'+icon(id)+'<span>'+label+'</span></button>').join('')+'</nav>';
  }
  function draw() {
    const [section,id]=route.split('/');
    const card=bank.cards.find(c=>c.id===id);
    const root = route === 'products' || route === 'history';
    let html='';
    if (section === 'crypto') {
      const markup = cryptoPages.render(route);
      if (isSheet(route)) mountSheet(markup);
      else page.innerHTML = markup;
      return;
    } else if (section === 'products') {
      html = products.render(route);
    } else if (section === 'choose') {
      const selected = selectedCard();
      const rows = activeCards().map(c => {
        const current = selected?.id === c.id;
        const status = c.frozen ? 'Заморожена' : c.type === 'physical' ? 'Пластиковая' : 'Виртуальная';
        const target = 'data-select-card="' + c.id + '"';
        return `<button class="card-item" ${target}>${art(c, true)}
          <span><b>${esc(c.name || palette[c.tone])} ${masked(c.id)}</b><small>${status}</small></span>
          <i aria-hidden="true">${current ? '✓' : ''}</i></button>`;
      }).join('');
      html = title('Выбрать карту')
        + '<div class="shared-balance"><small>Основной счёт · USD</small><strong>' + money(bank.balance) + ' <em>$</em></strong></div>'
        + '<div class="card-list">' + (rows || '<p class="bank-note">У счёта пока нет открытых карт.</p>') + '</div>'
        + action('issue','＋ Новая карта');
    } else if(section==='issue'||section==='review') {
      const review=section==='review';
      html=title(review?'Выпуск карты':'Новая карта')+art({tone:chosen})+'<div class="design-name">'+palette[chosen]+'</div>';
      if(!review) html+='<div class="swatches" role="group" aria-label="Оформление">'+Object.entries(palette).map(([k,v])=>'<button class="swatch '+k+'" aria-label="'+v+'" aria-pressed="'+(chosen===k)+'" data-tone="'+k+'"></button>').join('')+'</div>';
      html+='<div class="bank-lines">'+line('Тип','Виртуальная дебетовая')+line('Счёт','Основной · USD')+line('Выпуск и обслуживание','Бесплатно')+'</div>'+ (review?'<p class="bank-note">Демонстрационная карта появится в разделе «Продукты» сразу после выпуска.</p><button class="bank-primary" data-issue>Выпустить карту</button>':action('review','Продолжить'));
    } else if(section==='issued'&&card) {
      html=title('Карта готова')+art(card)+'<p class="bank-note centered">'+(card.type === 'physical' ? 'Пластиковая' : 'Виртуальная')+' карта '+masked(id)+' привязана к основному счёту.</p>'+action('card/'+id,'Открыть карту');
    } else if(section==='card'&&card) {
      const status = card.closed ? 'Закрыта' : card.frozen ? 'Заморожена' : 'Активна';
      const settings = card.closed ? '' : `<h2>Управление картой</h2>
        ${listButton('details/' + id, 'Реквизиты', 'Номер карты, срок и код')}
        <button class="menu-row" data-freeze><span>${card.frozen ? 'Разморозить карту' : 'Заморозить карту'}</span></button>
        ${listButton('replace/' + id, 'Перевыпустить карту')}
        ${listButton('close/' + id, 'Закрыть карту')}`;
      html = title(esc(card.name || palette[card.tone])) + art(card) + '<div class="card-status">' + status + '</div>'
        + line('Основной счёт', money(bank.balance) + ' $') + settings
        + '<h2>Операции по карте</h2>' + (bank.entries.filter(e => e.card === id).map(entry => entryRow(entry)).join('') || '<p class="bank-note">По этой карте пока нет операций.</p>');
    } else if ((section === 'close' || section === 'replace') && card && !card.closed) {
      const replacing = section === 'replace';
      const question = replacing ? 'Перевыпустить карту?' : 'Закрыть карту?';
      const message = replacing ? 'У новой карты будет другой номер. Старая карта закроется.' : 'Платить этой картой больше не получится.';
      html = title(question) + art(card) + '<p class="bank-note">' + message + ' Деньги останутся на основном счёте.</p>'
        + '<button class="bank-primary" data-confirm-card>' + (replacing ? 'Перевыпустить' : 'Закрыть карту') + '</button>'
        + action('card/' + id, 'Отмена', false);
    } else if(section==='details'&&card&&!card.closed) {
      html=title('Реквизиты')+art(card)+'<div class="bank-lines">'+line('Номер',revealed?'0000 0000 0000 '+id:masked(id))+line('Срок','12 / 30')+line('Код',revealed?'000':'•••')+'</div><button class="bank-primary" data-reveal>'+ (revealed?'Скрыть реквизиты':'Показать реквизиты')+'</button><p class="bank-note centered">Демо-реквизиты для просмотра прототипа.</p>';
    } else if(section==='history') {
      const account = Object.hasOwn(accounts, id) ? getAccount(id) : null;
      const ledger = account ? bank.entries.map(e => entryForAccount(e, id)).filter(Boolean) : bank.entries;
      const entries = ledger.filter(e => insidePeriod(e, dates) && (filter === 'all' || (filter === 'in' ? entryDirection(e) > 0 : entryDirection(e) < 0)));
      html=title('История операций', Boolean(account)) + (account ? '<p class="history-account">' + accountDescription(id) + '</p>' : '') + '<div class="history-tabs">'+[['all','Все'],['out','Списания'],['in','Поступления']].map(([k,v])=>'<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'">'+v+'</button>').join('')+'</div>' + historyDates(dates);
      html += '<div class="history-feed">';
      let previous='';
      for(const e of entries){const d=day(e.date);if(d!==previous){html+='<h2>'+d+'</h2>';previous=d;}html+=entryRow(e);}
      if(!entries.length)html+='<p class="bank-note">' + (dates.period === 'all' && filter === 'all' ? 'Операций пока нет.' : 'За выбранный период операций нет.') + '</p>';
      html += '</div>';
    } else if (section === 'profile') {
      if (id === 'preferences') html = profilePreferences();
      else if (id === 'about') html = profileAbout();
      else if (id === 'edit') html = `${title('Изменить имя')}
        <form class="profile-form" novalidate>
          <label for="profile-name">Имя в приложении</label>
          <input id="profile-name" name="name" value="${esc(bank.profile.name)}" maxlength="48" required aria-describedby="name-hint"><small id="name-hint" role="status"></small>
          <button class="bank-primary">Сохранить</button>
        </form>`;
      else html = profileView();
    } else if (section === 'autosavings') {
      html = title('Автонакопления') + autoSavingsView();
    } else if (section === 'notifications') {
      html = notificationsView(unreadOnly);
    } else if (section === 'transfer-complete') {
      const entry = bank.entries.find(e => e.id === id);
      if (!entry) { go('history', true); return; }
      html = transferComplete(entry, !shownResults.has(entry.id));
      shownResults.add(entry.id);
    } else if(section==='receipt') {
      const original = bank.entries.find(e => e.id === id);
      if (!original) { go('history', true); return; }
      const requestedAccount = route.split('/')[2];
      const e = requestedAccount ? entryForAccount(original, requestedAccount) || original : original;
      html = receiptView(e);
    } else {go('products',true);return;}
    const detailClass = section === 'transfer-complete' ? ' result-scroll' : section === 'receipt' ? ' receipt-scroll' : '';
    const markup = '<div class="bank-scroll'+detailClass+'">'+html+'</div>'+(root?dock():'');
    if (isSheet(route)) mountSheet(markup);
    else page.innerHTML = markup;
  }
  function sync() {
    const hash=location.hash.slice(1);
    const next=hash==='cards'?'products':hash==='card-5312'?'card/5312':/^(products|crypto|choose|replace|close|card|issue|review|issued|details|receipt|history|profile|notifications|autosavings|transfer-complete)(\/|$)/.test(hash)?hash:'';
    if (!next) {
      if (!route) return;
      const shouldAnimate = !hash;
      route = '';
      dashboard.inert = screen.matches('[data-view="transfer"],[data-view="returning"]');
      screen.classList.remove('bank-open');
      page.inert = true;
      lastTrigger?.focus({ preventScroll:true });
      const finish = () => {
        if (route) return;
        page.hidden = true;
        sheetContext = null;
        page.classList.remove('bank-flow', 'bank-history');
      };
      closingAnimation = shouldAnimate && exitSheet(page.querySelector('.bank-flow-sheet'));
      if (closingAnimation) closingAnimation.finished.then(finish, () => {});
      else finish();
      return;
    }
    if (next === route) return;
    closingAnimation?.cancel?.();
    page.inert = false;
    const backward = next.split('/').length < route.split('/').length;
    if(!route)lastTrigger=document.activeElement;
    if(next==='issue'&&route!=='review')chosen='rose';
    if (next === 'history' || next.startsWith('history/')) {
      filter = history.state?.filter || 'all';
      dates = history.state?.dates || { period:'all', start:'', end:'' };
    }
    if (next === 'notifications') unreadOnly = history.state?.unreadOnly === true;
    openingSheet = isSheet(next) && !isSheet(route);
    if (openingSheet) {
      const previous = route && page.querySelector('.bank-scroll');
      if (previous) {
        sheetContext = document.createElement('div');
        sheetContext.className = 'bank-flow-context';
        sheetContext.inert = true;
        sheetContext.setAttribute('aria-hidden', 'true');
        const layer = sheetContext.attachShadow?.({ mode: 'closed' });
        if (layer) {
          document.querySelectorAll('link[rel=stylesheet]').forEach(link => layer.append(link.cloneNode()));
          const snapshot = previous.cloneNode(true);
          const scrollTop = previous.scrollTop;
          snapshot.style.height = '100%';
          layer.append(snapshot);
          requestAnimationFrame(() => { snapshot.scrollTop = scrollTop; });
        }
      }
    } else if (!isSheet(next)) sheetContext = null;
    page.classList.toggle('bank-flow', isSheet(next));
    page.classList.toggle('bank-history', next === 'history');
    route=next;revealed=false;page.hidden=false;screen.classList.add('bank-open');dashboard.inert=true;
    const enteringSheet = openingSheet;
    draw();
    if (!enteringSheet) enterContent(page.querySelector('.bank-scroll'), backward ? -1 : 1);
    (page.querySelector('#profile-name') || page.querySelector('h1'))?.focus({preventScroll:true});
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-bank]');if(!b)return;
    go(b.dataset.bank);
  });
  page.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if (b.hasAttribute('data-product-action') && route.startsWith('products')) { products.handleClick(b); return; }
    if (b.hasAttribute('data-flow-close')) {
      if (!dragClosed || !b.matches('.sheet-handle')) closeFlow();
      dragClosed = false;
      return;
    }
    if(b.hasAttribute('data-back')){back();return;}
    if (b.dataset.selectCard && route === 'choose') {
      bank.selectedCardId = b.dataset.selectCard;
      save(); renderHome(); back(); return;
    }
    if (b.hasAttribute('data-confirm-card')) {
      const [operation, id] = route.split('/');
      const card = activeCards().find(c => c.id === id);
      if (!card) return;
      const replacement = operation === 'replace' ? issueCard(card.tone) : null;
      if (operation === 'replace' && !replacement) return;
      if (replacement) Object.assign(replacement, { type: card.type, name: card.name });
      if (selectedCard()?.id === id) bank.selectedCardId = replacement?.id;
      card.closed = true;
      save(); renderHome();
      go(replacement ? 'issued/' + replacement.id : 'products', true);
      return;
    }
    if (b.hasAttribute('data-issue') && route === 'review') {
      const card = issueCard(chosen);
      if (!card) return;
      save(); renderHome(); go('issued/' + card.id,true); return;
    }
    if (b.dataset.notice && !bank.readNotices.includes(b.dataset.notice)) {
      bank.readNotices.push(b.dataset.notice);
      save();
      updateBell();
    }
    if (b.hasAttribute('data-read-all')) {
      bank.readNotices = notices().map(notice => notice.id);
      save();
      updateBell();
      draw();
      page.querySelector('h1').focus({preventScroll:true});
      return;
    }
    if (Object.hasOwn(noticeCategories, b.dataset.noticePreference)) {
      const category = b.dataset.noticePreference;
      const enabled = !noticeEnabled(category);
      bankTransaction(state => {
        state.profile.notificationPreferences = { ...state.profile.notificationPreferences, [category]: enabled };
      });
      b.setAttribute('aria-checked', String(enabled));
      return;
    }
    if (b.dataset.noticeFilter) {
      unreadOnly = b.dataset.noticeFilter === 'unread';
      history.replaceState({ ...history.state, unreadOnly }, '', location.href);
      draw();
      page.querySelector('[data-notice-filter][aria-pressed=true]').focus({preventScroll:true});
      return;
    }
    if(b.dataset.tone){chosen=b.dataset.tone;draw();page.querySelector('[data-tone="'+chosen+'"]').focus();return;}
    if (b.dataset.historyValue) {
      const period = b.dataset.historyValue;
      updateDates({ ...dates, period }, period === 'custom' ? 'input[name=start]' : '[data-history-period]');
      return;
    }
    if (b.hasAttribute('data-history-reset')) { updateDates({period:'all', start:'', end:''}, '[data-history-period]'); return; }
    if(b.dataset.filter){filter=b.dataset.filter;updateDates(dates, '[data-filter="'+filter+'"]');return;}
    if(b.hasAttribute('data-reveal')){revealed=!revealed;draw();page.querySelector('[data-reveal]').focus();return;}
    if(b.hasAttribute('data-freeze')){const c=bank.cards.find(c=>route==='card/'+c.id);c.frozen=!c.frozen;save();draw();page.querySelector('[data-freeze]').focus();}
  });
  page.addEventListener('pointerdown', event => {
    if (!event.target.closest('.history-date-menu')) page.querySelector('.history-date-menu[open]')?.removeAttribute('open');
  });
  page.addEventListener('submit', event => {
    if (event.target.matches('[data-autosavings]')) {
      event.preventDefault();
      saveAutoSavings(event.target);
      return;
    }
    if (event.target.matches('[data-history-dates]')) {
      event.preventDefault();
      const { start, end } = event.target.elements;
      if ((!start.value && !end.value) || (start.value && end.value && start.value > end.value)) {
        event.target.querySelector('.history-date-error').textContent = 'Укажите дату или корректный диапазон.';
        return;
      }
      updateDates({ period:'custom', start:start.value, end:end.value }, '.history-apply');
      return;
    }
    if (event.target.matches('form[data-product-form]') && route.startsWith('products')) {
      event.preventDefault();
      products.handleSubmit(event);
      return;
    }
    if (route !== 'profile/edit') return;
    event.preventDefault();
    const input = event.target.elements.name;
    const name = input.value.trim().replace(/\s+/g, ' ');
    if (!name) {
      input.setAttribute('aria-invalid', 'true');
      page.querySelector('#name-hint').textContent = 'Введите имя';
      input.focus();
      return;
    }
    bank.profile.name = name;
    save();
    if (history.state?.gardenBank) back();
    else go('profile', true);
  });
  page.addEventListener('input', event => {
    if (event.target.id === 'profile-name') {
      event.target.removeAttribute('aria-invalid');
      page.querySelector('#name-hint').textContent = '';
    }
  });
  window.addEventListener('popstate',sync);window.addEventListener('hashchange',sync);
  document.addEventListener('keydown', event => {
    if (!route) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      const picker = page.querySelector('.history-date-menu[open], .xe-network-picker[open]');
      if (picker) { picker.open = false; picker.querySelector('summary').focus(); return; }
      back();
    }
    if (event.key !== 'Tab' || !isSheet(route)) return;
    const focusable = [...page.querySelectorAll('.bank-flow-sheet :is(button,input,textarea,select,summary,a[href]):not([disabled])')]
      .filter(el => el.tabIndex >= 0 && el.getClientRects().length);
    if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable.at(-1)?.focus(); }
    else if (!event.shiftKey && document.activeElement === focusable.at(-1)) { event.preventDefault(); focusable[0]?.focus(); }
  });
  page.addEventListener('click', event => { if (event.target === page && isSheet(route)) closeFlow(); });
  let gripStart, dragClosed = false;
  page.addEventListener('pointerdown', event => {
    const grip = event.target.closest('.bank-flow-grip .sheet-handle');
    if (!grip) return;
    dragClosed = false;
    gripStart = event.clientY;
    grip.setPointerCapture(event.pointerId);
  });
  page.addEventListener('pointerup', event => {
    if (gripStart !== undefined && event.clientY - gripStart > 24) {
      dragClosed = true;
      closeFlow();
    }
    gripStart = undefined;
  });
  page.addEventListener('pointercancel', () => { gripStart = undefined; });
  home.addEventListener('scroll',()=>{screen.style.setProperty('--home-scroll',String(home.scrollTop)+'px');screen.classList.toggle('home-scrolled',home.scrollTop>4);},{passive:true});
  observeBankStorage();
  installPaymentExpiry();
  document.addEventListener('garden:bankchange', updateBell);
  renderHome();sync();
  return go;
}

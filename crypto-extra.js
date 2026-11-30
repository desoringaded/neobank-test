import { enterContent } from './motion.js';
import { bank, getAccount } from './bank-state.js';
import { getAssets, getAsset, getNetworkBalance, recordAssetOperation, resolvePaymentLink } from './asset-data.js';
import { esc, glyph, heading, line, fmt, tokenMark } from './crypto-ui.js';
import { networkIcon, protocol } from './crypto-network.js';

const names = {
  own: 'Между своими',
  link: 'По ссылке',
  request: 'Запросить платёж',
  exchange: 'Перевод с обменом',
  bridge: 'Межсетевой перевод'
};
const accountIds = ['main', 'savings', 'crypto'];
const terms = { 24: '24 часа', 72: '3 дня', 168: '7 дней' };
const contacts = ['Александр · @alexander', 'Алексей · @alex_design', 'Alex Morgan · @alexm'];
function icon(name) {
  if (name === 'swap') return '<svg class="cx-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v15m-4-4 4 4 4-4m2 5V5m-4 4 4-4 4 4"/></svg>';
  if (name === 'savings') return '<svg class="cx-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20v-7m0 2c-4.5 0-7.5-2.7-7.5-7 4.5.2 7.5 2.4 7.5 5m0 .5C12 8.5 15 5 20 4.5c0 5-2.7 8.5-8 9Z"/></svg>';
  return glyph(name === 'request' ? 'receive' : name);
}
const amountText = (value, currency) => fmt(value) + ' ' + (currency === 'USD' ? '$' : currency);
const btn = (label, action, secondary = false) => '<button class="xe-button' + (secondary ? ' secondary' : '') + '" type="button" data-xe-action="' + action + '">' + label + '</button>';
const accountUnit = id => getAccount(id).currency;
const accountQuantity = id => getAccount(id).balance / 100;
const available = (ticker, name) => name ? getNetworkBalance(ticker, name) : getAsset(ticker).balance;
const roundDown = (value, precision) => Math.floor(value * 10 ** precision + 1e-8) / 10 ** precision;
const quantize = (value, precision) => Number(value.toFixed(precision));
const clockText = date => new Date(date).toLocaleString('ru-RU', {day:'numeric', month:'long', hour:'2-digit', minute:'2-digit'});

function pickAsset(ticker) {
  return getAssets().find(asset => asset.ticker === ticker) || getAsset('USDT');
}
function newDraft(kind, selected) {
  const selectedAsset = pickAsset(selected);
  const ticker = kind === 'own' || (kind === 'bridge' && selectedAsset.networks.length < 2) ? 'USDT' : selectedAsset.ticker;
  const supported = getAsset(ticker).networks;
  const sourceNetwork = supported.reduce((richest, name) =>
    available(ticker, name) > available(ticker, richest) ? name : richest, supported[0]);
  return {
    id: crypto.randomUUID(), kind, ticker, targetTicker: ticker === 'BTC' ? 'USDT' : 'BTC', value: '',
    from: 'main', to: 'savings', sourceNetwork,
    targetNetwork: supported.find(name => name === 'Arbitrum' && name !== sourceNetwork) || supported.find(name => name !== sourceNetwork),
    recipient: '', purpose: '', hours: kind === 'request' ? '168' : '24', quoteUntil: Date.now() + 30000
  };
}
function numbers(draft) {
  const asset = getAsset(draft.ticker);
  const gross = Number(draft.value.trim().replace(',', '.'));
  const exchange = draft.kind === 'exchange';
  // A transfer with exchange includes a 1% fee in the entered amount.
  const fee = exchange ? quantize(gross * .01, asset.precision) : draft.kind === 'bridge' ? quantize(3.5 / asset.price, asset.precision) : 0;
  const net = quantize(gross - fee, asset.precision);
  const target = exchange ? getAsset(draft.targetTicker) : asset;
  const received = exchange ? roundDown(net * asset.price / target.price, target.precision) : net;
  return { gross, net, fee, received };
}
function summary(draft) {
  const {kind, ticker} = draft;
  const {gross, fee, received} = numbers(draft);
  if (kind === 'own') return [
    ['Откуда', getAccount(draft.from).label], ['Куда', getAccount(draft.to).label],
    ...(accountUnit(draft.from) === accountUnit(draft.to) ? [] : [['Демо-курс', '1 USDT = 1 $']]),
    ['Комиссия', 'Бесплатно'], ['Будет зачислено', amountText(gross, accountUnit(draft.to))]
  ];
  if (kind === 'exchange') return [
    ['Со счёта', getAsset(ticker).name], ['На счёт', getAsset(draft.targetTicker).name],
    ['Курс обмена', '1 ' + draft.targetTicker + ' ≈ ' + amountText(getAsset(draft.targetTicker).price / getAsset(ticker).price, ticker)],
    ['Комиссия включена', amountText(fee, ticker)], ['Будет получено', amountText(received, draft.targetTicker)]
  ];
  if (kind === 'bridge') return [
    ['Исходная сеть', draft.sourceNetwork], ['Целевая сеть', draft.targetNetwork],
    ['Комиссия включена', amountText(fee, ticker)], ['Будет получено', amountText(received, ticker)]
  ];
  return [
    ...(kind === 'link' ? [['Кто может получить', draft.recipient || 'Любой по ссылке']] : []),
    ...(draft.purpose ? [['Назначение', draft.purpose]] : []),
    ['Срок действия', terms[draft.hours]], ['Комиссия', 'Бесплатно']
  ];
}
function validate(draft) {
  const {kind, ticker, from, to} = draft;
  const {gross, fee, received} = numbers(draft);
  const precision = kind === 'own' ? 2 : getAsset(ticker).precision;
  const pattern = new RegExp('^\\d{1,10}(?:[.,]\\d{1,' + precision + '})?$');
  if (!pattern.test(draft.value.trim()) || !Number.isFinite(gross) || gross <= 0) return 'Введите сумму больше нуля. Знаков после запятой — до ' + precision + '.';
  if (kind === 'own' && from === to) return 'Выберите разные счета.';
  if (kind === 'exchange') {
    if (ticker === draft.targetTicker) return 'Выберите разные активы.';
    if (Date.now() >= draft.quoteUntil) return 'Срок котировки истёк. Обновите курс.';
  }
  if (kind === 'bridge' && draft.sourceNetwork === draft.targetNetwork) return 'Выберите разные сети.';
  if (kind !== 'request') {
    const limit = kind === 'own' ? accountQuantity(from) : available(ticker, kind === 'bridge' ? draft.sourceNetwork : null);
    if (gross > limit) return kind === 'bridge' ? 'В исходной сети недостаточно средств.' : 'На счёте недостаточно средств.';
  }
  if (received <= 0 || gross <= fee) return 'Сумма слишком мала с учётом комиссии.';
  return '';
}

function pickerRow(draft, property, label, options, mark = () => '', note = () => '') {
  const current = options.find(([value]) => value === draft[property]);
  const contents = ([value, name], detail) => mark(value) + '<span><b>' + esc(name) + '</b>' +
    (detail ? '<small>' + esc(detail) + '</small>' : '') + '</span>';
  const optionHtml = options.map(option => {
    const [value] = option;
    const selected = value === draft[property];
    return '<button type="button" data-xe-option="' + esc(value) + '" aria-pressed="' + selected + '">' +
      contents(option, note(value)) + (selected ? glyph('check') : '') + '</button>';
  }).join('');
  return '<details class="xe-picker" data-xe-picker="' + property + '"><summary class="xe-select">' +
    '<span class="xe-caption">' + esc(label) + '</span><span class="xe-select-value">' +
    (current ? contents(current, note(current[0])) : '') + icon('down') + '</span></summary>' +
    '<div class="xe-options" role="group" aria-label="' + esc(label) + '">' + optionHtml + '</div></details>';
}
function typeField(draft, property, label, placeholder) {
  return '<label class="xe-text"><span>' + label + '</span><input type="text" data-xe-field="' + property +
    '" placeholder="' + placeholder + '" maxlength="90" value="' + esc(draft[property]) + '"></label>';
}
function amountInput(draft, label, currency, note = '') {
  return '<div class="xe-amount"><label for="xe-amount">' + label + '</label><div><input id="xe-amount" data-xe-field="value" value="' +
    esc(draft.value) + '" type="text" inputmode="decimal" autocomplete="off" placeholder="0" maxlength="20" style="--chars:' +
    Math.max(1, draft.value.length) + '"><b>' + esc(currency === 'USD' ? '$' : currency) +
    '</b></div>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>';
}
const switcher = (action, label) => '<div class="xe-switch"><button type="button" data-xe-action="' + action + '" aria-label="' + label + '">' + icon('swap') + '</button></div>';
const accountMark = id => '<i class="xe-mark ' + (id === 'savings' ? 'green' : '') + '">' + (id === 'crypto' ? tokenMark('USDT') : icon(id === 'savings' ? 'savings' : 'wallet')) + '</i>';
function ownView(draft) {
  const options = accountIds.map(id => [id, getAccount(id).label]);
  const accountSelect = (property, label) => pickerRow(draft, property, label, options, accountMark,
    id => amountText(accountQuantity(id), accountUnit(id)));
  return '<div class="xe-box">' + accountSelect('from', 'Откуда') + switcher('accounts', 'Поменять счета местами') +
    accountSelect('to', 'Куда') + '</div>' + amountInput(draft, 'Сумма перевода', accountUnit(draft.from),
      'Доступно ' + amountText(accountQuantity(draft.from), accountUnit(draft.from))) +
    '<div class="xe-lines">' + (accountUnit(draft.from) !== accountUnit(draft.to) ? line('Демо-курс', '1 USDT = 1 $') : '') + line('Комиссия', 'Бесплатно') + '</div>';
}
function linkView(draft) {
  const isLink = draft.kind === 'link';
  const options = [['', 'Любой по ссылке'], ...contacts.map(name => [name, name])];
  const note = isLink ? 'Деньги будут доступны получателю до конца срока. После этого сумма вернётся на ваш счёт.' :
    'Поделитесь запросом с тем, от кого хотите получить платёж.';
  return '<div class="xe-hero-mark">' + icon(draft.kind) + '</div>' +
    amountInput(draft, isLink ? 'Сумма перевода' : 'Сумма запроса', draft.ticker, isLink ? 'Доступно ' + amountText(available(draft.ticker), draft.ticker) : '') +
    '<div class="xe-box xe-divided">' + (isLink ? pickerRow(draft, 'recipient', 'Кто может получить', options) : '') +
    typeField(draft, 'purpose', 'Назначение платежа', 'Добавить описание') +
    pickerRow(draft, 'hours', 'Срок действия', Object.entries(terms)) + '</div><p class="xe-note">' + note + '</p>';
}
function quoteClock(draft) {
  const secs = Math.max(0, Math.ceil((draft.quoteUntil - Date.now()) / 1000));
  return '<div class="xe-clock"><span>Котировка</span><button type="button" data-xe-action="refresh" aria-label="Обновить котировку">' +
    (secs ? '00:' + String(secs).padStart(2, '0') : 'Обновить курс') + '</button></div>';
}
function exchangeView(draft) {
  const options = getAssets().map(a => [a.ticker, a.ticker]);
  const {gross, fee, received} = numbers(draft);
  const active = Number.isFinite(gross) && gross > 0;
  return '<div class="xe-box xe-exchange">' + pickerRow(draft, 'ticker', 'Вы отправляете', options, tokenMark,
    ticker => 'Доступно ' + amountText(available(ticker), ticker)) + amountInput(draft, 'Сумма обмена', draft.ticker) + '</div>' +
    switcher('tokens', 'Поменять активы местами') + '<div class="xe-box xe-exchange">' +
    pickerRow(draft, 'targetTicker', 'Получатель получит', options, tokenMark) +
    '<output class="xe-quote" data-xe-net>' + esc(amountText(active ? received : 0, draft.targetTicker)) +
    '</output></div><div class="xe-lines">' + line('Курс обмена', '1 ' + draft.targetTicker + ' ≈ ' +
      amountText(getAsset(draft.targetTicker).price / getAsset(draft.ticker).price, draft.ticker)) +
    '<div class="xe-metric"><span>Комиссия · 1%</span><b data-xe-fee>' + esc(amountText(active ? fee : 0, draft.ticker)) +
    '</b></div>' + quoteClock(draft) + '</div>';
}
function bridgeView(draft) {
  const {ticker} = draft;
  const options = getAsset(ticker).networks.map(name => [name, name]);
  const tokens = getAssets().filter(a => a.networks.length > 1).map(a => [a.ticker, a.ticker]);
  const networkSelect = (property, label) => pickerRow(draft, property, label, options, networkIcon, protocol);
  const {received, fee} = numbers(draft);
  return '<div class="xe-token-hero">' + tokenMark(ticker) +
    pickerRow(draft, 'ticker', 'Актив', tokens, tokenMark) + '<small>Смена блокчейн-сети</small></div>' +
    '<div class="xe-box">' + networkSelect('sourceNetwork', 'Исходная сеть') +
    switcher('networks', 'Поменять сети местами') + networkSelect('targetNetwork', 'Целевая сеть') + '</div>' +
    amountInput(draft, 'Сумма перевода', ticker, 'Доступно в сети ' + draft.sourceNetwork + ' · ' + amountText(available(ticker, draft.sourceNetwork), ticker)) +
    '<div class="xe-lines">' + line('Комиссия', amountText(fee, ticker)) +
    '<div class="xe-metric"><span>Будет получено</span><b data-xe-net>' + amountText(Math.max(0, received || 0), ticker) + '</b></div></div>';
}
const formViews = {own:ownView, link:linkView, request:linkView, exchange:exchangeView, bridge:bridgeView};
const callToAction = {own:'Перевести', link:'Создать ссылку', request:'Создать запрос', exchange:'Подтвердить обмен', bridge:'Подтвердить перевод'};
const kinds = Object.keys(names);
function buildOperation(draft) {
  const {kind, ticker} = draft;
  const {gross, net, fee, received} = numbers(draft);
  const base = {requestId: draft.id, name:names[kind], kind, ticker, amount:gross};
  if (kind === 'own') return {...base, from:draft.from, to:draft.to};
  if (kind === 'bridge') return {...base, network:draft.sourceNetwork, targetNetwork:draft.targetNetwork, fee, received};
  if (kind === 'exchange') return {...base, amount:net, fee, targetTicker:draft.targetTicker, received, meta:{gross}};
  return {...base, meta:{
    expiresAt: new Date(Date.now() + Number(draft.hours) * 3600000).toISOString(),
    recipient: draft.recipient, purpose: draft.purpose.trim()
  }};
}
function readLocal(id) {
  return bank.entries.find(entry => entry.id === id && (entry.kind === 'request' || entry.kind === 'link'));
}
function linkData(entry) {
  return {kind:entry.kind, ticker:entry.ticker, quantity:entry.quantity,
    expiresAt:entry.meta.expiresAt, recipient:entry.meta.recipient, purpose:entry.meta.purpose};
}
function shareRoute(entry) {
  const bytes = new TextEncoder().encode(JSON.stringify(linkData(entry)));
  const encoded = btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
  return 'crypto/link-view/' + entry.id + '/' + encoded;
}
function readPortable(token) {
  if (!token || token.length > 2000 || !/^[\w-]+$/.test(token)) return null;
  try {
    const bytes = Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')), ch => ch.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!['request','link'].includes(data.kind) || !getAssets().some(item => item.ticker === data.ticker) ||
        !Number.isFinite(data.quantity) || data.quantity <= 0 || !Number.isFinite(Date.parse(data.expiresAt))) return null;
    return {kind:data.kind, ticker:data.ticker, quantity:data.quantity, expiresAt:data.expiresAt,
      recipient:String(data.recipient || '').slice(0,90), purpose:String(data.purpose || '').slice(0,90)};
  } catch { return null; }
}

export function createExtraFlows({page, go}) {
  let draft;
  let timer;
  let locked = false;
  function paint() {
    const host = page.querySelector('[data-xe]');
    if (!host) return;
    host.outerHTML = render(location.hash.slice(1).split('/').slice(1));
    enterContent(page.querySelector('[data-xe]'));
  }
  function feedback(message) {
    const error = page.querySelector('[data-xe-error]');
    if (error) error.textContent = message;
  }
  function scheduleClock() {
    clearInterval(timer);
    timer = setInterval(() => {
      const clock = page.querySelector('.xe-clock button');
      if (!clock || draft?.kind !== 'exchange') { clearInterval(timer); return; }
      const secs = Math.max(0, Math.ceil((draft.quoteUntil - Date.now()) / 1000));
      clock.textContent = secs ? '00:' + String(secs).padStart(2, '0') : 'Обновить курс';
      if (!secs) clearInterval(timer);
    }, 500);
  }
  function resultPage(id, token) {
    const entry = readLocal(id);
    const data = entry ? linkData(entry) : readPortable(token);
    if (!data) return heading('Платёжная ссылка') + '<p class="xe-note">Ссылка не найдена или повреждена.</p>' +
      '<button class="xe-button" data-bank="crypto/hub">К переводам</button>';
    const isLink = data.kind === 'link';
    const expired = Date.now() >= Date.parse(data.expiresAt);
    const status = !entry ? (expired ? 'expired' : 'preview') : (entry.status === 'active' && expired ? 'expired' : entry.status);
    const statuses = {active:'Действует', expired:'Срок истёк', claimed:'Получено', paid:'Оплачено', cancelled:'Отменено', canceled:'Отменено', preview:'Демо-просмотр'};
    const label = isLink ? 'Платёжная ссылка' : 'Запрос платежа';
    const details = [
      ['Статус', statuses[status] || status], ['Действует до', clockText(data.expiresAt)],
      ...(isLink ? [['Получатель', data.recipient || 'Любой по ссылке']] : []),
      ...(data.purpose ? [['Назначение', data.purpose]] : [])
    ].map(([label, value]) => line(label, value)).join('');
    const liveLocal = entry && status === 'active';
    const share = liveLocal ? '<div class="xe-share"><button type="button" class="xe-button secondary" data-xe-action="copy">' +
      icon('copy') + 'Копировать</button><button type="button" class="xe-button" data-xe-action="share">' +
      icon('share') + 'Поделиться</button></div><div class="xe-fallback" data-xe-fallback></div>' : '';
    const manage = liveLocal ? '<div class="xe-management">' +
      btn(isLink ? 'Смоделировать получение' : 'Смоделировать оплату', isLink ? 'claim' : 'pay', true) +
      btn(isLink ? 'Отменить ссылку' : 'Отменить запрос', 'cancel', true) + '</div>' : '';
    return heading(label) + '<div class="xe-link-result" data-xe-id="' + esc(id) + '"><div class="xe-hero-mark">' + icon(data.kind) +
      '</div><div class="xe-summary"><small>' + (isLink ? 'Сумма перевода' : 'Сумма запроса') + '</small><strong>' +
      esc(amountText(data.quantity, data.ticker)) + '</strong></div><div class="xe-box xe-lines">' + details + '</div>' +
      (!entry ? '<p class="xe-note">Реквизиты из демо-ссылки. Управление доступно на устройстве, где она создана.</p>' : '') + share + manage +
      '<p class="xe-error" role="status" data-xe-error></p></div>';
  }
  function render(parts) {
    const [kind, selected = 'USDT', step, id] = parts;
    clearInterval(timer);
    if (kind === 'link-view') return '<div class="xe" data-xe>' + resultPage(selected, step) + '</div>';
    if (!kinds.includes(kind)) return '';
    const key = kind + '/' + selected;
    if (step === 'review' && draft?.id !== id) {
      let saved;
      try { saved = JSON.parse(sessionStorage.getItem('garden.crypto-draft.' + id)); } catch {}
      if (saved?.id === id && saved.key === key) draft = saved;
      else return '<div class="xe" data-xe>' + heading(names[kind]) + '<p class="xe-note">Откройте форму, чтобы проверить сумму и продолжить.</p>' +
        '<button class="xe-button" data-bank="crypto/' + esc(key) + '">Вернуться к форме</button></div>';
    }
    if (draft?.key !== key) draft = {...newDraft(kind, selected), key};
    const review = step === 'review';
    const currency = kind === 'own' ? accountUnit(draft.from) : draft.ticker;
    const reviewContent = () => '<div class="xe-hero-mark">' + icon(kind === 'own' ? 'swap' : kind) + '</div>' +
      '<div class="xe-summary"><small>' + (kind === 'request' ? 'Вы запрашиваете' : 'Сумма перевода') +
      '</small><strong>' + esc(amountText(numbers(draft).gross, currency)) + '</strong></div>' +
      '<div class="xe-box xe-lines">' + summary(draft).map(([label,value]) => line(label,value)).join('') +
      (kind === 'exchange' ? quoteClock(draft) : '') + '</div>';
    if (kind === 'exchange') scheduleClock();
    return '<div class="xe" data-xe>' + heading(review ? 'Подтверждение' : names[kind]) +
      '<form class="xe-form" data-xe-form="' + (review ? 'review' : 'edit') + '" novalidate>' +
      (review ? reviewContent() : formViews[kind](draft)) +
      '<p class="xe-error" role="status" data-xe-error></p><button class="xe-button" type="submit">' +
      (review ? callToAction[kind] : 'Продолжить') + '</button></form></div>';
  }
  function setField(input) {
    const field = input.dataset.xeField;
    if (!draft || !field || !Object.hasOwn(draft, field)) return;
    draft[field] = input.value;
    if (field === 'value') {
      input.style.setProperty('--chars', Math.max(1, input.value.length));
      const {fee, received} = numbers(draft);
      const output = page.querySelector('[data-xe-net]');
      if (output) output.textContent = amountText(Math.max(0, received || 0), draft.kind === 'exchange' ? draft.targetTicker : draft.ticker);
      const cost = page.querySelector('[data-xe-fee]');
      if (cost) cost.textContent = amountText(Math.max(0, fee || 0), draft.ticker);
    }
    feedback('');
  }
  page.addEventListener('click', event => {
    const option = event.target.closest('[data-xe-option]');
    if (!option || !draft) return;
    const picker = option.closest('[data-xe-picker]');
    const field = picker.dataset.xePicker;
    const value = option.dataset.xeOption;
    if (draft[field] === value) {
      picker.open = false;
      picker.querySelector('summary').focus();
      return;
    }
    const previous = draft[field];
    draft[field] = value;
    if (field === 'ticker' && draft.kind === 'bridge') {
      const supported = getAsset(value).networks;
      if (!supported.includes(draft.sourceNetwork)) draft.sourceNetwork = supported[0];
      if (!supported.includes(draft.targetNetwork) || draft.targetNetwork === draft.sourceNetwork) {
        draft.targetNetwork = supported.find(name => name !== draft.sourceNetwork);
      }
    } else {
      const counterpart = {ticker:'targetTicker',targetTicker:'ticker',from:'to',to:'from',
        sourceNetwork:'targetNetwork',targetNetwork:'sourceNetwork'}[field];
      if (counterpart && draft[counterpart] === value) draft[counterpart] = previous;
    }
    if (draft.kind === 'exchange') draft.quoteUntil = Date.now() + 30000;
    paint();
    page.querySelector(`[data-xe-picker="${field}"] summary`)?.focus();
  });
  page.addEventListener('click', event => {
    for (const picker of page.querySelectorAll('.xe-picker[open]')) if (!picker.contains(event.target)) picker.open = false;
  });
  page.addEventListener('toggle', event => {
    const opened = event.target;
    if (!opened.matches('.xe-picker[open]')) return;
    for (const picker of page.querySelectorAll('.xe-picker[open]')) if (picker !== opened) picker.open = false;
  }, true);
  page.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const picker = event.target.closest('.xe-picker');
    if (!picker) return;
    event.preventDefault();
    picker.open = true;
    const options = [...picker.querySelectorAll('[data-xe-option]')];
    const index = options.indexOf(event.target);
    if (event.key === 'Home') options[0]?.focus();
    else if (event.key === 'End') options.at(-1)?.focus();
    else if (index < 0) picker.querySelector('[aria-pressed=true]')?.focus();
    else options[Math.max(0, Math.min(options.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  });
  page.addEventListener('input', event => { if (event.target.matches('input[data-xe-field]')) setField(event.target); });
  page.addEventListener('submit', event => {
    const form = event.target.closest('[data-xe-form]');
    if (!form || !draft) return;
    event.preventDefault();
    if (locked) return;
    const error = validate(draft);
    if (error) { feedback(error); return; }
    if (form.dataset.xeForm === 'edit') {
      try { sessionStorage.setItem('garden.crypto-draft.' + draft.id, JSON.stringify(draft)); } catch {}
      go('crypto/' + draft.key + '/review/' + draft.id);
      return;
    }
    locked = true;
    try {
      const entry = recordAssetOperation(buildOperation(draft));
      try { sessionStorage.removeItem('garden.crypto-draft.' + draft.id); } catch {}
      draft = null;
      go(entry.kind === 'link' || entry.kind === 'request' ? 'crypto/link-view/' + entry.id : 'crypto/result/' + entry.id, true);
    } catch (error) {
      feedback(error.message || 'Проверьте сумму и повторите попытку.');
    } finally { locked = false; }
  });
  async function shareLink(action, entry) {
    const url = new URL(location.href);
    url.hash = shareRoute(entry);
    if (action === 'share' && navigator.share) {
      try { await navigator.share({title: entry.kind === 'link' ? 'Платёжная ссылка GARDEN' : 'Запрос платежа GARDEN', url: url.href}); return; }
      catch (error) { if (error.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url.href);
      feedback('Ссылка скопирована');
    } catch {
      const fallback = page.querySelector('[data-xe-fallback]');
      if (!fallback) return;
      fallback.innerHTML = '<label>Ссылка для копирования<input readonly></label>';
      const input = fallback.querySelector('input');
      input.value = url.href;
      input.select();
    }
  }
  page.addEventListener('click', event => {
    const button = event.target.closest('button[data-xe-action]');
    if (!button) return;
    const action = button.dataset.xeAction;
    const linkPage = button.closest('[data-xe-id]');
    if (linkPage) {
      const entry = readLocal(linkPage.dataset.xeId);
      if (!entry || locked) return;
      if (action === 'copy' || action === 'share') { shareLink(action, entry); return; }
      if (!['claim','pay','cancel'].includes(action)) return;
      locked = true;
      try { resolvePaymentLink(entry.id, action); paint(); }
      catch (error) { feedback(error.message); }
      finally { locked = false; }
      return;
    }
    if (!draft) return;
    const pair = {accounts:['from','to'], tokens:['ticker','targetTicker'], networks:['sourceNetwork','targetNetwork']}[action];
    if (pair) {
      const [a,b] = pair;
      [draft[a],draft[b]] = [draft[b],draft[a]];
    }
    if (action === 'refresh' || action === 'tokens') {
      draft.quoteUntil = Date.now() + 30000;
      if (page.querySelector('[data-xe-form="review"]')) {
        try { sessionStorage.setItem('garden.crypto-draft.' + draft.id, JSON.stringify(draft)); } catch {}
      }
    }
    paint();
    page.querySelector('[data-xe-action="' + action + '"]')?.focus({preventScroll:true});
  });
  document.addEventListener('garden:bankchange', () => {
    if (page.querySelector('[data-xe-id]')) queueMicrotask(() => {
      if (page.querySelector('[data-xe-id]')) paint();
    });
  });
  return {render};
}

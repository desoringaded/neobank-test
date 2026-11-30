import { bank, activeCards, getAccount, issueCard, saveBank, moveSavingsPocket } from './bank.js';
import { getAssets, getAsset, recordAssetOperation, redeemStake } from './asset-data.js';
import { tokenIcon } from './token-icon.js';

const format = (v, digits = 2) => v.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const usd = v => format(v) + ' $';
const quantity = v => v.toLocaleString('ru-RU', { maximumFractionDigits: 8 });
const html = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[ch]);
const catalog = {
  card: ['Банковская карта', 'Для покупок и повседневных расходов', 'Виртуальная или пластиковая'],
  savings: ['Накопления', 'Откладывайте деньги на то, что важно', 'Гибкие накопления и цели'],
  wallet: ['Криптокошелёк', 'Храните, получайте и переводите криптовалюту', 'USDT, BTC, ETH и другие'],
  stake: ['Стейкинг', 'Получайте вознаграждения за криптоактивы', 'Условия размещения USDT']
};
const tones = { rose:'Розовый хром', graphite:'Графит', iris:'Ирис' };
const artIcons = {
  card: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 11h18m-6 4h3"/>',
  savings: '<path d="M12 20v-7m0 1C6 15 3 11 3 7c5 0 8 2 9 7Zm0-3c0-5 4-8 9-8 0 5-3 9-9 9M6 21h12"/>',
  wallet: '<path d="m10.5 2.8-7 4a2 2 0 0 0-1 1.7v7a2 2 0 0 0 1 1.7l7 4a3 3 0 0 0 3 0l7-4a2 2 0 0 0 1-1.7v-7a2 2 0 0 0-1-1.7l-7-4a3 3 0 0 0-3 0Z"/>',
  stake: '<path d="m3.3 9.5 3.4-4.2h10.6l3.4 4.2a1.2 1.2 0 0 1-.9 2H4.2a1.2 1.2 0 0 1-.9-2ZM3 15.5h18M5 19.5h14"/>',
  goal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12 20 4"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  out: '<path d="m6 18 12-12M8 6h10v10"/>',
  back: '<path d="m14 5-7 7 7 7"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  check:'<path d="m5 12 4.5 4.5L19 7"/>'
};
const mark = key => '<svg class="prd-icon" aria-hidden="true" viewBox="0 0 24 24">' + artIcons[key] + '</svg>';
const btn = (label, route, cls = 'prd-primary') => '<button type="button" class="' + cls + '" data-bank="' + html(route) + '">' + html(label) + '</button>';
const action = (label, key, value, cls) => '<button type="button" class="' + cls + '" data-product-action="' + key + '" data-value="' + html(value) + '">' + html(label) + '</button>';
const prdIcon = (key, extra = '') => '<i class="prd-badge prd-' + key + ' ' + extra + '">' + mark(key) + '</i>';
const line = (label, value) => '<div class="prd-fact"><span>' + html(label) + '</span><strong>' + html(value) + '</strong></div>';
const close = '<button type="button" class="prd-head-control" data-bank="products" aria-label="Закрыть">' + mark('close') + '</button>';
const positiveCents = s => /^\d{1,13}([.,]\d{1,2})?$/.test(s) ? Math.round(Number(s.replace(',', '.')) * 100) : NaN;
const firstOfMonth = () => { const d = new Date(); d.setDate(1); d.setHours(0,0,0,0); return d; };

function head(title, back = true, dismiss = false) {
  return '<header class="prd-head">' + (back ? '<button type="button" class="prd-head-control" data-back aria-label="Назад">' + mark('back') + '</button>' : '')
    + '<h1 tabindex="-1">' + html(title) + '</h1>' + (dismiss ? close : '') + '</header>';
}
const section = (kind, body) => '<div class="prd prd-theme-' + kind + '">' + body + '</div>';
function row({ label, sub, icon, value = '', second = '', route, act = '', val = '', progress }) {
  const target = route ? 'data-bank="' + html(route) + '"' : 'data-product-action="' + act + '" data-value="' + html(val) + '"';
  return '<button type="button" class="prd-row" ' + target + '>' + icon + '<span class="prd-row-text"><strong>' + html(label)
    + '</strong><small>' + html(sub) + '</small></span><span class="prd-row-value"><strong>' + html(value) + '</strong>'
    + (second ? '<small>' + html(second) + '</small>' : '') + '</span>' + (value ? '' : mark('next'))
    + (progress != null ? '<span aria-hidden="true" class="prd-goal-bar"><i style="width:' + Math.min(100, Math.max(0, progress)).toFixed(2) + '%"></i></span>' : '') + '</button>';
}
const group = (kind, label, total, body) => '<section class="prd-group prd-group-' + kind + '"><header><h2>' + label
  + '</h2><span>' + usd(total) + '</span></header><div class="prd-rows">' + body + '</div></section>';
const mini = c => '<i aria-hidden="true" class="prd-mini ' + html(c.tone) + '">••' + html(c.id.slice(-2)) + '</i>';
function wallets() {
  const created = new Set(bank.products.wallets.map(p => p.ticker));
  return getAssets().filter(a => a.ticker === 'USDT' || a.balance > 0 || created.has(a.ticker));
}
const availableWallets = () => {
  const existing = new Set(wallets().map(a => a.ticker));
  return getAssets().filter(a => !existing.has(a.ticker));
};

// Value all movements at the same demo prices as the portfolio total.
// Transfers between products and staking principal stay within the portfolio.
function monthChange() {
  const cutoff = firstOfMonth().getTime();
  const staked = new Set(bank.entries.filter(e => e.kind === 'stake').map(e => e.id));
  return bank.entries.reduce((sum, e) => {
    if (new Date(e.date).getTime() < cutoff || e.kind === 'pocket' || e.kind === 'stake'
      || (e.from && e.to) || staked.has(e.meta?.relatedId)) return sum;
    if (e.assetChanges) {
      return sum + Object.entries(e.assetChanges).reduce((change,[ticker,qty]) => change + qty * getAsset(ticker).price, 0);
    }
    return sum + e.amount / 100;
  },0);
}

function overview() {
  const main = getAccount('main').balance / 100;
  const savings = getAccount('savings').balance / 100;
  const allSavings = savings + bank.products.savings.reduce((total, p) => total + p.balance / 100, 0);
  const coins = wallets();
  const stakes = bank.products.stakes.filter(p => !p.closed);
  const market = coins.reduce((sum, a) => sum + a.balance * a.price, 0)
    + stakes.reduce((sum, p) => sum + p.amount * getAsset(p.ticker).price, 0);
  const total = main + allSavings + market;
  const portions = [main, allSavings, market];
  const cards = activeCards();
  const cardRows = row({icon: prdIcon('wallet'), label:'Основной счёт', sub:'Доступно по картам', value:usd(main), act:'account', val:'main'})
    + cards.map((c, i) => row({ icon:mini(c), label: c.name || (i === 0 ? 'Основная карта' : c.type === 'physical' ? 'Пластиковая карта' : 'Виртуальная карта'),
      sub: (c.frozen ? 'Заморожена' : 'USD') + ' · •• ' + c.id, route:'card/' + c.id })).join('');
  const savingRows = row({ icon:prdIcon('savings'), label:'Мои накопления', sub:'Накопительный счёт', value:usd(savings), act:'account', val:'savings' })
    + bank.products.savings.map(p => row({icon:prdIcon(p.type === 'goal' ? 'goal' : 'savings'), label:p.name,
      sub:p.type === 'goal' ? 'Цель · ' + usd(p.target / 100) : 'Гибкие накопления', value:usd(p.balance / 100),
      progress:p.type === 'goal' ? p.balance * 100 / p.target : null, route:'products/savings/' + p.id})).join('');
  const coinRows = coins.map(a => {
    const wallet = bank.products.wallets.find(p => p.ticker === a.ticker);
    return row({icon:tokenIcon(a.ticker), label:wallet?.name || a.name, sub:wallet ? a.name + ' · ' + a.ticker : a.ticker,
      value:quantity(a.balance) + ' ' + a.ticker, second:usd(a.price * a.balance), route:'crypto/asset/' + a.ticker});
  }).join('')
    + stakes.map(p => row({icon:prdIcon('stake'), label:'Стейкинг ' + p.ticker, sub:'Размещено', value:quantity(p.amount) + ' ' + p.ticker, route:'products/stake/' + p.id})).join('');
  const movement = monthChange();
  return section('all', head('Продукты', false) + '<div class="prd-total"><small>Общий баланс</small><strong>' + usd(total) + '</strong>'
    + '<p><span class="' + (movement >= 0 ? 'prd-growth' : '') + '">' + (movement > 0 ? '+' : '') + usd(movement) + '</span> за месяц</p></div>'
    + '<div class="prd-distribution" aria-label="Деньги, накопления и криптовалюта">' + portions.map((n,i) => n > 0 ? '<i class="prd-segment-' + i + '" style="flex-grow:' + (n / Math.max(1,total)).toFixed(8) + '"></i>' : '').join('') + '</div>'
    + group('card','Деньги',main,cardRows) + group('savings','Накопления',allSavings,savingRows) + group('wallet','Криптовалюта',market,coinRows)
    + '<button type="button" class="prd-open" data-bank="products/new">' + mark('plus') + 'Открыть новый продукт</button>');
}

function catalogView() {
  return section('all', head('Новый продукт') + '<div class="prd-intro"><h2>Что хотите открыть?</h2><p>Выберите то, что подходит вашим целям.</p></div>'
    + '<div class="prd-catalog">' + Object.entries(catalog).map(([id,[label, sub, foot]]) => '<button type="button" class="prd-tile prd-tile-' + id
      + '" data-product-action="start" data-value="' + id + '"><span class="prd-tile-copy"><strong>' + label + '</strong><small>' + sub
      + '</small></span><span class="prd-tile-art" aria-hidden="true">' + (id === 'card' ? '<i></i><i></i>' : mark(id)) + '</span><span class="prd-tile-footer">' + foot + mark('out') + '</span></button>').join('') + '</div>');
}
function progressBar(n) {
  return '<div class="prd-steps" aria-label="Шаг ' + n + ' из 4">' + [1,2,3,4].map(i=>'<i' + (i <= n ? ' class="done"' : '') + '></i>').join('') + '</div>';
}
const fields = (name, label, val, opts = '') => '<label class="prd-field"><span>' + html(label) + '</span><input name="' + name + '" value="' + html(val) + '" ' + opts + ' required></label>';
const submit = label => '<p class="prd-error" role="status"></p><button class="prd-primary" type="submit">' + label + '</button>';
const option = (value, label, sub, selected, icon = '') => '<button type="button" class="prd-option" aria-pressed="' + selected + '" data-product-action="option" data-value="' + html(value)
  + '">' + icon + '<span><strong>' + html(label) + '</strong><small>' + html(sub) + '</small></span><i>' + (selected ? mark('check') : '') + '</i></button>';

function newDraft(kind) {
  return { kind, type: kind === 'card' ? 'virtual' : kind === 'savings' ? 'flexible' : kind === 'wallet' ? availableWallets()[0]?.ticker : 'USDT',
    requestId:crypto.randomUUID(), tone:'rose', name:'', target:'', amount:'', address:'', result:null };
}
function quote(kind, d) {
  if (kind === 'card') return [[ 'Тип', d.type === 'physical' ? 'Пластиковая' : 'Виртуальная'], ['Название',d.name],['Оформление',tones[d.tone]],['Счёт','Основной · USD'],
    ...(d.type === 'physical' ? [['Адрес доставки',d.address]] : []), ['Выпуск и обслуживание','Бесплатно']];
  if (kind === 'savings') return [['Название',d.name], ['Тип',d.type === 'goal' ? 'Накопительная цель' : 'Гибкие накопления'], ...(d.type === 'goal' ? [['Цель',usd(positiveCents(d.target)/100)]] : []), ['Валюта','USD'], ['При открытии','0,00 $']];
  if (kind === 'wallet') return [['Актив',getAsset(d.type).name], ['Валюта',d.type], ['Название',d.name], ['При открытии','0 ' + d.type]];
  return [['Актив','Tether'], ['Сумма',quantity(positiveCents(d.amount)/100) + ' USDT'],['Демо-ставка','18% годовых'],['Срок','Без фиксированного срока'],['Возврат','На криптосчёт']];
}
function resultInfo(kind, id) {
  if (kind === 'card') {
    const card = bank.cards.find(p => p.id === id);
    return card && { title:'Карта выпущена', sub:card.name + ' · •• ' + id, route:'card/' + id, label:'Открыть карту' };
  }
  if (kind === 'wallet') {
    const p = bank.products.wallets.find(p => p.id === id);
    return p && { title:'Кошелёк открыт', sub:p.name + ' · ' + p.ticker, route:'crypto/asset/' + p.ticker, label:'Открыть кошелёк' };
  }
  const p = (kind === 'savings' ? bank.products.savings : bank.products.stakes).find(p => p.id === id);
  return p && { title:kind === 'stake' ? 'Активы размещены' : p.type === 'goal' ? 'Цель создана' : 'Накопления открыты',
    sub:kind === 'stake' ? quantity(p.amount) + ' ' + p.ticker : p.name, route:'products/' + kind + '/' + p.id, label:'Перейти к продукту' };
}
function completedProduct(kind,id) {
  const result = resultInfo(kind,id);
  if (result) return section(kind, head(catalog[kind][0],false,true) + progressBar(4) + '<div class="prd-success"><i>' + mark('check')
        + '</i><h2>' + html(result.title) + '</h2><p>' + html(result.sub) + '</p></div><div class="prd-complete-links">' + btn(result.label,result.route) + btn('Все продукты','products','prd-secondary') + '</div>');
  return section('all',head('Продукт недоступен') + btn('Все продукты','products'));
}
function wizard(kind, stage, d) {
  const num = stage === 'review' ? 3 : stage === 'settings' ? 2 : 1;
  let body = head(catalog[kind][0],true,true) + progressBar(num);
  if (kind === 'wallet' && !availableWallets().length && !d.result)
    return section(kind,body + '<div class="prd-intro"><h2>Кошельки открыты</h2><p>Все доступные валюты уже есть в ваших продуктах.</p></div>' + btn('К продуктам','products'));
  if (!d.type) return catalogView();
  if (num === 1) {
    const choices = kind === 'card' ? [['virtual','Виртуальная','Готова к использованию после выпуска'],['physical','Пластиковая','Физическая карта с доставкой']]
      : kind === 'savings' ? [['flexible','Гибкие накопления','Пополняйте и снимайте в удобный момент'],['goal','Накопительная цель','Выберите сумму и следите за прогрессом']]
      : kind === 'wallet' ? availableWallets().map(a=>[a.ticker,a.name,a.ticker,tokenIcon(a.ticker)])
      : [['USDT','Tether','Гибкий стейкинг · 18% годовых',tokenIcon('USDT')]];
    body += '<div class="prd-wizard-emblem">' + prdIcon(kind) + '</div><h2 class="prd-prompt">' + (kind === 'wallet' || kind === 'stake' ? 'Выберите актив' : 'Выберите тип продукта')
      + '</h2><div class="prd-choices">' + choices.map(([v,l,s,i]) => option(v,l,s,d.type===v,i)).join('') + '</div>' + action('Продолжить','configure','','prd-primary');
  } else if (num === 2) {
    let inputs = '';
    if (kind === 'card') {
      inputs = '<div class="prd-card-preview ' + html(d.tone) + '"><span>GARDEN</span><i></i><small>' + (d.type === 'physical' ? 'Plastic debit' : 'Virtual debit')
        + '</small></div><div class="prd-tones" role="group" aria-label="Оформление">' + Object.entries(tones).map(([key,label]) => '<button type="button" class="' + key
        + '" data-product-action="tone" data-value="' + key + '" aria-pressed="' + (key===d.tone) + '" aria-label="' + label + '"></button>').join('') + '</div>'
        + fields('name','Название карты',d.name,'maxlength="36" autocomplete="off"') + (d.type === 'physical' ? fields('address','Адрес для демонстрации доставки',d.address,'maxlength="90" autocomplete="off" placeholder="Город, улица, дом"') : '');
    } else if (kind === 'savings') {
      inputs = fields('name','Название',d.name,'maxlength="36" autocomplete="off"') + (d.type === 'goal' ? fields('target','Сколько хотите накопить, $',d.target,'inputmode="decimal" placeholder="0,00"') : '');
    } else if (kind === 'wallet') {
      inputs = '<div class="prd-chosen-token">' + tokenIcon(d.type) + '<strong>' + html(getAsset(d.type).name) + '</strong><small>' + html(d.type) + '</small></div>' + fields('name','Название кошелька',d.name,'maxlength="36" autocomplete="off"');
    } else {
      inputs = '<div class="prd-chosen-token">' + tokenIcon('USDT') + '<strong>Tether</strong><small>Доступно ' + quantity(getAsset('USDT').balance) + ' USDT</small></div>'
        + fields('amount','Сумма размещения, USDT',d.amount,'inputmode="decimal" placeholder="0,00"') + '<div class="prd-facts">' + line('Демо-ставка','18% годовых') + line('Вывод','В любой момент') + '</div>';
    }
    body += '<h2 class="prd-prompt">' + ({card:'Оформление карты',savings:'Настройте накопления',wallet:'Ваш кошелёк',stake:'Сколько разместить?'})[kind]
      + '</h2><form data-product-form="settings">' + inputs + submit('Продолжить') + '</form>';
  } else {
    body += '<div class="prd-wizard-emblem">' + prdIcon(kind) + '</div><h2 class="prd-prompt">Проверьте условия</h2><div class="prd-facts">'
      + quote(kind,d).map(([k,v])=>line(k,v)).join('') + '</div><form data-product-form="confirm">' + submit(({card:'Выпустить карту',savings:'Открыть накопления',wallet:'Открыть кошелёк',stake:'Разместить в стейкинге'})[kind]) + '</form>';
  }
  return section(kind,body);
}

function savingsDetail(p, op) {
  if (op === 'in' || op === 'out') {
    const add = op === 'in';
    return section('savings',head(add ? 'Пополнить накопления' : 'Снять с накоплений')
      + '<div class="prd-facts">' + line('Откуда',add ? 'Основной счёт' : p.name) + line('Куда',add ? p.name : 'Основной счёт')
      + line('Доступно',usd((add ? getAccount('main').balance : p.balance)/100)) + '</div><form data-product-form="move">'
      + fields('amount','Сумма, $','','inputmode="decimal" placeholder="0,00"') + submit(add ? 'Пополнить' : 'Снять') + '</form>');
  }
  return section('savings',head(p.name) + '<div class="prd-detail-hero">' + prdIcon(p.type === 'goal' ? 'goal' : 'savings') + '<small>Ваши накопления</small><strong>' + usd(p.balance/100) + '</strong></div>'
    + (p.type === 'goal' ? '<div class="prd-facts">' + line('Цель',usd(p.target/100)) + '<div class="prd-goal-bar"><i style="width:' + Math.min(100,p.balance*100/p.target).toFixed(2) + '%"></i></div></div>' : '')
    + '<div class="prd-pair">' + btn('Пополнить','products/savings/' + p.id + '/in') + (p.balance > 0 ? btn('Снять','products/savings/' + p.id + '/out','prd-secondary') : '') + '</div>');
}

export function createProducts({ go, redraw, selectAccount }) {
  const key = 'garden.products.draft.v1';
  let draft, path = [];
  try { draft = JSON.parse(sessionStorage.getItem(key)); } catch {}
  function saveDraft() {
    try { sessionStorage.setItem(key,JSON.stringify(draft)); } catch {}
  }
  function fresh(kind) {
    draft = newDraft(kind);
    saveDraft();
  }
  function render(route) {
    path = route.split('/');
    const [,mode,kind,id] = path;
    if (!mode) return overview();
    if (mode === 'new') {
      if (!Object.hasOwn(catalog,kind)) return catalogView();
      if (draft?.kind !== kind || (!['settings','review'].includes(id) && draft?.result)) fresh(kind);
      if (draft.result && ['settings','review'].includes(id)) return completedProduct(kind,draft.result);
      if (kind === 'wallet' && !draft.result && !availableWallets().some(a=>a.ticker === draft.type)) draft.type = availableWallets()[0]?.ticker;
      // A direct review URL can only be used with a matching saved form.
      const stage = id === 'review' && !draft.validated ? 'settings' : id;
      return wizard(kind,stage,draft);
    }
    if (mode === 'opened' && Object.hasOwn(catalog,kind)) {
      return completedProduct(kind,id);
    }
    if (mode === 'savings') {
      const p = bank.products.savings.find(item => item.id === kind);
      if (p) return savingsDetail(p,id);
    }
    if (mode === 'stake') {
      const p = bank.products.stakes.find(item => item.id === kind);
      if (p) return section('stake',head('Стейкинг ' + p.ticker) + '<div class="prd-detail-hero">' + prdIcon('stake') + '<small>' + (p.closed ? 'Возвращено на криптосчёт' : 'Размещено')
        + '</small><strong>' + quantity(p.amount) + ' ' + html(p.ticker) + '</strong></div><div class="prd-facts">' + line('Демо-ставка','18% годовых') + line('Дата размещения',new Date(p.date).toLocaleDateString('ru-RU'))
        + line('Продукт',p.closed ? 'Закрыт' : 'Гибкий стейкинг') + '</div>' + (p.closed ? btn('Все продукты','products')
          : id === 'close' ? '<p class="prd-hint">Размещённая сумма вернётся в доступный баланс ' + html(p.ticker) + '.</p><form data-product-form="redeem">' + submit('Подтвердить возврат') + '</form>' : btn('Вернуть на криптосчёт','products/stake/' + kind + '/close')));
    }
    return section('all',head('Продукт недоступен') + btn('Все продукты','products'));
  }

  function handleClick(b) {
    const { productAction:k, value:v } = b.dataset;
    if (k === 'start' && Object.hasOwn(catalog,v)) { fresh(v); go('products/new/' + v); return; }
    if (k === 'account') { go(''); selectAccount(v); return; }
    if (!draft || path[1] !== 'new') return;
    if (k === 'option') {
      if (draft.type !== v) { draft.type = v; draft.name = ''; draft.validated = false; }
      saveDraft(); redraw();
      document.querySelector('.prd-option[aria-pressed="true"]')?.focus({ preventScroll:true });
    }
    if (k === 'configure') {
      if (!draft.type) return;
      if (!draft.name) draft.name = draft.kind === 'card' ? (draft.type === 'physical' ? 'Пластиковая карта' : 'Виртуальная карта')
        : draft.kind === 'savings' ? (draft.type === 'goal' ? 'Моя цель' : 'Мои накопления')
        : draft.kind === 'wallet' ? 'Кошелёк ' + draft.type : 'Стейкинг USDT';
      saveDraft(); go('products/new/' + draft.kind + '/settings');
    }
    if (k === 'tone' && Object.hasOwn(tones,v)) {
      draft.tone = v;
      const preview = b.closest('form').querySelector('.prd-card-preview');
      preview.className = 'prd-card-preview ' + v;
      b.parentElement.querySelectorAll('button').forEach(t => t.setAttribute('aria-pressed',String(t === b)));
      saveDraft();
    }
  }

  function commit() {
    if (draft.result) return draft.result;
    let result;
    if (draft.kind === 'card') {
      const p = issueCard(draft.tone);
      if (!p) throw Error('Свободные номера карт закончились.');
      p.type = draft.type;
      p.name = draft.name;
      result = p.id;
      saveBank();
    } else if (draft.kind === 'wallet') {
      if (!availableWallets().some(a=>a.ticker === draft.type)) throw Error('Кошелёк в этой валюте уже открыт.');
      const p = {id:crypto.randomUUID(), ticker:draft.type, name:draft.name, date:new Date().toISOString()};
      bank.products.wallets.push(p);
      result = p.id;
      saveBank();
    } else if (draft.kind === 'savings') {
      const p = {id:crypto.randomUUID(), name:draft.name, type:draft.type, target:draft.type === 'goal' ? positiveCents(draft.target) : null, balance:0, date:new Date().toISOString()};
      bank.products.savings.push(p);
      result = p.id;
      saveBank();
    } else {
      const entry = recordAssetOperation({kind:'stake',ticker:'USDT',amount:positiveCents(draft.amount)/100,name:'Стейкинг USDT',requestId:draft.requestId});
      result = entry.id;
    }
    draft.result = result;
    saveDraft();
    return result;
  }

  function handleSubmit(event) {
    event.preventDefault();
    const form = event.target;
    const values = new FormData(form);
    const val = k => String(values.get(k) || '').trim();
    try {
      if (form.dataset.productForm === 'settings') {
        if (!draft || draft.kind !== path[2]) return;
        const name = val('name');
        if (draft.kind !== 'stake' && !name) throw Error('Введите название продукта.');
        if (draft.kind === 'card' && draft.type === 'physical' && val('address').length < 5) throw Error('Укажите адрес для доставки.');
        if (draft.kind === 'savings' && draft.type === 'goal' && !(positiveCents(val('target')) > 0)) throw Error('Укажите сумму цели с точностью до цента.');
        if (draft.kind === 'stake') {
          const amount = positiveCents(val('amount'));
          if (!(amount > 0)) throw Error('Введите положительную сумму с точностью до 0,01 USDT.');
          if (amount > Math.round(getAsset('USDT').balance * 100)) throw Error('Недостаточно USDT для размещения.');
        }
        Object.assign(draft,{name, target:val('target'), address:val('address'), amount:val('amount'), validated:true});
        saveDraft();
        go('products/new/' + draft.kind + '/review');
      } else if (form.dataset.productForm === 'confirm' && draft?.validated && draft.kind === path[2]) {
        const id = commit();
        go('products/opened/' + draft.kind + '/' + id,true);
      } else if (form.dataset.productForm === 'move') {
        const amount = positiveCents(val('amount'));
        if (!(amount > 0)) throw Error('Введите положительную сумму с точностью до цента.');
        moveSavingsPocket({id:path[2],amount,direction:path[3]});
        go('products/savings/' + path[2],true);
      } else if (form.dataset.productForm === 'redeem') {
        redeemStake(path[2]);
        go('products',true);
      }
    } catch (error) {
      form.querySelector('.prd-error').textContent = error.message || 'Не удалось сохранить продукт.';
    }
  }

  return { render, handleClick, handleSubmit };
}

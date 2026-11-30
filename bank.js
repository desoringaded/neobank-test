const palette = { rose: 'Розовый хром', graphite: 'Графит', iris: 'Ирис' };
const contacts = ['Анна К.', 'Илья М.', 'София В.', 'Марк А.'];
const money = cents => (cents / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const esc = s => String(s).replace(/[<>&"']/g, ch => ({ '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;' })[ch]);
const storeKey = 'garden.demo.bank.v1';
function initialState() {
  const now = new Date();
  const amounts = [-4500, 12000, -2750, -8000];
  return { balance: 1200032, cards: [{ id: '5312', tone: 'rose', frozen: false }], entries: contacts.map((name, i) => {
    const date = new Date(now);
    date.setDate(date.getDate() - Math.floor(i / 2)); date.setHours(13-i, 42-i*7, 0, 0);
    if (date > now) date.setTime(now.getTime() - (i+1)*3600000);
    return { id: 'sample-' + i, name, amount: amounts[i], date: date.toISOString(), card: '5312', kind: 'transfer' };
  }).sort((a,b)=>b.date.localeCompare(a.date)) };
}
function readState() {
  try { const data = JSON.parse(localStorage.getItem(storeKey)); if (data?.cards?.[0]?.id === '5312' && Array.isArray(data.entries) && Number.isSafeInteger(data.balance)) return data; } catch {}
  return initialState();
}
export const bank = readState();
const accounts = {
  main: { label: 'Основной счёт', currency: 'USD' },
  savings: { label: 'Накопительный счёт', currency: 'USD' },
  crypto: { label: 'Криптосчёт', currency: 'USDT' }
};
// Older versions store the main balance in bank.balance.
bank.balances ??= { savings: 240000, crypto: 85000 };

export function getAccount(id) {
  if (!Object.hasOwn(accounts, id)) throw new Error('Счёт не найден');
  return { id, ...accounts[id], balance: id === 'main' ? bank.balance : bank.balances[id] };
}

const unit = currency => currency === 'USDT' ? 'USDT' : '$';
const accountDescription = id => accounts[id].label + ' · ' + accounts[id].currency;
const debitLabels = { main: 'С основного счёта', savings: 'С накопительного счёта', crypto: 'С криптосчёта' };
const creditLabels = { main: 'На основной счёт', savings: 'На накопительный счёт', crypto: 'На криптосчёт' };
bank.profile ??= { name: 'Алекс Морозов' };
bank.readNotices ??= [];
function save() { try { localStorage.setItem(storeKey, JSON.stringify(bank)); } catch {} }
// Older demos started with one card. Seed the second card once, preserving all operations.
if (!bank.walletVersion) {
  if (bank.cards.length === 1) bank.cards.push({ id: '8046', tone: 'graphite', frozen: false });
  bank.walletVersion = 1;
  save();
}
export const activeCards = () => bank.cards.filter(card => !card.closed);
export function selectedCard() {
  const cards = activeCards();
  return cards.find(card => card.id === bank.selectedCardId) ?? cards[0];
}
export const masked = cardId => '··' + cardId;

function issueCard(tone) {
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
  if (source && source.balance < amount) throw new Error('На счёте недостаточно средств');
  if (destination && !Number.isSafeInteger(destination.balance + amount)) throw new Error('Слишком большая сумма');
  if (cardId && !activeCards().some(card => card.id === cardId && !card.frozen)) throw new Error('Карта недоступна');

  const entry = {
    id: crypto.randomUUID(), kind: kind || (source ? 'transfer' : 'topup'),
    name, detail, card: cardId, accountId, from, to,
    currency: getAccount(accountId).currency,
    amount: accountId === from ? -amount : amount,
    date: new Date().toISOString()
  };
  for (const [account, change] of [[source, -amount], [destination, amount]]) {
    if (!account) continue;
    if (account.id === 'main') bank.balance += change;
    else bank.balances[account.id] += change;
  }
  bank.entries.unshift(entry);
  save();
  renderHome();
  return entry;
}

function day(date) {
  const d = new Date(date), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate()-1);
  if(d.toDateString()===today.toDateString()) return 'Сегодня';
  if(d.toDateString()===yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU',{day:'numeric',month:'long'});
}
const time = date => new Date(date).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
const signed = e => (e.amount > 0 ? '+' : '−') + money(Math.abs(e.amount)) + ' ' + unit(e.currency);
function entryLabel(e) {
  if (e.from && e.to) return 'Между своими счетами';
  if (e.kind === 'payment') return 'Оплата по QR';
  if (e.kind === 'topup') return 'Пополнение';
  return e.amount > 0 ? 'Входящий перевод' : 'Исходящий перевод';
}

function entryForAccount(entry, accountId) {
  if ((entry.accountId || 'main') === accountId) return entry;
  if (entry.from !== accountId && entry.to !== accountId) return null;
  return { ...entry, accountId, amount: entry.to === accountId ? Math.abs(entry.amount) : -Math.abs(entry.amount) };
}
function entryRow(e) {
  const internal = e.from && e.to;
  const name = internal ? (e.amount > 0 ? debitLabels[e.from] : creditLabels[e.to]) : e.name;
  const initials = internal ? '⇄' : e.kind === 'topup' ? '＋' : name.trim().split(/\s+/).map(part=>part[0]).slice(0,2).join('');
  const target = 'receipt/' + esc(e.id) + (internal ? '/' + e.accountId : '');
  return '<button class="entry-row" data-bank="' + target + '"><i class="monogram tint-' + (name.charCodeAt(0)%4) + '">' + esc(initials) + '</i><span><b>' + esc(name) + '</b><small>' + entryLabel(e) + ' · ' + time(e.date) + '</small></span><strong class="' + (e.amount>0?'income':'') + '">' + signed(e) + '</strong></button>';
}
export function renderAccountLedger(id) {
  const entries = bank.entries.map(entry => entryForAccount(entry, id)).filter(Boolean).slice(0,3);
  document.querySelector('#home-rows').innerHTML = entries.length ? entries.map(entryRow).join('') : '<p class="bank-note">По этому счёту пока нет операций.</p>';
}
function renderHome() {
  updateBell();
  document.dispatchEvent(new Event('garden:bankchange'));
}
const art = (card, mini=false) => '<div aria-hidden="true" class="plastic '+card.tone+(mini?' miniature':'')+'"><div class="silk"></div><div class="plastic-head"><b>GARDEN</b><span>✳</span></div><div class="plastic-foot"><span>Virtual debit</span><b>'+(card.id ? masked(card.id) : '')+'</b></div></div>';
const line=(label,value)=>'<div class="bank-line"><span>'+label+'</span><b>'+value+'</b></div>';
const action=(route,label,primary=true)=>'<button class="'+(primary?'bank-primary':'bank-link')+'" data-bank="'+route+'">'+label+'</button>';
const listButton=(route,label,sub='')=>'<button class="menu-row" data-bank="'+route+'"><span>'+label+(sub?'<small>'+sub+'</small>':'')+'</span><i>›</i></button>';
const title=(name)=>'<h1 tabindex="-1">'+name+'</h1>';
const isUnread = notice => !bank.readNotices.includes(notice.id);

function notices() {
  const operations = bank.entries.map(entry => ({
    id: 'operation-' + entry.id,
    route: 'receipt/' + entry.id,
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
  return [...operations, ...cards].sort((a, b) => b.date.localeCompare(a.date));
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
    <div class="bank-lines">
      ${profileLink('cards', 'cards', 'Мои карты', 'Виртуальные карты и реквизиты')}
      ${profileLink('notifications', 'bell', 'Уведомления', unread ? 'Непрочитанных: ' + unread : 'Все прочитаны')}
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

function transferComplete(entry) {
  const titleText = entry.kind === 'payment' ? 'Оплата прошла' : entry.amount > 0 ? 'Счёт пополнен' : 'Перевод выполнен';
  const description = entry.to ? 'Зачислено на ' + accounts[entry.to].label.toLocaleLowerCase('ru') : 'Получатель · ' + entry.name;
  return `<div class="transfer-result">
    <div class="result-art" aria-hidden="true"><div class="result-mark">${icon('check')}</div></div>
    ${title(titleText)}
    <strong class="result-amount">${money(Math.abs(entry.amount))} <em>${unit(entry.currency)}</em></strong>
    <p>${esc(description)}</p>
  </div>
  <div class="result-actions">
    ${action('receipt/' + entry.id, 'Детали операции', false)}
    <button class="bank-primary" data-bank="">К счёту</button>
  </div>`;
}
let chosen = 'rose', filter = 'all', revealed = false;
export function installBank() {
  const page=document.querySelector('.bank-page'), screen=document.querySelector('.screen'), dashboard=document.querySelector('.dashboard');
  const home=document.querySelector('.home-scroll');
  let route='', lastTrigger, unreadOnly = false;
  function go(next, replace=false) {
    if (next === route) return;
    const url=location.pathname+location.search+(next?'#'+next:'');
    const canGoBack = !replace || history.state?.gardenBank || history.state?.gardenPanel || history.state?.gardenTransfer;
    history[replace?'replaceState':'pushState']({ gardenBank:!!canGoBack, fromIssue:route.startsWith('issued/') },'',url); sync();
  }
  function back() {
    if (route.startsWith('issued/') || (route.startsWith('card/') && history.state?.fromIssue)) go('cards',true);
    else if(history.state?.gardenBank) history.back();
    else go('',true);
  }
  function dock() {
    return '<nav class="glass dock bank-dock" aria-label="Навигация">'+[['','home','Счёт'],['cards','cards','Карты'],['history','history','История']].map(([key,id,label])=>'<button data-bank="'+key+'" '+(route.split('/')[0]===key?'aria-current="page"':'')+'>'+icon(id)+'<span>'+label+'</span></button>').join('')+'</nav>';
  }
  function draw() {
    const [section,id]=route.split('/');
    const card=bank.cards.find(c=>c.id===id);
    const root=section==='cards'||section==='history';
    let html='';
    if (section === 'cards' || section === 'choose') {
      const choosing = section === 'choose';
      const selected = selectedCard();
      const rows = activeCards().map(c => {
        const current = selected?.id === c.id;
        const status = c.frozen ? 'Заморожена' : 'Виртуальная';
        const target = choosing ? 'data-select-card="' + c.id + '"' : 'data-bank="card/' + c.id + '"';
        return `<button class="card-item" ${target}>${art(c, true)}
          <span><b>${palette[c.tone]} ${masked(c.id)}</b><small>${status}</small></span>
          <i aria-hidden="true">${choosing ? (current ? '✓' : '') : '›'}</i></button>`;
      }).join('');
      html = title(choosing ? 'Выбрать карту' : 'Мои карты')
        + '<div class="shared-balance"><small>Основной счёт · USD</small><strong>' + money(bank.balance) + ' <em>$</em></strong></div>'
        + '<div class="card-list">' + (rows || '<p class="bank-note">У счёта пока нет открытых карт.</p>') + '</div>'
        + action('issue','＋ Новая карта');
    } else if(section==='issue'||section==='review') {
      const review=section==='review';
      html=title(review?'Выпуск карты':'Новая карта')+art({tone:chosen})+'<div class="design-name">'+palette[chosen]+'</div>';
      if(!review) html+='<div class="swatches" role="group" aria-label="Оформление">'+Object.entries(palette).map(([k,v])=>'<button class="swatch '+k+'" aria-label="'+v+'" aria-pressed="'+(chosen===k)+'" data-tone="'+k+'"></button>').join('')+'</div>';
      html+='<div class="bank-lines">'+line('Тип','Виртуальная дебетовая')+line('Счёт','Основной · USD')+line('Выпуск и обслуживание','Бесплатно')+'</div>'+ (review?'<p class="bank-note">Демонстрационная карта появится в разделе «Карты» сразу после выпуска.</p><button class="bank-primary" data-issue>Выпустить карту</button>':action('review','Продолжить'));
    } else if(section==='issued'&&card) {
      html=title('Карта готова')+art(card)+'<p class="bank-note centered">Виртуальная карта '+masked(id)+' привязана к основному счёту.</p>'+action('card/'+id,'Открыть карту');
    } else if(section==='card'&&card) {
      const status = card.closed ? 'Закрыта' : card.frozen ? 'Заморожена' : 'Активна';
      const settings = card.closed ? '' : `<h2>Управление картой</h2>
        ${listButton('details/' + id, 'Реквизиты', 'Номер карты, срок и код')}
        <button class="menu-row" data-freeze><span>${card.frozen ? 'Разморозить карту' : 'Заморозить карту'}</span></button>
        ${listButton('replace/' + id, 'Перевыпустить карту')}
        ${listButton('close/' + id, 'Закрыть карту')}`;
      html = title(palette[card.tone]) + art(card) + '<div class="card-status">' + status + '</div>'
        + line('Основной счёт', money(bank.balance) + ' $') + settings
        + '<h2>Операции по карте</h2>' + (bank.entries.filter(e=>e.card===id).map(entryRow).join('') || '<p class="bank-note">По этой карте пока нет операций.</p>');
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
      const entries = ledger.filter(e => filter === 'all' || (filter === 'in' ? e.amount > 0 : e.amount < 0));
      html=title('История операций') + (account ? '<p class="history-account">' + accountDescription(id) + '</p>' : '') + '<div class="history-tabs">'+[['all','Все'],['out','Списания'],['in','Поступления']].map(([k,v])=>'<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'">'+v+'</button>').join('')+'</div>';
      let previous='';
      for(const e of entries){const d=day(e.date);if(d!==previous){html+='<h2>'+d+'</h2>';previous=d;}html+=entryRow(e);}
      if(!entries.length)html+='<p class="bank-note">Операций пока нет.</p>';
    } else if (section === 'profile') {
      html = id === 'edit' ? `${title('Изменить имя')}
        <form class="profile-form" novalidate>
          <label for="profile-name">Имя в приложении</label>
          <input id="profile-name" name="name" value="${esc(bank.profile.name)}" maxlength="48" required aria-describedby="name-hint"><small id="name-hint" role="status"></small>
          <button class="bank-primary">Сохранить</button>
        </form>` : profileView();
    } else if (section === 'notifications') {
      html = notificationsView(unreadOnly);
    } else if (section === 'transfer-complete') {
      const entry = bank.entries.find(e => e.id === id);
      if (!entry) { go('history', true); return; }
      html = transferComplete(entry);
    } else if(section==='receipt') {
      const original = bank.entries.find(e => e.id === id);
      if (!original) { go('history', true); return; }
      const requestedAccount = route.split('/')[2];
      const e = requestedAccount ? entryForAccount(original, requestedAccount) || original : original;
      const details = [line('Статус','Выполнено'), line('Операция',entryLabel(e)),
        line('Дата',new Date(e.date).toLocaleDateString('ru-RU')+' · '+time(e.date))];
      if (e.from) details.push(line('Со счёта',accountDescription(e.from)));
      if (e.to) details.push(line('На счёт',accountDescription(e.to)));
      if (!e.from && !e.to) details.push(line('Счёт',accountDescription('main')));
      if (e.card) details.push(line('Карта',masked(e.card)));
      if (e.detail) details.push(line('Детали',esc(e.detail)));
      details.push(line('Комиссия','0,00 ' + unit(e.currency)));
      html = title('Детали операции') + '<div class="receipt-hero"><i>✓</i><strong>' + signed(e) + '</strong><span>' + esc(e.name) + '</span></div><div class="bank-lines">' + details.join('') + '</div>';
    } else {go('cards',true);return;}
    const backButton='<button class="bank-back" data-back aria-label="Назад">‹</button>';
    const isResult = section === 'transfer-complete';
    page.innerHTML='<div class="bank-scroll'+(isResult?' result-scroll':'')+'">'+(root||isResult?'':backButton)+html+'</div>'+(root?dock():'');
  }
  function sync() {
    const hash=location.hash.slice(1);
    const next=hash==='card-5312'?'card/5312':/^(choose|replace|close|cards|card|issue|review|issued|details|receipt|history|profile|notifications|transfer-complete)(\/|$)/.test(hash)?hash:'';
    if(!next){if(route){page.hidden=true;screen.classList.remove('bank-open');dashboard.inert=screen.matches('[data-view="transfer"],[data-view="returning"]');lastTrigger?.focus({preventScroll:true});}route='';return;}
    if(next===route)return;
    if(!route)lastTrigger=document.activeElement;
    if(next==='issue'&&route!=='review')chosen='rose';
    if(next.startsWith('history')&&!route.startsWith('receipt/'))filter='all';
    if (next === 'notifications' && !route.startsWith('receipt/') && !route.startsWith('card/')) unreadOnly = false;
    route=next;revealed=false;page.hidden=false;screen.classList.add('bank-open');dashboard.inert=true;
    draw(); (page.querySelector('#profile-name') || page.querySelector('h1'))?.focus({preventScroll:true});
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-bank]');if(!b)return;
    go(b.dataset.bank);
  });
  page.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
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
      if (selectedCard()?.id === id) bank.selectedCardId = replacement?.id;
      card.closed = true;
      save(); renderHome();
      go(replacement ? 'issued/' + replacement.id : 'cards', true);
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
    if (b.dataset.noticeFilter) {
      unreadOnly = b.dataset.noticeFilter === 'unread';
      draw();
      page.querySelector('[data-notice-filter][aria-pressed=true]').focus({preventScroll:true});
      return;
    }
    if(b.dataset.tone){chosen=b.dataset.tone;draw();page.querySelector('[data-tone="'+chosen+'"]').focus();return;}
    if(b.dataset.filter){filter=b.dataset.filter;draw();page.querySelector('[data-filter="'+filter+'"]').focus();return;}
    if(b.hasAttribute('data-reveal')){revealed=!revealed;draw();page.querySelector('[data-reveal]').focus();return;}
    if(b.hasAttribute('data-freeze')){const c=bank.cards.find(c=>route==='card/'+c.id);c.frozen=!c.frozen;save();draw();page.querySelector('[data-freeze]').focus();}
  });
  page.addEventListener('submit', event => {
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
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&route){e.preventDefault();back();}});
  home.addEventListener('scroll',()=>{screen.style.setProperty('--home-scroll',String(home.scrollTop)+'px');screen.classList.toggle('home-scrolled',home.scrollTop>4);},{passive:true});
  renderHome();sync();
  return go;
}

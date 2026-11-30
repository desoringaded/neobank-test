import { enterContent, updateRows } from './motion.js';
import { glyph } from './crypto-ui.js';
import { bank, getAccount, recordMovement, activeCards, selectedCard, recipients, masked } from './bank.js';

const externalCard = 'Внешняя карта ··7024';
const demoNetwork = 'TRON · TRC20';
const receiveAddress = 'DEMO-TRON-GARDEN-ACCOUNT-01';
const cryptoContacts = [
  { name: 'Анна К.', detail: 'DEMO-TRON-ANNA-01' },
  { name: 'Илья М.', detail: 'DEMO-TRON-ILYA-02' }
];
const international = [
  { name: 'Нино Б.', detail: 'Грузия · счёт ··4823 · USD' },
  { name: 'Данияр С.', detail: 'Казахстан · счёт ··9016 · USD' }
];
const symbols = {
  person: '<circle cx="12" cy="7.5" r="3"/><path d="M5 20v-1.5a7 7 0 0 1 14 0V20"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="3.9" ry="8.5"/><path d="M4 12h16"/>',
  accounts: '<path d="M4 8h15l-3.5-3.5M20 16H5l3.5 3.5"/>',
  savings: '<path d="M12 20v-7m0 2C7 15 5 12 5 8c4 0 7 2.5 7 5m0 0c0-5 3-8 7-9 1 5-1.5 9-7 10"/>',
  cards: '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M3.5 10H20M7 15h3"/>',
  bank: '<path d="m3 9 9-5 9 5H3Zm3 3v5m6-5v5m6-5v5M4 20h16"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M17 11h4v4h-4a2 2 0 0 1 0-4ZM5 6l11-3"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  copy: '<path d="M9 5V4a1 1 0 0 1 1-1h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-1"/><rect x="4" y="7" width="12" height="14" rx="2"/>',
  add: '<path d="M12 5v14M5 12h14"/>'
};

const svg = key => '<svg viewBox="0 0 24 24" aria-hidden="true">' + symbols[key] + '</svg>';
const escape = value => String(value).replace(/[<>&"']/g, char => ({ '<':'&lt;', '>':'&gt;', '&':'&amp;', '"':'&quot;', "'":'&#39;' })[char]);
const displayAmount = (amount, currency) => (amount / 100).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (currency === 'USD' ? '$' : currency);
const monogram = name => name.split(/\s+/).slice(0, 2).map(word => word[0]).join('');
const spendableCards = () => activeCards().filter(card => !card.frozen);

function option(value, name, caption, symbol, initials = '') {
  return '<button class="pay-option" type="button" data-pay-choice="' + escape(value) + '"><i class="pay-option-icon">' +
    (symbol ? svg(symbol) : escape(initials)) + '</i><span><strong>' + escape(name) + '</strong><small>' +
    escape(caption) + '</small></span><i class="pay-chevron">' + svg('next') + '</i></button>';
}
function list(items) { return '<div class="pay-choices">' + items.join('') + '</div>'; }
function item(label, value) {
  return '<div class="pay-line"><span>' + escape(label) + '</span><b>' + escape(value) + '</b></div>';
}
function primary(label) { return '<button class="primary pay-primary" type="submit">' + escape(label) + '</button>'; }
function cents(value) {
  const parts = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  return parts ? Number(parts[1]) * 100 + Number((parts[2] || '').padEnd(2, '0')) : 0;
}

export function createPayments({ content, title, overlay, complete, dismiss }) {
  const backButton = overlay.querySelector('[data-pay-back]');
  backButton.addEventListener('click', back);
  let draft;
  let trail;
  let step;

  function open(kind, accountId = 'main') {
    const account = getAccount(accountId);
    draft = { kind, accountId, currency: account.currency, amount: '', channel: '', person: null, committing: false };
    trail = [];
    if (accountId === 'savings') {
      draft.channel = 'own';
      step = 'amount';
    } else if (accountId === 'crypto') {
      draft.channel = 'crypto';
      step = kind === 'transfer' ? 'people' : 'instructions';
    } else {
      step = 'choose';
    }
    render();
  }
  function advance(next) {
    trail.push(step);
    step = next;
    render();
  }
  function back() {
    if (!draft || !trail.length) return false;
    step = trail.pop();
    render(-1);
    return true;
  }
  function peers() {
    if (draft.channel === 'foreign') return international;
    if (draft.channel === 'crypto') return cryptoContacts;
    return recipients.map(name => ({ name, detail: 'Клиент GARDEN' }));
  }
  function movement() {
    const { accountId, kind, channel } = draft;
    const outgoing = kind === 'transfer';
    const current = getAccount(accountId);
    let other = null;
    let otherParty;
    let detail;
    let direction;
    let cardId = null;
    if (channel === 'own') {
      other = getAccount(accountId === 'savings' ? 'main' : 'savings');
      otherParty = other.label;
      detail = 'Между своими счетами';
      direction = 'Себе';
    } else if (channel === 'card') {
      otherParty = externalCard;
      detail = 'С привязанной карты';
      direction = 'С карты другого банка';
    } else if (channel === 'wire') {
      otherParty = 'Другой банк';
      detail = 'Перевод по реквизитам';
      direction = 'Банковский перевод';
    } else if (channel === 'crypto') {
      otherParty = outgoing ? draft.person?.name : 'Внешний кошелёк';
      detail = demoNetwork;
      direction = outgoing ? 'На кошелёк' : 'Из другого кошелька';
    } else {
      otherParty = draft.person?.name;
      direction = channel === 'foreign' ? 'За рубеж' : 'Другому человеку';
      detail = channel === 'foreign' ? draft.person?.detail : 'Перевод в GARDEN';
      cardId = draft.cardId;
    }
    return {
      accountId, from: outgoing ? accountId : other?.id ?? null, to: outgoing ? other?.id ?? null : accountId,
      name: otherParty, direction, detail, cardId,
      source: outgoing ? current.label : otherParty, destination: outgoing ? otherParty : current.label
    };
  }
  function recent(query = '') {
    const search = query.trim().toLocaleLowerCase('ru');
    const contacts = recipients.map((name, index) => {
      const handle = ['@anna', '@ilya', '@sofia', '@mark'][index];
      const phone = '+7 900 000-02-0' + (index + 1);
      return { name, index, handle, phone };
    });
    const order = [...new Set(bank.entries.filter(entry => (entry.accountId || 'main') === 'main').map(entry => entry.name))];
    const sorted = order.map(name => contacts.find(contact => contact.name === name)).filter(Boolean);
    if (search) sorted.push(...contacts.filter(contact => !sorted.includes(contact)));
    const rows = sorted.filter(({name, handle, phone}) => [name, handle, phone].some(value => value.toLocaleLowerCase('ru').includes(search)) ||
      (/^[+\d ()-]+$/.test(search) && search.replace(/\D/g, '').length > 1 && phone.replace(/\D/g, '').includes(search.replace(/\D/g, ''))));
    return rows.length ? rows.map(({name,index,handle}) => `<button class="cx-row" type="button" data-pay-recipient="${index}">
      <span class="cx-badge cx-avatar" aria-hidden="true">${escape(monogram(name))}</span>
      <span><b>${escape(name)}</b><small>${handle}</small></span><i>${glyph('next')}</i></button>`).join('') : '<p class="cx-note">Получатели не найдены.</p>';
  }
  function transferHub() {
    const tiles = [['person','В GARDEN','Другому человеку','people'], ['own','Между своими','На свои счета','own'],
      ['foreign','За рубеж','На зарубежный счёт','send'], ['qr','По QR-коду','Сканировать для оплаты','scan']];
    return `<div class="cx-screen pay-hub"><label class="cx-search">${glyph('search')}
      <input type="search" inputmode="search" enterkeyhint="search" name="recipient-query" aria-label="Имя, телефон или @username" placeholder="Имя, телефон или @username" autocomplete="off"></label>
      <div class="cx-tiles">${tiles.map(([key,name,detail,mark]) => `<button type="button" class="cx-tile" data-pay-choice="${key}">${glyph(mark)}<b>${name}</b><small>${detail}</small></button>`).join('')}</div>
      <div class="cx-section-head"><h2>Недавние</h2><button class="cx-text" type="button" data-pay-choice="person">Все</button></div>
      <div data-pay-recent>${recent()}</div></div>`;
  }
  function choose() {
    if (draft.kind === 'transfer') return transferHub();
    return list([
      option('card', 'С карты другого банка', externalCard, 'cards'),
      option('wire', 'Банковским переводом', 'По реквизитам счёта', 'bank'),
      option('own', 'Со своего счёта', getAccount('savings').label, 'savings')
    ]);
  }
  function people() {
    const rows = peers().map((person, i) => option(i, person.name, person.detail, '', monogram(person.name)));
    if (draft.channel === 'crypto') rows.push(option('new', 'Ввести адрес', 'Кошелёк в сети TRON', 'add'));
    return list(rows);
  }
  function instructions() {
    const crypto = draft.accountId === 'crypto';
    const ref = crypto ? receiveAddress : 'DEMO-GARDEN-USD-0001';
    return '<div class="pay-details">' + item('Получатель', bank.profile.name) +
      item(crypto ? 'Сеть' : 'Счёт', crypto ? demoNetwork : getAccount('main').label + ' · USD') +
      '<button type="button" data-pay-copy="' + ref + '" class="pay-copy"><span><small>' +
      (crypto ? 'Демо-адрес кошелька' : 'Демо-реквизиты') + '</small><b>' + ref +
      '</b></span>' + svg('copy') + '</button></div><small class="pay-note">Демо-реквизиты для проверки сценария пополнения.</small>' +
      primary('Смоделировать поступление');
  }
  function summaryBox(m) {
    const outgoing = draft.kind === 'transfer';
    const label = outgoing ? 'Получатель' : 'Источник';
    const isOwn = draft.channel === 'own';
    const party = outgoing ? m.destination : m.source;
    const symbol = isOwn ? 'accounts' : draft.channel === 'card' ? 'cards' : draft.channel === 'wire' ? 'bank' : draft.channel === 'crypto' ? 'wallet' : null;
    const subtitle = isOwn ? bank.profile.name : m.detail;
    const name = party;
    return '<div class="pay-party"><i class="pay-option-icon">' + (symbol ? svg(symbol) : escape(monogram(party))) +
      '</i><div><small>' + label + ' · ' + escape(m.direction) + '</small><b>' + escape(name) + '</b>' +
      (subtitle && subtitle !== name ? '<span>' + escape(subtitle) + '</span>' : '') + '</div></div>';
  }
  function amountStep(m) {
    const available = m.from ? getAccount(m.from) : null;
    const suffix = draft.currency === 'USD' ? '$' : draft.currency;
    let source;
    if (m.cardId) {
      source = '<button class="pay-funding" type="button" data-pay-cards><span>Карта списания</span><b>Карта ' +
        masked(m.cardId) + svg('next') + '</b></button>';
    } else {
      source = item(draft.kind === 'transfer' ? 'Откуда' : 'Куда', draft.kind === 'transfer' ? m.source : m.destination);
    }
    const keys = ['1','2','3','4','5','6','7','8','9',',','0','⌫'];
    return summaryBox(m) + source + '<div class="pay-amount"><label for="pay-amount">Сумма</label><div>' +
      '<input id="pay-amount" name="amount" placeholder="0" value="' + escape(draft.amount) +
      '" inputmode="none" autocomplete="off" maxlength="12" aria-describedby="pay-available pay-error"><span>' + suffix +
      '</span></div><small id="pay-available">' + (available ? 'Доступно ' + displayAmount(available.balance, available.currency) : 'Зачисление на ' + getAccount(draft.accountId).label.toLowerCase()) +
      '</small></div><small class="pay-error" id="pay-error" role="status"></small>' + primary('Продолжить') +
      '<div class="pay-pad" role="group" aria-label="Цифровая клавиатура">' + keys.map(key =>
        '<button type="button" data-pay-key="' + key + '" aria-label="' + (key === '⌫' ? 'Стереть цифру' : key) + '">' + key + '</button>').join('') + '</div>';
  }
  function review(m) {
    const amount = displayAmount(cents(draft.amount), draft.currency);
    let extra = '';
    if (m.cardId) extra += item('Карта списания', masked(m.cardId));
    if (draft.accountId === 'crypto' && draft.kind === 'transfer') extra += item('Адрес кошелька', draft.person.detail);
    return '<div class="pay-total">' + escape(amount) + '</div>' + summaryBox(m) +
      '<div class="pay-details">' + item('Со счёта', m.source) + item('Куда', m.destination) + extra +
      item('Комиссия', displayAmount(0, draft.currency)) + '</div><small class="pay-error" id="pay-error" role="status"></small>' +
      primary(draft.kind === 'transfer' ? 'Подтвердить перевод' : 'Подтвердить пополнение');
  }
  function render(direction = 1) {
    let body;
    const outgoing = draft.kind === 'transfer';
    const headings = {
      choose: outgoing ? 'Переводы' : 'Способ пополнения',
      people: draft.channel === 'foreign' ? 'Получатель за рубежом' : draft.channel === 'crypto' ? 'Кому отправить USDT?' : 'Кому перевести?',
      wallet: 'Адрес получателя', cards: 'Карта списания',
      instructions: draft.accountId === 'crypto' ? 'Получить USDT' : 'Реквизиты для пополнения',
      amount: outgoing ? (draft.accountId === 'savings' ? 'Снять со счёта' : 'Сумма перевода') : 'Сумма пополнения',
      review: outgoing ? 'Проверить перевод' : 'Проверить пополнение',
      unavailable: 'Нет активных карт'
    };
    if (step === 'choose') body = choose();
    if (step === 'people') body = people();
    if (step === 'wallet') {
      body = '<label class="pay-field" for="pay-address">Адрес TRON (TRC20)<input name="address" id="pay-address" maxlength="64" autocomplete="off" spellcheck="false" placeholder="T…" aria-describedby="pay-error"/></label>' +
        '<small class="pay-error" id="pay-error" role="status"></small>' + primary('Продолжить');
    }
    if (step === 'cards') {
      body = list(spendableCards().map(card => option(card.id, 'Карта ' + masked(card.id), 'Основной счёт · USD', 'cards')));
    }
    if (step === 'instructions') body = instructions();
    if (step === 'amount') body = amountStep(movement());
    if (step === 'review') body = review(movement());
    if (step === 'unavailable') body = '<p>Чтобы перевести деньги с карты, выпустите или разморозьте её в разделе «Продукты».</p><button type="button" data-pay-close class="primary">К счёту</button>';
    title.textContent = headings[step];
    backButton.hidden = !trail.length;
    content.innerHTML = '<form class="pay-flow" data-pay-step="' + step + '" novalidate>' + body + '</form>';
    enterContent(content.firstElementChild, direction);
    const sheet = overlay.querySelector('.sheet');
    if (sheet) sheet.scrollTop = 0;
    if (step === 'amount') {
      const input = content.querySelector('#pay-amount');
      sizeAmount(input);
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    } else if (step === 'wallet') {
      content.querySelector('#pay-address').focus({ preventScroll: true });
    } else if (step === 'review') {
      content.querySelector('.primary').focus({ preventScroll: true });
    } else if (step === 'choose' && outgoing) {
      sheet?.focus({ preventScroll:true });
    } else {
      const target = content.querySelector('.pay-option, .pay-copy, .primary');
      target?.focus({ preventScroll: true });
    }
  }
  function onChoice(value, recipientIndex) {
    if (step === 'choose') {
      if (value === 'qr') {
        content.dispatchEvent(new CustomEvent('garden:paymentqr', { bubbles:true }));
        return;
      }
      draft.channel = value;
      draft.person = null;
      if (value === 'wire') return advance('instructions');
      if (value === 'person' || value === 'foreign') {
        const available = spendableCards();
        if (!available.length) return advance('unavailable');
        draft.cardId = (available.find(card => card.id === selectedCard()?.id) || available[0]).id;
        if (recipientIndex !== undefined) {
          draft.person = peers()[recipientIndex];
          return advance('amount');
        }
        return advance('people');
      }
      return advance('amount');
    }
    if (step === 'people') {
      if (value === 'new') return advance('wallet');
      const person = peers()[Number(value)];
      if (!person) return;
      draft.person = person;
      return advance('amount');
    }
    if (step === 'cards') {
      if (!spendableCards().some(card => card.id === value)) return;
      draft.cardId = value;
      back();
    }
  }
  function sizeAmount(input) {
    input.style.width = Math.max(1, input.value.length) + 'ch';
  }
  function showError(message, input) {
    const error = content.querySelector('#pay-error');
    if (error) error.textContent = message;
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      input.focus({ preventScroll: true });
    }
  }
  function addDigit(key) {
    const field = content.querySelector('#pay-amount');
    if (!field) return;
    let start = field.selectionStart;
    const end = field.selectionEnd;
    if (key === '⌫' && start === end) start = Math.max(0, start - 1);
    if (key !== '⌫' && field.value.length - (end - start) >= field.maxLength) return;
    field.setRangeText(key === '⌫' ? '' : key, start, end, 'end');
    field.focus({ preventScroll: true });
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  async function copyRef(button) {
    const label = button.querySelector('small');
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      await navigator.clipboard.writeText(button.dataset.payCopy);
      label.textContent = 'Скопировано';
    } catch {
      const text = button.querySelector('b');
      const range = document.createRange();
      range.selectNodeContents(text);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      label.textContent = 'Выделено для копирования';
    }
  }
  content.addEventListener('pointerdown', event => {
    if (event.target.closest('[data-pay-key]')) event.preventDefault();
  });
  content.addEventListener('click', event => {
    const button = event.target.closest('.pay-flow button');
    if (!button) return;
    if (button.hasAttribute('data-pay-recipient') && step === 'choose') return onChoice('person', Number(button.dataset.payRecipient));
    if (button.hasAttribute('data-pay-close')) dismiss();
    else if (button.hasAttribute('data-pay-choice')) onChoice(button.dataset.payChoice);
    else if (button.hasAttribute('data-pay-cards')) advance('cards');
    else if (button.dataset.payKey) addDigit(button.dataset.payKey);
    else if (button.dataset.payCopy) copyRef(button);
  });
  content.addEventListener('input', event => {
    const input = event.target;
    if (!input.closest('.pay-flow')) return;
    input.removeAttribute('aria-invalid');
    const error = content.querySelector('#pay-error');
    if (error) error.textContent = '';
    if (input.name === 'recipient-query') {
      const results = content.querySelector('[data-pay-recent]');
      updateRows(results, '.cx-row', () => { results.innerHTML = recent(input.value); });
    }
    if (input.name === 'amount') {
      draft.amount = input.value;
      sizeAmount(input);
    }
  });
  content.addEventListener('submit', event => {
    const form = event.target;
    if (!form.matches('.pay-flow')) return;
    event.preventDefault();
    if (step === 'instructions') return advance('amount');
    if (step === 'wallet') {
      const address = form.elements.address.value.trim();
      if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) {
        return showError('Введите адрес TRON из 34 символов, начинающийся с T', form.elements.address);
      }
      draft.person = { name: 'Внешний кошелёк', detail: address };
      return advance('amount');
    }
    if (step !== 'amount' && step !== 'review') return;
    const m = movement();
    if (step === 'amount') draft.amount = form.elements.amount.value;
    const amount = cents(draft.amount);
    if (!amount) return showError('Введите сумму больше нуля, до двух знаков после запятой', form.elements.amount);
    if (m.from && amount > getAccount(m.from).balance) return showError('На счёте недостаточно денег', form.elements.amount);
    if (m.cardId && !spendableCards().some(card => card.id === m.cardId)) return showError('Карта недоступна. Вернитесь и выберите другую.');
    if (step === 'amount') return advance('review');
    if (draft.committing) return;
    draft.committing = true;
    let entry;
    try {
      const detail = [m.direction, m.detail, draft.accountId === 'crypto' && draft.kind === 'transfer' ? draft.person.detail : ''].filter(Boolean).join(' · ');
      entry = recordMovement({ accountId: m.accountId, from: m.from, to: m.to, amount, name: m.name, detail, cardId: m.cardId });
    } catch {
      // Account balances or card status can change before confirmation.
    }
    if (!entry) {
      draft.committing = false;
      return showError('Операция не прошла. Проверьте счёт и сумму.');
    }
    complete(entry);
  });
  return { open, back };
}

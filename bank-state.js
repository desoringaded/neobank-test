const contacts = ['Анна К.', 'Илья М.', 'София В.', 'Марк А.'];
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
function snapshot() {
  try { return localStorage.getItem(storeKey); } catch { return null; }
}
function parseSnapshot(raw) {
  try {
    const data = JSON.parse(raw);
    if (data?.cards?.[0]?.id === '5312' && Array.isArray(data.entries) && Number.isSafeInteger(data.balance)) return data;
  } catch {}
  return null;
}
let lastSnapshot = snapshot();
export const bank = parseSnapshot(lastSnapshot) || initialState();
export const accounts = {
  main: { label: 'Основной счёт', currency: 'USD' },
  savings: { label: 'Накопительный счёт', currency: 'USD' },
  crypto: { label: 'Криптосчёт', currency: 'USDT' }
};
// Older versions store the main balance in bank.balance.
bank.balances ??= {};
bank.balances.savings ??= 240000;
bank.balances.crypto ??= 85000;
bank.products ??= {};
for (const key of ['savings', 'stakes', 'wallets']) bank.products[key] ??= [];

bank.profile ??= { name: 'Алекс Морозов' };
bank.readNotices ??= [];
function writeSnapshot(state) {
  const serialized = JSON.stringify(state);
  try {
    localStorage.setItem(storeKey, serialized);
    lastSnapshot = serialized;
  } catch (error) {
    if (error?.name === 'QuotaExceededError') throw new Error('В браузере нет места для сохранения операции');
    // Keep an in-memory demo usable if the host disallows browser storage.
  }
}
function changed() { document.dispatchEvent(new Event('garden:bankchange')); }
export function persist() { writeSnapshot(bank); }
export function saveBank() { persist(); changed(); }

function refreshSnapshot() {
  const raw = snapshot();
  if (!raw || raw === lastSnapshot) return false;
  const state = parseSnapshot(raw);
  if (!state?.products || !state.balances) return false;
  Object.assign(bank, state);
  lastSnapshot = raw;
  return true;
}

// Re-read other tabs' committed changes even when their storage event is queued.
// A failed validation or write never exposes a partially applied movement.
export function bankTransaction(change) {
  refreshSnapshot();
  const draft = structuredClone(bank);
  const result = change(draft);
  writeSnapshot(draft);
  Object.assign(bank, draft);
  changed();
  return result;
}

export function observeBankStorage() {
  window.addEventListener('storage', event => {
    if (event.key === storeKey && refreshSnapshot()) changed();
  });
}
// Older demos started with one card. Seed the second card once, preserving all operations.
if (!bank.walletVersion) {
  if (bank.cards.length === 1) bank.cards.push({ id: '8046', tone: 'graphite', frozen: false });
  bank.walletVersion = 1;
  persist();
}
export function getAccount(id) {
  if (!Object.hasOwn(accounts, id)) throw new Error('Счёт не найден');
  return { id, ...accounts[id], balance: id === 'main' ? bank.balance : bank.balances[id] };
}


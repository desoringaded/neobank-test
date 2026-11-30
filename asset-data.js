import { bank, bankTransaction } from './bank-state.js';

// Fixed market snapshot for the interactive demo. Holdings use integer base units.
const market = [
  { ticker: 'USDT', name: 'Tether', price: 1, change: 0, precision: 6, color: '#269987', networks: ['TRON', 'Ethereum', 'Solana', 'Arbitrum'] },
  { ticker: 'BNB', name: 'Binance Coin', price: 546.25, change: -2.16, precision: 8, color: '#eab52d', networks: ['BNB Smart Chain'] },
  { ticker: 'GRAM', name: 'Gram', price: .9526, change: -3.13, precision: 8, color: '#398ed0', networks: ['TON'] },
  { ticker: 'SOL', name: 'Solana', price: 70.41, change: -2.59, precision: 8, color: '#8851cf', networks: ['Solana'] },
  { ticker: 'TRX', name: 'TRON', price: .2953, change: -1.12, precision: 6, color: '#d34a57', networks: ['TRON'] },
  { ticker: 'BTC', name: 'Bitcoin', price: 58361.35, change: -3.46, precision: 8, color: '#d89b42', networks: ['Bitcoin'] },
  { ticker: 'ETH', name: 'Ethereum', price: 1626.01, change: -2.45, precision: 8, color: '#697cb8', networks: ['Ethereum', 'Arbitrum'] },
  { ticker: 'TON', name: 'Toncoin', price: 4, change: 1.24, precision: 8, color: '#3e95c6', networks: ['TON'] }
];
const assets = new Map(market.map(asset => [asset.ticker, asset]));
const insufficient = () => new Error('Недостаточно средств');
const maxAmount = () => new Error('Слишком большая сумма');
const supported = new Set(['own', 'link', 'request', 'exchange', 'bridge', 'external', 'garden', 'receive', 'stake']);

function info(ticker) {
  const asset = assets.get(ticker);
  if (!asset) throw new Error('Актив не поддерживается');
  return asset;
}

function baseUnits(value, precision) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Проверьте сумму');
  const units = Math.round(value * 10 ** precision);
  if (!Number.isSafeInteger(units)) throw maxAmount();
  if (Math.abs(value - units / 10 ** precision) > Math.max(1e-14, value * Number.EPSILON * 2)) {
    throw new Error('Слишком много знаков после запятой');
  }
  return units;
}

function networkUnits(state, ticker) {
  const asset = info(ticker);
  state.holdings ??= {};
  if (!state.holdings[ticker]) {
    const balances = Object.fromEntries(asset.networks.map(name => [name, 0]));
    if (ticker === 'USDT') {
      // Preserve the aggregate from the earlier, single-currency wallet.
      const total = state.balances.crypto * 10000;
      balances.Ethereum = Math.floor(total * .24);
      balances.Solana = Math.floor(total * .06);
      balances.Arbitrum = Math.floor(total * .05);
      balances.TRON = total - balances.Ethereum - balances.Solana - balances.Arbitrum;
    } else if (ticker === 'BNB') {
      balances['BNB Smart Chain'] = 68;
    }
    state.holdings[ticker] = balances;
  }
  return state.holdings[ticker];
}
const totalUnits = balances => Object.values(balances).reduce((sum, units) => sum + units, 0);
function assertNetwork(asset, network) {
  if (!asset.networks.includes(network)) throw new Error('Сеть недоступна для этого актива');
}

export function getAsset(ticker) {
  const asset = info(ticker);
  return { ...asset, balance: totalUnits(networkUnits(bank, ticker)) / 10 ** asset.precision };
}
export const getAssets = () => market.map(asset => getAsset(asset.ticker));
export function getNetworkBalance(ticker, network) {
  const asset = info(ticker);
  assertNetwork(asset, network);
  return networkUnits(bank, ticker)[network] / 10 ** asset.precision;
}
export function formatQuantity(value, ticker) {
  return Math.abs(value).toLocaleString('ru-RU', { maximumFractionDigits: info(ticker).precision });
}

function adjustToken(draft, ticker, units, network) {
  const asset = info(ticker);
  const balances = networkUnits(draft, ticker);
  if (network) assertNetwork(asset, network);
  const available = network ? balances[network] : totalUnits(balances);
  if (available + units < 0) throw insufficient();
  if (!Number.isSafeInteger(totalUnits(balances) + units)) throw maxAmount();
  if (units >= 0 || network) {
    balances[network || asset.networks[0]] += units;
  } else {
    let remaining = -units;
    for (const name of asset.networks) {
      const used = Math.min(remaining, balances[name]);
      balances[name] -= used;
      remaining -= used;
      if (!remaining) break;
    }
  }
  if (ticker === 'USDT') draft.balances.crypto = Math.floor(totalUnits(balances) / 10000);
}

// Used by the original, cents-based payment flows.
export function adjustCryptoCents(draft, change) { adjustToken(draft, 'USDT', change * 10000); }

function adjustFiat(draft, account, cents) {
  if (account !== 'main' && account !== 'savings') throw new Error('Счёт не найден');
  const value = (account === 'main' ? draft.balance : draft.balances.savings) + cents;
  if (value < 0) throw insufficient();
  if (!Number.isSafeInteger(value)) throw maxAmount();
  if (account === 'main') draft.balance = value;
  else draft.balances.savings = value;
}

function changeOwn(draft, entry) {
  if (entry.from === entry.to || entry.ticker !== 'USDT' || entry.fee !== 0) throw new Error('Проверьте счета перевода');
  const cents = baseUnits(entry.quantity, 2);
  for (const [account, change] of [[entry.from, -cents], [entry.to, cents]]) {
    if (account === 'crypto') adjustCryptoCents(draft, change);
    else adjustFiat(draft, account, change);
  }
  entry.accountId = entry.from;
  entry.currency = entry.from === 'crypto' ? 'USDT' : 'USD';
  entry.amount = -cents;
}

function signedCents(qty) { return Math.round(Math.abs(qty) * 100) * Math.sign(qty); }

export function recordAssetOperation(options) {
  const { kind, ticker, amount, fee = 0, network, targetNetwork, targetTicker, received,
    name, from = 'crypto', to = null, meta = {}, requestId } = options;
  if (!supported.has(kind)) throw new Error('Неизвестный вид операции');
  const asset = info(ticker);
  const qty = baseUnits(amount, asset.precision);
  const fees = baseUnits(fee, asset.precision);
  if (!qty || !Number.isSafeInteger(qty + fees)) throw new Error('Проверьте сумму');
  if (network) assertNetwork(asset, network);
  if ((kind === 'external' || kind === 'bridge') && !network) throw new Error('Выберите сеть');
  if (['link', 'request'].includes(kind) && !(Date.parse(meta.expiresAt) > Date.now())) throw new Error('Проверьте срок действия');
  if (fees && !['external', 'exchange', 'bridge'].includes(kind)) throw new Error('Проверьте комиссию');

  return bankTransaction(draft => {
    const existing = requestId && draft.entries.find(entry => entry.requestId === requestId);
    if (existing) return existing;
    const entry = {
      id: crypto.randomUUID(), kind, name: String(name || asset.name), date: new Date().toISOString(),
      ticker, quantity: amount, fee, network, targetNetwork, targetTicker, received, meta: { ...meta }, requestId,
      from: kind === 'receive' || kind === 'request' ? null : from, to: kind === 'receive' ? 'crypto' : to,
      accountId: 'crypto', currency: ticker, status: 'completed',
      amount: signedCents(kind === 'receive' ? amount : kind === 'request' ? 0 : -amount), assetChanges: {}
    };
    const tracked = [...new Set([ticker, ...(targetTicker ? [targetTicker] : [])])];
    const before = tracked.map(symbol => totalUnits(networkUnits(draft, symbol)));
    if (kind === 'own') {
      changeOwn(draft, entry);
    } else if (kind === 'receive') {
      adjustToken(draft, ticker, qty, network);
    } else if (kind === 'request') {
      entry.status = 'active';
    } else if (kind === 'bridge') {
      assertNetwork(asset, targetNetwork);
      if (network === targetNetwork || fees >= qty) throw new Error('Проверьте сети и комиссию');
      adjustToken(draft, ticker, -qty, network);
      adjustToken(draft, ticker, qty - fees, targetNetwork);
      entry.received = (qty - fees) / 10 ** asset.precision;
    } else {
      adjustToken(draft, ticker, -(qty + fees), network);
      if (kind === 'exchange') {
        if (ticker === targetTicker) throw new Error('Выберите разные активы');
        const target = info(targetTicker);
        const credit = baseUnits(received, target.precision);
        if (!credit) throw new Error('Сумма обмена слишком мала');
        adjustToken(draft, targetTicker, credit, targetNetwork);
      } else if (kind === 'link') {
        entry.status = 'active';
      } else if (kind === 'stake') {
        draft.products.stakes.push({ ...meta, id: entry.id, ticker, amount, name: entry.name, date: entry.date });
      }
    }
    tracked.forEach((symbol, index) => {
      entry.assetChanges[symbol] = (totalUnits(networkUnits(draft, symbol)) - before[index]) / 10 ** info(symbol).precision;
    });
    draft.entries.unshift(entry);
    return entry;
  });
}

function closeLink(draft, entry, status) {
  const now = new Date().toISOString();
  entry.status = status;
  entry.resolvedAt = now;
  const isRefund = entry.kind === 'link' && ['expired', 'cancelled'].includes(status);
  if (!isRefund && !(entry.kind === 'request' && status === 'paid')) return;
  const units = baseUnits(entry.quantity, info(entry.ticker).precision);
  adjustToken(draft, entry.ticker, units);
  const restored = {
    id: crypto.randomUUID(), kind: 'receive', name: isRefund ? 'Возврат по ссылке' : 'Оплата по запросу',
    ticker: entry.ticker, quantity: entry.quantity, amount: signedCents(entry.quantity), currency: entry.ticker,
    fee: 0, to: 'crypto', accountId: 'crypto', date: now, status: 'completed',
    meta: { relatedId: entry.id }, assetChanges: { [entry.ticker]: entry.quantity }
  };
  draft.entries.unshift(restored);
}
export function resolvePaymentLink(id, action) {
  return bankTransaction(draft => {
    const entry = draft.entries.find(item => item.id === id && ['link','request'].includes(item.kind));
    if (!entry) throw new Error('Платёж не найден');
    if (entry.status !== 'active') return entry;
    if (Date.parse(entry.meta.expiresAt) <= Date.now()) {
      closeLink(draft, entry, 'expired');
      return entry;
    }
    const status = action === 'cancel' ? 'cancelled' : action === 'claim' && entry.kind === 'link' ? 'claimed'
      : action === 'pay' && entry.kind === 'request' ? 'paid' : null;
    if (!status) throw new Error('Действие недоступно');
    closeLink(draft, entry, status);
    return entry;
  });
}
export function installPaymentExpiry() {
  let timer;
  function refresh() {
    clearTimeout(timer);
    const active = bank.entries.filter(e => ['link','request'].includes(e.kind) && e.status === 'active');
    const expired = active.filter(e => Date.parse(e.meta.expiresAt) <= Date.now());
    if (expired.length) {
      bankTransaction(draft => {
        for (const item of expired) {
          const pending = draft.entries.find(e => e.id === item.id);
          if (pending?.status === 'active') closeLink(draft, pending, 'expired');
        }
      });
    } else if (active.length) {
      const deadline = Math.min(...active.map(e => Date.parse(e.meta.expiresAt)));
      timer = setTimeout(refresh, Math.min(2147483647, Math.max(0, deadline - Date.now())));
    }
  }
  document.addEventListener('garden:bankchange', refresh);
  window.addEventListener('focus', refresh);
  refresh();
}
export function redeemStake(id) {
  return bankTransaction(draft => {
    const index = draft.products.stakes.findIndex(product => product.id === id);
    if (index < 0) throw new Error('Позиция закрыта');
    const [position] = draft.products.stakes.splice(index, 1);
    adjustToken(draft, position.ticker, baseUnits(position.amount, info(position.ticker).precision));
    const entry = {
      id: crypto.randomUUID(), kind: 'receive', name: 'Возврат из стейкинга', status: 'completed',
      ticker: position.ticker, quantity: position.amount, fee: 0, amount: signedCents(position.amount),
      currency: position.ticker, accountId: 'crypto', to: 'crypto', date: new Date().toISOString(),
      meta: { relatedId: id }, assetChanges: { [position.ticker]: position.amount }
    };
    draft.entries.unshift(entry);
    return entry;
  });
}

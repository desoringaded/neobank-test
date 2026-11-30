import { getAssets } from './asset-data.js';
import { marketSnapshot } from './market-snapshot.js';
import { tokenIcon } from './token-icon.js';

const usd = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD' });
const decimal = (n, digits) => n.toLocaleString('ru-RU', { maximumFractionDigits: digits });
const signed = n => `${n < 0 ? '−' : n > 0 ? '+' : ''}${decimal(Math.abs(n), 2)} %`;
const market = marketSnapshot.map(stock => ({...stock}));
const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const exchangeDate = new Intl.DateTimeFormat('ru-RU', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
let nextRefresh = 0;

function sessionDate(asOf) {
  const match = /([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(asOf);
  const month = match ? monthNames.indexOf(match[1]) : -1;
  return month >= 0 ? exchangeDate.format(Date.UTC(+match[3], month, +match[2])) : 'Дата не указана';
}

async function updateMarket(panel) {
  if (Date.now() < nextRefresh) return;
  nextRefresh = Date.now() + 300_000;
  try {
    const response = await fetch('/api/market', { signal: AbortSignal.timeout(5500) });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
    const quotes = await response.json();
    for (const stock of market) {
      const quote = quotes.find(q => q.ticker === stock.ticker);
      if (quote?.price > 0 && quote.previous > 0 && typeof quote.asOf === 'string') {
        Object.assign(stock, { price: quote.price, previous: quote.previous, asOf: quote.asOf });
      }
    }
    if (panel.querySelector('.earnings')) panel.innerHTML = savingsPanel();
  } catch { /* The last dated snapshot is displayed when quotes are unavailable. */ }
}

function marketRow(stock) {
  const delta = stock.price - stock.previous;
  const sameDate = market.every(row => sessionDate(row.asOf) === sessionDate(stock.asOf));
  return `<li class="holding-row"><i class="stock-mark mark-${stock.brand}" aria-hidden="true">${stock.mark}</i>
    <span><b>${stock.name}</b><small>${stock.ticker}${sameDate ? '' : ' · ' + sessionDate(stock.asOf)}</small></span>
    <span class="holding-values"><b>${usd.format(stock.price)}</b><small class="${delta >= 0 ? 'gain' : 'loss'}">${delta >= 0 ? '+' : '−'}${usd.format(Math.abs(delta))} · ${signed(100 * delta / stock.previous)}</small></span></li>`;
}

function savingsPanel() {
  return `<div class="earnings"><span>Уже заработано</span><strong>+${usd.format(138.60)}</strong>
    <small><b>+${usd.format(24.50)}</b> за месяц</small>
    <svg aria-hidden="true" viewBox="0 0 124 55" class="earnings-chart"><defs><linearGradient id="income-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a6d78e" stop-opacity=".35"/><stop offset="1" stop-color="#a6d78e" stop-opacity="0"/></linearGradient></defs>
      <path d="M1 48C12 48 16 42 23 43S34 47 42 37 53 37 61 34 71 26 78 28 91 18 98 18 111 13 121 4V55H1Z" fill="url(#income-fill)"/>
      <path d="M1 48C12 48 16 42 23 43S34 47 42 37 53 37 61 34 71 26 78 28 91 18 98 18 111 13 121 4" fill="none" stroke="#b4db9f" stroke-width="2" stroke-linecap="round"/></svg></div>
    <div class="holdings-surface market-surface"><div class="holdings-heading"><h2>Акции и фонды</h2><span>За торговый день</span></div>
    <ul class="holdings-list">${market.map(marketRow).join('')}</ul><p class="market-caption">Nasdaq · ${market.every(stock => sessionDate(stock.asOf) === sessionDate(market[0].asOf)) ? sessionDate(market[0].asOf) : 'последняя доступная сессия'}</p></div>`;
}

function cryptoPanel() {
  const [tether, ...otherAssets] = getAssets();
  const rows = otherAssets.map(asset => {
    const { ticker, price, change, precision, balance } = asset;
    return `<li><button type="button" class="holding-row" data-bank="crypto/asset/${ticker}">${tokenIcon(ticker)}
      <span><b>${asset.name}</b><small>${decimal(price, price < 1 ? 5 : 2)} $ <em class="${change > 0 ? 'gain' : change < 0 ? 'loss' : ''}">${signed(change)}</em></small></span>
      <span class="holding-values"><b>${decimal(balance, precision)} ${ticker}</b><small>${usd.format(balance * price)}</small></span></button></li>`;
  });
  return `<div class="holdings-surface crypto-surface"><div class="holdings-heading"><h2>Мои активы</h2><span>За 24 часа</span></div>
    <button class="featured-token" type="button" data-bank="crypto/asset/${tether.ticker}">
      <span class="featured-token-heading">${tokenIcon(tether.ticker)}<span><b>Tether</b><small>${decimal(tether.price, 5)} $ · ${signed(tether.change)}</small></span>
        <svg aria-hidden="true"><use href="#back-chevron"/></svg></span>
      <strong>${decimal(tether.balance, tether.precision)} <em>${tether.ticker}</em></strong>
      <small>≈ ${usd.format(tether.balance * tether.price)}</small></button>
    <ul class="holdings-list crypto-holdings">${rows.join('')}</ul><p class="market-caption">Демонстрационные котировки</p></div>`;
}

export function renderAccountOverview(accountId, panel) {
  panel.hidden = accountId === 'main';
  panel.innerHTML = accountId === 'savings' ? savingsPanel() : accountId === 'crypto' ? cryptoPanel() : '';
  if (accountId === 'savings') void updateMarket(panel);
}

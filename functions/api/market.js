import { marketSnapshot } from '../../market-snapshot.js';

// Query only the four instruments displayed by the savings screen.
async function readQuote(stock) {
  const url = `https://api.nasdaq.com/api/quote/${stock.ticker}/info?assetclass=${stock.kind}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; GARDEN/1.0)' },
    cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 300, '400-599': 0 } },
    signal: AbortSignal.timeout(4200)
  });
  if (!response.ok) throw new Error('Quote unavailable');
  const { data } = await response.json();
  const quote = data?.primaryData;
  const number = value => Number(String(value).replace(/[$,]/g, ''));
  const price = number(quote?.lastSalePrice);
  const delta = number(quote?.netChange);
  if (data.symbol !== stock.ticker || !(price > 0) || !Number.isFinite(delta) || !(price - delta > 0) || !quote.lastTradeTimestamp) {
    throw new Error('Incomplete quote');
  }
  return { ticker: stock.ticker, price, previous: Math.round((price - delta) * 100) / 100, asOf: quote.lastTradeTimestamp };
}

export async function onRequestGet() {
  const quotes = await Promise.allSettled(marketSnapshot.map(readQuote));
  const updates = quotes.filter(quote => quote.status === 'fulfilled').map(quote => quote.value);
  return Response.json(updates, { status: updates.length ? 200 : 503, headers: { 'Cache-Control': updates.length ? 'public, max-age=300' : 'no-store' } });
}

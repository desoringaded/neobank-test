// Full-colour token marks share one coordinate system in lists and receipts.
const marks = {
  USDT: ['#159a88', '<path fill="#fff" fill-rule="evenodd" d="M22.8 7.7H9.2v3.2h5v2.05c-4.1.15-7.15 1.02-7.15 2.08s3.05 1.91 7.15 2.08v7.1h3.6v-7.1c4.1-.17 7.15-1.02 7.15-2.08s-3.05-1.93-7.15-2.08V10.9h5zm-6.8 8.5c-4.48 0-8.1-.68-8.1-1.52 0-.69 2.66-1.29 6.3-1.46v2.43q1.8.15 3.6 0v-2.43c3.64.17 6.3.77 6.3 1.46 0 .84-3.62 1.52-8.1 1.52z"/>'],
  BNB: ['#f2b82e','<path fill="#fff" d="m16 5 5.3 5.3-2.2 2.2L16 9.4l-3.1 3.1-2.2-2.2ZM7 13.3l2.7 2.7L7 18.7 4.3 16Zm9 0 2.7 2.7-2.7 2.7-2.7-2.7Zm9 0 2.7 2.7-2.7 2.7-2.7-2.7ZM10.7 21.7l2.2-2.2 3.1 3.1 3.1-3.1 2.2 2.2L16 27Z"/>'],
  GRAM: ['#329ded','<path fill="#fff" d="M8.2 9h15.6l3 5L16 25 5.2 14zm10 2.5-.9 2.7-2.5 1 2.5.9.9 2.7 1-2.7 2.4-.9-2.4-1z"/>'],
  SOL: ['#7b46b6','<path fill="#e2d5ff" d="M10.2 8h15.2L21.8 12H6.6Zm-3.6 6h15.2l3.6 4H10.2Zm3.6 6h15.2l-3.6 4H6.6Z"/>'],
  TRX: ['#dc2848','<path fill="none" stroke="white" stroke-width="1.35" stroke-linejoin="round" d="m6 7 17.5 3.1 3.1 3.3L13.5 26Zm0 0 12 7.7 5.5-4.6M18 14.7l8.6-1.3M18 14.7 13.5 26"/>'],
  BTC: ['#e49436','<path fill="#fff" d="m20.1 7.3.65-2.62-1.69-.42-.64 2.55-1.36-.32.64-2.57-1.68-.42-.65 2.62-3.36-.84-.45 1.8 1.23.3c.68.17.86.64.77 1.04l-2.26 9.04c-.08.3-.35.69-.88.55l-1.24-.31-.84 1.94 3.3.82-.67 2.68 1.69.42.66-2.64 1.36.34-.65 2.63 1.68.42.68-2.68c2.84.54 4.96.32 5.86-2.25.73-2.08-.04-3.31-1.55-4.11 1.18-.27 2.07-1.04 2.3-2.64.32-2.18-1.23-3.36-3.24-4.07Zm-3.12 1.98c1.17.29 3.62.68 3.16 2.52-.44 1.76-2.75 1.02-3.92.72zm-1.18 4.75c1.41.36 4.36.81 3.81 3.04-.53 2.11-3.31 1.22-4.71.87z" transform="translate(.1 1.1)"/>'],
  ETH: ['#687cc8','<path fill="#fff" d="M16 4 9 16l7 4.2L23 16Z"/><path fill="#b9c9ff" d="M16 4v16.2l7-4.2zm0 18-7-4.3L16 28l7-10.3z"/>'],
  TON: ['#318cbf','<path fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" d="M6.5 9.3h19L16 25Zm9.5 0V25"/>']
};

export function tokenIcon(ticker) {
  const [color, mark] = marks[ticker] ?? ['#555567', '<circle cx="16" cy="16" r="7" fill="none" stroke="#fff" stroke-width="2"/>'];
  return `<svg class="token-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><circle cx="16" cy="16" r="16" fill="${color}"/>${mark}</svg>`;
}

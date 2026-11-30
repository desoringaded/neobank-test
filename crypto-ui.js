import { tokenIcon } from './token-icon.js';

export const esc = text => String(text ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);
export const fmt = (number, max = 8) => Number(number).toLocaleString('ru-RU', { maximumFractionDigits: max });
export const usd = number => Number(number).toLocaleString('ru-RU', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

const symbols = {
  back: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  next: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  send: '<path d="M5 19 18.5 5.5M7 5.5h11.5V17"/>',
  receive: '<path d="M19 5 5.5 18.5M17 18.5H5.5V7"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20v-1.6a6.5 6.5 0 0 1 13 0V20M15.5 5a3.2 3.2 0 0 1 0 6.3M17.5 14a5.4 5.4 0 0 1 4 5.3"/>',
  own: '<path d="M3 8h17l-4-4M21 16H4l4 4"/>',
  link: '<path d="m10 13.5 4-4m-6 1-2.8 2.8a3.7 3.7 0 0 0 5.2 5.2l3.1-3.1m.4-3 3-3a3.7 3.7 0 0 0-5.2-5.2l-3.1 3.1"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M4.6 6 15 3.5a2 2 0 0 1 2.5 2M21 12h-5a2 2 0 0 0 0 4h5"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3m8 0h3a1 1 0 0 1 1 1v3m0 8v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3m3-4h10"/>',
  request: '<path d="M5.5 4h13v16l-3-1.6-3.5 1.6-3.5-1.6L5.5 20V4Zm3.5 5h6m-6 4h4"/>',
  bridge: '<circle cx="12" cy="4.5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="M12 7v5m-7 5v-2a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v2"/>',
  exchange: '<path d="M3.5 8h16l-4-4m5 12h-16l4 4"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2.5"/><path d="M6 17H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1"/>',
  share: '<path d="M12 15V3m-4 4 4-4 4 4M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m7.8 12.1 2.9 2.8 5.6-6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  more: '<circle cx="4.5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="19.5" cy="12" r=".9"/>',
  stake: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-8 9 8 4.5 8-4.5m-16 4 8 4.5 8-4.5"/>',
  repeat: '<path d="M4 11a8 8 0 0 1 14.8-4L21 10m0-5v5h-5M20 13a8 8 0 0 1-14.8 4L3 14m0 5v-5h5"/>',
  support: '<path d="M20 11.6a8 8 0 0 1-8 8c-1.5 0-2.9-.3-4.1-1l-4.9 1 1.3-4.3A8 8 0 1 1 20 11.6Z"/>',
  shield: '<path d="m12 3 8 3v5c0 5.5-4.5 8.5-8 10-3.5-1.5-8-4.5-8-10V6l8-3Z"/><path d="m8.6 11.8 2.2 2.2 4.8-5"/>',
  delete: '<path d="M8.2 5h12v14h-12l-6-7 6-7Zm3.2 4 5.2 6m0-6-5.2 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/>',
  pin: '<path d="M8 11a4 4 0 0 1 8 0v3a7 7 0 0 1-2 5M5 12v-1a7 7 0 0 1 14 0v3M5.5 16v-2m3 5a8 8 0 0 0 2.5-6v-2m2 8a10 10 0 0 0 2.4-6"/>'
};
export const glyph = name => '<svg aria-hidden="true" class="cx-glyph" viewBox="0 0 24 24">' + (symbols[name] || symbols.wallet) + '</svg>';
export const heading = (text, actionHTML = '') => '<div class="cx-title"><button type="button" class="cx-round cx-back" data-back aria-label="Назад">' + glyph('back') + '</button><h1 tabindex="-1">' + esc(text) + '</h1>' + actionHTML + '</div>';
export const line = (label, value) => '<div class="cx-line"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>';
export const primary = (label, attrs = 'type="submit"') => '<button class="cx-primary" ' + attrs + '>' + esc(label) + '</button>';

export const tokenMark = ticker => '<span class="cx-token" aria-hidden="true">' + tokenIcon(ticker) + '</span>';

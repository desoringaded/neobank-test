import { tokenIcon } from './token-icon.js';

const networkData = {
  TRON: { protocol: 'TRC-20', pattern: /^T[1-9A-HJ-NP-Za-km-z]{33}$/, hint: 'Адрес TRON начинается с T' },
  Ethereum: { protocol: 'ERC-20', pattern: /^0x[0-9a-f]{40}$/i, hint: 'Адрес начинается с 0x и содержит 42 символа' },
  Arbitrum: { protocol: 'Arbitrum One', pattern: /^0x[0-9a-f]{40}$/i, hint: 'Адрес начинается с 0x и содержит 42 символа' },
  Solana: { protocol: 'SPL', pattern: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, hint: 'Введите адрес кошелька Solana' },
  Bitcoin: { protocol: 'Bitcoin', pattern: /^(?:bc1[ac-hj-np-z02-9]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/i, hint: 'Введите адрес Bitcoin' },
  'BNB Smart Chain': { protocol: 'BEP-20', pattern: /^0x[0-9a-f]{40}$/i, hint: 'Адрес начинается с 0x и содержит 42 символа' },
  TON: { protocol: 'TON', pattern: /^(?:[EU]Q[\w-]{46}|0:[a-f0-9]{64})$/i, hint: 'Введите адрес кошелька TON' }
};
const networkTokens = { TRON:'TRX', Ethereum:'ETH', Bitcoin:'BTC', 'BNB Smart Chain':'BNB', TON:'TON' };
export function networkIcon(name) {
  const brand = name === 'Solana' ? 'solana' : name === 'Arbitrum' ? 'arbitrum' : '';
  const art = brand ? `<img src="assets/brands/${brand}.svg" alt="">` : tokenIcon(Object.hasOwn(networkTokens,name) ? networkTokens[name] : null);
  return `<span class="network-icon" aria-hidden="true">${art}</span>`;
}
const routes = {
  USDT: {TRON:1, Ethereum:4.8, Solana:.10, Arbitrum:.20}, BTC: {Bitcoin:.00004}, ETH: {Ethereum:.0012, Arbitrum:.00006},
  BNB: {'BNB Smart Chain':.00015}, GRAM: {TON:.1}, SOL: {Solana:.000005}, TRX: {TRON:1}, TON: {TON:.015}
};
export const networks = ticker => Object.keys(routes[ticker] || {});
export const networkFee = (ticker, name) => routes[ticker]?.[name] || 0;
export const slug = name => name.toLowerCase().replaceAll(' ', '-');
export const demoAddress = network => 'GARDEN-DEMO-' + slug(network).toUpperCase() + '-VAULT-01';
export const protocol = network => networkData[network]?.protocol || network;
export const addressHint = network => networkData[network]?.hint || 'Проверьте адрес';
export const isAddress = (address, network) => !!networkData[network] && (address === demoAddress(network) || address === demoAddress(network).replace('VAULT','SAVED') || networkData[network].pattern.test(address));
export const detectNetwork = (address, choices) => choices.find(network => isAddress(address,network));
let jsQR;
async function loadReader() {
  if (!jsQR) jsQR = new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'assets/crypto-qr/jsQR.js';
    script.onload = () => resolve(window.jsQR);
    script.onerror = () => { jsQR = null; script.remove(); reject(new Error('Не удалось загрузить сканер')); };
    document.head.append(script);
  });
  return jsQR;
}
export async function scanFile(file) {
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1500 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1,Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently:true });
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height);
    const read = await loadReader();
    const payload = read(pixels.data,canvas.width,canvas.height)?.data;
    if (!payload) throw new Error('QR-код не найден. Попробуйте другое фото.');
    return payload.replace(/^(?:bitcoin|ethereum|solana|tron|ton):(?:\/\/(?:transfer\/)?)?/i, '').split(/[?@]/)[0].trim();
  } finally { URL.revokeObjectURL(url); }
}

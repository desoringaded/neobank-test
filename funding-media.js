// Set entryClip for the amount screen, topup for a credited balance, and
// transfer for an outgoing payment. Each account can use different clips.
const scenes = {
  main: { poster: 'assets/operation-gradient.webp', entryClip: null, topup: null, transfer: null },
  savings: { poster: 'assets/scenes/savings.webp', entryClip: null, topup: null, transfer: null },
  crypto: { poster: 'assets/scenes/crypto.webp', entryClip: null, topup: null, transfer: null }
};

export function fundingBackdrop(account, kind = 'topup') {
  const scene = scenes[account] ?? scenes.main;
  const src = scene[kind];
  if (kind === 'entryClip' && !src) return '';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player = src && !reduce ? `<video muted autoplay playsinline preload="metadata" poster="${scene.poster}" src="${src}"></video>` : '';
  return `<div class="funding-backdrop" data-scene-account="${account}" data-scene-kind="${kind}" aria-hidden="true" style="--funding-poster:url('${scene.poster}')">${player}</div>`;
}

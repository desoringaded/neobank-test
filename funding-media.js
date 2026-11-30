const directory = 'assets/scenes/';
const file = (name, extension) => `${directory}${name}.${extension}`;

export const accountScenes = {
  main: { entrance: 'burgundy-entrance', idle: 'burgundy-idle', success: 'burgundy-success' },
  savings: { idle: 'green-terrarium-idle', success: 'green-terrarium-success' },
  crypto: { idle: 'blue-lotus-idle', success: 'blue-lotus-success' }
};

export const sceneVideo = name => file(name, 'mp4');
export const scenePoster = name => file(name, 'webp');

export function fundingBackdrop(account, kind = 'topup') {
  // The archive supplies completed operations and account idle clips.
  if (kind === 'entryClip') return '';
  const id = Object.hasOwn(accountScenes, account) ? account : 'main';
  const set = accountScenes[id];
  return `<div class="funding-backdrop" data-scene-account="${id}" data-scene-kind="${kind === 'transfer' ? 'transfer' : 'topup'}"
    aria-hidden="true" style="--funding-poster:url('${scenePoster(set.idle)}');--funding-still:url('${scenePoster(set.success)}')">
    <video muted playsinline preload="none" data-funding-src="${sceneVideo(set.success)}"></video></div>`;
}

// A success scene runs once. Keep its final frame pinned on screen with the
// confirmation and use the matching still when motion or decoding is unavailable.
export function installFundingMedia(screen) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mounted = new WeakSet();
  const paused = new WeakSet();
  const videos = () => screen.querySelectorAll('video[data-funding-src]');
  function syncMotion() {
    for (const video of videos()) {
      if (!mounted.has(video)) {
        mounted.add(video);
        video.addEventListener('playing', () => {
          function reveal() {
            if (video.isConnected && !reducedMotion.matches) {
              video.parentElement.dataset.fundingPlaying = '';
            }
          }
          if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(reveal);
          else reveal();
        });
        video.addEventListener('error', () => { video.parentElement.dataset.fundingUnavailable = ''; });
      }
      if (reducedMotion.matches || document.hidden) {
        if (!video.paused) { paused.add(video); video.pause(); }
        continue;
      }
      if (video.ended || video.error) continue;
      const loading = !video.hasAttribute('src');
      if (!loading && !paused.has(video)) continue;
      paused.delete(video);
      if (loading) video.src = video.dataset.fundingSrc;
      video.play().catch(error => {
        if (error.name !== 'AbortError') video.parentElement.dataset.fundingUnavailable = '';
      });
    }
  }
  new MutationObserver(syncMotion).observe(screen, { childList: true, subtree: true });
  reducedMotion.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', syncMotion);
  syncMotion();
}

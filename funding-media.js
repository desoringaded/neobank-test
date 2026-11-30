const directory = 'assets/scenes/';
const file = (name, extension) => `${directory}${name}.${extension}`;

export const accountScenes = {
  main: { entrance: 'burgundy-entrance', idle: 'burgundy-idle', success: 'burgundy-success', cueFrame:63 },
  savings: { idle: 'green-terrarium-idle', success: 'green-terrarium-success', cueFrame:53 },
  crypto: { idle: 'blue-lotus-idle', success: 'blue-lotus-success', cueFrame:83 }
};

export const sceneVideo = name => file(name, 'mp4');
export const scenePoster = name => file(name, 'webp');
const accountId = id => Object.hasOwn(accountScenes, id) ? id : 'main';

export function fundingBackdrop(account, kind = 'topup') {
  // The archive supplies completed operations and account idle clips.
  if (kind === 'entryClip') return '';
  const id = accountId(account);
  const set = accountScenes[id];
  return `<div class="funding-backdrop" data-scene-account="${id}" data-scene-kind="${kind === 'transfer' ? 'transfer' : 'topup'}"
    aria-hidden="true" style="--funding-poster:url('${scenePoster(set.idle)}');--funding-still:url('${scenePoster(set.success)}')">
    <video muted playsinline preload="none" data-funding-src="${sceneVideo(set.success)}"></video></div>`;
}

function particles() {
  const count = 18;
  return Array.from({ length:count }, (_, index) => {
    const angle = (-171 + 162 * index / (count - 1)) * Math.PI / 180;
    const radius = 72 + (index * 29 % 70);
    const x = Math.round(Math.cos(angle) * radius);
    const y = Math.round(Math.sin(angle) * radius);
    const rotation = (index % 2 ? 1 : -1) * (65 + index * 24);
    const delay = index * 13 % 100;
    return `<i style="--dx:${x}px;--dy:${y}px;--turn:${rotation}deg;--delay:${delay}ms"></i>`;
  }).join('');
}

export function successFeedback(account, { awaitClip, animate, celebrate } = {}) {
  const cue = animate ? awaitClip ? ' data-success-await' : ' data-success-reveal' : '';
  return `<div class="success-feedback" data-success-account="${accountId(account)}"${cue} aria-hidden="true">
    ${animate && celebrate ? '<div class="success-confetti">' + particles() + '</div>' : ''}
    <span class="success-icon"><svg viewBox="0 0 24 24"><use href="#check"/></svg></span>
  </div>`;
}

// A success scene runs once. Keep its final frame pinned on screen with the
// confirmation and use the matching still when motion or decoding is unavailable.
export function installFundingMedia(screen) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mounted = new WeakMap();
  const paused = new WeakSet();
  const videos = () => screen.querySelectorAll('video[data-funding-src]');
  function watch(video) {
    const backdrop = video.parentElement;
    const feedback = backdrop.parentElement.querySelector('[data-success-await]');
    // The clips share a 24 fps timebase. Trigger on the frame where the light starts changing.
    const cue = accountScenes[backdrop.dataset.sceneAccount].cueFrame / 24;
    let frameId, deadline;
    const waiting = () => video.isConnected && feedback?.hasAttribute('data-success-await');
    function reveal(animate) {
      clearTimeout(deadline);
      if (!waiting()) return;
      feedback.removeAttribute('data-success-await');
      if (animate && !reducedMotion.matches && !document.hidden) feedback.dataset.successReveal = '';
    }
    function unavailable() {
      if (!video.isConnected) return;
      backdrop.dataset.fundingUnavailable = '';
      reveal(true);
    }
    function frame(_, metadata) {
      frameId = undefined;
      if (!video.isConnected || reducedMotion.matches) return;
      backdrop.dataset.fundingPlaying = '';
      if (metadata.mediaTime + .005 >= cue) reveal(true);
      else if (waiting()) frameId = video.requestVideoFrameCallback(frame);
    }
    function playing() {
      if (video.requestVideoFrameCallback) {
        if (frameId == null) frameId = video.requestVideoFrameCallback(frame);
      } else {
        backdrop.dataset.fundingPlaying = '';
      }
    }
    if (!video.requestVideoFrameCallback && feedback) {
      video.addEventListener('timeupdate', () => {
        if (video.currentTime >= cue) reveal(true);
      });
    }
    video.addEventListener('playing', playing);
    video.addEventListener('error', unavailable);
    video.addEventListener('ended', () => reveal(true));
    return {
      unavailable,
      settle: () => reveal(false),
      watchPlayback() {
        clearTimeout(deadline);
        if (waiting()) deadline = setTimeout(() => {
          if (!document.hidden && !reducedMotion.matches) reveal(true);
        }, 7000);
      }
    };
  }
  function syncMotion() {
    for (const video of videos()) {
      if (!mounted.has(video)) mounted.set(video, watch(video));
      const state = mounted.get(video);
      if (reducedMotion.matches || document.hidden) {
        if (reducedMotion.matches) state.settle();
        if (!video.paused) { paused.add(video); video.pause(); }
        continue;
      }
      if (video.ended || video.error) continue;
      const loading = !video.hasAttribute('src');
      if (!loading && !paused.has(video)) continue;
      paused.delete(video);
      if (loading) video.src = video.dataset.fundingSrc;
      state.watchPlayback();
      video.play().catch(error => {
        if (error.name !== 'AbortError') state.unavailable();
      });
    }
  }
  new MutationObserver(syncMotion).observe(screen, { childList: true, subtree: true });
  reducedMotion.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', syncMotion);
  syncMotion();
}

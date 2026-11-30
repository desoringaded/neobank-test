import { accountScenes, scenePoster } from './funding-media.js';
import { createDisplacementFilter, lensOffset } from './lens.js';
import { installDockGlass } from './dock-glass.js';

const background = '#0b090f';
const sampleScale = .25;

function loadImage(src, onLoad) {
  const image = new Image();
  image.addEventListener('load', onLoad, { once: true });
  image.src = src;
  return image;
}

function rectInScreen(element, bounds, scale) {
  const rect = element.getBoundingClientRect();
  return {
    x: (rect.left - bounds.left) * scale, y: (rect.top - bounds.top) * scale,
    width: rect.width * scale, height: rect.height * scale
  };
}

function drawable(media) {
  return media?.tagName === 'VIDEO' ? media.readyState >= 2 : media?.naturalWidth > 0;
}

// Composite the same media the user sees, including the account crossfade and
// the outgoing clip during a dissolve. One small copy serves every lens.
function sceneSampler(screen, scene, onLoad) {
  const sample = document.createElement('canvas');
  const context = sample.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!context) return null;
  const idle = loadImage(scenePoster(accountScenes.main.idle), onLoad);
  const intro = loadImage(scenePoster(accountScenes.main.entrance), onLoad);
  const poster = scene.querySelector('.poster');
  const introPoster = scene.querySelector('.intro-poster');
  const mediaFrames = [...scene.querySelectorAll('.account-media')];
  const transition = scene.querySelector('.particle-swipe');
  let lastKey, pixels, version = 0;

  return (bounds, scale) => {
    const width = screen.clientWidth, height = screen.clientHeight;
    const sceneY = rectInScreen(scene, bounds, scale).y;
    const layers = [];
    function add(media, box, alpha = 1, cover = false, reflectTop = 0, frameBottom = null) {
      if (drawable(media) && box.width && box.x < width && box.x + box.width > 0) {
        layers.push({ media, box, alpha, cover, reflectTop, frameBottom });
      }
    }

    const current = scene.querySelector(':scope > .scene-current');
    if (scene.dataset.state !== 'static' && drawable(current)) {
      const previous = scene.querySelector(':scope > .scene-underlay');
      if (drawable(previous)) add(previous, rectInScreen(previous, bounds, scale), 1, true);
      add(current, rectInScreen(current, bounds, scale), previous ? Number(getComputedStyle(current).opacity) : 1, true);
    } else if (scene.dataset.state === 'static') {
      add(idle, rectInScreen(poster, bounds, scale), 1, true);
    } else {
      add(intro, rectInScreen(introPoster, bounds, scale), 1, true);
    }

    for (const frame of mediaFrames) {
      const alpha = Number(getComputedStyle(frame).opacity);
      if (alpha <= 0) continue;
      const frameBox = rectInScreen(frame, bounds, scale);
      const video = frame.querySelector('video[data-playing]');
      const image = frame.querySelector('img');
      const blend = video ? Number(getComputedStyle(video).opacity) : 0;
      const box = rectInScreen(image, bounds, scale);
      const reflected = Math.max(0, box.y - frameBox.y);
      if (blend < 1) add(image, box, alpha, false, reflected, frameBox.y + frameBox.height);
      if (blend > 0) add(video, box, alpha * blend, false, reflected, frameBox.y + frameBox.height);
    }
    if (transition && !transition.hidden) {
      layers.length = 0;
      layers.push({ media: transition, box: rectInScreen(transition, bounds, scale), alpha: 1, frameBottom: null });
    }
    if (!layers.length) return null;

    const fade = !['transfer','returning'].includes(screen.dataset.view);
    const key = [width, height, fade, Math.round(sceneY), ...layers.map(({media, box, alpha}) =>
      [media.currentSrc || media.src || media.dataset.frame, Math.floor((media.currentTime || 0) * 60),
        box.x.toFixed(1), box.y.toFixed(1), box.width.toFixed(1), box.height.toFixed(1), alpha].join(','))].join('|');
    if (key !== lastKey) {
      if (sample.width !== Math.ceil(width * sampleScale) || sample.height !== Math.ceil(height * sampleScale)) {
        sample.width = Math.ceil(width * sampleScale);
        sample.height = Math.ceil(height * sampleScale);
      }
      context.setTransform(sample.width / width, 0, 0, sample.height / height, 0, 0);
      context.imageSmoothingQuality = 'low';
      context.fillStyle = background;
      context.fillRect(0, 0, width, height);
      for (const {media, box, alpha, cover, reflectTop, frameBottom} of layers) {
        const mw = media.videoWidth || media.naturalWidth || media.width, mh = media.videoHeight || media.naturalHeight || media.height;
        const ratio = cover ? Math.max(box.width / mw, box.height / mh) : 1;
        const sw = cover ? box.width / ratio : mw, sh = cover ? box.height / ratio : mh;
        context.globalAlpha = alpha;
        if (frameBottom !== null && frameBottom > box.y + box.height) {
          context.fillStyle = '#030507';
          context.fillRect(box.x, box.y + box.height, box.width, frameBottom - box.y - box.height);
        }
        if (reflectTop > .5) {
          context.save();
          context.translate(0, box.y);
          context.scale(1, -1);
          context.drawImage(media, 0, 0, mw, Math.min(mh, reflectTop * mh / box.height), box.x, 0, box.width, reflectTop);
          context.restore();
        }
        context.drawImage(media, (mw-sw)/2, (mh-sh)/2, sw, sh, box.x, box.y, box.width, box.height);
      }
      context.globalAlpha = 1;
      if (fade) {
        const mask = context.createLinearGradient(0, sceneY + 565, 0, sceneY + 736);
        mask.addColorStop(0, 'rgba(11,9,15,0)');
        mask.addColorStop(1, background);
        context.fillStyle = mask;
        context.fillRect(0,0,width,height);
      }
      pixels = context.getImageData(0, 0, sample.width, sample.height).data;
      lastKey = key;
      version++;
    }
    return { pixels, width: sample.width, height: sample.height, sx: sample.width / width, sy: sample.height / height, version };
  };
}

function createLens(element, topOnly = false) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = topOnly ? 'sheet-lens' : 'action-lens';
  const context = canvas.getContext('2d', { alpha: topOnly });
  element.prepend(canvas);
  let raster, offsetsX, offsetsY, samples, shapeKey, drawnKey;

  return (box, frame) => {
    if (!context || box.width <= 0 || box.height <= 0) return;
    const w = element.clientWidth, h = element.clientHeight;
    if (!w || !h) return;
    // The source has one pixel per four CSS pixels. Half-resolution sheets
    // interpolate that source while keeping the 11px bevel well resolved.
    const density = topOnly ? .5 : 1;
    const key = [w,h,frame.sx,frame.sy].join(',');
    if (shapeKey !== key) {
      canvas.width = Math.max(1, Math.round(w * density));
      canvas.height = Math.max(1, Math.round(h * density));
      raster = context.createImageData(canvas.width, canvas.height);
      offsetsX = new Float32Array(canvas.width * canvas.height);
      offsetsY = new Float32Array(offsetsX.length);
      samples = [];
      const radius = topOnly ? parseFloat(getComputedStyle(element).borderTopLeftRadius) : Math.min(w,h)/2;
      for (let i = 0; i < offsetsX.length; i++) {
        const x = (i % canvas.width + .5) * w / canvas.width;
        const y = (Math.floor(i / canvas.width) + .5) * h / canvas.height;
        const [ox, oy, weight] = lensOffset(x, y, w, h, radius, topOnly);
        if (!weight) continue;
        samples.push(i);
        offsetsX[i] = (x + ox) / w;
        offsetsY[i] = (y + oy) / h;
        raster.data[i * 4 + 3] = Math.round(255 * weight);
      }
      shapeKey = key;
      drawnKey = null;
    }
    const geometry = [frame.version,box.x.toFixed(1),box.y.toFixed(1),box.width.toFixed(1),box.height.toFixed(1)].join(',');
    if (geometry === drawnKey) return;
    const x0 = box.x * frame.sx - .5, y0 = box.y * frame.sy - .5;
    const width = box.width * frame.sx, height = box.height * frame.sy;
    const src = frame.pixels, dst = raster.data, stride = 4 * frame.width;
    for (const i of samples) {
      const x = Math.max(0,Math.min(frame.width - 1.001, x0 + offsetsX[i] * width));
      const y = Math.max(0,Math.min(frame.height - 1.001, y0 + offsetsY[i] * height));
      const ix = Math.floor(x), iy = Math.floor(y);
      const at = iy * stride + 4 * ix;
      const u = x - ix, v = y - iy;
      for (let c = 0; c < 3; c++) {
        const a = at + c, b = a + stride;
        const upper = src[a] + (src[a + 4] - src[a]) * u;
        const lower = src[b] + (src[b + 4] - src[b]) * u;
        dst[4*i+c] = upper + (lower - upper) * v;
      }
    }
    context.putImageData(raster, 0, 0);
    if (!canvas.hasAttribute('data-ready')) canvas.dataset.ready = '';
    drawnKey = geometry;
  };
}

// Chromium can displace the actual composited backdrop. On engines without
// that capability only the curved rim is sampled; the entire centre stays clear.
function installSheetLens(material) {
  if (!window.chrome || !window.CSS?.supports('backdrop-filter', 'url("#garden-sheet")')) return false;
  const defs = document.querySelector('.definitions defs');
  const map = document.createElement('canvas');
  const ctx = map.getContext('2d');
  if (!ctx || !defs) return false;
  const scale = 96;
  let previousSize, generation = 0, previousId;
  function resize() {
    const w = material.clientWidth, h = material.clientHeight;
    if (!w || !h || previousSize === w + ',' + h) return;
    const style = getComputedStyle(material);
    const radius = parseFloat(style.borderTopLeftRadius);
    const frost = parseFloat(style.getPropertyValue('--sheet-frost'));
    map.width = Math.ceil(w / 2);
    map.height = Math.ceil(h / 2);
    const pixels = ctx.createImageData(map.width, map.height);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const [dx, dy] = lensOffset((x + .5) * w / map.width, (y + .5) * h / map.height, w, h, radius, true);
        const i = (y * map.width + x) * 4;
        pixels.data[i] = Math.round(255 * (.5 + dx / scale));
        pixels.data[i + 1] = Math.round(255 * (.5 + dy / scale));
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    const id = 'garden-sheet-' + (++generation);
    const filter = createDisplacementFilter(defs, id, map, scale, frost, w, h);
    material.style.setProperty('--sheet-optics', filter);
    if (previousId) document.getElementById(previousId)?.remove();
    previousId = id;
    previousSize = w + ',' + h;
  }
  new ResizeObserver(resize).observe(material);
  resize();
  return true;
}

export function installGlass(screen) {
  installDockGlass(screen);
  const scene = screen.querySelector('.scene'), overlay = screen.querySelector('.overlay');
  const sheet = overlay.querySelector('.sheet');
  const material = document.createElement('div');
  material.className = 'sheet-material';
  material.setAttribute('aria-hidden','true');
  sheet.before(material);
  const nativeSheet = installSheetLens(material);
  const sample = sceneSampler(screen, scene, schedule);
  if (!sample) return;
  const renderSheet = nativeSheet ? null : createLens(material, true);
  const orbs = [...screen.querySelectorAll('.dashboard .orb')].map(element => ({ element, draw: createLens(element) }));
  const videos = [...scene.querySelectorAll('video')];
  let request = 0, animateUntil = 0;
  function schedule() {
    if (!document.hidden && !request) request = requestAnimationFrame(render);
  }
  function followTransition() {
    animateUntil = Math.max(animateUntil, performance.now() + 1100);
    schedule();
  }
  function render(now) {
    request = 0;
    if (screen.classList.contains('bank-open') || overlay.classList.contains('qr-overlay') || (!overlay.hidden && nativeSheet)) return;
    const bounds = screen.getBoundingClientRect();
    if (!bounds.width) return;
    const scale = screen.clientWidth / bounds.width;
    const frame = sample(bounds, scale);
    if (frame) {
      if (!overlay.hidden) {
        renderSheet(rectInScreen(material, bounds, scale), frame);
      } else {
        for (const {element,draw} of orbs) {
          const box = rectInScreen(element, bounds, scale);
          if (box.y + box.height > 0 && box.y < screen.clientHeight && box.width > 0) draw(box, frame);
        }
      }
    }
    if (now < animateUntil || videos.some(video => !video.requestVideoFrameCallback && !video.paused && !video.ended)) schedule();
  }

  // Static accounts do no optical work at rest. Media, gestures and layout
  // changes share one repaint, and each canvas moves with its own control.
  for (const video of videos) {
    if (video.requestVideoFrameCallback) {
      const onFrame = () => { schedule(); video.requestVideoFrameCallback(onFrame); };
      video.requestVideoFrameCallback(onFrame);
    }
    video.addEventListener('playing', schedule);
  }
  new ResizeObserver(followTransition).observe(screen);
  new ResizeObserver(schedule).observe(sheet);
  const observer = new MutationObserver(schedule);
  observer.observe(screen, { attributes: true, attributeFilter: ['class','style','data-account','data-view'] });
  observer.observe(scene, { attributes: true, attributeFilter: ['class','style','data-playing','data-state'], subtree: true });
  observer.observe(overlay, { attributes: true, attributeFilter: ['class','hidden'] });
  screen.addEventListener('transitionrun', followTransition);
  screen.addEventListener('animationstart', followTransition);
  screen.addEventListener('scroll', schedule, true);
  screen.addEventListener('load', schedule, true);
  document.addEventListener('visibilitychange', schedule);
  followTransition();
}

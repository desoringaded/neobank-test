// The two stills come from the frames actually on screen. Under the travelling
// edge the next scene is fully visible; only the loose fragments lose opacity.
const canvas = () => document.createElement('canvas');

function image(src) {
  const element = new Image();
  element.src = src;
  return element;
}

function drawCover(ctx, media, x, y, width, height) {
  const mw = media.videoWidth || media.naturalWidth;
  const mh = media.videoHeight || media.naturalHeight;
  const scale = Math.max(width / mw, height / mh);
  const sw = width / scale, sh = height / scale;
  ctx.drawImage(media, (mw - sw) / 2, (mh - sh) / 2, sw, sh, x, y, width, height);
}

function capture(scene, id, density, intro, gradient) {
  const width = scene.clientWidth, height = scene.clientHeight;
  if (!width || !height) return null;
  const still = canvas();
  still.width = Math.round(width * density);
  still.height = Math.round(height * density);
  const ctx = still.getContext('2d', { alpha: false });
  if (!ctx) return null;
  ctx.scale(still.width / width, still.height / height);
  ctx.fillStyle = id === 'main' ? '#06080d' : '#030507';
  ctx.fillRect(0, 0, width, height);
  if (id !== 'main') {
    const frame = scene.querySelector(`[data-account-media="${id}"]`);
    const video = frame.querySelector('video[data-playing]');
    const media = video?.readyState >= 2 ? video : frame.querySelector('img');
    if (!(media.videoWidth || media.naturalWidth)) return null;
    const y = media.offsetTop, h = media.offsetHeight;
    if (y > 0) {
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(1, -1);
      drawCover(ctx, media, 0, 0, width, h);
      ctx.restore();
    }
    drawCover(ctx, media, 0, y, width, h);
    return still;
  }
  const current = scene.querySelector(':scope > .scene-current');
  if (current?.readyState >= 2 && scene.dataset.state !== 'static') {
    const previous = scene.querySelector(':scope > .scene-underlay');
    if (previous?.readyState >= 2) {
      drawCover(ctx, previous, 0, 0, width, height);
      ctx.globalAlpha = Number(getComputedStyle(current).opacity);
    }
    drawCover(ctx, current, 0, 0, width, height);
  } else if (scene.dataset.state === 'static') {
    const flower = scene.querySelector('.bloom img');
    if (!gradient.naturalWidth || !flower.naturalWidth) return null;
    ctx.drawImage(gradient, 0, 0, 402, 752);
    const box = flower.parentElement;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.offsetLeft, box.offsetTop, box.clientWidth, box.clientHeight);
    ctx.clip();
    ctx.drawImage(flower, box.offsetLeft + flower.offsetLeft, box.offsetTop + flower.offsetTop, flower.width, flower.height);
    ctx.restore();
  } else if (intro.naturalWidth) {
    drawCover(ctx, intro, 0, 0, width, height);
  } else return null;
  return still;
}

function makeDust(still, w, h, direction) {
  const palette = canvas();
  palette.width = Math.ceil(w / 4);
  palette.height = Math.ceil(h / 4);
  const ctx = palette.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(still, 0, 0, palette.width, palette.height);
  const rgb = ctx.getImageData(0, 0, palette.width, palette.height).data;
  const dots = [];
  let seed = 8911;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  for (let y = 0; y < h; y += 7) {
    for (let x = 0; x < w; x += 7) {
      const cx = x + random() * 7, cy = y + random() * 7;
      const px = Math.min(palette.width - 1, Math.floor(cx / 4));
      const py = Math.min(palette.height - 1, Math.floor(cy / 4));
      const at = (py * palette.width + px) * 4;
      dots.push({ x: cx, y: cy,
        // Activation is measured along the swipe axis, from the revealing edge.
        edge: (direction > 0 ? cx : w - cx) - ripple(cy) - (random() - .5) * 23,
        r: 1.4 + random() ** 1.8 * 4.7, life: 37 + random() * 81,
        drift: 12 + random() * 44, lift: (random() - .18) * 59,
        color: `rgb(${rgb[at]} ${rgb[at+1]} ${rgb[at+2]})`
      });
    }
  }
  return dots;
}

function ripple(y) {
  return 19 * Math.sin(y * .016) + 8 * Math.sin(y * .081 + 1.9) + 4 * Math.sin(y * .24);
}

export function installParticleSwipe(scene, pages, reducedMotion) {
  const surface = canvas();
  surface.className = 'particle-swipe';
  surface.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none';
  surface.hidden = true;
  surface.setAttribute('aria-hidden', 'true');
  scene.append(surface);
  const ctx = surface.getContext('2d', { alpha: false });
  const intro = image('assets/scenes/intro-poster.webp');
  const gradient = image('assets/gradient.png');
  let pair, resting = 0, last = 0, version = 0;

  function end(value) {
    pair = undefined;
    resting = value;
    surface.hidden = true;
  }

  function prepare(from, to) {
    if (from === to || !ctx || reducedMotion.matches) return;
    const width = scene.clientWidth, height = scene.clientHeight;
    const density = Math.max(1, Math.min(1.5, window.devicePixelRatio || 1));
    const still = value => capture(scene, pages[1 - value].id, density, intro, gradient);
    let outgoing;
    if (pair && !surface.hidden && from === last) {
      outgoing = canvas();
      outgoing.width = surface.width;
      outgoing.height = surface.height;
      outgoing.getContext('2d').drawImage(surface, 0, 0);
    } else outgoing = still(Math.round(from));
    const incoming = still(to);
    if (!outgoing || !incoming) return;
    surface.width = incoming.width;
    surface.height = incoming.height;
    const direction = Math.sign(to - from);
    pair = { from, to, outgoing, incoming, width, height, direction, dots: makeDust(outgoing, width, height, direction) };
  }

  function target(from, to) {
    // Continue the same reversible pattern when a finger releases or cancels.
    if (!pair || (to !== pair.to && to !== pair.from)) prepare(from, to);
  }

  function draw(value) {
    if (reducedMotion.matches || !ctx) { end(Math.round(value)); last = value; return; }
    if (pair && value === pair.from && surface.hidden) { last = value; return; }
    if (pair && (value === pair.to || value === pair.from) && Number.isInteger(value)) {
      end(value); last = value; return;
    }
    if (!pair && value === resting) { last = value; return; }
    if (!pair || (value - pair.from) * (value - pair.to) > 0) {
      if (Number.isInteger(value)) { end(value); last = value; return; }
      prepare(resting, value < resting ? Math.floor(value) : Math.ceil(value));
    }
    last = value;
    if (!pair) return;
    const { width, height, direction, dots, outgoing, incoming, from, to } = pair;
    const progress = (value - from) / (to - from);
    const front = -45 + progress * (width + 210);
    const screenX = u => direction > 0 ? u : width - u;
    ctx.setTransform(surface.width / width, 0, 0, surface.height / height, 0, 0);
    ctx.drawImage(incoming, 0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(screenX(width + 1), -1);
    for (let y = -1; y < height + 5; y += 4) ctx.lineTo(screenX(front + ripple(y)), y);
    ctx.lineTo(screenX(width + 1), height + 5);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(outgoing, 0, 0, width, height);
    // Pinholes open on the still-intact side just ahead of the front. Behind
    // it the same scattered seeds become shrinking flakes of the old frame.
    ctx.beginPath();
    for (const dot of dots) {
      const ahead = dot.edge - front;
      if (ahead < 0 || ahead >= 29 || dot.r < 3.8) continue;
      const radius = dot.r * (1 - ahead / 29);
      ctx.moveTo(dot.x + radius, dot.y);
      ctx.arc(dot.x, dot.y, radius, 0, 2 * Math.PI);
    }
    ctx.clip();
    ctx.drawImage(incoming, 0, 0, width, height);
    ctx.restore();
    for (const dot of dots) {
      const age = (front - dot.edge) / dot.life;
      if (age <= -.16 || age >= 1) continue;
      const elapsed = Math.max(0, age);
      const radius = dot.r * (1 - elapsed ** 1.25);
      ctx.fillStyle = dot.color;
      ctx.globalAlpha = Math.min(1, (1 - elapsed) * 2.8);
      ctx.beginPath();
      ctx.arc(dot.x - direction * dot.drift * elapsed, dot.y - dot.lift * elapsed * elapsed, radius, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    surface.dataset.frame = String(++version);
    surface.hidden = false;
  }
  return { target, draw };
}

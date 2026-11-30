// Sample one shared copy of the live scene, including the same dissolve as
// the players. Downsampling and interpolating the copy softens only the glass.
export function installGlass(screen) {
  const scene = screen.querySelector('.scene');
  const dashboard = screen.querySelector('.dashboard');
  const lenses = [...dashboard.querySelectorAll('.glass:not(.dock)')].map(element => ({
    element, control: element.closest('.actions button') || element
  }));
  const canvas = document.createElement('canvas');
  canvas.className = 'glass-optics';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = screen.clientWidth;
  canvas.height = screen.clientHeight;
  const context = canvas.getContext('2d');
  const sample = document.createElement('canvas');
  sample.width = Math.ceil(canvas.width / 4);
  sample.height = Math.ceil(canvas.height / 4);
  const sampleContext = sample.getContext('2d', { willReadFrequently: true });
  if (!context || !sampleContext) return;
  sampleContext.imageSmoothingQuality = 'high';
  context.imageSmoothingQuality = 'high';
  scene.after(canvas);

  let lastFrame;
  let lastVideo;
  let lastBlend;
  let request;
  let framePixels;

  function lensPixels({ x, y, width, height }) {
    const left = Math.floor(x);
    const top = Math.floor(y);
    const pixels = context.createImageData(Math.ceil(x + width) - left, Math.ceil(y + height) - top);
    const xSamples = new Float32Array(pixels.width * pixels.height);
    const ySamples = new Float32Array(xSamples.length);
    const mask = new Uint8Array(xSamples.length);
    const centerX = x + width / 2;
    const centerY = y + height / 2;
    const radius = height / 2;
    const flat = Math.max(0, width / 2 - radius);

    for (let row = 0; row < pixels.height; row++) {
      for (let column = 0; column < pixels.width; column++) {
        const px = left + column + .5;
        const py = top + row + .5;
        const dx = px - centerX;
        const dy = py - centerY;
        const nx = dx - Math.max(-flat, Math.min(flat, dx));
        const length = Math.hypot(nx, dy);
        const edge = radius - length;
        if (edge < -.5) continue;

        const rim = 1 - Math.min(1, Math.max(0, edge / 11));
        const bend = 9 * rim * rim / Math.max(length, .001);
        const sceneX = (px - nx * bend - dx * .06) * sample.width / canvas.width - .5;
        const sceneY = (py - dy * bend - dy * .06) * sample.height / canvas.height - .5;
        const at = row * pixels.width + column;
        xSamples[at] = Math.max(0, Math.min(sample.width - 1.01, sceneX));
        ySamples[at] = Math.max(0, Math.min(sample.height - 1.01, sceneY));
        mask[at] = Math.min(255, Math.round(255 * (edge + .5)));
      }
    }
    return { left, top, pixels, xSamples, ySamples, mask };
  }

  function drawLens(lens, geometry, opacity) {
    const key = Object.values(geometry).map(n => Math.round(n * 10)).join(':');
    if (lens.key !== key) {
      lens.key = key;
      lens.raster = lensPixels(geometry);
    }
    const { pixels, xSamples, ySamples, mask, left, top } = lens.raster;
    const rowStride = sample.width * 4;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      const x = xSamples[i], y = ySamples[i];
      const column = Math.floor(x), row = Math.floor(y);
      const u = x - column, v = y - row;
      const first = row * rowStride + column * 4;
      for (let channel = 0; channel < 3; channel++) {
        const a = first + channel;
        const upper = framePixels[a] + (framePixels[a + 4] - framePixels[a]) * u;
        const b = a + rowStride;
        const lower = framePixels[b] + (framePixels[b + 4] - framePixels[b]) * u;
        pixels.data[4 * i + channel] = upper + (lower - upper) * v;
      }
      pixels.data[4 * i + 3] = mask[i] * opacity;
    }
    context.putImageData(pixels, left, top);
  }

  function render() {
    request = requestAnimationFrame(render);
    context.clearRect(0, 0, canvas.width, canvas.height);
    const current = scene.querySelector('.scene-current');
    const dashboardOpacity = Number(getComputedStyle(dashboard).opacity);
    if (screen.classList.contains('bank-open') || screen.classList.contains('home-scrolled') || !current || current.readyState < 2 || dashboardOpacity < .002) {
      delete screen.dataset.optics;
      return;
    }

    const previous = scene.querySelector('.scene-underlay');
    const blend = previous ? Number(getComputedStyle(current).opacity) : 1;
    const frame = Math.floor(current.currentTime * 30);
    if (current !== lastVideo || frame !== lastFrame || blend !== lastBlend) {
      try {
        sampleContext.globalAlpha = 1;
        if (previous) {
          sampleContext.drawImage(previous, 0, 0, sample.width, sample.height);
          sampleContext.globalAlpha = blend;
        }
        sampleContext.drawImage(current, 0, 0, sample.width, sample.height);
        framePixels = sampleContext.getImageData(0, 0, sample.width, sample.height).data;
      } catch {
        cancelAnimationFrame(request);
        canvas.remove();
        delete screen.dataset.optics;
        return;
      }
      lastVideo = current;
      lastFrame = frame;
      lastBlend = blend;
    }

    if (screen.dataset.optics !== 'live') screen.dataset.optics = 'live';
    const bounds = screen.getBoundingClientRect();
    const sx = canvas.width / bounds.width;
    const sy = canvas.height / bounds.height;
    for (const lens of lenses) {
      const { element, control } = lens;
      if (!element.getClientRects().length) continue;
      const opacity = Number(getComputedStyle(control).opacity) * dashboardOpacity;
      if (opacity < .002) continue;
      const rect = element.getBoundingClientRect();
      drawLens(lens, {
        x: (rect.left - bounds.left) * sx,
        y: (rect.top - bounds.top) * sy,
        width: rect.width * sx,
        height: rect.height * sy
      }, opacity);
    }
  }

  request = requestAnimationFrame(render);
}

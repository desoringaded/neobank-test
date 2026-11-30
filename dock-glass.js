import { createDisplacementFilter, lensOffset } from './lens.js';

const displacementScale = 64;

// The rounded band bends the live list. The flat centre only diffuses it.
function rimAt(x, y, width, height) {
  const radius = height / 2;
  const capX = Math.max(radius, Math.min(width - radius, x));
  const depth = radius - Math.hypot(x - capX, y - radius);
  if (depth < 0) return 0;
  const edge = Math.min(1, Math.max(0, (13 - depth) / 5));
  return edge * edge * (3 - 2 * edge);
}

function makeOptics(defs, dock, tab, key) {
  const width = dock.offsetWidth, height = dock.offsetHeight;
  const tabX = tab.offsetLeft, tabY = tab.offsetTop;
  const tabWidth = tab.offsetWidth, tabHeight = tab.offsetHeight;
  const radius = tabHeight / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const map = ctx.createImageData(width, height);
  const mask = ctx.createImageData(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let px = x + .5, py = y + .5;
      const tx = px - tabX, ty = py - tabY;
      const tabEdge = rimAt(tx, ty, tabWidth, tabHeight);
      if (tabEdge) {
        const [dx, dy] = lensOffset(tx, ty, tabWidth, tabHeight, radius);
        px += tabEdge * dx;
        py += tabEdge * dy;
      }
      const dockEdge = rimAt(x + .5, y + .5, width, height);
      const [dx, dy] = lensOffset(px, py, width, height, height / 2);
      const i = (y * width + x) * 4;
      map.data[i] = Math.round(255 * (.5 + (px + dockEdge * dx - x - .5) / displacementScale));
      map.data[i + 1] = Math.round(255 * (.5 + (py + dockEdge * dy - y - .5) / displacementScale));
      map.data[i + 3] = 255;
      mask.data[i + 3] = 255 * Math.max(dockEdge, tabEdge);
    }
  }
  ctx.putImageData(map, 0, 0);
  const frost = parseFloat(getComputedStyle(dock).getPropertyValue('--dock-frost'));
  const filter = createDisplacementFilter(defs, 'garden-dock-' + key, canvas, displacementScale, frost);
  ctx.putImageData(mask, 0, 0);
  return { filter, bevel: 'url("' + canvas.toDataURL() + '")' };
}

// WebKit supports an SVG filter on an element, but an SVG URL used as a
// backdrop-filter is unreliable there. Project just the scrolling list under
// the capsule. The source nodes and their event handlers stay in their page.
function projectList(screen, dock) {
  const page = dock.closest('.bank-page');
  const scroller = page ? page.querySelector('.bank-scroll') : screen.querySelector('.home-scroll');
  const source = page ? scroller : scroller.querySelector('.home-feed');
  const crop = document.createElement('div');
  crop.className = 'dock-glass-crop';
  crop.inert = true;
  crop.setAttribute('aria-hidden', 'true');
  const projection = document.createElement('div');
  projection.className = 'dock-glass-projection';
  crop.append(projection);
  dock.prepend(crop);
  const shadow = projection.attachShadow({ mode: 'closed' });
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    shadow.append(link.cloneNode());
  }
  const style = document.createElement('style');
  style.textContent = `
    :host { color:white; }
    *, *::before, *::after { animation:none !important; transition:none !important; }
    .sample { position:absolute; left:0; top:0; transform-origin:0 0; pointer-events:none; }
    .sample.bank-page { inset:auto; overflow:hidden; backdrop-filter:none; -webkit-backdrop-filter:none; }
    .sample .bank-scroll { scrollbar-width:none; }
    .sample .bank-scroll::-webkit-scrollbar { display:none; }
  `;
  shadow.append(style);
  const layer = document.createElement('div');
  layer.className = page ? 'sample bank-page' : 'sample';
  shadow.append(layer);
  let copy, raf = 0, dirty = true;
  function update() {
    raf = 0;
    const dockBounds = dock.getBoundingClientRect();
    if (!dockBounds.width || !dock.isConnected) return;
    const density = dockBounds.width / dock.offsetWidth;
    const bounds = (page || source).getBoundingClientRect();
    // The home scene fades out above the dock. A transparent view at rest
    // also leaves horizontal account swipes entirely compositor-driven.
    crop.hidden = !page && (bounds.top >= dockBounds.bottom || bounds.bottom <= dockBounds.top);
    if (crop.hidden) return;
    if (dirty) {
      copy = source.cloneNode(true);
      if (page) copy.style.paddingBottom = getComputedStyle(source).paddingBottom;
      layer.replaceChildren(copy);
      dirty = false;
    }
    layer.style.width = (bounds.width / density) + 'px';
    if (page) layer.style.height = (bounds.height / density) + 'px';
    projection.style.backgroundColor = getComputedStyle(screen).backgroundColor;
    layer.style.transform = 'translate(' + (bounds.left - dockBounds.left) / density + 'px,' +
      (bounds.top - dockBounds.top) / density + 'px)';
    if (page) copy.scrollTop = scroller.scrollTop;
  }
  function schedule() {
    if (!raf) raf = requestAnimationFrame(update);
  }
  const changes = new MutationObserver(() => { dirty = true; schedule(); });
  changes.observe(source, { childList:true, subtree:true, characterData:true });
  scroller.addEventListener('scroll', schedule, { passive:true });
  const resize = new ResizeObserver(schedule);
  resize.observe(dock);
  resize.observe(source);
  dock.addEventListener('animationend', schedule);
  schedule();
  return () => {
    changes.disconnect();
    resize.disconnect();
    scroller.removeEventListener('scroll', schedule);
    dock.removeEventListener('animationend', schedule);
    cancelAnimationFrame(raf);
    crop.remove();
  };
}

export function installDockGlass(screen) {
  const defs = document.querySelector('.definitions defs');
  const page = screen.querySelector('.bank-page');
  const homeDock = screen.querySelector('.dashboard .dock');
  const nativeBackdrop = Boolean(window.chrome) && window.CSS?.supports('backdrop-filter', 'url("#garden-dock")');
  const cached = new Map();
  let current, dispose;
  function select() {
    const dock = page.hidden ? homeDock : page.querySelector('.bank-dock');
    if (dock !== current) {
      dispose?.();
      current = dock;
      dispose = undefined;
    }
    // History uses a direct backdrop blur on its capsule so the live list
    // is diffused across the whole surface, including its flat centre.
    if (!dock || dock.closest('.bank-history')) return;
    const tab = dock.querySelector('button[aria-current]');
    if (!tab || !dock.offsetWidth || !tab.offsetWidth) return;
    const key = [dock.offsetWidth, dock.offsetHeight, tab.offsetLeft, tab.offsetTop, tab.offsetWidth, tab.offsetHeight].join('-');
    if (!cached.has(key)) cached.set(key, makeOptics(defs, dock, tab, key));
    const optics = cached.get(key);
    if (!optics) return;
    dock.style.setProperty('--dock-lens', optics.filter);
    dock.style.setProperty('--dock-bevel', optics.bevel);
    if (nativeBackdrop) dock.dataset.dockGlass = 'backdrop';
    else if (!dispose) {
      dock.dataset.dockGlass = 'projection';
      dispose = projectList(screen, dock);
    }
  }
  // Bank routes replace the dock along with the scroll view. No observer
  // watches the account-shift CSS variable during a horizontal gesture.
  new MutationObserver(select).observe(page, { childList:true, attributes:true, attributeFilter:['hidden'] });
  new ResizeObserver(select).observe(screen);
  select();
}

import { lensOffset } from './lens.js';

const SVG = 'http://www.w3.org/2000/svg';
const displacementScale = 64;

function makeFilter(defs, dock, tab, key) {
  const width = dock.offsetWidth, height = dock.offsetHeight;
  const tabX = tab.offsetLeft, tabY = tab.offsetTop;
  const tabWidth = tab.offsetWidth, tabHeight = tab.offsetHeight;
  const radius = tabHeight / 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const map = ctx.createImageData(width, height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let px = x + .5, py = y + .5;
      const tx = px - tabX, ty = py - tabY;
      const capX = Math.max(radius, Math.min(tabWidth - radius, tx));
      if (Math.hypot(tx - capX, ty - radius) <= radius) {
        const [dx, dy] = lensOffset(tx, ty, tabWidth, tabHeight, radius);
        px += dx;
        py += dy;
      }
      const [dx, dy] = lensOffset(px, py, width, height, height / 2);
      const i = (y * width + x) * 4;
      map.data[i] = Math.round(255 * (.5 + (px + dx - x - .5) / displacementScale));
      map.data[i + 1] = Math.round(255 * (.5 + (py + dy - y - .5) / displacementScale));
      map.data[i + 3] = 255;
    }
  }
  ctx.putImageData(map, 0, 0);
  const filter = document.createElementNS(SVG, 'filter');
  filter.id = 'garden-dock-' + key;
  // One pass bends the backdrop through both the tab and the capsule. Labels
  // and button icons are siblings and therefore never pass through the filter.
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  filter.setAttribute('width', '100%');
  filter.setAttribute('height', '100%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  filter.innerHTML = `<feImage width="100%" height="100%" preserveAspectRatio="none" result="surface"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="1.35" edgeMode="duplicate" result="backdrop"/>
    <feDisplacementMap in="backdrop" in2="surface" scale="${displacementScale}" xChannelSelector="R" yChannelSelector="G"/>`;
  const url = canvas.toDataURL();
  const mapNode = filter.firstElementChild;
  mapNode.setAttribute('href', url);
  mapNode.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
  defs.append(filter);
  return 'url("#' + filter.id + '")';
}

// WebKit supports an SVG filter on an element, but an SVG URL used as a
// backdrop-filter is unreliable there. Project just the scrolling list under
// the capsule. The source nodes and their event handlers stay in their page.
function projectList(screen, dock) {
  const page = dock.closest('.bank-page');
  const scroller = page ? page.querySelector('.bank-scroll') : screen.querySelector('.home-scroll');
  const source = page ? scroller : scroller.querySelector('.home-ledger');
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
    if (!dock) return;
    const tab = dock.querySelector('button[aria-current]');
    if (!tab || !dock.offsetWidth || !tab.offsetWidth) return;
    const key = [dock.offsetWidth, dock.offsetHeight, tab.offsetLeft, tab.offsetTop, tab.offsetWidth, tab.offsetHeight].join('-');
    if (!cached.has(key)) cached.set(key, makeFilter(defs, dock, tab, key));
    const filter = cached.get(key);
    if (!filter) return;
    dock.style.setProperty('--dock-lens', filter);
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

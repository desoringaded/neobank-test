const sections = ['', 'products', 'history'];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const easeOut = 'cubic-bezier(.22, 1, .36, 1)';
const targets = {
  '': '.home-content > header > *, .actions > button, .offer, .account-overview > *, .ledger-title, .home-ledger > :last-child > *',
  products: '.prd > :not(.prd-group), .prd-group > *',
  history: ':scope > h1, .history-tabs, .history-dates, .history-feed > *'
};

function visibleParts(scroll, section) {
  const { top, bottom } = scroll.getBoundingClientRect();
  return Array.from(scroll.querySelectorAll(targets[section])).flatMap((element, index) => {
    const rect = element.getBoundingClientRect();
    return rect.width && rect.height && rect.bottom > top && rect.top < bottom ? [{ element, index }] : [];
  });
}

function spread(index, direction, distance) {
  const x = direction * distance + (index % 3 - 1) * 22;
  const y = (index % 2 ? 1 : -1) * (8 + index % 4 * 4);
  return `${x}px ${y}px`;
}

function currentParts(scroll, section) {
  return visibleParts(scroll, section).map(({ element, index }) => {
    const { opacity, translate } = getComputedStyle(element);
    return { index, opacity, translate };
  });
}

export function installSectionMotion(screen, dashboard, page, home) {
  const scroller = section => section ? page.querySelector(':scope > .bank-scroll') : home;
  let active;

  function finish(state) {
    if (active !== state) return;
    active = null;
    state.ghost.remove();
    state.host.removeAttribute('data-section-motion');
    state.host.style.removeProperty('--section-next-background');
    for (const animation of state.animations) animation.cancel();
  }

  function capture(from, to) {
    const previous = active;
    const direction = sections.indexOf(to) - sections.indexOf(from);
    let source = direction && sections.includes(from) && sections.includes(to) && scroller(from);
    if (reducedMotion.matches || !source?.animate || screen.querySelector('.overlay:not([hidden])')) {
      if (previous) finish(previous);
      return;
    }

    let section = from;
    let parts = currentParts(source, section);
    let surface = from && getComputedStyle(page, from === 'history' || page.hasAttribute('data-section-motion') ? '::before' : null);
    // On a second tap before the next page has appeared, continue moving the
    // elements that are actually on screen instead of capturing a blank page.
    if (previous?.outgoing.isConnected && !parts.some(part => Number(part.opacity) > .12)) {
      source = previous.outgoing;
      section = previous.from;
      parts = currentParts(source, section);
      surface = previous.shade && getComputedStyle(previous.shade);
    }

    const copy = source.cloneNode(true);
    const copies = copy.querySelectorAll(targets[section]);
    const departing = parts.map(({ index, opacity, translate }) => ({ element:copies[index], opacity, translate }));
    const style = getComputedStyle(source);
    Object.assign(copy.style, {
      top:`${source.offsetTop}px`, left:`${source.offsetLeft}px`, width:`${source.offsetWidth}px`, height:`${source.offsetHeight}px`,
      padding:style.padding, maskImage:style.maskImage, webkitMaskImage:style.webkitMaskImage
    });
    // The outgoing view is only a visual layer. Keep its IDs out of the live document.
    for (const element of copy.querySelectorAll('[id]')) element.removeAttribute('id');
    const backdrop = surface && { background:surface.background, opacity:surface.opacity, blur:surface.backdropFilter };
    const scrollTop = source.scrollTop;
    if (previous) finish(previous);
    return { copy, from:section, departing, direction:Math.sign(direction), scrollTop, backdrop };
  }

  function play(snapshot, section) {
    if (!snapshot) return;
    const next = scroller(section);
    if (!next) return;
    const host = section ? page : dashboard;
    const ghost = document.createElement('div');
    ghost.className = 'section-motion-ghost';
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.append(snapshot.copy);
    if (section === 'products') host.style.setProperty('--section-next-background', getComputedStyle(host).background);
    host.append(ghost);
    host.dataset.sectionMotion = section || 'home';
    (section ? next : home.querySelector('.home-ledger'))?.classList.add('section-motion-entered');
    snapshot.copy.scrollTop = snapshot.scrollTop;

    const state = { ghost, host, outgoing:snapshot.copy, from:snapshot.from, animations:[] };
    active = state;
    if (snapshot.backdrop) {
      const shade = document.createElement('div');
      shade.className = 'section-motion-background';
      shade.style.background = snapshot.backdrop.background;
      shade.style.backdropFilter = snapshot.backdrop.blur;
      shade.style.webkitBackdropFilter = snapshot.backdrop.blur;
      ghost.prepend(shade);
      state.shade = shade;
      state.animations.push(shade.animate([
        { opacity:snapshot.backdrop.opacity }, { opacity:0 }
      ], { duration:244, easing:'ease-out', fill:'both' }));
    }
    snapshot.departing.forEach(({ element, opacity, translate }, index) => {
      state.animations.push(element.animate([
        { opacity, translate:translate === 'none' ? '0px 0px' : translate },
        { opacity:0, translate:spread(index, -snapshot.direction, 48) }
      ], { duration:224, delay:Math.min(index, 6) * 11, easing:'ease-in', fill:'both' }));
    });
    visibleParts(next, section).forEach(({ element }, index) => {
      state.animations.push(element.animate([
        { opacity:0, translate:spread(index, snapshot.direction, 44) },
        { opacity:1, translate:'0px 0px' }
      ], { duration:324, delay:66 + Math.min(index, 7) * 16, easing:easeOut, fill:'backwards' }));
    });
    Promise.allSettled(state.animations.map(animation => animation.finished)).then(() => finish(state));
  }

  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && active) finish(active);
  });
  return { capture, play };
}

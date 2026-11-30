const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const easing = 'cubic-bezier(.22, 1, .36, 1)';

export function enterContent(element, direction = 1) {
  if (!element?.animate || reducedMotion.matches) return;
  element.animate([
    { opacity: .42, translate: `${direction * 8}px 4px` },
    { opacity: 1, translate: '0 0' }
  ], { duration: 260, easing });
}

// Move rows that survive a filter from their old positions to their new ones.
export function updateRows(container, selector, render) {
  if (!container || reducedMotion.matches) return render();
  const key = row => row.dataset.bank || row.dataset.payRecipient || row.dataset.value || row.textContent;
  const positions = new Map(Array.from(container.querySelectorAll(selector), row => [key(row), row.getBoundingClientRect()]));
  render();
  for (const row of container.querySelectorAll(selector)) {
    if (!row.animate) continue;
    const before = positions.get(key(row));
    const after = row.getBoundingClientRect();
    const scale = row.offsetWidth ? after.width / row.offsetWidth : 1;
    if (!before || !scale) { enterContent(row); continue; }
    const delta = (before.top - after.top) / scale;
    if (Math.abs(delta) > 1) row.animate([{ translate:`0 ${delta}px` }, { translate:'0 0' }], { duration:310, easing });
  }
}

export function exitSheet(element) {
  if (!element?.animate || reducedMotion.matches) return null;
  return element.animate([
    { opacity:1, translate:'0 0' }, { opacity:0, translate:'0 35px' }
  ], { duration:210, easing, fill:'forwards' });
}

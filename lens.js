// Offset in CSS pixels from a point on the glass to the point visible behind it.
// The original Garden action buttons use an 11px bevel with a 9px bend and
// 6% magnification. For a sheet the two bottom corners meet the screen edge.
export function lensOffset(x, y, width, height, radius, topOnly = false) {
  const dx = x - width / 2;
  const dy = y - height / 2;
  const qx = Math.abs(dx) - (width / 2 - radius);
  const qy = topOnly ? radius - y : Math.abs(dy) - (height / 2 - radius);
  const edgeX = Math.max(qx, 0);
  const edgeY = Math.max(qy, 0);
  const length = Math.hypot(edgeX, edgeY);
  const distance = radius - length - Math.min(Math.max(qx, qy), 0);
  const rim = 1 - Math.min(1, Math.max(0, distance / 11));
  const bend = 9 * rim * rim / Math.max(length, .001);
  // A broad pane is flat through the middle. Ease the magnification back
  // to the original scene within the rounded band around its perimeter.
  const edge = topOnly ? 1 - Math.min(1, Math.max(0, distance / 27)) : 1;
  const weight = edge * edge * (3 - 2 * edge);
  return [
    -Math.sign(dx) * edgeX * bend - dx * .06 * weight,
    -(topOnly ? -1 : Math.sign(dy)) * edgeY * bend - dy * .06 * weight,
    weight
  ];
}

// Filter the live backdrop before any labels are painted. Red and green in
// the displacement map encode the horizontal and vertical sample offsets.
export function createDisplacementFilter(defs, id, mapCanvas, scale, blur, width = mapCanvas.width, height = mapCanvas.height) {
  const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
  filter.id = id;
  filter.setAttribute('filterUnits', 'userSpaceOnUse');
  filter.setAttribute('x', '0');
  filter.setAttribute('y', '0');
  filter.setAttribute('width', width);
  filter.setAttribute('height', height);
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  filter.innerHTML = `<feImage x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="surface"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" edgeMode="duplicate" result="backdrop"/>
    <feDisplacementMap in="backdrop" in2="surface" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/>`;
  const url = mapCanvas.toDataURL();
  filter.firstElementChild.setAttribute('href', url);
  filter.firstElementChild.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
  defs.append(filter);
  return 'url("#' + id + '")';
}

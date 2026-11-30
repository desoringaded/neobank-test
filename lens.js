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
  return [
    -Math.sign(dx) * edgeX * bend - dx * .06,
    -(topOnly ? -1 : Math.sign(dy)) * edgeY * bend - dy * .06
  ];
}

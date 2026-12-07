// Close layers on an outside click or tap, while allowing drags and swipes.
window.obaiaOnOutsideTap = function onOutsideTap(surface, isOutside, dismiss) {
  const tapSlop = 12;
  let start;

  surface.addEventListener('pointerdown', event => {
    start = undefined;
    if (event.isPrimary && event.button === 0 && event.target instanceof Element && isOutside(event)) {
      start = { x: event.clientX, y: event.clientY };
    }
  }, true);

  surface.addEventListener('pointermove', event => {
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > tapSlop) {
      start = undefined;
    }
  }, true);

  surface.addEventListener('pointercancel', () => { start = undefined; }, true);

  surface.addEventListener('click', event => {
    const origin = start;
    start = undefined;
    if (!origin || !event.detail || !(event.target instanceof Element)) return;
    const distance = Math.hypot(event.clientX - origin.x, event.clientY - origin.y);
    if (distance <= tapSlop && isOutside(event)) dismiss();
  }, true);
};

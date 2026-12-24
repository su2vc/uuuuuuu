// The slide state belongs to React; only the transient height follows the finger.
export function bindSheetDrag(panel, setExpanded) {
  let drag = null, blockClick = false;
  const finish = (event, cancelled = false) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { id, y, moved, expanded } = drag;
    drag = null;
    if (moved) {
      panel.removeAttribute('data-dragging');
      panel.style.removeProperty('--sheet-drag-height');
      blockClick = true;
      if (!cancelled && (event.clientY - y) * (expanded ? 1 : -1) >= 44) setExpanded(!expanded);
    }
    if (panel.hasPointerCapture(id)) panel.releasePointerCapture(id);
  };
  const down = event => {
    if (drag) { finish({ pointerId: drag.id }, true); return; }
    blockClick = false;
    if (!event.isPrimary || event.pointerType === 'mouse' || !panel.querySelector('.travel-mobile-sheet-handle').offsetWidth) return;
    const expanded = panel.classList.contains('is-expanded');
    if (expanded && !event.target.closest('.travel-mobile-sheet-handle, .travel-place-heading')) return;
    drag = { expanded, id: event.pointerId, x: event.clientX, y: event.clientY, height: panel.offsetHeight, moved: false };
  };
  const move = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dx) * 1.2 >= Math.abs(dy) || dy * (drag.expanded ? 1 : -1) <= 0) { drag = null; return; }
      drag.moved = true;
      panel.setPointerCapture(event.pointerId);
      panel.setAttribute('data-dragging', '');
    }
    panel.style.setProperty('--sheet-drag-height', `${drag.height - dy}px`);
  };
  const up = event => finish(event);
  const cancel = event => finish(event, true);
  const click = event => {
    if (blockClick && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); }
    blockClick = false;
  };
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: cancel, lostpointercapture: event => { if (event.target === panel) cancel(event); } };
  for (const [name, handler] of Object.entries(events)) panel.addEventListener(name, handler);
  panel.addEventListener('click', click, true);
  return () => {
    for (const [name, handler] of Object.entries(events)) panel.removeEventListener(name, handler);
    panel.removeEventListener('click', click, true);
    if (drag) finish({ pointerId: drag.id }, true);
  };
}

export function bindSheetDrag(panel, setExpanded) {
  let drag = null, blockClick = false;
  const travel = event => (event.clientY - drag.y) * (drag.expanded ? 1 : -1);
  const vertical = event => travel(event) > Math.abs(event.clientX - drag.x) * 1.15;
  const finish = (event, cancelled = false) => {
    if (!drag || event.pointerId !== drag.id) return;
    // A fast flick may deliver its first useful position on pointerup.
    const distance = cancelled ? 0 : travel(event);
    const flick = distance >= 20 && distance / Math.max(1, event.timeStamp - drag.start) >= .5;
    const commit = !cancelled && (drag.moved || vertical(event)) && (distance >= 44 || flick);
    const { target, id, moved, expanded } = drag;
    drag = null;
    blockClick = moved || commit;
    panel.removeAttribute('data-dragging');
    panel.style.removeProperty('--sheet-visible');
    if (commit) setExpanded(!expanded);
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
  };
  const down = event => {
    if (drag) { finish({ pointerId: drag.id }, true); return; }
    blockClick = false;
    if (!event.isPrimary || event.pointerType === 'mouse' || !panel.querySelector('.travel-mobile-sheet-handle').offsetWidth) return;
    const expanded = panel.classList.contains('is-expanded');
    if (expanded && !event.target.closest('.travel-mobile-sheet-handle, .travel-place-heading')) return;
    // Capture on the original target, not the panel: taps on its buttons still click normally.
    const target = event.target;
    target.setPointerCapture(event.pointerId);
    const height = panel.parentElement.getBoundingClientRect().bottom - panel.getBoundingClientRect().top;
    drag = { expanded, target, height, start: event.timeStamp, id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  };
  const move = event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.max(Math.abs(event.clientX - drag.x), Math.abs(event.clientY - drag.y)) < 4) return;
      if (!vertical(event)) { finish(event, true); return; }
      drag.moved = true;
      panel.setAttribute('data-dragging', '');
    }
    panel.style.setProperty('--sheet-visible', `${drag.height + drag.y - event.clientY}px`);
  };
  const cancel = event => finish(event, true);
  const click = event => {
    if (blockClick && event.detail !== 0) { event.preventDefault(); event.stopPropagation(); }
    blockClick = false;
  };
  const events = { pointerdown: down, pointermove: move, pointerup: event => finish(event), pointercancel: cancel, lostpointercapture: cancel };
  for (const [name, handler] of Object.entries(events)) panel.addEventListener(name, handler);
  panel.addEventListener('click', click, true);
  return () => {
    for (const [name, handler] of Object.entries(events)) panel.removeEventListener(name, handler);
    panel.removeEventListener('click', click, true);
    if (drag) finish({ pointerId: drag.id }, true);
  };
}

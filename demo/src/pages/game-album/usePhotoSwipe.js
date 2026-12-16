import { useRef } from 'react';

// Let the browser own vertical scrolling. Capture the pointer on the photo
// itself so a tap still opens or flips it, even after a cancelled short drag.
export function usePhotoSwipe(count, move) {
  const drag = useRef(null);
  const swiped = useRef(false);

  function finish(event, cancelled) {
    const start = drag.current;
    if (!start || event.pointerId !== start.id) return;
    drag.current = null;
    const { element, dx } = start;
    element.style.removeProperty('translate');
    element.style.removeProperty('rotate');
    if (!swiped.current) return;
    const advance = !cancelled && Math.abs(dx) >= Math.min(58, start.width * .14);
    if (!start.reduced) {
      const pose = { translate: start.offset + 'px 0', rotate: start.angle + 'deg' };
      if (!advance) {
        element.animate([pose, { translate: '0px 0', rotate: '0deg' }],
          { id: 'photo-swipe', duration: 240, easing: 'cubic-bezier(.2,.8,.3,1.15)' });
      } else if (element.classList.contains('photo-print')) {
        // Keep the outgoing print above the stack briefly, without blocking the next gesture.
        const top = { visibility: 'visible', zIndex: count + 1 };
        element.animate([
          { ...top, ...pose, opacity: 1 },
          { ...top, translate: start.offset * 1.6 + 'px 0', rotate: start.angle * 2 + 'deg', opacity: 0 }
        ], { id: 'photo-swipe', duration: 180, easing: 'ease-out' });
      }
    }
    if (advance) move(dx < 0 ? 1 : -1);
  }
  return {
    onPointerDown(event) {
      if (!event.isPrimary || event.button !== 0) return;
      swiped.current = false;
      if (count < 2) return;
      const element = event.currentTarget;
      for (const animation of element.getAnimations()) {
        if (animation.id === 'photo-swipe' || animation.animationName === 'print-arrive') animation.cancel();
      }
      element.setPointerCapture(event.pointerId);
      drag.current = { id: event.pointerId, element, x: event.clientX, y: event.clientY, dx: 0,
        width: element.clientWidth, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
    },
    onPointerMove(event) {
      const start = drag.current;
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      if (!swiped.current && Math.abs(dx) < Math.max(7, Math.abs(event.clientY - start.y))) return;
      swiped.current = true;
      start.dx = dx;
      if (start.reduced) return;
      start.offset = Math.tanh(dx / start.width * 2.4) * start.width * .32;
      start.angle = start.offset / start.width * 14;
      start.element.style.translate = start.offset + 'px 0';
      start.element.style.rotate = start.angle + 'deg';
    },
    onPointerUp: event => finish(event, false),
    onPointerCancel: event => finish(event, true),
    onLostPointerCapture: event => finish(event, true),
    onClickCapture(event) {
      if (swiped.current && event.detail) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
  };
}

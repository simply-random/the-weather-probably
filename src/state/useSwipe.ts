import { useCallback, useLayoutEffect, useRef, type PointerEvent } from 'react';

/** Movement (px) that decides whether a finger scrolls or swipes. */
const DECIDE = 8;
/** A swipe this long (px) counts at any speed; a quick one needs less. */
const FAR = 56;
const QUICK = 24;
const QUICK_SPEED = 0.4;
/** Charts and tables that a finger moves sideways themselves. */
const OWN_SIDEWAYS = '.mg-scroll, .sky-plot, .fm-table-wrap';

/** What a sideways movement of `dx` px in `ms` asks for: 1 for the next, -1 for the previous, 0 to stay. */
export function swipeStep(dx: number, ms: number, index: number, count: number): -1 | 0 | 1 {
  const far = Math.abs(dx);
  if (far < FAR && !(far >= QUICK && far / Math.max(ms, 1) >= QUICK_SPEED)) return 0;
  const step = dx < 0 ? 1 : -1;
  return index + step < 0 || index + step >= count ? 0 : step;
}

/**
 * Lets a finger drag an element sideways to step through a list. `index` is -1 when the list isn't in use.
 * Spread `handlers` on the element that stays, and give `moving` to the one inside it.
 */
export function useSwipe(index: number, count: number, onStep: (step: -1 | 1) => void) {
  const moving = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; at: number; on: boolean } | null>(null);
  const shown = useRef(index);

  const shift = (dx: number) => {
    if (moving.current) moving.current.style.transform = dx ? `translateX(${dx}px)` : '';
  };

  // The new item comes in from the side it was on
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = index;
    if (from < 0 || index < 0 || from === index) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    moving.current?.animate(
      [{ transform: `translateX(${index > from ? 60 : -60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 200, easing: 'ease-out' },
    );
  }, [index]);

  const start = useCallback((e: PointerEvent) => {
    if (e.pointerType === 'mouse' || !e.isPrimary || (e.target as Element).closest(OWN_SIDEWAYS)) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, on: false };
  }, []);

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.on) {
      const dy = Math.abs(e.clientY - d.y);
      if (Math.max(Math.abs(dx), dy) < DECIDE) return;
      if (dy > Math.abs(dx)) {
        drag.current = null;
        return;
      }
      d.on = true;
      // Also keeps a button under the finger from being pressed
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const atEnd = dx < 0 ? index >= count - 1 : index <= 0;
    shift(atEnd ? dx * 0.2 : dx);
  };

  const end = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.on) return;
    shift(0);
    const step = e.type === 'pointerup' ? swipeStep(e.clientX - d.x, e.timeStamp - d.at, index, count) : 0;
    if (step) onStep(step);
  };

  const handlers = index < 0 ? {} : { onPointerDown: start, onPointerMove: move, onPointerUp: end, onPointerCancel: end };
  return { moving, handlers };
}

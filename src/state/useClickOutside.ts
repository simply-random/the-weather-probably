import { useEffect, useRef } from 'react';

/** Further than this between press and release is a drag. */
const DRAG_PX = 6;
/** A second click within this time makes it a double click, which zooms the map. */
const DOUBLE_CLICK_MS = 300;
/** The panel itself, and the buttons that open and close one. */
const INSIDE = '.drawer-sheet, .action-rail, .fav-fab, .pin-models';

/** Close the open panel on a click elsewhere, but let the map behind it be dragged and zoomed. */
export function useClickOutside(open: boolean, onClose: () => void): void {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    let from = { x: 0, y: 0 };
    let timer = 0;
    let double = false;
    const onDown = (e: PointerEvent) => {
      if (!e.isPrimary) return;
      from = { x: e.clientX, y: e.clientY };
      // Noticed at the press: the map swallows the click of a second tap
      double = timer !== 0;
      window.clearTimeout(timer);
      timer = 0;
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element;
      if (target.closest(INSIDE)) return;
      const dragged = Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG_PX;
      // A drag that ends on the panel counts as a click on what is behind both
      if (dragged && !target.closest('.map-container')) return;
      if (!target.closest('.map-container') || target.closest('.maplibregl-ctrl')) {
        close.current();
        return;
      }
      // Only close the panel: don't pick the place under it too
      e.stopPropagation();
      if (double || dragged) return;
      timer = window.setTimeout(() => close.current(), DOUBLE_CLICK_MS);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('click', onClick, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('click', onClick, true);
    };
  }, [open]);
}

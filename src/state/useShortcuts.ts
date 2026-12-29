import { useEffect, useRef } from 'react';

export interface Shortcuts {
  onStep: (delta: number) => void;
  onTogglePlay: () => void;
  onSearch: () => void;
  /** Close whatever is on top. */
  onEscape: () => void;
}

/** Keys for the whole app. Buttons, sliders and text fields keep the keys they use themselves. */
export function useShortcuts(shortcuts: Shortcuts): void {
  const latest = useRef(shortcuts);
  useEffect(() => {
    latest.current = shortcuts;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const el = e.target instanceof Element ? e.target : document.body;
      const field = el.closest('input, select, textarea');
      const { onStep, onTogglePlay, onSearch, onEscape } = latest.current;
      if (e.key === 'Escape') {
        if (el.matches('input[type=search], select')) return;
        onEscape();
      } else if (field) {
        return;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        onStep(e.key === 'ArrowLeft' ? -1 : 1);
      } else if (e.key === ' ' && !el.closest('button, a, summary')) {
        onTogglePlay();
      } else if (e.key === '/') {
        onSearch();
      } else {
        return;
      }
      // Before the map sees it: it has focus after a click, and would pan on the arrow keys
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}

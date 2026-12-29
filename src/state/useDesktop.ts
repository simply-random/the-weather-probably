import { useSyncExternalStore } from 'react';

/** Room for the forecast beside the map instead of over it. App.css repeats this condition. */
const desktop = window.matchMedia('(min-width: 1024px) and (min-height: 600px)');
/** A phone on its side: the forecast card is left of the time bar instead of above it. App.css repeats this condition. */
const sideways = window.matchMedia('(min-width: 640px) and (max-height: 480px)');
/** Room for the colour scale below the buttons. */
const tall = window.matchMedia('(min-width: 1024px) and (min-height: 760px)');
/** Room for the saved places beside the forecast. App.css repeats this one too. */
const wide = window.matchMedia('(min-width: 1280px) and (min-height: 600px)');
const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');

/** Space the forecast panel takes on the left, with its margins. */
export const PANEL_WIDTH = 404;
/** What the saved places add to it. */
export const SAVED_WIDTH = 332;

export const isDesktop = () => desktop.matches;
export const isSideways = () => sideways.matches;

/** Width of the forecast card on a phone on its side. App.css repeats it. */
export const sidewaysCard = (pageWidth: number) => Math.min(380, Math.max(280, pageWidth * 0.42));

function watch(query: MediaQueryList) {
  return (onChange: () => void) => {
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  };
}
const watchDesktop = watch(desktop);
const watchTall = watch(tall);
const watchWide = watch(wide);
const watchMouse = watch(mouse);

export function useDesktop(): boolean {
  return useSyncExternalStore(watchDesktop, isDesktop);
}

export function useScaleBesideMap(): boolean {
  return useSyncExternalStore(watchTall, () => tall.matches);
}

export function useWide(): boolean {
  return useSyncExternalStore(watchWide, () => wide.matches);
}

export function useMouse(): boolean {
  return useSyncExternalStore(watchMouse, () => mouse.matches);
}

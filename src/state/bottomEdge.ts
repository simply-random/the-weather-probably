import { useEffect, useRef } from 'react';

interface ScreenShape {
  /** Opened from an iPhone or iPad home screen. */
  homeScreen: boolean;
  screenWidth: number;
  screenHeight: number;
  pageWidth: number;
  pageHeight: number;
  /** Height of the status bar where the page is drawn behind it, else 0. */
  insetTop: number;
}

/**
 * Whether iOS leaves a strip below the page that nothing can be drawn in. Icons added while the page asked to be drawn
 * behind the status bar get a page that is too short by the height of that bar (https://webkit.org/b/313800).
 */
export function hasBottomStrip(s: ScreenShape): boolean {
  // iOS gives the portrait size of the screen however it is held
  const long = Math.max(s.screenWidth, s.screenHeight);
  const short = Math.min(s.screenWidth, s.screenHeight);
  const [width, height] = s.pageWidth > s.pageHeight ? [long, short] : [short, long];
  return s.homeScreen && s.insetTop > 0 && s.pageWidth === width && height - s.pageHeight >= 20;
}

/** Drops the room kept for the swipe bar where that strip already keeps the page clear of it. */
export function watchBottomStrip(): void {
  const root = document.documentElement;
  const update = () => {
    const strip = hasBottomStrip({
      homeScreen: (navigator as { standalone?: boolean }).standalone === true,
      screenWidth: screen.width,
      screenHeight: screen.height,
      pageWidth: window.innerWidth,
      pageHeight: window.innerHeight,
      insetTop: parseFloat(getComputedStyle(root).getPropertyValue('--safe-top')) || 0,
    });
    if (strip) root.style.setProperty('--safe-bottom', '0px');
    else root.style.removeProperty('--safe-bottom');
  };
  update();
  window.addEventListener('load', update);
  window.addEventListener('resize', update);
}

/** Publishes the height of the bottom dock, which the forecast card sits above on phones. */
export function useDockHeight() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() =>
      document.documentElement.style.setProperty('--dock-height', `${el.offsetHeight}px`),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return ref;
}

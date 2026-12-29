import { useLayoutEffect, useSyncExternalStore } from 'react';
import type { Theme, ThemeSetting } from '../weather/units';

const deviceLight = window.matchMedia('(prefers-color-scheme: light)');

function watchDevice(onChange: () => void) {
  deviceLight.addEventListener('change', onChange);
  return () => deviceLight.removeEventListener('change', onChange);
}

/** The colours to use now, set on the page for App.css and for the browser's own bars. */
export function useTheme(setting: ThemeSetting): Theme {
  const device = useSyncExternalStore(watchDevice, () => (deviceLight.matches ? 'light' : 'dark'));
  const theme = setting === 'auto' ? device : setting;
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (bar) bar.content = theme === 'light' ? '#f8fafc' : '#0b1220';
  }, [theme]);
  return theme;
}

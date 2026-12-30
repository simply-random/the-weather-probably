import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './App.css';
import { App } from './App';
import { setLanguage } from './i18n';
import { watchBottomStrip } from './state/bottomEdge';
import { saveHome } from './weather/home';
import { placeFromHash } from './weather/push';
import { loadSettings } from './weather/units';

watchBottomStrip();

// Opened by tapping a notification: start at its place
const tapped = placeFromHash(window.location.hash);
if (tapped) {
  saveHome(tapped);
  window.history.replaceState(null, '', import.meta.env.BASE_URL);
}

// Text first, so the app doesn't open in English and then switch
setLanguage(loadSettings().language)
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });

if (import.meta.env.PROD && import.meta.env.BASE_URL === '/' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

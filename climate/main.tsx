import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/App.css';
import '../season/Season.css';
import './Climate.css';
import { watchBottomStrip } from '../src/state/bottomEdge';
import { loadSettings } from '../src/weather/units';
import { setClimateLanguage } from './i18n';
import { ClimateApp } from './ClimateApp';

watchBottomStrip();

setClimateLanguage(loadSettings().language)
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <ClimateApp />
      </StrictMode>,
    );
  });

if (import.meta.env.PROD && import.meta.env.BASE_URL === '/' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

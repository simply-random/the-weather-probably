import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/App.css';
import '../season/Season.css';
import '../shared/Sister.css';
import { setAppTitle } from '../src/i18n';
import { watchBottomStrip } from '../src/state/bottomEdge';
import { loadSettings } from '../src/weather/units';
import { AirApp } from './AirApp';
import { art, setAirLanguage } from './i18n';

watchBottomStrip();
setAppTitle(art('title'));

setAirLanguage(loadSettings().language)
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <AirApp />
      </StrictMode>,
    );
  });

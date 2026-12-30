import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/App.css';
import '../season/Season.css';
import '../shared/Sister.css';
import './Trip.css';
import { watchBottomStrip } from '../src/state/bottomEdge';
import { loadSettings } from '../src/weather/units';
import { setTripLanguage } from './i18n';
import { TripApp } from './TripApp';

watchBottomStrip();

setTripLanguage(loadSettings().language)
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <TripApp />
      </StrictMode>,
    );
  });

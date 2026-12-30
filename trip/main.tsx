import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/App.css';
import '../season/Season.css';
import '../shared/Sister.css';
import './Trip.css';
import { setAppTitle, setLanguage } from '../src/i18n';
import { watchBottomStrip } from '../src/state/bottomEdge';
import { loadSettings } from '../src/weather/units';
import { TripApp } from './TripApp';

watchBottomStrip();
setAppTitle('The Trip, Probably');

setLanguage(loadSettings().language)
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <TripApp />
      </StrictMode>,
    );
  });

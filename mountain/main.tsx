import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../src/App.css';
import '../season/Season.css';
import '../shared/Sister.css';
import { watchBottomStrip } from '../src/state/bottomEdge';
import { loadSettings } from '../src/weather/units';
import { setMountainLanguage } from './i18n';
import { MountainApp } from './MountainApp';

watchBottomStrip();

setMountainLanguage(loadSettings().language)
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <MountainApp />
      </StrictMode>,
    );
  });

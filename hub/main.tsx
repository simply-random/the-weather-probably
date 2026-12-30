import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setHubLanguage } from '../shared/i18n';
import '../src/App.css';
import { loadSettings } from '../src/weather/units';
import './Hub.css';
import { HubApp } from './HubApp';

setHubLanguage(loadSettings().language)
  .catch(() => {})
  .then(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <HubApp />
      </StrictMode>,
    );
  });

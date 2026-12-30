import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../src/App.css';
import './Hub.css';
import { HubApp } from './HubApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HubApp />
  </StrictMode>,
);

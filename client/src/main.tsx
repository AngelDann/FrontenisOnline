import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installPreloadErrorRecovery } from './lib/appVersion';
import './index.css';

installPreloadErrorRecovery();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

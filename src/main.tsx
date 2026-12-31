import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import {App} from './App';
import {initPWA} from './lib/pwa';

initPWA();

// StrictMode renders every component twice (development only) to flag side effects. That roughly doubles the
// work of every click while developing, so it is opt-in: start the dev server with VITE_STRICT=1 to turn it on.
const app = import.meta.env.VITE_STRICT === '1' ? (
  <StrictMode>
    <App />
  </StrictMode>
) : (
  <App />
);

createRoot(document.getElementById('root')!).render(app);

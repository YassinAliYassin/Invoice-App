import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import '@fontsource/inter/latin-ext-400.css';
import '@fontsource/inter/latin-ext-500.css';
import '@fontsource/inter/latin-ext-600.css';
import '@fontsource/inter/latin-ext-700.css';
import '@fontsource/inter/latin-ext-800.css';
import App from './App.tsx';
import './index.css';
import {reloadWhenDraftsAreSaved} from './utils/unsaved-draft';
import {installAccountSync} from './utils/account-sync';

installAccountSync();

// Production builds register a service worker that refreshes itself.
// A new build reloads the page once it takes control, unless someone is
// still typing in an editor. That reload waits until they close or save.
if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onNeedReload() {
      reloadWhenDraftsAreSaved();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => {
        registration.update().catch(() => {});
      };
      // A home-screen launch often resumes a suspended page. Check then,
      // so a new Cloudflare Pages deploy is not stuck behind an old worker.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      window.setInterval(check, 60 * 60 * 1000);
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

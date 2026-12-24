import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { DesktopOverlayOrb } from './components/DesktopOverlayOrb.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const isDesktopOverlay =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('desktopOverlay') === '1';

if (!isDesktopOverlay) {
  if (import.meta.env.PROD) {
    registerSW({ immediate: true });
  } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        regs.forEach((reg) => {
          void reg.unregister();
        });
      })
      .catch(() => undefined);
  }
}

createRoot(document.getElementById('root')!).render(
  isDesktopOverlay ? (
    <DesktopOverlayOrb />
  ) : (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  )
);

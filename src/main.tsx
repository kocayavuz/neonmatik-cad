import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { routeFromHash, type AppRoute } from './shell/routes';
import { applyTheme, readStoredTheme } from './theme/themes';
import './styles.css';

applyTheme(readStoredTheme());

const App = lazy(() => import('./app/App').then((m) => ({ default: m.App })));
const LettersPage = lazy(() => import('./letters/LettersPage').then((m) => ({ default: m.LettersPage })));
const LightboxPage = lazy(() => import('./lightbox/LightboxPage').then((m) => ({ default: m.LightboxPage })));
const WorkshopPage = lazy(() => import('./workshop/WorkshopPage').then((m) => ({ default: m.WorkshopPage })));

function BootFallback() {
  return (
    <div
      style={{
        height: '100%',
        display: 'grid',
        placeItems: 'center',
        background: 'var(--bg, #2a1733)',
        color: 'var(--muted, #e8b89a)',
        fontFamily: 'var(--font, sans-serif)',
        fontSize: 13,
      }}
    >
      Neonmatik CAD…
    </div>
  );
}

function Root() {
  const [route, setRoute] = useState<AppRoute>(() => routeFromHash());

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  let page;
  switch (route) {
    case 'workshop':
      page = <WorkshopPage />;
      break;
    case 'letters':
      page = <LettersPage />;
      break;
    case 'lightbox':
      page = <LightboxPage />;
      break;
    default:
      page = <App />;
  }

  return <Suspense fallback={<BootFallback />}>{page}</Suspense>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

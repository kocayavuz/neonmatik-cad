import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { routeFromHash, type AppRoute } from './shell/routes';
import { applyTheme, readStoredTheme } from './theme/themes';
import './styles.css';

applyTheme(readStoredTheme());

const App = lazy(() => import('./app/App').then((m) => ({ default: m.App })));
const LettersPage = lazy(() => import('./letters/LettersPage').then((m) => ({ default: m.LettersPage })));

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
    // Legacy bookmarks for removed products land on generator.
    const hash = window.location.hash.replace(/^#/, '') || '/';
    if (
      hash.startsWith('/lightbox') ||
      hash.startsWith('/luminosos') ||
      hash.startsWith('/workshop') ||
      hash.startsWith('/taller')
    ) {
      window.location.hash = '#/generator';
      return;
    }
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  let page;
  switch (route) {
    case 'letters':
      page = <LettersPage />;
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

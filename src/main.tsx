import { StrictMode, Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme, readStoredTheme } from './theme/themes';
import './styles.css';

applyTheme(readStoredTheme());

const App = lazy(() => import('./app/App').then((m) => ({ default: m.App })));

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
  // Old bookmarks (#/workshop, #/letters, #/lightbox) all land on the generator.
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '') || '/';
    if (
      hash.startsWith('/workshop') ||
      hash.startsWith('/taller') ||
      hash.startsWith('/letters') ||
      hash.startsWith('/corporea') ||
      hash.startsWith('/lightbox') ||
      hash.startsWith('/luminosos') ||
      hash.includes('modo=corporea')
    ) {
      window.location.hash = '#/generator';
    }
  }, []);

  return (
    <Suspense fallback={<BootFallback />}>
      <App />
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

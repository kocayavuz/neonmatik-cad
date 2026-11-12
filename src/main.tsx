import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { LettersPage } from './letters/LettersPage';
import { LightboxPage } from './lightbox/LightboxPage';
import { routeFromHash, type AppRoute } from './shell/routes';
import { WorkshopPage } from './workshop/WorkshopPage';
import './styles.css';

function Root() {
  const [route, setRoute] = useState<AppRoute>(() => routeFromHash());

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  switch (route) {
    case 'workshop':
      return <WorkshopPage />;
    case 'letters':
      return <LettersPage />;
    case 'lightbox':
      return <LightboxPage />;
    default:
      return <App />;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

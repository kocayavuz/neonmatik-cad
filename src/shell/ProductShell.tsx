import { useEffect, type ReactNode } from 'react';
import { ThemePicker } from '../components/ThemePicker';
import { useT } from '../i18n/useT';
import { useProject } from '../state/store';
import { applyTheme } from '../theme/themes';
import { hrefFor, type AppRoute } from './routes';

const NAV: { id: AppRoute; en: string; tr: string }[] = [
  { id: 'generator', en: 'Generator', tr: 'Jeneratör' },
  { id: 'letters', en: '3D letters', tr: '3D harfler' },
  { id: 'lightbox', en: 'Light boxes', tr: 'Işıklı kutular' },
  { id: 'workshop', en: 'Sign workshop', tr: 'Çizim atölyesi' },
];

export function ProductShell({
  route,
  children,
  title,
  subtitle,
  actions,
  fullscreen,
  onToggleFullscreen,
}: {
  route: AppRoute;
  children: ReactNode;
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}) {
  const t = useT();
  const locale = useProject((s) => s.locale);
  const setLocale = useProject((s) => s.setLocale);
  const uiTheme = useProject((s) => s.uiTheme);
  const tr = locale === 'tr';

  useEffect(() => {
    applyTheme(uiTheme);
  }, [uiTheme]);

  return (
    <div className={`product-shell ${fullscreen ? 'product-shell-fs' : ''}`}>
      <header className="product-top">
        <a className="product-brand" href="#/generator">
          Neonmatik <em>CAD</em>
        </a>
        <nav className="product-nav" aria-label="Products">
          {NAV.map((item) => (
            <a key={item.id} href={hrefFor(item.id)} className={route === item.id ? 'on' : ''}>
              {tr ? item.tr : item.en}
            </a>
          ))}
        </nav>
        <div className="product-top-meta">
          {(title || subtitle) && (
            <div className="product-title">
              {title && <strong>{title}</strong>}
              {subtitle && <span>{subtitle}</span>}
            </div>
          )}
          <div className="product-actions">
            {actions}
            {onToggleFullscreen && (
              <button type="button" onClick={onToggleFullscreen}>
                {tr ? 'Tam ekran' : 'Full screen'}
              </button>
            )}
            <ThemePicker />
            <div className="lang" title={t('language')}>
              <button type="button" className={locale === 'en' ? 'on' : ''} onClick={() => setLocale('en')}>
                EN
              </button>
              <button type="button" className={locale === 'tr' ? 'on' : ''} onClick={() => setLocale('tr')}>
                TR
              </button>
            </div>
          </div>
        </div>
      </header>
      <div className="product-body">{children}</div>
    </div>
  );
}

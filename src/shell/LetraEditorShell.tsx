import type { ReactNode } from 'react';
import { ThemePicker } from '../components/ThemePicker';
import { useT } from '../i18n/useT';
import { useProject } from '../state/store';
import { applyTheme } from '../theme/themes';
import { useEffect } from 'react';

export type LetraPanelId = 'source' | 'style' | 'params' | 'layers' | 'presets' | 'export';

type RailItem = {
  id: LetraPanelId;
  icon: ReactNode;
  en: string;
  tr: string;
};

const RAIL: RailItem[] = [
  {
    id: 'source',
    en: 'Load SVG',
    tr: 'SVG yükle',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z" />
        <path d="M14 3v6h6M12 17v-6M9 14l3 3 3-3" />
      </svg>
    ),
  },
  {
    id: 'style',
    en: 'Style',
    tr: 'Stil',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z" />
        <circle cx="18" cy="18" r="2.2" />
      </svg>
    ),
  },
  {
    id: 'params',
    en: 'Params',
    tr: 'Parametre',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
        <circle cx="16" cy="7" r="2.4" />
        <circle cx="8" cy="17" r="2.4" />
      </svg>
    ),
  },
  {
    id: 'layers',
    en: 'Layers',
    tr: 'Katman',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M12 4l8 4-8 4-8-4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4" />
      </svg>
    ),
  },
  {
    id: 'presets',
    en: 'Presets',
    tr: 'Preset',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.8 7.2 18l.9-5.4L4.2 8.7l5.4-.8z" />
      </svg>
    ),
  },
  {
    id: 'export',
    en: 'Export',
    tr: 'Export',
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
        <path d="M12 3v10M8 9l4 4 4-4M5 17h14v3H5z" />
      </svg>
    ),
  },
];

const LEFT_TOOLS: { id: string; en: string; tr: string; icon: ReactNode }[] = [
  {
    id: 'hole',
    en: 'Hole',
    tr: 'Delik',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="12" cy="12" r="3.2" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
      </svg>
    ),
  },
  {
    id: 'pin',
    en: 'Pin',
    tr: 'Pim',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="12" cy="8" r="3" />
        <path d="M12 11v9" />
      </svg>
    ),
  },
  {
    id: 'cut',
    en: 'Cut',
    tr: 'Kes',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="7" cy="7" r="2.4" />
        <circle cx="7" cy="17" r="2.4" />
        <path d="M9 8.5 19 4M9 15.5 19 20" />
      </svg>
    ),
  },
  {
    id: 'joint',
    en: 'Ball joint',
    tr: 'Küresel eklem',
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="12" cy="12" r="3.5" />
        <path d="M12 2v4M12 18v4M4.5 6.5l2.8 2.8M16.7 14.7l2.8 2.8" />
      </svg>
    ),
  },
];

export function LetraEditorShell({
  panel,
  onPanel,
  actions,
  stageBar,
  stage,
  panels,
  projectName = 'Untitled',
}: {
  panel: LetraPanelId;
  onPanel: (id: LetraPanelId) => void;
  actions?: ReactNode;
  stageBar?: ReactNode;
  stage: ReactNode;
  panels: Partial<Record<LetraPanelId, ReactNode>>;
  projectName?: string;
}) {
  const t = useT();
  const locale = useProject((s) => s.locale);
  const setLocale = useProject((s) => s.setLocale);
  const uiTheme = useProject((s) => s.uiTheme);
  const tr = locale === 'tr';

  useEffect(() => {
    applyTheme(uiTheme);
  }, [uiTheme]);

  const activeRail = RAIL.find((r) => r.id === panel);

  return (
    <div className="letra-app">
      <header className="letra-top">
        <div className="letra-top-left">
          <a className="letra-brand" href="#/generator">
            Neonmatik <em>Letters</em>
          </a>
          <button type="button" className="letra-top-ghost" disabled title={tr ? 'Yakında' : 'Coming soon'}>
            {tr ? 'Dosya' : 'File'}
          </button>
          <span className="letra-project-name">{projectName}</span>
          <span className="letra-save-hint">{tr ? 'Henüz kaydedilmedi' : 'Not saved yet'}</span>
        </div>

        <div className="letra-mode-toggle" role="radiogroup" aria-label={tr ? 'Mod' : 'Mode'}>
          <a href="#/letters" className="on" aria-current="page">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 17V7l8-3 8 3v10l-8 3z" />
              <path d="M12 4v16M4 7l8 3 8-3" />
            </svg>
            {tr ? '3D Model' : '3D Model'}
          </a>
          <a href="#/workshop">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M5 19c4-8 6-12 14-14-2 6-4 9-8 12" />
              <path d="M8 16l2 2" />
            </svg>
            Draw 2D
          </a>
        </div>

        <div className="letra-top-right">
          {actions}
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
      </header>

      <div className="letra-layout">
        <aside className="letra-left-tools" aria-label={tr ? 'Araçlar' : 'Tools'}>
          {LEFT_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              disabled
              title={`${tr ? tool.tr : tool.en} — ${tr ? 'SVG yükleyin (yakında)' : 'Load SVG (soon)'}`}
            >
              {tool.icon}
            </button>
          ))}
        </aside>

        <main className="letra-stage">
          {stageBar ? <div className="letra-stage-bar">{stageBar}</div> : null}
          <div className="letra-stage-view">{stage}</div>
        </main>

        <div className="letra-right">
          <nav className="letra-rail" aria-label={tr ? 'Paneller' : 'Panels'}>
            {RAIL.map((item) => (
              <button
                key={item.id}
                type="button"
                className={panel === item.id ? 'on' : ''}
                title={tr ? item.tr : item.en}
                aria-pressed={panel === item.id}
                onClick={() => onPanel(item.id)}
              >
                <span className="letra-rail-icon" aria-hidden>
                  {item.icon}
                </span>
                <span className="letra-rail-label">{tr ? item.tr : item.en}</span>
              </button>
            ))}
          </nav>
          <aside className="letra-panel" aria-label={tr ? activeRail?.tr : activeRail?.en}>
            {panels[panel] ?? null}
          </aside>
        </div>
      </div>
    </div>
  );
}

export function LetraStyleGrid({
  items,
  value,
  onChange,
}: {
  items: { id: string; label: string; hint?: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="letra-style-grid" role="listbox">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="option"
          aria-selected={value === item.id}
          className={`letra-style-card ${value === item.id ? 'on' : ''}`}
          onClick={() => onChange(item.id)}
        >
          <span className="letra-style-thumb" data-style={item.id}>
            {value === item.id ? <span className="letra-style-check" aria-hidden>✓</span> : null}
          </span>
          <strong>{item.label}</strong>
          {item.hint ? <em>{item.hint}</em> : null}
        </button>
      ))}
    </div>
  );
}

export function LetraDropZone({
  label,
  hint,
  onFiles,
  accept = '.svg,image/svg+xml',
}: {
  label: string;
  hint: string;
  onFiles: (files: FileList) => void;
  accept?: string;
}) {
  return (
    <label
      className="letra-drop"
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer.files?.length) onFiles(e.dataTransfer.files);
      }}
    >
      <input
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          if (e.target.files?.length) onFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <span className="letra-drop-icon" aria-hidden>
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M12 16V6M8 9l4-4 4 4" />
          <path d="M5 18h14" />
        </svg>
      </span>
      <strong>{label}</strong>
      <span>{hint}</span>
    </label>
  );
}

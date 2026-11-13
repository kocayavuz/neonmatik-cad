import type { ReactNode } from 'react';
import { ProductShell } from './ProductShell';
import type { AppRoute } from './routes';

export type LetraPanelId = 'source' | 'style' | 'params' | 'layers' | 'presets' | 'export';

export type LetraRailItem = {
  id: LetraPanelId;
  label: string;
  icon: string;
};

const DEFAULT_RAIL: LetraRailItem[] = [
  { id: 'source', label: 'Source', icon: '↑' },
  { id: 'style', label: 'Style', icon: '◇' },
  { id: 'params', label: 'Params', icon: '⚙' },
  { id: 'layers', label: 'Layers', icon: '☰' },
  { id: 'presets', label: 'Presets', icon: '★' },
  { id: 'export', label: 'Export', icon: '↓' },
];

export function LetraEditorShell({
  route,
  title,
  subtitle,
  actions,
  fullscreen,
  onToggleFullscreen,
  panel,
  onPanel,
  railLabels,
  leftTools,
  stageBar,
  stage,
  panels,
}: {
  route: AppRoute;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  panel: LetraPanelId;
  onPanel: (id: LetraPanelId) => void;
  /** Override EN/TR labels for rail buttons. */
  railLabels?: Partial<Record<LetraPanelId, string>>;
  leftTools?: ReactNode;
  stageBar?: ReactNode;
  stage: ReactNode;
  panels: Partial<Record<LetraPanelId, ReactNode>>;
}) {
  const rail = DEFAULT_RAIL.map((item) => ({
    ...item,
    label: railLabels?.[item.id] ?? item.label,
  }));

  return (
    <ProductShell
      route={route}
      title={title}
      subtitle={subtitle}
      actions={actions}
      fullscreen={fullscreen}
      onToggleFullscreen={onToggleFullscreen}
    >
      <div className="letra-layout">
        <aside className="letra-left-tools" aria-label="Tools">
          {leftTools ?? (
            <>
              <button type="button" disabled title="Coming soon">
                ⌾
              </button>
              <button type="button" disabled title="Coming soon">
                ⊡
              </button>
            </>
          )}
        </aside>

        <main className="letra-stage">
          {stageBar ? <div className="letra-stage-bar">{stageBar}</div> : null}
          <div className="letra-stage-view">{stage}</div>
        </main>

        <div className="letra-right">
          <nav className="letra-rail" aria-label="Panels">
            {rail.map((item) => (
              <button
                key={item.id}
                type="button"
                className={panel === item.id ? 'on' : ''}
                title={item.label}
                aria-pressed={panel === item.id}
                onClick={() => onPanel(item.id)}
              >
                <span className="letra-rail-icon" aria-hidden>
                  {item.icon}
                </span>
                <span className="letra-rail-label">{item.label}</span>
              </button>
            ))}
          </nav>
          <aside className="letra-panel" aria-label={rail.find((r) => r.id === panel)?.label}>
            {panels[panel] ?? null}
          </aside>
        </div>
      </div>
    </ProductShell>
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
          <span className="letra-style-thumb" data-style={item.id} />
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
      <strong>{label}</strong>
      <span>{hint}</span>
    </label>
  );
}

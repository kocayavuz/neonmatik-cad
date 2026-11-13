import { useEffect, useState } from 'react';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { SliderField } from '../controls/SliderField';
import { CompletaStrip } from './CompletaStrip';
import { DesignPanel } from './DesignPanel';
import { ExportPanel } from './ExportPanel';
import { ManufactureIssues } from './ManufactureIssues';
import { NeonChannelPanel } from './NeonChannelPanel';
import { PoseControls } from './PoseControls';
import { ProfilePanel } from './ProfilePanel';

const UI_MODE_KEY = 'neonmatik-ui-mode';

/** SignFlex-like left rail: Simple/Full → Design → Size → Neon channel → Export. */
export function LeftPanel() {
  const t = useT();
  const stage = useProject((state) => state.stage);
  const drawing = useProject((state) => state.drawing);
  const [mode, setMode] = useState<'simple' | 'full'>(() => {
    try {
      const saved = localStorage.getItem(UI_MODE_KEY);
      return saved === 'full' ? 'full' : 'simple';
    } catch {
      return 'simple';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(UI_MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  // drawing.width is already scale-baked in prepareDrawing — do not multiply by scale again.
  const designWidth =
    drawing && drawing.width > 0.01 ? Math.round(drawing.width * 10) / 10 : 0;

  return (
    <aside className="panel panel-left">
      <div className="panel-head panel-head-sf">
        <div className="ui-mode" role="group" aria-label={t('settingsMode')}>
          <button type="button" className={mode === 'simple' ? 'on' : ''} onClick={() => setMode('simple')}>
            {t('uiSimple')}
          </button>
          <button type="button" className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')}>
            {t('uiFull')}
          </button>
        </div>
      </div>
      <div className="panel-body panel-body-sf">
        {mode === 'full' && <CompletaStrip />}
        <DesignPanel mode={mode} />

        <section className="sf-block">
          <h2 className="sf-block-title">1 · {t('size')}</h2>
          <SliderField
            label={t('designWidth')}
            value={designWidth > 0 ? designWidth : 200}
            min={20}
            max={2000}
            step={1}
            tip={t('designWidthTip')}
            onChange={(width) => {
              const state = useProject.getState();
              const d = state.drawing;
              if (!d || d.width < 0.01) return;
              const cur = state.pathOptions.scale || 1;
              // Relative to current baked width so we don't fight prepareDrawing's scale.
              const nextScale = cur * (width / d.width);
              if (!Number.isFinite(nextScale) || nextScale <= 0) return;
              state.patchPath({ scale: nextScale });
            }}
          />
          {!drawing && <p className="note">{t('designWidthNeed')}</p>}
        </section>

        <NeonChannelPanel />
        <PoseControls />
        <ManufactureIssues />

        {mode === 'full' && stage !== 'manufacture' && (
          <details className="sf-advanced">
            <summary>{t('advancedProfile')}</summary>
            <ProfilePanel />
          </details>
        )}

        {stage === 'manufacture' && <ExportPanel />}
      </div>
    </aside>
  );
}

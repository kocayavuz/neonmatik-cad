import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { SliderField } from '../controls/SliderField';
import { DesignPanel } from './DesignPanel';
import { ExportPanel } from './ExportPanel';
import { ManufactureIssues } from './ManufactureIssues';
import { NeonChannelPanel } from './NeonChannelPanel';
import { ProfilePanel } from './ProfilePanel';

/** SignFlex-like left rail: Simple/Full → Design → Size → Neon channel → Export. */
export function LeftPanel() {
  const t = useT();
  const stage = useProject((state) => state.stage);
  const drawing = useProject((state) => state.drawing);
  const scale = useProject((state) => state.pathOptions.scale);
  const patchPath = useProject((state) => state.patchPath);
  const [mode, setMode] = useState<'simple' | 'full'>('simple');

  const designWidth = drawing && drawing.width > 0.01 ? drawing.width * scale : 0;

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
        <DesignPanel mode={mode} />

        <section className="sf-block">
          <h2 className="sf-block-title">1 · {t('size')}</h2>
          <SliderField
            label={t('designWidth')}
            value={designWidth || 200}
            min={20}
            max={2000}
            step={1}
            tip={t('designWidthTip')}
            onChange={(width) => {
              if (!drawing || drawing.width < 0.01) return;
              patchPath({ scale: width / drawing.width });
            }}
          />
          {!drawing && <p className="note">{t('designWidthNeed')}</p>}
        </section>

        <NeonChannelPanel />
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

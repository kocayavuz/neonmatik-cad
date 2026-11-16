import { useRef } from 'react';
import { download } from '../../geometry/export/files';
import { translate, type Locale, type MessageKey } from '../../i18n/messages';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { SAMPLE_SVG } from '../../types/project';
import { Check, NumberField, Section } from '../controls/Fields';
import { projectJson, safe } from './helpers';

const SVG_WARN_KEYS = new Set<string>([
  'svgInvalid',
  'svgNoElement',
  'svgNoPhysicalUnit',
  'svgViewBoxOnly',
  'svgNoViewBox',
  'svgUseSkipped',
  'svgTextIgnored',
  'svgShapeIgnored',
  'svgPathReadError',
  'svgFillAndStroke',
  'svgOutlineOnly',
  'svgOutlineExtra',
  'svgNoCenterline',
  'svgCollapsed',
  'svgOutlineFallback',
  'svgOutlineIncluded',
  'svgOutlineSkipped',
  'svgShortDropped',
  'svgCleanup',
  'svgSplitClosed',
]);

function warningText(
  locale: Locale,
  warning: { code?: string; message: string; vars?: Record<string, string | number> },
) {
  if (warning.code && SVG_WARN_KEYS.has(warning.code)) {
    return translate(locale, warning.code as MessageKey, warning.vars);
  }
  return warning.message;
}

export function DesignPanel({ mode = 'full' }: { mode?: 'simple' | 'full' }) {
  const t = useT();
  const locale = useProject((s) => s.locale);
  const drawing = useProject((s) => s.drawing);
  const svgText = useProject((s) => s.svgText);
  const name = useProject((s) => s.name);
  const pathOptions = useProject((s) => s.pathOptions);
  const projectId = useProject((s) => s.projectId);
  const simple = mode === 'simple';
  const fileRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef<HTMLInputElement>(null);

  return (
    <div className={`stage-panel ${simple ? 'stage-panel-simple' : ''}`}>
      {!simple && (
        <header className="stage-head">
          <h2>{t('stageDesign')}</h2>
          <p>{t('stageDesignHint')}</p>
        </header>
      )}

      <div className="action-stack svg-drop">
        <a className="primary button-link" href="#/workshop">{t('openWorkshop')}</a>
        <button type="button" className="primary" onClick={() => fileRef.current?.click()}>{t('uploadSvg')}</button>
        <button
          type="button"
          onClick={() => {
            useProject.getState().setSvg(SAMPLE_SVG, t('sampleName'));
          }}
        >
          {t('loadSample')}
        </button>
        <button
          type="button"
          title={t('clearDesignTip')}
          disabled={!svgText}
          onClick={() => {
            if (window.confirm(t('clearDesignConfirm'))) useProject.getState().clearDesign();
          }}
        >
          {t('clearDesign')}
        </button>
        <input
          ref={fileRef}
          hidden
          type="file"
          accept=".svg,image/svg+xml"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const name = file.name;
            file
              .text()
              .then((content) => useProject.getState().setSvg(content, name))
              .catch((err: unknown) => {
                useProject
                  .getState()
                  .setResult(null, err instanceof Error ? err.message : String(err));
              });
            event.target.value = '';
          }}
        />
      </div>

      <p className="note">{t('monolineOnlyHint')}</p>
      <p className="note">{t('logoSvgHint')}</p>

      {drawing ? (
        <dl className="stats compact">
          <div><dt>{t('paths')}</dt><dd>{drawing.paths.length}</dd></div>
          <div><dt>{t('open')}</dt><dd>{drawing.openCount}</dd></div>
          <div><dt>{t('closed')}</dt><dd>{drawing.closedCount}</dd></div>
          <div><dt>{t('length')}</dt><dd>{drawing.length.toFixed(1)} mm</dd></div>
          <div><dt>{t('width')}</dt><dd>{drawing.width.toFixed(1)} mm</dd></div>
          <div><dt>{t('height')}</dt><dd>{drawing.height.toFixed(1)} mm</dd></div>
        </dl>
      ) : (
        <p className="note">{t('noDrawing')}</p>
      )}

      {drawing?.warnings
        .filter((warning) => warning.level !== 'info')
        .slice(0, 6)
        .map((warning, index) => (
          <p key={index} className="warn">
            {warningText(locale, warning)}
          </p>
        ))}

      {!simple && (
        <>
          <Section title={t('designTransform')} open={false} dense>
            <NumberField label={t('designScale')} value={pathOptions.scale} min={0.1} max={10} step={0.05} unit="×" onChange={(scale) => useProject.getState().patchPath({ scale })} />
            <NumberField label={t('designOffsetX')} value={pathOptions.offsetX} step={1} onChange={(offsetX) => useProject.getState().patchPath({ offsetX })} />
            <NumberField label={t('designOffsetY')} value={pathOptions.offsetY} step={1} onChange={(offsetY) => useProject.getState().patchPath({ offsetY })} />
            <NumberField label={t('designOffsetZ')} value={pathOptions.offsetZ ?? 0} step={1} onChange={(offsetZ) => useProject.getState().patchPath({ offsetZ })} />
            <NumberField label={t('designRotation')} value={pathOptions.rotationDeg} step={1} unit="°" onChange={(rotationDeg) => useProject.getState().patchPath({ rotationDeg })} />
          </Section>

          <Section title={t('essentials')} open={false}>
            <NumberField label={t('curveResolution')} value={pathOptions.resolution} step={0.02} min={0.06} max={1.2} tip={t('curveResolutionTip')} onChange={(resolution) => useProject.getState().patchPath({ resolution })} />
            <NumberField label={t('cornerRadius')} value={pathOptions.cornerRadius} min={0} tip={t('cornerRadiusTip')} onChange={(cornerRadius) => useProject.getState().patchPath({ cornerRadius })} />
          </Section>

          <Section title={t('pathCleanup')} open={false}>
            <NumberField label={t('minimumBend')} value={pathOptions.minBendRadius} min={0} tip={t('minimumBendTip')} onChange={(minBendRadius) => useProject.getState().patchPath({ minBendRadius })} />
            <Check label={t('removeShort')} checked={pathOptions.cleanup} tip={t('removeShortTip')} onChange={(cleanup) => useProject.getState().patchPath({ cleanup })} />
            {pathOptions.cleanup && <NumberField label={t('minimumSegment')} value={pathOptions.minSegment} min={0.05} step={0.05} onChange={(minSegment) => useProject.getState().patchPath({ minSegment })} />}
            <Check label={t('useFilled')} checked={pathOptions.includeFilled} tip={t('useFilledTip')} onChange={(includeFilled) => useProject.getState().patchPath({ includeFilled })} />
            <Check label={t('splitClosed')} checked={pathOptions.splitClosed} tip={t('splitClosedTip')} onChange={(splitClosed) => useProject.getState().patchPath({ splitClosed })} />
          </Section>

          <Section title={t('project')} open>
            <div className="field">
              <span>{t('name')}</span>
              <input value={name} onChange={(event) => useProject.getState().patch({ name: event.target.value })} />
            </div>
            <div className="row">
              <button
                type="button"
                className="primary"
                onClick={() => {
                  const label = window.prompt(t('newProjectPrompt'), t('newProjectDefault'));
                  if (label === null) return;
                  useProject.getState().newProject(label.trim() || undefined);
                }}
              >
                {t('newProject')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!window.confirm(t('resetProjectConfirm'))) return;
                  useProject.getState().resetProject();
                }}
              >
                {t('resetProject')}
              </button>
            </div>
            <div className="projects-list" role="list">
              {useProject.getState().listProjects().map((item) => (
                <div key={item.id} className={`projects-row ${item.id === projectId ? 'on' : ''}`}>
                  <button type="button" className="projects-open" onClick={() => useProject.getState().openProject(item.id)}>
                    <strong>{item.name || t('newProjectDefault')}</strong>
                    <span>{new Date(item.updatedAt).toLocaleDateString()}</span>
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={useProject.getState().listProjects().length <= 1 && item.id === projectId}
                    onClick={() => {
                      if (!window.confirm(t('deleteProjectConfirm', { name: item.name || t('newProjectDefault') }))) return;
                      useProject.getState().deleteProject(item.id);
                    }}
                  >
                    {t('delete')}
                  </button>
                </div>
              ))}
            </div>
            <div className="row">
              <button type="button" onClick={() => download(`${safe(name)}.json`, JSON.stringify(projectJson(), null, 2), 'application/json')}>{t('saveJson')}</button>
              <button type="button" onClick={() => projectRef.current?.click()}>{t('openJson')}</button>
              <input ref={projectRef} hidden type="file" accept="application/json" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) file.text().then((content) => useProject.getState().loadProject(JSON.parse(content)));
              }} />
            </div>
            <button type="button" onClick={() => useProject.getState().resetAll()}>{t('resetAll')}</button>
          </Section>
        </>
      )}

      {simple ? (
        <button type="button" className="primary stage-next" onClick={() => useProject.getState().setStage('manufacture')}>{t('continueExport')}</button>
      ) : (
        <button type="button" className="primary stage-next" onClick={() => useProject.getState().setStage('build')}>{t('continueProfile')}</button>
      )}
    </div>
  );
}

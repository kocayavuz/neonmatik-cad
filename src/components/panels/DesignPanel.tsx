import { useEffect, useMemo, useRef, useState } from 'react';
import { FONT_CATALOG, FONT_CATEGORY_ORDER, type FontCategory, type FontEntry } from '../../design/fontCatalog';
import { loadCustomFont, textToDesignSvg, type NeonStrokeMode } from '../../design/fontEngine';
import type { FontManufactureReport } from '../../design/fontAnalyze';
import { channelOuterWidth, LETTER_CLEARANCE_MM, lineHeightForChannel, minCenterlineGapMm, trackingEmForChannel } from '../../design/spacing';
import type { Font } from 'opentype.js';
import { download } from '../../geometry/export/files';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { SAMPLE_SVG } from '../../types/project';
import { Check, NumberField, Section, Select } from '../controls/Fields';
import { projectJson, safe } from './helpers';

const FAVORITES_KEY = 'neonmatik-cad-font-favorites';

const CATEGORY_LABELS: Record<FontCategory, string> = {
  monoline: 'Single-line / monoline',
  script: 'Elegant script',
  cursive: 'Connected cursive',
  sans: 'Modern sans-serif',
  geometric: 'Geometric',
  bold: 'Bold and heavy',
  retro: 'Retro and vintage',
  industrial: 'Industrial',
  minimal: 'Minimal',
  handwritten: 'Handwritten',
  display: 'Decorative display',
};

export function DesignPanel({ mode = 'full' }: { mode?: 'simple' | 'full' }) {
  const t = useT();
  const state = useProject();
  const simple = mode === 'simple';
  const fileRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef<HTMLInputElement>(null);
  const fontFileRef = useRef<HTMLInputElement>(null);
  const drawing = state.drawing;

  const [text, setText] = useState('NEON');
  const [fontId, setFontId] = useState('mono-block');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<FontCategory | 'all' | 'favorites'>('monoline');
  const [sizeMm, setSizeMm] = useState(48);
  const [spaceByChannel, setSpaceByChannel] = useState(true);
  const [letterSpacing, setLetterSpacing] = useState(0.2);
  const [lineHeight, setLineHeight] = useState(1.45);
  const [align, setAlign] = useState<'left' | 'center' | 'right'>('left');
  const [neonStrokeMode, setNeonStrokeMode] = useState<NeonStrokeMode>('single');
  const [busy, setBusy] = useState(false);
  const [previewSvg, setPreviewSvg] = useState('');
  const [report, setReport] = useState<FontManufactureReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [customFont, setCustomFont] = useState<Font | null>(null);
  const [customFontName, setCustomFontName] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const fonts = useMemo(() => {
    return FONT_CATALOG.filter((font) => {
      if (category === 'favorites') return favorites.includes(font.id);
      if (category !== 'all' && font.category !== category) return false;
      if (query && !font.name.toLowerCase().includes(query.toLowerCase()) && !font.note.toLowerCase().includes(query.toLowerCase())) return false;
      return true;
    });
  }, [category, favorites, query]);

  const selected: FontEntry | undefined = FONT_CATALOG.find((font) => font.id === fontId);

  const outerMm = useMemo(
    () => channelOuterWidth(state.generation, state.gen1, state.gen2),
    [state.generation, state.gen1, state.gen2],
  );
  const autoTracking = useMemo(() => trackingEmForChannel(sizeMm, outerMm), [sizeMm, outerMm]);
  const autoLineHeight = useMemo(() => lineHeightForChannel(sizeMm, outerMm), [sizeMm, outerMm]);
  const gapMm = useMemo(() => minCenterlineGapMm(outerMm, LETTER_CLEARANCE_MM), [outerMm]);
  const effectiveTracking = spaceByChannel ? autoTracking : letterSpacing;
  const effectiveLineHeight = spaceByChannel ? Math.max(lineHeight, autoLineHeight) : lineHeight;

  useEffect(() => {
    if (!spaceByChannel) return;
    setLetterSpacing(Number(autoTracking.toFixed(3)));
    setLineHeight(Number(autoLineHeight.toFixed(3)));
  }, [spaceByChannel, autoTracking, autoLineHeight]);

  const outlineFont = Boolean(selected && !selected.monoline) || fontId === 'custom';

  const designOptions = () => ({
    fontId: fontId === 'custom' ? 'custom' : fontId,
    text,
    sizeMm,
    letterSpacing: effectiveTracking,
    lineHeight: effectiveLineHeight,
    align,
    customFont: fontId === 'custom' ? customFont : null,
    customFontName,
    gapMm: spaceByChannel ? gapMm : undefined,
    channelOuterMm: outerMm,
    neonStrokeMode: outlineFont ? neonStrokeMode : 'single' as NeonStrokeMode,
  });

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!text.trim()) {
        setPreviewSvg('');
        setReport(null);
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const result = await textToDesignSvg(designOptions());
        if (cancelled) return;
        setPreviewSvg(result.svg);
        setReport(result.report);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setPreviewSvg('');
          setReport(null);
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    };
    const handle = window.setTimeout(run, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [text, fontId, sizeMm, effectiveTracking, effectiveLineHeight, align, customFont, customFontName, spaceByChannel, gapMm, outerMm, neonStrokeMode, outlineFont]);

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      return next;
    });
  };

  const applyDesign = async () => {
    setBusy(true);
    setError(null);
    try {
      const applied = await textToDesignSvg(designOptions());
      state.setSvg(applied.svg, `${(text || 'text').slice(0, 24)}.svg`);
      setPreviewSvg(applied.svg);
      setReport(applied.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`stage-panel ${simple ? 'stage-panel-simple' : ''}`}>
      {!simple && (
        <header className="stage-head">
          <h2>{t('stageDesign')}</h2>
          <p>{t('stageDesignHint')}</p>
        </header>
      )}

      <div className="action-stack svg-drop">
        <button type="button" className="primary" onClick={() => fileRef.current?.click()}>{t('uploadSvg')}</button>
        <button type="button" onClick={() => state.setSvg(SAMPLE_SVG, t('sampleName'))}>{t('loadSample')}</button>
        <input ref={fileRef} hidden type="file" accept=".svg,image/svg+xml" onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          file.text().then((content) => state.setSvg(content, file.name));
        }} />
      </div>

      <Section title={t('createText')} open={!simple}>
        <label className="field field-tall">
          <span>{t('textContent')}</span>
          <textarea rows={3} value={text} onChange={(event) => setText(event.target.value)} />
        </label>

        <div className="font-toolbar">
          <input className="font-search" placeholder="Search fonts…" value={query} onChange={(event) => setQuery(event.target.value)} />
          <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
            <option value="all">All categories</option>
            <option value="favorites">Favorites</option>
            {FONT_CATEGORY_ORDER.map((id) => (
              <option key={id} value={id}>{CATEGORY_LABELS[id]}</option>
            ))}
          </select>
        </div>

        <div className="font-grid">
          {fonts.map((font) => (
            <button
              type="button"
              key={font.id}
              className={`font-card ${fontId === font.id ? 'on' : ''}`}
              onClick={() => {
                setFontId(font.id);
                if (font.id !== 'custom') setCustomFont(null);
              }}
              title={font.note}
            >
              <span className="font-card-name">{font.name}</span>
              <span className="font-card-meta">{font.category} · {font.neonSuitability}</span>
              <span
                className={`fav ${favorites.includes(font.id) ? 'on' : ''}`}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleFavorite(font.id);
                }}
              >
                ★
              </span>
            </button>
          ))}
        </div>

        {selected && <p className="note">{selected.note} ({selected.license})</p>}

        <div className="row">
          <button type="button" onClick={() => fontFileRef.current?.click()}>Import font (OFL/TTF)</button>
          <input
            ref={fontFileRef}
            hidden
            type="file"
            accept=".ttf,.otf"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              loadCustomFont(file)
                .then(({ font, name }) => {
                  setCustomFont(font);
                  setCustomFontName(name);
                  setFontId('custom');
                })
                .catch((err) => setError(err instanceof Error ? err.message : String(err)));
            }}
          />
          {customFontName && <span className="note">Loaded: {customFontName}</span>}
        </div>

        <NumberField label={t('textSize')} value={sizeMm} min={8} max={300} step={1} onChange={setSizeMm} />
        <Check
          label={t('spaceByChannel')}
          tip={t('spaceByChannelTip')}
          checked={spaceByChannel}
          onChange={setSpaceByChannel}
        />
        {spaceByChannel && (
          <p className="note">
            {t('spaceByChannelNote')
              .replace('{outer}', outerMm.toFixed(1))
              .replace('{air}', LETTER_CLEARANCE_MM.toFixed(1))
              .replace('{gap}', gapMm.toFixed(1))}
          </p>
        )}
        <NumberField
          label="Letter spacing"
          value={letterSpacing}
          min={-0.1}
          max={1.2}
          step={0.01}
          unit="em"
          onChange={(value) => {
            setSpaceByChannel(false);
            setLetterSpacing(value);
          }}
        />
        <NumberField
          label="Line spacing"
          value={lineHeight}
          min={0.8}
          max={3}
          step={0.05}
          unit="×"
          onChange={(value) => {
            setSpaceByChannel(false);
            setLineHeight(value);
          }}
        />
        <Select
          label="Align"
          value={align}
          onChange={(value) => setAlign(value as typeof align)}
          options={[
            { id: 'left', label: 'Left' },
            { id: 'center', label: 'Center' },
            { id: 'right', label: 'Right' },
          ]}
        />

        {outlineFont && (
          <>
            <div className="chip-row neon-stroke-mode" role="group" aria-label={t('neonStrokeMode')}>
              <button type="button" className={neonStrokeMode === 'single' ? 'on' : ''} onClick={() => setNeonStrokeMode('single')}>
                {t('neonStrokeSingle')}
              </button>
              <button type="button" className={neonStrokeMode === 'double' ? 'on' : ''} onClick={() => setNeonStrokeMode('double')}>
                {t('neonStrokeDouble')}
              </button>
            </div>
            <p className="note">{t('neonStrokeHint')}</p>
          </>
        )}

        {previewSvg && (
          <div className="font-preview" dangerouslySetInnerHTML={{ __html: previewSvg.replace('<?xml version="1.0" encoding="UTF-8"?>', '') }} />
        )}
        {busy && <p className="note">Updating typography…</p>}
        {error && <p className="warn">{error}</p>}
        {report && (
          <div className="font-report">
            <p className="note">{report.fontName}: {report.pathCount} paths · {report.lengthMm.toFixed(1)} mm · {report.monoline ? 'monoline' : 'outline'}</p>
            {report.issues.map((issue, index) => (
              <p key={index} className={issue.level === 'info' ? 'note' : 'warn'}>
                {issue.message} {issue.suggestion}
              </p>
            ))}
          </div>
        )}

        <button type="button" className="primary" disabled={busy || !text.trim()} onClick={applyDesign}>
          {t('applyText')}
        </button>
      </Section>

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

      {drawing?.warnings.map((warning, index) => (
        <p key={index} className={warning.level === 'info' ? 'note' : 'warn'}>{warning.message}</p>
      ))}

      {!simple && (
        <>
          <Section title={t('designTransform')} open={false} dense>
            <NumberField label={t('designScale')} value={state.pathOptions.scale} min={0.1} max={10} step={0.05} unit="×" onChange={(scale) => state.patchPath({ scale })} />
            <NumberField label={t('designOffsetX')} value={state.pathOptions.offsetX} step={1} onChange={(offsetX) => state.patchPath({ offsetX })} />
            <NumberField label={t('designOffsetY')} value={state.pathOptions.offsetY} step={1} onChange={(offsetY) => state.patchPath({ offsetY })} />
            <NumberField label={t('designRotation')} value={state.pathOptions.rotationDeg} step={1} unit="°" onChange={(rotationDeg) => state.patchPath({ rotationDeg })} />
          </Section>

          <Section title={t('essentials')} open={false}>
            <NumberField label={t('curveResolution')} value={state.pathOptions.resolution} step={0.05} min={0.15} max={2} tip={t('curveResolutionTip')} onChange={(resolution) => state.patchPath({ resolution })} />
            <NumberField label={t('cornerRadius')} value={state.pathOptions.cornerRadius} min={0} tip={t('cornerRadiusTip')} onChange={(cornerRadius) => state.patchPath({ cornerRadius })} />
          </Section>

          <Section title={t('pathCleanup')} open={false}>
            <NumberField label={t('minimumBend')} value={state.pathOptions.minBendRadius} min={0} tip={t('minimumBendTip')} onChange={(minBendRadius) => state.patchPath({ minBendRadius })} />
            <Check label={t('removeShort')} checked={state.pathOptions.cleanup} tip={t('removeShortTip')} onChange={(cleanup) => state.patchPath({ cleanup })} />
            {state.pathOptions.cleanup && <NumberField label={t('minimumSegment')} value={state.pathOptions.minSegment} min={0.05} step={0.05} onChange={(minSegment) => state.patchPath({ minSegment })} />}
            <Check label={t('useFilled')} checked={state.pathOptions.includeFilled} tip={t('useFilledTip')} onChange={(includeFilled) => state.patchPath({ includeFilled })} />
            <Check label={t('splitClosed')} checked={state.pathOptions.splitClosed} tip={t('splitClosedTip')} onChange={(splitClosed) => state.patchPath({ splitClosed })} />
          </Section>

          <Section title={t('project')} open={false}>
            <label className="field">
              <span>{t('name')}</span>
              <input value={state.name} onChange={(event) => state.patch({ name: event.target.value })} />
            </label>
            <div className="row">
              <button type="button" onClick={() => download(`${safe(state.name)}.json`, JSON.stringify(projectJson(), null, 2), 'application/json')}>{t('saveJson')}</button>
              <button type="button" onClick={() => projectRef.current?.click()}>{t('openJson')}</button>
              <input ref={projectRef} hidden type="file" accept="application/json" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) file.text().then((content) => state.loadProject(JSON.parse(content)));
              }} />
            </div>
            <button type="button" onClick={() => state.resetAll()}>{t('resetAll')}</button>
          </Section>
        </>
      )}

      {simple ? (
        <button type="button" className="primary stage-next" onClick={() => state.setStage('manufacture')}>{t('continueExport')}</button>
      ) : (
        <button type="button" className="primary stage-next" onClick={() => state.setStage('build')}>{t('continueProfile')}</button>
      )}
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { SliderField } from '../components/controls/SliderField';
import { SimpleMeshView } from '../components/viewport/SimpleMeshView';
import { FONT_CATALOG } from '../design/fontCatalog';
import { download, meshTo3mf, meshToStl, toOrigin } from '../geometry/export/files';
import { LETTER_STYLES, SAMPLE_LETTERS_SVG } from '../geometry/letters/buildLetters';
import {
  LetraDropZone,
  LetraEditorShell,
  LetraStyleGrid,
  type LetraPanelId,
} from '../shell/LetraEditorShell';
import type { ParamPhase } from '../state/paramCommit';
import { useProject } from '../state/store';
import { useLetters } from './lettersStore';

const PRESETS_KEY = 'neonmatik-letters-presets';

export function LettersPage() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const [panel, setPanel] = useState<LetraPanelId>('source');
  const [sourceTab, setSourceTab] = useState<'svg' | 'text'>('text');
  const [ledOn, setLedOn] = useState(true);
  const [presets, setPresets] = useState<{ name: string; data: Record<string, unknown> }[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const state = useLetters();
  const widthGesture = useRef<{ baseW: number; baseH: number } | null>(null);

  useEffect(() => {
    const incoming = sessionStorage.getItem('neonmatik-letters-svg');
    if (incoming) {
      sessionStorage.removeItem('neonmatik-letters-svg');
      state.loadSvg(incoming);
      setSourceTab('svg');
      setPanel('style');
    } else if (!state.result) {
      void state.applyText();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const outlineFonts = useMemo(() => FONT_CATALOG.filter((f) => !f.monoline), []);
  const activeFont = outlineFonts.find((f) => f.id === state.fontId) ?? outlineFonts[0];

  const previewW =
    state.result?.size.x ??
    Math.max(40, Math.round(state.letterHeightMm * Math.max(1, state.text.trim().length * 0.62) * 10) / 10);
  const previewH = state.result?.size.y ?? state.letterHeightMm;

  const exportAll = () => {
    const parts = state.result?.parts.filter((p) => p.export) ?? [];
    if (!parts.length) return;
    const data = meshTo3mf(parts.map((p) => ({ name: p.name, mesh: toOrigin(p.mesh) })));
    download('letters.3mf', data, 'model/3mf');
    for (const p of parts) download(`${p.id}.stl`, meshToStl(toOrigin(p.mesh)), 'model/stl');
  };

  const persistPresets = (next: { name: string; data: Record<string, unknown> }[]) => {
    setPresets(next);
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const savePreset = () => {
    const name = window.prompt(tr ? 'Preset adı' : 'Preset name', state.text || 'Letters');
    if (!name?.trim()) return;
    const data = {
      style: state.style,
      depthMm: state.depthMm,
      wallMm: state.wallMm,
      faceMm: state.faceMm,
      fitClearanceMm: state.fitClearanceMm,
      ledHoleMm: state.ledHoleMm,
      ledPitchMm: state.ledPitchMm,
      targetWidthMm: state.targetWidthMm,
      text: state.text,
      fontId: state.fontId,
      letterHeightMm: state.letterHeightMm,
      letterSpacing: state.letterSpacing,
    };
    persistPresets([...presets.filter((p) => p.name !== name.trim()), { name: name.trim(), data }]);
  };

  const loadPreset = (p: { name: string; data: Record<string, unknown> }) => {
    const data = p.data as Partial<typeof state> & { text?: string };
    useLetters.setState({ ...data, sourceMode: data.text != null ? 'text' : state.sourceMode });
    if (data.text != null || data.fontId != null || data.letterHeightMm != null) {
      void useLetters.getState().applyText();
    } else {
      useLetters.getState().scheduleRebuild();
    }
  };

  const viewParts = useMemo(() => {
    const parts = state.result?.parts.filter((p) => !state.hiddenRoles[p.role]) ?? [];
    return parts.map((p) => ({
      id: p.id,
      mesh: p.mesh,
      color: p.color,
      emissive: ledOn && p.role === 'face' ? '#ffe8c0' : '#000000',
      emissiveIntensity: ledOn && p.role === 'face' ? 0.55 : 0,
    }));
  }, [state.result, state.hiddenRoles, ledOn]);

  const styleItems = LETTER_STYLES.map((s) => ({
    id: s.id,
    label: tr ? s.tr : s.en,
    hint: tr ? s.hintTr : s.hintEn,
  }));

  return (
    <LetraEditorShell
      panel={panel}
      onPanel={setPanel}
      projectName={state.text?.trim() || (tr ? 'Adsız' : 'Untitled')}
      actions={
        <button type="button" className="letra-cta" disabled={!state.result} onClick={exportAll}>
          {tr ? 'İndir' : 'Download'}
        </button>
      }
      stageBar={
        <>
          <span className="note">
            {state.status === 'building'
              ? tr
                ? 'Oluşturuluyor…'
                : 'Building…'
              : state.result
                ? `${state.result.size.x.toFixed(0)}×${state.result.size.y.toFixed(0)}×${state.result.size.z.toFixed(0)} mm`
                : '—'}
          </span>
          <button
            type="button"
            className={`letra-led-toggle ${ledOn ? 'on' : ''}`}
            aria-pressed={ledOn}
            title={ledOn ? (tr ? 'LED kapat' : 'Turn LED off') : tr ? 'LED aç' : 'Turn LED on'}
            onClick={() => setLedOn((v) => !v)}
          >
            <span className="letra-led-dot" aria-hidden />
            LED
          </button>
          {state.error && <span className="warn">{state.error}</span>}
        </>
      }
      stage={
        state.result ? (
          <SimpleMeshView lit={ledOn} lightColor="#FFB86B" parts={viewParts} />
        ) : (
          <div className="letra-empty-stage">
            <strong>{tr ? 'Metin yazın veya SVG yükleyin' : 'Type text or upload SVG'}</strong>
            <span>{tr ? 'Sağdaki panelden başlayın' : 'Start from the right panel'}</span>
          </div>
        )
      }
      panels={{
        source: (
          <>
            <h2>{tr ? 'SVG yükle' : 'Load SVG'}</h2>
            <div className="letra-source-tabs">
              <button
                type="button"
                className={sourceTab === 'svg' ? 'on' : ''}
                onClick={() => setSourceTab('svg')}
              >
                <span className="letra-source-ico" aria-hidden>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <path d="M12 16V6M8 9l4-4 4 4" />
                    <path d="M5 18h14" />
                  </svg>
                </span>
                <strong>{tr ? 'SVG yükle' : 'Load SVG'}</strong>
                <span>{tr ? '.svg dosyanızı gönderin' : 'Send your .svg file'}</span>
              </button>
              <button
                type="button"
                className={sourceTab === 'text' ? 'on' : ''}
                onClick={() => setSourceTab('text')}
              >
                <span className="letra-source-ico" aria-hidden>
                  T
                </span>
                <strong>{tr ? 'Metin yaz' : 'Type text'}</strong>
                <span>{tr ? 'Metinden oluştur' : 'Create from text'}</span>
              </button>
            </div>

            {sourceTab === 'svg' ? (
              <>
                <LetraDropZone
                  label={tr ? 'SVG’ye tıklayın veya sürükleyin' : 'Click or drag an SVG file'}
                  hint={tr ? 'Yalnızca .svg dosyaları' : 'Accepts .svg files only'}
                  onFiles={(files) => {
                    const f = files[0];
                    if (f) f.text().then((t) => state.loadSvg(t));
                  }}
                />
                <div className="letra-draw-card">
                  <strong>Neonmatik Draw</strong>
                  <p>
                    {tr
                      ? 'Vektör atölyesi: logo çizin, font yazın ve buraya gönderin.'
                      : 'Vector atelier: draw the logo, type fonts, and send here.'}
                  </p>
                  <a className="letra-cta secondary" href="#/workshop">
                    {tr ? 'Draw’ı aç' : 'Open Draw'}
                  </a>
                </div>
                <button type="button" onClick={() => state.loadSvg(SAMPLE_LETTERS_SVG)}>
                  {tr ? 'Örnek harf' : 'Sample letters'}
                </button>
              </>
            ) : (
              <>
                <label className="field">
                  <span>
                    {tr ? 'Metin' : 'Text'}
                    <em className="letra-char-count">
                      {state.text.length} / 40
                    </em>
                  </span>
                  <input
                    value={state.text}
                    maxLength={40}
                    onChange={(e) => state.set({ text: e.target.value }, 'draft')}
                    onBlur={() => state.set({ text: state.text }, 'commit')}
                    placeholder={tr ? 'Metninizi yazın' : 'Type your text'}
                  />
                </label>

                <div className="letra-text-preview" aria-hidden>
                  <div
                    className="letra-text-preview-glyph"
                    style={{
                      fontFamily: activeFont ? `"${activeFont.name}", Bebas Neue, Impact, sans-serif` : undefined,
                      letterSpacing: `${state.letterSpacing}em`,
                    }}
                  >
                    {state.text.trim() || 'LETRA'}
                  </div>
                  <div className="letra-text-preview-dims">
                    <span>W {previewW.toFixed(1)} mm</span>
                    <span>H {previewH.toFixed(1)} mm</span>
                  </div>
                </div>

                <label className="field">
                  <span>{tr ? 'Font' : 'Font'}</span>
                  <select
                    value={state.fontId}
                    onChange={(e) => state.set({ fontId: e.target.value }, 'commit')}
                  >
                    {outlineFonts.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>

                <SliderField
                  label={tr ? 'Yükseklik (mm)' : 'Height (mm)'}
                  value={state.letterHeightMm}
                  min={20}
                  max={400}
                  step={1}
                  onChange={(letterHeightMm, phase) => state.set({ letterHeightMm }, phase)}
                />
                <SliderField
                  label={tr ? 'Aralık' : 'Spacing'}
                  value={state.letterSpacing}
                  min={0}
                  max={0.5}
                  step={0.01}
                  unit="×"
                  onChange={(letterSpacing, phase) => state.set({ letterSpacing }, phase)}
                />

                <button
                  type="button"
                  className="letra-cta wide"
                  disabled={state.status === 'building'}
                  onClick={() => void state.applyText()}
                >
                  {tr ? '3D oluştur' : 'Generate 3D'}
                </button>

                <div className="letra-draw-card">
                  <strong>Neonmatik Draw</strong>
                  <p>
                    {tr
                      ? 'Vektör atölyesi: logo çizin, font yazın ve buraya gönderin.'
                      : 'Vector atelier: draw the logo, type fonts, and send here.'}
                  </p>
                  <a className="letra-cta secondary" href="#/workshop">
                    {tr ? 'Draw’ı aç' : 'Open Draw'}
                  </a>
                </div>
              </>
            )}
          </>
        ),
        style: (
          <>
            <h2>{tr ? 'Harf stilleri' : 'Letter styles'}</h2>
            <LetraStyleGrid
              value={state.style}
              onChange={(id) => state.setStyle(id as typeof state.style)}
              items={styleItems}
            />
          </>
        ),
        params: (
          <>
            <h2>{tr ? 'Parametreler' : 'Parameters'}</h2>
            <SliderField
              label={tr ? 'Genişlik' : 'Width'}
              value={state.targetWidthMm}
              min={20}
              max={800}
              step={1}
              tip={
                tr
                  ? 'Orantılı ölçek. Metin modunda harf yüksekliği de buna göre güncellenir.'
                  : 'Uniform scale. In text mode letter height updates to match.'
              }
              onChange={(targetWidthMm, phase: ParamPhase) => {
                if (state.sourceMode === 'text') {
                  if (!widthGesture.current) {
                    widthGesture.current = {
                      baseW: state.targetWidthMm > 0.1 ? state.targetWidthMm : targetWidthMm,
                      baseH: state.letterHeightMm,
                    };
                  }
                  const { baseW, baseH } = widthGesture.current;
                  const letterHeightMm =
                    baseW > 0.1
                      ? Math.round(baseH * (targetWidthMm / baseW) * 10) / 10
                      : state.letterHeightMm;
                  state.set({ targetWidthMm, letterHeightMm }, phase);
                  if (phase === 'commit') widthGesture.current = null;
                  return;
                }
                state.set({ targetWidthMm }, phase);
              }}
            />
            <SliderField
              label={tr ? 'Derinlik' : 'Depth'}
              value={state.depthMm}
              min={4}
              max={120}
              step={0.5}
              onChange={(depthMm, phase) => state.set({ depthMm }, phase)}
            />
            <SliderField
              label={tr ? 'Duvar' : 'Wall'}
              value={state.wallMm}
              min={0.8}
              max={6}
              step={0.1}
              onChange={(wallMm, phase) => state.set({ wallMm }, phase)}
            />
            {(state.style === 'acrylic_printed_back' || state.style === 'backlit') && (
              <>
                <SliderField
                  label={tr ? 'Yüz kalınlığı' : 'Face thickness'}
                  value={state.faceMm}
                  min={0.6}
                  max={8}
                  step={0.1}
                  onChange={(faceMm, phase) => state.set({ faceMm }, phase)}
                />
                <SliderField
                  label={tr ? 'Fit payı' : 'Fit clearance'}
                  value={state.fitClearanceMm}
                  min={0}
                  max={1.5}
                  step={0.05}
                  onChange={(fitClearanceMm, phase) => state.set({ fitClearanceMm }, phase)}
                />
              </>
            )}
            {(state.style === 'backlit' || state.style === 'led_floor') && (
              <>
                <SliderField
                  label={tr ? 'LED delik' : 'LED hole'}
                  value={state.ledHoleMm}
                  min={1}
                  max={10}
                  step={0.1}
                  onChange={(ledHoleMm, phase) => state.set({ ledHoleMm }, phase)}
                />
                {state.style === 'led_floor' && (
                  <SliderField
                    label={tr ? 'LED aralık' : 'LED pitch'}
                    value={state.ledPitchMm}
                    min={4}
                    max={40}
                    step={0.5}
                    onChange={(ledPitchMm, phase) => state.set({ ledPitchMm }, phase)}
                  />
                )}
              </>
            )}
          </>
        ),
        layers: (
          <>
            <h2>{tr ? 'Katmanlar' : 'Layers'}</h2>
            <div className="letra-layer-list">
              {(state.result?.parts ?? []).map((p) => (
                <label key={p.id}>
                  <input
                    type="checkbox"
                    checked={!state.hiddenRoles[p.role]}
                    onChange={() => state.toggleRole(p.role)}
                  />
                  <span>{p.name}</span>
                </label>
              ))}
              {!state.result?.parts.length && (
                <p className="note">{tr ? 'Önce model oluşturun' : 'Generate a model first'}</p>
              )}
            </div>
          </>
        ),
        presets: (
          <>
            <h2>{tr ? 'Presetler' : 'Presets'}</h2>
            <p className="note">
              {tr
                ? 'Bu tarayıcıda saklanır — projeler arasında yeniden kullanılır.'
                : 'Saved in this browser — reusable across projects.'}
            </p>
            <button type="button" onClick={savePreset}>
              {tr ? 'Mevcut ayarı kaydet' : 'Save current'}
            </button>
            <div className="action-stack">
              {presets.map((p) => (
                <div key={p.name} className="row">
                  <button type="button" onClick={() => loadPreset(p)}>
                    {tr ? 'Yükle' : 'Load'}: {p.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => persistPresets(presets.filter((item) => item.name !== p.name))}
                  >
                    {tr ? 'Sil' : 'Delete'}
                  </button>
                </div>
              ))}
              {!presets.length && <p className="note">{tr ? 'Henüz preset yok' : 'No presets yet'}</p>}
            </div>
          </>
        ),
        export: (
          <>
            <h2>{tr ? 'Export' : 'Export'}</h2>
            <div className="action-stack">
              <button type="button" className="letra-cta wide" disabled={!state.result} onClick={exportAll}>
                {tr ? 'STL + 3MF indir' : 'Download STL + 3MF'}
              </button>
              {(state.result?.parts ?? []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={!p.export}
                  onClick={() => download(`${p.id}.stl`, meshToStl(toOrigin(p.mesh)), 'model/stl')}
                >
                  {p.name} · STL
                </button>
              ))}
            </div>
            {state.result?.warnings.map((w, i) => (
              <p key={i} className="note">
                {w}
              </p>
            ))}
          </>
        ),
      }}
    />
  );
}

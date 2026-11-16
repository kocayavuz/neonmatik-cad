import { useEffect, useMemo, useRef, useState } from 'react';
import { SliderField } from '../components/controls/SliderField';
import { SimpleMeshView } from '../components/viewport/SimpleMeshView';
import { FONT_CATALOG } from '../design/fontCatalog';
import { download, meshTo3mf, meshToStl, toOrigin } from '../geometry/export/files';
import {
  COVER_FITS,
  LIGHTING_STYLES,
  type CoverFitId,
  type LightingId,
} from '../geometry/letters/buildLetters';
import { SAMPLE_SIGN_TEXT } from '../types/project';
import {
  LetraDropZone,
  LetraEditorShell,
  LetraStyleGrid,
  type LetraPanelId,
} from '../shell/LetraEditorShell';
import type { ParamPhase } from '../state/paramCommit';
import { useProject } from '../state/store';
import { applyLettersPresetData, useLetters } from './lettersStore';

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
      coverFit: state.coverFit,
      lighting: state.lighting,
      depthMm: state.depthMm,
      wallMm: state.wallMm,
      faceMm: state.faceMm,
      ledPlateMm: state.ledPlateMm,
      lipMm: state.lipMm,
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
    applyLettersPresetData({
      ...p.data,
      sourceMode: p.data.text != null ? 'text' : state.sourceMode,
    });
    if (p.data.text != null || p.data.fontId != null || p.data.letterHeightMm != null) {
      void useLetters.getState().applyText();
    } else {
      useLetters.getState().scheduleRebuild();
    }
  };

  const viewParts = useMemo(() => {
    const parts = state.result?.parts.filter((p) => !state.hiddenRoles[p.role]) ?? [];
    const frontLit = state.lighting === 'front';
    return parts.map((p) => {
      const glowFace = ledOn && frontLit && p.role === 'face';
      const glowBack = ledOn && !frontLit && (p.role === 'back' || p.role === 'led');
      return {
        id: p.id,
        mesh: p.mesh,
        color: p.color,
        emissive: glowFace ? '#ffe8c0' : glowBack ? '#FFB86B' : '#000000',
        emissiveIntensity: glowFace ? 0.55 : glowBack ? 0.35 : 0,
      };
    });
  }, [state.result, state.hiddenRoles, state.lighting, ledOn]);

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
                <button
                  type="button"
                  onClick={() => {
                    state.set({ text: SAMPLE_SIGN_TEXT, sourceMode: 'text' }, 'draft');
                    setSourceTab('text');
                    void state.applyText();
                  }}
                >
                  {tr ? `Örnek: ${SAMPLE_SIGN_TEXT}` : `Sample: ${SAMPLE_SIGN_TEXT}`}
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
                    {state.text.trim() || SAMPLE_SIGN_TEXT}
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
            <h2>{tr ? 'Kapak tasarımı' : 'Cover design'}</h2>
            <p className="note">
              {tr
                ? '3 parça: arka tabla · LED plakası · ön kapak'
                : '3 parts: back tray · LED plate · front cover'}
            </p>
            <LetraStyleGrid
              value={state.coverFit}
              onChange={(id) => state.setCoverFit(id as CoverFitId)}
              items={COVER_FITS.map((s) => ({
                id: s.id,
                label: tr ? s.tr : s.en,
                hint: tr ? s.hintTr : s.hintEn,
              }))}
            />
            <h2>{tr ? 'Aydınlatma' : 'Lighting'}</h2>
            <LetraStyleGrid
              value={state.lighting}
              onChange={(id) => state.setLighting(id as LightingId)}
              items={LIGHTING_STYLES.map((s) => ({
                id: s.id,
                label: tr ? s.tr : s.en,
                hint: tr ? s.hintTr : s.hintEn,
              }))}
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
              min={12}
              max={120}
              step={0.5}
              tip={
                tr
                  ? 'Sabit oran: taban duvarı %60 · kapak duvarı %40 (ön/arka fark etmez)'
                  : 'Fixed split: tray walls 60% · cover walls 40% (front or back)'
              }
              onChange={(depthMm, phase) => state.set({ depthMm }, phase)}
            />
            <p className="note">
              {tr ? 'Taban' : 'Tray'} {(state.depthMm * 0.6).toFixed(1)} mm (60%)
              {' · '}
              {tr ? 'Kapak' : 'Cover'} {(state.depthMm * 0.4).toFixed(1)} mm (40%)
            </p>
            <SliderField
              label={tr ? 'Duvar' : 'Wall'}
              value={state.wallMm}
              min={0.8}
              max={6}
              step={0.1}
              onChange={(wallMm, phase) => state.set({ wallMm }, phase)}
            />
            <SliderField
              label={tr ? 'Ön kapak' : 'Face thickness'}
              value={state.faceMm}
              min={0.6}
              max={8}
              step={0.1}
              onChange={(faceMm, phase) => state.set({ faceMm }, phase)}
            />
            <SliderField
              label={tr ? 'LED plaka' : 'LED plate'}
              value={state.ledPlateMm}
              min={0.6}
              max={4}
              step={0.1}
              tip={
                tr
                  ? 'İnce ara kapak — derinlikte LED döşemeyi kolaylaştırır'
                  : 'Thin mid plate — makes deep LED mounting practical'
              }
              onChange={(ledPlateMm, phase) => state.set({ ledPlateMm }, phase)}
            />
            <SliderField
              label={tr ? 'Fit payı' : 'Fit clearance'}
              value={state.fitClearanceMm}
              min={0}
              max={1.5}
              step={0.05}
              onChange={(fitClearanceMm, phase) => state.set({ fitClearanceMm }, phase)}
            />
            <SliderField
              label={tr ? 'LED delik' : 'LED hole'}
              value={state.ledHoleMm}
              min={1}
              max={10}
              step={0.1}
              onChange={(ledHoleMm, phase) => state.set({ ledHoleMm }, phase)}
            />
            <SliderField
              label={tr ? 'LED aralık' : 'LED pitch'}
              value={state.ledPitchMm}
              min={4}
              max={40}
              step={0.5}
              onChange={(ledPitchMm, phase) => state.set({ ledPitchMm }, phase)}
            />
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

import { useEffect, useMemo, useState } from 'react';
import { NumberField } from '../components/controls/Fields';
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
import { useProject } from '../state/store';
import { useLetters } from './lettersStore';

const PRESETS_KEY = 'neonmatik-letters-presets';

export function LettersPage() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const [fullscreen, setFullscreen] = useState(false);
  const [panel, setPanel] = useState<LetraPanelId>('source');
  const [sourceTab, setSourceTab] = useState<'svg' | 'text'>('text');
  const [presets, setPresets] = useState<{ name: string; data: Record<string, unknown> }[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const state = useLetters();

  useEffect(() => {
    const incoming = sessionStorage.getItem('neonmatik-letters-svg');
    if (incoming) {
      sessionStorage.removeItem('neonmatik-letters-svg');
      state.loadSvg(incoming);
      setSourceTab('svg');
    } else {
      void state.applyText();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const outlineFonts = useMemo(
    () => FONT_CATALOG.filter((f) => !f.monoline),
    [],
  );

  const exportAll = () => {
    const parts = state.result?.parts.filter((p) => p.export) ?? [];
    if (!parts.length) return;
    const data = meshTo3mf(parts.map((p) => ({ name: p.name, mesh: toOrigin(p.mesh) })));
    download('letters.3mf', data, 'model/3mf');
    for (const p of parts) download(`${p.id}.stl`, meshToStl(toOrigin(p.mesh)), 'model/stl');
  };

  const savePreset = () => {
    const name = window.prompt(tr ? 'Preset adı' : 'Preset name', state.text || 'Letters');
    if (!name) return;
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
    };
    const next = [...presets.filter((p) => p.name !== name), { name, data }];
    setPresets(next);
    localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
  };

  const viewParts = useMemo(() => {
    const parts = state.result?.parts.filter((p) => !state.hiddenRoles[p.role]) ?? [];
    return parts.map((p) => ({
      id: p.id,
      mesh: p.mesh,
      color: p.color,
      emissive: p.role === 'face' ? '#ffe8c0' : '#000000',
      emissiveIntensity: p.role === 'face' ? 0.55 : 0,
    }));
  }, [state.result, state.hiddenRoles]);

  const railLabels = {
    source: tr ? 'Kaynak' : 'Source',
    style: tr ? 'Stil' : 'Style',
    params: tr ? 'Parametre' : 'Params',
    layers: tr ? 'Katman' : 'Layers',
    presets: tr ? 'Preset' : 'Presets',
    export: tr ? 'Export' : 'Export',
  };

  return (
    <LetraEditorShell
      route="letters"
      title={tr ? '3D HARFLER' : '3D LETTERS'}
      subtitle={tr ? 'LetraMaker tarzı · SVG / metin → kutu harf' : 'LetraMaker-style · SVG / text → box letters'}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      panel={panel}
      onPanel={setPanel}
      railLabels={railLabels}
      actions={
        <button type="button" className="primary" disabled={!state.result} onClick={exportAll}>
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
          {state.error && <span className="warn">{state.error}</span>}
        </>
      }
      stage={
        state.result ? (
          <SimpleMeshView lit lightColor="#FFB86B" parts={viewParts} />
        ) : (
          <div className="product-empty">{tr ? 'Metin yazın veya SVG yükleyin' : 'Type text or upload SVG'}</div>
        )
      }
      panels={{
        source: (
          <>
            <h2>{tr ? 'Kaynak' : 'Source'}</h2>
            <div className="letra-source-tabs">
              <button type="button" className={sourceTab === 'svg' ? 'on' : ''} onClick={() => setSourceTab('svg')}>
                <strong>{tr ? 'SVG yükle' : 'Upload SVG'}</strong>
                <span>{tr ? 'Dolu kontur dosyası' : 'Filled outline file'}</span>
              </button>
              <button type="button" className={sourceTab === 'text' ? 'on' : ''} onClick={() => setSourceTab('text')}>
                <strong>{tr ? 'Metin yaz' : 'Type text'}</strong>
                <span>{tr ? 'Font ile oluştur' : 'Generate from font'}</span>
              </button>
            </div>
            {sourceTab === 'svg' ? (
              <>
                <LetraDropZone
                  label={tr ? 'SVG sürükle veya tıkla' : 'Drop or click SVG'}
                  hint={tr ? 'Sadece .svg · kapalı dolu path' : 'Only .svg · closed filled paths'}
                  onFiles={(files) => {
                    const f = files[0];
                    if (f) f.text().then((t) => state.loadSvg(t));
                  }}
                />
                <button type="button" onClick={() => state.loadSvg(SAMPLE_LETTERS_SVG)}>
                  {tr ? 'Örnek harf' : 'Sample letters'}
                </button>
              </>
            ) : (
              <>
                <label className="field">
                  <span>{tr ? 'Metin' : 'Text'}</span>
                  <input
                    value={state.text}
                    maxLength={40}
                    onChange={(e) => useLetters.setState({ text: e.target.value })}
                    placeholder="NEON"
                  />
                </label>
                <label className="field">
                  <span>{tr ? 'Font' : 'Font'}</span>
                  <select
                    value={state.fontId}
                    onChange={(e) => {
                      useLetters.setState({ fontId: e.target.value });
                      void useLetters.getState().applyText();
                    }}
                  >
                    {outlineFonts.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <NumberField
                  label={tr ? 'Harf yüksekliği' : 'Letter height'}
                  value={state.letterHeightMm}
                  min={20}
                  max={400}
                  step={1}
                  onChange={(letterHeightMm) => {
                    useLetters.setState({ letterHeightMm });
                    void useLetters.getState().applyText();
                  }}
                />
                <NumberField
                  label={tr ? 'Harf aralığı' : 'Letter spacing'}
                  value={state.letterSpacing}
                  min={0}
                  max={0.5}
                  step={0.01}
                  unit="×"
                  onChange={(letterSpacing) => {
                    useLetters.setState({ letterSpacing });
                    void useLetters.getState().applyText();
                  }}
                />
                <button type="button" className="primary" onClick={() => void state.applyText()}>
                  {tr ? '3D oluştur' : 'Generate 3D'}
                </button>
              </>
            )}
          </>
        ),
        style: (
          <>
            <h2>{tr ? 'Stil' : 'Style'}</h2>
            <LetraStyleGrid
              value={state.style}
              onChange={(id) => state.setStyle(id as typeof state.style)}
              items={LETTER_STYLES.map((s) => ({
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
            <NumberField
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
              onChange={(targetWidthMm) => {
                if (state.sourceMode === 'text' && state.targetWidthMm > 0.1) {
                  const ratio = targetWidthMm / state.targetWidthMm;
                  const letterHeightMm = Math.round(state.letterHeightMm * ratio * 10) / 10;
                  useLetters.setState({ targetWidthMm, letterHeightMm });
                  void useLetters.getState().applyText();
                  return;
                }
                state.set({ targetWidthMm });
              }}
            />
            <NumberField label={tr ? 'Derinlik' : 'Depth'} value={state.depthMm} min={4} max={120} step={0.5} onChange={(depthMm) => state.set({ depthMm })} />
            <NumberField label={tr ? 'Duvar' : 'Wall'} value={state.wallMm} min={0.8} max={6} step={0.1} onChange={(wallMm) => state.set({ wallMm })} />
            {(state.style === 'acrylic_printed_back' || state.style === 'backlit') && (
              <>
                <NumberField label={tr ? 'Yüz kalınlığı' : 'Face thickness'} value={state.faceMm} min={0.6} max={8} step={0.1} onChange={(faceMm) => state.set({ faceMm })} />
                <NumberField label={tr ? 'Enkaixe payı' : 'Fit clearance'} value={state.fitClearanceMm} min={0} max={1.5} step={0.05} onChange={(fitClearanceMm) => state.set({ fitClearanceMm })} />
              </>
            )}
            {(state.style === 'backlit' || state.style === 'led_floor') && (
              <>
                <NumberField label={tr ? 'LED delik' : 'LED hole'} value={state.ledHoleMm} min={1} max={10} step={0.1} onChange={(ledHoleMm) => state.set({ ledHoleMm })} />
                {state.style === 'led_floor' && (
                  <NumberField label={tr ? 'LED aralık' : 'LED pitch'} value={state.ledPitchMm} min={4} max={40} step={0.5} onChange={(ledPitchMm) => state.set({ ledPitchMm })} />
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
              {!state.result?.parts.length && <p className="note">{tr ? 'Önce model oluşturun' : 'Generate a model first'}</p>}
            </div>
          </>
        ),
        presets: (
          <>
            <h2>{tr ? 'Presetler' : 'Presets'}</h2>
            <button type="button" onClick={savePreset}>{tr ? 'Mevcut ayarı kaydet' : 'Save current'}</button>
            <div className="action-stack">
              {presets.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    const data = p.data as Partial<typeof state> & { text?: string };
                    useLetters.setState({ ...data, sourceMode: data.text != null ? 'text' : state.sourceMode });
                    if (data.text != null || data.fontId != null || data.letterHeightMm != null) {
                      void useLetters.getState().applyText();
                    } else {
                      void useLetters.getState().rebuild();
                    }
                  }}
                >
                  {p.name}
                </button>
              ))}
              {!presets.length && <p className="note">{tr ? 'Henüz preset yok' : 'No presets yet'}</p>}
            </div>
          </>
        ),
        export: (
          <>
            <h2>{tr ? 'Export' : 'Export'}</h2>
            <div className="action-stack">
              <button type="button" className="primary" disabled={!state.result} onClick={exportAll}>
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
              <p key={i} className="note">{w}</p>
            ))}
          </>
        ),
      }}
    />
  );
}

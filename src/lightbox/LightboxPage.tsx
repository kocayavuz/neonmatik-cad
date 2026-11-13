import { useEffect, useMemo, useState } from 'react';
import { NumberField } from '../components/controls/Fields';
import { SimpleMeshView } from '../components/viewport/SimpleMeshView';
import { FONT_CATALOG } from '../design/fontCatalog';
import { download, meshTo3mf, meshToStl, toOrigin } from '../geometry/export/files';
import { faceCutSvg } from '../geometry/lightbox/buildLightbox';
import {
  LetraDropZone,
  LetraEditorShell,
  LetraStyleGrid,
  type LetraPanelId,
} from '../shell/LetraEditorShell';
import { useProject } from '../state/store';
import { useLightbox } from './lightboxStore';

const PRESETS_KEY = 'neonmatik-lightbox-presets';

type Preset = { name: string; data: ReturnType<typeof snapshot> };

function snapshot(s: ReturnType<typeof useLightbox.getState>) {
  const {
    shape, widthMm, heightMm, cornerRadiusMm, ringDepthMm, wallMm, sides, mount,
    wallDistanceMm, armHeightMm, dovetailClearanceMm, cableHoleMm, face, acrylicMm,
    printedFaceMm, lidCoverMm, lidClickMm, lidOverlapMm, innerLip, lipWidthMm,
    text, fontId, letterHeightMm, textOffsetYMm, textColor, logoWidthMm, logoOffsetYMm,
    ledMarks, ledStripWidthMm, lightColor, ringColor, faceColor,
  } = s;
  return {
    shape, widthMm, heightMm, cornerRadiusMm, ringDepthMm, wallMm, sides, mount,
    wallDistanceMm, armHeightMm, dovetailClearanceMm, cableHoleMm, face, acrylicMm,
    printedFaceMm, lidCoverMm, lidClickMm, lidOverlapMm, innerLip, lipWidthMm,
    text, fontId, letterHeightMm, textOffsetYMm, textColor, logoWidthMm, logoOffsetYMm,
    ledMarks, ledStripWidthMm, lightColor, ringColor, faceColor,
  };
}

/** MakerWorld-like lightbox presets as style cards. */
const BOX_STYLES = [
  { id: 'round-wall', shape: 'round' as const, sides: 'double' as const, mount: 'wall' as const, en: 'Round wall', tr: 'Yuvarlak duvar', hintEn: 'Circle · double face', hintTr: 'Daire · çift yüz' },
  { id: 'rect-wall', shape: 'rectangle' as const, sides: 'double' as const, mount: 'wall' as const, en: 'Rectangle wall', tr: 'Dikdörtgen duvar', hintEn: 'Shop sign format', hintTr: 'Tabela formatı' },
  { id: 'square-desk', shape: 'square' as const, sides: 'single' as const, mount: 'wall' as const, en: 'Square single', tr: 'Kare tek yüz', hintEn: 'Desk / gift box', hintTr: 'Masaüstü / hediye' },
  { id: 'rect-ceiling', shape: 'rectangle' as const, sides: 'single' as const, mount: 'ceiling' as const, en: 'Ceiling hang', tr: 'Tavan asma', hintEn: 'Hanging lightbox', hintTr: 'Asılı kutu' },
];

export function LightboxPage() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const [fullscreen, setFullscreen] = useState(false);
  const [panel, setPanel] = useState<LetraPanelId>('source');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [presets, setPresets] = useState<Preset[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const state = useLightbox();
  const outlineFonts = useMemo(() => FONT_CATALOG.filter((f) => !f.monoline), []);

  useEffect(() => {
    void state.rebuild();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const styleId =
    BOX_STYLES.find((s) => s.shape === state.shape && s.sides === state.sides && s.mount === state.mount)?.id ??
    'rect-wall';

  const savePreset = () => {
    const name = window.prompt(tr ? 'Preset adı' : 'Preset name', state.text || (tr ? 'Benim kutum' : 'My box'));
    if (!name) return;
    const next = [...presets.filter((p) => p.name !== name), { name, data: snapshot(state) }];
    setPresets(next);
    localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
  };

  const downloadAll = () => {
    const parts = state.result?.parts.filter((p) => p.export) ?? [];
    if (!parts.length) return;
    const data = meshTo3mf(parts.map((p) => ({ name: p.name, mesh: toOrigin(p.mesh) })));
    download('lightbox-parts.3mf', data, 'model/3mf');
    for (const p of parts) download(`${p.id}.stl`, meshToStl(toOrigin(p.mesh)), 'model/stl');
  };

  const downloadPart = (id: string) => {
    const part = state.result?.parts.find((p) => p.id === id);
    if (!part) return;
    download(`${id}.stl`, meshToStl(toOrigin(part.mesh)), 'model/stl');
  };

  const visibleParts = (state.result?.parts ?? []).filter((p) => !hidden[p.id]);
  const viewParts = useMemo(() => {
    const parts = (state.result?.parts ?? []).filter((p) => !hidden[p.id]);
    return parts.map((p) => ({
      id: p.id,
      mesh: p.mesh,
      color: p.color,
      emissive:
        state.lit && (p.id === 'face' || p.id === 'face-back' || p.id === 'led-marks')
          ? state.lightColor
          : undefined,
      emissiveIntensity:
        state.lit && (p.id === 'face' || p.id === 'face-back')
          ? 1.4
          : state.lit && p.id === 'led-marks'
            ? 2.2
            : 0,
      opacity: p.id === 'led-marks' ? 0.55 : 1,
    }));
  }, [state.result, hidden, state.lit, state.lightColor]);

  const railLabels = {
    source: tr ? 'Metin' : 'Text',
    style: tr ? 'Stil' : 'Style',
    params: tr ? 'Boyut' : 'Size',
    layers: tr ? 'Parça' : 'Parts',
    presets: tr ? 'Preset' : 'Presets',
    export: tr ? 'İndir' : 'Export',
  };

  return (
    <LetraEditorShell
      route="lightbox"
      title={tr ? 'IŞIKLI KUTULAR' : 'LIGHT BOXES'}
      subtitle={tr ? 'MakerWorld tarzı · metin / font → LED kutu' : 'MakerWorld-style · text / font → LED box'}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      panel={panel}
      onPanel={setPanel}
      railLabels={railLabels}
      actions={
        <button type="button" className="primary" disabled={!state.result} onClick={downloadAll}>
          {tr ? 'İndir' : 'Download'}
        </button>
      }
      stageBar={
        <>
          <button type="button" className={state.view === 'assembled' ? 'on' : ''} onClick={() => { state.setView('assembled'); state.set({ separateMm: 0 }); }}>
            {tr ? 'Montajlı' : 'Assembled'}
          </button>
          <button type="button" className={state.view === 'bed' ? 'on' : ''} onClick={() => { state.setView('bed'); state.set({ separateMm: Math.max(state.separateMm, 50) }); }}>
            {tr ? 'Tabla' : 'Print bed'}
          </button>
          <button type="button" className={state.lit ? 'on' : ''} onClick={() => state.setLit(!state.lit)}>
            {tr ? 'Işık' : 'Light'}
          </button>
          <span className="note">
            {state.status === 'building' ? (tr ? 'Oluşturuluyor…' : 'Building…') : state.result ? `${state.result.size.x.toFixed(0)}×${state.result.size.y.toFixed(0)} mm` : '—'}
          </span>
        </>
      }
      stage={
        state.result ? (
          <SimpleMeshView parts={viewParts} lit={state.lit} lightColor={state.lightColor} />
        ) : (
          <div className="product-empty">{tr ? 'Model hazırlanıyor…' : 'Preparing model…'}</div>
        )
      }
      panels={{
        source: (
          <>
            <h2>{tr ? 'Metin (MakerWorld)' : 'Text (MakerWorld)'}</h2>
            <p className="note">
              {tr
                ? 'Yaz → font seç → kutu otomatik güncellenir. Logo için SVG de ekleyebilirsin.'
                : 'Type → pick a font → box updates. You can also add an SVG logo.'}
            </p>
            <label className="field">
              <span>{tr ? 'Metin' : 'Text'}</span>
              <input value={state.text} onChange={(e) => state.set({ text: e.target.value })} placeholder="OPEN" />
            </label>
            <label className="field">
              <span>{tr ? 'Font' : 'Font'}</span>
              <select value={state.fontId} onChange={(e) => state.set({ fontId: e.target.value })}>
                {outlineFonts.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>
            <NumberField label={tr ? 'Harf yüksekliği' : 'Letter height'} value={state.letterHeightMm} min={10} max={400} step={1} onChange={(letterHeightMm) => state.set({ letterHeightMm })} />
            <NumberField label={tr ? 'Dikey kaydır' : 'Vertical offset'} value={state.textOffsetYMm} min={-200} max={200} step={1} onChange={(textOffsetYMm) => state.set({ textOffsetYMm })} />
            <label className="field">
              <span>{tr ? 'Yazı rengi' : 'Text colour'}</span>
              <input type="color" value={state.textColor} onChange={(e) => state.set({ textColor: e.target.value })} />
            </label>
            <h2>{tr ? 'Logo' : 'Logo'}</h2>
            <LetraDropZone
              label={tr ? 'SVG logo yükle' : 'Upload SVG logo'}
              hint=".svg"
              onFiles={(files) => {
                const f = files[0];
                if (f) f.text().then((t) => state.set({ logoSvg: t }));
              }}
            />
            {state.logoSvg && (
              <>
                <button type="button" onClick={() => state.set({ logoSvg: null })}>{tr ? 'Logoyu kaldır' : 'Remove logo'}</button>
                <NumberField label={tr ? 'Logo genişliği' : 'Logo width'} value={state.logoWidthMm} min={10} max={800} step={1} onChange={(logoWidthMm) => state.set({ logoWidthMm })} />
                <NumberField label={tr ? 'Logo dikey' : 'Logo offset Y'} value={state.logoOffsetYMm} min={-200} max={200} step={1} onChange={(logoOffsetYMm) => state.set({ logoOffsetYMm })} />
              </>
            )}
          </>
        ),
        style: (
          <>
            <h2>{tr ? 'Kutu stili' : 'Box style'}</h2>
            <LetraStyleGrid
              value={styleId}
              onChange={(id) => {
                const s = BOX_STYLES.find((x) => x.id === id);
                if (!s) return;
                state.set({
                  shape: s.shape,
                  sides: s.sides,
                  mount: s.mount,
                  ...(s.shape === 'round' ? { widthMm: Math.max(state.widthMm, 250) } : {}),
                  ...(s.id === 'rect-ceiling' ? { widthMm: 400, heightMm: 250, ringDepthMm: 60 } : {}),
                });
              }}
              items={BOX_STYLES.map((s) => ({
                id: s.id,
                label: tr ? s.tr : s.en,
                hint: tr ? s.hintTr : s.hintEn,
              }))}
            />
            <div className="chip-row">
              <button type="button" className={state.face === 'acrylic' ? 'on' : ''} onClick={() => state.set({ face: 'acrylic' })}>{tr ? 'Akrilik yüz' : 'Acrylic face'}</button>
              <button type="button" className={state.face === 'printed' ? 'on' : ''} onClick={() => state.set({ face: 'printed' })}>{tr ? 'Baskılı yüz' : 'Printed face'}</button>
            </div>
          </>
        ),
        params: (
          <>
            <h2>{tr ? 'Boyut ve LED' : 'Size & LED'}</h2>
            <NumberField label={tr ? 'Genişlik / çap' : 'Width / diameter'} value={state.widthMm} min={40} max={2000} step={1} onChange={(widthMm) => state.set({ widthMm })} />
            {state.shape === 'rectangle' && (
              <NumberField label={tr ? 'Yükseklik' : 'Height'} value={state.heightMm} min={40} max={2000} step={1} onChange={(heightMm) => state.set({ heightMm })} />
            )}
            {state.shape !== 'round' && (
              <NumberField label={tr ? 'Köşe yarıçapı' : 'Corner radius'} value={state.cornerRadiusMm} min={0} max={200} step={0.5} onChange={(cornerRadiusMm) => state.set({ cornerRadiusMm })} />
            )}
            <NumberField label={tr ? 'Halka derinliği' : 'Ring depth'} value={state.ringDepthMm} min={10} max={300} step={1} onChange={(ringDepthMm) => state.set({ ringDepthMm })} />
            <NumberField label={tr ? 'Duvar' : 'Wall'} value={state.wallMm} min={0.8} max={8} step={0.1} onChange={(wallMm) => state.set({ wallMm })} />
            <NumberField label={tr ? 'Kablo / LED delik' : 'Cable / LED hole'} value={state.cableHoleMm} min={0} max={40} step={0.5} onChange={(cableHoleMm) => state.set({ cableHoleMm })} />
            <label className="check">
              <input type="checkbox" checked={state.ledMarks} onChange={(e) => state.set({ ledMarks: e.target.checked })} />
              <span>{tr ? 'LED şerit işaretleri' : 'LED strip marks'}</span>
            </label>
            <NumberField label={tr ? 'Şerit alanı' : 'Strip area'} value={state.ledStripWidthMm} min={2} max={40} step={0.5} onChange={(ledStripWidthMm) => state.set({ ledStripWidthMm })} />
            {state.sides === 'double' && state.mount === 'wall' && (
              <>
                <NumberField label={tr ? 'Duvardan mesafe' : 'Wall distance'} value={state.wallDistanceMm} min={5} max={200} step={1} onChange={(wallDistanceMm) => state.set({ wallDistanceMm })} />
                <NumberField label={tr ? 'Kol yüksekliği' : 'Arm height'} value={state.armHeightMm} min={10} max={200} step={1} onChange={(armHeightMm) => state.set({ armHeightMm })} />
              </>
            )}
            <NumberField label={state.face === 'acrylic' ? (tr ? 'Akrilik kalınlık' : 'Acrylic') : (tr ? 'Baskı yüz' : 'Printed face')} value={state.face === 'acrylic' ? state.acrylicMm : state.printedFaceMm} min={0.4} max={12} step={0.1} onChange={(v) => state.set(state.face === 'acrylic' ? { acrylicMm: v } : { printedFaceMm: v })} />
            <label className="field">
              <span>{tr ? 'Işık rengi' : 'Light colour'}</span>
              <input type="color" value={state.lightColor} onChange={(e) => state.set({ lightColor: e.target.value })} />
            </label>
          </>
        ),
        layers: (
          <>
            <h2>{tr ? 'Parçalar' : 'Parts'}</h2>
            <div className="letra-layer-list">
              {(state.result?.parts ?? []).map((p) => (
                <label key={p.id}>
                  <input type="checkbox" checked={!hidden[p.id]} onChange={() => setHidden((h) => ({ ...h, [p.id]: !h[p.id] }))} />
                  <span>{p.name}</span>
                </label>
              ))}
            </div>
          </>
        ),
        presets: (
          <>
            <h2>{tr ? 'Presetler' : 'Presets'}</h2>
            <button type="button" onClick={savePreset}>{tr ? 'Kaydet' : 'Save'}</button>
            <div className="action-stack">
              <button type="button" onClick={() => state.set({ shape: 'round', widthMm: 300, ringDepthMm: 70, sides: 'double', mount: 'wall' })}>
                {tr ? 'Yuvarlak 30 cm' : 'Round 30 cm'}
              </button>
              <button type="button" onClick={() => state.set({ shape: 'rectangle', widthMm: 400, heightMm: 250, ringDepthMm: 60, sides: 'single', mount: 'ceiling' })}>
                {tr ? 'Tavan 40×25' : 'Ceiling 40×25'}
              </button>
              {presets.map((p) => (
                <button key={p.name} type="button" onClick={() => state.set(p.data)}>{p.name}</button>
              ))}
            </div>
          </>
        ),
        export: (
          <>
            <h2>{tr ? 'İndir' : 'Export'}</h2>
            <div className="action-stack">
              <button type="button" className="primary" disabled={!state.result} onClick={downloadAll}>
                {tr ? 'Tüm parçalar (3MF+STL)' : 'All parts (3MF+STL)'}
              </button>
              <button type="button" onClick={() => downloadPart('ring')}>{tr ? 'Halka' : 'Ring'}</button>
              <button type="button" onClick={() => downloadPart('lid')}>{tr ? 'Kapak' : 'Lid'}</button>
              <button type="button" onClick={() => downloadPart('base')}>{tr ? 'Taban' : 'Base'}</button>
              <button type="button" onClick={() => downloadPart('face')}>{tr ? 'Yüz' : 'Face'}</button>
              <button type="button" onClick={() => download('face-cut.svg', faceCutSvg(state), 'image/svg+xml')}>
                {tr ? 'Akrilik kesim SVG' : 'Acrylic cut SVG'}
              </button>
            </div>
            {state.error && <p className="warn">{state.error}</p>}
            {state.result?.warnings.map((w, i) => <p key={i} className="note">{w}</p>)}
          </>
        ),
      }}
    />
  );
}

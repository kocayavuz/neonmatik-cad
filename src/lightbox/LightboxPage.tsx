import { useEffect, useRef, useState } from 'react';
import { NumberField } from '../components/controls/Fields';
import { SimpleMeshView } from '../components/viewport/SimpleMeshView';
import { download, meshTo3mf, meshToStl, toOrigin } from '../geometry/export/files';
import { faceCutSvg } from '../geometry/lightbox/buildLightbox';
import { ProductShell } from '../shell/ProductShell';
import { useProject } from '../state/store';
import { useLightbox } from './lightboxStore';

const PRESETS_KEY = 'neonmatik-lightbox-presets';

type Preset = { name: string; data: ReturnType<typeof snapshot> };

function snapshot(s: ReturnType<typeof useLightbox.getState>) {
  const {
    shape, widthMm, heightMm, cornerRadiusMm, ringDepthMm, wallMm, sides, mount,
    wallDistanceMm, armHeightMm, dovetailClearanceMm, cableHoleMm, face, acrylicMm,
    printedFaceMm, lidCoverMm, lidClickMm, lidOverlapMm, innerLip, lipWidthMm,
    text, letterHeightMm, textOffsetYMm, textColor, logoWidthMm, logoOffsetYMm,
    ledMarks, ledStripWidthMm, lightColor, ringColor, faceColor,
  } = s;
  return {
    shape, widthMm, heightMm, cornerRadiusMm, ringDepthMm, wallMm, sides, mount,
    wallDistanceMm, armHeightMm, dovetailClearanceMm, cableHoleMm, face, acrylicMm,
    printedFaceMm, lidCoverMm, lidClickMm, lidOverlapMm, innerLip, lipWidthMm,
    text, letterHeightMm, textOffsetYMm, textColor, logoWidthMm, logoOffsetYMm,
    ledMarks, ledStripWidthMm, lightColor, ringColor, faceColor,
  };
}

export function LightboxPage() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const logoRef = useRef<HTMLInputElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [presets, setPresets] = useState<Preset[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const state = useLightbox();

  useEffect(() => {
    void state.rebuild();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const savePreset = () => {
    const name = window.prompt(tr ? 'Preset adı' : 'Preset name', tr ? 'Benim kutum' : 'My box');
    if (!name) return;
    const next = [...presets.filter((p) => p.name !== name), { name, data: snapshot(state) }];
    setPresets(next);
    localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
  };

  const downloadPart = (id: string) => {
    const part = state.result?.parts.find((p) => p.id === id);
    if (!part) return;
    download(`${id}.stl`, meshToStl(toOrigin(part.mesh)), 'model/stl');
  };

  const downloadAll = () => {
    const parts = state.result?.parts.filter((p) => p.export) ?? [];
    if (!parts.length) return;
    const data = meshTo3mf(parts.map((p) => ({ name: p.name, mesh: toOrigin(p.mesh) })));
    download('lightbox-parts.3mf', data, 'model/3mf');
    for (const p of parts) download(`${p.id}.stl`, meshToStl(toOrigin(p.mesh)), 'model/stl');
  };

  return (
    <ProductShell
      route="lightbox"
      title={tr ? 'IŞIKLI KUTULAR' : 'LIGHT BOXES'}
      subtitle={tr ? 'Çift / tek yüz · 3D baskı' : 'Double / single sided · 3D print'}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      actions={
        <button type="button" className="primary" disabled={!state.result} onClick={downloadAll}>
          {tr ? 'Tüm parçaları indir' : 'Download all pieces'}
        </button>
      }
    >
      <div className="product-layout">
        <aside className="product-side">
          <section className="product-block">
            <h2>{tr ? 'Presetler' : 'Presets'}</h2>
            <div className="row">
              <select
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__round') {
                    state.set({ shape: 'round', widthMm: 300, ringDepthMm: 70, sides: 'double', mount: 'wall' });
                    return;
                  }
                  if (val === '__ceiling') {
                    state.set({ shape: 'rectangle', widthMm: 400, heightMm: 250, ringDepthMm: 60, sides: 'single', mount: 'ceiling' });
                    return;
                  }
                  const p = presets.find((x) => x.name === val);
                  if (p) state.set(p.data);
                }}
                defaultValue=""
              >
                <option value="" disabled>{tr ? 'Seç…' : 'Choose…'}</option>
                <option value="__round">{tr ? 'Yuvarlak 30 cm' : 'Round 30 cm'}</option>
                <option value="__ceiling">{tr ? 'Tavan 40×25' : 'Ceiling 40×25'}</option>
                {presets.map((p) => (
                  <option key={p.name} value={p.name}>{p.name}</option>
                ))}
              </select>
              <button type="button" onClick={savePreset}>{tr ? 'Kaydet' : 'Save'}</button>
            </div>
          </section>

          <section className="product-block">
            <h2>{tr ? 'Şekil ve boyut' : 'Shape and size'}</h2>
            <div className="chip-row">
              {(['round', 'square', 'rectangle'] as const).map((id) => (
                <button key={id} type="button" className={state.shape === id ? 'on' : ''} onClick={() => state.set({ shape: id })}>
                  {id === 'round' ? (tr ? 'Yuvarlak' : 'Round') : id === 'square' ? (tr ? 'Kare' : 'Square') : (tr ? 'Dikdörtgen' : 'Rectangle')}
                </button>
              ))}
            </div>
            <NumberField label={tr ? 'Genişlik / çap' : 'Width or diameter'} value={state.widthMm} min={40} max={2000} step={1} onChange={(widthMm) => state.set({ widthMm })} />
            {state.shape === 'rectangle' && (
              <NumberField label={tr ? 'Yükseklik' : 'Height'} value={state.heightMm} min={40} max={2000} step={1} onChange={(heightMm) => state.set({ heightMm })} />
            )}
            {state.shape !== 'round' && (
              <NumberField label={tr ? 'Köşe yarıçapı' : 'Corner radius'} value={state.cornerRadiusMm} min={0} max={200} step={0.5} onChange={(cornerRadiusMm) => state.set({ cornerRadiusMm })} />
            )}
            <NumberField label={tr ? 'Halka derinliği' : 'Ring depth'} value={state.ringDepthMm} min={10} max={300} step={1} onChange={(ringDepthMm) => state.set({ ringDepthMm })} />
            <NumberField label={tr ? 'Duvar kalınlığı' : 'Wall thickness'} value={state.wallMm} min={0.8} max={8} step={0.1} onChange={(wallMm) => state.set({ wallMm })} />
          </section>

          <section className="product-block">
            <h2>{tr ? 'Yüzler ve montaj' : 'Faces and mounting'}</h2>
            <div className="chip-row">
              <button type="button" className={state.sides === 'double' ? 'on' : ''} onClick={() => state.set({ sides: 'double' })}>{tr ? 'Çift yüz' : 'Double sided'}</button>
              <button type="button" className={state.sides === 'single' ? 'on' : ''} onClick={() => state.set({ sides: 'single' })}>{tr ? 'Tek yüz' : 'Single sided'}</button>
            </div>
            <div className="chip-row">
              <button type="button" className={state.mount === 'wall' ? 'on' : ''} onClick={() => state.set({ mount: 'wall' })}>{tr ? 'Duvardan' : 'Flat on the wall'}</button>
              <button type="button" className={state.mount === 'ceiling' ? 'on' : ''} onClick={() => state.set({ mount: 'ceiling' })}>{tr ? 'Tavandan' : 'From the ceiling'}</button>
            </div>
            {state.sides === 'double' && state.mount === 'wall' && (
              <>
                <NumberField label={tr ? 'Duvardan mesafe' : 'Distance from wall'} value={state.wallDistanceMm} min={5} max={200} step={1} onChange={(wallDistanceMm) => state.set({ wallDistanceMm })} />
                <NumberField label={tr ? 'Kol yüksekliği' : 'Arm height'} value={state.armHeightMm} min={10} max={200} step={1} onChange={(armHeightMm) => state.set({ armHeightMm })} />
                <NumberField label={tr ? 'Kırlangıç boşluk' : 'Dovetail clearance'} value={state.dovetailClearanceMm} min={0} max={2} step={0.1} onChange={(dovetailClearanceMm) => state.set({ dovetailClearanceMm })} />
              </>
            )}
            <NumberField label={tr ? 'Kablo deliği' : 'Cable hole'} value={state.cableHoleMm} min={0} max={40} step={0.5} onChange={(cableHoleMm) => state.set({ cableHoleMm })} />
          </section>

          <section className="product-block">
            <h2>{tr ? 'Yüz' : 'The face'}</h2>
            <div className="chip-row">
              <button type="button" className={state.face === 'acrylic' ? 'on' : ''} onClick={() => state.set({ face: 'acrylic' })}>{tr ? 'Akrilik' : 'Acrylic'}</button>
              <button type="button" className={state.face === 'printed' ? 'on' : ''} onClick={() => state.set({ face: 'printed' })}>{tr ? 'Baskılı' : 'Translucent printed'}</button>
            </div>
            <NumberField label={tr ? 'Akrilik kalınlık' : 'Acrylic thickness'} value={state.acrylicMm} min={0.5} max={12} step={0.1} onChange={(acrylicMm) => state.set({ acrylicMm })} />
            <NumberField label={tr ? 'Baskı yüz kalınlık' : 'Printed face'} value={state.printedFaceMm} min={0.4} max={6} step={0.1} onChange={(printedFaceMm) => state.set({ printedFaceMm })} />
            <NumberField label={tr ? 'Kapak örtüsü' : 'Lid cover'} value={state.lidCoverMm} min={1} max={30} step={0.5} onChange={(lidCoverMm) => state.set({ lidCoverMm })} />
            <NumberField label={tr ? 'Kapak click' : 'Lid click'} value={state.lidClickMm} min={0} max={2} step={0.1} onChange={(lidClickMm) => state.set({ lidClickMm })} />
            <NumberField label={tr ? 'Kapak bindirme' : 'Lid overlap'} value={state.lidOverlapMm} min={1} max={30} step={0.5} onChange={(lidOverlapMm) => state.set({ lidOverlapMm })} />
            <label className="check">
              <input type="checkbox" checked={state.innerLip} onChange={(e) => state.set({ innerLip: e.target.checked })} />
              <span>{tr ? 'İç dudak' : 'Inner lip'}</span>
            </label>
            {state.innerLip && (
              <NumberField label={tr ? 'Dudak genişliği' : 'Lip width'} value={state.lipWidthMm} min={0.5} max={20} step={0.5} onChange={(lipWidthMm) => state.set({ lipWidthMm })} />
            )}
          </section>

          <section className="product-block">
            <h2>{tr ? 'Yüzdeki yazı' : 'Text on the face'}</h2>
            <label className="field"><span>{tr ? 'Metin' : 'Text'}</span>
              <input value={state.text} onChange={(e) => state.set({ text: e.target.value })} /></label>
            <NumberField label={tr ? 'Harf yüksekliği' : 'Letter height'} value={state.letterHeightMm} min={5} max={400} step={1} onChange={(letterHeightMm) => state.set({ letterHeightMm })} />
            <NumberField label={tr ? 'Dikey kaydır' : 'Move up/down'} value={state.textOffsetYMm} min={-200} max={200} step={1} onChange={(textOffsetYMm) => state.set({ textOffsetYMm })} />
            <label className="field"><span>{tr ? 'Renk' : 'Colour'}</span>
              <input type="color" value={state.textColor} onChange={(e) => state.set({ textColor: e.target.value })} /></label>
          </section>

          <section className="product-block">
            <h2>{tr ? 'Logo' : 'Logo'}</h2>
            <button type="button" onClick={() => logoRef.current?.click()}>{tr ? 'SVG logo yükle' : 'Upload SVG logo'}</button>
            <input ref={logoRef} hidden type="file" accept=".svg,image/svg+xml" onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) f.text().then((t) => state.set({ logoSvg: t }));
            }} />
            {state.logoSvg && <button type="button" onClick={() => state.set({ logoSvg: null })}>{tr ? 'Logoyu kaldır' : 'Remove logo'}</button>}
            <NumberField label={tr ? 'Logo genişliği' : 'Logo width'} value={state.logoWidthMm} min={10} max={800} step={1} onChange={(logoWidthMm) => state.set({ logoWidthMm })} />
          </section>

          <section className="product-block">
            <h2>{tr ? 'Işık' : 'The light'}</h2>
            <label className="check">
              <input type="checkbox" checked={state.ledMarks} onChange={(e) => state.set({ ledMarks: e.target.checked })} />
              <span>{tr ? 'LED şerit işaretleri' : 'LED strip marks'}</span>
            </label>
            <NumberField label={tr ? 'Şerit alanı' : 'Strip area'} value={state.ledStripWidthMm} min={2} max={40} step={0.5} onChange={(ledStripWidthMm) => state.set({ ledStripWidthMm })} />
            <label className="field"><span>{tr ? 'Işık rengi' : 'Light colour'}</span>
              <input type="color" value={state.lightColor} onChange={(e) => state.set({ lightColor: e.target.value })} /></label>
            <label className="field"><span>{tr ? 'Halka rengi' : 'Ring'}</span>
              <input type="color" value={state.ringColor} onChange={(e) => state.set({ ringColor: e.target.value })} /></label>
            <label className="field"><span>{tr ? 'Yüz rengi' : 'Face'}</span>
              <input type="color" value={state.faceColor} onChange={(e) => state.set({ faceColor: e.target.value })} /></label>
          </section>

          <section className="product-block">
            <h2>{tr ? 'İndir' : 'Download'}</h2>
            <div className="action-stack">
              <button type="button" onClick={() => downloadPart('ring')}>{tr ? 'Halka' : 'The ring'}</button>
              <button type="button" onClick={() => downloadPart('lid')}>{tr ? 'Kapaklar' : 'The lids'}</button>
              <button type="button" onClick={() => downloadPart('base')}>{tr ? 'Duvar tabanı' : 'Wall base'}</button>
              <button type="button" onClick={() => downloadPart('face')}>{tr ? 'Yüz' : 'The face'}</button>
              <button type="button" onClick={() => download('face-cut.svg', faceCutSvg(state), 'image/svg+xml')}>
                {tr ? 'Akrilik kesim SVG' : 'Acrylic cut SVG'}
              </button>
            </div>
          </section>

          {state.status === 'building' && <p className="note">{tr ? 'Oluşturuluyor…' : 'Building…'}</p>}
          {state.error && <p className="warn">{state.error}</p>}
          {state.result?.warnings.map((w, i) => <p key={i} className="note">{w}</p>)}
        </aside>

        <main className="product-stage">
          <div className="product-stage-bar">
            <button type="button" className={state.view === 'assembled' ? 'on' : ''} onClick={() => { state.setView('assembled'); state.set({ separateMm: 0 }); }}>{tr ? 'Montajlı' : 'Assembled'}</button>
            <button type="button" className={state.view === 'bed' ? 'on' : ''} onClick={() => { state.setView('bed'); state.set({ separateMm: Math.max(state.separateMm, 50) }); }}>{tr ? 'Tabla' : 'Print bed'}</button>
            <button type="button" className={state.lit ? 'on' : ''} onClick={() => state.setLit(!state.lit)}>{tr ? 'Işık aç' : 'Switch on'}</button>
            <label className="workshop-thick">
              <span>{tr ? 'Ayır' : 'Separate'}</span>
              <input type="range" min={0} max={120} value={state.separateMm} onChange={(e) => state.set({ separateMm: Number(e.target.value) })} />
              <span>{state.separateMm.toFixed(0)} mm</span>
            </label>
          </div>
          {state.result ? (
            <SimpleMeshView
              parts={state.result.parts.map((p) => ({
                id: p.id,
                mesh: p.mesh,
                color: p.color,
                emissive: state.lit && (p.id === 'face' || p.id === 'face-back' || p.id === 'led-marks') ? state.lightColor : undefined,
                emissiveIntensity: state.lit && (p.id === 'face' || p.id === 'face-back') ? 1.4 : state.lit && p.id === 'led-marks' ? 2.2 : 0,
                opacity: p.id === 'led-marks' ? 0.55 : 1,
              }))}
              lit={state.lit}
              lightColor={state.lightColor}
            />
          ) : (
            <div className="product-empty">{tr ? 'Model hazırlanıyor…' : 'Preparing model…'}</div>
          )}
        </main>
      </div>
    </ProductShell>
  );
}

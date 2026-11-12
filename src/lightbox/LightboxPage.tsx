import { useEffect, useRef, useState } from 'react';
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
            <label className="field">
              <span>{tr ? 'Genişlik / çap' : 'Width or diameter'} (mm)</span>
              <input type="number" value={state.widthMm} onChange={(e) => state.set({ widthMm: Number(e.target.value) || 300 })} />
            </label>
            {state.shape === 'rectangle' && (
              <label className="field">
                <span>{tr ? 'Yükseklik' : 'Height'} (mm)</span>
                <input type="number" value={state.heightMm} onChange={(e) => state.set({ heightMm: Number(e.target.value) || 200 })} />
              </label>
            )}
            {state.shape !== 'round' && (
              <label className="field">
                <span>{tr ? 'Köşe yarıçapı' : 'Corner radius'} (mm)</span>
                <input type="number" value={state.cornerRadiusMm} onChange={(e) => state.set({ cornerRadiusMm: Number(e.target.value) || 0 })} />
              </label>
            )}
            <label className="field">
              <span>{tr ? 'Halka derinliği' : 'Ring depth'} (mm)</span>
              <input type="number" value={state.ringDepthMm} onChange={(e) => state.set({ ringDepthMm: Number(e.target.value) || 70 })} />
            </label>
            <label className="field">
              <span>{tr ? 'Duvar kalınlığı' : 'Wall thickness'} (mm)</span>
              <input type="number" step={0.1} value={state.wallMm} onChange={(e) => state.set({ wallMm: Number(e.target.value) || 2.6 })} />
            </label>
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
                <label className="field"><span>{tr ? 'Duvardan mesafe' : 'Distance from wall'} (mm)</span>
                  <input type="number" value={state.wallDistanceMm} onChange={(e) => state.set({ wallDistanceMm: Number(e.target.value) || 45 })} /></label>
                <label className="field"><span>{tr ? 'Kol yüksekliği' : 'Arm height'} (mm)</span>
                  <input type="number" value={state.armHeightMm} onChange={(e) => state.set({ armHeightMm: Number(e.target.value) || 70 })} /></label>
                <label className="field"><span>{tr ? 'Kırlangıç boşluk' : 'Dovetail clearance'} (mm)</span>
                  <input type="number" step={0.1} value={state.dovetailClearanceMm} onChange={(e) => state.set({ dovetailClearanceMm: Number(e.target.value) || 0.5 })} /></label>
              </>
            )}
            <label className="field"><span>{tr ? 'Kablo deliği' : 'Cable hole'} (mm)</span>
              <input type="number" value={state.cableHoleMm} onChange={(e) => state.set({ cableHoleMm: Number(e.target.value) || 8 })} /></label>
          </section>

          <section className="product-block">
            <h2>{tr ? 'Yüz' : 'The face'}</h2>
            <div className="chip-row">
              <button type="button" className={state.face === 'acrylic' ? 'on' : ''} onClick={() => state.set({ face: 'acrylic' })}>{tr ? 'Akrilik' : 'Acrylic'}</button>
              <button type="button" className={state.face === 'printed' ? 'on' : ''} onClick={() => state.set({ face: 'printed' })}>{tr ? 'Baskılı' : 'Translucent printed'}</button>
            </div>
            <label className="field"><span>{tr ? 'Akrilik kalınlık' : 'Acrylic thickness'} (mm)</span>
              <input type="number" step={0.1} value={state.acrylicMm} onChange={(e) => state.set({ acrylicMm: Number(e.target.value) || 3 })} /></label>
            <label className="field"><span>{tr ? 'Baskı yüz kalınlık' : 'Printed face'} (mm)</span>
              <input type="number" step={0.1} value={state.printedFaceMm} onChange={(e) => state.set({ printedFaceMm: Number(e.target.value) || 1.2 })} /></label>
            <label className="field"><span>{tr ? 'Kapak örtüsü' : 'Lid cover'} (mm)</span>
              <input type="number" value={state.lidCoverMm} onChange={(e) => state.set({ lidCoverMm: Number(e.target.value) || 6 })} /></label>
            <label className="field"><span>{tr ? 'Kapak click' : 'Lid click'} (mm)</span>
              <input type="number" step={0.1} value={state.lidClickMm} onChange={(e) => state.set({ lidClickMm: Number(e.target.value) || 0.4 })} /></label>
            <label className="field"><span>{tr ? 'Kapak bindirme' : 'Lid overlap'} (mm)</span>
              <input type="number" value={state.lidOverlapMm} onChange={(e) => state.set({ lidOverlapMm: Number(e.target.value) || 7 })} /></label>
            <label className="check">
              <input type="checkbox" checked={state.innerLip} onChange={(e) => state.set({ innerLip: e.target.checked })} />
              <span>{tr ? 'İç dudak' : 'Inner lip'}</span>
            </label>
            {state.innerLip && (
              <label className="field"><span>{tr ? 'Dudak genişliği' : 'Lip width'} (mm)</span>
                <input type="number" value={state.lipWidthMm} onChange={(e) => state.set({ lipWidthMm: Number(e.target.value) || 3 })} /></label>
            )}
          </section>

          <section className="product-block">
            <h2>{tr ? 'Yüzdeki yazı' : 'Text on the face'}</h2>
            <label className="field"><span>{tr ? 'Metin' : 'Text'}</span>
              <input value={state.text} onChange={(e) => state.set({ text: e.target.value })} /></label>
            <label className="field"><span>{tr ? 'Harf yüksekliği' : 'Letter height'} (mm)</span>
              <input type="number" value={state.letterHeightMm} onChange={(e) => state.set({ letterHeightMm: Number(e.target.value) || 60 })} /></label>
            <label className="field"><span>{tr ? 'Dikey kaydır' : 'Move up/down'} (mm)</span>
              <input type="number" value={state.textOffsetYMm} onChange={(e) => state.set({ textOffsetYMm: Number(e.target.value) || 0 })} /></label>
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
            <label className="field"><span>{tr ? 'Logo genişliği' : 'Logo width'} (mm)</span>
              <input type="number" value={state.logoWidthMm} onChange={(e) => state.set({ logoWidthMm: Number(e.target.value) || 150 })} /></label>
          </section>

          <section className="product-block">
            <h2>{tr ? 'Işık' : 'The light'}</h2>
            <label className="check">
              <input type="checkbox" checked={state.ledMarks} onChange={(e) => state.set({ ledMarks: e.target.checked })} />
              <span>{tr ? 'LED şerit işaretleri' : 'LED strip marks'}</span>
            </label>
            <label className="field"><span>{tr ? 'Şerit alanı' : 'Strip area'} (mm)</span>
              <input type="number" value={state.ledStripWidthMm} onChange={(e) => state.set({ ledStripWidthMm: Number(e.target.value) || 10 })} /></label>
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

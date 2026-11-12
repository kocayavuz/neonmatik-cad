import { useEffect, useRef, useState } from 'react';
import { SimpleMeshView } from '../components/viewport/SimpleMeshView';
import { download, meshTo3mf, meshToStl, toOrigin } from '../geometry/export/files';
import { SAMPLE_LETTERS_SVG } from '../geometry/letters/buildLetters';
import { ProductShell } from '../shell/ProductShell';
import { useProject } from '../state/store';
import { useLetters } from './lettersStore';

export function LettersPage() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const fileRef = useRef<HTMLInputElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const state = useLetters();

  useEffect(() => {
    const incoming = sessionStorage.getItem('neonmatik-letters-svg');
    if (incoming) {
      sessionStorage.removeItem('neonmatik-letters-svg');
      state.loadSvg(incoming);
    } else {
      void state.rebuild();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exportStl = (all = true) => {
    const parts = state.result?.parts.filter((p) => p.export) ?? [];
    if (!parts.length) return;
    download('letters.stl', meshToStl(toOrigin(parts[0]!.mesh)), 'model/stl');
    if (all && parts[1]) download('letters-base.stl', meshToStl(toOrigin(parts[1].mesh)), 'model/stl');
  };

  const export3mf = () => {
    const parts = state.result?.parts.filter((p) => p.export) ?? [];
    if (!parts.length) return;
    const data = meshTo3mf(parts.map((p) => ({ name: p.name, mesh: toOrigin(p.mesh) })));
    download('letters.3mf', data, 'model/3mf');
  };

  return (
    <ProductShell
      route="letters"
      title={tr ? '3D HARFLER' : '3D LETTERS'}
      subtitle={tr ? 'Dolu SVG → ekstrüde gövde' : 'Filled SVG → extruded body'}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      actions={
        <>
          <button type="button" className="primary" disabled={!state.result} onClick={() => exportStl(true)}>
            {tr ? 'STL indir' : 'Download STL'}
          </button>
          <button type="button" disabled={!state.result} onClick={export3mf}>
            3MF
          </button>
        </>
      }
    >
      <div className="product-layout">
        <aside className="product-side">
          <section className="product-block">
            <h2>{tr ? 'SVG' : 'SVG'}</h2>
            <div className="action-stack">
              <button type="button" className="primary" onClick={() => fileRef.current?.click()}>
                {tr ? 'Dolu SVG yükle' : 'Upload filled SVG'}
              </button>
              <button type="button" onClick={() => state.loadSvg(SAMPLE_LETTERS_SVG)}>
                {tr ? 'Örnek harf' : 'Sample letters'}
              </button>
              <input
                ref={fileRef}
                hidden
                type="file"
                accept=".svg,image/svg+xml"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) f.text().then((t) => state.loadSvg(t));
                }}
              />
            </div>
            <p className="note">
              {tr
                ? 'Kapalı dolu path’ler gerekir. Workshop’tan outline da gönderebilirsiniz.'
                : 'Closed filled paths required. You can also send an outline from the workshop.'}
            </p>
          </section>

          <section className="product-block">
            <h2>{tr ? 'Boyut' : 'Size'}</h2>
            <label className="field">
              <span>{tr ? 'Hedef genişlik' : 'Target width'} (mm)</span>
              <input type="number" value={state.targetWidthMm} min={20} max={800} step={1} onChange={(e) => state.set({ targetWidthMm: Number(e.target.value) || 200 })} />
            </label>
            <label className="field">
              <span>{tr ? 'Derinlik' : 'Depth'} (mm)</span>
              <input type="number" value={state.depthMm} min={2} max={80} step={0.5} onChange={(e) => state.set({ depthMm: Number(e.target.value) || 20 })} />
            </label>
            <label className="field">
              <span>{tr ? 'Draft' : 'Draft'} (°)</span>
              <input type="number" value={state.draftDeg} min={0} max={8} step={0.5} onChange={(e) => state.set({ draftDeg: Number(e.target.value) || 0 })} />
            </label>
          </section>

          <section className="product-block">
            <h2>{tr ? 'Gövde' : 'Body'}</h2>
            <label className="check">
              <input type="checkbox" checked={state.hollow} onChange={(e) => state.set({ hollow: e.target.checked })} />
              <span>{tr ? 'İçi boş (shell)' : 'Hollow shell'}</span>
            </label>
            {state.hollow && (
              <label className="field">
                <span>{tr ? 'Duvar' : 'Wall'} (mm)</span>
                <input type="number" value={state.wallMm} min={0.8} max={8} step={0.1} onChange={(e) => state.set({ wallMm: Number(e.target.value) || 2 })} />
              </label>
            )}
            <label className="field">
              <span>{tr ? 'Taban payı' : 'Base margin'} (mm)</span>
              <input type="number" value={state.baseMarginMm} min={0} max={40} step={0.5} onChange={(e) => state.set({ baseMarginMm: Number(e.target.value) || 0 })} />
            </label>
            <label className="field">
              <span>{tr ? 'Taban yüksekliği' : 'Base height'} (mm)</span>
              <input type="number" value={state.baseHeightMm} min={0} max={20} step={0.5} onChange={(e) => state.set({ baseHeightMm: Number(e.target.value) || 0 })} />
            </label>
          </section>

          {state.result && (
            <dl className="stats compact">
              <div><dt>{tr ? 'Parça' : 'Parts'}</dt><dd>{state.result.parts.length}</dd></div>
              <div><dt>{tr ? 'Path' : 'Paths'}</dt><dd>{state.result.letterCount}</dd></div>
              <div><dt>{tr ? 'Boyut' : 'Size'}</dt><dd>{state.result.size.x.toFixed(0)}×{state.result.size.y.toFixed(0)}×{state.result.size.z.toFixed(0)}</dd></div>
            </dl>
          )}
          {state.status === 'building' && <p className="note">{tr ? 'Oluşturuluyor…' : 'Building…'}</p>}
          {state.error && <p className="warn">{state.error}</p>}
          {state.result?.warnings.map((w, i) => (
            <p key={i} className="note">{w}</p>
          ))}
        </aside>

        <main className="product-stage">
          {state.result ? (
            <SimpleMeshView
              lit
              lightColor="#ffd4a8"
              parts={state.result.parts.map((p) => ({
                id: p.id,
                mesh: p.mesh,
                color: p.color,
                emissive: p.id.startsWith('letters') ? '#ffc078' : '#000000',
                emissiveIntensity: p.id.startsWith('letters') ? 0.85 : 0,
              }))}
            />
          ) : (
            <div className="product-empty">{tr ? 'SVG yükleyin' : 'Upload an SVG'}</div>
          )}
        </main>
      </div>
    </ProductShell>
  );
}

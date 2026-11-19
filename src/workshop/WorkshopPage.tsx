import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { download } from '../geometry/export/files';
import { ProductShell } from '../shell/ProductShell';
import { useProject } from '../state/store';
import { ledCutMarks, strokeLabel, strokeLengthMm, strokesToFilledSvg, strokesToMonolineSvg } from './exportSvg';
import { bakeWorkshopText, WORKSHOP_FONTS } from './textStrokes';
import { emptyDoc, polygonPoints, uid, type Pt, type Stroke, type WorkshopDoc, type WorkshopTool } from './types';

const SNAP = 1;

function snap(v: number): number {
  return Math.round(v / SNAP) * SNAP;
}

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function WorkshopPage() {
  const setSvg = useProject((s) => s.setSvg);
  const setStage = useProject((s) => s.setStage);
  const locale = useProject((s) => s.locale);

  const [doc, setDoc] = useState<WorkshopDoc>(() => emptyDoc());
  const [tool, setTool] = useState<WorkshopTool>('pen');
  const [draft, setDraft] = useState<Stroke | null>(null);
  const [penPts, setPenPts] = useState<Pt[]>([]);
  const [history, setHistory] = useState<WorkshopDoc[]>([]);
  const [future, setFuture] = useState<WorkshopDoc[]>([]);
  const [zoom, setZoom] = useState(1.2);
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [panning, setPanning] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [measure, setMeasure] = useState<{ a: Pt; b: Pt } | null>(null);
  const [shapeNode, setShapeNode] = useState<{ strokeId: string; index: number } | null>(null);
  const [textBusy, setTextBusy] = useState(false);
  const dragRef = useRef<{
    mode: 'pan' | 'draw' | 'move' | 'node' | 'measure';
    last: Pt;
    origin?: Pt;
    startStroke?: Stroke;
    moved?: boolean;
    before?: WorkshopDoc;
    nodeIndex?: number;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);

  const tr = locale === 'tr';

  const pushHistory = useCallback((next: WorkshopDoc) => {
    setHistory((h) => [...h.slice(-40), doc]);
    setFuture([]);
    setDoc(next);
  }, [doc]);

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      const prev = h[h.length - 1]!;
      setFuture((f) => [doc, ...f]);
      setDoc(prev);
      return h.slice(0, -1);
    });
  };
  const redo = () => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0]!;
      setHistory((h) => [...h, doc]);
      setDoc(next);
      return f.slice(1);
    });
  };

  const clientToMm = useCallback((clientX: number, clientY: number): Pt | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const local = pt.matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
  }, []);

  const collectStrokes = () => {
    const all = [...doc.strokes];
    if (draft) all.push(draft);
    if (penPts.length >= 2) all.push({ id: uid(), kind: 'path', points: penPts, closed: false });
    return all;
  };

  const finishPen = useCallback((closed: boolean) => {
    if (penPts.length < 2) {
      setPenPts([]);
      return;
    }
    const stroke: Stroke = { id: uid(), kind: 'path', points: penPts, closed };
    pushHistory({ ...doc, strokes: [...doc.strokes, stroke], selectedId: stroke.id });
    setPenPts([]);
  }, [doc, penPts, pushHistory]);

  const sendToGenerator = () => {
    const all = collectStrokes();
    if (!all.length) return;
    setSvg(strokesToMonolineSvg(all), 'workshop.svg');
    setStage('design');
    window.location.hash = '#/generator';
  };

  const sendToLetters = () => {
    const all = collectStrokes();
    if (!all.length) return;
    const svg = strokesToFilledSvg(all);
    sessionStorage.setItem('neonmatik-letters-svg', svg);
    window.location.hash = '#/letters';
  };

  const exportCnc = () => {
    const all = collectStrokes();
    if (!all.length) return;
    download('cnc-outline.svg', strokesToFilledSvg(all), 'image/svg+xml');
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (e.key === 'Escape') {
        setPenPts([]);
        setDraft(null);
        setMeasure(null);
        setTool('select');
        return;
      }
      if (e.key === 'Enter' && tool === 'pen' && penPts.length >= 2) {
        e.preventDefault();
        finishPen(false);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && doc.selectedId && (tool === 'select' || tool === 'erase')) {
        e.preventDefault();
        pushHistory({ ...doc, strokes: doc.strokes.filter((s) => s.id !== doc.selectedId), selectedId: null });
      }
      const map: Record<string, WorkshopTool> = {
        v: 'select',
        a: 'select',
        s: 'shape',
        p: 'pen',
        t: 'text',
        l: 'line',
        r: 'rect',
        e: 'ellipse',
        c: 'ellipse',
        g: 'polygon',
        m: 'measure',
        h: 'hand',
        i: 'image',
        x: 'erase',
      };
      const t = map[e.key.toLowerCase()];
      if (t && !meta && !(e.target instanceof HTMLInputElement)) {
        setTool(t);
        setPenPts([]);
        setDraft(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onPointerDown = (e: React.PointerEvent) => {
    const mm = clientToMm(e.clientX, e.clientY);
    if (!mm) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);

    if (tool === 'hand' || e.button === 1 || (e.button === 0 && e.altKey)) {
      dragRef.current = { mode: 'pan', last: { x: e.clientX, y: e.clientY } };
      setPanning(true);
      return;
    }

    const p = { x: snap(mm.x), y: snap(mm.y) };

    if (tool === 'measure') {
      setMeasure({ a: p, b: p });
      dragRef.current = { mode: 'measure', last: p, origin: p };
      return;
    }

    if (tool === 'select' || tool === 'erase') {
      const hit = hitTest(doc.strokes, mm, Math.max(2, doc.thicknessMm * 0.6));
      if (hit) {
        if (tool === 'erase') {
          pushHistory({ ...doc, strokes: doc.strokes.filter((s) => s.id !== hit.id), selectedId: null });
          return;
        }
        const before = { ...doc, selectedId: hit.id };
        setDoc(before);
        dragRef.current = { mode: 'move', last: p, origin: p, startStroke: structuredClone(hit), before };
      } else setDoc({ ...doc, selectedId: null });
      return;
    }

    if (tool === 'shape') {
      const hit = hitTest(doc.strokes, mm, Math.max(2, doc.thicknessMm * 0.6));
      if (hit && hit.kind === 'path') {
        let best = 0;
        let bestD = Infinity;
        hit.points.forEach((pt, i) => {
          const d = dist(pt, mm);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        });
        if (bestD < 8) {
          setShapeNode({ strokeId: hit.id, index: best });
          setDoc({ ...doc, selectedId: hit.id });
          dragRef.current = { mode: 'node', last: p, nodeIndex: best, before: doc };
          return;
        }
      }
      if (hit) setDoc({ ...doc, selectedId: hit.id });
      return;
    }

    if (tool === 'pen') {
      if (penPts.length >= 3 && dist(p, penPts[0]!) < 3) {
        finishPen(true);
        return;
      }
      setPenPts((pts) => [...pts, p]);
      return;
    }

    if (tool === 'text') {
      if (textBusy) return;
      const value = doc.textValue.trim();
      if (!value) return;
      setTextBusy(true);
      void bakeWorkshopText({
        text: value,
        fontId: doc.textFontId,
        sizeMm: doc.textSizeMm,
        origin: p,
        letterSpacing: doc.textLetterSpacing,
        letterWidth: doc.textLetterWidth,
      })
        .then((baked) => {
          if (!baked.length) return;
          pushHistory({
            ...doc,
            strokes: [...doc.strokes, ...baked],
            selectedId: baked[baked.length - 1]!.id,
          });
        })
        .catch(() => {
          /* font fetch failed */
        })
        .finally(() => setTextBusy(false));
      return;
    }

    if (tool === 'line') {
      setDraft({ id: uid(), kind: 'line', a: p, b: p });
      dragRef.current = { mode: 'draw', last: p };
      return;
    }
    if (tool === 'rect') {
      setDraft({ id: uid(), kind: 'rect', x: p.x, y: p.y, w: 0, h: 0 });
      dragRef.current = { mode: 'draw', last: p, origin: p };
      return;
    }
    if (tool === 'ellipse') {
      setDraft({ id: uid(), kind: 'ellipse', cx: p.x, cy: p.y, rx: 0, ry: 0 });
      dragRef.current = { mode: 'draw', last: p, origin: p };
      return;
    }
    if (tool === 'polygon') {
      setDraft({ id: uid(), kind: 'polygon', cx: p.x, cy: p.y, r: 0, sides: doc.polygonSides });
      dragRef.current = { mode: 'draw', last: p, origin: p };
      return;
    }
    if (tool === 'image' || tool === 'led') {
      if (tool === 'image') imageRef.current?.click();
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const mm = clientToMm(e.clientX, e.clientY);
    if (mm) setCursor({ x: mm.x, y: mm.y });
    const drag = dragRef.current;
    if (!drag) return;

    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.last.x;
      const dy = e.clientY - drag.last.y;
      drag.last = { x: e.clientX, y: e.clientY };
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      return;
    }
    if (!mm) return;
    const p = { x: snap(mm.x), y: snap(mm.y) };

    if (drag.mode === 'measure' && measure) {
      setMeasure({ a: measure.a, b: p });
      return;
    }

    if (drag.mode === 'node' && drag.nodeIndex != null && doc.selectedId) {
      drag.moved = true;
      setDoc((cur) => ({
        ...cur,
        strokes: cur.strokes.map((s) => {
          if (s.id !== cur.selectedId || s.kind !== 'path') return s;
          const points = s.points.map((pt, i) => (i === drag.nodeIndex ? p : pt));
          return { ...s, points };
        }),
      }));
      return;
    }

    if (drag.mode === 'move' && drag.startStroke && doc.selectedId) {
      const dx = p.x - drag.origin!.x;
      const dy = p.y - drag.origin!.y;
      drag.moved = true;
      setDoc((cur) => ({
        ...cur,
        strokes: cur.strokes.map((s) => (s.id === cur.selectedId ? translateStroke(drag.startStroke!, dx, dy) : s)),
      }));
      return;
    }

    if (drag.mode === 'draw' && draft) {
      if (draft.kind === 'line') setDraft({ ...draft, b: p });
      else if (draft.kind === 'rect' && drag.origin) {
        setDraft({ ...draft, x: drag.origin.x, y: drag.origin.y, w: p.x - drag.origin.x, h: p.y - drag.origin.y });
      } else if (draft.kind === 'ellipse' && drag.origin) {
        setDraft({
          ...draft,
          cx: (drag.origin.x + p.x) / 2,
          cy: (drag.origin.y + p.y) / 2,
          rx: Math.abs(p.x - drag.origin.x) / 2,
          ry: Math.abs(p.y - drag.origin.y) / 2,
        });
      } else if (draft.kind === 'polygon' && drag.origin) {
        setDraft({ ...draft, r: dist(drag.origin, p) });
      }
    }
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (drag?.mode === 'move' || drag?.mode === 'node') {
      if (drag.moved && drag.before) {
        setHistory((h) => [...h.slice(-40), drag.before!]);
        setFuture([]);
      }
      return;
    }
    if (drag?.mode === 'measure') return;
    if (drag?.mode === 'draw' && draft) {
      const ok =
        (draft.kind === 'line' && dist(draft.a, draft.b) > 0.5) ||
        (draft.kind === 'rect' && Math.abs(draft.w) > 0.5 && Math.abs(draft.h) > 0.5) ||
        (draft.kind === 'ellipse' && draft.rx > 0.5 && draft.ry > 0.5) ||
        (draft.kind === 'polygon' && draft.r > 0.5);
      if (ok) pushHistory({ ...doc, strokes: [...doc.strokes, draft], selectedId: draft.id });
      setDraft(null);
    }
  };

  const canSend = doc.strokes.length > 0 || !!draft || penPts.length >= 2;
  const grid = useMemo(() => buildGrid(doc.bedW, doc.bedH, 10), [doc.bedW, doc.bedH]);
  const liveStroke: Stroke | null =
    tool === 'pen' && penPts.length
      ? { id: 'draft-pen', kind: 'path', points: cursor ? [...penPts, { x: snap(cursor.x), y: snap(cursor.y) }] : penPts, closed: false }
      : draft;

  // Lean tool rail — shapes live under one button + bar chips.
  const tools: { id: WorkshopTool; key: string; label: string }[] = [
    { id: 'select', key: 'V', label: tr ? 'Seç' : 'Select' },
    { id: 'pen', key: 'P', label: tr ? 'Kalem' : 'Pen' },
    { id: 'text', key: 'T', label: tr ? 'Yazı' : 'Text' },
    { id: 'rect', key: 'R', label: tr ? 'Şekil' : 'Shape' },
    { id: 'measure', key: 'M', label: tr ? 'Ölçü' : 'Measure' },
    { id: 'image', key: 'I', label: tr ? 'Görsel' : 'Image' },
    { id: 'led', key: 'D', label: tr ? 'LED' : 'LED' },
    { id: 'erase', key: 'X', label: tr ? 'Sil' : 'Erase' },
    { id: 'hand', key: 'H', label: tr ? 'El' : 'Hand' },
  ];
  const shapeTools: { id: WorkshopTool; label: string }[] = [
    { id: 'line', label: tr ? 'Çizgi' : 'Line' },
    { id: 'rect', label: tr ? 'Dikdörtgen' : 'Rect' },
    { id: 'ellipse', label: tr ? 'Elips' : 'Ellipse' },
    { id: 'polygon', label: tr ? 'Çokgen' : 'Poly' },
    { id: 'shape', label: tr ? 'Düğüm' : 'Nodes' },
  ];
  const shapeActive = shapeTools.some((s) => s.id === tool);

  return (
    <ProductShell
      route="workshop"
      title={tr ? 'ÇİZİM ATÖLYESİ' : 'SIGN WORKSHOP'}
      subtitle={tr ? 'Tek çizgi SVG · neon / harf / CNC' : 'Monoline SVG · neon / letters / CNC'}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      actions={
        <>
          <button type="button" onClick={() => { pushHistory({ ...emptyDoc(), bedW: doc.bedW, bedH: doc.bedH }); setPenPts([]); setDraft(null); }}>
            {tr ? 'Sıfırdan başla' : 'Start from scratch'}
          </button>
          <button type="button" className="primary workshop-send" disabled={!canSend} onClick={sendToGenerator}>
            {tr ? 'Neon’a gönder' : 'Send to neon'}
          </button>
          <button type="button" disabled={!canSend} onClick={sendToLetters}>
            {tr ? '3D harfe gönder' : 'Send to 3D letters'}
          </button>
        </>
      }
    >
      <div className={`workshop workshop-embedded ${fullscreen ? 'workshop-fs' : ''}`}>
        <aside className="workshop-tools" aria-label="Tools">
          {tools.map((item) => {
            const isShapeEntry = item.id === 'rect';
            const on = isShapeEntry ? shapeActive : tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={on ? 'on' : ''}
                title={`${item.label} (${item.key})`}
                onClick={() => {
                  setTool(item.id);
                  setPenPts([]);
                  setDraft(null);
                  if (item.id === 'image') imageRef.current?.click();
                }}
              >
                <span>{item.label}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => { setZoom(1.2); setPan({ x: 40, y: 40 }); }}>
            <span>{tr ? 'Sığdır' : 'Fit'}</span>
          </button>
        </aside>

        <section className="workshop-stage">
          <div className="workshop-bar">
            <button type="button" onClick={undo} disabled={!history.length}>{tr ? 'Geri' : 'Undo'}</button>
            <button type="button" onClick={redo} disabled={!future.length}>{tr ? 'İleri' : 'Redo'}</button>
            <label className="workshop-thick">
              <span>{tr ? 'Kalınlık' : 'Thickness'}</span>
              <input type="number" min={1} max={20} step={0.1} value={doc.thicknessMm} onChange={(e) => setDoc({ ...doc, thicknessMm: Number(e.target.value) || 6.2 })} />
              <span>mm</span>
            </label>
            {shapeActive && (
              <div className="workshop-text-panel" role="group" aria-label={tr ? 'Şekil' : 'Shape'}>
                {shapeTools.map((s) => (
                  <button key={s.id} type="button" className={tool === s.id ? 'on' : ''} onClick={() => setTool(s.id)}>
                    {s.label}
                  </button>
                ))}
                {tool === 'polygon' && (
                  <label className="workshop-thick">
                    <span>{tr ? 'Kenar' : 'Sides'}</span>
                    <input type="number" min={3} max={16} value={doc.polygonSides} onChange={(e) => setDoc({ ...doc, polygonSides: Number(e.target.value) || 6 })} />
                  </label>
                )}
              </div>
            )}
            {tool === 'led' && (
              <label className="workshop-thick">
                <span>{tr ? 'LED run' : 'LED run'}</span>
                <input type="number" min={50} max={5000} step={10} value={doc.ledRunMm} onChange={(e) => setDoc({ ...doc, ledRunMm: Number(e.target.value) || 500 })} />
                <span>mm</span>
              </label>
            )}
            {tool === 'text' && (
              <div className="workshop-text-panel" role="group" aria-label={tr ? 'Yazı' : 'Text'}>
                <label className="workshop-thick workshop-text-input">
                  <span>{tr ? 'Metin' : 'Text'}</span>
                  <input
                    type="text"
                    value={doc.textValue}
                    onChange={(e) => setDoc({ ...doc, textValue: e.target.value })}
                    placeholder="VIYOLED"
                  />
                </label>
                <label className="workshop-thick">
                  <span>{tr ? 'Font' : 'Font'}</span>
                  <select value={doc.textFontId} onChange={(e) => setDoc({ ...doc, textFontId: e.target.value })}>
                    {WORKSHOP_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.monoline ? `◆ ${f.name}` : f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="workshop-thick">
                  <span>{tr ? 'Boy' : 'Height'}</span>
                  <input
                    type="number"
                    min={8}
                    max={160}
                    step={1}
                    value={doc.textSizeMm}
                    onChange={(e) => setDoc({ ...doc, textSizeMm: Number(e.target.value) || 36 })}
                  />
                  <span>mm</span>
                </label>
                <label className="workshop-thick">
                  <span>{tr ? 'En' : 'Width'}</span>
                  <input
                    type="number"
                    min={0.5}
                    max={1.8}
                    step={0.05}
                    value={doc.textLetterWidth}
                    onChange={(e) => setDoc({ ...doc, textLetterWidth: Number(e.target.value) || 1 })}
                  />
                  <span>×</span>
                </label>
                <label className="workshop-thick">
                  <span>{tr ? 'Aralık' : 'Spacing'}</span>
                  <input
                    type="number"
                    min={-0.1}
                    max={0.6}
                    step={0.02}
                    value={doc.textLetterSpacing}
                    onChange={(e) => setDoc({ ...doc, textLetterSpacing: Number(e.target.value) || 0 })}
                  />
                  <span>em</span>
                </label>
              </div>
            )}
            <div className="workshop-bar-spacer" />
            <button type="button" onClick={() => fileRef.current?.click()}>{tr ? 'SVG aç' : 'Open SVG'}</button>
            <button type="button" disabled={!canSend} onClick={exportCnc}>{tr ? 'CNC outline' : 'Cut outline'}</button>
            <input ref={fileRef} hidden type="file" accept=".svg,image/svg+xml" onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              file.text().then((text) => { setSvg(text, file.name); setStage('design'); window.location.hash = '#/generator'; });
            }} />
            <input ref={imageRef} hidden type="file" accept="image/*" onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => pushHistory({ ...doc, bgImage: String(reader.result) });
              reader.readAsDataURL(file);
              setTool('pen');
            }} />
          </div>

          <div className="workshop-canvas-wrap" onWheel={(e) => { e.preventDefault(); setZoom((z) => Math.min(8, Math.max(0.25, z * (e.deltaY > 0 ? 0.9 : 1.1)))); }}>
            <svg
              ref={svgRef}
              className={`workshop-canvas ${panning ? 'panning' : ''} tool-${tool}`}
              width="100%"
              height="100%"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={() => setCursor(null)}
              onDoubleClick={() => { if (tool === 'pen' && penPts.length >= 2) finishPen(false); }}
            >
              <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
                <rect x={0} y={0} width={doc.bedW} height={doc.bedH} className="workshop-bed" />
                {doc.bgImage && <image href={doc.bgImage} x={0} y={0} width={doc.bedW} height={doc.bedH} opacity={doc.bgOpacity} preserveAspectRatio="xMidYMid meet" />}
                <g className="workshop-grid">{grid}</g>
                {doc.strokes.map((s) => (
                  <g key={s.id}>
                    <StrokeEl stroke={s} thickness={doc.thicknessMm} selected={s.id === doc.selectedId} />
                    {(tool === 'led' || doc.selectedId === s.id) && ledCutMarks(s, doc.ledRunMm).map((m, i) => (
                      <circle key={i} cx={m.x} cy={m.y} r={1.4 / zoom} className="workshop-led-mark" />
                    ))}
                    {tool === 'shape' && s.kind === 'path' && s.id === doc.selectedId && s.points.map((pt, i) => (
                      <circle key={i} cx={pt.x} cy={pt.y} r={(shapeNode?.index === i ? 2.2 : 1.4) / zoom} className="workshop-node" />
                    ))}
                  </g>
                ))}
                {liveStroke && <StrokeEl stroke={liveStroke} thickness={doc.thicknessMm} selected draft />}
                {tool === 'pen' && penPts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={1.2 / zoom} className="workshop-node" />)}
                {measure && (
                  <g className="workshop-measure">
                    <line x1={measure.a.x} y1={measure.a.y} x2={measure.b.x} y2={measure.b.y} />
                    <text x={(measure.a.x + measure.b.x) / 2} y={(measure.a.y + measure.b.y) / 2 - 2} fontSize={10 / zoom}>
                      {dist(measure.a, measure.b).toFixed(1)} mm
                    </text>
                  </g>
                )}
              </g>
            </svg>
            <div className="workshop-hud">
              <span>X {cursor ? cursor.x.toFixed(1) : '—'} · Y {cursor ? cursor.y.toFixed(1) : '—'}</span>
              <span>
                {tool === 'pen'
                  ? tr ? 'Tıkla = nokta · Enter/çift tık = bitir' : 'Click = point · Enter/double-click = finish'
                  : tool === 'text'
                    ? textBusy
                      ? tr ? 'Yazı yerleştiriliyor…' : 'Placing text…'
                      : tr ? 'Metni yaz, font seç, tıkla = yerleştir' : 'Type text, pick font, click to place'
                    : tool === 'measure'
                      ? tr ? 'Sürükleyerek ölç' : 'Drag to measure'
                      : tr ? 'Sürükleyerek çiz' : 'Drag to draw'}
              </span>
              <span>mm · {Math.round(zoom * 100)}%</span>
            </div>
          </div>
        </section>

        <aside className="workshop-objects">
          <h2>{tr ? 'NESNELER' : 'OBJECTS'}</h2>
          {doc.strokes.length === 0 ? (
            <p className="workshop-empty">{tr ? 'Çizdiklerin burada görünür.' : 'What you draw shows up here.'}</p>
          ) : (
            <ul>
              {doc.strokes.map((s, i) => (
                <li key={s.id}>
                  <button type="button" className={doc.selectedId === s.id ? 'on' : ''} onClick={() => { setDoc({ ...doc, selectedId: s.id }); setTool('select'); }}>
                    {strokeLabel(s, i)} · {strokeLengthMm(s).toFixed(0)} mm
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="danger-ghost" disabled={!doc.selectedId} onClick={() => pushHistory({ ...doc, strokes: doc.strokes.filter((s) => s.id !== doc.selectedId), selectedId: null })}>
            {tr ? 'Seçileni sil' : 'Delete selected'}
          </button>
          <button type="button" className="danger-ghost" disabled={!doc.strokes.length} onClick={() => { pushHistory({ ...doc, strokes: [], selectedId: null, bgImage: null }); setPenPts([]); setDraft(null); }}>
            {tr ? 'Tüm çizgileri sil' : 'Delete every stroke'}
          </button>
          {(() => {
            const pts = doc.strokes.flatMap((s) => {
              if (s.kind === 'path') return s.points;
              if (s.kind === 'line') return [s.a, s.b];
              if (s.kind === 'rect') return [{ x: s.x, y: s.y }, { x: s.x + s.w, y: s.y + s.h }];
              if (s.kind === 'ellipse') return [{ x: s.cx - s.rx, y: s.cy - s.ry }, { x: s.cx + s.rx, y: s.cy + s.ry }];
              if (s.kind === 'polygon') return polygonPoints(s.cx, s.cy, s.r, s.sides);
              return [];
            });
            if (pts.length < 2) return null;
            const xs = pts.map((p) => p.x);
            const ys = pts.map((p) => p.y);
            const w = Math.max(...xs) - Math.min(...xs);
            const h = Math.max(...ys) - Math.min(...ys);
            return (
              <p className="note">
                {tr ? 'En' : 'W'} {w.toFixed(0)} × {tr ? 'Boy' : 'H'} {h.toFixed(0)} mm
              </p>
            );
          })()}
          <p className="note">{tr ? 'LED: yeşil noktalar kesim yeridir.' : 'LED: green dots mark cut points.'}</p>
        </aside>
      </div>
    </ProductShell>
  );
}

function translateStroke(stroke: Stroke, dx: number, dy: number): Stroke {
  switch (stroke.kind) {
    case 'path':
      return { ...stroke, points: stroke.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    case 'line':
      return { ...stroke, a: { x: stroke.a.x + dx, y: stroke.a.y + dy }, b: { x: stroke.b.x + dx, y: stroke.b.y + dy } };
    case 'rect':
      return { ...stroke, x: stroke.x + dx, y: stroke.y + dy };
    case 'ellipse':
      return { ...stroke, cx: stroke.cx + dx, cy: stroke.cy + dy };
    case 'polygon':
      return { ...stroke, cx: stroke.cx + dx, cy: stroke.cy + dy };
  }
}

function hitTest(strokes: Stroke[], p: Pt, tol: number): Stroke | null {
  for (let i = strokes.length - 1; i >= 0; i--) {
    if (nearStroke(strokes[i]!, p, tol)) return strokes[i]!;
  }
  return null;
}

function nearStroke(stroke: Stroke, p: Pt, tol: number): boolean {
  const pts =
    stroke.kind === 'path' ? stroke.points
      : stroke.kind === 'line' ? [stroke.a, stroke.b]
        : stroke.kind === 'polygon' ? polygonPoints(stroke.cx, stroke.cy, stroke.r, stroke.sides)
          : stroke.kind === 'ellipse'
            ? Array.from({ length: 24 }, (_, i) => {
              const a = (i / 24) * Math.PI * 2;
              return { x: stroke.cx + Math.cos(a) * stroke.rx, y: stroke.cy + Math.sin(a) * stroke.ry };
            })
            : [
              { x: stroke.x, y: stroke.y },
              { x: stroke.x + stroke.w, y: stroke.y },
              { x: stroke.x + stroke.w, y: stroke.y + stroke.h },
              { x: stroke.x, y: stroke.y + stroke.h },
            ];
  for (let i = 1; i < pts.length; i++) if (distToSeg(p, pts[i - 1]!, pts[i]!) <= tol) return true;
  if (pts.length > 2 && distToSeg(p, pts[pts.length - 1]!, pts[0]!) <= tol) return true;
  return false;
}

function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return dist(p, a);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

function buildGrid(w: number, h: number, step: number) {
  const lines: ReactNode[] = [];
  for (let x = 0; x <= w; x += step) lines.push(<line key={`vx${x}`} x1={x} y1={0} x2={x} y2={h} className={x % 50 === 0 ? 'maj' : 'min'} />);
  for (let y = 0; y <= h; y += step) lines.push(<line key={`hy${y}`} x1={0} y1={y} x2={w} y2={y} className={y % 50 === 0 ? 'maj' : 'min'} />);
  return lines;
}

function StrokeEl({ stroke, thickness, selected, draft }: { stroke: Stroke; thickness: number; selected?: boolean; draft?: boolean }) {
  const common = {
    fill: 'none' as const,
    strokeWidth: thickness,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: `workshop-stroke${selected ? ' selected' : ''}${draft ? ' draft' : ''}`,
  };
  switch (stroke.kind) {
    case 'path': {
      const points = stroke.points.map((p) => `${p.x},${p.y}`).join(' ');
      return stroke.closed ? <polygon {...common} points={points} /> : <polyline {...common} points={points} />;
    }
    case 'line':
      return <line {...common} x1={stroke.a.x} y1={stroke.a.y} x2={stroke.b.x} y2={stroke.b.y} />;
    case 'rect':
      return <rect {...common} x={Math.min(stroke.x, stroke.x + stroke.w)} y={Math.min(stroke.y, stroke.y + stroke.h)} width={Math.abs(stroke.w)} height={Math.abs(stroke.h)} />;
    case 'ellipse':
      return <ellipse {...common} cx={stroke.cx} cy={stroke.cy} rx={stroke.rx} ry={stroke.ry} />;
    case 'polygon': {
      const points = polygonPoints(stroke.cx, stroke.cy, stroke.r, stroke.sides).map((p) => `${p.x},${p.y}`).join(' ');
      return <polygon {...common} points={points} />;
    }
  }
}

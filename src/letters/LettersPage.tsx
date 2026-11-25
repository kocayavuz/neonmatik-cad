import { useEffect, useMemo, useRef, useState } from 'react';
import { SliderField } from '../components/controls/SliderField';
import { runLettersScreenshot } from '../components/viewport/ScreenshotCapture';
import { SimpleMeshView } from '../components/viewport/SimpleMeshView';
import { FONT_CATALOG } from '../design/fontCatalog';
import { download, meshTo3mf, meshToStl, toOrigin } from '../geometry/export/files';
import {
  COVER_FITS,
  LIGHTING_STYLES,
  type CoverFitId,
  type LightingId,
} from '../geometry/letters/buildLetters';
import { packPartsOnBed } from '../geometry/letters/packOnBed';
import { LED_PRESETS, MATERIAL_PRESETS, SAMPLE_SIGN_TEXT } from '../types/project';
import {
  LetraDropZone,
  LetraEditorShell,
  LetraStyleGrid,
  type LetraPanelId,
} from '../shell/LetraEditorShell';
import type { ParamPhase } from '../state/paramCommit';
import { useProject } from '../state/store';
import { applyLettersPresetData, LED_PLATE_COLOR, useLetters } from './lettersStore';

const PRESETS_KEY = 'neonmatik-letters-presets';

export function LettersPage() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const [panel, setPanel] = useState<LetraPanelId>('source');
  const [sourceTab, setSourceTab] = useState<'svg' | 'text'>('text');
  const [fullscreen, setFullscreen] = useState(false);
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

  const look = state.look;
  const slicer = look.viewMode === 'slicer';
  const viewParts = useMemo(() => {
    const parts = state.result?.parts ?? [];
    const frontLit = state.lighting === 'front';
    const gap = !slicer && look.exploded ? look.explodeGap : 0;
    return parts.map((p) => {
      const hidden = !!state.hiddenRoles[p.role];
      const color =
        p.role === 'led' ? LED_PLATE_COLOR : p.role === 'face' ? look.faceColor : p.role === 'back' ? look.backColor : p.color;
      const glowFace = !slicer && look.ledOn && frontLit && p.role === 'face';
      const glowBack = !slicer && look.ledOn && !frontLit && (p.role === 'back' || p.role === 'led');
      const offsetZ =
        p.role === 'face' ? gap * 2 : p.role === 'led' ? gap : 0;
      return {
        id: p.id,
        mesh: p.mesh,
        color,
        visible: !hidden,
        emissive: glowFace ? look.ledColor : glowBack ? look.ledColor : '#000000',
        emissiveIntensity: glowFace ? 0.35 + (look.brightness / 100) * 0.7 : glowBack ? 0.25 + (look.brightness / 100) * 0.5 : 0,
        offsetZ,
      };
    });
  }, [state.result, state.hiddenRoles, state.lighting, look, slicer]);

  const bedPack = useMemo(() => {
    if (!slicer) return null;
    return packPartsOnBed(
      viewParts.map((p) => ({ id: p.id, mesh: p.mesh, color: p.color, visible: p.visible })),
      { x: look.bedX, y: look.bedY, z: look.bedZ },
      look.bedGap,
    );
  }, [slicer, viewParts, look.bedX, look.bedY, look.bedZ, look.bedGap]);

  const stageParts = useMemo(() => {
    if (!bedPack) return viewParts;
    return bedPack.parts.map((p) => ({
      id: p.id,
      mesh: p.mesh,
      color: p.color,
      visible: p.visible,
      position: p.position,
      offsetZ: 0,
      emissive: '#000000',
      emissiveIntensity: 0,
    }));
  }, [bedPack, viewParts]);

  return (
    <LetraEditorShell
      panel={panel}
      onPanel={setPanel}
      projectName={state.text?.trim() || (tr ? 'Adsız' : 'Untitled')}
      locale={locale}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      leftTools={
        <>
          <button
            type="button"
            className={look.exploded ? 'on' : ''}
            title={tr ? 'Katmanları ayır (patlat)' : 'Explode layers'}
            aria-pressed={look.exploded}
            onClick={() => state.setLook({ exploded: !look.exploded })}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M12 3l8 4-8 4-8-4 8-4zM4 11l8 4 8-4M4 15l8 4 8-4" />
            </svg>
          </button>
          <button
            type="button"
            title={tr ? 'Katman paneli' : 'Layers panel'}
            onClick={() => setPanel('layers')}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
          </button>
          <button
            type="button"
            className={look.ledOn ? 'on' : ''}
            title={look.ledOn ? (tr ? 'LED kapat' : 'LED off') : tr ? 'LED aç' : 'LED on'}
            aria-pressed={look.ledOn}
            onClick={() => state.setLook({ ledOn: !look.ledOn })}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M17.7 6.3l1.4-1.4M4.9 19.1l1.4-1.4" />
            </svg>
          </button>
          <button
            type="button"
            className={slicer ? 'on' : ''}
            title={tr ? 'Slicer tabla önizleme' : 'Slicer bed preview'}
            aria-pressed={slicer}
            onClick={() => state.setLook({ viewMode: slicer ? 'assembly' : 'slicer' })}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7">
              <rect x="3" y="5" width="18" height="14" rx="1.5" />
              <path d="M3 15h18M8 5v10M14 5v10" />
            </svg>
          </button>
        </>
      }
      actions={
        <>
          <button
            type="button"
            className="header-shot-btn"
            title={tr ? 'Ekran fotoğrafı' : 'Screenshot'}
            aria-label={tr ? 'Ekran fotoğrafı' : 'Screenshot'}
            disabled={!state.result}
            onClick={() => runLettersScreenshot(state.text?.trim() || 'letters')}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                fill="currentColor"
                d="M9 3.5 7.8 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2.8L15 3.5H9Zm3 4.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 1.75a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5Z"
              />
            </svg>
          </button>
          <button type="button" className="letra-cta" disabled={!state.result} onClick={exportAll}>
            {tr ? 'İndir' : 'Download'}
          </button>
        </>
      }
      stageBar={
        <>
          <div className="letra-view-toggle" role="radiogroup" aria-label={tr ? 'Görünüm' : 'View'}>
            <button
              type="button"
              className={!slicer ? 'on' : ''}
              aria-pressed={!slicer}
              onClick={() => state.setLook({ viewMode: 'assembly' })}
            >
              {tr ? 'Montaj' : 'Assembly'}
            </button>
            <button
              type="button"
              className={slicer ? 'on' : ''}
              aria-pressed={slicer}
              onClick={() => state.setLook({ viewMode: 'slicer' })}
            >
              {tr ? 'Slicer' : 'Slicer'}
            </button>
          </div>
          <span className="note">
            {state.status === 'building'
              ? tr
                ? 'Oluşturuluyor…'
                : 'Building…'
              : slicer && bedPack
                ? `${look.bedX.toFixed(0)}×${look.bedY.toFixed(0)}×${look.bedZ.toFixed(0)} mm · ${
                    bedPack.fits
                      ? tr
                        ? 'sığdı'
                        : 'fits'
                      : tr
                        ? 'taştı'
                        : 'overflow'
                  }`
                : state.result
                  ? `${state.result.size.x.toFixed(0)}×${state.result.size.y.toFixed(0)}×${state.result.size.z.toFixed(0)} mm`
                  : '—'}
          </span>
          {!slicer && (
            <button
              type="button"
              className={`letra-led-toggle ${look.ledOn ? 'on' : ''}`}
              aria-pressed={look.ledOn}
              title={look.ledOn ? (tr ? 'LED kapat' : 'Turn LED off') : tr ? 'LED aç' : 'Turn LED on'}
              onClick={() => state.setLook({ ledOn: !look.ledOn })}
            >
              <span className="letra-led-dot" aria-hidden />
              LED
            </button>
          )}
          {slicer && bedPack && !bedPack.fits ? (
            <span className="warn">
              {tr ? 'Parçalar tablaya sığmıyor — boyutu büyütün' : 'Parts overflow the bed — increase size'}
            </span>
          ) : null}
          {state.error && <span className="warn">{state.error}</span>}
        </>
      }
      stage={
        state.result ? (
          <SimpleMeshView
            lit={!slicer && look.ledOn}
            lightColor={look.ledColor}
            brightness={look.brightness}
            parts={stageParts}
            mode={slicer ? 'slicer' : 'assembly'}
            bed={
              slicer
                ? {
                    x: look.bedX,
                    y: look.bedY,
                    z: look.bedZ,
                    overflow: bedPack ? !bedPack.fits : false,
                  }
                : null
            }
          />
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
                <button
                  type="button"
                  className="letra-cta secondary wide"
                  onClick={() => {
                    state.set({ text: SAMPLE_SIGN_TEXT, sourceMode: 'text' }, 'draft');
                    setSourceTab('text');
                    void state.applyText();
                  }}
                >
                  {tr ? `Örnek: ${SAMPLE_SIGN_TEXT}` : `Sample: ${SAMPLE_SIGN_TEXT}`}
                </button>
                <a className="letra-cta secondary wide" href="#/generator">
                  {tr ? 'Neon jeneratöre git' : 'Open neon generator'}
                </a>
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
                <button
                  type="button"
                  className="letra-cta secondary wide"
                  onClick={() => setSourceTab('svg')}
                >
                  {tr ? 'SVG yükle' : 'Load SVG'}
                </button>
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
            <h2>{tr ? 'Yazıcı tablası' : 'Print bed'}</h2>
            <p className="note">
              {tr
                ? 'Slicer önizlemesi — yazıcı modeli yok; sadece tabla boyutu. Parçalar düz basılacak gibi yan yana dizilir.'
                : 'Slicer preview — no printer assets; bed size only. Parts are laid flat side-by-side as for print.'}
            </p>
            <SliderField
              label={tr ? 'Tabla X' : 'Bed X'}
              value={look.bedX}
              min={80}
              max={600}
              step={1}
              onChange={(bedX) => state.setLook({ bedX })}
            />
            <SliderField
              label={tr ? 'Tabla Y' : 'Bed Y'}
              value={look.bedY}
              min={80}
              max={600}
              step={1}
              onChange={(bedY) => state.setLook({ bedY })}
            />
            <SliderField
              label={tr ? 'Tabla Z (hacim)' : 'Bed Z (volume)'}
              value={look.bedZ}
              min={40}
              max={600}
              step={1}
              tip={tr ? 'Baskı yüksekliği sınırı (hayalet kutu)' : 'Build height limit (ghost box)'}
              onChange={(bedZ) => state.setLook({ bedZ })}
            />
            <SliderField
              label={tr ? 'Parça aralığı' : 'Part gap'}
              value={look.bedGap}
              min={2}
              max={30}
              step={1}
              onChange={(bedGap) => state.setLook({ bedGap })}
            />
            <button
              type="button"
              className="letra-cta secondary"
              onClick={() => state.setLook({ viewMode: 'slicer' })}
            >
              {tr ? 'Slicer görünümüne geç' : 'Open slicer view'}
            </button>
          </>
        ),
        layers: (
          <>
            <h2>{tr ? 'Katmanlar' : 'Layers'}</h2>
            <div className="letra-layer-rows">
              {(state.result?.parts ?? []).map((p) => {
                const isLed = p.role === 'led';
                const swatch =
                  isLed ? LED_PLATE_COLOR : p.role === 'face' ? look.faceColor : look.backColor;
                return (
                  <div key={p.id} className="letra-layer-row">
                    <button
                      type="button"
                      className={`letra-layer-eye ${state.hiddenRoles[p.role] ? '' : 'on'}`}
                      title={state.hiddenRoles[p.role] ? (tr ? 'Göster' : 'Show') : tr ? 'Gizle' : 'Hide'}
                      onClick={() => state.toggleRole(p.role)}
                    >
                      {state.hiddenRoles[p.role] ? '○' : '●'}
                    </button>
                    <span className="letra-layer-name">{p.name}</span>
                    {isLed ? (
                      <span
                        className="letra-layer-swatch locked"
                        style={{ background: LED_PLATE_COLOR }}
                        title={tr ? 'Ara kapak sabit beyaz' : 'Mid plate locked white'}
                      />
                    ) : (
                      <label className="letra-layer-swatch" title={tr ? 'Renk' : 'Color'}>
                        <input
                          type="color"
                          value={/^#([0-9a-fA-F]{6})$/i.test(swatch) ? swatch : '#ffffff'}
                          onChange={(e) => {
                            if (p.role === 'face' || p.role === 'back') state.setPartColor(p.role, e.target.value);
                          }}
                        />
                      </label>
                    )}
                  </div>
                );
              })}
              {!state.result?.parts.length && (
                <p className="note">{tr ? 'Önce model oluşturun' : 'Generate a model first'}</p>
              )}
            </div>

            <h2>{tr ? 'Patlat' : 'Explode'}</h2>
            <label className="letra-check">
              <input
                type="checkbox"
                checked={look.exploded}
                onChange={(e) => state.setLook({ exploded: e.target.checked })}
              />
              <span>{tr ? 'Katmanları ayır' : 'Separate layers'}</span>
            </label>
            <SliderField
              label={tr ? 'Ayırma mesafesi' : 'Explode gap'}
              value={look.explodeGap}
              min={4}
              max={60}
              step={1}
              onChange={(explodeGap) => state.setLook({ explodeGap })}
            />

            <h2>{tr ? 'LED ışık' : 'LED light'}</h2>
            <button
              type="button"
              className={`letra-led-toggle ${look.ledOn ? 'on' : ''}`}
              aria-pressed={look.ledOn}
              onClick={() => state.setLook({ ledOn: !look.ledOn })}
            >
              <span className="letra-led-dot" aria-hidden />
              {look.ledOn ? (tr ? 'LED açık' : 'LED on') : tr ? 'LED kapalı' : 'LED off'}
            </button>
            <SliderField
              label={tr ? 'Parlaklık' : 'Brightness'}
              value={look.brightness}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(brightness, phase) => {
                if (phase === 'draft') state.setLook({ brightness });
                else state.setLook({ brightness, ledOn: brightness > 0 });
              }}
            />
            <p className="note">{tr ? 'LED rengi' : 'LED color'}</p>
            <div className="letra-swatches" role="listbox" aria-label={tr ? 'LED rengi' : 'LED color'}>
              {LED_PRESETS.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  title={c.name}
                  className={look.ledColor.toLowerCase() === c.hex.toLowerCase() ? 'on' : ''}
                  style={{
                    background: c.hex,
                    boxShadow: look.ledOn ? `0 0 10px ${c.glow ?? c.hex}` : 'none',
                  }}
                  onClick={() => state.setLook({ ledColor: c.hex, ledOn: true })}
                />
              ))}
            </div>
            <label className="field">
              <span>{tr ? 'Özel LED' : 'Custom LED'}</span>
              <input
                type="color"
                value={/^#([0-9a-fA-F]{6})$/i.test(look.ledColor) ? look.ledColor : '#FFB86B'}
                onChange={(e) => state.setLook({ ledColor: e.target.value, ledOn: true })}
              />
            </label>

            <h2>{tr ? 'Kapak renkleri' : 'Cover colors'}</h2>
            <p className="note">
              {tr ? 'Ara kapak (LED plaka) her zaman beyaz.' : 'Mid cover (LED plate) is always white.'}
            </p>
            <p className="note">{tr ? 'Ön kapak' : 'Front cover'}</p>
            <div className="letra-swatches">
              {MATERIAL_PRESETS.slice(0, 8).map((c) => (
                <button
                  key={`face-${c.name}`}
                  type="button"
                  title={c.name}
                  className={look.faceColor.toLowerCase() === c.hex.toLowerCase() ? 'on' : ''}
                  style={{ background: c.hex }}
                  onClick={() => state.setPartColor('face', c.hex)}
                />
              ))}
            </div>
            <label className="field">
              <span>{tr ? 'Ön kapak HEX' : 'Front HEX'}</span>
              <input
                type="color"
                value={/^#([0-9a-fA-F]{6})$/i.test(look.faceColor) ? look.faceColor : '#E8F4FF'}
                onChange={(e) => state.setPartColor('face', e.target.value)}
              />
            </label>
            <p className="note">{tr ? 'Arka tabla' : 'Back tray'}</p>
            <div className="letra-swatches">
              {MATERIAL_PRESETS.slice(0, 8).map((c) => (
                <button
                  key={`back-${c.name}`}
                  type="button"
                  title={c.name}
                  className={look.backColor.toLowerCase() === c.hex.toLowerCase() ? 'on' : ''}
                  style={{ background: c.hex }}
                  onClick={() => state.setPartColor('back', c.hex)}
                />
              ))}
            </div>
            <label className="field">
              <span>{tr ? 'Arka HEX' : 'Back HEX'}</span>
              <input
                type="color"
                value={/^#([0-9a-fA-F]{6})$/i.test(look.backColor) ? look.backColor : '#1A1A1A'}
                onChange={(e) => state.setPartColor('back', e.target.value)}
              />
            </label>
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

import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { SliderField } from '../controls/SliderField';
import { CompletaStrip } from './CompletaStrip';
import { DesignPanel } from './DesignPanel';
import { ExportPanel } from './ExportPanel';
import { ManufactureIssues } from './ManufactureIssues';
import { NeonChannelPanel } from './NeonChannelPanel';
import { PoseControls } from './PoseControls';
import { ProfilePanel } from './ProfilePanel';

const UI_MODE_KEY = 'neonmatik-ui-mode';

/** SignFlex-like left rail: Simple/Full → Design → Size → Neon channel → Export. */
export function LeftPanel() {
  const t = useT();
  const stage = useProject((state) => state.stage);
  const drawing = useProject((state) => state.drawing);
  const aspectLocked = useProject((state) => state.pathOptions.aspectLocked !== false);
  const [mode, setMode] = useState<'simple' | 'full'>(() => {
    try {
      const saved = localStorage.getItem(UI_MODE_KEY);
      return saved === 'full' ? 'full' : 'simple';
    } catch {
      return 'simple';
    }
  });
  // Optimistic size until drawing catches up after scale patch (avoids snap-back).
  const [pendingWidth, setPendingWidth] = useState<number | null>(null);
  const [pendingHeight, setPendingHeight] = useState<number | null>(null);
  // Freeze scale/size at gesture start so draft ticks don't compound.
  const sizeGesture = useRef<{
    scale: number;
    scaleY: number;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(UI_MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  // drawing.width/height are already scale-baked in prepareDrawing.
  const bakedWidth = drawing && drawing.width > 0.01 ? Math.round(drawing.width * 10) / 10 : 0;
  const bakedHeight = drawing && drawing.height > 0.01 ? Math.round(drawing.height * 10) / 10 : 0;

  useEffect(() => {
    if (pendingWidth == null) return;
    if (bakedWidth > 0 && Math.abs(bakedWidth - pendingWidth) <= 1) setPendingWidth(null);
  }, [bakedWidth, pendingWidth]);

  useEffect(() => {
    if (pendingHeight == null) return;
    if (bakedHeight > 0 && Math.abs(bakedHeight - pendingHeight) <= 1) setPendingHeight(null);
  }, [bakedHeight, pendingHeight]);

  const designWidth = pendingWidth ?? bakedWidth;
  const designHeight = pendingHeight ?? bakedHeight;
  const hasDrawing = bakedWidth > 0 && bakedHeight > 0;

  const beginGesture = () => {
    const state = useProject.getState();
    const d = state.drawing;
    if (!d || d.width < 0.01 || d.height < 0.01) return null;
    if (!sizeGesture.current) {
      sizeGesture.current = {
        scale: state.pathOptions.scale || 1,
        scaleY: state.pathOptions.scaleY || state.pathOptions.scale || 1,
        width: d.width,
        height: d.height,
      };
    }
    return sizeGesture.current;
  };

  return (
    <aside className="panel panel-left">
      <div className="panel-head panel-head-sf">
        <div className="ui-mode" role="group" aria-label={t('settingsMode')}>
          <button type="button" className={mode === 'simple' ? 'on' : ''} onClick={() => setMode('simple')}>
            {t('uiSimple')}
          </button>
          <button type="button" className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')}>
            {t('uiFull')}
          </button>
        </div>
      </div>
      <div className="panel-body panel-body-sf">
        {mode === 'full' && <CompletaStrip />}
        <DesignPanel mode={mode} />

        <section className="sf-block">
          <h2 className="sf-block-title">1 · {t('size')}</h2>
          {hasDrawing ? (
            <>
              <div className="row aspect-lock-row">
                <button
                  type="button"
                  className={aspectLocked ? 'on' : ''}
                  title={t('aspectLockTip')}
                  onClick={() => {
                    const state = useProject.getState();
                    const locked = state.pathOptions.aspectLocked !== false;
                    if (locked) {
                      // Unlock: keep current visual Y scale as independent scaleY.
                      state.patchPath({ aspectLocked: false, scaleY: state.pathOptions.scale || 1 }, 'commit');
                    } else {
                      // Lock: fold to uniform scale from current X.
                      state.patchPath(
                        { aspectLocked: true, scaleY: state.pathOptions.scale || 1 },
                        'commit',
                      );
                    }
                  }}
                >
                  {aspectLocked ? t('aspectLocked') : t('aspectUnlocked')}
                </button>
              </div>
              <SliderField
                label={t('designWidth')}
                value={designWidth}
                min={20}
                max={2000}
                step={1}
                tip={t('designWidthTip')}
                onChange={(width, phase) => {
                  const base = beginGesture();
                  if (!base) return;
                  const nextScale = base.scale * (width / base.width);
                  if (!Number.isFinite(nextScale) || nextScale <= 0) return;
                  setPendingWidth(Math.round(width * 10) / 10);
                  const state = useProject.getState();
                  if (state.pathOptions.aspectLocked !== false) {
                    setPendingHeight(Math.round(base.height * (width / base.width) * 10) / 10);
                    state.patchPath({ scale: nextScale, scaleY: nextScale }, phase);
                  } else {
                    state.patchPath({ scale: nextScale }, phase);
                  }
                  if (phase === 'commit') sizeGesture.current = null;
                }}
              />
              <SliderField
                label={t('designHeight')}
                value={designHeight}
                min={20}
                max={2000}
                step={1}
                tip={t('designHeightTip')}
                onChange={(height, phase) => {
                  const base = beginGesture();
                  if (!base) return;
                  const state = useProject.getState();
                  if (state.pathOptions.aspectLocked !== false) {
                    const nextScale = base.scale * (height / base.height);
                    if (!Number.isFinite(nextScale) || nextScale <= 0) return;
                    setPendingHeight(Math.round(height * 10) / 10);
                    setPendingWidth(Math.round(base.width * (height / base.height) * 10) / 10);
                    state.patchPath({ scale: nextScale, scaleY: nextScale }, phase);
                  } else {
                    const nextScaleY = base.scaleY * (height / base.height);
                    if (!Number.isFinite(nextScaleY) || nextScaleY <= 0) return;
                    setPendingHeight(Math.round(height * 10) / 10);
                    state.patchPath({ scaleY: nextScaleY }, phase);
                  }
                  if (phase === 'commit') sizeGesture.current = null;
                }}
              />
            </>
          ) : (
            <p className="note">{t('designWidthNeed')}</p>
          )}
        </section>

        <NeonChannelPanel />
        <PoseControls />
        <ManufactureIssues />

        {mode === 'full' && stage !== 'manufacture' && (
          <details className="sf-advanced">
            <summary>{t('advancedProfile')}</summary>
            <ProfilePanel />
          </details>
        )}

        {stage === 'manufacture' && <ExportPanel />}
      </div>
    </aside>
  );
}

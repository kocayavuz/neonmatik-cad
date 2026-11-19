import { LED_PRESETS } from '../../types/project';
import { useT } from '../../i18n/useT';
import { LiveRange } from '../controls/LiveRange';
import { EMPTY_ARRAY } from '../../state/emptyRefs';
import { useProject } from '../../state/store';

/** Thin parameter strip under the header — only while a tool/selection needs it. */
export function ContextToolBar() {
  const t = useT();
  const uiTool = useProject((s) => s.uiTool);
  const paintByPath = useProject((s) => s.manufacturing.paintByPath);
  const selectedPathId = useProject((s) => s.selectedPathId);
  const paths = useProject((s) => s.drawing?.paths ?? EMPTY_ARRAY);
  const pathColors = useProject((s) => s.appearance.pathColors);
  const led = useProject((s) => s.appearance.led);
  const bridges = useProject((s) => s.manufacturing.bridges);
  const wiring = useProject((s) => s.manufacturing.wiring);
  const mounts = useProject((s) => s.manufacturing.mounts);
  const mountDefaults = useProject((s) => s.manufacturing.mountDefaults);
  const selectedBridge = useProject((s) => s.selectedBridgeId);
  const selectedMount = useProject((s) => s.selectedMountId);
  const split = useProject((s) => s.manufacturing.split);
  const cutAxis = useProject((s) => s.cutAxis);
  const bedMode = useProject((s) => s.appearance.bedMode ?? 'modelo');
  const printer = useProject((s) => s.printers.find((p) => p.id === s.activePrinterId) ?? s.printers[0]);
  const updatePrinter = useProject((s) => s.updatePrinter);

  const showPaint = paintByPath;
  const showHole =
    uiTool === 'hole' ||
    (!!selectedMount && uiTool !== 'bridge' && uiTool !== 'cut' && uiTool !== 'pin' && uiTool !== 'tunnel');
  const showBridge =
    uiTool === 'bridge' ||
    (!!selectedBridge &&
      uiTool !== 'hole' &&
      uiTool !== 'cut' &&
      uiTool !== 'pin' &&
      uiTool !== 'tunnel' &&
      !showHole);
  const showCut = uiTool === 'cut';
  const showPin = uiTool === 'pin';
  const showTunnel =
    (wiring.enabled || uiTool === 'tunnel' || wiring.placing) &&
    uiTool !== 'bridge' &&
    uiTool !== 'hole' &&
    uiTool !== 'cut' &&
    uiTool !== 'pin' &&
    !showBridge &&
    !showHole;
  const showBed = bedMode === 'bed';
  if (!showPaint && !showHole && !showBridge && !showTunnel && !showCut && !showPin && !showBed) {
    return null;
  }

  return (
    <div className="context-tool-bar" role="toolbar" aria-label={t('toolbar')}>
      {showPaint && (
        <div className="context-tool-group" role="group" aria-label={t('paintByPath')}>
          <span className="context-tool-title">{t('paintByPath')}</span>
          {selectedPathId ? (
            <>
              <em className="context-tool-meta">
                {t('pathLetter', {
                  n: Math.max(1, paths.findIndex((p) => p.id === selectedPathId) + 1),
                })}
              </em>
              <div className="neon-swatches path-neon-swatches context-swatches" role="listbox">
                {LED_PRESETS.map((color) => {
                  const current = pathColors[selectedPathId] ?? led;
                  return (
                    <button
                      type="button"
                      key={color.name}
                      title={color.name}
                      aria-selected={current.toLowerCase() === color.hex.toLowerCase()}
                      className={current.toLowerCase() === color.hex.toLowerCase() ? 'on' : ''}
                      style={{
                        background: color.hex,
                        boxShadow: `0 0 10px ${(color.glow ?? color.hex)}88`,
                      }}
                      onClick={() => useProject.getState().setPathColor(selectedPathId, color.hex)}
                    />
                  );
                })}
              </div>
              <input
                type="color"
                value={
                  /^#([0-9a-fA-F]{6})$/.test(pathColors[selectedPathId] ?? led)
                    ? pathColors[selectedPathId] ?? led
                    : '#FFB86B'
                }
                aria-label={t('pathColorPick')}
                onChange={(event) => useProject.getState().setPathColor(selectedPathId, event.target.value)}
              />
            </>
          ) : null}
        </div>
      )}

      {showCut && (
        <div className="context-tool-group" role="group" aria-label={t('cutTool')}>
          <span className="context-tool-title">{t('cutTool')}</span>
          <button
            type="button"
            className={cutAxis === 'x' ? 'on' : ''}
            onClick={() => useProject.getState().setCutAxis('x')}
          >
            {t('cutAxisX')}
          </button>
          <button
            type="button"
            className={cutAxis === 'y' ? 'on' : ''}
            onClick={() => useProject.getState().setCutAxis('y')}
          >
            {t('cutAxisY')}
          </button>
          {(split.cutsX.length > 0 || split.cutsY.length > 0) && (
            <em>
              {split.cutsX.map((c) => `X${c}`).join(' ')} {split.cutsY.map((c) => `Y${c}`).join(' ')}
            </em>
          )}
        </div>
      )}

      {showPin && (
        <div className="context-tool-group" role="group" aria-label={t('pinTool')}>
          <span className="context-tool-title">{t('pinTool')}</span>
          <em>{(split.pins ?? []).length ? t('pinCount', { n: (split.pins ?? []).length }) : t('pinNone')}</em>
        </div>
      )}

      {showHole && !showCut && !showPin && (
        <div className="context-tool-group" role="group" aria-label={t('holeTool')}>
          <span className="context-tool-title">{t('holeTool')}</span>
          {(() => {
            const selected = mounts.find((m) => m.id === selectedMount);
            const diameter = selected?.diameter ?? mountDefaults.diameter;
            const countersink = selected?.countersinkDiameter ?? mountDefaults.countersinkDiameter;
            const patchHole = (key: 'diameter' | 'countersinkDiameter', value: number, phase: 'draft' | 'commit') => {
              const state = useProject.getState();
              if (selectedMount) {
                state.updateMount(selectedMount, { [key]: value });
                if (phase === 'commit') state.requestRebuild();
                return;
              }
              state.softPatchMfg((mfg) => ({
                ...mfg,
                mountDefaults: { ...mfg.mountDefaults, [key]: value },
              }));
            };
            return (
              <>
                <LiveRange
                  label={t('holeDiameterShort')}
                  title={t('holeDiameter')}
                  value={diameter}
                  min={1}
                  max={12}
                  step={0.5}
                  onChange={(v, phase) => patchHole('diameter', v, phase)}
                />
                <LiveRange
                  label={t('countersinkShort')}
                  title={t('countersinkDiameter')}
                  value={countersink}
                  min={2}
                  max={16}
                  step={0.5}
                  onChange={(v, phase) => patchHole('countersinkDiameter', v, phase)}
                />
              </>
            );
          })()}
        </div>
      )}

      {showBridge && !showCut && !showPin && !showHole && (
        <div className="context-tool-group" role="group" aria-label={t('bridgeSize')}>
          <span className="context-tool-title">{t('bridgeTool')}</span>
          <LiveRange
            label={t('bridgeWidthShort')}
            title={t('bridgeWidth')}
            value={bridges.width}
            min={1}
            max={16}
            step={0.5}
            onChange={(width, phase) => {
              const state = useProject.getState();
              state.patchBridgesLive({ width, elevation: 0 });
              if (phase === 'commit' && state.manufacturing.bridges.enabledIds.length) state.requestRebuild();
            }}
          />
          <LiveRange
            label={t('bridgeThicknessShort')}
            title={t('bridgeFloorTip')}
            value={bridges.thickness}
            min={0.6}
            max={4}
            step={0.2}
            onChange={(thickness, phase) => {
              const state = useProject.getState();
              state.patchBridgesLive({ thickness, elevation: 0 });
              if (phase === 'commit' && state.manufacturing.bridges.enabledIds.length) state.requestRebuild();
            }}
          />
          {selectedBridge && (
            <button
              type="button"
              className={bridges.enabledIds.includes(selectedBridge) ? 'on' : ''}
              title={t('bridgeUseTip')}
              onClick={() => useProject.getState().toggleBridge(selectedBridge)}
            >
              {bridges.enabledIds.includes(selectedBridge) ? t('bridgeInModel') : t('bridgeUse')}
            </button>
          )}
        </div>
      )}

      {showTunnel && !showCut && !showPin && (
        <div className="context-tool-group" role="group" aria-label={t('tunnelTool')}>
          <span className="context-tool-title">{t('tunnelTool')}</span>
          <button
            type="button"
            className={(wiring.mode ?? 'auto') === 'auto' ? 'on' : ''}
            title={t('tunnelModeTip')}
            onClick={() =>
              useProject.getState().patchMfg((mfg) => ({
                ...mfg,
                wiring: { ...mfg.wiring, enabled: true, mode: 'auto', placing: false },
              }))
            }
          >
            {t('tunnelModeAuto')}
          </button>
          <button
            type="button"
            className={(wiring.mode ?? 'auto') === 'manual' ? 'on' : ''}
            title={t('tunnelModeTip')}
            onClick={() => {
              useProject.getState().patchMfg((mfg) => ({
                ...mfg,
                wiring: { ...mfg.wiring, enabled: true, mode: 'manual', showGuides: true },
              }));
              useProject.getState().setTunnelPlacing(true);
            }}
          >
            {t('tunnelModeManual')}
          </button>
          <button
            type="button"
            className={wiring.showGuides !== false ? 'on' : ''}
            title={t('tunnelGuidesTip')}
            onClick={() =>
              useProject.getState().patchMfg(
                (mfg) => ({
                  ...mfg,
                  wiring: { ...mfg.wiring, showGuides: mfg.wiring.showGuides === false },
                }),
                { rebuild: false },
              )
            }
          >
            {t('tunnelGuides')}
          </button>
          {(wiring.mode ?? 'auto') === 'manual' && (
            <button
              type="button"
              className={wiring.placing || uiTool === 'tunnel' ? 'on' : ''}
              title={t('drawTunnelTip')}
              onClick={() =>
                useProject.getState().setTunnelPlacing(!(wiring.placing || uiTool === 'tunnel'))
              }
            >
              {t('drawTunnel')}
            </button>
          )}
          <LiveRange
            label="Ø"
            title={t('tunnelDiameter')}
            value={wiring.diameter}
            min={0.8}
            max={8}
            step={0.2}
            onChange={(diameter, phase) => {
              const state = useProject.getState();
              state.softPatchMfg((mfg) => ({
                ...mfg,
                wiring: { ...mfg.wiring, diameter },
              }));
              if (phase === 'commit') state.requestRebuild();
            }}
          />
          {(wiring.manual?.length ?? 0) > 0 && (
            <em className="context-tool-meta">{t('manualTunnelCount', { n: wiring.manual!.length })}</em>
          )}
          {(wiring.manual?.length ?? 0) > 0 && (
            <button type="button" title={t('clearManualTunnels')} onClick={() => useProject.getState().clearManualTunnels()}>
              {t('clearManualTunnels')}
            </button>
          )}
          <button
            type="button"
            title={t('tunnelOff')}
            onClick={() => {
              useProject.getState().patchMfg((mfg) => ({
                ...mfg,
                wiring: { ...mfg.wiring, enabled: false, placing: false },
              }));
              useProject.getState().setUiTool('select');
            }}
          >
            {t('tunnelOff')}
          </button>
        </div>
      )}

      {showBed && printer && (
        <div className="context-tool-group" role="group" aria-label={t('bedPrinter')}>
          <span className="context-tool-title">{t('bedPrinter')}</span>
          <label className="bridge-slider">
            <span>X</span>
            <input
              type="number"
              min={40}
              value={printer.x}
              onChange={(e) => updatePrinter({ x: Math.max(40, Number(e.target.value) || 40) })}
            />
            <em>mm</em>
          </label>
          <label className="bridge-slider">
            <span>Y</span>
            <input
              type="number"
              min={40}
              value={printer.y}
              onChange={(e) => updatePrinter({ y: Math.max(40, Number(e.target.value) || 40) })}
            />
            <em>mm</em>
          </label>
        </div>
      )}
    </div>
  );
}

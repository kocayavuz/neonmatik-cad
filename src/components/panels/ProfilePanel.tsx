import { useRef, type RefObject } from 'react';
import { Check, NumberField, Section, Select } from '../controls/Fields';
import { LiveRange } from '../controls/LiveRange';
import { useT } from '../../i18n/useT';
import { EMPTY_STRINGS } from '../../state/emptyRefs';
import { activePrinter, useProject } from '../../state/store';
import { WIDTH_PRESETS, type Gen3Params } from '../../types/project';
import { download } from '../../geometry/export/files';
import { safe } from './helpers';

export function ProfilePanel() {
  const t = useT();
  const state = useProject();
  const profileRef = useRef<HTMLInputElement>(null);
  const printer = activePrinter(state);

  return (
    <div className="stage-panel">
      <header className="stage-head">
        <h2>{t('stageProfile')}</h2>
        <p>{t('stageProfileHint')}</p>
      </header>

      <div className="gen-tabs">
        {([1, 2, 3] as const).map((id) => (
          <button type="button" key={id} className={state.generation === id ? 'on' : ''} onClick={() => state.setGeneration(id)}>
            {id === 1 ? t('gen1') : id === 2 ? t('gen2') : t('gen3')}
          </button>
        ))}
      </div>

      <p className="note">{t('generationNote')}</p>

      {state.generation === 1 && <Gen1Fields />}
      {state.generation === 2 && <Gen2Fields />}
      {state.generation === 3 && <Gen3Fields profileRef={profileRef} />}

      <Section title={t('manufacturingAdv')} open={false}>
        <ManufacturingFields />
      </Section>

      <Section title={t('bedSize')} open={false}>
        <p className="note">{t('bedSizeHint')}</p>
        <NumberField label={t('bedX')} value={printer.x} min={40} onChange={(x) => state.updatePrinter({ x })} />
        <NumberField label={t('bedY')} value={printer.y} min={40} onChange={(y) => state.updatePrinter({ y })} />
        <NumberField label={t('bedZ')} value={printer.z} min={20} onChange={(z) => state.updatePrinter({ z })} />
        <NumberField label={t('bedMargin')} value={state.manufacturing.split.margin} min={0} onChange={(margin) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, margin } }))} />
        <NumberField label={t('filamentDensity')} value={state.manufacturing.filamentDensity} step={0.01} unit="g/cm³" tip={t('filamentDensityTip')} onChange={(filamentDensity) => state.patchMfg((mfg) => ({ ...mfg, filamentDensity }))} />
      </Section>

      <Section title={t('manualSplit')} open={false}>
        <p className="note">{t('manualSplitHint')}</p>
        <Check
          label={t('splitEnabled')}
          checked={state.manufacturing.split.enabled}
          onChange={(enabled) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, enabled, keys: true } }))}
        />
        <NumberField
          label={t('cutPlaneX')}
          value={state.manufacturing.split.originX}
          tip={t('cutPlaneXTip')}
          onChange={(originX) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, originX } }))}
        />
        <button
          type="button"
          onClick={() =>
            state.patchMfg((mfg) => {
              const v = Math.round(mfg.split.originX * 10) / 10;
              const cutsX = mfg.split.cutsX?.includes(v) ? mfg.split.cutsX : [...(mfg.split.cutsX ?? []), v].sort((a, b) => a - b);
              return { ...mfg, split: { ...mfg.split, enabled: true, keys: true, cutsX } };
            })
          }
        >
          {t('addCutX')}
        </button>
        <NumberField
          label={t('cutPlaneY')}
          value={state.manufacturing.split.originY}
          tip={t('cutPlaneYTip')}
          onChange={(originY) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, originY } }))}
        />
        <button
          type="button"
          onClick={() =>
            state.patchMfg((mfg) => {
              const v = Math.round(mfg.split.originY * 10) / 10;
              const cutsY = mfg.split.cutsY?.includes(v) ? mfg.split.cutsY : [...(mfg.split.cutsY ?? []), v].sort((a, b) => a - b);
              return { ...mfg, split: { ...mfg.split, enabled: true, keys: true, cutsY } };
            })
          }
        >
          {t('addCutY')}
        </button>
        <div className="chip-row" role="list" aria-label={t('activeCuts')}>
          {(state.manufacturing.split.cutsX ?? []).map((c) => (
            <button
              type="button"
              key={`x-${c}`}
              title={t('removeCut')}
              onClick={() =>
                state.patchMfg((mfg) => ({
                  ...mfg,
                  split: { ...mfg.split, cutsX: (mfg.split.cutsX ?? []).filter((v) => v !== c) },
                }))
              }
            >
              X {c}
            </button>
          ))}
          {(state.manufacturing.split.cutsY ?? []).map((c) => (
            <button
              type="button"
              key={`y-${c}`}
              title={t('removeCut')}
              onClick={() =>
                state.patchMfg((mfg) => ({
                  ...mfg,
                  split: { ...mfg.split, cutsY: (mfg.split.cutsY ?? []).filter((v) => v !== c) },
                }))
              }
            >
              Y {c}
            </button>
          ))}
        </div>
        <NumberField label={t('clipWidth')} value={state.manufacturing.split.keyWidth} min={2} onChange={(keyWidth) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, keyWidth } }))} />
        <NumberField label={t('clipDepth')} value={state.manufacturing.split.keyDepth} min={1} onChange={(keyDepth) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, keyDepth } }))} />
        <NumberField label={t('clipHeight')} value={state.manufacturing.split.keyHeight} min={1} onChange={(keyHeight) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, keyHeight } }))} />
        <NumberField label={t('jointTolerance')} value={state.manufacturing.split.tolerance} step={0.05} min={0} tip={t('jointToleranceTip')} onChange={(tolerance) => state.patchMfg((mfg) => ({ ...mfg, split: { ...mfg.split, tolerance } }))} />
      </Section>

      <div className="stage-nav">
        <button type="button" onClick={() => state.setStage('design')}>{t('backDesign')}</button>
        <button type="button" className="primary" onClick={() => state.setStage('manufacture')}>{t('continueExport')}</button>
      </div>
    </div>
  );
}

function Gen1Fields() {
  const t = useT();
  const gen = useProject((state) => state.gen1);
  const patch = useProject((state) => state.patchGen1);
  const setFit = useProject((state) => state.setFit);
  return (
    <>
      <div className="presets">
        {WIDTH_PRESETS.map((width) => (
          <button type="button" key={width} className={gen.neonWidth === width ? 'on' : ''} onClick={() => patch({ neonWidth: width, internalMode: 'auto' })}>
            {width}
          </button>
        ))}
      </div>
      <Section title={t('dimensions')} dense>
        <NumberField label={t('neonWidth')} value={gen.neonWidth} min={1} tip={t('neonWidthTip')} onChange={(neonWidth) => patch({ neonWidth, internalMode: 'auto' })} />
        <NumberField label={t('neonHeight')} value={gen.neonHeight} min={1} tip={t('neonHeightTip')} onChange={(neonHeight) => patch({ neonHeight })} />
        <Select label={t('fit')} value={gen.fit} onChange={(fit) => setFit(1, fit as typeof gen.fit)} options={[{ id: 'tight', label: t('fitTight') }, { id: 'standard', label: t('fitStandard') }, { id: 'loose', label: t('fitLoose') }, { id: 'custom', label: t('fitCustom') }]} />
        <NumberField label={t('insertionClearance')} value={gen.insertionClearance} step={0.05} onChange={(insertionClearance) => patch({ insertionClearance, fit: 'custom', internalMode: 'auto' })} />
        <NumberField label={t('printingTolerance')} value={gen.printingTolerance} step={0.05} tip={t('printingToleranceTip')} onChange={(printingTolerance) => patch({ printingTolerance, internalMode: 'auto' })} />
        <NumberField label={t('internalWidth')} value={gen.internalMode === 'auto' ? gen.neonWidth + gen.insertionClearance + gen.printingTolerance : gen.internalChannelWidth} onChange={(internalChannelWidth) => patch({ internalChannelWidth, internalMode: 'manual' })} />
      </Section>
      <Section title={t('advanced')} open={false}>
        <Check label={t('openTop')} checked={gen.openTop} tip={t('openTopTip')} onChange={(openTop) => patch({ openTop, lips: openTop ? gen.lips : false })} />
        {!gen.openTop && <NumberField label={t('topThickness')} value={gen.topThickness} min={0.4} onChange={(topThickness) => patch({ topThickness })} />}
        <Check
          label={t('retentionLips')}
          checked={gen.lips}
          onChange={(lips) => patch({ lips: gen.openTop ? lips : false })}
        />
        {gen.lips && gen.openTop && (
          <>
            <NumberField label={t('lipWidth')} value={gen.lipWidth} min={0} onChange={(lipWidth) => patch({ lipWidth })} />
            <NumberField label={t('lipHeight')} value={gen.lipHeight} min={0} onChange={(lipHeight) => patch({ lipHeight })} />
          </>
        )}
        <NumberField label={t('baseMargin')} value={gen.baseMargin} min={0} tip={t('baseMarginTip')} onChange={(baseMargin) => patch({ baseMargin })} />
        <NumberField label={t('baseHeight')} value={gen.baseHeight} min={0} tip={t('baseHeightTip')} onChange={(baseHeight) => patch({ baseHeight })} />
        <button type="button" onClick={() => useProject.getState().resetGeneration()}>{t('resetGeneration')}</button>
      </Section>
    </>
  );
}

function Gen2Fields() {
  const t = useT();
  const gen = useProject((state) => state.gen2);
  const patch = useProject((state) => state.patchGen2);
  const setFit = useProject((state) => state.setFit);
  return (
    <>
      <Section title={t('dimensions')} dense>
        <NumberField label={t('ledWidth')} value={gen.ledWidth} min={2} onChange={(ledWidth) => patch({ ledWidth })} />
        <NumberField label={t('ledThickness')} value={gen.ledThickness} min={0.4} onChange={(ledThickness) => patch({ ledThickness })} />
        <NumberField label={t('diffuserWidth')} value={gen.diffuserWidth} min={2} onChange={(diffuserWidth) => patch({ diffuserWidth, internalMode: 'auto' })} />
        <NumberField label={t('diffuserHeight')} value={gen.diffuserHeight} min={1} onChange={(diffuserHeight) => patch({ diffuserHeight })} />
        <NumberField label={t('insertionDepth')} value={gen.insertionDepth} min={1} tip={t('insertionDepthTip')} onChange={(insertionDepth) => patch({ insertionDepth })} />
        <Select label={t('fit')} value={gen.fit} onChange={(fit) => setFit(2, fit as typeof gen.fit)} options={[{ id: 'tight', label: t('fitTight') }, { id: 'standard', label: t('fitStandard') }, { id: 'loose', label: t('fitLoose') }, { id: 'custom', label: t('fitCustom') }]} />
        <NumberField label={t('profileClearance')} value={gen.insertionClearance} step={0.05} onChange={(insertionClearance) => patch({ insertionClearance, fit: 'custom', internalMode: 'auto' })} />
        <NumberField label={t('printingTolerance')} value={gen.printingTolerance} step={0.05} onChange={(printingTolerance) => patch({ printingTolerance, internalMode: 'auto' })} />
        <NumberField label={t('channelWidth')} value={gen.internalMode === 'auto' ? gen.diffuserWidth + gen.insertionClearance + gen.printingTolerance : gen.channelWidth} onChange={(channelWidth) => patch({ channelWidth, internalMode: 'manual' })} />
      </Section>
      <Section title={t('advanced')} open={false}>
        <NumberField label={t('retentionBead')} value={gen.lipWidth} min={0} tip={t('retentionBeadTip')} onChange={(lipWidth) => patch({ lipWidth })} />
        <NumberField label={t('beadHeight')} value={gen.lipHeight} min={0} tip={t('beadHeightTip')} onChange={(lipHeight) => patch({ lipHeight })} />
        <NumberField label={t('beadFromFloor')} value={gen.lipZ} min={0} tip={t('beadFromFloorTip')} onChange={(lipZ) => patch({ lipZ })} />
        <Check label={t('ledRails')} checked={gen.rails} onChange={(rails) => patch({ rails })} />
        {gen.rails && (
          <>
            <NumberField label={t('railWidth')} value={gen.railWidth} min={0.3} onChange={(railWidth) => patch({ railWidth })} />
            <NumberField label={t('railHeight')} value={gen.railHeight} min={0.3} onChange={(railHeight) => patch({ railHeight })} />
            <NumberField label={t('railSpacing')} value={gen.railSpacing} min={1} tip={t('railSpacingTip')} onChange={(railSpacing) => patch({ railSpacing })} />
            <NumberField label={t('railPosition')} value={gen.railPosition} tip={t('railPositionTip')} onChange={(railPosition) => patch({ railPosition })} />
          </>
        )}
        <NumberField label={t('baseMargin')} value={gen.baseMargin} min={0} tip={t('baseMarginTip')} onChange={(baseMargin) => patch({ baseMargin })} />
        <NumberField label={t('baseHeight')} value={gen.baseHeight} min={0} tip={t('baseHeightTip')} onChange={(baseHeight) => patch({ baseHeight })} />
        <button type="button" onClick={() => useProject.getState().resetGeneration()}>{t('resetGeneration')}</button>
      </Section>
    </>
  );
}

function Gen3Fields({ profileRef }: { profileRef: RefObject<HTMLInputElement | null> }) {
  const t = useT();
  const gen = useProject((state) => state.gen3);
  const patch = useProject((state) => state.patchGen3);
  const state = useProject();
  return (
    <>
      <p className="note">{t('gen3Note')}</p>
      <Section title={t('dimensions')} dense>
        <NumberField label={t('overallWidth')} value={gen.overallWidth} min={4} onChange={(overallWidth) => patch({ overallWidth })} />
        <NumberField label={t('overallHeight')} value={gen.overallHeight} min={4} onChange={(overallHeight) => patch({ overallHeight })} />
        <NumberField label={t('bottomWidth')} value={gen.bottomWidth} min={4} tip={t('bottomWidthTip')} onChange={(bottomWidth) => patch({ bottomWidth })} />
        <NumberField label={t('cavityWidth')} value={gen.cavityWidth} min={1} onChange={(cavityWidth) => patch({ cavityWidth })} />
      </Section>
      <Section title={t('advanced')} open={false}>
        <Select label={t('topStyle')} value={gen.topStyle} onChange={(topStyle) => patch({ topStyle: topStyle as Gen3Params['topStyle'] })} options={[{ id: 'open', label: t('topOpen') }, { id: 'slot', label: t('topSlot') }]} />
        {gen.topStyle === 'slot' && (
          <>
            <NumberField label={t('diffuserThickness')} value={gen.diffuserThickness} min={0.4} onChange={(diffuserThickness) => patch({ diffuserThickness })} />
            <NumberField label={t('slotWidth')} value={gen.slotWidth} min={0.8} onChange={(slotWidth) => patch({ slotWidth })} />
          </>
        )}
        <Select label={t('lipShape')} value={gen.lipShape} onChange={(lipShape) => patch({ lipShape: lipShape as Gen3Params['lipShape'] })} options={[{ id: 'none', label: t('lipNone') }, { id: 'rect', label: t('lipRect') }, { id: 'wedge', label: t('lipWedge') }, { id: 'bead', label: t('lipBead') }]} />
        {gen.lipShape !== 'none' && (
          <>
            <NumberField label={t('lipWidth')} value={gen.lipWidth} min={0} onChange={(lipWidth) => patch({ lipWidth })} />
            <NumberField label={t('lipHeight')} value={gen.lipHeight} min={0} onChange={(lipHeight) => patch({ lipHeight })} />
          </>
        )}
        <Check label={t('guideRails')} checked={gen.guides} onChange={(guides) => patch({ guides })} />
        {gen.guides && (
          <>
            <NumberField label={t('railWidth')} value={gen.railWidth} min={0.3} onChange={(railWidth) => patch({ railWidth })} />
            <NumberField label={t('railHeight')} value={gen.railHeight} min={0.3} onChange={(railHeight) => patch({ railHeight })} />
            <NumberField label={t('railSpacing')} value={gen.railSpacing} min={1} onChange={(railSpacing) => patch({ railSpacing })} />
            <NumberField label={t('railPosition')} value={gen.railPosition} onChange={(railPosition) => patch({ railPosition })} />
          </>
        )}
        <div className="row">
          <button type="button" onClick={() => state.saveProfile(gen.name || 'Custom profile')}>{t('saveProfile')}</button>
          <button type="button" onClick={() => download(`${safe(gen.name)}.profile.json`, JSON.stringify(gen, null, 2), 'application/json')}>{t('exportProfile')}</button>
          <button type="button" onClick={() => profileRef.current?.click()}>{t('importProfile')}</button>
          <input ref={profileRef} hidden type="file" accept="application/json" onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            file.text().then((text) => state.importProfile(JSON.parse(text) as Gen3Params));
          }} />
        </div>
        {state.profiles.map((profile) => (
          <div className="row" key={profile.id}>
            <button type="button" onClick={() => state.loadProfile(profile.id)}>{profile.name}</button>
            <button type="button" onClick={() => state.deleteProfile(profile.id)}>{t('delete')}</button>
          </div>
        ))}
        <button type="button" onClick={() => state.resetGeneration()}>{t('resetGeneration')}</button>
      </Section>
    </>
  );
}

function ManufacturingFields() {
  const t = useT();
  const state = useProject();
  return (
    <>
      <Select label={t('diffuserCover')} value={state.manufacturing.cover.mode} onChange={(mode) => state.patchMfg((mfg) => ({ ...mfg, cover: { ...mfg.cover, mode: mode as typeof mfg.cover.mode } }))} options={[
        { id: 'none', label: t('coverNone') },
        { id: 'internal', label: t('coverInternal') },
        { id: 'external', label: t('coverExternal') },
        { id: 'walled', label: t('coverWalled') },
        { id: 'rear', label: t('coverRear') },
      ]} />
      {state.manufacturing.cover.mode !== 'none' && (
        <>
          <NumberField label={t('coverThickness')} value={state.manufacturing.cover.thickness} min={0.3} onChange={(thickness) => state.patchMfg((mfg) => ({ ...mfg, cover: { ...mfg.cover, thickness } }))} />
          <NumberField label={t('coverClearance')} value={state.manufacturing.cover.clearance} step={0.05} onChange={(clearance) => state.patchMfg((mfg) => ({ ...mfg, cover: { ...mfg.cover, clearance } }))} />
          <NumberField label={t('overhang')} value={state.manufacturing.cover.overhang} onChange={(overhang) => state.patchMfg((mfg) => ({ ...mfg, cover: { ...mfg.cover, overhang } }))} />
          {state.manufacturing.cover.mode === 'walled' && <NumberField label={t('coverWallHeight')} value={state.manufacturing.cover.wallHeight} onChange={(wallHeight) => state.patchMfg((mfg) => ({ ...mfg, cover: { ...mfg.cover, wallHeight } }))} />}
        </>
      )}
      <Check
        label={t('entryExit')}
        tip={t('entryExitTip')}
        checked={state.manufacturing.wiring.entries !== false}
        onChange={(entries) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, entries } }))}
      />
      <NumberField
        label={t('tunnelDiameter')}
        value={state.manufacturing.wiring.diameter}
        min={0.8}
        tip={t('entryExitTip')}
        onChange={(diameter) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, diameter } }))}
      />
      <Check
        label={t('cableTunnel')}
        checked={state.manufacturing.wiring.enabled}
        tip={t('cableTunnelTip')}
        onChange={(enabled) =>
          state.patchMfg((mfg) => ({
            ...mfg,
            wiring: {
              ...mfg.wiring,
              enabled,
              entries: enabled ? true : mfg.wiring.entries,
              showGuides: enabled ? true : mfg.wiring.showGuides,
              linkIds: enabled
                ? Array.from(new Set([...(mfg.wiring.linkIds ?? []), ...mfg.bridges.enabledIds]))
                : mfg.wiring.linkIds,
              placing: enabled ? mfg.wiring.placing : false,
            },
          }))
        }
      />
      {state.manufacturing.wiring.enabled && (
        <>
          <Select
            label={t('tunnelMode')}
            value={state.manufacturing.wiring.mode ?? 'auto'}
            onChange={(mode) =>
              state.patchMfg((mfg) => ({
                ...mfg,
                wiring: {
                  ...mfg.wiring,
                  mode: mode as 'auto' | 'manual',
                  placing: mode === 'manual' ? mfg.wiring.placing : false,
                },
              }))
            }
            options={[
              { id: 'auto', label: t('tunnelModeAuto') },
              { id: 'manual', label: t('tunnelModeManual') },
            ]}
          />
          <p className="note">{t('tunnelModeTip')}</p>
          <Check
            label={t('tunnelGuides')}
            tip={t('tunnelGuidesTip')}
            checked={state.manufacturing.wiring.showGuides !== false}
            onChange={(showGuides) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, showGuides } }), { rebuild: false })}
          />
          {(state.manufacturing.wiring.mode ?? 'auto') === 'manual' && (
            <div className="row">
              <button
                type="button"
                className={state.manufacturing.wiring.placing || state.uiTool === 'tunnel' ? 'on' : ''}
                onClick={() => state.setTunnelPlacing(!(state.manufacturing.wiring.placing || state.uiTool === 'tunnel'))}
              >
                {t('drawTunnel')}
              </button>
              <button type="button" onClick={() => state.clearManualTunnels()} disabled={!state.manufacturing.wiring.manual?.length}>
                {t('clearManualTunnels')}
              </button>
            </div>
          )}
          {(state.manufacturing.wiring.mode ?? 'auto') === 'manual' && (
            <p className="note">
              {t('drawTunnelTip')}{' '}
              {(state.manufacturing.wiring.manual?.length ?? 0) > 0
                ? t('manualTunnelCount', { n: state.manufacturing.wiring.manual!.length })
                : ''}
            </p>
          )}
          <Select label={t('tunnelShape')} value={state.manufacturing.wiring.shape} onChange={(shape) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, shape: shape as 'circle' | 'rect' } }))} options={[{ id: 'circle', label: t('circular') }, { id: 'rect', label: t('rectangular') }]} />
          {state.manufacturing.wiring.shape === 'rect' && <NumberField label={t('tunnelHeight')} value={state.manufacturing.wiring.height} min={0.4} onChange={(height) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, height } }))} />}
          <NumberField label={t('lateralOffset')} value={state.manufacturing.wiring.lateral} onChange={(lateral) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, lateral } }))} />
          <Check label={t('centerInFloor')} checked={state.manufacturing.wiring.centered} onChange={(centered) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, centered } }))} />
          {!state.manufacturing.wiring.centered && <NumberField label={t('tunnelElevation')} value={state.manufacturing.wiring.elevation} onChange={(elevation) => state.patchMfg((mfg) => ({ ...mfg, wiring: { ...mfg.wiring, elevation } }))} />}
        </>
      )}
      <div className="field">
        <span>{t('bridgeSize')}</span>
        <div className="panel-bridge-slider">
          <LiveRange
            label={t('bridgeWidthShort')}
            value={state.manufacturing.bridges.width}
            min={1}
            max={16}
            step={0.5}
            unit="mm"
            onChange={(width, phase) => {
              state.patchBridgesLive({ width });
              if (phase === 'commit') state.requestRebuild();
            }}
          />
        </div>
        <div className="panel-bridge-slider">
          <LiveRange
            label={t('bridgeThicknessShort')}
            title={t('bridgeFloorTip')}
            value={state.manufacturing.bridges.thickness}
            min={0.6}
            max={4}
            step={0.2}
            unit="mm"
            onChange={(thickness, phase) => {
              state.patchBridgesLive({ thickness, elevation: 0 });
              if (phase === 'commit') state.requestRebuild();
            }}
          />
        </div>
      </div>
      <NumberField label={t('suggestionGap')} value={state.manufacturing.bridges.maxGap} min={1} tip={t('suggestionGapTip')} onChange={(maxGap) => state.patchMfg((mfg) => ({ ...mfg, bridges: { ...mfg.bridges, maxGap } }))} />
      <Bridges />
      <p className="note">{t('mountsNote')}</p>
      <Select
        label={t('mountType')}
        value={state.manufacturing.mountDefaults.kind}
        onChange={(kind) =>
          state.patchMfg(
            (mfg) => ({ ...mfg, mountDefaults: { ...mfg.mountDefaults, kind: kind as typeof mfg.mountDefaults.kind } }),
            { rebuild: false },
          )
        }
        options={[
          { id: 'hole', label: t('mountHole') },
          { id: 'countersink', label: t('mountCountersink') },
          { id: 'keyhole', label: t('mountKeyhole') },
          { id: 'tab', label: t('mountTab') },
          { id: 'hanging', label: t('mountHanging') },
        ]}
      />
      <NumberField
        label={t('holeDiameter')}
        value={state.manufacturing.mountDefaults.diameter}
        min={1}
        onChange={(diameter) =>
          state.patchMfg((mfg) => ({ ...mfg, mountDefaults: { ...mfg.mountDefaults, diameter } }), { rebuild: false })
        }
      />
      <NumberField
        label={t('countersinkDiameter')}
        value={state.manufacturing.mountDefaults.countersinkDiameter}
        min={2}
        onChange={(countersinkDiameter) =>
          state.patchMfg((mfg) => ({ ...mfg, mountDefaults: { ...mfg.mountDefaults, countersinkDiameter } }), {
            rebuild: false,
          })
        }
      />
      <NumberField
        label={t('tabWidth')}
        value={state.manufacturing.mountDefaults.tabWidth}
        min={2}
        onChange={(tabWidth) =>
          state.patchMfg((mfg) => ({ ...mfg, mountDefaults: { ...mfg.mountDefaults, tabWidth } }), { rebuild: false })
        }
      />
      <NumberField
        label={t('tabLength')}
        value={state.manufacturing.mountDefaults.tabLength}
        min={2}
        onChange={(tabLength) =>
          state.patchMfg((mfg) => ({ ...mfg, mountDefaults: { ...mfg.mountDefaults, tabLength } }), { rebuild: false })
        }
      />
      <Check
        label={t('placeMount')}
        checked={state.manufacturing.mountDefaults.placing}
        onChange={(placing) =>
          state.patchMfg((mfg) => ({ ...mfg, mountDefaults: { ...mfg.mountDefaults, placing } }), { rebuild: false })
        }
      />
    </>
  );
}

function Bridges() {
  const t = useT();
  const drawing = useProject((state) => state.drawing);
  const enabled = useProject((state) => state.manufacturing.bridges.enabledIds);
  const links = useProject((state) => state.manufacturing.wiring.linkIds);
  const manual = useProject((state) => state.manufacturing.bridges.manual);
  const toggleBridge = useProject((state) => state.toggleBridge);
  const toggleLink = useProject((state) => state.toggleLink);
  const addManualBridge = useProject((state) => state.addManualBridge);
  const removeBridge = useProject((state) => state.removeBridge);
  const clearBridges = useProject((state) => state.clearBridges);
  const dismissed = useProject((state) => state.manufacturing.bridges.dismissedIds ?? EMPTY_STRINGS);
  return (
    <div className="bridges">
      <p className="note">{t('bridgesNote')}</p>
      <p className="note">{t('bridgeToolTip')}</p>
      <div className="row">
        <button
          type="button"
          disabled={!manual.length && !enabled.length && !dismissed.length}
          onClick={() => clearBridges()}
        >
          {t('clearBridges')}
        </button>
      </div>
      {(drawing?.bridges ?? [])
        .filter((bridge) => !dismissed.includes(bridge.id))
        .map((bridge) => (
          <div
            key={bridge.id}
            className="bridge"
            onClick={() => useProject.getState().selectBridge(bridge.id)}
          >
            <Check
              label={`${t('bridge')} ${bridge.distance.toFixed(1)} mm`}
              checked={enabled.includes(bridge.id)}
              onChange={() => {
                useProject.getState().selectBridge(bridge.id);
                if (!enabled.includes(bridge.id)) useProject.getState().enableBridgeWithTunnel(bridge.id, false);
                else toggleBridge(bridge.id);
              }}
            />
            <Check label={t('cableLink')} checked={links.includes(bridge.id)} tip={t('cableLinkTip')} onChange={() => toggleLink(bridge.id)} />
            <button type="button" onClick={() => removeBridge(bridge.id)}>
              {t('removeBridge')}
            </button>
          </div>
        ))}
      {manual.map((bridge) => (
        <div
          key={bridge.id}
          className="row"
          onClick={() => useProject.getState().selectBridge(bridge.id)}
        >
          <p className="note">
            {t('manualBridge')} ({bridge.x1.toFixed(0)}, {bridge.y1.toFixed(0)}) → ({bridge.x2.toFixed(0)}, {bridge.y2.toFixed(0)})
          </p>
          <button type="button" onClick={() => removeBridge(bridge.id)}>
            {t('removeBridge')}
          </button>
        </div>
      ))}
      <ManualBridge onAdd={addManualBridge} />
    </div>
  );
}

function ManualBridge({ onAdd }: { onAdd: (x1: number, y1: number, x2: number, y2: number) => void }) {
  const t = useT();
  const drawing = useProject((state) => state.drawing);
  const ends = (drawing?.paths ?? []).flatMap((path, index) =>
    path.closed ? [] : [
      { id: `${index}-0`, label: t('pathStart', { n: index + 1 }), x: path.points[0].x, y: path.points[0].y },
      { id: `${index}-1`, label: t('pathEnd', { n: index + 1 }), x: path.points[path.points.length - 1].x, y: path.points[path.points.length - 1].y },
    ],
  );
  const a = useRef(ends[0]?.id ?? '');
  const b = useRef(ends[1]?.id ?? '');
  if (ends.length < 2) return null;
  return (
    <div className="row">
      <select defaultValue={ends[0].id} onChange={(event) => { a.current = event.target.value; }}>
        {ends.map((end) => <option key={end.id} value={end.id}>{end.label}</option>)}
      </select>
      <select defaultValue={ends[1].id} onChange={(event) => { b.current = event.target.value; }}>
        {ends.map((end) => <option key={end.id} value={end.id}>{end.label}</option>)}
      </select>
      <button type="button" onClick={() => {
        const left = ends.find((end) => end.id === (a.current || ends[0].id));
        const right = ends.find((end) => end.id === (b.current || ends[1].id));
        if (left && right && left.id !== right.id) onAdd(left.x, left.y, right.x, right.y);
      }}>{t('addBridge')}</button>
    </div>
  );
}

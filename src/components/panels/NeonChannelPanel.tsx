import { estimateArtSignSize, suggestArtShellMode } from '../../geometry/art/buildArtBody';
import { estimatePetgFilament } from '../../geometry/filamentEstimate';
import { MATERIAL_PRESETS, type ArtShellMode, type EndCapStyle } from '../../types/project';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { NeonColors } from '../controls/NeonColors';
import { PathNeonColors } from '../controls/PathNeonColors';
import { Check } from '../controls/Fields';
import { SliderField } from '../controls/SliderField';
import { ProfileSketch } from './ProfileSketch';

const ART_SHELL_MODES: ArtShellMode[] = ['auto', 'block', 'contour', 'shape'];

/**
 * SignFlex-ordered channel block:
 * Gövde Tipi → 2 Neon channel (or ART) → Base → Lit view → NeonFlex tube size
 */
export function NeonChannelPanel() {
  const t = useT();
  const bodyStyle = useProject((state) => state.bodyStyle ?? 'channel');
  const setBodyStyle = useProject((state) => state.setBodyStyle);
  const art = useProject((state) => state.art);
  const patchArt = useProject((state) => state.patchArt);
  const drawing = useProject((state) => state.drawing);
  const result = useProject((state) => state.result);
  const filamentDensity = useProject((state) => state.manufacturing.filamentDensity);
  const generation = useProject((state) => state.generation);
  const setGeneration = useProject((state) => state.setGeneration);
  const gen1 = useProject((state) => state.gen1);
  const gen2 = useProject((state) => state.gen2);
  const backWall = useProject((state) => state.manufacturing.backWall);
  const appearance = useProject((state) => state.appearance);
  const pathOptions = useProject((state) => state.pathOptions);
  const patchGen1 = useProject((state) => state.patchGen1);
  const patchGen2 = useProject((state) => state.patchGen2);
  const patchPath = useProject((state) => state.patchPath);
  const patchMfg = useProject((state) => state.patchMfg);
  const patchAppearance = useProject((state) => state.patchAppearance);

  const isArt = bodyStyle === 'art';

  const cavityWidth =
    generation === 2
      ? gen2.internalMode === 'auto'
        ? gen2.diffuserWidth + gen2.insertionClearance + gen2.printingTolerance
        : gen2.channelWidth
      : gen1.internalMode === 'auto'
        ? gen1.neonWidth + gen1.insertionClearance + gen1.printingTolerance
        : gen1.internalChannelWidth;

  const depth = generation === 2 ? gen2.channelDepth : gen1.channelDepth;
  const wall = generation === 2 ? gen2.wallThickness : gen1.wallThickness;
  const floor = generation === 2 ? gen2.bottomThickness : gen1.bottomThickness;
  const baseMargin = generation === 2 ? gen2.baseMargin : gen1.baseMargin;
  const baseHeight = generation === 2 ? gen2.baseHeight : gen1.baseHeight;
  const endCap = (generation === 2 ? gen2.endCap : gen1.endCap) ?? 'round';

  const setCavityWidth = (width: number, phase?: 'draft' | 'commit') => {
    if (generation === 2) patchGen2({ channelWidth: width, internalMode: 'manual' }, phase);
    else patchGen1({ internalChannelWidth: width, internalMode: 'manual' }, phase);
  };

  const artWallHeight = art.channelDepthMm;
  const artTotalZ = art.bottomFillMm + art.channelDepthMm;
  const artPaths =
    drawing?.paths?.map((p) => ({ points: p.points, closed: p.closed })) ?? [];
  const artSuggested = artPaths.length
    ? suggestArtShellMode(artPaths, art.channelWidthMm / 2)
    : 'contour';
  const artResolvedShell = art.shellMode === 'auto' ? artSuggested : art.shellMode;
  const artSignSize = artPaths.length ? estimateArtSignSize(artPaths, art) : null;
  const artPetg =
    result?.material?.solidVolumeMm3 != null && result.material.solidVolumeMm3 > 0
      ? estimatePetgFilament(result.material.solidVolumeMm3, result.material.density || filamentDensity)
      : null;

  return (
    <div className="neon-channel-panel">
      <section className="sf-block">
        <h2 className="sf-block-title">{t('bodyStyle')}</h2>
        <div className="gen-tabs gen-tabs-row" role="group" aria-label={t('bodyStyle')}>
          <button type="button" className={!isArt ? 'on' : ''} onClick={() => setBodyStyle('channel')}>
            {t('bodyStyleChannel')}
          </button>
          <button type="button" className={isArt ? 'on' : ''} onClick={() => setBodyStyle('art')}>
            {t('bodyStyleArt')}
          </button>
        </div>
        <p className="note">{isArt ? t('bodyStyleArtHint') : t('bodyStyleChannelHint')}</p>
      </section>

      {isArt ? (
        <>
          <section className="sf-block">
            <h2 className="sf-block-title">2 · {t('artBody')}</h2>
            <div className="field">
              <span title={t('artSignSizeTip')}>{t('artSignSize')}</span>
              {artSignSize && artSignSize.widthMm > 0.5 ? (
                <p className="note art-sign-size">
                  {t('artSignSizeValue', {
                    width: artSignSize.widthMm.toFixed(1),
                    height: artSignSize.heightMm.toFixed(1),
                    depth: artSignSize.depthMm.toFixed(1),
                  })}
                </p>
              ) : (
                <p className="note">{t('artSignSizeNeed')}</p>
              )}
              {artPetg ? (
                <p className="note" title={t('petgFilamentTip')}>
                  {t('petgFilamentValue', {
                    mass: artPetg.massG.toFixed(1),
                    length: artPetg.lengthM.toFixed(2),
                  })}
                </p>
              ) : null}
            </div>

            <div className="field">
              <span title={t('artShellTip')}>{t('artShell')}</span>
              <div className="gen-tabs gen-tabs-row" role="group" aria-label={t('artShell')}>
                {ART_SHELL_MODES.map((mode) => (
                  <button
                    type="button"
                    key={mode}
                    className={art.shellMode === mode ? 'on' : ''}
                    title={t(
                      mode === 'auto'
                        ? 'artShellAutoTip'
                        : mode === 'block'
                          ? 'artShellBlockTip'
                          : mode === 'contour'
                            ? 'artShellContourTip'
                            : 'artShellShapeTip',
                    )}
                    onClick={() => patchArt({ shellMode: mode })}
                  >
                    {t(
                      mode === 'auto'
                        ? 'artShellAuto'
                        : mode === 'block'
                          ? 'artShellBlock'
                          : mode === 'contour'
                            ? 'artShellContour'
                            : 'artShellShape',
                    )}
                  </button>
                ))}
              </div>
              <p className="note">
                {art.shellMode === 'auto'
                  ? t('artShellAutoHint', {
                      mode: t(
                        artResolvedShell === 'block'
                          ? 'artShellBlock'
                          : artResolvedShell === 'contour'
                            ? 'artShellContour'
                            : 'artShellShape',
                      ),
                    })
                  : t('artShellTip')}
              </p>
            </div>

            {artResolvedShell === 'block' ? (
              <div className="field">
                <span title={t('artBlockFitTip')}>{t('artBlockFit')}</span>
                <div className="chip-row" role="group" aria-label={t('artBlockFit')}>
                  <button
                    type="button"
                    className={art.blockFit === 'rect' ? 'on' : ''}
                    onClick={() => patchArt({ shellMode: 'block', blockFit: 'rect' })}
                  >
                    {t('artBlockFitRect')}
                  </button>
                  <button
                    type="button"
                    className={art.blockFit === 'square' ? 'on' : ''}
                    onClick={() => patchArt({ shellMode: 'block', blockFit: 'square' })}
                  >
                    {t('artBlockFitSquare')}
                  </button>
                </div>
              </div>
            ) : null}

            <SliderField
              label={t('artBodyOffset')}
              value={art.bodyOffsetMm}
              min={1}
              max={80}
              step={0.5}
              tip={t('artBodyOffsetTip')}
              onChange={(bodyOffsetMm, phase) =>
                patchArt({ bodyOffsetMm, bodyMarginXMm: bodyOffsetMm, bodyMarginYMm: bodyOffsetMm }, phase)
              }
            />
            {artResolvedShell !== 'block' ? (
              <SliderField
                label={t('artMergeGap')}
                value={art.mergeGapMm}
                min={0}
                max={40}
                step={0.5}
                tip={t('artMergeGapTip')}
                onChange={(mergeGapMm, phase) => patchArt({ mergeGapMm }, phase)}
              />
            ) : null}
            <SliderField
              label={t('artCornerFillet')}
              value={art.cornerFilletMm}
              min={0}
              max={40}
              step={0.5}
              tip={t('artCornerFilletTip')}
              onChange={(cornerFilletMm, phase) => patchArt({ cornerFilletMm }, phase)}
            />
            <div className="field">
              <span title={t('artBottomFillTip')}>{t('artBottomFill')}</span>
              <div className="chip-row" role="group" aria-label={t('artBottomFill')}>
                {([0.8, 1.6, 2.4] as const).map((v) => (
                  <button
                    type="button"
                    key={v}
                    className={art.bottomFillMm === v ? 'on' : ''}
                    onClick={() => patchArt({ bottomFillMm: v })}
                  >
                    {v} mm
                  </button>
                ))}
              </div>
            </div>
            <SliderField
              label={t('artChannelDepth')}
              value={art.channelDepthMm}
              min={2}
              max={48}
              step={0.5}
              tip={t('artChannelDepthTip')}
              onChange={(channelDepthMm, phase) => patchArt({ channelDepthMm }, phase)}
            />
            <p className="note">
              {t('artStackHeightNote', {
                floor: art.bottomFillMm.toFixed(1),
                walls: artWallHeight.toFixed(1),
                total: artTotalZ.toFixed(1),
              })}
            </p>
            <SliderField
              label={t('artChannelWidth')}
              value={art.channelWidthMm}
              min={4}
              max={16}
              step={0.1}
              tip={t('artChannelWidthTip')}
              onChange={(channelWidthMm, phase) => patchArt({ channelWidthMm }, phase)}
            />
            <SliderField
              label={t('artCableHole')}
              value={art.cableHoleMm}
              min={2.5}
              max={6}
              step={0.1}
              tip={t('artCableHoleTip')}
              onChange={(cableHoleMm, phase) => patchArt({ cableHoleMm }, phase)}
            />
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('artBodyColor')}</h2>
            <p className="note">{t('filamentColorHint')}</p>
            <div className="swatches channel-swatches">
              {MATERIAL_PRESETS.map((color) => (
                <button
                  type="button"
                  key={color.name}
                  title={color.name}
                  style={{ background: color.hex }}
                  className={appearance.channel === color.hex ? 'on' : ''}
                  onClick={() =>
                    patchAppearance({
                      channel: color.hex,
                      channelFinish: color.finish,
                      channelMaterial: 'petg',
                    })
                  }
                />
              ))}
            </div>
            <label className="field">
              <span>{t('customChannel')}</span>
              <input
                type="color"
                value={appearance.channel}
                aria-label={t('customChannel')}
                onChange={(event) => patchAppearance({ channel: event.target.value })}
              />
            </label>
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('artNeonColor')}</h2>
            <p className="note">{t('litViewHint')}</p>
            <NeonColors compact />
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('pathColors')}</h2>
            <PathNeonColors />
          </section>
        </>
      ) : (
        <>
          <div className="gen-tabs gen-tabs-row">
            <button type="button" className={generation === 1 ? 'on' : ''} onClick={() => setGeneration(1)}>
              {t('gen1Short')}
            </button>
            <button type="button" className={generation === 2 ? 'on' : ''} onClick={() => setGeneration(2)}>
              {t('gen2Short')}
            </button>
          </div>

          <section className="sf-block">
            <h2 className="sf-block-title">2 · {t('neonChannel')}</h2>
            <SliderField label={t('channelWidth')} value={cavityWidth} min={2} max={20} step={0.1} tip={t('channelWidthTip')} onChange={setCavityWidth} />
            <SliderField
              label={t('channelDepth')}
              value={depth}
              min={2}
              max={40}
              step={0.1}
              tip={t('channelDepthTip')}
              onChange={(channelDepth, phase) =>
                generation === 2 ? patchGen2({ channelDepth }, phase) : patchGen1({ channelDepth }, phase)
              }
            />
            {(() => {
              const neonH = generation === 1 ? gen1.neonHeight : gen2.diffuserHeight;
              const delta = depth - neonH;
              const fitKey =
                delta > 0.35 ? 'wallVsNeonDeep' : delta < -0.35 ? 'wallVsNeonShallow' : 'wallVsNeonOk';
              return (
                <>
                  <p className="note">
                    {t(fitKey, { walls: depth.toFixed(1), neon: neonH.toFixed(1) })}
                  </p>
                  <p className="note">
                    {baseHeight > 0.05
                      ? t('outerHeightNoteWithBase', {
                          base: baseHeight.toFixed(1),
                          floor: floor.toFixed(1),
                          walls: depth.toFixed(1),
                          total: (baseHeight + floor + depth).toFixed(1),
                        })
                      : t('outerHeightNote', {
                          floor: floor.toFixed(1),
                          walls: depth.toFixed(1),
                          total: (floor + depth).toFixed(1),
                        })}
                  </p>
                </>
              );
            })()}
            <SliderField
              label={t('wallThickness')}
              value={wall}
              min={0.6}
              max={5}
              step={0.1}
              tip={t('wallThicknessTip')}
              onChange={(wallThickness, phase) =>
                generation === 2 ? patchGen2({ wallThickness }, phase) : patchGen1({ wallThickness }, phase)
              }
            />
            <SliderField
              label={t('bottomThickness')}
              value={floor}
              min={0.4}
              max={5}
              step={0.1}
              tip={t('bottomThicknessTip')}
              onChange={(bottomThickness, phase) =>
                generation === 2 ? patchGen2({ bottomThickness }, phase) : patchGen1({ bottomThickness }, phase)
              }
            />
            <SliderField
              label={t('smoothInnerCorners')}
              value={pathOptions.cornerRadius}
              min={0}
              max={8}
              step={0.1}
              tip={t('cornerRadiusTip')}
              onChange={(cornerRadius, phase) => patchPath({ cornerRadius }, phase)}
            />
            <SliderField
              label={t('minimumBend')}
              value={pathOptions.minBendRadius}
              min={0}
              max={40}
              step={0.5}
              tip={t('minimumBendTip')}
              onChange={(minBendRadius, phase) => patchPath({ minBendRadius }, phase)}
            />
            <div className="panel-perfil" aria-label={t('crossSection')}>
              <ProfileSketch compact />
            </div>
            <div className="field">
              <span title={t('endCapTip')}>{t('endCap')}</span>
              <div className="chip-row" role="group" aria-label={t('endCap')}>
                {(['round', 'butt'] as EndCapStyle[]).map((style) => (
                  <button
                    type="button"
                    key={style}
                    className={endCap === style ? 'on' : ''}
                    onClick={() => (generation === 2 ? patchGen2({ endCap: style }) : patchGen1({ endCap: style }))}
                  >
                    {t(style === 'round' ? 'endCapRound' : 'endCapButt')}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('base')}</h2>
            <SliderField
              label={t('baseMargin')}
              value={baseMargin}
              min={0}
              max={30}
              step={0.5}
              tip={t('baseMarginTip')}
              onChange={(value, phase) =>
                generation === 2 ? patchGen2({ baseMargin: value }, phase) : patchGen1({ baseMargin: value }, phase)
              }
            />
            <SliderField
              label={t('baseHeight')}
              value={baseHeight}
              min={0}
              max={12}
              step={0.5}
              tip={t('baseHeightTip')}
              onChange={(value, phase) =>
                generation === 2 ? patchGen2({ baseHeight: value }, phase) : patchGen1({ baseHeight: value }, phase)
              }
            />
            <p className="note">
              {baseMargin > 0.05
                ? t('baseFlangeNote', {
                    margin: baseMargin.toFixed(1),
                    height: (baseHeight > 0.05 ? baseHeight : floor).toFixed(1),
                  })
                : t('baseMarginNeedsHeight')}
            </p>
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('backWall')}</h2>
            <Check
              label={t('backWallEnable')}
              checked={backWall.enabled}
              onChange={(enabled) => patchMfg((mfg) => ({ ...mfg, backWall: { ...mfg.backWall, enabled } }))}
            />
            {backWall.enabled ? (
              <>
                <div className="field">
                  <span>{t('backWallShape')}</span>
                  <div className="chip-row" role="group" aria-label={t('backWallShape')}>
                    <button
                      type="button"
                      className={backWall.shape === 'rect' ? 'on' : ''}
                      onClick={() => patchMfg((mfg) => ({ ...mfg, backWall: { ...mfg.backWall, shape: 'rect' } }))}
                    >
                      {t('backWallRect')}
                    </button>
                    <button
                      type="button"
                      className={backWall.shape === 'square' ? 'on' : ''}
                      onClick={() => patchMfg((mfg) => ({ ...mfg, backWall: { ...mfg.backWall, shape: 'square' } }))}
                    >
                      {t('backWallSquare')}
                    </button>
                  </div>
                </div>
                <SliderField
                  label={t('backWallMargin')}
                  value={backWall.margin}
                  min={0}
                  max={120}
                  step={0.5}
                  tip={t('backWallMarginTip')}
                  onChange={(margin, phase) => patchMfg((mfg) => ({ ...mfg, backWall: { ...mfg.backWall, margin } }), { rebuild: phase !== 'draft' })}
                />
                <SliderField
                  label={t('backWallThickness')}
                  value={backWall.thickness}
                  min={0.6}
                  max={12}
                  step={0.1}
                  tip={t('backWallThicknessTip')}
                  onChange={(thickness, phase) =>
                    patchMfg((mfg) => ({ ...mfg, backWall: { ...mfg.backWall, thickness } }), { rebuild: phase !== 'draft' })
                  }
                />
                <p className="note">{t('backWallHint')}</p>
              </>
            ) : null}
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('filamentColor')}</h2>
            <p className="note">{t('filamentColorHint')}</p>
            <div className="swatches channel-swatches">
              {MATERIAL_PRESETS.map((color) => (
                <button
                  type="button"
                  key={color.name}
                  title={color.name}
                  style={{ background: color.hex }}
                  className={appearance.channel === color.hex ? 'on' : ''}
                  onClick={() =>
                    patchAppearance({
                      channel: color.hex,
                      channelFinish: color.finish,
                      channelMaterial: 'petg',
                    })
                  }
                />
              ))}
            </div>
            <label className="field">
              <span>{t('customChannel')}</span>
              <input
                type="color"
                value={appearance.channel}
                aria-label={t('customChannel')}
                onChange={(event) => patchAppearance({ channel: event.target.value })}
              />
            </label>
            <p className="note">{t('petgOnly')}</p>
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('litView')}</h2>
            <p className="note">{t('litViewHint')}</p>
            <NeonColors compact />
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('pathColors')}</h2>
            <PathNeonColors />
          </section>

          <section className="sf-block">
            <h2 className="sf-block-title">{t('neonTube')}</h2>
            {generation === 1 ? (
              <>
                <SliderField
                  label={t('neonWidth')}
                  value={gen1.neonWidth}
                  min={2}
                  max={16}
                  step={0.1}
                  tip={t('neonWidthTip')}
                  onChange={(neonWidth, phase) => patchGen1({ neonWidth, internalMode: 'auto' }, phase)}
                />
                <SliderField
                  label={t('neonHeight')}
                  value={gen1.neonHeight}
                  min={2}
                  max={20}
                  step={0.1}
                  tip={t('neonHeightTip')}
                  onChange={(neonHeight, phase) => patchGen1({ neonHeight }, phase)}
                />
              </>
            ) : (
              <>
                <SliderField
                  label={t('diffuserWidth')}
                  value={gen2.diffuserWidth}
                  min={2}
                  max={16}
                  step={0.1}
                  onChange={(diffuserWidth, phase) => patchGen2({ diffuserWidth, internalMode: 'auto' }, phase)}
                />
                <SliderField
                  label={t('diffuserHeight')}
                  value={gen2.diffuserHeight}
                  min={1}
                  max={16}
                  step={0.1}
                  onChange={(diffuserHeight, phase) => patchGen2({ diffuserHeight }, phase)}
                />
                <SliderField
                  label={t('ledWidth')}
                  value={gen2.ledWidth}
                  min={2}
                  max={16}
                  step={0.1}
                  onChange={(ledWidth, phase) => patchGen2({ ledWidth }, phase)}
                />
                <SliderField
                  label={t('ledPitch')}
                  value={gen2.ledPitch}
                  min={4}
                  max={40}
                  step={0.5}
                  tip={t('ledPitchTip')}
                  onChange={(ledPitch, phase) => patchGen2({ ledPitch }, phase)}
                />
                <Check
                  label={t('dottedLeds')}
                  tip={t('dottedLedsTip')}
                  checked={appearance.dotted}
                  onChange={(dotted) => patchAppearance({ dotted })}
                />
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

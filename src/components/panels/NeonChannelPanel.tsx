import { estimateArtSignSize, suggestArtShellMode } from '../../geometry/art/buildArtBody';
import { estimatePetgFilament } from '../../geometry/filamentEstimate';
import {
  MATERIAL_PRESETS,
  type ArtShellMode,
  type EndCapStyle,
  type WallProfile,
} from '../../types/project';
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
  const appearance = useProject((state) => state.appearance);
  const pathOptions = useProject((state) => state.pathOptions);
  const patchGen1 = useProject((state) => state.patchGen1);
  const patchGen2 = useProject((state) => state.patchGen2);
  const patchPath = useProject((state) => state.patchPath);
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
  const wallProfile = (generation === 2 ? gen2.wallProfile : gen1.wallProfile) ?? 'straight';

  const setCavityWidth = (width: number, phase?: 'draft' | 'commit') => {
    if (generation === 2) patchGen2({ channelWidth: width, internalMode: 'manual' }, phase);
    else patchGen1({ internalChannelWidth: width, internalMode: 'manual' }, phase);
  };

  const artEffectiveDepth = Math.min(art.channelDepthMm, Math.max(1, art.bodyHeightMm - art.bottomFillMm));
  const artPaths =
    drawing?.paths?.map((p) => ({ points: p.points, closed: p.closed })) ?? [];
  const artSuggested = artPaths.length
    ? suggestArtShellMode(artPaths, art.channelWidthMm / 2)
    : 'contour';
  const artResolvedShell = art.shellMode === 'auto' ? artSuggested : art.shellMode;
  const artEnclosure: 'cloud' | 'rect' | 'square' =
    artResolvedShell === 'block' ? (art.blockFit === 'square' ? 'square' : 'rect') : 'cloud';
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

            <div className="field">
              <span title={t('artEnclosureTip')}>{t('artEnclosure')}</span>
              <div className="gen-tabs gen-tabs-row" role="group" aria-label={t('artEnclosure')}>
                <button
                  type="button"
                  className={artEnclosure === 'cloud' ? 'on' : ''}
                  title={t('artEnclosureCloudTip')}
                  onClick={() =>
                    patchArt({
                      shellMode: art.shellMode === 'shape' ? 'shape' : 'contour',
                    })
                  }
                >
                  {t('artEnclosureCloud')}
                </button>
                <button
                  type="button"
                  className={artEnclosure === 'rect' ? 'on' : ''}
                  title={t('artEnclosureRectTip')}
                  onClick={() => patchArt({ shellMode: 'block', blockFit: 'rect' })}
                >
                  {t('artEnclosureRect')}
                </button>
                <button
                  type="button"
                  className={artEnclosure === 'square' ? 'on' : ''}
                  title={t('artEnclosureSquareTip')}
                  onClick={() => patchArt({ shellMode: 'block', blockFit: 'square' })}
                >
                  {t('artEnclosureSquare')}
                </button>
              </div>
              <p className="note">{t('artEnclosureHint')}</p>
            </div>

            {artResolvedShell === 'block' ? (
              <>
                <div className="field">
                  <Check
                    label={t('artMarginLinked')}
                    checked={art.marginLinked}
                    tip={t('artMarginLinkedTip')}
                    onChange={(marginLinked) => {
                      if (marginLinked) {
                        const v = art.bodyOffsetMm;
                        patchArt({ marginLinked: true, bodyMarginXMm: v, bodyMarginYMm: v });
                      } else {
                        patchArt({ marginLinked: false });
                      }
                    }}
                  />
                </div>
                {art.marginLinked ? (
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
                ) : (
                  <>
                    <SliderField
                      label={t('artBodyMarginX')}
                      value={art.bodyMarginXMm}
                      min={1}
                      max={80}
                      step={0.5}
                      tip={t('artBodyMarginXTip')}
                      onChange={(bodyMarginXMm, phase) => patchArt({ bodyMarginXMm }, phase)}
                    />
                    <SliderField
                      label={t('artBodyMarginY')}
                      value={art.bodyMarginYMm}
                      min={1}
                      max={80}
                      step={0.5}
                      tip={t('artBodyMarginYTip')}
                      onChange={(bodyMarginYMm, phase) => patchArt({ bodyMarginYMm }, phase)}
                    />
                  </>
                )}
              </>
            ) : (
              <>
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
                <SliderField
                  label={t('artMergeGap')}
                  value={art.mergeGapMm}
                  min={0}
                  max={40}
                  step={0.5}
                  tip={t('artMergeGapTip')}
                  onChange={(mergeGapMm, phase) => patchArt({ mergeGapMm }, phase)}
                />
                <div className="field">
                  <span title={t('artShellJoinTip')}>{t('artShellJoin')}</span>
                  <div className="chip-row" role="group" aria-label={t('artShellJoin')}>
                    <button
                      type="button"
                      className={art.shellJoin === 'round' ? 'on' : ''}
                      onClick={() => patchArt({ shellJoin: 'round' })}
                    >
                      {t('artShellJoinRound')}
                    </button>
                    <button
                      type="button"
                      className={art.shellJoin === 'miter' ? 'on' : ''}
                      onClick={() => patchArt({ shellJoin: 'miter' })}
                    >
                      {t('artShellJoinMiter')}
                    </button>
                  </div>
                </div>
              </>
            )}

            {artResolvedShell === 'shape' ? (
              <div className="field">
                <Check
                  label={t('artFillCounters')}
                  checked={art.fillCounters}
                  tip={t('artFillCountersTip')}
                  onChange={(fillCounters) => patchArt({ fillCounters })}
                />
              </div>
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
            <SliderField
              label={t('artBodyHeight')}
              value={art.bodyHeightMm}
              min={6}
              max={50}
              step={0.5}
              tip={t('artBodyHeightTip')}
              onChange={(bodyHeightMm, phase) => patchArt({ bodyHeightMm }, phase)}
            />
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
              label={t('artChannelDepth')}
              value={art.channelDepthMm}
              min={2}
              max={48}
              step={0.5}
              tip={t('artChannelDepthTip')}
              onChange={(channelDepthMm, phase) => patchArt({ channelDepthMm }, phase)}
            />
            <p className="note">
              {t('artEffectiveDepthNote', {
                depth: artEffectiveDepth.toFixed(1),
                floor: (art.bodyHeightMm - artEffectiveDepth).toFixed(1),
              })}
            </p>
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
            <p className="note">
              {t('outerHeightNote', { height: (baseHeight + floor + depth).toFixed(1) })}
            </p>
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
                {(['round', 'butt', 'bevel'] as EndCapStyle[]).map((style) => (
                  <button
                    type="button"
                    key={style}
                    className={endCap === style ? 'on' : ''}
                    onClick={() => (generation === 2 ? patchGen2({ endCap: style }) : patchGen1({ endCap: style }))}
                  >
                    {t(style === 'round' ? 'endCapRound' : style === 'butt' ? 'endCapButt' : 'endCapBevel')}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span title={t('wallProfileTip')}>{t('wallProfile')}</span>
              <div className="chip-row" role="group" aria-label={t('wallProfile')}>
                {(['straight', 'rounded', 'bevel', 'taper'] as WallProfile[]).map((style) => (
                  <button
                    type="button"
                    key={style}
                    className={wallProfile === style ? 'on' : ''}
                    onClick={() =>
                      generation === 2 ? patchGen2({ wallProfile: style }) : patchGen1({ wallProfile: style })
                    }
                  >
                    {t(
                      style === 'straight'
                        ? 'wallStraight'
                        : style === 'rounded'
                          ? 'wallRounded'
                          : style === 'bevel'
                            ? 'wallBevel'
                            : 'wallTaper',
                    )}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span title={t('parallelPassesTip')}>{t('parallelPasses')}</span>
              <div className="parallel-sides">
                <div className="chip-row neon-stroke-mode" role="group" aria-label={t('parallelInner')}>
                  <span className="chip-label" title={t('parallelInnerTip')}>
                    {t('parallelInner')}
                  </span>
                  {([0, 1, 2, 3] as const).map((count) => (
                    <button
                      type="button"
                      key={`in-${count}`}
                      className={(pathOptions.parallelInner ?? 0) === count ? 'on' : ''}
                      onClick={() => patchPath({ parallelInner: count })}
                    >
                      {count}
                    </button>
                  ))}
                </div>
                <div className="chip-row neon-stroke-mode" role="group" aria-label={t('parallelOuter')}>
                  <span className="chip-label" title={t('parallelOuterTip')}>
                    {t('parallelOuter')}
                  </span>
                  {([0, 1, 2, 3] as const).map((count) => (
                    <button
                      type="button"
                      key={`out-${count}`}
                      className={(pathOptions.parallelOuter ?? 0) === count ? 'on' : ''}
                      onClick={() => patchPath({ parallelOuter: count })}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>
              <p className="note">{t('parallelPassesTip')}</p>
            </div>
            <Check
              label={t('splitClosed')}
              tip={t('splitClosedTip')}
              checked={pathOptions.splitClosed}
              onChange={(splitClosed) => patchPath({ splitClosed })}
            />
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
            <div className="chip-row" role="group" aria-label={t('channelMaterial')}>
              <button type="button" className="on" disabled title="PETG">
                PETG
              </button>
            </div>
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

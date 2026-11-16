import { MATERIAL_PRESETS, type EndCapStyle, type WallProfile } from '../../types/project';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { NeonColors } from '../controls/NeonColors';
import { PathNeonColors } from '../controls/PathNeonColors';
import { Check } from '../controls/Fields';
import { SliderField } from '../controls/SliderField';
import { ProfileSketch } from './ProfileSketch';

/**
 * SignFlex-ordered channel block:
 * 2 Neon channel → Base → Lit view → NeonFlex tube size
 */
export function NeonChannelPanel() {
  const t = useT();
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

  return (
    <div className="neon-channel-panel">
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
                onClick={() => (generation === 2 ? patchGen2({ wallProfile: style }) : patchGen1({ wallProfile: style }))}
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
        <Check label={t('splitClosed')} tip={t('splitClosedTip')} checked={pathOptions.splitClosed} onChange={(splitClosed) => patchPath({ splitClosed })} />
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
            <Check label={t('dottedLeds')} tip={t('dottedLedsTip')} checked={appearance.dotted} onChange={(dotted) => patchAppearance({ dotted })} />
          </>
        )}
      </section>
    </div>
  );
}

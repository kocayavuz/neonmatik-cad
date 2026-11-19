import { MATERIAL_PRESETS } from '../../types/project';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { NeonColors } from './NeonColors';
import { PathNeonColors } from './PathNeonColors';
import { NumberField } from './Fields';

/** Always-visible wall + light controls (SignFlex-style quick channel bar). */
export function ChannelLightControls() {
  const t = useT();
  const generation = useProject((state) => state.generation);
  const gen1 = useProject((state) => state.gen1);
  const gen2 = useProject((state) => state.gen2);
  const gen3 = useProject((state) => state.gen3);
  const appearance = useProject((state) => state.appearance);
  const patchGen1 = useProject((state) => state.patchGen1);
  const patchGen2 = useProject((state) => state.patchGen2);
  const patchGen3 = useProject((state) => state.patchGen3);
  const patchAppearance = useProject((state) => state.patchAppearance);

  const wall =
    generation === 1 ? gen1.wallThickness : generation === 2 ? gen2.wallThickness : gen3.wallThickness;
  const depth = generation === 1 ? gen1.channelDepth : generation === 2 ? gen2.channelDepth : gen3.cavityHeight;
  const baseMargin = generation === 1 ? gen1.baseMargin : generation === 2 ? gen2.baseMargin : 0;
  const baseHeight = generation === 1 ? gen1.baseHeight : generation === 2 ? gen2.baseHeight : 0;
  const bottom = generation === 1 ? gen1.bottomThickness : generation === 2 ? gen2.bottomThickness : gen3.bottomThickness;

  const setWall = (wallThickness: number) => {
    if (generation === 1) patchGen1({ wallThickness });
    else if (generation === 2) patchGen2({ wallThickness });
    else patchGen3({ wallThickness });
  };
  const setDepth = (value: number) => {
    if (generation === 1) patchGen1({ channelDepth: value });
    else if (generation === 2) patchGen2({ channelDepth: value });
    else patchGen3({ cavityHeight: value });
  };
  const setBottom = (bottomThickness: number) => {
    if (generation === 1) patchGen1({ bottomThickness });
    else if (generation === 2) patchGen2({ bottomThickness });
    else patchGen3({ bottomThickness });
  };
  const setBaseMargin = (value: number) => {
    if (generation === 1) patchGen1({ baseMargin: value });
    else if (generation === 2) patchGen2({ baseMargin: value });
  };
  const setBaseHeight = (value: number) => {
    if (generation === 1) patchGen1({ baseHeight: value });
    else if (generation === 2) patchGen2({ baseHeight: value });
  };

  return (
    <div className="channel-light">
      <div className="channel-light-block">
        <p className="kicker">{t('channelWall')}</p>
        <p className="note">{t('channelWallHint')}</p>
        <div className="field-grid channel-light-grid">
          <NumberField label={t('channelDepth')} value={depth} min={1} max={40} step={0.1} tip={t('channelDepthTip')} onChange={setDepth} />
          <NumberField label={t('wallThickness')} value={wall} min={0.4} step={0.1} tip={t('wallThicknessTip')} onChange={setWall} />
          <NumberField label={t('bottomThickness')} value={bottom} min={0.4} step={0.1} onChange={setBottom} />
          <p className="note">
            {generation !== 3 && baseHeight > 0.05
              ? t('outerHeightNoteWithBase', {
                  base: baseHeight.toFixed(1),
                  floor: bottom.toFixed(1),
                  walls: depth.toFixed(1),
                  total: (baseHeight + bottom + depth).toFixed(1),
                })
              : t('outerHeightNote', {
                  floor: bottom.toFixed(1),
                  walls: depth.toFixed(1),
                  total: ((generation === 3 ? 0 : baseHeight) + bottom + depth).toFixed(1),
                })}
          </p>
          {generation !== 3 && (
            <>
              <NumberField label={t('baseMargin')} value={baseMargin} min={0} step={0.5} tip={t('baseMarginTip')} onChange={setBaseMargin} />
              <NumberField label={t('baseHeight')} value={baseHeight} min={0} step={0.5} tip={t('baseHeightTip')} onChange={setBaseHeight} />
            </>
          )}
        </div>
      </div>

      <div className="channel-light-block">
        <p className="kicker">{t('neonColor')}</p>
        <NeonColors compact />
        <div className="swatches channel-swatches">
          {MATERIAL_PRESETS.map((color) => (
            <button
              type="button"
              key={color.name}
              title={color.name}
              style={{ background: color.hex }}
              className={appearance.channel === color.hex ? 'on' : ''}
              onClick={() => patchAppearance({ channel: color.hex, channelFinish: color.finish })}
            />
          ))}
        </div>
        <p className="note">{t('neonColorHint')}</p>
      </div>

      <div className="channel-light-block">
        <p className="kicker">{t('pathColors')}</p>
        <PathNeonColors />
      </div>
    </div>
  );
}

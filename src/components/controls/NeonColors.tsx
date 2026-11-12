import { LED_PRESETS } from '../../types/project';
import { useProject } from '../../state/store';
import { Check, NumberField } from './Fields';
import { useT } from '../../i18n/useT';

export function NeonColors({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const appearance = useProject((state) => state.appearance);
  const paintByPath = useProject((state) => state.manufacturing.paintByPath);
  const selectedPathId = useProject((state) => state.selectedPathId);
  const patchAppearance = useProject((state) => state.patchAppearance);

  const paintTarget = paintByPath && selectedPathId;
  const activeHex = paintTarget
    ? appearance.pathColors[selectedPathId] ?? appearance.led
    : appearance.led;

  const applyColor = (hex: string) => {
    if (paintTarget) useProject.getState().setPathColor(selectedPathId, hex);
    else patchAppearance({ led: hex });
  };

  return (
    <div className={`neon-colors ${compact ? 'compact' : ''}`}>
      {paintTarget ? <p className="note">{t('paintByPathEditing')}</p> : null}
      <div className="neon-swatches" role="listbox" aria-label={t('neonColor')}>
        {LED_PRESETS.map((color) => (
          <button
            type="button"
            key={color.name}
            role="option"
            title={color.name}
            aria-selected={activeHex.toLowerCase() === color.hex.toLowerCase()}
            className={activeHex.toLowerCase() === color.hex.toLowerCase() ? 'on' : ''}
            style={{ background: color.hex, boxShadow: appearance.ledOn ? `0 0 10px ${color.glow ?? color.hex}` : 'none' }}
            onClick={() => applyColor(color.hex)}
          />
        ))}
      </div>
      <div className="neon-custom row">
        <label className="field">
          <span>HEX</span>
          <input
            value={activeHex}
            onChange={(event) => {
              const value = event.target.value.trim();
              if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) applyColor(value);
              else if (value.startsWith('#') && !paintTarget) patchAppearance({ led: value.slice(0, 7) });
            }}
          />
        </label>
        <label className="field">
          <span>RGB</span>
          <input
            type="color"
            value={/^#([0-9a-fA-F]{6})$/.test(activeHex) ? activeHex : '#ffd4a8'}
            aria-label={t('customLed')}
            onChange={(event) => applyColor(event.target.value)}
          />
        </label>
      </div>
      <div className="neon-toggles">
        <Check
          label={t('ledOn')}
          checked={appearance.ledOn}
          onChange={(ledOn) =>
            patchAppearance({
              ledOn,
              ...(ledOn && appearance.glowIntensity <= 0.02 ? { glowIntensity: 1.15 } : {}),
              ...(ledOn && appearance.brightness <= 0.2 ? { brightness: 1.45 } : {}),
            })
          }
        />
        <div className="chip-row neon-look-presets" role="group" aria-label={t('litLook')}>
          {(
            [
              { id: 'soft', label: t('litSoft'), brightness: 1.05, glowIntensity: 0.7 },
              { id: 'studio', label: t('litStudio'), brightness: 1.3, glowIntensity: 0.95 },
              { id: 'night', label: t('litNight'), brightness: 1.45, glowIntensity: 1.1 },
            ] as const
          ).map((preset) => (
            <button
              type="button"
              key={preset.id}
              className={
                appearance.ledOn &&
                Math.abs(appearance.brightness - preset.brightness) < 0.08 &&
                Math.abs(appearance.glowIntensity - preset.glowIntensity) < 0.08
                  ? 'on'
                  : ''
              }
              onClick={() =>
                patchAppearance({
                  ledOn: true,
                  brightness: preset.brightness,
                  glowIntensity: preset.glowIntensity,
                })
              }
            >
              {preset.label}
            </button>
          ))}
        </div>
        <NumberField label={t('brightness')} unit="" value={appearance.brightness} min={0.2} max={4} step={0.05} onChange={(brightness) => patchAppearance({ brightness, ledOn: true })} />
        <NumberField label={t('glowIntensity')} unit="" value={appearance.glowIntensity} min={0} max={3} step={0.05} onChange={(glowIntensity) => patchAppearance({ glowIntensity, ledOn: true })} />
      </div>
    </div>
  );
}

export function resolveNeonLook(hex: string): { glow: string; core: string; off: string } {
  const preset = LED_PRESETS.find((item) => item.hex.toLowerCase() === hex.toLowerCase());
  const glow = preset?.glow ?? hex;
  return {
    glow,
    // Hotter core for tube body — closer to white for saturated colors.
    core: preset?.glow ? mixHex(glow, '#ffffff', 0.35) : mixHex(hex, '#ffffff', 0.28),
    off: preset?.off ?? '#d7dde4',
  };
}

function mixHex(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  const m = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `#${[m(pa[0], pb[0]), m(pa[1], pb[1]), m(pa[2], pb[2])]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`;
}

function parseHex(hex: string): [number, number, number] | null {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (!/^([0-9a-fA-F]{6})$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

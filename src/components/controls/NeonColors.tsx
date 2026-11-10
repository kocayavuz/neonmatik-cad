import { LED_PRESETS } from '../../types/project';
import { useProject } from '../../state/store';
import { Check, NumberField } from './Fields';
import { useT } from '../../i18n/useT';

export function NeonColors({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const appearance = useProject((state) => state.appearance);
  const patchAppearance = useProject((state) => state.patchAppearance);

  return (
    <div className={`neon-colors ${compact ? 'compact' : ''}`}>
      <div className="neon-swatches" role="listbox" aria-label={t('neonColor')}>
        {LED_PRESETS.map((color) => (
          <button
            type="button"
            key={color.name}
            role="option"
            title={color.name}
            aria-selected={appearance.led.toLowerCase() === color.hex.toLowerCase()}
            className={appearance.led.toLowerCase() === color.hex.toLowerCase() ? 'on' : ''}
            style={{ background: color.hex, boxShadow: appearance.ledOn ? `0 0 10px ${color.glow ?? color.hex}` : 'none' }}
            onClick={() => patchAppearance({ led: color.hex })}
          />
        ))}
      </div>
      <div className="neon-custom row">
        <label className="field">
          <span>HEX</span>
          <input
            value={appearance.led}
            onChange={(event) => {
              const value = event.target.value.trim();
              if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) patchAppearance({ led: value });
              else if (value.startsWith('#')) patchAppearance({ led: value.slice(0, 7) });
            }}
          />
        </label>
        <label className="field">
          <span>RGB</span>
          <input
            type="color"
            value={/^#([0-9a-fA-F]{6})$/.test(appearance.led) ? appearance.led : '#ffd4a8'}
            aria-label={t('customLed')}
            onChange={(event) => patchAppearance({ led: event.target.value })}
          />
        </label>
      </div>
      <div className="neon-toggles">
        <Check label={t('ledOn')} checked={appearance.ledOn} onChange={(ledOn) => patchAppearance({ ledOn })} />
        <NumberField label={t('brightness')} unit="" value={appearance.brightness} min={0.2} max={4} step={0.05} onChange={(brightness) => patchAppearance({ brightness })} />
        <NumberField label={t('glowIntensity')} unit="" value={appearance.glowIntensity} min={0} max={3} step={0.05} onChange={(glowIntensity) => patchAppearance({ glowIntensity })} />
      </div>
    </div>
  );
}

export function resolveNeonLook(hex: string): { glow: string; off: string } {
  const preset = LED_PRESETS.find((item) => item.hex.toLowerCase() === hex.toLowerCase());
  return {
    glow: preset?.glow ?? hex,
    off: preset?.off ?? '#d7dde4',
  };
}

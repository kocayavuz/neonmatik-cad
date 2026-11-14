import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import {
  appearanceForLightPower,
  lightPowerPercent,
} from '../../types/project';

/** Right-side collapsible neon light bar: LED on/off + fine brightness slider. */
export function LightDock() {
  const t = useT();
  const [open, setOpen] = useState(true);
  const ledOn = useProject((s) => s.appearance.ledOn);
  const brightness = useProject((s) => s.appearance.brightness);
  const glowIntensity = useProject((s) => s.appearance.glowIntensity);
  const power = lightPowerPercent({ ledOn, brightness, glowIntensity });

  const toggleLed = () => {
    const appearance = useProject.getState().appearance;
    if (appearance.ledOn) {
      useProject.getState().patchAppearance({ ledOn: false, litLevel: 'off' });
      return;
    }
    const pct = Math.max(35, lightPowerPercent({ ...appearance, ledOn: true }) || 50);
    useProject.getState().patchAppearance(appearanceForLightPower(pct, appearance));
  };

  return (
    <div className={`light-dock ${open ? 'is-open' : ''}`} role="region" aria-label={t('lightBar')}>
      <button
        type="button"
        className="light-dock-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{t('lightBar')}</span>
        <span className="light-dock-chevron" aria-hidden>
          {open ? '›' : '‹'}
        </span>
      </button>
      {open && (
        <div className="light-dock-body">
          <button
            type="button"
            className={`light-dock-led ${ledOn ? 'on' : ''}`}
            aria-pressed={ledOn}
            onClick={toggleLed}
          >
            {ledOn ? t('ledOn') : t('ledOff')}
          </button>
          <label className={`light-dock-slider ${ledOn ? '' : 'is-disabled'}`}>
            <span className="light-dock-slider-label">{t('brightness')}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={ledOn ? power : 0}
              disabled={!ledOn}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ledOn ? power : 0}
              aria-label={t('brightness')}
              onChange={(event) => {
                const pct = Number(event.target.value);
                const appearance = useProject.getState().appearance;
                if (pct <= 0) {
                  useProject.getState().patchAppearance({ ledOn: false, litLevel: 'off' });
                  return;
                }
                useProject.getState().patchAppearance(appearanceForLightPower(pct, appearance));
              }}
            />
            <em>{ledOn ? `${power}%` : '—'}</em>
          </label>
        </div>
      )}
    </div>
  );
}

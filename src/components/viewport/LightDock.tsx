import { useEffect, useRef, useState } from 'react';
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
  const storePower = lightPowerPercent({ ledOn, brightness, glowIntensity });
  // Local draft so dragging the slider does not rewrite appearance/persist every tick.
  const [draft, setDraft] = useState<number | null>(null);
  const power = draft ?? (ledOn ? storePower : 0);
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (draft == null) return;
    if (Math.abs(draft - storePower) <= 0) setDraft(null);
  }, [storePower, draft]);

  useEffect(
    () => () => {
      if (commitTimer.current) clearTimeout(commitTimer.current);
    },
    [],
  );

  const commitPower = (pct: number) => {
    const appearance = useProject.getState().appearance;
    if (pct <= 0) {
      useProject.getState().patchAppearance({ ledOn: false, litLevel: 'off' });
      return;
    }
    useProject.getState().patchAppearance(appearanceForLightPower(pct, appearance));
  };

  const toggleLed = () => {
    const appearance = useProject.getState().appearance;
    if (appearance.ledOn) {
      setDraft(null);
      useProject.getState().patchAppearance({ ledOn: false, litLevel: 'off' });
      return;
    }
    const pct = Math.max(35, lightPowerPercent({ ...appearance, ledOn: true }) || 50);
    setDraft(null);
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
              value={ledOn || draft != null ? power : 0}
              disabled={!ledOn && draft == null}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ledOn || draft != null ? power : 0}
              aria-label={t('brightness')}
              onChange={(event) => {
                const pct = Number(event.target.value);
                setDraft(pct);
                if (commitTimer.current) clearTimeout(commitTimer.current);
                commitTimer.current = setTimeout(() => {
                  commitTimer.current = null;
                  commitPower(pct);
                  setDraft(null);
                }, 80);
              }}
              onPointerUp={(event) => {
                const pct = Number((event.target as HTMLInputElement).value);
                if (commitTimer.current) clearTimeout(commitTimer.current);
                commitTimer.current = null;
                commitPower(pct);
                setDraft(null);
              }}
            />
            <em>{ledOn || draft != null ? `${Math.round(power)}%` : '—'}</em>
          </label>
        </div>
      )}
    </div>
  );
}

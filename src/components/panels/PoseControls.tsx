import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';

/** Always-visible pose nudges for Simple and Full modes. */
export function PoseControls() {
  const t = useT();
  const pathOptions = useProject((s) => s.pathOptions);
  const softPatchPath = useProject((s) => s.softPatchPath);
  const requestRebuild = useProject((s) => s.requestRebuild);
  const [step, setStep] = useState(1);

  const nudge = (key: 'offsetX' | 'offsetY' | 'offsetZ', dir: 1 | -1) => {
    const cur = key === 'offsetZ' ? pathOptions.offsetZ ?? 0 : pathOptions[key];
    softPatchPath({ [key]: Math.round((cur + dir * step) * 10) / 10 });
    requestRebuild();
  };

  return (
    <section className="sf-block pose-block">
      <h2 className="sf-block-title">{t('poseTitle')}</h2>
      <p className="note">{t('poseHint')}</p>
      <div className="chip-row" role="group" aria-label={t('nudgeStep')}>
        {[1, 5, 10].map((n) => (
          <button type="button" key={n} className={step === n ? 'on' : ''} onClick={() => setStep(n)}>
            {n} mm
          </button>
        ))}
      </div>
      <div className="pose-axes">
        {([
          ['X', 'offsetX'] as const,
          ['Y', 'offsetY'] as const,
          ['Z', 'offsetZ'] as const,
        ]).map(([axis, key]) => {
          const value = key === 'offsetZ' ? pathOptions.offsetZ ?? 0 : pathOptions[key];
          return (
            <label key={axis} className={`move-axis move-${axis.toLowerCase()}`}>
              <span>{axis}</span>
              <button type="button" onClick={() => nudge(key, -1)}>{t('nudgeMinus')}</button>
              <input
                type="number"
                step={step}
                value={Number(value.toFixed(1))}
                onChange={(e) => {
                  softPatchPath({ [key]: Number(e.target.value) || 0 });
                  requestRebuild();
                }}
              />
              <button type="button" onClick={() => nudge(key, 1)}>{t('nudgePlus')}</button>
            </label>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => {
          softPatchPath({ offsetX: 0, offsetY: 0, offsetZ: 0 });
          requestRebuild();
        }}
      >
        {t('moveReset')}
      </button>
    </section>
  );
}

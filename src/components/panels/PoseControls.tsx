import { useRef, useState } from 'react';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '0';
  return String(Math.round(value * 10) / 10);
}

/** Always-visible pose nudges for Simple and Full modes. */
export function PoseControls() {
  const t = useT();
  const pathOptions = useProject((s) => s.pathOptions);
  const softPatchPath = useProject((s) => s.softPatchPath);
  const requestRebuild = useProject((s) => s.requestRebuild);
  const [step, setStep] = useState(1);
  const [drafts, setDrafts] = useState<Partial<Record<'offsetX' | 'offsetY' | 'offsetZ', string>>>({});
  const canceling = useRef(false);

  const nudge = (key: 'offsetX' | 'offsetY' | 'offsetZ', dir: 1 | -1) => {
    const cur = key === 'offsetZ' ? pathOptions.offsetZ ?? 0 : pathOptions[key];
    setDrafts((d) => {
      const next = { ...d };
      delete next[key];
      return next;
    });
    softPatchPath({ [key]: Math.round((cur + dir * step) * 10) / 10 });
    requestRebuild();
  };

  const commitAxis = (key: 'offsetX' | 'offsetY' | 'offsetZ', raw: string) => {
    if (canceling.current) {
      canceling.current = false;
      setDrafts((d) => {
        const next = { ...d };
        delete next[key];
        return next;
      });
      return;
    }
    const trimmed = raw.trim().replace(',', '.');
    setDrafts((d) => {
      const next = { ...d };
      delete next[key];
      return next;
    });
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') return;
    const next = Number(trimmed);
    if (!Number.isFinite(next)) return;
    softPatchPath({ [key]: Math.round(next * 10) / 10 });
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
          const display = drafts[key] ?? formatNumber(value);
          return (
            <div key={axis} className={`move-axis move-${axis.toLowerCase()}`}>
              <span>{axis}</span>
              <button type="button" onClick={() => nudge(key, -1)}>{t('nudgeMinus')}</button>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                spellCheck={false}
                value={display}
                onFocus={() => {
                  canceling.current = false;
                  setDrafts((d) => ({ ...d, [key]: formatNumber(value) }));
                }}
                onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                onBlur={() => commitAxis(key, drafts[key] ?? display)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    (e.target as HTMLInputElement).blur();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    canceling.current = true;
                    setDrafts((d) => {
                      const next = { ...d };
                      delete next[key];
                      return next;
                    });
                    (e.target as HTMLInputElement).blur();
                  }
                }}
              />
              <button type="button" onClick={() => nudge(key, 1)}>{t('nudgePlus')}</button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => {
          setDrafts({});
          softPatchPath({ offsetX: 0, offsetY: 0, offsetZ: 0 });
          requestRebuild();
        }}
      >
        {t('moveReset')}
      </button>
    </section>
  );
}

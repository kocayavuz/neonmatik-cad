import { useState } from 'react';

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}

function parseCommit(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') return null;
  const next = Number(trimmed);
  if (!Number.isFinite(next)) return null;
  return Math.min(max, Math.max(min, next));
}

/** SignFlex-style slider + mm spin paired control. */
export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.1,
  unit = 'mm',
  tip,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  tip?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const safe = Number.isFinite(value) ? value : min;
  const display = draft ?? formatNumber(safe);

  const commit = (raw: string) => {
    const next = parseCommit(raw, min, max);
    setDraft(null);
    if (next !== null) onChange(next);
  };

  return (
    <label className="slider-field" title={tip}>
      <span className="slider-field-label">{label}</span>
      <span className="slider-field-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={safe}
          aria-label={label}
          onChange={(event) => {
            setDraft(null);
            onChange(Number(event.target.value));
          }}
        />
        <span className="field-input slider-field-num">
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            min={min}
            max={max}
            step={step}
            value={display}
            onFocus={() => setDraft(formatNumber(safe))}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => commit(draft ?? display)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                (event.target as HTMLInputElement).blur();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setDraft(null);
                (event.target as HTMLInputElement).blur();
              }
            }}
          />
          <i>{unit}</i>
        </span>
      </span>
    </label>
  );
}

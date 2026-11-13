import { DraftNumberInput } from './Fields';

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
  const safe = Number.isFinite(value) ? value : min;
  const shown = Math.round(safe * 1000) / 1000;
  const clamped = Math.min(max, Math.max(min, shown));

  return (
    // div — not label: a label wrapping range+text steals keys / fights typing in Chrome.
    <div className="slider-field" title={tip}>
      <div className="slider-field-label">{label}</div>
      <div className="slider-field-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          aria-label={label}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="field-input slider-field-num">
          <DraftNumberInput
            value={shown}
            min={min}
            max={max}
            step={step}
            aria-label={label}
            onChange={onChange}
          />
          <i>{unit}</i>
        </span>
      </div>
    </div>
  );
}

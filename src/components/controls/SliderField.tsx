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
  // Round display for computed widths (e.g. designWidth = drawing.width * scale).
  const shown = Math.round(safe * 1000) / 1000;

  return (
    <label className="slider-field" title={tip}>
      <span className="slider-field-label">{label}</span>
      <span className="slider-field-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={Math.min(max, Math.max(min, shown))}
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
      </span>
    </label>
  );
}

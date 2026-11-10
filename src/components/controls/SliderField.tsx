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
  const clamp = (next: number) => Math.min(max, Math.max(min, next));
  return (
    <label className="slider-field" title={tip}>
      <span className="slider-field-label">{label}</span>
      <span className="slider-field-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={Number.isFinite(value) ? value : min}
          aria-label={label}
          onChange={(event) => onChange(clamp(Number(event.target.value)))}
        />
        <span className="field-input slider-field-num">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={Number.isFinite(value) ? value : 0}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next)) onChange(clamp(next));
            }}
          />
          <i>{unit}</i>
        </span>
      </span>
    </label>
  );
}

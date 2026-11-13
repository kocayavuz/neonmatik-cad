import { useEffect, useRef, type ReactNode } from 'react';

export function Section({
  title,
  children,
  open = true,
  dense = false,
}: {
  title: string;
  children: ReactNode;
  open?: boolean;
  dense?: boolean;
}) {
  // Uncontrolled after mount — controlled `open`+onToggle closed panels on every store re-render.
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.open = open;
    // intentionally once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <details ref={ref} className="section">
      <summary>{title}</summary>
      <div className={`section-body${dense ? ' field-grid' : ''}`}>{children}</div>
    </details>
  );
}

export function NumberField({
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
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  tip?: string;
}) {
  return (
    <label className="field" title={tip}>
      <span>{label}</span>
      <span className="field-input">
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(next);
          }}
        />
        <i>{unit}</i>
      </span>
    </label>
  );
}

export function Check({ label, checked, onChange, tip }: { label: string; checked: boolean; onChange: (value: boolean) => void; tip?: string }) {
  return (
    <label className="check" title={tip}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { id: string; label: string }[] }) {
  return (
    <label className="field field-span">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

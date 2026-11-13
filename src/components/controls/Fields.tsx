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

export function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}

export function parseCommit(raw: string, min?: number, max?: number): number | null {
  const trimmed = raw.trim().replace(',', '.').replace(/[^\d.eE+-]/g, '');
  if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') return null;
  const next = Number(trimmed);
  if (!Number.isFinite(next)) return null;
  let value = next;
  if (min !== undefined) value = Math.max(min, value);
  if (max !== undefined) value = Math.min(max, value);
  return value;
}

/**
 * Number box that stays editable while typing.
 * Uncontrolled during focus so parent/slider re-renders cannot overwrite keystrokes.
 * Commits on blur / Enter only.
 */
export function DraftNumberInput({
  value,
  onChange,
  min,
  max,
  step,
  className,
  'aria-label': ariaLabel,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  'aria-label'?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const editing = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  // Sync from store only when the user is not typing.
  useEffect(() => {
    if (editing.current || !ref.current) return;
    const next = formatNumber(value);
    if (ref.current.value !== next) ref.current.value = next;
  }, [value]);

  const commit = (raw: string) => {
    editing.current = false;
    const el = ref.current;
    const next = parseCommit(raw, min, max);
    if (next === null) {
      if (el) el.value = formatNumber(valueRef.current);
      return;
    }
    if (el) el.value = formatNumber(next);
    if (next !== valueRef.current) onChange(next);
  };

  return (
    <input
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className={className}
      aria-label={ariaLabel}
      defaultValue={formatNumber(value)}
      data-step={step}
      onPointerDown={(event) => event.stopPropagation()}
      onFocus={(event) => {
        editing.current = true;
        event.currentTarget.select();
      }}
      onBlur={(event) => commit(event.currentTarget.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          (event.target as HTMLInputElement).blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          if (ref.current) ref.current.value = formatNumber(valueRef.current);
          editing.current = false;
          (event.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/** Local draft while typing so store updates don't clobber half-edited values. */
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
        <DraftNumberInput value={value} onChange={onChange} min={min} max={max} step={step} aria-label={label} />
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

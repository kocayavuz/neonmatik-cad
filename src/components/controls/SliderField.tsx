import { useEffect, useRef, useState } from 'react';
import { DraftNumberInput } from './Fields';

/**
 * SignFlex-style slider + mm box.
 * Local value while dragging/typing; parent onChange is debounced and flushed on release
 * so CAD rebuilds don't freeze the control mid-gesture.
 */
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
  const [local, setLocal] = useState(safe);
  const dragging = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(local);
  const onChangeRef = useRef(onChange);
  latest.current = local;
  onChangeRef.current = onChange;

  // Track store when user is not dragging the range.
  useEffect(() => {
    if (dragging.current) return;
    setLocal(Number.isFinite(value) ? value : min);
  }, [value, min]);

  const flush = (next: number) => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const clamped = Math.min(max, Math.max(min, next));
    onChangeRef.current(clamped);
  };

  const schedule = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      onChangeRef.current(Math.min(max, Math.max(min, latest.current)));
    }, 450);
  };

  // Flush pending debounce on unmount (Strict Mode / remount must not drop sizes).
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      onChangeRef.current(Math.min(max, Math.max(min, latest.current)));
    },
    [min, max],
  );

  const shown = Math.round(local * 1000) / 1000;
  const clamped = Math.min(max, Math.max(min, shown));

  return (
    <div
      className="slider-field"
      title={tip}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="slider-field-label">{label}</div>
      <div className="slider-field-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          aria-label={label}
          onPointerDown={(event) => {
            dragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={(event) => {
            dragging.current = false;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            flush(latest.current);
          }}
          onPointerCancel={(event) => {
            dragging.current = false;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            flush(latest.current);
          }}
          onChange={(event) => {
            const next = Number(event.target.value);
            setLocal(next);
            latest.current = next;
            schedule();
          }}
        />
        <span className="field-input slider-field-num">
          <DraftNumberInput
            value={shown}
            min={min}
            max={max}
            step={step}
            aria-label={label}
            onChange={(next) => {
              setLocal(next);
              latest.current = next;
              flush(next);
            }}
          />
          <i>{unit}</i>
        </span>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { ParamPhase } from '../../state/paramCommit';
import { DraftNumberInput } from './Fields';

/**
 * SignFlex-style slider + mm box.
 * Draft while dragging (UI / soft store only); commit on pointer release or number-box Enter/blur.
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
  onChange: (value: number, phase: ParamPhase) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  tip?: string;
}) {
  const safe = Number.isFinite(value) ? value : min;
  const [local, setLocal] = useState(safe);
  const dragging = useRef(false);
  const latest = useRef(local);
  const onChangeRef = useRef(onChange);
  latest.current = local;
  onChangeRef.current = onChange;

  // Track store when user is not dragging the range.
  useEffect(() => {
    if (dragging.current) return;
    setLocal(Number.isFinite(value) ? value : min);
  }, [value, min]);

  const emit = (next: number, phase: ParamPhase) => {
    const clamped = Math.min(max, Math.max(min, next));
    onChangeRef.current(clamped, phase);
  };

  // Commit pending draft on unmount so Strict Mode / remount does not drop sizes.
  useEffect(
    () => () => {
      if (!dragging.current) return;
      dragging.current = false;
      onChangeRef.current(Math.min(max, Math.max(min, latest.current)), 'commit');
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
            emit(latest.current, 'commit');
          }}
          onPointerCancel={(event) => {
            dragging.current = false;
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
            emit(latest.current, 'commit');
          }}
          onChange={(event) => {
            const next = Number(event.target.value);
            setLocal(next);
            latest.current = next;
            emit(next, dragging.current ? 'draft' : 'commit');
          }}
          onKeyUp={(event) => {
            if (
              event.key === 'ArrowLeft' ||
              event.key === 'ArrowRight' ||
              event.key === 'ArrowUp' ||
              event.key === 'ArrowDown' ||
              event.key === 'Home' ||
              event.key === 'End' ||
              event.key === 'PageUp' ||
              event.key === 'PageDown'
            ) {
              dragging.current = false;
              emit(latest.current, 'commit');
            }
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
              emit(next, 'commit');
            }}
          />
          <i>{unit}</i>
        </span>
      </div>
    </div>
  );
}

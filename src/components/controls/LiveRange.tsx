import { useEffect, useRef, useState } from 'react';
import type { ParamPhase } from '../../state/paramCommit';

/**
 * Compact range control with draft/commit phases.
 * Local value while dragging; parent receives draft every tick and commit on release.
 */
export function LiveRange({
  label,
  value,
  min,
  max,
  step = 0.1,
  unit,
  title,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  title?: string;
  onChange: (value: number, phase: ParamPhase) => void;
}) {
  const safe = Number.isFinite(value) ? value : min;
  const [local, setLocal] = useState(safe);
  const dragging = useRef(false);
  const latest = useRef(local);
  const onChangeRef = useRef(onChange);
  latest.current = local;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (dragging.current) return;
    setLocal(Number.isFinite(value) ? value : min);
  }, [value, min]);

  const emit = (next: number, phase: ParamPhase) => {
    const clamped = Math.min(max, Math.max(min, next));
    onChangeRef.current(clamped, phase);
  };

  useEffect(
    () => () => {
      if (!dragging.current) return;
      dragging.current = false;
      onChangeRef.current(Math.min(max, Math.max(min, latest.current)), 'commit');
    },
    [min, max],
  );

  const shown = Math.round(local * 1000) / 1000;

  return (
    <label className="bridge-slider" title={title}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, shown))}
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
      <em>
        {shown.toFixed(step < 1 ? 1 : 0)}
        {unit ? ` ${unit}` : ''}
      </em>
    </label>
  );
}

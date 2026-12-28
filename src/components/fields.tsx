import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A numeric field that keeps what the user is typing until they commit it with
 * blur, Enter or the stepper. Bigger than 16px so iOS Safari never zooms the
 * page on focus, and inputMode decimal so the phone shows a number pad.
 */
export function NumberField({
  label,
  value,
  unit,
  step = 1,
  min,
  max,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const [text, setText] = useState(String(value));
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setText(format(value));
  }, [value, editing]);

  const commit = useCallback(
    (raw: string) => {
      const parsed = Number.parseFloat(raw.replace(',', '.'));
      if (!Number.isFinite(parsed)) {
        setText(format(value));
        return;
      }
      let next = parsed;
      if (min !== undefined) next = Math.max(min, next);
      if (max !== undefined) next = Math.min(max, next);
      setText(format(next));
      if (next !== value) onChange(next);
    },
    [max, min, onChange, value],
  );

  const nudge = (direction: 1 | -1) => {
    const next = round(value + step * direction);
    setText(format(next));
    onChange(next);
  };

  return (
    <div className={`numfield${disabled ? ' is-disabled' : ''}`}>
      <label className="numfield-label">{label}</label>
      <div className="numfield-control">
        <button
          type="button"
          className="stepper"
          aria-label={`Decrease ${label}`}
          onClick={() => nudge(-1)}
          disabled={disabled}
        >
          −
        </button>
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          enterKeyHint="done"
          value={text}
          disabled={disabled}
          onFocus={() => setEditing(true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => {
            setEditing(false);
            commit(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit((e.target as HTMLInputElement).value);
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        {unit ? <span className="unit">{unit}</span> : null}
        <button
          type="button"
          className="stepper"
          aria-label={`Increase ${label}`}
          onClick={() => nudge(1)}
          disabled={disabled}
        >
          +
        </button>
      </div>
    </div>
  );
}

function round(v: number) {
  return Math.round(v * 1000) / 1000;
}

function format(v: number): string {
  if (!Number.isFinite(v)) return '0';
  return String(Math.round(v * 1000) / 1000);
}

export function VectorField({
  label,
  value,
  unit,
  step = 1,
  onChange,
  disabled,
}: {
  label: string;
  value: [number, number, number];
  unit?: string;
  step?: number;
  onChange: (axis: 0 | 1 | 2, value: number) => void;
  disabled?: boolean;
}) {
  const axes: Array<0 | 1 | 2> = [0, 1, 2];
  const names = ['X', 'Y', 'Z'];
  return (
    <div className="vectorfield">
      <span className="vectorfield-label">
        {label}
        {unit ? <em>{unit}</em> : null}
      </span>
      <div className="vectorfield-inputs">
        {axes.map((axis) => (
          <label key={axis} className="vectorfield-cell">
            <span>{names[axis]}</span>
            <input
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              value={format(value[axis])}
              disabled={disabled}
              onChange={(e) => {
                const parsed = Number.parseFloat(e.target.value.replace(',', '.'));
                if (Number.isFinite(parsed)) onChange(axis, parsed);
              }}
              onBlur={(e) => {
                const parsed = Number.parseFloat(e.target.value.replace(',', '.'));
                if (Number.isFinite(parsed)) onChange(axis, parsed);
                else e.target.value = format(value[axis]);
              }}
            />
          </label>
        ))}
      </div>
      <span className="vectorfield-step">step {step}</span>
    </div>
  );
}

import { useLayoutEffect, useRef, useState } from 'react';
import { decimalInput } from '../domain/inputFormat';

export function NumberWithUnit({
  id,
  value,
  unit,
  required,
  invalid,
  errorId,
  onChange,
  units,
  onUnitChange,
  unitLabel,
}: {
  id: string;
  value: string;
  unit: string;
  required?: boolean;
  invalid: boolean;
  errorId?: string;
  onChange: (value: string) => void;
  units?: readonly string[];
  onUnitChange?: (unit: string) => void;
  unitLabel?: string;
}) {
  const measure = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    setWidth(measure.current?.getBoundingClientRect().width ?? 0);
  }, [value]);
  const hasNumber = /\d/.test(value);
  return (
    <div className={units ? 'acc-quantity-input' : 'acc-number-with-unit'}>
      <span ref={measure} className="acc-number-measure" aria-hidden="true">
        {value}
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={value}
        required={required}
        aria-invalid={invalid}
        aria-describedby={
          [errorId, hasNumber ? `${id}-unit` : undefined].filter(Boolean).join(' ') || undefined
        }
        onChange={(e) => onChange(decimalInput(e.target.value, value))}
      />
      {units ? (
        <select
          id={`${id}-unit`}
          aria-label={unitLabel ?? 'Unidad'}
          value={unit}
          onChange={(e) => onUnitChange?.(e.target.value)}
        >
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      ) : (
        hasNumber && (
          <span
            id={`${id}-unit`}
            className="acc-number-suffix"
            style={{
              left: `min(calc(var(--space-3) + ${width}px + var(--space-1)), calc(100% - var(--space-10)))`,
            }}
          >
            {unit}
          </span>
        )
      )}
    </div>
  );
}

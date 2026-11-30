import { useEffect, useId, useState } from 'react';

export function SearchSelect({
  id,
  label,
  value,
  options,
  onChange,
  disabled,
  invalid,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const normalize = (s: string) =>
    s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
  const filtered = options.filter((o) => normalize(o.label).includes(normalize(query)));
  const selected = options.find((o) => o.value === value)?.label ?? value;
  useEffect(() => {
    if (open && active >= 0)
      document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);
  function choose(next: string) {
    onChange(next);
    setOpen(false);
    setQuery('');
    setActive(-1);
  }
  return (
    <div
      className="tea-search-select"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
          setQuery('');
          setActive(-1);
        }
      }}
    >
      <input
        id={id}
        role="combobox"
        aria-label={label}
        autoComplete="off"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        disabled={disabled}
        value={open ? query : selected}
        placeholder={disabled ? 'Selecciona primero la sede' : 'Buscar y seleccionar…'}
        onClick={() => {
          if (!open) {
            setOpen(true);
            setQuery('');
          }
        }}
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            setOpen(false);
            setQuery('');
            setActive(-1);
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            setActive((i) =>
              Math.max(0, Math.min(filtered.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))),
            );
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            const option = filtered[active] ?? (filtered.length === 1 ? filtered[0] : undefined);
            if (open && option) choose(option.value);
          }
        }}
      />
      {open && (
        <ul id={listId} role="listbox" aria-label={label}>
          {filtered.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.value === value}
              className={i === active ? 'is-active' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o.value)}
            >
              {o.label}
            </li>
          ))}
          {!filtered.length && <li role="presentation">Sin coincidencias</li>}
        </ul>
      )}
    </div>
  );
}

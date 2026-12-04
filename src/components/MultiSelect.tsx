import { useEffect, useRef, useState } from 'react';

export interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  allLabel: string;
}

export function MultiSelect({ options, selected, onChange, allLabel }: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const selSet = new Set(selected);
  const selectedLabels = options
    .filter((o) => selSet.has(o.value))
    .map((o) => o.label);

  const btnText = !selectedLabels.length
    ? allLabel
    : selectedLabels.length <= 2
    ? selectedLabels.join(', ')
    : `${selectedLabels.slice(0, 2).join(', ')} +${selectedLabels.length - 2}`;

  const toggleVal = (val: string) => {
    if (selSet.has(val)) {
      onChange(selected.filter((x) => x !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  return (
    <div ref={rootRef} className={`ms ${open ? 'open' : ''}`}>
      <button
        type="button"
        className={`ms-btn ${selectedLabels.length > 0 ? 'has' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {btnText}
      </button>
      <div className="ms-menu" onClick={(e) => e.stopPropagation()}>
        <div className="ms-actions">
          <button
            type="button"
            className="secondary small"
            onClick={() => onChange(options.map((o) => o.value))}
          >
            เลือกทั้งหมด
          </button>
          <button type="button" className="secondary small" onClick={() => onChange([])}>
            ล้าง
          </button>
        </div>
        {options.map((o) => (
          <label key={o.value} className="ms-opt">
            <input
              type="checkbox"
              checked={selSet.has(o.value)}
              onChange={() => toggleVal(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

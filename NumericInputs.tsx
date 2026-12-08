import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { normalizeDigits, parseNumericText } from '@/src/engine/calculator';

export interface FreeNumberInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  step?: string;
}

export const FreeNumberInput: React.FC<FreeNumberInputProps> = ({
  value,
  onChange,
  placeholder = '',
  ariaLabel,
  className = '',
  disabled = false,
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = normalizeDigits(e.target.value);
    if (raw === '' || /^-?\d*\.?\d*$/.test(raw)) {
      onChange(raw);
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      value={value}
      onChange={handleChange}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-700 bg-slate-900/90 text-slate-100 text-left font-mono tabular-nums text-sm focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/50 disabled:opacity-50 ${className}`}
    />
  );
};

export interface QuantityControlProps {
  value: number;
  onChange: (qty: number) => void;
  min?: number;
  max?: number;
  label?: string;
}

export const QuantityControl: React.FC<QuantityControlProps> = ({
  value,
  onChange,
  min = 1,
  max = 100000,
  label,
}) => {
  const clamp = (n: number) => Math.max(min, Math.min(max, Math.trunc(n || min)));

  return (
    <div className="flex flex-col gap-1">
      {label && <span className="text-xs font-semibold text-slate-300">{label}</span>}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(clamp(value - 1))}
          aria-label="تقليل الكمية"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-200 transition"
        >
          <Minus className="w-4 h-4" />
        </button>
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          value={String(value)}
          onChange={(e) => {
            const parsed = parseNumericText(e.target.value);
            if (parsed !== null) onChange(clamp(parsed));
            else if (e.target.value.trim() === '') onChange(min);
          }}
          aria-label={label || 'الكمية'}
          className="w-full min-h-[44px] px-2 py-2 rounded-lg border border-slate-700 bg-slate-900/90 text-center font-mono tabular-nums text-sm font-bold text-slate-100 focus:outline-none focus:border-amber-400"
        />
        <button
          type="button"
          onClick={() => onChange(clamp(value + 1))}
          aria-label="زيادة الكمية"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-200 transition"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export interface LengthControlProps {
  lengthStr: string;
  onLengthChange: (val: string) => void;
  unit?: string;
  onUnitChange?: (unit: string) => void;
  showUnitSelector?: boolean;
  presetsMeters?: number[];
  label?: string;
}

export const LengthControl: React.FC<LengthControlProps> = ({
  lengthStr,
  onLengthChange,
  unit = 'م',
  onUnitChange,
  showUnitSelector = false,
  presetsMeters = [1, 2, 3, 6, 12],
  label = 'الطول',
}) => {
  const applyPreset = (meters: number) => {
    if (showUnitSelector && unit === 'سم') {
      onLengthChange(String(meters * 100));
    } else if (showUnitSelector && unit === 'مم') {
      onLengthChange(String(meters * 1000));
    } else {
      onLengthChange(String(meters));
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-300">{label}</span>
        <div className="flex items-center gap-1 flex-wrap">
          {presetsMeters.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => applyPreset(m)}
              className="px-2 py-1 text-[11px] font-mono rounded border border-slate-700 bg-slate-800/80 hover:border-amber-400/70 hover:text-amber-300 text-slate-300 transition whitespace-nowrap"
            >
              {m}م
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <FreeNumberInput value={lengthStr} onChange={onLengthChange} ariaLabel={label} />
        </div>
        {showUnitSelector && onUnitChange ? (
          <select
            value={unit}
            onChange={(e) => onUnitChange(e.target.value)}
            aria-label="وحدة الطول"
            className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm focus:outline-none focus:border-amber-400"
          >
            <option value="م">م</option>
            <option value="سم">سم</option>
            <option value="مم">مم</option>
          </select>
        ) : (
          <span className="min-h-[44px] px-3 flex items-center rounded-lg border border-slate-800 bg-slate-900/50 text-xs text-slate-400 shrink-0">
            {unit}
          </span>
        )}
      </div>
    </div>
  );
};

export interface KpiCardProps {
  label: string;
  value: string;
  subtext?: string;
  accent?: 'amber' | 'sky' | 'emerald' | 'slate';
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtext,
  accent = 'slate',
}) => {
  const accentMap = {
    amber: 'border-amber-500/40 bg-amber-500/5 text-amber-300',
    sky: 'border-sky-500/40 bg-sky-500/5 text-sky-300',
    emerald: 'border-emerald-500/40 bg-emerald-500/5 text-emerald-300',
    slate: 'border-slate-700/80 bg-slate-900/70 text-slate-100',
  }[accent];

  return (
    <div className={`rounded-lg border p-3 ${accentMap}`}>
      <div className="text-[11px] font-semibold text-slate-400 truncate">{label}</div>
      <div className="text-base md:text-lg font-extrabold font-mono tabular-nums mt-0.5 truncate dir-ltr text-right">
        {value}
      </div>
      {subtext && <div className="text-[11px] text-slate-400 mt-0.5 truncate">{subtext}</div>}
    </div>
  );
};

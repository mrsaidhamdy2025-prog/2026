import React, { useMemo, useState } from 'react';
import { Banknote } from 'lucide-react';
import {
  calcCommercialCost,
  formatCleanNumber,
  parseNumericText,
} from '@/src/engine/calculator';
import { FreeNumberInput } from '@/src/components/NumericInputs';

export interface InlinePricingState {
  basis: string;
  unitPrice: number;
  wastePct: number;
  profitPct: number;
  pricePerPiece: number;
  finalPrice: number;
  totalCost: number;
  pricePerKg: number;
}

export interface InlinePricingPanelProps {
  totalWeightKg: number;
  totalLengthM: number;
  quantity: number;
  totalAreaM2?: number;
  currency: string;
  allowSquareMeter?: boolean;
  onChange?: (state: InlinePricingState) => void;
}

export const InlinePricingPanel: React.FC<InlinePricingPanelProps> = ({
  totalWeightKg,
  totalLengthM,
  quantity,
  totalAreaM2 = 0,
  currency,
  allowSquareMeter = false,
  onChange,
}) => {
  const [basis, setBasis] = useState<string>('سعر الكيلو');
  const [unitPriceStr, setUnitPriceStr] = useState<string>('0');
  const [wastePctStr, setWastePctStr] = useState<string>('0');
  const [profitPctStr, setProfitPctStr] = useState<string>('0');

  const computed = useMemo(() => {
    const unitPrice = parseNumericText(unitPriceStr) ?? 0;
    const wastePct = parseNumericText(wastePctStr) ?? 0;
    const profitPct = parseNumericText(profitPctStr) ?? 0;
    const res = calcCommercialCost({
      priceBasis: basis,
      unitPrice,
      totalWeightKg,
      totalLengthM,
      quantity,
      totalAreaM2,
      wastePct,
      profitPct,
    });
    const state: InlinePricingState = {
      basis,
      unitPrice,
      wastePct,
      profitPct,
      pricePerPiece: res.price_per_piece,
      finalPrice: res.final_price,
      totalCost: res.total_cost,
      pricePerKg: res.price_per_kg,
    };
    return state;
  }, [basis, unitPriceStr, wastePctStr, profitPctStr, totalWeightKg, totalLengthM, quantity, totalAreaM2]);

  React.useEffect(() => {
    onChange?.(computed);
  }, [computed, onChange]);

  return (
    <div className="rounded-xl border border-slate-700/80 bg-slate-900/70 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
          <Banknote className="w-4 h-4 shrink-0" />
          <span>التسعير التجاري الفوري</span>
        </div>
        <span className="text-[11px] text-slate-400 font-mono tabular-nums">
          سعر الكيلو الفعلي: {formatCleanNumber(computed.pricePerKg, 2)} {currency}
        </span>
      </div>

      {/* Spotlight Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3">
          <div className="text-xs text-sky-200 font-semibold">سعر القطعة الواحدة</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-white mt-0.5">
            {formatCleanNumber(computed.pricePerPiece, 2)}{' '}
            <span className="text-xs font-normal text-sky-300">{currency}</span>
          </div>
        </div>
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <div className="text-xs text-amber-200 font-semibold">السعر النهائي الإجمالي</div>
          <div className="text-lg font-extrabold font-mono tabular-nums text-amber-300 mt-0.5">
            {formatCleanNumber(computed.finalPrice, 2)}{' '}
            <span className="text-xs font-normal text-amber-200">{currency}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <label className="flex flex-col gap-1 col-span-2 sm:col-span-1">
          <span className="text-xs text-slate-300">أساس التسعير</span>
          <select
            value={basis}
            onChange={(e) => setBasis(e.target.value)}
            className="min-h-[44px] px-2.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-xs focus:outline-none focus:border-amber-400"
          >
            <option value="سعر الكيلو">سعر الكيلو</option>
            <option value="سعر الطن">سعر الطن</option>
            <option value="سعر المتر الطولي">سعر المتر الطولي</option>
            {allowSquareMeter && <option value="سعر المتر المربع">سعر المتر المربع</option>}
            <option value="سعر القطعة / اللوح">سعر القطعة / اللوح</option>
          </select>
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-300">السعر ({currency})</span>
          <FreeNumberInput value={unitPriceStr} onChange={setUnitPriceStr} />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-300">نسبة الهالك %</span>
          <FreeNumberInput value={wastePctStr} onChange={setWastePctStr} />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-300">نسبة الربح %</span>
          <FreeNumberInput value={profitPctStr} onChange={setProfitPctStr} />
        </label>
      </div>
    </div>
  );
};

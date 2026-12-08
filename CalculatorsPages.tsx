import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  ClipboardCheck,
  Copy,
  Grid,
  History,
  Plus,
  PlusCircle,
  Trash2,
  X,
} from 'lucide-react';
import { InlinePricingPanel, type InlinePricingState } from '@/src/components/InlinePricingPanel';
import {
  FreeNumberInput,
  KpiCard,
  LengthControl,
  QuantityControl,
} from '@/src/components/NumericInputs';
import {
  THEORETICAL_DISCLAIMER,
  calcAngle,
  calcBar,
  calcBeam,
  calcBox,
  calcOtherProfile,
  calcPipe,
  calcSheet,
  calcSheetNesting,
  formatCleanNumber,
  parseNumericText,
  toMeters,
  toMm,
} from '@/src/engine/calculator';
import { copyToClipboard } from '@/src/exporters/downloadHelper';
import { dbManager } from '@/src/storage/storageManager';
import type { CalculationResult, CustomProfileDef } from '@/src/types/engineering';

export interface CostTransferPayload {
  title: string;
  totalWeightKg: number;
  totalLengthM: number;
  quantity: number;
  totalAreaM2: number;
  unitPrice?: number;
  basis?: string;
}

export interface SharedCalculatorProps {
  refreshKey: number;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onDbChanged: () => void;
  onOpenCostCalculator: (payload: CostTransferPayload) => void;
}

interface ScaffoldProps extends SharedCalculatorProps {
  title: string;
  subtitle: string;
  categoryName: string;
  materialName: string;
  onMaterialChange: (name: string, density: number) => void;
  densityStr: string;
  onDensityChange: (val: string) => void;
  result: CalculationResult;
  itemNameForBoq: string;
  dimensionsText: string;
  thicknessMmForBoq?: number;
  lengthMForBoq: number;
  quantity: number;
  allowSquareMeter?: boolean;
  children: React.ReactNode;
  extraBelow?: React.ReactNode;
}

const CalculatorScaffold: React.FC<ScaffoldProps> = ({
  refreshKey,
  onNotify,
  onDbChanged,
  onOpenCostCalculator,
  title,
  subtitle,
  categoryName,
  materialName,
  onMaterialChange,
  densityStr,
  onDensityChange,
  result,
  itemNameForBoq,
  dimensionsText,
  thicknessMmForBoq = 0,
  lengthMForBoq,
  quantity,
  allowSquareMeter = false,
  children,
  extraBelow,
}) => {
  void refreshKey;
  const materials = dbManager.getMaterials();
  const settings = dbManager.getSettings();
  const [pricingState, setPricingState] = useState<InlinePricingState>({
    basis: 'سعر الكيلو',
    unitPrice: 0,
    wastePct: 0,
    profitPct: 0,
    pricePerPiece: 0,
    finalPrice: 0,
    totalCost: 0,
    pricePerKg: 0,
  });

  const handlePricingChange = useCallback((state: InlinePricingState) => {
    setPricingState(state);
  }, []);

  const handleAddBoq = () => {
    if (!result.valid) {
      onNotify('error', result.error || 'يرجى التأكد من صحة البيانات أولاً.');
      return;
    }
    dbManager.addBoqItem({
      item_name: itemNameForBoq,
      material_name: materialName,
      category: categoryName,
      dimensions_text: dimensionsText,
      thickness_mm: thicknessMmForBoq,
      length_m: lengthMForBoq,
      quantity,
      unit_weight_kg: result.unit_weight_kg,
      total_weight_kg: result.total_weight_kg,
      area_m2: result.total_area_m2,
      unit_price: pricingState.pricePerPiece,
      total_price: pricingState.finalPrice,
      notes: result.method_note,
    });
    onDbChanged();
    onNotify('success', `تمت إضافة (${itemNameForBoq}) إلى كشف المقايسة (BOQ).`);
  };

  const handleSaveHistory = () => {
    if (!result.valid) {
      onNotify('error', result.error || 'يرجى التأكد من صحة البيانات أولاً.');
      return;
    }
    const dens = parseNumericText(densityStr) ?? 7850;
    dbManager.addHistory({
      title: itemNameForBoq,
      category: categoryName,
      material_name: materialName,
      density: dens,
      dimensions_text: dimensionsText,
      length_m: lengthMForBoq,
      quantity,
      unit_weight_kg: result.unit_weight_kg,
      total_weight_kg: result.total_weight_kg,
      total_cost: pricingState.finalPrice,
      details: {
        kg_per_m: result.kg_per_m,
        kg_per_m2: result.kg_per_m2,
        total_area_m2: result.total_area_m2,
        method_note: result.method_note,
      },
    });
    onDbChanged();
    onNotify('success', 'تم حفظ الحساب في سجل العمليات.');
  };

  const handleCopy = async () => {
    if (!result.valid) {
      onNotify('error', 'لا توجد نتائج صالحة للنسخ.');
      return;
    }
    const lines = [
      `${title} — ${itemNameForBoq}`,
      `المعدن: ${materialName} | المقاس: ${dimensionsText} | العدد: ${quantity}`,
      `وزن القطعة: ${formatCleanNumber(result.unit_weight_kg, 3)} كجم`,
      `الوزن الإجمالي: ${formatCleanNumber(result.total_weight_kg, 3)} كجم (${formatCleanNumber(result.total_weight_tons, 4)} طن)`,
      result.kg_per_m > 0 ? `وزن المتر الطولي: ${formatCleanNumber(result.kg_per_m, 3)} كجم/م` : '',
      result.kg_per_m2 > 0 ? `وزن المتر المربع: ${formatCleanNumber(result.kg_per_m2, 3)} كجم/م²` : '',
      pricingState.finalPrice > 0
        ? `السعر الإجمالي: ${formatCleanNumber(pricingState.finalPrice, 2)} ${settings.currency}`
        : '',
      THEORETICAL_DISCLAIMER,
    ]
      .filter(Boolean)
      .join('\n');
    const ok = await copyToClipboard(lines);
    if (ok) onNotify('success', 'تم نسخ النتيجة إلى الحافظة.');
    else onNotify('error', 'تعذر النسخ التلقائي للحافظة.');
  };

  const handleSendToCost = () => {
    if (!result.valid) {
      onNotify('error', 'يرجى حساب وزن صحيح أولاً.');
      return;
    }
    onOpenCostCalculator({
      title: `${itemNameForBoq} (${materialName})`,
      totalWeightKg: result.total_weight_kg,
      totalLengthM: lengthMForBoq * quantity,
      quantity,
      totalAreaM2: result.total_area_m2,
      unitPrice: pricingState.unitPrice,
      basis: pricingState.basis,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg md:text-xl font-extrabold text-amber-400">{title}</h2>
        <p className="text-xs md:text-sm text-slate-400">{subtitle}</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Inputs Card */}
        <div className="xl:col-span-6 rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-4">
          {/* Shared Material & Density Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-3 border-b border-slate-800">
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-300">المعدن / السبيكة</span>
              <select
                value={materialName}
                onChange={(e) => {
                  const found = materials.find((m) => m.name_ar === e.target.value);
                  if (found) onMaterialChange(found.name_ar, found.density_kg_m3);
                }}
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm focus:outline-none focus:border-amber-400"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.name_ar}>
                    {m.name_ar} ({m.density_kg_m3} كجم/م³)
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-300">الكثافة (كجم/م³)</span>
              <FreeNumberInput value={densityStr} onChange={onDensityChange} ariaLabel="الكثافة" />
            </label>
          </div>

          {children}
        </div>

        {/* Live Results & Pricing Column */}
        <div className="xl:col-span-6 space-y-4">
          <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3.5">
            {!result.valid ? (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
                {result.error}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <KpiCard
                    label="الوزن الإجمالي"
                    value={`${formatCleanNumber(result.total_weight_kg, 3)} كجم`}
                    subtext={`${formatCleanNumber(result.total_weight_tons, 4)} طن`}
                    accent="amber"
                  />
                  <KpiCard
                    label="وزن القطعة الواحدة"
                    value={`${formatCleanNumber(result.unit_weight_kg, 3)} كجم`}
                    subtext={`العدد: ${quantity}`}
                    accent="sky"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {result.kg_per_m > 0 && (
                    <KpiCard
                      label="وزن المتر الطولي"
                      value={`${formatCleanNumber(result.kg_per_m, 3)} كجم/م`}
                    />
                  )}
                  {result.kg_per_m2 > 0 && (
                    <KpiCard
                      label="وزن المتر المربع"
                      value={`${formatCleanNumber(result.kg_per_m2, 3)} كجم/م²`}
                    />
                  )}
                  {result.total_area_m2 > 0 && (
                    <KpiCard
                      label="المساحة الكلية"
                      value={`${formatCleanNumber(result.total_area_m2, 3)} م²`}
                      subtext={`اللوح: ${formatCleanNumber(result.unit_area_m2, 3)} م²`}
                    />
                  )}
                  {result.section_area_cm2 > 0 && (
                    <KpiCard
                      label="مساحة المقطع"
                      value={`${formatCleanNumber(result.section_area_cm2, 2)} سم²`}
                    />
                  )}
                  <KpiCard
                    label="الحجم النظري"
                    value={`${formatCleanNumber(result.volume_dm3, 2)} دسم³`}
                  />
                </div>

                {result.method_note && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
                    <span className="text-slate-400">طريقة الحساب: </span>
                    {result.method_note}
                  </div>
                )}
              </>
            )}
          </div>

          <InlinePricingPanel
            totalWeightKg={result.valid ? result.total_weight_kg : 0}
            totalLengthM={lengthMForBoq * quantity}
            quantity={quantity}
            totalAreaM2={result.valid ? result.total_area_m2 : 0}
            currency={settings.currency}
            allowSquareMeter={allowSquareMeter}
            onChange={handlePricingChange}
          />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleAddBoq}
              className="min-h-[44px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5 transition"
            >
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">إضافة للمقايسة</span>
            </button>
            <button
              type="button"
              onClick={handleSaveHistory}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs md:text-sm flex items-center justify-center gap-1.5 transition"
            >
              <History className="w-4 h-4 shrink-0 text-sky-400" />
              <span className="whitespace-nowrap">حفظ بالسجل</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs md:text-sm flex items-center justify-center gap-1.5 transition"
            >
              <Copy className="w-4 h-4 shrink-0 text-emerald-400" />
              <span className="whitespace-nowrap">نسخ النتيجة</span>
            </button>
            <button
              type="button"
              onClick={handleSendToCost}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs md:text-sm flex items-center justify-center gap-1.5 transition"
            >
              <Banknote className="w-4 h-4 shrink-0 text-amber-400" />
              <span className="whitespace-nowrap">تسعير تفصيلي</span>
            </button>
          </div>
        </div>
      </div>

      {extraBelow}

      <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-3.5 py-2 text-xs text-slate-400">
        {THEORETICAL_DISCLAIMER}
      </div>
    </div>
  );
};

/* ============================================================================
 * 1. Sheet & Plate + Checkered + Nesting Optimizer
 * ========================================================================== */
const SHEET_PRESETS = [
  { label: '1000×2000 مم', l: 2000, w: 1000 },
  { label: '1250×2500 مم', l: 2500, w: 1250 },
  { label: '1500×3000 مم', l: 3000, w: 1500 },
  { label: '1500×6000 مم', l: 6000, w: 1500 },
  { label: '2000×6000 مم', l: 6000, w: 2000 },
];

export const SheetCalculatorPage: React.FC<SharedCalculatorProps> = (props) => {
  const defaultMat = dbManager.getMaterials()[0];
  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));

  const [sheetKind, setSheetKind] = useState<'smooth' | 'checkered'>('smooth');
  const [patternAllowStr, setPatternAllowStr] = useState('1.2');
  const [lengthStr, setLengthStr] = useState('2.5');
  const [lengthUnit, setLengthUnit] = useState('م');
  const [widthStr, setWidthStr] = useState('1.25');
  const [widthUnit, setWidthUnit] = useState('م');
  const [thicknessStr, setThicknessStr] = useState('3');
  const [quantity, setQuantity] = useState(1);

  // Nesting optimizer state
  const [partLStr, setPartLStr] = useState('450');
  const [partWStr, setPartWStr] = useState('300');
  const [kerfStr, setKerfStr] = useState('2');
  const [reqParts, setReqParts] = useState(20);

  const lengthVal = parseNumericText(lengthStr) ?? 0;
  const widthVal = parseNumericText(widthStr) ?? 0;
  const thicknessMm = parseNumericText(thicknessStr) ?? 0;
  const densityKgM3 = parseNumericText(densityStr) ?? 0;
  const patternAllow = sheetKind === 'checkered' ? (parseNumericText(patternAllowStr) ?? 0) : 0;

  const result = useMemo(
    () =>
      calcSheet({
        lengthVal,
        lengthUnit,
        widthVal,
        widthUnit,
        thicknessMm,
        quantity,
        densityKgM3,
        patternAllowanceMm: patternAllow,
      }),
    [lengthVal, lengthUnit, widthVal, widthUnit, thicknessMm, quantity, densityKgM3, patternAllow],
  );

  const lengthM = useMemo(() => {
    try {
      return toMeters(Math.max(0, lengthVal), lengthUnit);
    } catch {
      return 0;
    }
  }, [lengthVal, lengthUnit]);

  const sheetLMm = useMemo(() => {
    try {
      return toMm(Math.max(0, lengthVal), lengthUnit);
    } catch {
      return 0;
    }
  }, [lengthVal, lengthUnit]);

  const sheetWMm = useMemo(() => {
    try {
      return toMm(Math.max(0, widthVal), widthUnit);
    } catch {
      return 0;
    }
  }, [widthVal, widthUnit]);

  const nesting = useMemo(
    () =>
      calcSheetNesting({
        sheetLMm,
        sheetWMm,
        partLMm: parseNumericText(partLStr) ?? 0,
        partWMm: parseNumericText(partWStr) ?? 0,
        thicknessMm,
        densityKgM3,
        kerfMm: parseNumericText(kerfStr) ?? 2,
        requiredParts: reqParts,
      }),
    [sheetLMm, sheetWMm, partLStr, partWStr, thicknessMm, densityKgM3, kerfStr, reqParts],
  );

  const applyPreset = (lMm: number, wMm: number) => {
    setLengthUnit('مم');
    setWidthUnit('مم');
    setLengthStr(String(lMm));
    setWidthStr(String(wMm));
  };

  const dimsText = `${formatCleanNumber(lengthVal)}${lengthUnit} × ${formatCleanNumber(widthVal)}${widthUnit} × ${formatCleanNumber(thicknessMm)}مم`;

  return (
    <CalculatorScaffold
      {...props}
      title="حاسبة الألواح والصاج والبقلاوة"
      subtitle="حساب وزن الألواح الملساء والبقلاوة بالمقاسات القياسية مع تفريد تقطيع الألواح"
      categoryName="ألواح وصاج"
      materialName={matName}
      onMaterialChange={(n, d) => {
        setMatName(n);
        setDensityStr(String(d));
      }}
      densityStr={densityStr}
      onDensityChange={setDensityStr}
      result={result}
      itemNameForBoq={sheetKind === 'checkered' ? 'صاج بقلاوة / مزرر' : 'لوح صاج / بليت'}
      dimensionsText={dimsText}
      thicknessMmForBoq={thicknessMm}
      lengthMForBoq={lengthM}
      quantity={quantity}
      allowSquareMeter
      extraBelow={
        <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Grid className="w-4 h-4" />
              <span>محسّن تقطيع وتفريد الألواح (Sheet Cut Nesting)</span>
            </div>
            <span className="text-xs text-slate-400 font-mono">
              مقاس اللوح الحالي: {formatCleanNumber(sheetLMm, 0)} × {formatCleanNumber(sheetWMm, 0)} مم
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">طول القطعة (مم)</span>
              <FreeNumberInput value={partLStr} onChange={setPartLStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">عرض القطعة (مم)</span>
              <FreeNumberInput value={partWStr} onChange={setPartWStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">سماكة القص / Kerf (مم)</span>
              <FreeNumberInput value={kerfStr} onChange={setKerfStr} />
            </label>
            <QuantityControl label="العدد المطلوب" value={reqParts} onChange={setReqParts} min={1} />
          </div>

          {!nesting.valid ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {nesting.error}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <KpiCard
                  label="قطع باللوح الواحد"
                  value={`${nesting.parts_per_sheet}`}
                  subtext={`${nesting.cols} × ${nesting.rows}${nesting.rotated ? ' (مدور 90°)' : ''}`}
                  accent="amber"
                />
                <KpiCard
                  label="الألواح المطلوبة"
                  value={`${nesting.sheets_needed} لوح`}
                  subtext={`لإنتاج ${reqParts} قطعة`}
                  accent="sky"
                />
                <KpiCard
                  label="نسبة الاستغلال"
                  value={`${formatCleanNumber(nesting.utilization_pct, 1)}%`}
                  subtext={`الهالك: ${formatCleanNumber(nesting.scrap_pct, 1)}%`}
                  accent="emerald"
                />
                <KpiCard
                  label="وزن القطعة الصافي"
                  value={`${formatCleanNumber(nesting.part_weight_kg, 3)} كجم`}
                />
              </div>
              {/* Compact Grid Visual Preview */}
              <div className="md:col-span-4 rounded-lg border border-slate-800 bg-slate-950 p-2.5 flex items-center justify-center">
                <svg
                  viewBox={`0 0 ${Math.max(10, sheetLMm)} ${Math.max(10, sheetWMm)}`}
                  className="w-full max-h-[110px]"
                >
                  <rect
                    x={0}
                    y={0}
                    width={sheetLMm}
                    height={sheetWMm}
                    fill="#0f172a"
                    stroke="#64748b"
                    strokeWidth={Math.max(8, sheetLMm * 0.008)}
                  />
                  {Array.from({ length: Math.min(20, nesting.rows) }).map((_, r) =>
                    Array.from({ length: Math.min(20, nesting.cols) }).map((__, c) => {
                      const pw = nesting.rotated
                        ? (parseNumericText(partWStr) ?? 0)
                        : (parseNumericText(partLStr) ?? 0);
                      const ph = nesting.rotated
                        ? (parseNumericText(partLStr) ?? 0)
                        : (parseNumericText(partWStr) ?? 0);
                      const kerf = parseNumericText(kerfStr) ?? 2;
                      return (
                        <rect
                          key={`${r}-${c}`}
                          x={c * (pw + kerf)}
                          y={r * (ph + kerf)}
                          width={pw}
                          height={ph}
                          fill="#eab308"
                          fillOpacity={0.35}
                          stroke="#fbbf24"
                          strokeWidth={Math.max(4, sheetLMm * 0.004)}
                        />
                      );
                    }),
                  )}
                </svg>
              </div>
            </div>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSheetKind('smooth')}
            className={`min-h-[44px] rounded-lg border text-xs md:text-sm font-bold transition ${
              sheetKind === 'smooth'
                ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-800/70 text-slate-300'
            }`}
          >
            صاج أملس / لوح قياسي
          </button>
          <button
            type="button"
            onClick={() => setSheetKind('checkered')}
            className={`min-h-[44px] rounded-lg border text-xs md:text-sm font-bold transition ${
              sheetKind === 'checkered'
                ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-800/70 text-slate-300'
            }`}
          >
            صاج بقلاوة / مزرر
          </button>
        </div>

        <div>
          <div className="text-xs text-slate-400 mb-1.5">المقاسات القياسية الجاهزة:</div>
          <div className="flex flex-wrap gap-1.5">
            {SHEET_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => applyPreset(p.l, p.w)}
                className="min-h-[36px] px-2.5 rounded-md border border-slate-700 bg-slate-800/90 hover:border-amber-400 text-xs font-mono text-slate-200 whitespace-nowrap"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <LengthControl
            label="طول اللوح"
            lengthStr={lengthStr}
            onLengthChange={setLengthStr}
            unit={lengthUnit}
            onUnitChange={setLengthUnit}
            showUnitSelector
          />
          <LengthControl
            label="عرض اللوح"
            lengthStr={widthStr}
            onLengthChange={setWidthStr}
            unit={widthUnit}
            onUnitChange={setWidthUnit}
            showUnitSelector
            presetsMeters={[1, 1.25, 1.5, 2]}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-300">السمك الأساسي (مم)</span>
            <FreeNumberInput value={thicknessStr} onChange={setThicknessStr} />
          </label>
          {sheetKind === 'checkered' && (
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-300">إضافة البقلاوة (مم)</span>
              <FreeNumberInput value={patternAllowStr} onChange={setPatternAllowStr} />
            </label>
          )}
          <div className={sheetKind === 'checkered' ? '' : 'sm:col-span-2'}>
            <QuantityControl label="عدد الألواح" value={quantity} onChange={setQuantity} />
          </div>
        </div>
      </div>
    </CalculatorScaffold>
  );
};

/* ============================================================================
 * 2. Beam Calculator (IPE, IPN, HEA, HEB, UPN, Manual dims, Manual kg/m)
 * ========================================================================== */
const BEAM_MODES = ['IPE', 'IPN', 'HEA', 'HEB', 'UPN', 'أبعاد يدوية', 'وزن المتر يدوياً'] as const;

export const BeamCalculatorPage: React.FC<SharedCalculatorProps> = (props) => {
  const defaultMat = dbManager.getMaterials()[0];
  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));

  const [mode, setMode] = useState<(typeof BEAM_MODES)[number]>('IPE');
  const catalogProfiles = useMemo(() => {
    if (['IPE', 'IPN', 'HEA', 'HEB', 'UPN'].includes(mode)) {
      return dbManager.getProfiles('BEAM', mode);
    }
    return [];
  }, [mode, props.refreshKey]);

  const [selectedDes, setSelectedDes] = useState<string>('');
  const [channelType, setChannelType] = useState<'I/H' | 'U'>('I/H');
  const [hStr, setHStr] = useState('200');
  const [bStr, setBStr] = useState('100');
  const [twStr, setTwStr] = useState('5.6');
  const [tfStr, setTfStr] = useState('8.5');
  const [manualKgStr, setManualKgStr] = useState('22.4');
  const [lengthStr, setLengthStr] = useState('6');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (catalogProfiles.length > 0) {
      const first = catalogProfiles[0];
      setSelectedDes(first.designation);
      setHStr(String(first.dims.h ?? 200));
      setBStr(String(first.dims.b ?? 100));
      setTwStr(String(first.dims.tw ?? 5.6));
      setTfStr(String(first.dims.tf ?? 8.5));
    }
  }, [catalogProfiles]);

  const activeProfile = catalogProfiles.find((p) => p.designation === selectedDes) ?? null;

  const lengthM = parseNumericText(lengthStr) ?? 0;
  const densityKgM3 = parseNumericText(densityStr) ?? 0;

  const result = useMemo(() => {
    if (mode === 'وزن المتر يدوياً') {
      return calcBeam({
        lengthM,
        quantity,
        densityKgM3,
        manualKgPerM: parseNumericText(manualKgStr),
      });
    }
    if (mode === 'أبعاد يدوية') {
      return calcBeam({
        lengthM,
        quantity,
        densityKgM3,
        hMm: parseNumericText(hStr),
        bMm: parseNumericText(bStr),
        twMm: parseNumericText(twStr),
        tfMm: parseNumericText(tfStr),
        channelType,
      });
    }
    return calcBeam({
      lengthM,
      quantity,
      densityKgM3,
      catalogKgPerM: activeProfile?.kg_per_m ?? null,
      sourceNote: activeProfile?.source_note ?? '',
    });
  }, [mode, activeProfile, manualKgStr, hStr, bStr, twStr, tfStr, channelType, lengthM, quantity, densityKgM3]);

  const itemName = activeProfile
    ? `كمرة / مجرى ${activeProfile.designation}`
    : mode === 'وزن المتر يدوياً'
      ? 'كمرة (وزن يدوي)'
      : `كمرة ${channelType} مخصصة`;

  const dimsText = activeProfile
    ? `${activeProfile.designation} (${activeProfile.dims.h ?? '-'}×${activeProfile.dims.b ?? '-'} مم) × ${lengthStr}م`
    : mode === 'وزن المتر يدوياً'
      ? `${manualKgStr} كجم/م × ${lengthStr}م`
      : `${hStr}×${bStr} (tw=${twStr}, tf=${tfStr}) × ${lengthStr}م`;

  return (
    <CalculatorScaffold
      {...props}
      title="حاسبة الكمرات والمجاري القياسية والمخصصة"
      subtitle="قطاعات IPE و IPN و HEA و HEB و UPN مع دعم الأبعاد الهندسية المخصصة"
      categoryName="كمرات ومجاري"
      materialName={matName}
      onMaterialChange={(n, d) => {
        setMatName(n);
        setDensityStr(String(d));
      }}
      densityStr={densityStr}
      onDensityChange={setDensityStr}
      result={result}
      itemNameForBoq={itemName}
      dimensionsText={dimsText}
      lengthMForBoq={lengthM}
      quantity={quantity}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {BEAM_MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`min-h-[40px] px-3 rounded-lg border text-xs font-bold transition whitespace-nowrap shrink-0 ${
                mode === m
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-500'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {catalogProfiles.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-300">اختر القطاع القياسي</span>
            <select
              value={selectedDes}
              onChange={(e) => {
                const prof = catalogProfiles.find((p) => p.designation === e.target.value);
                setSelectedDes(e.target.value);
                if (prof) {
                  setHStr(String(prof.dims.h ?? 0));
                  setBStr(String(prof.dims.b ?? 0));
                  setTwStr(String(prof.dims.tw ?? 0));
                  setTfStr(String(prof.dims.tf ?? 0));
                }
              }}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm focus:outline-none focus:border-amber-400"
            >
              {catalogProfiles.map((p) => (
                <option key={p.id} value={p.designation}>
                  {p.designation} — {p.kg_per_m} كجم/م ({p.dims.h}×{p.dims.b} مم)
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === 'وزن المتر يدوياً' && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-300">وزن المتر الطولي (كجم/م)</span>
            <FreeNumberInput value={manualKgStr} onChange={setManualKgStr} />
          </label>
        )}

        {mode === 'أبعاد يدوية' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setChannelType('I/H')}
                className={`min-h-[40px] rounded-lg border text-xs font-bold ${
                  channelType === 'I/H'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                كمرة I / H
              </button>
              <button
                type="button"
                onClick={() => setChannelType('U')}
                className={`min-h-[40px] rounded-lg border text-xs font-bold ${
                  channelType === 'U'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                مجرى U / C
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">الارتفاع h (مم)</span>
                <FreeNumberInput value={hStr} onChange={setHStr} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">العرض b (مم)</span>
                <FreeNumberInput value={bStr} onChange={setBStr} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">العصب tw (مم)</span>
                <FreeNumberInput value={twStr} onChange={setTwStr} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">الشفة tf (مم)</span>
                <FreeNumberInput value={tfStr} onChange={setTfStr} />
              </label>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <LengthControl label="الطول (م)" lengthStr={lengthStr} onLengthChange={setLengthStr} unit="م" />
          <QuantityControl label="العدد" value={quantity} onChange={setQuantity} />
        </div>
      </div>
    </CalculatorScaffold>
  );
};

/* ============================================================================
 * 3. Angle Calculator
 * ========================================================================== */
export const AngleCalculatorPage: React.FC<SharedCalculatorProps> = (props) => {
  const defaultMat = dbManager.getMaterials()[0];
  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));

  const [mode, setMode] = useState<'EQUAL' | 'UNEQUAL' | 'MANUAL'>('EQUAL');
  const catalogAngles = useMemo(() => {
    if (mode === 'MANUAL') return [];
    return dbManager.getProfiles('ANGLE', mode);
  }, [mode, props.refreshKey]);

  const [selectedDes, setSelectedDes] = useState('');
  const [aStr, setAStr] = useState('50');
  const [bStr, setBStr] = useState('50');
  const [tStr, setTStr] = useState('5');
  const [lengthStr, setLengthStr] = useState('6');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (catalogAngles.length > 0) {
      const first = catalogAngles[0];
      setSelectedDes(first.designation);
      setAStr(String(first.dims.a ?? 50));
      setBStr(String(first.dims.b ?? first.dims.a ?? 50));
      setTStr(String(first.dims.t ?? 5));
    }
  }, [catalogAngles]);

  const activeCatalog = mode === 'MANUAL' ? null : catalogAngles.find((p) => p.designation === selectedDes) ?? null;
  const lengthM = parseNumericText(lengthStr) ?? 0;

  const result = useMemo(
    () =>
      calcAngle({
        aMm: parseNumericText(aStr) ?? 0,
        bMm: parseNumericText(bStr) ?? 0,
        tMm: parseNumericText(tStr) ?? 0,
        lengthM,
        quantity,
        densityKgM3: parseNumericText(densityStr) ?? 0,
        catalogKgPerM: activeCatalog?.kg_per_m ?? null,
        sourceNote: activeCatalog?.source_note ?? '',
      }),
    [aStr, bStr, tStr, lengthM, quantity, densityStr, activeCatalog],
  );

  return (
    <CalculatorScaffold
      {...props}
      title="حاسبة الزوايا المتساوية وغير المتساوية"
      subtitle="مع خصم التداخل الهندسي للضلعين أو الاعتماد على جدول الزوايا القياسية"
      categoryName="زوايا"
      materialName={matName}
      onMaterialChange={(n, d) => {
        setMatName(n);
        setDensityStr(String(d));
      }}
      densityStr={densityStr}
      onDensityChange={setDensityStr}
      result={result}
      itemNameForBoq={activeCatalog ? `زاوية ${activeCatalog.designation}` : `زاوية ${aStr}×${bStr}×${tStr}`}
      dimensionsText={`${aStr}×${bStr}×${tStr} مم × ${lengthStr}م`}
      thicknessMmForBoq={parseNumericText(tStr) ?? 0}
      lengthMForBoq={lengthM}
      quantity={quantity}
    >
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'EQUAL' as const, label: 'زاوية متساوية' },
            { id: 'UNEQUAL' as const, label: 'غير متساوية' },
            { id: 'MANUAL' as const, label: 'إدخال يدوي' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`min-h-[42px] rounded-lg border text-xs font-bold transition ${
                mode === tab.id
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {catalogAngles.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-300">الزاوية القياسية</span>
            <select
              value={selectedDes}
              onChange={(e) => {
                const p = catalogAngles.find((x) => x.designation === e.target.value);
                setSelectedDes(e.target.value);
                if (p) {
                  setAStr(String(p.dims.a ?? 50));
                  setBStr(String(p.dims.b ?? p.dims.a ?? 50));
                  setTStr(String(p.dims.t ?? 5));
                }
              }}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm"
            >
              {catalogAngles.map((p) => (
                <option key={p.id} value={p.designation}>
                  {p.designation} — {p.kg_per_m} كجم/م
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">الضلع a (مم)</span>
            <FreeNumberInput
              value={aStr}
              onChange={(v) => {
                setAStr(v);
                if (mode === 'EQUAL') setBStr(v);
                if (mode !== 'MANUAL') setMode('MANUAL');
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">الضلع b (مم)</span>
            <FreeNumberInput
              value={bStr}
              onChange={(v) => {
                setBStr(v);
                if (mode !== 'MANUAL') setMode('MANUAL');
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">السمك t (مم)</span>
            <FreeNumberInput
              value={tStr}
              onChange={(v) => {
                setTStr(v);
                if (mode !== 'MANUAL') setMode('MANUAL');
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <LengthControl label="الطول (م)" lengthStr={lengthStr} onLengthChange={setLengthStr} unit="م" />
          <QuantityControl label="العدد" value={quantity} onChange={setQuantity} />
        </div>
      </div>
    </CalculatorScaffold>
  );
};

/* ============================================================================
 * 4. Hollow Box Sections Calculator
 * ========================================================================== */
export const BoxCalculatorPage: React.FC<SharedCalculatorProps> = (props) => {
  const defaultMat = dbManager.getMaterials()[0];
  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));

  const [boxType, setBoxType] = useState<'SHS' | 'RHS' | 'OPEN' | 'MANUAL'>('SHS');
  const catalogBoxes = useMemo(() => {
    if (boxType === 'SHS' || boxType === 'RHS') return dbManager.getProfiles('BOX', boxType);
    return [];
  }, [boxType, props.refreshKey]);

  const [selectedDes, setSelectedDes] = useState('');
  const [wStr, setWStr] = useState('50');
  const [hStr, setHStr] = useState('50');
  const [tStr, setTStr] = useState('3');
  const [lengthStr, setLengthStr] = useState('6');
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    if (catalogBoxes.length > 0) {
      const first = catalogBoxes[0];
      setSelectedDes(first.designation);
      setWStr(String(first.dims.w ?? 50));
      setHStr(String(first.dims.h ?? first.dims.w ?? 50));
      setTStr(String(first.dims.t ?? 3));
    }
  }, [catalogBoxes]);

  const activeCatalog =
    boxType === 'SHS' || boxType === 'RHS'
      ? catalogBoxes.find((p) => p.designation === selectedDes) ?? null
      : null;

  const lengthM = parseNumericText(lengthStr) ?? 0;

  const result = useMemo(
    () =>
      calcBox({
        widthMm: parseNumericText(wStr) ?? 0,
        heightMm: parseNumericText(hStr) ?? 0,
        thicknessMm: parseNumericText(tStr) ?? 0,
        lengthM,
        quantity,
        densityKgM3: parseNumericText(densityStr) ?? 0,
        isOpen: boxType === 'OPEN',
        catalogKgPerM: activeCatalog?.kg_per_m ?? null,
        sourceNote: activeCatalog?.source_note ?? '',
      }),
    [wStr, hStr, tStr, lengthM, quantity, densityStr, boxType, activeCatalog],
  );

  return (
    <CalculatorScaffold
      {...props}
      title="حاسبة العلب المربعة والمستطيلة"
      subtitle="حساب وزن العلب المغلقة والمفتوحة (3 أضلاع) أو من كتالوج SHS/RHS"
      categoryName="علب"
      materialName={matName}
      onMaterialChange={(n, d) => {
        setMatName(n);
        setDensityStr(String(d));
      }}
      densityStr={densityStr}
      onDensityChange={setDensityStr}
      result={result}
      itemNameForBoq={
        boxType === 'OPEN'
          ? `علبة مفتوحة ${wStr}×${hStr}×${tStr}`
          : activeCatalog
            ? `علبة ${activeCatalog.designation}`
            : `علبة ${wStr}×${hStr}×${tStr}`
      }
      dimensionsText={`${wStr}×${hStr}×${tStr} مم × ${lengthStr}م`}
      thicknessMmForBoq={parseNumericText(tStr) ?? 0}
      lengthMForBoq={lengthM}
      quantity={quantity}
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            { id: 'SHS' as const, label: 'علبة مربعة SHS' },
            { id: 'RHS' as const, label: 'علبة مستطيلة RHS' },
            { id: 'OPEN' as const, label: 'مفتوحة (3 أضلاع)' },
            { id: 'MANUAL' as const, label: 'مقاس يدوي' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBoxType(tab.id)}
              className={`min-h-[42px] px-2 rounded-lg border text-xs font-bold transition ${
                boxType === tab.id
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {catalogBoxes.length > 0 && (
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-slate-300">القطاع القياسي</span>
            <select
              value={selectedDes}
              onChange={(e) => {
                const p = catalogBoxes.find((x) => x.designation === e.target.value);
                setSelectedDes(e.target.value);
                if (p) {
                  setWStr(String(p.dims.w ?? 50));
                  setHStr(String(p.dims.h ?? p.dims.w ?? 50));
                  setTStr(String(p.dims.t ?? 3));
                }
              }}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm"
            >
              {catalogBoxes.map((p) => (
                <option key={p.id} value={p.designation}>
                  {p.designation} — {p.kg_per_m} كجم/م
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">العرض (مم)</span>
            <FreeNumberInput
              value={wStr}
              onChange={(v) => {
                setWStr(v);
                if (boxType === 'SHS' || boxType === 'RHS') setBoxType('MANUAL');
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">الارتفاع (مم)</span>
            <FreeNumberInput
              value={hStr}
              onChange={(v) => {
                setHStr(v);
                if (boxType === 'SHS' || boxType === 'RHS') setBoxType('MANUAL');
              }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">السمك (مم)</span>
            <FreeNumberInput
              value={tStr}
              onChange={(v) => {
                setTStr(v);
                if (boxType === 'SHS' || boxType === 'RHS') setBoxType('MANUAL');
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <LengthControl label="الطول (م)" lengthStr={lengthStr} onLengthChange={setLengthStr} unit="م" />
          <QuantityControl label="العدد" value={quantity} onChange={setQuantity} />
        </div>
      </div>
    </CalculatorScaffold>
  );
};

/* ============================================================================
 * 5. Pipe Calculator (OD + Wall / ID synchronized)
 * ========================================================================== */
export const PipeCalculatorPage: React.FC<SharedCalculatorProps> = (props) => {
  const defaultMat = dbManager.getMaterials()[0];
  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));

  const [shape, setShape] = useState<'دائرية' | 'مربعة' | 'مستطيلة'>('دائرية');
  const [useCatalog, setUseCatalog] = useState(true);
  const catalogPipes = useMemo(
    () => dbManager.getProfiles('PIPE', 'CHS'),
    [props.refreshKey],
  );
  const [selectedDes, setSelectedDes] = useState(catalogPipes[0]?.designation ?? '');

  const [odStr, setOdStr] = useState(String(catalogPipes[0]?.dims.od ?? 60.3));
  const [dim2Str, setDim2Str] = useState('40');
  const [tStr, setTStr] = useState(String(catalogPipes[0]?.dims.t ?? 3.65));
  const [idStr, setIdStr] = useState(
    formatCleanNumber((catalogPipes[0]?.dims.od ?? 60.3) - 2 * (catalogPipes[0]?.dims.t ?? 3.65), 2),
  );
  const [inputMode, setInputMode] = useState<'thickness' | 'inner'>('thickness');
  const [lengthStr, setLengthStr] = useState('6');
  const [quantity, setQuantity] = useState(1);

  const syncFromOdOrT = (nextOdStr: string, nextTStr: string) => {
    const od = parseNumericText(nextOdStr);
    const t = parseNumericText(nextTStr);
    if (od !== null && t !== null && od > 2 * t) {
      setIdStr(formatCleanNumber(od - 2 * t, 2));
    }
  };

  const handleOdChange = (v: string) => {
    setOdStr(v);
    setUseCatalog(false);
    if (inputMode === 'thickness') {
      syncFromOdOrT(v, tStr);
    } else {
      const od = parseNumericText(v);
      const id = parseNumericText(idStr);
      if (od !== null && id !== null && od > id) {
        setTStr(formatCleanNumber((od - id) / 2, 2));
      }
    }
  };

  const handleThicknessChange = (v: string) => {
    setTStr(v);
    setUseCatalog(false);
    setInputMode('thickness');
    syncFromOdOrT(odStr, v);
  };

  const handleInnerChange = (v: string) => {
    setIdStr(v);
    setUseCatalog(false);
    setInputMode('inner');
    const od = parseNumericText(odStr);
    const id = parseNumericText(v);
    if (od !== null && id !== null && od > id) {
      setTStr(formatCleanNumber((od - id) / 2, 2));
    }
  };

  const activeCatalog =
    shape === 'دائرية' && useCatalog
      ? catalogPipes.find((p) => p.designation === selectedDes) ?? null
      : null;

  const lengthM = parseNumericText(lengthStr) ?? 0;

  const result = useMemo(
    () =>
      calcPipe({
        shape,
        dim1Mm: parseNumericText(odStr) ?? 0,
        dim2Mm: parseNumericText(dim2Str) ?? 0,
        thicknessMm: parseNumericText(tStr) ?? 0,
        lengthM,
        quantity,
        densityKgM3: parseNumericText(densityStr) ?? 0,
        catalogKgPerM: activeCatalog?.kg_per_m ?? null,
        sourceNote: activeCatalog?.source_note ?? '',
        innerDimMm:
          shape === 'دائرية' && !activeCatalog && inputMode === 'inner'
            ? parseNumericText(idStr)
            : null,
      }),
    [shape, odStr, dim2Str, tStr, idStr, inputMode, lengthM, quantity, densityStr, activeCatalog],
  );

  return (
    <CalculatorScaffold
      {...props}
      title="حاسبة المواسير والأنابيب"
      subtitle="مواسير دائرية بمزامنة فورية بين القطر الخارجي والداخلي والسمك + كتالوج حتى 48 بوصة"
      categoryName="مواسير"
      materialName={matName}
      onMaterialChange={(n, d) => {
        setMatName(n);
        setDensityStr(String(d));
      }}
      densityStr={densityStr}
      onDensityChange={setDensityStr}
      result={result}
      itemNameForBoq={activeCatalog ? `ماسورة ${activeCatalog.designation}` : `ماسورة ${shape} ${odStr}`}
      dimensionsText={
        shape === 'دائرية'
          ? `OD ${odStr} × سمك ${tStr} مم × ${lengthStr}م`
          : `${odStr}×${dim2Str}×${tStr} مم × ${lengthStr}م`
      }
      thicknessMmForBoq={parseNumericText(tStr) ?? 0}
      lengthMForBoq={lengthM}
      quantity={quantity}
    >
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {(['دائرية', 'مربعة', 'مستطيلة'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setShape(s)}
              className={`min-h-[42px] rounded-lg border text-xs font-bold transition ${
                shape === s
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              ماسورة {s}
            </button>
          ))}
        </div>

        {shape === 'دائرية' && catalogPipes.length > 0 && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={useCatalog}
                onChange={(e) => setUseCatalog(e.target.checked)}
                className="w-4 h-4 accent-amber-400"
              />
              <span>استخدام وزن جدول المواسير القياسي (SCH 40)</span>
            </label>
            <select
              value={selectedDes}
              onChange={(e) => {
                const p = catalogPipes.find((x) => x.designation === e.target.value);
                setSelectedDes(e.target.value);
                setUseCatalog(true);
                if (p) {
                  const od = p.dims.od ?? 60.3;
                  const t = p.dims.t ?? 3.65;
                  setOdStr(String(od));
                  setTStr(String(t));
                  setIdStr(formatCleanNumber(od - 2 * t, 2));
                }
              }}
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm"
            >
              {catalogPipes.map((p) => (
                <option key={p.id} value={p.designation}>
                  {p.designation} — OD {p.dims.od}×{p.dims.t} ({p.kg_per_m} كجم/م)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">
              {shape === 'دائرية' ? 'القطر الخارجي OD (مم)' : 'العرض / الضلع 1 (مم)'}
            </span>
            <FreeNumberInput value={odStr} onChange={handleOdChange} />
          </label>
          {shape === 'مستطيلة' && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">الضلع الثاني (مم)</span>
              <FreeNumberInput value={dim2Str} onChange={setDim2Str} />
            </label>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">سمك الجدار (مم)</span>
            <FreeNumberInput value={tStr} onChange={handleThicknessChange} />
          </label>
          {shape === 'دائرية' && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">القطر الداخلي ID (مم)</span>
              <FreeNumberInput value={idStr} onChange={handleInnerChange} />
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <LengthControl label="الطول (م)" lengthStr={lengthStr} onLengthChange={setLengthStr} unit="م" />
          <QuantityControl label="العدد" value={quantity} onChange={setQuantity} />
        </div>
      </div>
    </CalculatorScaffold>
  );
};

/* ============================================================================
 * 6. Solid & Flat Bars Calculator
 * ========================================================================== */
const BAR_TYPES = [
  'فلات بار / خوصة',
  'سيخ دائري مصمت',
  'سيخ مربع مصمت',
  'سيخ سداسي مصمت',
  'شريحة / قطاع مستطيل مصمت',
] as const;

export const BarCalculatorPage: React.FC<SharedCalculatorProps> = (props) => {
  const defaultMat = dbManager.getMaterials()[0];
  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));

  const [barType, setBarType] = useState<(typeof BAR_TYPES)[number]>('فلات بار / خوصة');
  const [dim1Str, setDim1Str] = useState('50');
  const [dim2Str, setDim2Str] = useState('6');
  const [lengthStr, setLengthStr] = useState('6');
  const [quantity, setQuantity] = useState(1);

  const needsDim2 = barType === 'فلات بار / خوصة' || barType === 'شريحة / قطاع مستطيل مصمت';
  const lengthM = parseNumericText(lengthStr) ?? 0;

  const result = useMemo(
    () =>
      calcBar({
        barType,
        dim1Mm: parseNumericText(dim1Str) ?? 0,
        dim2Mm: parseNumericText(dim2Str) ?? 0,
        lengthM,
        quantity,
        densityKgM3: parseNumericText(densityStr) ?? 0,
      }),
    [barType, dim1Str, dim2Str, lengthM, quantity, densityStr],
  );

  return (
    <CalculatorScaffold
      {...props}
      title="حاسبة الخوص والأسياخ المصمتة"
      subtitle="فلات بار · خوصة · سيخ دائري · مربع · سداسي · شرائح"
      categoryName="خوص وأسياخ"
      materialName={matName}
      onMaterialChange={(n, d) => {
        setMatName(n);
        setDensityStr(String(d));
      }}
      densityStr={densityStr}
      onDensityChange={setDensityStr}
      result={result}
      itemNameForBoq={barType}
      dimensionsText={needsDim2 ? `${dim1Str}×${dim2Str} مم × ${lengthStr}م` : `${dim1Str} مم × ${lengthStr}م`}
      thicknessMmForBoq={needsDim2 ? (parseNumericText(dim2Str) ?? 0) : 0}
      lengthMForBoq={lengthM}
      quantity={quantity}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {BAR_TYPES.map((bt) => (
            <button
              key={bt}
              type="button"
              onClick={() => setBarType(bt)}
              className={`min-h-[40px] px-3 rounded-lg border text-xs font-bold transition whitespace-nowrap shrink-0 ${
                barType === bt
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              {bt}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">
              {barType === 'سيخ دائري مصمت'
                ? 'القطر (مم)'
                : barType === 'سيخ سداسي مصمت'
                  ? 'المقاس بين وجهين متقابلين s (مم)'
                  : needsDim2
                    ? 'العرض (مم)'
                    : 'طول الضلع (مم)'}
            </span>
            <FreeNumberInput value={dim1Str} onChange={setDim1Str} />
          </label>
          {needsDim2 && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">السمك (مم)</span>
              <FreeNumberInput value={dim2Str} onChange={setDim2Str} />
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <LengthControl label="الطول (م)" lengthStr={lengthStr} onLengthChange={setLengthStr} unit="م" />
          <QuantityControl label="العدد" value={quantity} onChange={setQuantity} />
        </div>
      </div>
    </CalculatorScaffold>
  );
};

/* ============================================================================
 * 7. T, Z, Lipped C & Custom User-Defined Profiles
 * ========================================================================== */
const BUILTIN_OTHER = ['قطاع T', 'قطاع Z', 'قطاع C بشفة (Lipped C)'] as const;

export const OtherProfileCalculatorPage: React.FC<SharedCalculatorProps> = (props) => {
  const defaultMat = dbManager.getMaterials()[0];
  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));

  const customDefs = dbManager.getCustomProfileDefs();
  const [selectedKind, setSelectedKind] = useState<string>('قطاع T');
  const [hStr, setHStr] = useState('100');
  const [bStr, setBStr] = useState('100');
  const [t1Str, setT1Str] = useState('8');
  const [t2Str, setT2Str] = useState('10');
  const [lipStr, setLipStr] = useState('20');
  const [manualKgStr, setManualKgStr] = useState('');
  const [manualAreaStr, setManualAreaStr] = useState('');
  const [lengthStr, setLengthStr] = useState('6');
  const [quantity, setQuantity] = useState(1);

  // New Custom Profile Modal
  const [showModal, setShowModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState('يدوي وزن/م');
  const [newH, setNewH] = useState('100');
  const [newB, setNewB] = useState('50');
  const [newT1, setNewT1] = useState('3');
  const [newT2, setNewT2] = useState('3');
  const [newLip, setNewLip] = useState('15');
  const [newKgPerM, setNewKgPerM] = useState('7.5');
  const [newAreaMm2, setNewAreaMm2] = useState('950');

  const activeCustomDef: CustomProfileDef | undefined = customDefs.find(
    (d) => d.name === selectedKind,
  );

  const effectiveKind = activeCustomDef ? activeCustomDef.formula_mode : selectedKind;

  useEffect(() => {
    if (activeCustomDef) {
      setHStr(String(activeCustomDef.params.h ?? 100));
      setBStr(String(activeCustomDef.params.b ?? 50));
      setT1Str(String(activeCustomDef.params.t1 ?? 3));
      setT2Str(String(activeCustomDef.params.t2 ?? 3));
      setLipStr(String(activeCustomDef.params.lip ?? 15));
      setManualKgStr(activeCustomDef.kg_per_m != null ? String(activeCustomDef.kg_per_m) : '');
      setManualAreaStr(activeCustomDef.area_mm2 != null ? String(activeCustomDef.area_mm2) : '');
    }
  }, [activeCustomDef]);

  const lengthM = parseNumericText(lengthStr) ?? 0;

  const result = useMemo(
    () =>
      calcOtherProfile({
        profileKind: effectiveKind,
        hMm: parseNumericText(hStr) ?? 0,
        bMm: parseNumericText(bStr) ?? 0,
        t1Mm: parseNumericText(t1Str) ?? 0,
        t2Mm: parseNumericText(t2Str) ?? 0,
        lipMm: parseNumericText(lipStr) ?? 0,
        lengthM,
        quantity,
        densityKgM3: parseNumericText(densityStr) ?? 0,
        manualKgPerM: parseNumericText(manualKgStr),
        manualAreaMm2: parseNumericText(manualAreaStr),
      }),
    [effectiveKind, hStr, bStr, t1Str, t2Str, lipStr, lengthM, quantity, densityStr, manualKgStr, manualAreaStr],
  );

  const handleSaveCustomDef = () => {
    try {
      const created = dbManager.addCustomProfileDef({
        name: newName,
        formula_mode: newMode,
        params: {
          h: parseNumericText(newH) ?? 100,
          b: parseNumericText(newB) ?? 50,
          t1: parseNumericText(newT1) ?? 3,
          t2: parseNumericText(newT2) ?? 3,
          lip: parseNumericText(newLip) ?? 15,
        },
        kg_per_m: newMode === 'يدوي وزن/م' ? parseNumericText(newKgPerM) : null,
        area_mm2: newMode === 'يدوي مساحة مم²' ? parseNumericText(newAreaMm2) : null,
      });
      props.onDbChanged();
      setSelectedKind(created.name);
      setShowModal(false);
      setNewName('');
      props.onNotify('success', `تم حفظ القطاع المخصص (${created.name}).`);
    } catch (err) {
      props.onNotify('error', err instanceof Error ? err.message : 'تعذر حفظ القطاع.');
    }
  };

  return (
    <>
      <CalculatorScaffold
        {...props}
        title="حاسبة قطاعات T و Z و C والقطاعات الخاصة"
        subtitle="إمكانية تعريف وحفظ أي قطاع خاص بالمعادلة أو وزن المتر أو مساحة المقطع"
        categoryName="قطاعات خاصة"
        materialName={matName}
        onMaterialChange={(n, d) => {
          setMatName(n);
          setDensityStr(String(d));
        }}
        densityStr={densityStr}
        onDensityChange={setDensityStr}
        result={result}
        itemNameForBoq={selectedKind}
        dimensionsText={`${hStr}×${bStr} مم × ${lengthStr}م`}
        lengthMForBoq={lengthM}
        quantity={quantity}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">نوع القطاع</span>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="min-h-[38px] px-3 rounded-lg bg-sky-500/15 border border-sky-500/50 text-sky-300 text-xs font-bold flex items-center gap-1.5 hover:bg-sky-500/25"
            >
              <PlusCircle className="w-4 h-4" />
              <span>+ تعريف قطاع جديد</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {BUILTIN_OTHER.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  setSelectedKind(kind);
                  setManualKgStr('');
                  setManualAreaStr('');
                }}
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  selectedKind === kind
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-300'
                }`}
              >
                {kind}
              </button>
            ))}
            {customDefs.map((cd) => (
              <div key={cd.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedKind(cd.name)}
                  className={`min-h-[40px] px-3 rounded-lg border text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    selectedKind === cd.name
                      ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700 bg-slate-800 text-emerald-300'
                  }`}
                >
                  {cd.name}
                </button>
                <button
                  type="button"
                  title="حذف القطاع المخصص"
                  onClick={() => {
                    dbManager.deleteCustomProfileDef(cd.id);
                    if (selectedKind === cd.name) setSelectedKind('قطاع T');
                    props.onDbChanged();
                    props.onNotify('info', `تم حذف (${cd.name}).`);
                  }}
                  className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">الارتفاع h (مم)</span>
              <FreeNumberInput value={hStr} onChange={setHStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">العرض b (مم)</span>
              <FreeNumberInput value={bStr} onChange={setBStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">السمك t1 (مم)</span>
              <FreeNumberInput value={t1Str} onChange={setT1Str} />
            </label>
            {effectiveKind === 'قطاع T' && (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">سمك الشفة tf (مم)</span>
                <FreeNumberInput value={t2Str} onChange={setT2Str} />
              </label>
            )}
            {effectiveKind === 'قطاع C بشفة (Lipped C)' && (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">الشفة c (مم)</span>
                <FreeNumberInput value={lipStr} onChange={setLipStr} />
              </label>
            )}
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">وزن/م يدوي (اختياري)</span>
              <FreeNumberInput value={manualKgStr} onChange={setManualKgStr} placeholder="كجم/م" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">مساحة يدوية (مم²)</span>
              <FreeNumberInput value={manualAreaStr} onChange={setManualAreaStr} placeholder="مم²" />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <LengthControl label="الطول (م)" lengthStr={lengthStr} onLengthChange={setLengthStr} unit="م" />
            <QuantityControl label="العدد" value={quantity} onChange={setQuantity} />
          </div>
        </div>
      </CalculatorScaffold>

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-amber-300">تعريف قطاع خاص جديد</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-lg text-slate-400 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">اسم القطاع</span>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="مثال: قطاع كرنيشة خاص"
                  className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">طريقة الحساب</span>
                <select
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
                >
                  <option value="يدوي وزن/م">يدوي وزن/م</option>
                  <option value="يدوي مساحة مم²">يدوي مساحة مم²</option>
                  <option value="قطاع T">قطاع T</option>
                  <option value="قطاع Z">قطاع Z</option>
                  <option value="قطاع C بشفة (Lipped C)">قطاع C بشفة (Lipped C)</option>
                </select>
              </label>
            </div>

            {newMode === 'يدوي وزن/م' ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">وزن المتر الطولي (كجم/م)</span>
                <FreeNumberInput value={newKgPerM} onChange={setNewKgPerM} />
              </label>
            ) : newMode === 'يدوي مساحة مم²' ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">مساحة المقطع (مم²)</span>
                <FreeNumberInput value={newAreaMm2} onChange={setNewAreaMm2} />
              </label>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">h (مم)</span>
                  <FreeNumberInput value={newH} onChange={setNewH} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">b (مم)</span>
                  <FreeNumberInput value={newB} onChange={setNewB} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">t1 (مم)</span>
                  <FreeNumberInput value={newT1} onChange={setNewT1} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">t2 (مم)</span>
                  <FreeNumberInput value={newT2} onChange={setNewT2} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">lip (مم)</span>
                  <FreeNumberInput value={newLip} onChange={setNewLip} />
                </label>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-h-[44px] px-4 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 text-sm"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleSaveCustomDef}
                className="min-h-[44px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>حفظ القطاع</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

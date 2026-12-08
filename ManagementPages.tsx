import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  BookOpen,
  ClipboardList,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Plus,
  Save,
  Search,
  Settings,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ConfirmDialogState } from '@/src/components/FeedbackUi';
import { FreeNumberInput, KpiCard, QuantityControl } from '@/src/components/NumericInputs';
import {
  THEORETICAL_DISCLAIMER,
  calcCommercialCost,
  formatCleanNumber,
  parseNumericText,
} from '@/src/engine/calculator';
import { copyToClipboard, sanitizeFilename, triggerBlobDownload } from '@/src/exporters/downloadHelper';
import { exportBoqExcel, formatBoqClipboardText } from '@/src/exporters/excelExporter';
import { exportQuotePdf } from '@/src/exporters/pdfExporter';
import type { CostTransferPayload } from '@/src/pages/CalculatorsPages';
import { dbManager } from '@/src/storage/storageManager';
import type { AppPageId } from '@/src/types/engineering';

export interface ManagementSharedProps {
  refreshKey: number;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onDbChanged: () => void;
  onConfirm: (cfg: Omit<ConfirmDialogState, 'open'>) => void;
}

/* ============================================================================
 * 9. Commercial Cost & Pricing Calculator
 * ========================================================================== */
export const CostCalculatorPage: React.FC<
  ManagementSharedProps & { transferPayload: CostTransferPayload | null }
> = ({ refreshKey, onNotify, onDbChanged, transferPayload }) => {
  void refreshKey;
  const settings = dbManager.getSettings();

  const [itemTitle, setItemTitle] = useState('تسعير خامة / مشغولة');
  const [basis, setBasis] = useState('سعر الكيلو');
  const [unitPriceStr, setUnitPriceStr] = useState('50');
  const [weightStr, setWeightStr] = useState('100');
  const [lengthStr, setLengthStr] = useState('6');
  const [areaStr, setAreaStr] = useState('3');
  const [quantity, setQuantity] = useState(1);
  const [wasteStr, setWasteStr] = useState('5');
  const [transportStr, setTransportStr] = useState('0');
  const [extraStr, setExtraStr] = useState('0');
  const [profitStr, setProfitStr] = useState('10');

  useEffect(() => {
    if (!transferPayload) return;
    setItemTitle(transferPayload.title || 'بند منقول من الحاسبة');
    setWeightStr(formatCleanNumber(transferPayload.totalWeightKg, 3));
    setLengthStr(formatCleanNumber(transferPayload.totalLengthM, 3));
    setAreaStr(formatCleanNumber(transferPayload.totalAreaM2, 3));
    setQuantity(Math.max(1, transferPayload.quantity));
    if (transferPayload.basis) setBasis(transferPayload.basis);
    if (transferPayload.unitPrice && transferPayload.unitPrice > 0) {
      setUnitPriceStr(formatCleanNumber(transferPayload.unitPrice, 2));
    }
  }, [transferPayload]);

  const res = useMemo(
    () =>
      calcCommercialCost({
        priceBasis: basis,
        unitPrice: parseNumericText(unitPriceStr) ?? 0,
        totalWeightKg: parseNumericText(weightStr) ?? 0,
        totalLengthM: parseNumericText(lengthStr) ?? 0,
        quantity,
        totalAreaM2: parseNumericText(areaStr) ?? 0,
        wastePct: parseNumericText(wasteStr) ?? 0,
        transportCost: parseNumericText(transportStr) ?? 0,
        extraCost: parseNumericText(extraStr) ?? 0,
        profitPct: parseNumericText(profitStr) ?? 0,
      }),
    [basis, unitPriceStr, weightStr, lengthStr, quantity, areaStr, wasteStr, transportStr, extraStr, profitStr],
  );

  const handleSave = () => {
    dbManager.addHistory({
      title: `تسعير: ${itemTitle}`,
      category: 'حساب التكلفة والتسعير',
      material_name: basis,
      density: 0,
      dimensions_text: `وزن ${weightStr} كجم | هالك ${wasteStr}% | ربح ${profitStr}%`,
      length_m: parseNumericText(lengthStr) ?? 0,
      quantity,
      unit_weight_kg: (parseNumericText(weightStr) ?? 0) / Math.max(1, quantity),
      total_weight_kg: parseNumericText(weightStr) ?? 0,
      total_cost: res.final_price,
    });
    onDbChanged();
    onNotify('success', 'تم حفظ عملية التسعير في السجل.');
  };

  const handleCopy = async () => {
    const txt = [
      `تسعير تجاري: ${itemTitle}`,
      `أساس التسعير: ${basis} (${unitPriceStr} ${settings.currency})`,
      `الكمية: ${quantity} | الوزن الإجمالي: ${weightStr} كجم`,
      `تكلفة الخامة: ${formatCleanNumber(res.base_material_cost, 2)} ${settings.currency}`,
      `الهالك (${wasteStr}%): ${formatCleanNumber(res.waste_cost, 2)} ${settings.currency}`,
      `التكلفة الكلية قبل الربح: ${formatCleanNumber(res.total_cost, 2)} ${settings.currency}`,
      `الربح (${profitStr}%): ${formatCleanNumber(res.profit_value, 2)} ${settings.currency}`,
      `السعر النهائي: ${formatCleanNumber(res.final_price, 2)} ${settings.currency}`,
      `سعر القطعة الواحدة: ${formatCleanNumber(res.price_per_piece, 2)} ${settings.currency}`,
    ].join('\n');
    const ok = await copyToClipboard(txt);
    onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ تفاصيل التسعير.' : 'تعذر النسخ.');
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg md:text-xl font-extrabold text-amber-400 flex items-center gap-2">
          <Banknote className="w-5 h-5" />
          <span>حاسبة التكلفة والتسعير التجاري التفصيلية</span>
        </h2>
        <p className="text-xs md:text-sm text-slate-400">
          حساب تكلفة الخامة والهالك والنقل والتصنيع وهامش الربح بدقة كاملة
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-6 rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">اسم البند / الوصف</span>
            <input
              type="text"
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">أساس التسعير</span>
              <select
                value={basis}
                onChange={(e) => setBasis(e.target.value)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
              >
                <option value="سعر الكيلو">سعر الكيلو</option>
                <option value="سعر الطن">سعر الطن</option>
                <option value="سعر المتر الطولي">سعر المتر الطولي</option>
                <option value="سعر المتر المربع">سعر المتر المربع</option>
                <option value="سعر القطعة / اللوح">سعر القطعة / اللوح</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">السعر الأساسي ({settings.currency})</span>
              <FreeNumberInput value={unitPriceStr} onChange={setUnitPriceStr} />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">الوزن الكلي (كجم)</span>
              <FreeNumberInput value={weightStr} onChange={setWeightStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">الطول الكلي (م)</span>
              <FreeNumberInput value={lengthStr} onChange={setLengthStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">المساحة (م²)</span>
              <FreeNumberInput value={areaStr} onChange={setAreaStr} />
            </label>
            <QuantityControl label="العدد" value={quantity} onChange={setQuantity} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">الهالك %</span>
              <FreeNumberInput value={wasteStr} onChange={setWasteStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">النقل ({settings.currency})</span>
              <FreeNumberInput value={transportStr} onChange={setTransportStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">مصنعية / إضافي</span>
              <FreeNumberInput value={extraStr} onChange={setExtraStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">الربح %</span>
              <FreeNumberInput value={profitStr} onChange={setProfitStr} />
            </label>
          </div>
        </div>

        <div className="xl:col-span-6 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <KpiCard
              label="السعر النهائي الإجمالي"
              value={`${formatCleanNumber(res.final_price, 2)} ${settings.currency}`}
              accent="amber"
            />
            <KpiCard
              label="سعر القطعة الواحدة"
              value={`${formatCleanNumber(res.price_per_piece, 2)} ${settings.currency}`}
              accent="sky"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <KpiCard
              label="تكلفة الخامة الأساسية"
              value={`${formatCleanNumber(res.base_material_cost, 2)} ${settings.currency}`}
            />
            <KpiCard
              label="تكلفة الهالك"
              value={`${formatCleanNumber(res.waste_cost, 2)} ${settings.currency}`}
            />
            <KpiCard
              label="التكلفة الكلية"
              value={`${formatCleanNumber(res.total_cost, 2)} ${settings.currency}`}
            />
            <KpiCard
              label="صافي قيمة الربح"
              value={`${formatCleanNumber(res.profit_value, 2)} ${settings.currency}`}
              accent="emerald"
            />
            <KpiCard
              label="سعر الكيلو النهائي"
              value={`${formatCleanNumber(res.price_per_kg, 2)} ${settings.currency}`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>حفظ بالسجل</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4 text-emerald-400" />
              <span>نسخ البيان</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 10. Bill of Quantities (BOQ)
 * ========================================================================== */
export const BoqPage: React.FC<
  ManagementSharedProps & { onNavigate: (page: AppPageId) => void }
> = ({ refreshKey, onNotify, onDbChanged, onConfirm, onNavigate }) => {
  void refreshKey;
  const items = dbManager.getBoqItems();
  const settings = dbManager.getSettings();

  const totalQty = items.reduce((s, x) => s + x.quantity, 0);
  const totalWeight = items.reduce((s, x) => s + x.total_weight_kg, 0);
  const totalArea = items.reduce((s, x) => s + x.area_m2, 0);
  const totalPrice = items.reduce((s, x) => s + x.total_price, 0);

  const handleCopyAll = async () => {
    if (items.length === 0) {
      onNotify('info', 'المقايسة فارغة حالياً.');
      return;
    }
    const text = formatBoqClipboardText(
      items,
      { company_name: settings.company_name },
      settings.currency,
    );
    const ok = await copyToClipboard(text);
    onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ كشف المقايسة للحافظة.' : 'تعذر النسخ.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg md:text-xl font-extrabold text-amber-400 flex items-center gap-2">
            <ClipboardList className="w-5 h-5" />
            <span>كشف الخامات والمقايسة (BOQ)</span>
          </h2>
          <p className="text-xs md:text-sm text-slate-400">
            تعديل مباشر للكميات وأسعار القطع مع تحديث الإجماليات الفوري
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCopyAll}
            className="min-h-[42px] px-3 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold flex items-center gap-1.5"
          >
            <Copy className="w-4 h-4 text-emerald-400" />
            <span>نسخ الكشف</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="min-h-[42px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>تصدير Excel / PDF</span>
          </button>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onConfirm({
                  title: 'مسح المقايسة بالكامل',
                  message: 'هل أنت متأكد من حذف جميع بنود المقايسة الحالية؟ لا يمكن التراجع بعد الحذف.',
                  confirmLabel: 'حذف الكل',
                  destructive: true,
                  onConfirm: () => {
                    dbManager.clearBoq();
                    onDbChanged();
                    onNotify('info', 'تم تفريغ كشف المقايسة.');
                  },
                })
              }
              className="min-h-[42px] px-3 rounded-lg border border-rose-500/50 bg-rose-500/15 text-rose-300 text-xs font-bold"
            >
              تفريغ الكل
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <KpiCard label="عدد البنود" value={`${items.length}`} subtext={`إجمالي القطع: ${totalQty}`} accent="sky" />
        <KpiCard
          label="إجمالي الوزن"
          value={`${formatCleanNumber(totalWeight, 2)} كجم`}
          subtext={`${formatCleanNumber(totalWeight / 1000, 3)} طن`}
          accent="amber"
        />
        <KpiCard label="إجمالي المساحة" value={`${formatCleanNumber(totalArea, 2)} م²`} />
        <KpiCard
          label="الإجمالي المالي"
          value={`${formatCleanNumber(totalPrice, 2)} ${settings.currency}`}
          accent="emerald"
        />
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">
          لا توجد بنود في المقايسة بعد. أضف أي قطاع أو لوح صاج أو تصميم CAD بالضغط على «إضافة للمقايسة».
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 lg:hidden">
            {items.map((it, idx) => (
              <div
                key={it.id}
                className="rounded-xl border border-slate-700/80 bg-slate-900/80 p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-100">
                      {idx + 1}. {it.item_name}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {it.material_name} · {it.dimensions_text}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      dbManager.deleteBoqItem(it.id);
                      onDbChanged();
                      onNotify('info', 'تم حذف البند.');
                    }}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-500/15"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">الكمية</span>
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => {
                        dbManager.updateBoqQuantity(it.id, Number(e.target.value));
                        onDbChanged();
                      }}
                      className="min-h-[40px] px-2 rounded-lg border border-slate-700 bg-slate-950 font-mono text-center text-slate-100"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-slate-400">سعر القطعة ({settings.currency})</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={it.unit_price}
                      onChange={(e) => {
                        dbManager.updateBoqUnitPrice(it.id, Number(e.target.value));
                        onDbChanged();
                      }}
                      className="min-h-[40px] px-2 rounded-lg border border-slate-700 bg-slate-950 font-mono text-center text-slate-100"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                  <span className="text-slate-300 font-mono">
                    الوزن: {formatCleanNumber(it.total_weight_kg, 2)} كجم
                  </span>
                  <span className="text-amber-300 font-bold font-mono">
                    الإجمالي: {formatCleanNumber(it.total_price, 2)} {settings.currency}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block rounded-xl border border-slate-700/80 bg-slate-900/75 overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-700 bg-slate-950 text-slate-300">
                  <th className="p-3 text-right">#</th>
                  <th className="p-3 text-right">البند</th>
                  <th className="p-3 text-right">المعدن</th>
                  <th className="p-3 text-right">المقاسات</th>
                  <th className="p-3 text-center">الكمية</th>
                  <th className="p-3 text-center">وزن القطعة</th>
                  <th className="p-3 text-center">الوزن الكلي</th>
                  <th className="p-3 text-center">سعر القطعة ({settings.currency})</th>
                  <th className="p-3 text-center">الإجمالي ({settings.currency})</th>
                  <th className="p-3 text-center">حذف</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={it.id} className="border-b border-slate-800/70 hover:bg-slate-800/40">
                    <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                    <td className="p-3 font-bold text-slate-100">{it.item_name}</td>
                    <td className="p-3 text-slate-300">{it.material_name}</td>
                    <td className="p-3 text-slate-300 font-mono">{it.dimensions_text}</td>
                    <td className="p-2 text-center">
                      <input
                        type="number"
                        min={1}
                        value={it.quantity}
                        onChange={(e) => {
                          dbManager.updateBoqQuantity(it.id, Number(e.target.value));
                          onDbChanged();
                        }}
                        className="w-20 min-h-[36px] px-2 rounded border border-slate-700 bg-slate-950 text-center font-mono text-slate-100"
                      />
                    </td>
                    <td className="p-3 text-center font-mono">{formatCleanNumber(it.unit_weight_kg, 2)}</td>
                    <td className="p-3 text-center font-mono font-bold text-sky-300">
                      {formatCleanNumber(it.total_weight_kg, 2)}
                    </td>
                    <td className="p-2 text-center">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={it.unit_price}
                        onChange={(e) => {
                          dbManager.updateBoqUnitPrice(it.id, Number(e.target.value));
                          onDbChanged();
                        }}
                        className="w-24 min-h-[36px] px-2 rounded border border-slate-700 bg-slate-950 text-center font-mono text-slate-100"
                      />
                    </td>
                    <td className="p-3 text-center font-mono font-bold text-amber-300">
                      {formatCleanNumber(it.total_price, 2)}
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          dbManager.deleteBoqItem(it.id);
                          onDbChanged();
                          onNotify('info', 'تم حذف البند.');
                        }}
                        className="p-2 rounded text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-3.5 py-2 text-xs text-slate-400">
        {THEORETICAL_DISCLAIMER}
      </div>
    </div>
  );
};

/* ============================================================================
 * 11. Metals & Standard Profiles Library
 * ========================================================================== */
export const LibraryPage: React.FC<ManagementSharedProps> = ({
  refreshKey,
  onNotify,
  onDbChanged,
  onConfirm,
}) => {
  void refreshKey;
  const [tab, setTab] = useState<'metals' | 'profiles'>('metals');
  const materials = dbManager.getMaterials();
  const allProfiles = dbManager.getProfiles();

  // Metal add form
  const [mNameAr, setMNameAr] = useState('');
  const [mNameEn, setMNameEn] = useState('');
  const [mCat, setMCat] = useState('معادن أخرى');
  const [mDens, setMDens] = useState('7850');
  const [mNotes, setMNotes] = useState('');
  const [densityEdits, setDensityEdits] = useState<Record<number, string>>({});

  // Profile search & add modal
  const [profSearch, setProfSearch] = useState('');
  const [profCat, setProfCat] = useState('الكل');
  const [showAddProfModal, setShowAddProfModal] = useState(false);
  const [pCat, setPCat] = useState('BEAM');
  const [pType, setPType] = useState('CUSTOM');
  const [pDes, setPDes] = useState('');
  const [pKgM, setPKgM] = useState('15.5');
  const [pAreaCm2, setPAreaCm2] = useState('19.7');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = profSearch.trim().toLowerCase();
    return allProfiles.filter((p) => {
      if (profCat !== 'الكل' && p.category !== profCat) return false;
      if (!q) return true;
      return (
        p.designation.toLowerCase().includes(q) ||
        p.profile_type.toLowerCase().includes(q) ||
        p.source_note.toLowerCase().includes(q)
      );
    });
  }, [allProfiles, profSearch, profCat]);

  const handleAddMetal = () => {
    try {
      const dens = parseNumericText(mDens);
      if (!dens || dens <= 0) {
        onNotify('error', 'أدخل قيمة كثافة صحيحة أكبر من صفر.');
        return;
      }
      dbManager.addMaterial({
        name_ar: mNameAr,
        name_en: mNameEn,
        category: mCat,
        density_kg_m3: dens,
        notes: mNotes,
      });
      setMNameAr('');
      setMNameEn('');
      setMNotes('');
      onDbChanged();
      onNotify('success', 'تمت إضافة المعدن إلى المكتبة.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر الإضافة.');
    }
  };

  const handleAddProfile = () => {
    try {
      const kgM = parseNumericText(pKgM);
      if (!kgM || kgM <= 0) {
        onNotify('error', 'أدخل وزن المتر الطولي الصحيح.');
        return;
      }
      dbManager.addProfile({
        category: pCat,
        profile_type: pType,
        designation: pDes,
        dims: {},
        kg_per_m: kgM,
        area_cm2: parseNumericText(pAreaCm2) ?? 0,
      });
      setPDes('');
      setShowAddProfModal(false);
      onDbChanged();
      onNotify('success', 'تمت إضافة القطاع القياسي.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'تعذر إضافة القطاع.');
    }
  };

  const handleImportProfiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const count = dbManager.importProfilesJson(String(reader.result ?? '[]'));
        onDbChanged();
        onNotify('success', `تم استيراد ${count} قطاع بنجاح.`);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'فشل استيراد JSON.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg md:text-xl font-extrabold text-amber-400 flex items-center gap-2">
            <BookOpen className="w-5 h-5" />
            <span>مكتبة المعادن والقطاعات القياسية</span>
          </h2>
          <p className="text-xs md:text-sm text-slate-400">
            إدارة كثافات المعادن والقطاعات القياسية مع استيراد وتصدير JSON
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('metals')}
            className={`min-h-[42px] px-4 rounded-lg border text-xs font-bold ${
              tab === 'metals'
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            المعادن ({materials.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('profiles')}
            className={`min-h-[42px] px-4 rounded-lg border text-xs font-bold ${
              tab === 'profiles'
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            القطاعات القياسية ({allProfiles.length})
          </button>
        </div>
      </div>

      {tab === 'metals' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3">
            <h3 className="text-sm font-bold text-sky-300">إضافة معدن جديد</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                type="text"
                value={mNameAr}
                onChange={(e) => setMNameAr(e.target.value)}
                placeholder="الاسم بالعربية *"
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
              />
              <input
                type="text"
                value={mNameEn}
                onChange={(e) => setMNameEn(e.target.value)}
                placeholder="الاسم بالإنجليزية"
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
              />
              <input
                type="text"
                value={mCat}
                onChange={(e) => setMCat(e.target.value)}
                placeholder="التصنيف"
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
              />
              <FreeNumberInput value={mDens} onChange={setMDens} placeholder="الكثافة كجم/م³" />
              <button
                type="button"
                onClick={handleAddMetal}
                className="min-h-[44px] rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {materials.map((m) => {
              const editVal = densityEdits[m.id] ?? String(m.density_kg_m3);
              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-100">{m.name_ar}</div>
                    <div className="text-xs text-slate-400">
                      {m.name_en} · {m.category}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-28">
                      <FreeNumberInput
                        value={editVal}
                        onChange={(v) => setDensityEdits((prev) => ({ ...prev, [m.id]: v }))}
                      />
                    </div>
                    <button
                      type="button"
                      title="حفظ الكثافة"
                      onClick={() => {
                        const d = parseNumericText(editVal);
                        if (!d || d <= 0) {
                          onNotify('error', 'أدخل كثافة صحيحة.');
                          return;
                        }
                        dbManager.updateMaterialDensity(m.id, d);
                        onDbChanged();
                        onNotify('success', `تم تحديث كثافة ${m.name_ar}.`);
                      }}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    >
                      <Save className="w-4 h-4" />
                    </button>
                    {!m.is_default && (
                      <button
                        type="button"
                        onClick={() =>
                          onConfirm({
                            title: 'حذف المعدن',
                            message: `حذف (${m.name_ar}) من المكتبة؟`,
                            destructive: true,
                            onConfirm: () => {
                              dbManager.deleteMaterial(m.id);
                              onDbChanged();
                            },
                          })
                        }
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={profSearch}
                onChange={(e) => setProfSearch(e.target.value)}
                placeholder="بحث باسم القطاع أو النوع..."
                className="w-full min-h-[44px] pr-9 pl-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm"
              />
            </div>
            <select
              value={profCat}
              onChange={(e) => setProfCat(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm"
            >
              <option value="الكل">كل التصنيفات</option>
              <option value="BEAM">كمرات ومجاري (BEAM)</option>
              <option value="ANGLE">زوايا (ANGLE)</option>
              <option value="BOX">علب (BOX)</option>
              <option value="PIPE">مواسير (PIPE)</option>
            </select>
            <button
              type="button"
              onClick={() => setShowAddProfModal(true)}
              className="min-h-[44px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة قطاع</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerBlobDownload(
                  dbManager.exportProfilesJson(),
                  'AlNaggar_Profiles.json',
                  'application/json',
                );
                onNotify('success', 'تم تصدير مكتبة القطاعات بصيغة JSON.');
              }}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>تصدير JSON</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <Upload className="w-4 h-4" />
              <span>استيراد JSON</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportProfiles}
              className="hidden"
            />
          </div>

          <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 overflow-x-auto max-h-[540px]">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-950 border-b border-slate-700">
                <tr className="text-slate-300">
                  <th className="p-2.5 text-right">القطاع</th>
                  <th className="p-2.5 text-center">التصنيف / النوع</th>
                  <th className="p-2.5 text-center">الوزن (كجم/م)</th>
                  <th className="p-2.5 text-center">المساحة (سم²)</th>
                  <th className="p-2.5 text-right">المصدر</th>
                  <th className="p-2.5 text-center">حذف</th>
                </tr>
              </thead>
              <tbody>
                {filteredProfiles.slice(0, 250).map((p) => (
                  <tr key={p.id} className="border-b border-slate-800/60 hover:bg-slate-800/40">
                    <td className="p-2.5 font-bold text-slate-100">{p.designation}</td>
                    <td className="p-2.5 text-center text-slate-400">
                      {p.category} · {p.profile_type}
                    </td>
                    <td className="p-2.5 text-center font-mono text-amber-300 font-bold">
                      {formatCleanNumber(p.kg_per_m, 2)}
                    </td>
                    <td className="p-2.5 text-center font-mono text-slate-300">
                      {formatCleanNumber(p.area_cm2, 2)}
                    </td>
                    <td className="p-2.5 text-slate-400">{p.source_note}</td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          onConfirm({
                            title: 'حذف قطاع قياسي',
                            message: `هل تريد حذف (${p.designation})؟`,
                            destructive: true,
                            onConfirm: () => {
                              dbManager.deleteProfile(p.id);
                              onDbChanged();
                            },
                          })
                        }
                        className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showAddProfModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-amber-300">إضافة قطاع قياسي جديد</h3>
              <button
                type="button"
                onClick={() => setShowAddProfModal(false)}
                className="p-1.5 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={pCat}
                onChange={(e) => setPCat(e.target.value)}
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-sm text-slate-100"
              >
                <option value="BEAM">BEAM</option>
                <option value="ANGLE">ANGLE</option>
                <option value="BOX">BOX</option>
                <option value="PIPE">PIPE</option>
              </select>
              <input
                type="text"
                value={pType}
                onChange={(e) => setPType(e.target.value)}
                placeholder="النوع (مثل IPE / CHS)"
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-sm text-slate-100"
              />
            </div>
            <input
              type="text"
              value={pDes}
              onChange={(e) => setPDes(e.target.value)}
              placeholder="اسم / تسمية القطاع *"
              className="w-full min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-sm text-slate-100"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">الوزن (كجم/م)</span>
                <FreeNumberInput value={pKgM} onChange={setPKgM} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">المساحة (سم²)</span>
                <FreeNumberInput value={pAreaCm2} onChange={setPAreaCm2} />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddProfModal(false)}
                className="min-h-[42px] px-4 rounded-lg border border-slate-700 bg-slate-800 text-sm text-slate-200"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleAddProfile}
                className="min-h-[42px] px-4 rounded-lg bg-amber-500 text-slate-950 font-bold text-sm"
              >
                حفظ القطاع
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 12. Calculation History
 * ========================================================================== */
export const HistoryPage: React.FC<ManagementSharedProps> = ({
  refreshKey,
  onNotify,
  onDbChanged,
  onConfirm,
}) => {
  void refreshKey;
  const [search, setSearch] = useState('');
  const settings = dbManager.getSettings();
  const rows = useMemo(() => dbManager.getHistory(search), [search, refreshKey]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg md:text-xl font-extrabold text-amber-400 flex items-center gap-2">
            <History className="w-5 h-5" />
            <span>سجل الحسابات الهندسية المحفوظة</span>
          </h2>
          <p className="text-xs md:text-sm text-slate-400">عرض وبحث ومراجعة كافة العمليات السابقة</p>
        </div>
        {rows.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onConfirm({
                title: 'مسح السجل',
                message: 'هل تريد مسح جميع العمليات المحفوظة في السجل؟',
                destructive: true,
                onConfirm: () => {
                  dbManager.clearHistory();
                  onDbChanged();
                  onNotify('info', 'تم مسح السجل.');
                },
              })
            }
            className="min-h-[42px] px-3 rounded-lg border border-rose-500/50 bg-rose-500/15 text-rose-300 text-xs font-bold"
          >
            مسح السجل بالكامل
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث بالعنوان، المعدن، أو المقاسات..."
          className="w-full min-h-[44px] pr-9 pl-3 rounded-lg border border-slate-700 bg-slate-900 text-slate-100 text-sm"
        />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-8 text-center text-sm text-slate-400">
          لا توجد سجلات محفوظة مطابقة للبحث.
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows.map((h) => (
            <div
              key={h.id}
              className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-slate-100">{h.title}</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {h.category} · {h.material_name} · {h.dimensions_text}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono">{h.created_at}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-left">
                  <div className="text-sm font-extrabold font-mono text-amber-300">
                    {formatCleanNumber(h.total_weight_kg, 2)} كجم
                  </div>
                  {h.total_cost > 0 && (
                    <div className="text-xs font-mono text-emerald-300">
                      {formatCleanNumber(h.total_cost, 2)} {settings.currency}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    dbManager.deleteHistoryItem(h.id);
                    onDbChanged();
                    onNotify('info', 'تم حذف السجل.');
                  }}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 13. Reports & Quotation Builder
 * ========================================================================== */
export const ReportsPage: React.FC<ManagementSharedProps> = ({ refreshKey, onNotify }) => {
  void refreshKey;
  const settings = dbManager.getSettings();
  const boqItems = dbManager.getBoqItems();

  const [clientName, setClientName] = useState('');
  const [projectName, setProjectName] = useState('');
  const [quoteNo, setQuoteNo] = useState('Q-2026-001');
  const [notes, setNotes] = useState('');
  const [busyPdf, setBusyPdf] = useState(false);

  const totalWeight = boqItems.reduce((s, x) => s + x.total_weight_kg, 0);
  const totalPrice = boqItems.reduce((s, x) => s + x.total_price, 0);

  const handleExcel = () => {
    if (boqItems.length === 0) {
      onNotify('error', 'المقايسة فارغة؛ أضف بنوداً أولاً لتصدير Excel.');
      return;
    }
    try {
      const fname = sanitizeFilename(`Quote_${quoteNo}`, 'AlNaggar_BOQ');
      exportBoqExcel(
        boqItems,
        fname,
        {
          company_name: settings.company_name,
          client_name: clientName,
          project_name: projectName,
          quote_no: quoteNo,
          notes,
        },
        settings.currency,
      );
      onNotify('success', `تم تصدير ملف Excel (${fname}.xlsx) بمعادلات الحساب التلقائية.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل تصدير Excel.');
    }
  };

  const handlePdf = async () => {
    if (boqItems.length === 0) {
      onNotify('error', 'المقايسة فارغة؛ أضف بنوداً أولاً لتصدير PDF.');
      return;
    }
    try {
      setBusyPdf(true);
      const fname = sanitizeFilename(`Quote_${quoteNo}`, 'AlNaggar_Quote');
      await exportQuotePdf(
        boqItems,
        fname,
        {
          company_name: settings.company_name,
          client_name: clientName,
          project_name: projectName,
          quote_no: quoteNo,
          notes,
        },
        settings.currency,
      );
      onNotify('success', `تم تصدير عرض السعر PDF (${fname}.pdf) بنجاح.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل تصدير PDF.');
    } finally {
      setBusyPdf(false);
    }
  };

  const handleCopyQuote = async () => {
    const txt = formatBoqClipboardText(
      boqItems,
      {
        company_name: settings.company_name,
        client_name: clientName,
        project_name: projectName,
        quote_no: quoteNo,
      },
      settings.currency,
    );
    const ok = await copyToClipboard(txt);
    onNotify(ok ? 'success' : 'error', ok ? 'تم نسخ نص عرض السعر.' : 'تعذر النسخ.');
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg md:text-xl font-extrabold text-amber-400 flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5" />
          <span>التقارير وإصدار عروض الأسعار</span>
        </h2>
        <p className="text-xs md:text-sm text-slate-400">
          تصدير احترافي بصيغ Excel (.xlsx بمعادلات) و PDF عربي RTL مع بيانات العميل والمشروع
        </p>
      </div>

      <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">اسم العميل / الشركة</span>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="مثال: شركة النصر للمقاولات"
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">اسم المشروع</span>
            <input
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="توريد وتشغيل صاج وقطاعات"
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">رقم العرض / المرجع</span>
            <input
              type="text"
              dir="ltr"
              value={quoteNo}
              onChange={(e) => setQuoteNo(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 font-mono text-sm"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-slate-300">ملاحظات وشروط التوريد</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مدة التوريد · شروط الدفع · مكان التسليم"
            className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <KpiCard label="عدد بنود العرض" value={`${boqItems.length}`} accent="sky" />
        <KpiCard
          label="إجمالي الوزن"
          value={`${formatCleanNumber(totalWeight, 2)} كجم`}
          subtext={`${formatCleanNumber(totalWeight / 1000, 3)} طن`}
          accent="amber"
        />
        <KpiCard
          label="إجمالي القيمة"
          value={`${formatCleanNumber(totalPrice, 2)} ${settings.currency}`}
          accent="emerald"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={handleExcel}
          className="min-h-[48px] px-4 rounded-xl border border-emerald-500/60 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-sm flex items-center justify-center gap-2"
        >
          <FileSpreadsheet className="w-5 h-5" />
          <span>تصدير Excel (.xlsx)</span>
        </button>
        <button
          type="button"
          disabled={busyPdf}
          onClick={handlePdf}
          className="min-h-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <FileText className="w-5 h-5" />
          <span>{busyPdf ? 'جاري تجهيز PDF...' : 'تصدير عرض سعر PDF'}</span>
        </button>
        <button
          type="button"
          onClick={handleCopyQuote}
          className="min-h-[48px] px-4 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2"
        >
          <Copy className="w-5 h-5 text-sky-400" />
          <span>نسخ عرض السعر نصياً</span>
        </button>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-3.5 py-2 text-xs text-slate-400">
        {THEORETICAL_DISCLAIMER}
      </div>
    </div>
  );
};

/* ============================================================================
 * 14. Settings, Backup & Mobile PWA / APK Guide
 * ========================================================================== */
export const SettingsPage: React.FC<
  ManagementSharedProps & {
    canInstallPwa: boolean;
    isPwaInstalled: boolean;
    onTriggerPwaInstall: () => void;
  }
> = ({
  refreshKey,
  onNotify,
  onDbChanged,
  onConfirm,
  canInstallPwa,
  isPwaInstalled,
  onTriggerPwaInstall,
}) => {
  void refreshKey;
  const settings = dbManager.getSettings();
  const [companyName, setCompanyName] = useState(settings.company_name);
  const [currency, setCurrency] = useState(settings.currency);
  const [defaultUnit, setDefaultUnit] = useState(settings.default_length_unit);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveSettings = () => {
    dbManager.updateSettings({
      company_name: companyName.trim() || 'النجار للمعادن',
      currency: currency.trim() || 'ج.م',
      default_length_unit: defaultUnit,
    });
    onDbChanged();
    onNotify('success', 'تم حفظ الإعدادات.');
  };

  const handleExportBackup = () => {
    const json = dbManager.exportBackupJson();
    const stamp = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(json, `AlNaggar_Backup_${stamp}.json`, 'application/json');
    onNotify('success', 'تم تنزيل نسخة احتياطية كاملة لقاعدة البيانات.');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      onConfirm({
        title: 'استرجاع نسخة احتياطية',
        message: 'سيتم استبدال بيانات المعادن والقطاعات والسجل والمقايسة الحالية بمحتوى هذا الملف. هل تريد المتابعة؟',
        confirmLabel: 'استرجاع الآن',
        onConfirm: () => {
          try {
            dbManager.restoreBackupJson(text);
            onDbChanged();
            onNotify('success', 'تمت استعادة قاعدة البيانات بنجاح.');
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'ملف النسخة الاحتياطية غير صالح.');
          }
        },
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg md:text-xl font-extrabold text-amber-400 flex items-center gap-2">
          <Settings className="w-5 h-5" />
          <span>الإعدادات والنسخ الاحتياطي وتثبيت الهاتف</span>
        </h2>
        <p className="text-xs md:text-sm text-slate-400">
          إعدادات الهوية والعملة وحفظ واسترجاع كامل البيانات محلياً
        </p>
      </div>

      <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-100">بيانات النشاط والعملة</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">اسم الشركة / الورشة</span>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">العملة</span>
            <input
              type="text"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-300">وحدة الطول الافتراضية</span>
            <select
              value={defaultUnit}
              onChange={(e) => setDefaultUnit(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
            >
              <option value="م">متر (م)</option>
              <option value="سم">سنتيمتر (سم)</option>
              <option value="مم">مليمتر (مم)</option>
            </select>
          </label>
        </div>
        <button
          type="button"
          onClick={handleSaveSettings}
          className="min-h-[44px] px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>حفظ الإعدادات</span>
        </button>
      </div>

      {/* Backup & Restore */}
      <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3">
        <h3 className="text-sm font-bold text-sky-300">النسخ الاحتياطي الكامل لقاعدة البيانات</h3>
        <p className="text-xs text-slate-400">
          يتم حفظ جميع البيانات تلقائياً في ذاكرة الجهاز، ويمكنك تصدير نسخة احتياطية JSON لنقلها لهاتف آخر.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="min-h-[44px] px-4 rounded-lg border border-emerald-500/60 bg-emerald-500/15 text-emerald-200 font-bold text-sm flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>تنزيل نسخة احتياطية JSON</span>
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-lg border border-sky-500/60 bg-sky-500/15 text-sky-200 font-bold text-sm flex items-center gap-2"
          >
            <Upload className="w-4 h-4" />
            <span>استعادة نسخة احتياطية</span>
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreFile}
            className="hidden"
          />
        </div>
      </div>

      {/* PWA Install & Android APK Info */}
      <div className="rounded-xl border border-amber-500/40 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
          <Smartphone className="w-5 h-5" />
          <span>التشغيل على هاتف Android (تطبيق ويب PWA + حزمة APK)</span>
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          التطبيق مهيأ للعمل كتطبيق هاتف متكامل دون اتصال بالإنترنت (PWA)، كما تم تضمين غلاف <span className="font-mono text-amber-300">Capacitor (android/)</span> وملف <span className="font-mono text-amber-300">capacitor.config.json</span> ودليل <span className="font-mono text-amber-300">ANDROID_BUILD_GUIDE.md</span> جاهزين للفتح مباشرة في Android Studio واستخراج ملف APK.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="/al-naggar-metal-calculator-source.zip"
            download="al-naggar-metal-calculator-source.zip"
            className="min-h-[44px] px-4 rounded-lg border border-sky-500/60 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 font-bold text-sm flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>تنزيل المشروع + Capacitor (.zip)</span>
          </a>
          <a
            href="/codemagic.yaml"
            download="codemagic.yaml"
            className="min-h-[44px] px-4 rounded-lg border border-emerald-500/60 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-sm flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>تنزيل codemagic.yaml</span>
          </a>
          {isPwaInstalled ? (
            <div className="text-xs font-bold text-emerald-300">
              التطبيق مثبت ويعمل حالياً بوضع التطبيق المستقل على الجهاز.
            </div>
          ) : canInstallPwa ? (
            <button
              type="button"
              onClick={onTriggerPwaInstall}
              className="min-h-[44px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
            >
              تثبيت التطبيق على الشاشة الرئيسية الآن
            </button>
          ) : (
            <div className="text-xs text-slate-400">
              للتثبيت على Android Chrome: افتح قائمة المتصفح (⋮) ثم اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

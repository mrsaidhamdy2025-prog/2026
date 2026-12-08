import React, { useMemo, useState } from 'react';
import {
  Box,
  ClipboardCheck,
  Compass,
  Download,
  FileText,
  History,
  Layers,
  Plus,
  Table2,
  Trash2,
} from 'lucide-react';
import { DraftingCanvas2D } from '@/src/components/DraftingCanvas2D';
import { FreeNumberInput, KpiCard, QuantityControl } from '@/src/components/NumericInputs';
import { Viewer3D } from '@/src/components/Viewer3D';
import {
  THEORETICAL_DISCLAIMER,
  formatCleanNumber,
  parseNumericText,
} from '@/src/engine/calculator';
import {
  buildBatchLayout,
  buildBranchTee,
  buildConcentricCone,
  buildEccentricCone,
  buildMiteredElbow,
  buildObliquePipe,
  buildSquareToRound,
} from '@/src/engine/fabricationEngine';
import { sanitizeFilename } from '@/src/exporters/downloadHelper';
import { exportBatchDxf, exportFabricationDxf } from '@/src/exporters/dxfExporter';
import { exportBatchPdf, exportFabricationPdf } from '@/src/exporters/pdfExporter';
import { dbManager } from '@/src/storage/storageManager';
import type { BatchDesignItem, FabricationResult } from '@/src/types/engineering';

export interface DraftingStudioPageProps {
  refreshKey: number;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onDbChanged: () => void;
}

const SHAPE_OPTIONS = [
  'مخروط دائري متمركز',
  'مسلوب لامركزي',
  'انتقال مربع إلى دائري',
  'كوع مجزأ (مفصص)',
  'مشترك تي (فرع + رئيسي)',
  'ماسورة مائلة الشطف',
] as const;

type ShapeOption = (typeof SHAPE_OPTIONS)[number];
type StudioTab = '2d' | '3d' | 'specs' | 'batch';
type View2DSubMode = 'split' | 'flat' | 'elev' | 'batch';

export const DraftingStudioPage: React.FC<DraftingStudioPageProps> = ({
  refreshKey,
  onNotify,
  onDbChanged,
}) => {
  void refreshKey;
  const materials = dbManager.getMaterials();
  const settings = dbManager.getSettings();
  const defaultMat = materials[0];

  const [matName, setMatName] = useState(defaultMat?.name_ar ?? 'حديد / صلب كربوني');
  const [densityStr, setDensityStr] = useState(String(defaultMat?.density_kg_m3 ?? 7850));
  const [shape, setShape] = useState<ShapeOption>('مخروط دائري متمركز');
  const [dimRef, setDimRef] = useState<'خارجي OD' | 'متوسط Mean' | 'داخلي ID'>('خارجي OD');
  const [tStr, setTStr] = useState('3');
  const [seamStr, setSeamStr] = useState('0');
  const [splitParts, setSplitParts] = useState(1);
  const [quantity, setQuantity] = useState(1);
  const [replicateQty, setReplicateQty] = useState(true);

  // Shape-specific dimensions
  const [d1Str, setD1Str] = useState('600');
  const [d2Str, setD2Str] = useState('300');
  const [hStr, setHStr] = useState('500');
  const [offsetStr, setOffsetStr] = useState('150'); // Eccentric cone / Square-to-round ex
  const [eyStr, setEyStr] = useState('0'); // Square-to-round ey
  const [aStr, setAStr] = useState('500');
  const [bStr, setBStr] = useState('500');
  const [rBendStr, setRBendStr] = useState('450');
  const [angleStr, setAngleStr] = useState('90');
  const [angle2Str, setAngle2Str] = useState('0');
  const [segCountStr, setSegCountStr] = useState('4');
  const [branchLenStr, setBranchLenStr] = useState('350');

  // Batch Queue
  const [batchQueue, setBatchQueue] = useState<BatchDesignItem[]>([]);
  const [nextDesignId, setNextDesignId] = useState(1);
  const [gapStr, setGapStr] = useState('25');
  const [maxWidthStr, setMaxWidthStr] = useState('2400');

  // Export & View Controls
  const [activeTab, setActiveTab] = useState<StudioTab>('2d');
  const [view2DMode, setView2DMode] = useState<View2DSubMode>('split');
  const [cutOnlyDxf, setCutOnlyDxf] = useState(false);
  const [includeElevDxf, setIncludeElevDxf] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const densityKgM3 = parseNumericText(densityStr) ?? 7850;
  const tMm = parseNumericText(tStr) ?? 3;
  const seamMm = parseNumericText(seamStr) ?? 0;

  const fab: FabricationResult = useMemo(() => {
    const d1 = parseNumericText(d1Str) ?? 0;
    const d2 = parseNumericText(d2Str) ?? 0;
    const h = parseNumericText(hStr) ?? 0;
    const off = parseNumericText(offsetStr) ?? 0;
    const ey = parseNumericText(eyStr) ?? 0;
    const a = parseNumericText(aStr) ?? 0;
    const b = parseNumericText(bStr) ?? 0;
    const rBend = parseNumericText(rBendStr) ?? 0;
    const ang1 = parseNumericText(angleStr) ?? 0;
    const ang2 = parseNumericText(angle2Str) ?? 0;
    const segs = Math.max(2, Math.trunc(parseNumericText(segCountStr) ?? 4));
    const branchL = parseNumericText(branchLenStr) ?? 0;

    switch (shape) {
      case 'مخروط دائري متمركز':
        return buildConcentricCone({
          d1Mm: d1,
          d2Mm: d2,
          hMm: h,
          tMm,
          densityKgM3,
          quantity,
          dimRef,
          seamMm,
          splitParts,
        });
      case 'مسلوب لامركزي':
        return buildEccentricCone({
          d1Mm: d1,
          d2Mm: d2,
          hMm: h,
          offsetMm: off,
          tMm,
          densityKgM3,
          quantity,
          dimRef,
          seamMm,
          splitParts,
        });
      case 'انتقال مربع إلى دائري':
        return buildSquareToRound({
          aMm: a,
          bMm: b,
          dMm: d2,
          hMm: h,
          tMm,
          densityKgM3,
          quantity,
          exMm: off,
          eyMm: ey,
          dimRef,
          seamMm,
        });
      case 'كوع مجزأ (مفصص)':
        return buildMiteredElbow({
          dMm: d1,
          rBendMm: rBend,
          angleDeg: ang1,
          segmentsCount: segs,
          tMm,
          densityKgM3,
          quantity,
          dimRef,
          seamMm,
        });
      case 'مشترك تي (فرع + رئيسي)':
        return buildBranchTee({
          dMainMm: d1,
          dBranchMm: d2,
          branchLengthMm: branchL,
          angleDeg: ang1,
          tMm,
          densityKgM3,
          quantity,
          dimRef,
        });
      case 'ماسورة مائلة الشطف':
        return buildObliquePipe({
          dMm: d1,
          lMm: h,
          angle1Deg: ang1,
          angle2Deg: ang2,
          tMm,
          densityKgM3,
          quantity,
          dimRef,
          seamMm,
        });
    }
  }, [
    shape,
    d1Str,
    d2Str,
    hStr,
    offsetStr,
    eyStr,
    aStr,
    bStr,
    rBendStr,
    angleStr,
    angle2Str,
    segCountStr,
    branchLenStr,
    tMm,
    densityKgM3,
    quantity,
    dimRef,
    seamMm,
    splitParts,
  ]);

  const gapMm = parseNumericText(gapStr) ?? 25;
  const maxWidthMm = parseNumericText(maxWidthStr) ?? 2400;

  // Packed preview when replicateQty is active & quantity > 1
  const singlePackedLayout = useMemo(() => {
    if (!fab.valid || !replicateQty || quantity <= 1) return null;
    const item: BatchDesignItem = {
      design_id: 0,
      fab,
      material_name: matName,
      density_kg_m3: densityKgM3,
      thickness_mm: tMm,
      quantity,
      dim_ref: dimRef,
    };
    return buildBatchLayout([item], gapMm, maxWidthMm);
  }, [fab, replicateQty, quantity, matName, densityKgM3, tMm, dimRef, gapMm, maxWidthMm]);

  const batchLayout = useMemo(() => {
    if (batchQueue.length === 0) return null;
    return buildBatchLayout(batchQueue, gapMm, maxWidthMm);
  }, [batchQueue, gapMm, maxWidthMm]);

  const handleFlatSidePreset = () => {
    const d1 = parseNumericText(d1Str) ?? 0;
    const d2 = parseNumericText(d2Str) ?? 0;
    const flatOff = Math.abs(d1 - d2) * 0.5;
    setOffsetStr(formatCleanNumber(flatOff, 2));
  };

  const handleAddToBatch = () => {
    if (!fab.valid) {
      onNotify('error', fab.error || 'التصميم الحالي غير مكتمل.');
      return;
    }
    const newItem: BatchDesignItem = {
      design_id: nextDesignId,
      fab,
      material_name: matName,
      density_kg_m3: densityKgM3,
      thickness_mm: tMm,
      quantity,
      dim_ref: dimRef,
    };
    setBatchQueue((prev) => [...prev, newItem]);
    setNextDesignId((id) => id + 1);
    onNotify('success', `تمت إضافة (${fab.title}) إلى دفعة القص المجمعة.`);
  };

  const handleAddSingleToBoq = () => {
    if (!fab.valid) {
      onNotify('error', fab.error || 'لا توجد بيانات تصميم صالحة.');
      return;
    }
    dbManager.addBoqItem({
      item_name: fab.title,
      material_name: matName,
      category: 'إفرادات CAD',
      dimensions_text: `إفراد ${Math.round(fab.blank_width_mm)}×${Math.round(fab.blank_height_mm)} مم | سمك ${formatCleanNumber(tMm)} مم`,
      thickness_mm: tMm,
      length_m: Number((fab.blank_width_mm / 1000).toFixed(3)),
      quantity,
      unit_weight_kg: fab.unit_weight_kg,
      total_weight_kg: fab.total_weight_kg,
      area_m2: fab.surface_area_m2 * quantity,
      unit_price: 0,
      total_price: 0,
      notes: `${dimRef} | مساحة السطح ${fab.surface_area_m2.toFixed(3)} م²`,
    });
    onDbChanged();
    onNotify('success', `تمت إضافة (${fab.title}) إلى المقايسة.`);
  };

  const handleSaveSingleHistory = () => {
    if (!fab.valid) {
      onNotify('error', fab.error || 'لا توجد بيانات تصميم صالحة.');
      return;
    }
    dbManager.addHistory({
      title: fab.title,
      category: 'استوديو المساليب CAD',
      material_name: matName,
      density: densityKgM3,
      dimensions_text: `سمك ${formatCleanNumber(tMm)} مم (${dimRef}) | لوح ${Math.round(fab.blank_width_mm)}×${Math.round(fab.blank_height_mm)} مم`,
      length_m: Number((fab.blank_width_mm / 1000).toFixed(3)),
      quantity,
      unit_weight_kg: fab.unit_weight_kg,
      total_weight_kg: fab.total_weight_kg,
      total_cost: 0,
      details: { surface_area_m2: fab.surface_area_m2, shape_kind: fab.shape_kind },
    });
    onDbChanged();
    onNotify('success', 'تم حفظ التصميم في سجل الحسابات.');
  };

  const handleExportSingleDxf = () => {
    if (!fab.valid) {
      onNotify('error', fab.error || 'لا توجد بيانات صالحة.');
      return;
    }
    try {
      const fname = sanitizeFilename(fab.title, 'fabrication');
      exportFabricationDxf(fab, fname, {
        cutOnly: cutOnlyDxf,
        includeElevation: includeElevDxf,
        quantity: replicateQty ? quantity : 1,
        gapMm,
        maxSheetWidthMm: maxWidthMm,
        includeLabels: true,
      });
      onNotify('success', `تم تصدير ملف DXF (${fname}.dxf) بنجاح.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل تصدير DXF.');
    }
  };

  const handleExportSinglePdf = async () => {
    if (!fab.valid) {
      onNotify('error', fab.error || 'لا توجد بيانات صالحة.');
      return;
    }
    try {
      setExportingPdf(true);
      const fname = sanitizeFilename(fab.title, 'fabrication');
      await exportFabricationPdf(fab, fname, {
        company_name: settings.company_name,
        material_name: matName,
        thickness_mm: tMm,
        quantity,
        dim_ref: dimRef,
      });
      onNotify('success', `تم تصدير لوحة PDF (${fname}.pdf).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل تصدير PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportBatchDxf = () => {
    if (!batchLayout || !batchLayout.valid) {
      onNotify('error', 'قائمة الدفعة فارغة أو غير صالحة.');
      return;
    }
    try {
      exportBatchDxf(batchLayout, 'AlNaggar_Batch_Sheet', cutOnlyDxf, true);
      onNotify('success', 'تم تصدير ملف DXF للدفعة المجمعة.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل تصدير DXF الدفعة.');
    }
  };

  const handleExportBatchPdf = async () => {
    if (!batchLayout || !batchLayout.valid) {
      onNotify('error', 'قائمة الدفعة فارغة أو غير صالحة.');
      return;
    }
    try {
      setExportingPdf(true);
      await exportBatchPdf(batchLayout, 'AlNaggar_Batch_Sheet', {
        company_name: settings.company_name,
      });
      onNotify('success', 'تم تصدير ملف PDF للدفعة المجمعة.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'فشل تصدير PDF الدفعة.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleAddBatchToBoq = () => {
    if (batchQueue.length === 0) return;
    for (const d of batchQueue) {
      dbManager.addBoqItem({
        item_name: d.fab.title,
        material_name: d.material_name,
        category: 'دفعة إفرادات CAD',
        dimensions_text: `إفراد ${Math.round(d.fab.blank_width_mm)}×${Math.round(d.fab.blank_height_mm)} مم | سمك ${formatCleanNumber(d.thickness_mm)} مم`,
        thickness_mm: d.thickness_mm,
        length_m: Number((d.fab.blank_width_mm / 1000).toFixed(3)),
        quantity: d.quantity,
        unit_weight_kg: d.fab.unit_weight_kg,
        total_weight_kg: d.fab.unit_weight_kg * d.quantity,
        area_m2: d.fab.surface_area_m2 * d.quantity,
        unit_price: 0,
        total_price: 0,
        notes: `${d.dim_ref} | دفعة قص`,
      });
    }
    onDbChanged();
    onNotify('success', `تمت إضافة ${batchQueue.length} تصميم من الدفعة إلى المقايسة.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg md:text-xl font-extrabold text-amber-400 flex items-center gap-2">
            <Compass className="w-5 h-5" />
            <span>استوديو المساليب والإفرادات الهندسية (CAD 2D/3D)</span>
          </h2>
          <p className="text-xs md:text-sm text-slate-400">
            رسم هندسي تفاعلي وتفريد حقيقي 1:1 مع مجسم ثلاثي الأبعاد وتصدير DXF وPDF
          </p>
        </div>
      </div>

      {/* Shape Selector Strip */}
      <div className="flex flex-wrap gap-1.5">
        {SHAPE_OPTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setShape(s)}
            className={`min-h-[42px] px-3 rounded-lg border text-xs font-bold transition whitespace-nowrap shrink-0 ${
              shape === s
                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Main Split: Parameters Panel + Viewport */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Parameters Column */}
        <div className="xl:col-span-4 rounded-xl border border-slate-700/80 bg-slate-900/80 p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2.5 pb-3 border-b border-slate-800">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-slate-300">الخامة / المعدن</span>
              <select
                value={matName}
                onChange={(e) => {
                  const found = materials.find((m) => m.name_ar === e.target.value);
                  if (found) {
                    setMatName(found.name_ar);
                    setDensityStr(String(found.density_kg_m3));
                  }
                }}
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.name_ar}>
                    {m.name_ar} ({m.density_kg_m3})
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">الكثافة</span>
                <FreeNumberInput value={densityStr} onChange={setDensityStr} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-slate-300">السمك (مم)</span>
                <FreeNumberInput value={tStr} onChange={setTStr} />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">مرجع الأبعاد</span>
              <select
                value={dimRef}
                onChange={(e) => setDimRef(e.target.value as 'خارجي OD' | 'متوسط Mean' | 'داخلي ID')}
                className="min-h-[44px] px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-xs"
              >
                <option value="خارجي OD">خارجي OD</option>
                <option value="متوسط Mean">متوسط Mean</option>
                <option value="داخلي ID">داخلي ID</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-slate-300">سماح اللحام (مم)</span>
              <FreeNumberInput value={seamStr} onChange={setSeamStr} />
            </label>
          </div>

          {/* Shape-specific parameters */}
          <div className="space-y-2.5 pt-1">
            {(shape === 'مخروط دائري متمركز' || shape === 'مسلوب لامركزي') && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">القطر الكبير D1 (مم)</span>
                    <FreeNumberInput value={d1Str} onChange={setD1Str} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">القطر الصغير D2 (مم)</span>
                    <FreeNumberInput value={d2Str} onChange={setD2Str} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">الارتفاع العمودي H (مم)</span>
                    <FreeNumberInput value={hStr} onChange={setHStr} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">أجزاء المخروط (1-12)</span>
                    <select
                      value={splitParts}
                      onChange={(e) => setSplitParts(Number(e.target.value))}
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-100 text-sm"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? 'قطعة واحدة كاملة' : `${n} أجزاء متساوية`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {shape === 'مسلوب لامركزي' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-300">اللامركزية E (مم)</span>
                      <button
                        type="button"
                        onClick={handleFlatSidePreset}
                        className="px-2.5 py-1 rounded border border-sky-500/50 bg-sky-500/15 text-sky-300 text-[11px] font-bold hover:bg-sky-500/25"
                      >
                        مسطح من جانب
                      </button>
                    </div>
                    <FreeNumberInput value={offsetStr} onChange={setOffsetStr} />
                  </div>
                )}
              </>
            )}

            {shape === 'انتقال مربع إلى دائري' && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">طول القاعدة A (مم)</span>
                    <FreeNumberInput value={aStr} onChange={setAStr} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">عرض القاعدة B (مم)</span>
                    <FreeNumberInput value={bStr} onChange={setBStr} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">قطر الدائرة D (مم)</span>
                    <FreeNumberInput value={d2Str} onChange={setD2Str} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">الارتفاع H (مم)</span>
                    <FreeNumberInput value={hStr} onChange={setHStr} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">إزاحة X (ex مم)</span>
                    <FreeNumberInput value={offsetStr} onChange={setOffsetStr} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-slate-300">إزاحة Y (ey مم)</span>
                    <FreeNumberInput value={eyStr} onChange={setEyStr} />
                  </label>
                </div>
              </>
            )}

            {shape === 'كوع مجزأ (مفصص)' && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">القطر D (مم)</span>
                  <FreeNumberInput value={d1Str} onChange={setD1Str} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">نصف قطر الانحناء R (مم)</span>
                  <FreeNumberInput value={rBendStr} onChange={setRBendStr} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">زاوية الكوع (درجة)</span>
                  <FreeNumberInput value={angleStr} onChange={setAngleStr} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">عدد الفصوص</span>
                  <FreeNumberInput value={segCountStr} onChange={setSegCountStr} />
                </label>
              </div>
            )}

            {shape === 'مشترك تي (فرع + رئيسي)' && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">قطر الرئيسي D (مم)</span>
                  <FreeNumberInput value={d1Str} onChange={setD1Str} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">قطر الفرع d (مم)</span>
                  <FreeNumberInput value={d2Str} onChange={setD2Str} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">طول الفرع (مم)</span>
                  <FreeNumberInput value={branchLenStr} onChange={setBranchLenStr} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">زاوية التلاقي (درجة)</span>
                  <FreeNumberInput value={angleStr} onChange={setAngleStr} />
                </label>
              </div>
            )}

            {shape === 'ماسورة مائلة الشطف' && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">القطر D (مم)</span>
                  <FreeNumberInput value={d1Str} onChange={setD1Str} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">الطول المحوري L (مم)</span>
                  <FreeNumberInput value={hStr} onChange={setHStr} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">زاوية الطرف 1 (درجة)</span>
                  <FreeNumberInput value={angleStr} onChange={setAngleStr} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-300">زاوية الطرف 2 (درجة)</span>
                  <FreeNumberInput value={angle2Str} onChange={setAngle2Str} />
                </label>
              </div>
            )}
          </div>

          <QuantityControl label="العدد المطلوب" value={quantity} onChange={setQuantity} />

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={replicateQty}
              onChange={(e) => setReplicateQty(e.target.checked)}
              className="w-4 h-4 accent-amber-400"
            />
            <span>تكرار الرسم والترقيم في الإفراد والـ DXF</span>
          </label>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">فراغ القص بالدفعة (مم)</span>
              <FreeNumberInput value={gapStr} onChange={setGapStr} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-400">عرض لوح الدفعة (مم)</span>
              <FreeNumberInput value={maxWidthStr} onChange={setMaxWidthStr} />
            </label>
          </div>

          <button
            type="button"
            onClick={handleAddToBatch}
            className="w-full min-h-[44px] rounded-lg border border-sky-500/60 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 font-bold text-xs md:text-sm flex items-center justify-center gap-2 transition"
          >
            <Plus className="w-4 h-4" />
            <span>+ إضافة التصميم للدفعة ({batchQueue.length})</span>
          </button>
        </div>

        {/* Viewport & Results Column */}
        <div className="xl:col-span-8 space-y-3.5">
          {!fab.valid ? (
            <div className="rounded-xl border border-rose-500/50 bg-rose-500/10 p-4 text-sm text-rose-200">
              {fab.error}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <KpiCard
                label="مقاس لوح الإفراد"
                value={`${Math.round(fab.blank_width_mm)} × ${Math.round(fab.blank_height_mm)}`}
                subtext="مم (صافي التفصيل)"
                accent="sky"
              />
              <KpiCard
                label="المساحة السطحية"
                value={`${fab.surface_area_m2.toFixed(3)} م²`}
                subtext={`الإجمالية: ${(fab.surface_area_m2 * quantity).toFixed(3)} م²`}
              />
              <KpiCard
                label="وزن القطعة"
                value={`${formatCleanNumber(fab.unit_weight_kg, 2)} كجم`}
                subtext={`الإجمالي: ${formatCleanNumber(fab.total_weight_kg, 2)} كجم`}
                accent="amber"
              />
              <KpiCard
                label="الوزن بالطن"
                value={`${formatCleanNumber(fab.total_weight_tons, 4)} طن`}
                subtext={`العدد: ${quantity}`}
                accent="emerald"
              />
            </div>
          )}

          {/* Main Studio Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: '2d' as const, label: 'الرسم 2D والإفراد', icon: Layers },
                { id: '3d' as const, label: 'المجسم 3D', icon: Box },
                { id: 'specs' as const, label: 'المواصفات والجدول', icon: Table2 },
                { id: 'batch' as const, label: `دفعة القص (${batchQueue.length})`, icon: Layers },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`min-h-[42px] px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                      activeTab === t.id
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === '2d' && (
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { id: 'split' as const, label: 'مسقط + إفراد' },
                  { id: 'flat' as const, label: 'الإفراد فقط' },
                  { id: 'elev' as const, label: 'المسقط فقط' },
                  ...(batchLayout && batchLayout.valid
                    ? [{ id: 'batch' as const, label: 'معاينة الدفعة' }]
                    : []),
                ].map((vm) => (
                  <button
                    key={vm.id}
                    type="button"
                    onClick={() => setView2DMode(vm.id)}
                    className={`min-h-[36px] px-2.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                      view2DMode === vm.id
                        ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {vm.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tab Content */}
          {activeTab === '2d' && fab.valid && (
            <div className="space-y-3">
              {view2DMode === 'batch' && batchLayout && batchLayout.valid ? (
                <DraftingCanvas2D
                  title={`الدفعة المجمعة (${batchLayout.total_pieces} قطعة | ${Math.round(batchLayout.total_width_mm)}×${Math.round(batchLayout.total_height_mm)} مم)`}
                  polys={batchLayout.flat_patterns}
                  dims={batchLayout.flat_dims}
                  notes={batchLayout.flat_notes}
                  placedPieces={batchLayout.placed_pieces}
                  heightClass="h-[420px] md:h-[500px]"
                />
              ) : view2DMode === 'split' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  <div className="lg:col-span-5">
                    <DraftingCanvas2D
                      title="المسقط الهندسي وأبعاد التجميع"
                      polys={fab.elevation_lines}
                      dims={fab.elevation_dims}
                      heightClass="h-[320px] md:h-[420px]"
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <DraftingCanvas2D
                      title={
                        singlePackedLayout && singlePackedLayout.valid
                          ? `الإفراد المكرر (${quantity} نسخة)`
                          : 'الإفراد الهندسي الحقيقي 1:1 (مم)'
                      }
                      polys={
                        singlePackedLayout && singlePackedLayout.valid
                          ? singlePackedLayout.flat_patterns
                          : fab.flat_patterns
                      }
                      dims={
                        singlePackedLayout && singlePackedLayout.valid
                          ? singlePackedLayout.flat_dims
                          : fab.flat_dims
                      }
                      notes={
                        singlePackedLayout && singlePackedLayout.valid
                          ? singlePackedLayout.flat_notes
                          : fab.flat_notes
                      }
                      placedPieces={
                        singlePackedLayout && singlePackedLayout.valid
                          ? singlePackedLayout.placed_pieces
                          : []
                      }
                      heightClass="h-[340px] md:h-[420px]"
                    />
                  </div>
                </div>
              ) : view2DMode === 'elev' ? (
                <DraftingCanvas2D
                  title="المسقط الهندسي"
                  polys={fab.elevation_lines}
                  dims={fab.elevation_dims}
                  heightClass="h-[400px] md:h-[480px]"
                />
              ) : (
                <DraftingCanvas2D
                  title={
                    singlePackedLayout && singlePackedLayout.valid
                      ? `الإفراد المكرر (${quantity} نسخة)`
                      : 'الإفراد الهندسي الحقيقي 1:1 (مم)'
                  }
                  polys={
                    singlePackedLayout && singlePackedLayout.valid
                      ? singlePackedLayout.flat_patterns
                      : fab.flat_patterns
                  }
                  dims={
                    singlePackedLayout && singlePackedLayout.valid
                      ? singlePackedLayout.flat_dims
                      : fab.flat_dims
                  }
                  notes={
                    singlePackedLayout && singlePackedLayout.valid
                      ? singlePackedLayout.flat_notes
                      : fab.flat_notes
                  }
                  placedPieces={
                    singlePackedLayout && singlePackedLayout.valid
                      ? singlePackedLayout.placed_pieces
                      : []
                  }
                  heightClass="h-[400px] md:h-[480px]"
                />
              )}
            </div>
          )}

          {activeTab === '3d' && (
            <Viewer3D
              mesh3d={fab.valid ? fab.mesh_3d : null}
              materialName={matName}
              title={`مجسم 3D: ${fab.title || shape}`}
              heightClass="h-[380px] md:h-[480px]"
            />
          )}

          {activeTab === 'specs' && fab.valid && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4">
                <h3 className="text-sm font-bold text-amber-300 mb-3">المواصفات الهندسية للتفصيل</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {fab.summary_specs.map(([k, v], i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                    >
                      <span className="text-slate-400">{k}</span>
                      <span className="font-mono font-bold text-slate-100">{v}</span>
                    </div>
                  ))}
                </div>
              </div>

              {fab.stations_rows.length > 0 && (
                <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 overflow-x-auto">
                  <h3 className="text-sm font-bold text-sky-300 mb-3">
                    جدول إحداثيات التفصيل والتوصيل (مم)
                  </h3>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-700 bg-slate-950 text-slate-200">
                        {fab.stations_headers.map((h, i) => (
                          <th key={i} className="px-2.5 py-2 text-center font-bold whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {fab.stations_rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="border-b border-slate-800/70 odd:bg-slate-900/30 even:bg-slate-950/30"
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-2.5 py-1.5 text-center font-mono tabular-nums text-slate-200 whitespace-nowrap"
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'batch' && (
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-4 space-y-3">
              {batchQueue.length === 0 ? (
                <div className="text-center py-8 text-sm text-slate-400">
                  قائمة الدفعة فارغة حالياً. اضبط أي تصميم ثم اضغط «+ إضافة التصميم للدفعة».
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
                    <div className="text-xs md:text-sm font-bold text-slate-200">
                      إجمالي القطع: {batchLayout?.total_pieces ?? 0} · المساحة:{' '}
                      {(batchLayout?.total_surface_area_m2 ?? 0).toFixed(3)} م² · الوزن:{' '}
                      {formatCleanNumber(batchLayout?.total_weight_kg ?? 0, 2)} كجم
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={handleAddBatchToBoq}
                        className="min-h-[40px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                      >
                        إضافة الدفعة للمقايسة
                      </button>
                      <button
                        type="button"
                        onClick={handleExportBatchDxf}
                        className="min-h-[40px] px-3 rounded-lg border border-sky-500/50 bg-sky-500/15 text-sky-200 font-bold text-xs"
                      >
                        تصدير DXF الدفعة
                      </button>
                      <button
                        type="button"
                        disabled={exportingPdf}
                        onClick={handleExportBatchPdf}
                        className="min-h-[40px] px-3 rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-200 font-bold text-xs disabled:opacity-50"
                      >
                        تصدير PDF الدفعة
                      </button>
                      <button
                        type="button"
                        onClick={() => setBatchQueue([])}
                        className="min-h-[40px] px-3 rounded-lg border border-rose-500/50 bg-rose-500/15 text-rose-300 font-bold text-xs"
                      >
                        مسح الدفعة
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {batchQueue.map((item, idx) => (
                      <div
                        key={item.design_id}
                        className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs md:text-sm font-bold text-slate-100">
                            {idx + 1}. {item.fab.title}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {item.material_name} · سمك {formatCleanNumber(item.thickness_mm)} مم ({item.dim_ref}) · وزن القطعة {formatCleanNumber(item.fab.unit_weight_kg, 2)} كجم
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) => {
                              const q = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                              setBatchQueue((prev) =>
                                prev.map((x) =>
                                  x.design_id === item.design_id ? { ...x, quantity: q } : x,
                                ),
                              );
                            }}
                            className="w-20 min-h-[40px] px-2 rounded-md border border-slate-700 bg-slate-900 text-center font-mono text-sm text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setBatchQueue((prev) =>
                                prev.filter((x) => x.design_id !== item.design_id),
                              )
                            }
                            aria-label="حذف من الدفعة"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md border border-slate-700 bg-slate-900 text-rose-400 hover:bg-rose-500/15"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Export & Action Bar */}
          <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cutOnlyDxf}
                  onChange={(e) => setCutOnlyDxf(e.target.checked)}
                  className="w-4 h-4 accent-amber-400"
                />
                <span>DXF خطوط قص خارجية فقط (Cut Only - CNC/Laser)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeElevDxf}
                  onChange={(e) => setIncludeElevDxf(e.target.checked)}
                  className="w-4 h-4 accent-amber-400"
                />
                <span>تضمين المسقط بالـ DXF</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={handleExportSingleDxf}
                className="min-h-[44px] px-3 rounded-lg border border-sky-500/60 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">تصدير DXF</span>
              </button>
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportSinglePdf}
                className="min-h-[44px] px-3 rounded-lg border border-emerald-500/60 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">{exportingPdf ? 'جاري التجهيز...' : 'تصدير PDF'}</span>
              </button>
              <button
                type="button"
                onClick={handleAddSingleToBoq}
                className="min-h-[44px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs md:text-sm flex items-center justify-center gap-1.5"
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">إضافة للمقايسة</span>
              </button>
              <button
                type="button"
                onClick={handleSaveSingleHistory}
                className="min-h-[44px] px-3 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs md:text-sm flex items-center justify-center gap-1.5"
              >
                <History className="w-4 h-4 shrink-0 text-sky-400" />
                <span className="whitespace-nowrap">حفظ بالسجل</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-3.5 py-2 text-xs text-slate-400">
        {THEORETICAL_DISCLAIMER}
      </div>
    </div>
  );
};

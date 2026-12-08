import type { CalculationResult } from '@/src/types/engineering';

export const THEORETICAL_DISCLAIMER =
  'ملاحظة هندسية: الأوزان والنتائج نظرية تقديرية، وقد يختلف الوزن الفعلي نتيجة تفاوتات التصنيع والسماكة والكثافة.';

const DIGIT_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '،': '.',
  '٫': '.',
  ',': '.',
};

export function normalizeDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹،٫,]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

export function parseNumericText(text: string): number | null {
  const cleaned = normalizeDigits(text).trim();
  if (!cleaned || cleaned === '.' || cleaned === '-' || cleaned === '+') {
    return null;
  }
  const val = Number(cleaned);
  if (!Number.isFinite(val)) {
    return null;
  }
  return val;
}

export function formatCleanNumber(val: number, maxDecimals = 4): string {
  if (!Number.isFinite(val)) return '0';
  const fixed = val.toFixed(maxDecimals);
  return fixed.replace(/\.?0+$/, '') || '0';
}

export function toMeters(value: number, unit: string): number {
  const u = unit.trim();
  if (u === 'مم' || u === 'mm') return value / 1000.0;
  if (u === 'سم' || u === 'cm') return value / 100.0;
  if (u === 'م' || u === 'متر' || u === 'm') return value;
  throw new Error(`وحدة طول غير معروفة: ${unit}`);
}

export function toMm(value: number, unit: string): number {
  return toMeters(value, unit) * 1000.0;
}

function emptyInvalid(error: string): CalculationResult {
  return {
    valid: false,
    error,
    kg_per_m: 0,
    kg_per_m2: 0,
    unit_weight_kg: 0,
    total_weight_kg: 0,
    total_weight_tons: 0,
    unit_area_m2: 0,
    total_area_m2: 0,
    section_area_cm2: 0,
    volume_dm3: 0,
    method_note: '',
  };
}

function validatePositive(name: string, val: number, allowZero = false): string | null {
  if (allowZero) {
    if (val < 0 || !Number.isFinite(val)) {
      return `القيمة (${name}) يجب أن تكون أكبر من أو تساوي صفر.`;
    }
  } else if (val <= 0 || !Number.isFinite(val)) {
    return `القيمة (${name}) يجب أن تكون أكبر من صفر.`;
  }
  return null;
}

export function calcSheet(params: {
  lengthVal: number;
  lengthUnit: string;
  widthVal: number;
  widthUnit: string;
  thicknessMm: number;
  quantity: number;
  densityKgM3: number;
  patternAllowanceMm?: number;
}): CalculationResult {
  const {
    lengthVal,
    lengthUnit,
    widthVal,
    widthUnit,
    thicknessMm,
    quantity,
    densityKgM3,
    patternAllowanceMm = 0,
  } = params;

  const checks: [string, number][] = [
    ['الطول', lengthVal],
    ['العرض', widthVal],
    ['السمك', thicknessMm],
    ['الكثافة', densityKgM3],
    ['العدد', quantity],
  ];
  for (const [label, v] of checks) {
    const err = validatePositive(label, v);
    if (err) return emptyInvalid(err);
  }
  if (patternAllowanceMm < 0 || !Number.isFinite(patternAllowanceMm)) {
    return emptyInvalid('سماكة البقلاوة الإضافية لا يمكن أن تكون سالبة.');
  }

  const L_m = toMeters(lengthVal, lengthUnit);
  const W_m = toMeters(widthVal, widthUnit);
  const effTM = (thicknessMm + patternAllowanceMm) / 1000.0;

  const areaOne = L_m * W_m;
  const totalArea = areaOne * quantity;
  const kgPerM2 = effTM * densityKgM3;
  const unitWeight = areaOne * kgPerM2;
  const totalWeight = unitWeight * quantity;
  const volumeDm3 = totalArea * effTM * 1000.0;

  const note =
    patternAllowanceMm > 0
      ? `صاج بقلاوة (سمك ${formatCleanNumber(thicknessMm)} مم + مكافئ النقشة ${formatCleanNumber(patternAllowanceMm)} مم)`
      : `مساحة اللوح × السمك (${formatCleanNumber(thicknessMm)} مم) × الكثافة`;

  return {
    valid: true,
    error: '',
    kg_per_m: 0,
    kg_per_m2: kgPerM2,
    unit_weight_kg: unitWeight,
    total_weight_kg: totalWeight,
    total_weight_tons: totalWeight / 1000.0,
    unit_area_m2: areaOne,
    total_area_m2: totalArea,
    section_area_cm2: 0,
    volume_dm3: volumeDm3,
    method_note: note,
  };
}

export function calcBeam(params: {
  lengthM: number;
  quantity: number;
  densityKgM3: number;
  catalogKgPerM?: number | null;
  manualKgPerM?: number | null;
  hMm?: number | null;
  bMm?: number | null;
  twMm?: number | null;
  tfMm?: number | null;
  channelType?: string;
  sourceNote?: string;
}): CalculationResult {
  const {
    lengthM,
    quantity,
    densityKgM3,
    catalogKgPerM = null,
    manualKgPerM = null,
    hMm = null,
    bMm = null,
    twMm = null,
    tfMm = null,
    channelType = 'I/H',
    sourceNote = '',
  } = params;

  for (const [label, v] of [
    ['الطول', lengthM],
    ['العدد', quantity],
    ['الكثافة', densityKgM3],
  ] as [string, number][]) {
    const err = validatePositive(label, v);
    if (err) return emptyInvalid(err);
  }

  let kgM = 0;
  let areaCm2 = 0;
  let note = '';

  if (manualKgPerM !== null && manualKgPerM > 0) {
    kgM = manualKgPerM;
    areaCm2 = (kgM / densityKgM3) * 10000.0;
    note = 'وزن متر طولي مُدخل يدوياً (بيانات مصنع/كتالوج معتمد)';
  } else if (catalogKgPerM !== null && catalogKgPerM > 0) {
    kgM = catalogKgPerM * (densityKgM3 / 7850.0);
    areaCm2 = (kgM / densityKgM3) * 10000.0;
    const src = sourceNote ? ` (${sourceNote})` : '';
    const densNote =
      Math.abs(densityKgM3 - 7850.0) > 1e-6 ? ` مع تعديل الكثافة إلى ${formatCleanNumber(densityKgM3)}` : '';
    note = `من جدول القطاعات القياسية${src}${densNote}`;
  } else {
    if (hMm === null || bMm === null || twMm === null || tfMm === null) {
      return emptyInvalid('يرجى اختيار قطاع قياسي أو إدخال الأبعاد (h, b, tw, tf) أو وزن المتر يدوياً.');
    }
    for (const [label, v] of [
      ['الارتفاع h', hMm],
      ['العرض b', bMm],
      ['سمك العصب tw', twMm],
      ['سمك الشفة tf', tfMm],
    ] as [string, number][]) {
      const err = validatePositive(label, v);
      if (err) return emptyInvalid(err);
    }

    if (channelType === 'U' || channelType === 'UPN' || channelType === 'C') {
      if (2.0 * tfMm >= hMm) {
        return emptyInvalid('مجموع سمك الشفتين يجب أن يكون أقل من ارتفاع القطاع.');
      }
      if (twMm >= bMm) {
        return emptyInvalid('سمك العصب يجب أن يكون أقل من عرض الشفة.');
      }
      const areaMm2 = 2.0 * bMm * tfMm + (hMm - 2.0 * tfMm) * twMm;
      areaCm2 = areaMm2 / 100.0;
      kgM = areaMm2 * 1e-6 * densityKgM3;
      note = 'مساحة المقطع الفعلية لمجرى U/C (شفتان + عصب)';
    } else {
      if (2.0 * tfMm >= hMm) {
        return emptyInvalid('مجموع سمك الشفتين (2×tf) يجب أن يكون أقل من الارتفاع (h).');
      }
      if (twMm >= bMm) {
        return emptyInvalid('سمك العصب (tw) يجب أن يكون أقل من عرض الشفة (b).');
      }
      const areaMm2 = 2.0 * bMm * tfMm + (hMm - 2.0 * tfMm) * twMm;
      areaCm2 = areaMm2 / 100.0;
      kgM = areaMm2 * 1e-6 * densityKgM3;
      note = 'مساحة المقطع الفعلية لكمر I/H (شفتان + عصب)';
    }
  }

  const unitW = kgM * lengthM;
  const totalW = unitW * quantity;
  return {
    valid: true,
    error: '',
    kg_per_m: kgM,
    kg_per_m2: 0,
    unit_weight_kg: unitW,
    total_weight_kg: totalW,
    total_weight_tons: totalW / 1000.0,
    unit_area_m2: 0,
    total_area_m2: 0,
    section_area_cm2: areaCm2,
    volume_dm3: (totalW / densityKgM3) * 1000.0,
    method_note: note,
  };
}

export function calcAngle(params: {
  aMm: number;
  bMm: number;
  tMm: number;
  lengthM: number;
  quantity: number;
  densityKgM3: number;
  catalogKgPerM?: number | null;
  sourceNote?: string;
}): CalculationResult {
  const { aMm, bMm, tMm, lengthM, quantity, densityKgM3, catalogKgPerM = null, sourceNote = '' } = params;

  for (const [label, v] of [
    ['الضلع الأول', aMm],
    ['الضلع الثاني', bMm],
    ['السمك', tMm],
    ['الطول', lengthM],
    ['العدد', quantity],
    ['الكثافة', densityKgM3],
  ] as [string, number][]) {
    const err = validatePositive(label, v);
    if (err) return emptyInvalid(err);
  }

  if (tMm >= Math.min(aMm, bMm)) {
    return emptyInvalid('السمك يجب أن يكون أقل من طول كل ضلع.');
  }

  let kgM = 0;
  let areaCm2 = 0;
  let note = '';

  if (catalogKgPerM !== null && catalogKgPerM > 0) {
    kgM = catalogKgPerM * (densityKgM3 / 7850.0);
    areaCm2 = (kgM / densityKgM3) * 10000.0;
    note = `من جدول الزوايا القياسية (${sourceNote})`;
  } else {
    const areaMm2 = tMm * (aMm + bMm - tMm);
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    note = 'مساحة الزاوية الهندسية مع خصم التداخل: t × (a + b - t)';
  }

  const unitW = kgM * lengthM;
  const totalW = unitW * quantity;
  return {
    valid: true,
    error: '',
    kg_per_m: kgM,
    kg_per_m2: 0,
    unit_weight_kg: unitW,
    total_weight_kg: totalW,
    total_weight_tons: totalW / 1000.0,
    unit_area_m2: 0,
    total_area_m2: 0,
    section_area_cm2: areaCm2,
    volume_dm3: (totalW / densityKgM3) * 1000.0,
    method_note: note,
  };
}

export function calcBox(params: {
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
  lengthM: number;
  quantity: number;
  densityKgM3: number;
  isOpen?: boolean;
  catalogKgPerM?: number | null;
  sourceNote?: string;
}): CalculationResult {
  const {
    widthMm,
    heightMm,
    thicknessMm,
    lengthM,
    quantity,
    densityKgM3,
    isOpen = false,
    catalogKgPerM = null,
    sourceNote = '',
  } = params;

  for (const [label, v] of [
    ['العرض', widthMm],
    ['الارتفاع', heightMm],
    ['سمك الجدار', thicknessMm],
    ['الطول', lengthM],
    ['العدد', quantity],
    ['الكثافة', densityKgM3],
  ] as [string, number][]) {
    const err = validatePositive(label, v);
    if (err) return emptyInvalid(err);
  }

  let kgM = 0;
  let areaCm2 = 0;
  let note = '';

  if (isOpen) {
    if (2.0 * thicknessMm >= widthMm || thicknessMm >= heightMm) {
      return emptyInvalid('السمك غير متوافق مع أبعاد العلبة المفتوحة.');
    }
    const areaMm2 = thicknessMm * (widthMm + 2.0 * (heightMm - thicknessMm));
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    note = 'علبة مفتوحة (3 أضلاع): خصم تداخل الزاويتين';
  } else if (catalogKgPerM !== null && catalogKgPerM > 0) {
    kgM = catalogKgPerM * (densityKgM3 / 7850.0);
    areaCm2 = (kgM / densityKgM3) * 10000.0;
    note = `من جدول العلب القياسية (${sourceNote})`;
  } else {
    if (2.0 * thicknessMm >= Math.min(widthMm, heightMm)) {
      return emptyInvalid('ضعف سمك الجدار يجب أن يكون أقل من العرض والارتفاع.');
    }
    const areaMm2 =
      widthMm * heightMm - (widthMm - 2.0 * thicknessMm) * (heightMm - 2.0 * thicknessMm);
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    note = 'مساحة الجدران الفعلية بعد خصم الفراغ الداخلي';
  }

  const unitW = kgM * lengthM;
  const totalW = unitW * quantity;
  return {
    valid: true,
    error: '',
    kg_per_m: kgM,
    kg_per_m2: 0,
    unit_weight_kg: unitW,
    total_weight_kg: totalW,
    total_weight_tons: totalW / 1000.0,
    unit_area_m2: 0,
    total_area_m2: 0,
    section_area_cm2: areaCm2,
    volume_dm3: (totalW / densityKgM3) * 1000.0,
    method_note: note,
  };
}

export function calcPipe(params: {
  shape: string;
  dim1Mm: number;
  dim2Mm: number;
  thicknessMm: number;
  lengthM: number;
  quantity: number;
  densityKgM3: number;
  catalogKgPerM?: number | null;
  sourceNote?: string;
  innerDimMm?: number | null;
}): CalculationResult {
  const {
    shape,
    dim1Mm,
    dim2Mm,
    thicknessMm,
    lengthM,
    quantity,
    densityKgM3,
    catalogKgPerM = null,
    sourceNote = '',
    innerDimMm = null,
  } = params;

  const checks: [string, number][] = [
    ['القطر الخارجي / البعد الأول', dim1Mm],
    ['الطول', lengthM],
    ['العدد', quantity],
    ['الكثافة', densityKgM3],
  ];
  if (!(shape === 'دائرية' && innerDimMm !== null && catalogKgPerM === null)) {
    checks.push(['سمك الجدار', thicknessMm]);
  }
  for (const [label, v] of checks) {
    const err = validatePositive(label, v);
    if (err) return emptyInvalid(err);
  }

  if (shape === 'مربعة') {
    return calcBox({
      widthMm: dim1Mm,
      heightMm: dim1Mm,
      thicknessMm,
      lengthM,
      quantity,
      densityKgM3,
      isOpen: false,
      catalogKgPerM,
      sourceNote,
    });
  }

  if (shape !== 'دائرية') {
    const err = validatePositive('البعد الثاني', dim2Mm);
    if (err) return emptyInvalid(err);
    return calcBox({
      widthMm: dim1Mm,
      heightMm: dim2Mm,
      thicknessMm,
      lengthM,
      quantity,
      densityKgM3,
      isOpen: false,
      catalogKgPerM,
      sourceNote,
    });
  }

  let kgM = 0;
  let areaCm2 = 0;
  let note = '';

  if (catalogKgPerM !== null && catalogKgPerM > 0) {
    if (2.0 * thicknessMm >= dim1Mm) {
      return emptyInvalid('ضعف سمك الجدار يجب أن يكون أقل من القطر الخارجي.');
    }
    kgM = catalogKgPerM * (densityKgM3 / 7850.0);
    areaCm2 = (kgM / densityKgM3) * 10000.0;
    note = `من جدول المواسير القياسية (${sourceNote})`;
  } else if (innerDimMm !== null) {
    const err = validatePositive('القطر الداخلي', innerDimMm);
    if (err) return emptyInvalid(err);
    if (innerDimMm >= dim1Mm) {
      return emptyInvalid('القطر الداخلي يجب أن يكون أقل من القطر الخارجي.');
    }
    const areaMm2 = (Math.PI / 4.0) * (dim1Mm ** 2 - innerDimMm ** 2);
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    const derivedT = (dim1Mm - innerDimMm) / 2.0;
    note = `الفرق بين القطرين π/4 × (D² - d²) | سمك الجدار المكافئ ${formatCleanNumber(derivedT)} مم`;
  } else {
    if (2.0 * thicknessMm >= dim1Mm) {
      return emptyInvalid('ضعف سمك الجدار يجب أن يكون أقل من القطر الخارجي.');
    }
    const innerD = dim1Mm - 2.0 * thicknessMm;
    const areaMm2 = (Math.PI / 4.0) * (dim1Mm ** 2 - innerD ** 2);
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    note = `مساحة الحلقة الدائرية π/4 × (D² - d²) | القطر الداخلي ${formatCleanNumber(innerD)} مم`;
  }

  const unitW = kgM * lengthM;
  const totalW = unitW * quantity;
  return {
    valid: true,
    error: '',
    kg_per_m: kgM,
    kg_per_m2: 0,
    unit_weight_kg: unitW,
    total_weight_kg: totalW,
    total_weight_tons: totalW / 1000.0,
    unit_area_m2: 0,
    total_area_m2: 0,
    section_area_cm2: areaCm2,
    volume_dm3: (totalW / densityKgM3) * 1000.0,
    method_note: note,
  };
}

export function calcBar(params: {
  barType: string;
  dim1Mm: number;
  dim2Mm: number;
  lengthM: number;
  quantity: number;
  densityKgM3: number;
}): CalculationResult {
  const { barType, dim1Mm, dim2Mm, lengthM, quantity, densityKgM3 } = params;

  for (const [label, v] of [
    ['المقاس الأول', dim1Mm],
    ['الطول', lengthM],
    ['العدد', quantity],
    ['الكثافة', densityKgM3],
  ] as [string, number][]) {
    const err = validatePositive(label, v);
    if (err) return emptyInvalid(err);
  }

  let areaMm2 = 0;
  let note = '';

  if (barType === 'فلات بار / خوصة' || barType === 'شريحة / قطاع مستطيل مصمت') {
    const err = validatePositive('السمك / الارتفاع', dim2Mm);
    if (err) return emptyInvalid(err);
    areaMm2 = dim1Mm * dim2Mm;
    note = 'مقطع مستطيل مصمت (العرض × السمك)';
  } else if (barType === 'سيخ مربع مصمت') {
    areaMm2 = dim1Mm * dim1Mm;
    note = 'مقطع مربع مصمت (الضلع²)';
  } else if (barType === 'سيخ دائري مصمت') {
    areaMm2 = Math.PI * (dim1Mm / 2.0) ** 2;
    note = 'مقطع دائري مصمت (π × r²)';
  } else if (barType === 'سيخ سداسي مصمت') {
    areaMm2 = (Math.sqrt(3.0) / 2.0) * dim1Mm ** 2;
    note = 'مقطع سداسي منتظم (√3/2 × s²)';
  } else {
    return emptyInvalid(`نوع قضيب غير معروف: ${barType}`);
  }

  const areaCm2 = areaMm2 / 100.0;
  const kgM = areaMm2 * 1e-6 * densityKgM3;
  const unitW = kgM * lengthM;
  const totalW = unitW * quantity;
  return {
    valid: true,
    error: '',
    kg_per_m: kgM,
    kg_per_m2: 0,
    unit_weight_kg: unitW,
    total_weight_kg: totalW,
    total_weight_tons: totalW / 1000.0,
    unit_area_m2: 0,
    total_area_m2: 0,
    section_area_cm2: areaCm2,
    volume_dm3: (totalW / densityKgM3) * 1000.0,
    method_note: note,
  };
}

export function calcOtherProfile(params: {
  profileKind: string;
  hMm: number;
  bMm: number;
  t1Mm: number;
  t2Mm: number;
  lipMm: number;
  lengthM: number;
  quantity: number;
  densityKgM3: number;
  manualKgPerM?: number | null;
  manualAreaMm2?: number | null;
}): CalculationResult {
  const {
    profileKind,
    hMm,
    bMm,
    t1Mm,
    t2Mm,
    lipMm,
    lengthM,
    quantity,
    densityKgM3,
    manualKgPerM = null,
    manualAreaMm2 = null,
  } = params;

  for (const [label, v] of [
    ['الطول', lengthM],
    ['العدد', quantity],
    ['الكثافة', densityKgM3],
  ] as [string, number][]) {
    const err = validatePositive(label, v);
    if (err) return emptyInvalid(err);
  }

  let kgM = 0;
  let areaCm2 = 0;
  let note = '';

  if (manualKgPerM !== null && manualKgPerM > 0) {
    kgM = manualKgPerM;
    areaCm2 = (kgM / densityKgM3) * 10000.0;
    note = 'قطاع خاص: وزن المتر الطولي مُدخل يدوياً';
  } else if (manualAreaMm2 !== null && manualAreaMm2 > 0) {
    areaCm2 = manualAreaMm2 / 100.0;
    kgM = manualAreaMm2 * 1e-6 * densityKgM3;
    note = 'قطاع خاص: محسوب من مساحة المقطع المُدخلة';
  } else if (profileKind === 'قطاع T') {
    for (const [label, v] of [
      ['الارتفاع h', hMm],
      ['عرض الشفة b', bMm],
      ['سمك العصب tw', t1Mm],
      ['سمك الشفة tf', t2Mm],
    ] as [string, number][]) {
      const err = validatePositive(label, v);
      if (err) return emptyInvalid(err);
    }
    if (t2Mm >= hMm || t1Mm >= bMm) {
      return emptyInvalid('السمك يجب أن يكون أقل من أبعاد القطاع.');
    }
    const areaMm2 = bMm * t2Mm + (hMm - t2Mm) * t1Mm;
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    note = 'مساحة قطاع T: b×tf + (h - tf)×tw';
  } else if (profileKind === 'قطاع Z') {
    for (const [label, v] of [
      ['الارتفاع h', hMm],
      ['عرض الشفة b', bMm],
      ['السمك t', t1Mm],
    ] as [string, number][]) {
      const err = validatePositive(label, v);
      if (err) return emptyInvalid(err);
    }
    if (2.0 * t1Mm >= hMm || t1Mm >= bMm) {
      return emptyInvalid('السمك غير متوافق مع أبعاد قطاع Z.');
    }
    const areaMm2 = t1Mm * (hMm + 2.0 * (bMm - t1Mm));
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    note = 'مساحة قطاع Z: t × (h + 2×(b - t))';
  } else if (profileKind === 'قطاع C بشفة (Lipped C)') {
    for (const [label, v] of [
      ['الارتفاع h', hMm],
      ['العرض b', bMm],
      ['السمك t', t1Mm],
      ['الشفة c', lipMm],
    ] as [string, number][]) {
      const err = validatePositive(label, v);
      if (err) return emptyInvalid(err);
    }
    if (2.0 * t1Mm >= hMm || t1Mm >= bMm || t1Mm >= lipMm) {
      return emptyInvalid('السمك غير متوافق مع أبعاد قطاع C.');
    }
    const areaMm2 = t1Mm * (hMm + 2.0 * (bMm - t1Mm) + 2.0 * (lipMm - t1Mm));
    areaCm2 = areaMm2 / 100.0;
    kgM = areaMm2 * 1e-6 * densityKgM3;
    note = 'مساحة قطاع C بشفة: t × (h + 2(b-t) + 2(c-t))';
  } else {
    return emptyInvalid('لقطاعات خاصة بدون أبعاد قياسية، يرجى إدخال وزن المتر الطولي أو مساحة المقطع.');
  }

  const unitW = kgM * lengthM;
  const totalW = unitW * quantity;
  return {
    valid: true,
    error: '',
    kg_per_m: kgM,
    kg_per_m2: 0,
    unit_weight_kg: unitW,
    total_weight_kg: totalW,
    total_weight_tons: totalW / 1000.0,
    unit_area_m2: 0,
    total_area_m2: 0,
    section_area_cm2: areaCm2,
    volume_dm3: (totalW / densityKgM3) * 1000.0,
    method_note: note,
  };
}

export interface CommercialCostResult {
  base_material_cost: number;
  waste_cost: number;
  total_cost: number;
  profit_value: number;
  final_price: number;
  price_per_piece: number;
  price_per_kg: number;
}

export function calcCommercialCost(params: {
  priceBasis: string;
  unitPrice: number;
  totalWeightKg: number;
  totalLengthM: number;
  quantity: number;
  totalAreaM2?: number;
  wastePct?: number;
  transportCost?: number;
  extraCost?: number;
  profitPct?: number;
}): CommercialCostResult {
  const {
    priceBasis,
    unitPrice,
    totalWeightKg,
    totalLengthM,
    quantity,
    totalAreaM2 = 0,
    wastePct = 0,
    transportCost = 0,
    extraCost = 0,
    profitPct = 0,
  } = params;

  const price = Math.max(0, Number.isFinite(unitPrice) ? unitPrice : 0);
  const qty = Math.max(1, Math.trunc(quantity || 1));
  const wasteFactor = 1.0 + Math.max(0, Number.isFinite(wastePct) ? wastePct : 0) / 100.0;
  const profitFactor = 1.0 + Math.max(0, Number.isFinite(profitPct) ? profitPct : 0) / 100.0;

  let baseMaterialCost = 0;
  if (priceBasis === 'سعر الكيلو') {
    baseMaterialCost = totalWeightKg * price;
  } else if (priceBasis === 'سعر الطن') {
    baseMaterialCost = (totalWeightKg / 1000.0) * price;
  } else if (priceBasis === 'سعر المتر الطولي') {
    baseMaterialCost = totalLengthM * price;
  } else if (priceBasis === 'سعر المتر المربع') {
    baseMaterialCost = totalAreaM2 * price;
  } else {
    baseMaterialCost = qty * price;
  }

  const materialWithWaste = baseMaterialCost * wasteFactor;
  const wasteCost = materialWithWaste - baseMaterialCost;
  const totalCost =
    materialWithWaste +
    Math.max(0, Number.isFinite(transportCost) ? transportCost : 0) +
    Math.max(0, Number.isFinite(extraCost) ? extraCost : 0);
  const finalPrice = totalCost * profitFactor;
  const profitValue = finalPrice - totalCost;

  return {
    base_material_cost: baseMaterialCost,
    waste_cost: wasteCost,
    total_cost: totalCost,
    profit_value: profitValue,
    final_price: finalPrice,
    price_per_piece: finalPrice / qty,
    price_per_kg: totalWeightKg > 0 ? finalPrice / totalWeightKg : 0,
  };
}

export interface SheetNestingResult {
  valid: boolean;
  error?: string;
  parts_per_sheet: number;
  cols: number;
  rows: number;
  rotated: boolean;
  part_weight_kg: number;
  utilization_pct: number;
  scrap_pct: number;
  sheets_needed: number;
}

export function calcSheetNesting(params: {
  sheetLMm: number;
  sheetWMm: number;
  partLMm: number;
  partWMm: number;
  thicknessMm: number;
  densityKgM3: number;
  kerfMm?: number;
  requiredParts?: number;
}): SheetNestingResult {
  const {
    sheetLMm,
    sheetWMm,
    partLMm,
    partWMm,
    thicknessMm,
    densityKgM3,
    kerfMm = 2.0,
    requiredParts = 0,
  } = params;

  if (Math.min(sheetLMm, sheetWMm, partLMm, partWMm, thicknessMm, densityKgM3) <= 0 || kerfMm < 0) {
    return {
      valid: false,
      error: 'أدخل مقاسات اللوح والقطعة المطلوبة بشكل صحيح.',
      parts_per_sheet: 0,
      cols: 0,
      rows: 0,
      rotated: false,
      part_weight_kg: 0,
      utilization_pct: 0,
      scrap_pct: 100,
      sheets_needed: 0,
    };
  }

  const fit = (SL: number, SW: number, PL: number, PW: number): [number, number, number] => {
    if (PL > SL || PW > SW) return [0, 0, 0];
    const nx = Math.floor((SL + kerfMm) / (PL + kerfMm));
    const ny = Math.floor((SW + kerfMm) / (PW + kerfMm));
    return [Math.max(0, nx), Math.max(0, ny), Math.max(0, nx * ny)];
  };

  const [nx0, ny0, c0] = fit(sheetLMm, sheetWMm, partLMm, partWMm);
  const [nx90, ny90, c90] = fit(sheetLMm, sheetWMm, partWMm, partLMm);

  let bestCount = c0;
  let cols = nx0;
  let rows = ny0;
  let rotated = false;
  if (c90 > c0) {
    bestCount = c90;
    cols = nx90;
    rows = ny90;
    rotated = true;
  }

  if (bestCount === 0) {
    return {
      valid: false,
      error: 'مقاس القطعة أكبر من أبعاد اللوح المتاح.',
      parts_per_sheet: 0,
      cols: 0,
      rows: 0,
      rotated: false,
      part_weight_kg: 0,
      utilization_pct: 0,
      scrap_pct: 100,
      sheets_needed: 0,
    };
  }

  const sheetAreaMm2 = sheetLMm * sheetWMm;
  const partAreaMm2 = partLMm * partWMm;
  const usedAreaMm2 = bestCount * partAreaMm2;
  const utilizationPct = (usedAreaMm2 / sheetAreaMm2) * 100.0;
  const scrapPct = Math.max(0, 100.0 - utilizationPct);
  const partWeightKg = partAreaMm2 * 1e-6 * (thicknessMm / 1000.0) * densityKgM3;
  const sheetsNeeded = requiredParts > 0 ? Math.ceil(requiredParts / bestCount) : 1;

  return {
    valid: true,
    parts_per_sheet: bestCount,
    cols,
    rows,
    rotated,
    part_weight_kg: partWeightKg,
    utilization_pct: utilizationPct,
    scrap_pct: scrapPct,
    sheets_needed: sheetsNeeded,
  };
}

import * as XLSX from 'xlsx';
import { formatCleanNumber, THEORETICAL_DISCLAIMER } from '@/src/engine/calculator';
import { triggerBlobDownload } from '@/src/exporters/downloadHelper';
import type { BoqItem } from '@/src/types/engineering';

export function exportBoqExcel(
  boqItems: BoqItem[],
  filename: string,
  meta: {
    company_name?: string;
    client_name?: string;
    project_name?: string;
    quote_no?: string;
    notes?: string;
  },
  currency: string,
): void {
  const company = meta.company_name || 'النجار للمعادن';
  const client = meta.client_name || '-';
  const project = meta.project_name || '-';
  const quoteNo = meta.quote_no || 'Q-001';
  const today = new Date().toISOString().slice(0, 10);

  const aoa: Array<Array<string | number | { f: string }>> = [
    [`${company} — مقايسة وعرض سعر خامات المعادن`],
    [`العميل: ${client}`, '', '', `المشروع: ${project}`, '', '', `رقم العرض: ${quoteNo}`, '', '', `التاريخ: ${today}`],
    [meta.notes ? `ملاحظات: ${meta.notes}` : ''],
    [
      'م',
      'اسم البند / القطاع',
      'المعدن',
      'التصنيف',
      'الأبعاد',
      'السمك (مم)',
      'الطول (م)',
      'العدد',
      'وزن القطعة (كجم)',
      'الوزن الكلي (كجم)',
      `سعر القطعة (${currency})`,
      `الإجمالي (${currency})`,
      'ملاحظات',
    ],
  ];

  const startDataRow = 5; // 1-based Excel row index
  boqItems.forEach((it, idx) => {
    const r = startDataRow + idx;
    aoa.push([
      idx + 1,
      it.item_name,
      it.material_name,
      it.category,
      it.dimensions_text,
      Number(it.thickness_mm.toFixed(2)),
      Number(it.length_m.toFixed(3)),
      it.quantity,
      Number(it.unit_weight_kg.toFixed(4)),
      { f: `H${r}*I${r}` },
      Number(it.unit_price.toFixed(2)),
      { f: `H${r}*K${r}` },
      it.notes || '',
    ]);
  });

  const endDataRow = Math.max(startDataRow, startDataRow + boqItems.length - 1);
  const hasItems = boqItems.length > 0;
  const totalRow = startDataRow + boqItems.length + 1;

  aoa.push([]);
  aoa.push([
    'الإجمالي العام',
    '',
    '',
    '',
    '',
    '',
    '',
    hasItems ? { f: `SUM(H${startDataRow}:H${endDataRow})` } : 0,
    '',
    hasItems ? { f: `SUM(J${startDataRow}:J${endDataRow})` } : 0,
    '',
    hasItems ? { f: `SUM(L${startDataRow}:L${endDataRow})` } : 0,
    '',
  ]);
  aoa.push(['الوزن الإجمالي بالطن', { f: `J${totalRow}/1000` }]);
  aoa.push([THEORETICAL_DISCLAIMER]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!views'] = [{ rightToLeft: true }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 12 } }];
  ws['!cols'] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 18 },
    { wch: 14 },
    { wch: 24 },
    { wch: 11 },
    { wch: 10 },
    { wch: 9 },
    { wch: 15 },
    { wch: 16 },
    { wch: 14 },
    { wch: 16 },
    { wch: 22 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'المقايسة BOQ');
  const outName = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const xlsxBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  void triggerBlobDownload(
    xlsxBuf,
    outName,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
}

export function formatBoqClipboardText(
  boqItems: BoqItem[],
  meta: {
    company_name?: string;
    client_name?: string;
    project_name?: string;
    quote_no?: string;
  },
  currency: string,
): string {
  const company = meta.company_name || 'النجار للمعادن';
  const lines: string[] = [
    `${company} | عرض سعر ومقايسة خامات`,
    `رقم العرض: ${meta.quote_no || 'Q-001'} | العميل: ${meta.client_name || '-'} | المشروع: ${meta.project_name || '-'}`,
    '----------------------------------------',
  ];

  let totalWeight = 0;
  let totalPrice = 0;
  boqItems.forEach((it, idx) => {
    totalWeight += it.total_weight_kg;
    totalPrice += it.total_price;
    lines.push(
      `${idx + 1}. ${it.item_name} (${it.material_name}) — ${it.dimensions_text} | عدد: ${it.quantity} | وزن: ${formatCleanNumber(it.total_weight_kg, 2)} كجم | إجمالي: ${formatCleanNumber(it.total_price, 2)} ${currency}`,
    );
  });

  lines.push('----------------------------------------');
  lines.push(
    `الوزن الإجمالي: ${formatCleanNumber(totalWeight, 2)} كجم (${formatCleanNumber(totalWeight / 1000, 3)} طن)`,
  );
  lines.push(`الإجمالي المالي: ${formatCleanNumber(totalPrice, 2)} ${currency}`);
  lines.push(THEORETICAL_DISCLAIMER);
  return lines.join('\n');
}

import { jsPDF } from 'jspdf';
import { formatCleanNumber, THEORETICAL_DISCLAIMER } from '@/src/engine/calculator';
import { computeNonOverlappingDimLayout } from '@/src/engine/fabricationEngine';
import { triggerBlobDownload } from '@/src/exporters/downloadHelper';
import type {
  BatchLayoutResult,
  BoqItem,
  DimensionCallout,
  FabricationResult,
  PlacedPiece,
  Point2D,
  Polyline2D,
  TextNote2D,
} from '@/src/types/engineering';

const PAGE_LOGICAL_W = 1400;
const PAGE_LOGICAL_H = 980;
const CANVAS_SCALE = 2; // 2800x1960 crisp 2x DPI output

function createOffscreenPage(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_LOGICAL_W * CANVAS_SCALE;
  canvas.height = PAGE_LOGICAL_H * CANVAS_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء سياق الرسم لإنتاج ملف PDF.');
  ctx.scale(CANVAS_SCALE, CANVAS_SCALE);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE_LOGICAL_W, PAGE_LOGICAL_H);
  return { canvas, ctx };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 6,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawTextRtl(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  options: {
    align?: 'right' | 'left' | 'center';
    color?: string;
    font?: string;
    padding?: number;
  } = {},
): void {
  const { align = 'right', color = '#0f172a', font = '13px Cairo, sans-serif', padding = 6 } = options;
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.direction = /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr';
  const cy = y + h * 0.5;
  if (align === 'center') {
    ctx.textAlign = 'center';
    ctx.fillText(text, x + w * 0.5, cy, Math.max(20, w - padding * 2));
  } else if (align === 'left') {
    ctx.textAlign = 'left';
    ctx.fillText(text, x + padding, cy, Math.max(20, w - padding * 2));
  } else {
    ctx.textAlign = 'right';
    ctx.fillText(text, x + w - padding, cy, Math.max(20, w - padding * 2));
  }
  ctx.restore();
}

function drawEngineeringHeader(
  ctx: CanvasRenderingContext2D,
  title: string,
  companyName: string,
  subtitleRight: string,
): void {
  ctx.fillStyle = '#0f172a';
  drawRoundedRect(ctx, 28, 22, PAGE_LOGICAL_W - 56, 68, 8);
  ctx.fill();

  drawTextRtl(ctx, title, 400, 26, PAGE_LOGICAL_W - 446, 36, {
    align: 'right',
    color: '#ffffff',
    font: 'bold 19px Cairo, sans-serif',
  });
  drawTextRtl(
    ctx,
    `${companyName || 'النجار للمعادن'}  —  سعيد النجار  |  01020371402`,
    400,
    58,
    PAGE_LOGICAL_W - 446,
    24,
    {
      align: 'right',
      color: '#cbd5e1',
      font: '600 12px Cairo, sans-serif',
    },
  );
  drawTextRtl(ctx, subtitleRight, 42, 32, 350, 44, {
    align: 'left',
    color: '#e2e8f0',
    font: '11px Cairo, sans-serif',
  });
}

function drawFooter(ctx: CanvasRenderingContext2D, noteText?: string): void {
  const txt =
    noteText || `${THEORETICAL_DISCLAIMER}  |  Al-Naggar Metal Calculator — 01020371402`;
  drawTextRtl(ctx, txt, 28, PAGE_LOGICAL_H - 36, PAGE_LOGICAL_W - 56, 22, {
    align: 'right',
    color: '#64748b',
    font: '10px Cairo, sans-serif',
  });
}

function drawSceneOnBox(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  title: string,
  polys: Polyline2D[],
  dims: DimensionCallout[],
  notes: TextNote2D[],
  options: { placedPieces?: PlacedPiece[]; flipY?: boolean } = {},
): void {
  const { placedPieces = [], flipY = true } = options;

  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.3;
  drawRoundedRect(ctx, box.x, box.y, box.w, box.h, 8);
  ctx.fill();
  ctx.stroke();

  drawTextRtl(ctx, title, box.x + 10, box.y + 8, box.w - 20, 24, {
    align: 'right',
    color: '#0f172a',
    font: 'bold 14px Cairo, sans-serif',
  });

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasPts = false;
  for (const pl of polys) {
    for (const [x, y] of pl.points) {
      hasPts = true;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!hasPts) {
    ctx.restore();
    return;
  }

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const padX = dims.length > 0 ? 78 : 34;
  const padTop = dims.length > 0 ? 74 : 46;
  const padBottom = dims.length > 0 ? 64 : 28;
  const innerW = Math.max(80, box.w - padX * 2);
  const innerH = Math.max(80, box.h - padTop - padBottom);
  const scale = Math.min(innerW / spanX, innerH / spanY);
  const offX = box.x + padX + (innerW - spanX * scale) * 0.5;
  const offY = box.y + padTop + (innerH - spanY * scale) * 0.5;

  const toPx = (pt: Point2D): Point2D => {
    const px = offX + (pt[0] - minX) * scale;
    const py = flipY ? offY + (maxY - pt[1]) * scale : offY + (pt[1] - minY) * scale;
    return [px, py];
  };

  // Clip geometry + notes neatly inside box
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x + 2, box.y + 32, box.w - 4, box.h - 34);
  ctx.clip();

  for (const pl of polys) {
    if (pl.points.length < 2) continue;
    ctx.save();
    if (pl.layer === 'CUT_OUTER' || pl.layer === 'ELEVATION_OUTLINE') {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([]);
    } else if (pl.layer === 'BEND_LINES') {
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([7, 5]);
    } else if (pl.layer === 'CENTERLINES') {
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([12, 4, 2, 4]);
    } else {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.0;
    }

    ctx.beginPath();
    const [sx, sy] = toPx(pl.points[0]);
    ctx.moveTo(sx, sy);
    for (let i = 1; i < pl.points.length; i++) {
      const [px, py] = toPx(pl.points[i]);
      ctx.lineTo(px, py);
    }
    if (pl.closed) ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  for (const piece of placedPieces) {
    const [lx, ly] = toPx([piece.label_x, piece.label_y]);
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(piece.label, lx, ly);
    ctx.restore();
  }

  for (const note of notes) {
    const [nx, ny] = toPx([note.x, note.y]);
    ctx.save();
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 11px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(note.text, nx, ny);
    ctx.restore();
  }

  if (dims.length > 0) {
    const placed = computeNonOverlappingDimLayout(dims, polys, toPx, 6.2, 20);
    for (const pd of placed) {
      const [ax, ay] = pd.a_px;
      const [bx, by] = pd.b_px;
      const [a2x, a2y] = pd.a2_px;
      const [b2x, b2y] = pd.b2_px;

      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 0.9;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(a2x, a2y);
      ctx.moveTo(bx, by);
      ctx.lineTo(b2x, b2y);
      ctx.stroke();

      ctx.strokeStyle = '#b91c1c';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(a2x, a2y);
      ctx.lineTo(b2x, b2y);
      ctx.stroke();

      const midX = (a2x + b2x) * 0.5;
      const midY = (a2y + b2y) * 0.5;
      if (Math.hypot(pd.label_cx - midX, pd.label_cy - midY) > 10) {
        ctx.strokeStyle = '#fca5a5';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(midX, midY);
        ctx.lineTo(pd.label_cx, pd.label_cy);
        ctx.stroke();
      }

      const [rx, ry, rw, rh] = pd.label_rect;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 1.0;
      drawRoundedRect(ctx, rx, ry, rw, rh, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#991b1b';
      ctx.font = 'bold 11px "IBM Plex Mono", Cairo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'ltr';
      ctx.fillText(pd.text, pd.label_cx, pd.label_cy, Math.max(30, rw - 6));
      ctx.restore();
    }
  }

  ctx.restore();
  ctx.restore();
}

function drawTableOnBox(
  ctx: CanvasRenderingContext2D,
  box: { x: number; y: number; w: number; h: number },
  title: string,
  headers: string[],
  rows: string[][],
  colRatios?: number[],
): void {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, box.x, box.y, box.w, box.h, 8);
  ctx.fill();
  ctx.stroke();

  drawTextRtl(ctx, title, box.x + 12, box.y + 8, box.w - 24, 24, {
    align: 'right',
    color: '#0f172a',
    font: 'bold 14px Cairo, sans-serif',
  });

  const numCols = Math.max(1, headers.length);
  const ratios =
    colRatios && colRatios.length === numCols
      ? colRatios
      : Array.from({ length: numCols }, () => 1 / numCols);
  const ratioSum = ratios.reduce((s, r) => s + r, 0) || 1;
  const colWidths = ratios.map((r) => ((box.w - 20) * r) / ratioSum);

  const tx = box.x + 10;
  let ty = box.y + 38;
  const headerH = 26;

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(tx, ty, box.w - 20, headerH);

  // RTL table: column 0 drawn on the right
  let curRight = tx + (box.w - 20);
  for (let c = 0; c < numCols; c++) {
    const cw = colWidths[c];
    curRight -= cw;
    drawTextRtl(ctx, headers[c], curRight, ty, cw, headerH, {
      align: 'center',
      color: '#ffffff',
      font: 'bold 11px Cairo, sans-serif',
    });
  }
  ty += headerH;

  const availH = box.y + box.h - 10 - ty;
  const maxRows = Math.max(1, Math.floor(availH / 22));
  const rowH = Math.min(24, Math.max(18, availH / Math.max(1, Math.min(rows.length, maxRows))));

  for (let r = 0; r < Math.min(rows.length, maxRows); r++) {
    if (r % 2 === 1) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(tx, ty, box.w - 20, rowH);
    }
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(tx, ty + rowH);
    ctx.lineTo(tx + box.w - 20, ty + rowH);
    ctx.stroke();

    let rRight = tx + (box.w - 20);
    for (let c = 0; c < numCols; c++) {
      const cw = colWidths[c];
      rRight -= cw;
      const val = String(rows[r]?.[c] ?? '');
      drawTextRtl(ctx, val, rRight, ty, cw, rowH, {
        align: 'center',
        color: '#0f172a',
        font: '11px Cairo, sans-serif',
      });
    }
    ty += rowH;
  }

  ctx.restore();
}

function appendCanvasToPdf(pdf: jsPDF, canvas: HTMLCanvasElement, isFirstPage: boolean): void {
  if (!isFirstPage) {
    pdf.addPage('a4', 'landscape');
  }
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const imgData = canvas.toDataURL('image/png', 0.96);
  pdf.addImage(imgData, 'PNG', 0, 0, pageW, pageH, undefined, 'FAST');
}

export async function exportFabricationPdf(
  fab: FabricationResult,
  filename: string,
  meta: {
    company_name?: string;
    material_name?: string;
    thickness_mm?: number;
    quantity?: number;
    dim_ref?: string;
  } = {},
): Promise<void> {
  if (!fab.valid) throw new Error(fab.error || 'لا توجد بيانات رسم صالحة للتصدير.');
  if (document.fonts?.ready) await document.fonts.ready;

  const { canvas, ctx } = createOffscreenPage();
  const company = meta.company_name || 'النجار للمعادن';
  const matName = meta.material_name || 'صلب كربوني';
  const tMm = meta.thickness_mm ?? 0;
  const qty = meta.quantity ?? 1;
  const dimRef = meta.dim_ref || 'خارجي OD';

  drawEngineeringHeader(
    ctx,
    `لوحة إفراد وتشغيل: ${fab.title}`,
    company,
    `الخامة: ${matName} | السمك: ${formatCleanNumber(tMm)} مم (${dimRef}) | العدد: ${qty}`,
  );

  drawSceneOnBox(
    ctx,
    { x: 28, y: 102, w: 460, h: 485 },
    'المسقط الهندسي وأبعاد القطعة (مجمع)',
    fab.elevation_lines,
    fab.elevation_dims,
    [],
    { flipY: true },
  );

  drawSceneOnBox(
    ctx,
    { x: 504, y: 102, w: 868, h: 485 },
    'الإفراد الهندسي الحقيقي للقص والثني (1:1 بالمليمتر)',
    fab.flat_patterns,
    fab.flat_dims,
    fab.flat_notes,
    { flipY: true },
  );

  drawTableOnBox(
    ctx,
    { x: 28, y: 600, w: 460, h: 332 },
    'المواصفات والأوزان',
    ['البند', 'القيمة'],
    fab.summary_specs,
    [0.45, 0.55],
  );

  drawTableOnBox(
    ctx,
    { x: 504, y: 600, w: 868, h: 332 },
    'جدول إحداثيات التفصيل والقص (مم)',
    fab.stations_headers,
    fab.stations_rows,
  );

  drawFooter(ctx);

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  appendCanvasToPdf(pdf, canvas, true);
  const outName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  await triggerBlobDownload(pdf.output('arraybuffer'), outName, 'application/pdf');
}

export async function exportBatchPdf(
  layout: BatchLayoutResult,
  filename: string,
  meta: { company_name?: string } = {},
): Promise<void> {
  if (!layout.valid) throw new Error(layout.error || 'لا توجد بيانات دفعة صالحة للتصدير.');
  if (document.fonts?.ready) await document.fonts.ready;

  const company = meta.company_name || 'النجار للمعادن';
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  // Page 1: Packed Batch Overview
  const p1 = createOffscreenPage();
  drawEngineeringHeader(
    p1.ctx,
    `تجميع دفعة الإفراد والقص (Batch Sheet) — ${layout.total_pieces} قطعة`,
    company,
    `المساحة: ${layout.total_surface_area_m2.toFixed(3)} م² | الوزن الإجمالي: ${layout.total_weight_kg.toFixed(2)} كجم`,
  );
  drawSceneOnBox(
    p1.ctx,
    { x: 28, y: 102, w: 1344, h: 520 },
    `لوحة القص المجمعة (${Math.round(layout.total_width_mm)} × ${Math.round(layout.total_height_mm)} مم | فراغ ${Math.round(layout.gap_mm)} مم)`,
    layout.flat_patterns,
    layout.flat_dims,
    [],
    { placedPieces: layout.placed_pieces, flipY: true },
  );
  const batchRows = layout.designs.map((d, idx) => [
    String(idx + 1),
    d.fab.title,
    d.material_name,
    formatCleanNumber(d.thickness_mm),
    String(d.quantity),
    `${(d.fab.surface_area_m2 * d.quantity).toFixed(3)} م²`,
    `${(d.fab.unit_weight_kg * d.quantity).toFixed(2)} كجم`,
  ]);
  drawTableOnBox(
    p1.ctx,
    { x: 28, y: 634, w: 1344, h: 298 },
    'ملخص التصاميم المجمعة في اللوحة',
    ['#', 'التصميم', 'الخامة', 'السمك (مم)', 'العدد', 'المساحة', 'الوزن الإجمالي'],
    batchRows,
    [0.06, 0.34, 0.18, 0.1, 0.08, 0.12, 0.12],
  );
  drawFooter(p1.ctx);
  appendCanvasToPdf(pdf, p1.canvas, true);

  // Subsequent pages: individual details
  for (const d of layout.designs) {
    const page = createOffscreenPage();
    drawEngineeringHeader(
      page.ctx,
      `تفاصيل التصميم: ${d.fab.title}`,
      company,
      `الخامة: ${d.material_name} | السمك: ${formatCleanNumber(d.thickness_mm)} مم (${d.dim_ref}) | العدد: ${d.quantity}`,
    );
    drawSceneOnBox(
      page.ctx,
      { x: 28, y: 102, w: 460, h: 485 },
      'المسقط الهندسي',
      d.fab.elevation_lines,
      d.fab.elevation_dims,
      [],
      { flipY: true },
    );
    drawSceneOnBox(
      page.ctx,
      { x: 504, y: 102, w: 868, h: 485 },
      'الإفراد الهندسي',
      d.fab.flat_patterns,
      d.fab.flat_dims,
      d.fab.flat_notes,
      { flipY: true },
    );
    drawTableOnBox(
      page.ctx,
      { x: 28, y: 600, w: 460, h: 332 },
      'المواصفات والأوزان',
      ['البند', 'القيمة'],
      d.fab.summary_specs,
      [0.45, 0.55],
    );
    drawTableOnBox(
      page.ctx,
      { x: 504, y: 600, w: 868, h: 332 },
      'جدول إحداثيات التفصيل (مم)',
      d.fab.stations_headers,
      d.fab.stations_rows,
    );
    drawFooter(page.ctx);
    appendCanvasToPdf(pdf, page.canvas, false);
  }

  const outName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  await triggerBlobDownload(pdf.output('arraybuffer'), outName, 'application/pdf');
}

export async function exportQuotePdf(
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
): Promise<void> {
  if (document.fonts?.ready) await document.fonts.ready;

  const company = meta.company_name || 'النجار للمعادن';
  const client = meta.client_name || '-';
  const project = meta.project_name || '-';
  const quoteNo = meta.quote_no || 'Q-001';
  const today = new Date().toISOString().slice(0, 10);

  const totalWeight = boqItems.reduce((s, x) => s + x.total_weight_kg, 0);
  const totalPrice = boqItems.reduce((s, x) => s + x.total_price, 0);
  const totalQty = boqItems.reduce((s, x) => s + x.quantity, 0);

  const rowsPerPage = 16;
  const chunks: BoqItem[][] = [];
  for (let i = 0; i < Math.max(1, boqItems.length); i += rowsPerPage) {
    chunks.push(boqItems.slice(i, i + rowsPerPage));
  }

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  chunks.forEach((chunk, pageIdx) => {
    const { canvas, ctx } = createOffscreenPage();
    drawEngineeringHeader(
      ctx,
      `عرض سعر وبيان أوزان خامات — ${company}`,
      company,
      `رقم العرض: ${quoteNo} | التاريخ: ${today} | صفحة ${pageIdx + 1} من ${chunks.length}`,
    );

    // Client info box
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    drawRoundedRect(ctx, 28, 102, PAGE_LOGICAL_W - 56, 48, 8);
    ctx.fill();
    ctx.stroke();

    drawTextRtl(
      ctx,
      `العميل: ${client}    |    المشروع: ${project}${meta.notes ? `    |    ملاحظات: ${meta.notes}` : ''}`,
      42,
      106,
      PAGE_LOGICAL_W - 84,
      40,
      { align: 'right', color: '#0f172a', font: '600 13px Cairo, sans-serif' },
    );

    const startIdx = pageIdx * rowsPerPage;
    const tableRows = chunk.map((it, idx) => [
      String(startIdx + idx + 1),
      it.item_name,
      it.material_name,
      it.dimensions_text,
      formatCleanNumber(it.length_m, 2),
      String(it.quantity),
      formatCleanNumber(it.unit_weight_kg, 2),
      formatCleanNumber(it.total_weight_kg, 2),
      formatCleanNumber(it.unit_price, 2),
      formatCleanNumber(it.total_price, 2),
    ]);

    const isLast = pageIdx === chunks.length - 1;
    const tableH = isLast ? 640 : 760;
    drawTableOnBox(
      ctx,
      { x: 28, y: 162, w: PAGE_LOGICAL_W - 56, h: tableH },
      'بيان بنود المقايسة والتوريد',
      [
        '#',
        'البند / الوصف',
        'المعدن',
        'المقاسات',
        'الطول (م)',
        'العدد',
        'وزن القطعة',
        'الوزن الكلي',
        `سعر القطعة (${currency})`,
        `الإجمالي (${currency})`,
      ],
      tableRows,
      [0.04, 0.21, 0.12, 0.2, 0.06, 0.06, 0.07, 0.08, 0.08, 0.08],
    );

    if (isLast) {
      ctx.fillStyle = '#0f172a';
      drawRoundedRect(ctx, 28, 816, PAGE_LOGICAL_W - 56, 78, 8);
      ctx.fill();
      drawTextRtl(
        ctx,
        `إجمالي الكمية: ${totalQty} قطعة/لوح   |   إجمالي الوزن النظري: ${formatCleanNumber(totalWeight, 2)} كجم (${formatCleanNumber(totalWeight / 1000, 3)} طن)   |   الإجمالي المالي: ${formatCleanNumber(totalPrice, 2)} ${currency}`,
        44,
        826,
        PAGE_LOGICAL_W - 88,
        58,
        { align: 'center', color: '#f5b82e', font: 'bold 17px Cairo, sans-serif' },
      );
    }

    drawFooter(ctx);
    appendCanvasToPdf(pdf, canvas, pageIdx === 0);
  });

  const outName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  await triggerBlobDownload(pdf.output('arraybuffer'), outName, 'application/pdf');
}

import { buildBatchLayout } from '@/src/engine/fabricationEngine';
import { triggerBlobDownload } from '@/src/exporters/downloadHelper';
import type {
  BatchDesignItem,
  BatchLayoutResult,
  FabricationResult,
  Polyline2D,
} from '@/src/types/engineering';

function dxfLayerDef(name: string, color: number, ltype = 'CONTINUOUS'): string[] {
  return [
    '0',
    'LAYER',
    '2',
    name,
    '70',
    '0',
    '62',
    String(color),
    '6',
    ltype,
  ];
}

function dxfText(
  x: number,
  y: number,
  text: string,
  height = 8.0,
  layer = 'INFO_TEXT',
): string[] {
  return [
    '0',
    'TEXT',
    '8',
    layer,
    '10',
    x.toFixed(4),
    '20',
    y.toFixed(4),
    '30',
    '0.0',
    '40',
    height.toFixed(2),
    '1',
    text,
  ];
}

function dxfPolyline(pl: Polyline2D, offsetX = 0.0, offsetY = 0.0): string[] {
  if (!pl.points || pl.points.length < 2) return [];
  const layer = pl.layer || 'CUT_OUTER';
  const lines: string[] = [
    '0',
    'POLYLINE',
    '8',
    layer,
    '66',
    '1',
    '70',
    pl.closed ? '1' : '0',
    '10',
    '0.0',
    '20',
    '0.0',
    '30',
    '0.0',
  ];
  for (const [x, y] of pl.points) {
    lines.push(
      '0',
      'VERTEX',
      '8',
      layer,
      '10',
      (x + offsetX).toFixed(4),
      '20',
      (y + offsetY).toFixed(4),
      '30',
      '0.0',
    );
  }
  lines.push('0', 'SEQEND', '8', layer);
  return lines;
}

function dxfWrapEntities(entities: string[]): string {
  const out: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1009',
    '9',
    '$INSUNITS',
    '70',
    '4',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LTYPE',
    '70',
    '2',
    '0',
    'LTYPE',
    '2',
    'CONTINUOUS',
    '70',
    '0',
    '3',
    'Solid line',
    '72',
    '65',
    '73',
    '0',
    '40',
    '0.0',
    '0',
    'LTYPE',
    '2',
    'DASHED',
    '70',
    '0',
    '3',
    'Dashed __ __',
    '72',
    '65',
    '73',
    '2',
    '40',
    '15.0',
    '49',
    '10.0',
    '49',
    '-5.0',
    '0',
    'ENDTAB',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    '6',
    ...dxfLayerDef('CUT_OUTER', 7, 'CONTINUOUS'),
    ...dxfLayerDef('BEND_LINES', 3, 'DASHED'),
    ...dxfLayerDef('CENTERLINES', 1, 'DASHED'),
    ...dxfLayerDef('ELEVATION_OUTLINE', 5, 'CONTINUOUS'),
    ...dxfLayerDef('PART_LABELS', 6, 'CONTINUOUS'),
    ...dxfLayerDef('INFO_TEXT', 4, 'CONTINUOUS'),
    '0',
    'ENDTAB',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...entities,
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ];
  return out.join('\n') + '\n';
}

export function buildBatchDxf(
  layout: BatchLayoutResult,
  cutOnly = false,
  includeLabels = true,
): string {
  if (!layout.valid) {
    throw new Error(layout.error || 'لا توجد بيانات دفعة صالحة للتصدير.');
  }

  const entities: string[] = [];
  for (const pl of layout.flat_patterns) {
    if (cutOnly && pl.layer !== 'CUT_OUTER') continue;
    entities.push(...dxfPolyline(pl, 0.0, 0.0));
  }

  if (includeLabels && !cutOnly) {
    for (const note of layout.flat_notes) {
      const h = Math.max(8.0, Math.min(24.0, note.height ?? 14.0));
      entities.push(...dxfText(note.x, note.y, note.text, h, 'PART_LABELS'));
    }
  }

  if (!cutOnly) {
    entities.push(
      ...dxfText(
        0.0,
        -25.0,
        `AL-NAGGAR BATCH SHEET | Pieces: ${layout.total_pieces} | Area: ${layout.total_surface_area_m2.toFixed(3)} m2 | Weight: ${layout.total_weight_kg.toFixed(2)} kg | UNITS: mm`,
        12.0,
        'INFO_TEXT',
      ),
    );
  }

  return dxfWrapEntities(entities);
}

export function buildFabricationDxf(
  fab: FabricationResult,
  options: {
    cutOnly?: boolean;
    includeElevation?: boolean;
    quantity?: number;
    gapMm?: number;
    maxSheetWidthMm?: number;
    includeLabels?: boolean;
  } = {},
): string {
  const {
    cutOnly = false,
    includeElevation = false,
    quantity = 1,
    gapMm = 25.0,
    maxSheetWidthMm = 2400.0,
    includeLabels = true,
  } = options;

  if (!fab.valid) {
    throw new Error(fab.error || 'لا توجد بيانات رسم صالحة للتصدير.');
  }

  if (quantity > 1 && !includeElevation) {
    const singleDesign: BatchDesignItem = {
      design_id: 1,
      fab,
      material_name: '',
      density_kg_m3: 7850.0,
      thickness_mm: 2.0,
      quantity,
      dim_ref: 'خارجي OD',
    };
    const layout = buildBatchLayout([singleDesign], gapMm, maxSheetWidthMm);
    return buildBatchDxf(layout, cutOnly, includeLabels);
  }

  const entities: string[] = [];
  for (const pl of fab.flat_patterns) {
    if (cutOnly && pl.layer !== 'CUT_OUTER') continue;
    entities.push(...dxfPolyline(pl, 0.0, 0.0));
  }

  if (!cutOnly) {
    if (includeLabels) {
      for (const note of fab.flat_notes) {
        entities.push(...dxfText(note.x, note.y, note.text, note.height ?? 14.0, 'PART_LABELS'));
      }
    }
    if (includeElevation && fab.elevation_lines.length > 0) {
      const shiftX = fab.blank_width_mm + 180.0;
      for (const pl of fab.elevation_lines) {
        const plCopy: Polyline2D = { ...pl, layer: 'ELEVATION_OUTLINE' };
        entities.push(...dxfPolyline(plCopy, shiftX, 0.0));
      }
    }
    entities.push(
      ...dxfText(
        0.0,
        -25.0,
        `AL-NAGGAR METAL CAD | Area: ${fab.surface_area_m2.toFixed(3)} m2 | Weight: ${fab.total_weight_kg.toFixed(2)} kg | UNITS: mm`,
        12.0,
        'INFO_TEXT',
      ),
    );
  }

  return dxfWrapEntities(entities);
}

export function exportFabricationDxf(
  fab: FabricationResult,
  filename: string,
  options: {
    cutOnly?: boolean;
    includeElevation?: boolean;
    quantity?: number;
    gapMm?: number;
    maxSheetWidthMm?: number;
    includeLabels?: boolean;
  } = {},
): void {
  const dxfContent = buildFabricationDxf(fab, options);
  const finalName = filename.toLowerCase().endsWith('.dxf') ? filename : `${filename}.dxf`;
  triggerBlobDownload(dxfContent, finalName, 'application/dxf');
}

export function exportBatchDxf(
  layout: BatchLayoutResult,
  filename: string,
  cutOnly = false,
  includeLabels = true,
): void {
  const dxfContent = buildBatchDxf(layout, cutOnly, includeLabels);
  const finalName = filename.toLowerCase().endsWith('.dxf') ? filename : `${filename}.dxf`;
  triggerBlobDownload(dxfContent, finalName, 'application/dxf');
}

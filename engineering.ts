export interface MetalSpec {
  id: number;
  name_ar: string;
  name_en: string;
  category: string;
  density_kg_m3: number;
  notes: string;
  is_default: boolean;
  created_at: string;
}

export interface StandardProfile {
  id: number;
  category: string;
  profile_type: string;
  designation: string;
  dims: Record<string, number>;
  kg_per_m: number;
  area_cm2: number;
  source_note: string;
  is_custom: boolean;
}

export interface CustomProfileDef {
  id: number;
  name: string;
  formula_mode: string;
  params: Record<string, number>;
  kg_per_m: number | null;
  area_mm2: number | null;
  notes: string;
  created_at: string;
}

export interface CalculationResult {
  valid: boolean;
  error: string;
  kg_per_m: number;
  kg_per_m2: number;
  unit_weight_kg: number;
  total_weight_kg: number;
  total_weight_tons: number;
  unit_area_m2: number;
  total_area_m2: number;
  section_area_cm2: number;
  volume_dm3: number;
  method_note: string;
}

export interface CalculationHistoryItem {
  id: number;
  title: string;
  category: string;
  material_name: string;
  density: number;
  dimensions_text: string;
  length_m: number;
  quantity: number;
  unit_weight_kg: number;
  total_weight_kg: number;
  total_cost: number;
  details: Record<string, unknown>;
  created_at: string;
}

export interface BoqItem {
  id: number;
  item_name: string;
  material_name: string;
  category: string;
  dimensions_text: string;
  thickness_mm: number;
  length_m: number;
  quantity: number;
  unit_weight_kg: number;
  total_weight_kg: number;
  area_m2: number;
  unit_price: number;
  total_price: number;
  notes: string;
  created_at: string;
}

export interface AppSettings {
  currency: string;
  default_length_unit: string;
  company_name: string;
}

export type Point2D = [number, number];
export type Point3D = [number, number, number];

export interface Polyline2D {
  points: Point2D[];
  closed: boolean;
  layer: 'CUT_OUTER' | 'BEND_LINES' | 'CENTERLINES' | 'ELEVATION_OUTLINE' | string;
  style: 'solid' | 'dashed' | 'center';
}

export interface DimensionCallout {
  p1: Point2D;
  p2: Point2D;
  offset: number;
  text: string;
  manual_offset_px?: number | null;
  manual_slide_px?: number;
}

export interface TextNote2D {
  x: number;
  y: number;
  text: string;
  height?: number;
}

export interface MeshFace3D {
  verts: Point3D[];
  role: 'outer' | 'inner' | 'rim' | 'branch';
}

export interface MeshEdge3D {
  p1: Point3D;
  p2: Point3D;
  role: 'split' | 'weld' | 'centerline';
}

export interface MeshDim3D {
  p1: Point3D;
  p2: Point3D;
  offset_dir: Point3D;
  text: string;
}

export interface Mesh3DData {
  faces: MeshFace3D[];
  edges: MeshEdge3D[];
  dims3d: MeshDim3D[];
  center: Point3D;
  bbox_size: number;
}

export interface FabricationResult {
  valid: boolean;
  error: string;
  shape_kind: string;
  title: string;
  elevation_lines: Polyline2D[];
  elevation_dims: DimensionCallout[];
  flat_patterns: Polyline2D[];
  flat_dims: DimensionCallout[];
  flat_notes: TextNote2D[];
  blank_width_mm: number;
  blank_height_mm: number;
  surface_area_m2: number;
  unit_weight_kg: number;
  total_weight_kg: number;
  total_weight_tons: number;
  summary_specs: [string, string][];
  stations_headers: string[];
  stations_rows: string[][];
  mesh_3d: Mesh3DData | null;
}

export interface BatchDesignItem {
  design_id: number;
  fab: FabricationResult;
  material_name: string;
  density_kg_m3: number;
  thickness_mm: number;
  quantity: number;
  dim_ref: string;
}

export interface PlacedPiece {
  global_index: number;
  design_index: number;
  copy_index: number;
  design_quantity: number;
  label: string;
  origin_x: number;
  origin_y: number;
  width_mm: number;
  height_mm: number;
  label_x: number;
  label_y: number;
  fab: FabricationResult;
}

export interface BatchLayoutResult {
  valid: boolean;
  error: string;
  designs: BatchDesignItem[];
  placed_pieces: PlacedPiece[];
  flat_patterns: Polyline2D[];
  flat_dims: DimensionCallout[];
  flat_notes: TextNote2D[];
  total_width_mm: number;
  total_height_mm: number;
  gap_mm: number;
  total_pieces: number;
  total_surface_area_m2: number;
  total_weight_kg: number;
  total_weight_tons: number;
  title: string;
}

export interface PlacedDimension {
  a_px: Point2D;
  b_px: Point2D;
  a2_px: Point2D;
  b2_px: Point2D;
  label_rect: [number, number, number, number];
  label_cx: number;
  label_cy: number;
  nx: number;
  ny: number;
  ux: number;
  uy: number;
  offset_px: number;
  slide_px: number;
  dim_index: number;
  text: string;
}

export type AppPageId =
  | 'home'
  | 'sheet'
  | 'beam'
  | 'angle'
  | 'box'
  | 'pipe'
  | 'bar'
  | 'other'
  | 'cost'
  | 'boq'
  | 'library'
  | 'history'
  | 'reports'
  | 'settings'
  | 'drafting';

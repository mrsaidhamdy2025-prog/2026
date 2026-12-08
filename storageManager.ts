import { DEFAULT_METALS } from '@/src/data/metalsData';
import { STANDARD_PROFILES } from '@/src/data/profilesData';
import type {
  AppSettings,
  BoqItem,
  CalculationHistoryItem,
  CustomProfileDef,
  MetalSpec,
  StandardProfile,
} from '@/src/types/engineering';

const STORAGE_KEY = 'al_naggar_metal_calc_db_v1';
const SCHEMA_VERSION = 1;

export interface PersistedDatabase {
  schema_version: number;
  catalog_seed_version: string;
  next_ids: {
    materials: number;
    profiles: number;
    custom_defs: number;
    history: number;
    boq: number;
  };
  materials: MetalSpec[];
  standard_profiles: StandardProfile[];
  custom_profile_defs: CustomProfileDef[];
  calculation_history: CalculationHistoryItem[];
  boq_items: BoqItem[];
  settings: AppSettings;
}

function nowIso(): string {
  return new Date().toISOString().slice(0, 19);
}

function createSeededDatabase(): PersistedDatabase {
  const ts = nowIso();
  const materials: MetalSpec[] = DEFAULT_METALS.map((m, idx) => ({
    id: idx + 1,
    name_ar: m.name_ar,
    name_en: m.name_en,
    category: m.category,
    density_kg_m3: m.density_kg_m3,
    notes: m.notes,
    is_default: true,
    created_at: ts,
  }));

  const standard_profiles: StandardProfile[] = STANDARD_PROFILES.map((p, idx) => ({
    id: idx + 1,
    category: p.category,
    profile_type: p.profile_type,
    designation: p.designation,
    dims: { ...p.dims },
    kg_per_m: p.kg_per_m,
    area_cm2: p.area_cm2,
    source_note: p.source_note,
    is_custom: false,
  }));

  return {
    schema_version: SCHEMA_VERSION,
    catalog_seed_version: '2',
    next_ids: {
      materials: materials.length + 1,
      profiles: standard_profiles.length + 1,
      custom_defs: 1,
      history: 1,
      boq: 1,
    },
    materials,
    standard_profiles,
    custom_profile_defs: [],
    calculation_history: [],
    boq_items: [],
    settings: {
      currency: 'ج.م',
      default_length_unit: 'م',
      company_name: 'النجار للمعادن',
    },
  };
}

function safeReadDb(): PersistedDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = createSeededDatabase();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
    if (!parsed || !Array.isArray(parsed.materials) || !Array.isArray(parsed.standard_profiles)) {
      const seeded = createSeededDatabase();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const fallback = createSeededDatabase();
    return {
      schema_version: parsed.schema_version ?? SCHEMA_VERSION,
      catalog_seed_version: parsed.catalog_seed_version ?? '2',
      next_ids: {
        materials: parsed.next_ids?.materials ?? parsed.materials.length + 10,
        profiles: parsed.next_ids?.profiles ?? parsed.standard_profiles.length + 10,
        custom_defs: parsed.next_ids?.custom_defs ?? (parsed.custom_profile_defs?.length ?? 0) + 10,
        history: parsed.next_ids?.history ?? (parsed.calculation_history?.length ?? 0) + 10,
        boq: parsed.next_ids?.boq ?? (parsed.boq_items?.length ?? 0) + 10,
      },
      materials: parsed.materials,
      standard_profiles: parsed.standard_profiles,
      custom_profile_defs: Array.isArray(parsed.custom_profile_defs) ? parsed.custom_profile_defs : [],
      calculation_history: Array.isArray(parsed.calculation_history) ? parsed.calculation_history : [],
      boq_items: Array.isArray(parsed.boq_items) ? parsed.boq_items : [],
      settings: {
        currency: parsed.settings?.currency || fallback.settings.currency,
        default_length_unit: parsed.settings?.default_length_unit || fallback.settings.default_length_unit,
        company_name: parsed.settings?.company_name || fallback.settings.company_name,
      },
    };
  } catch {
    return createSeededDatabase();
  }
}

function saveDb(db: PersistedDatabase): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

export class StorageManager {
  private db: PersistedDatabase;

  constructor() {
    this.db = safeReadDb();
  }

  private commit(): void {
    saveDb(this.db);
  }

  getSchemaVersion(): number {
    return SCHEMA_VERSION;
  }

  // ---- Materials ----
  getMaterials(): MetalSpec[] {
    return [...this.db.materials].sort((a, b) => {
      if (a.is_default !== b.is_default) return a.is_default ? -1 : 1;
      return a.id - b.id;
    });
  }

  addMaterial(params: {
    name_ar: string;
    name_en: string;
    category: string;
    density_kg_m3: number;
    notes?: string;
  }): MetalSpec {
    const cleanName = params.name_ar.trim();
    if (!cleanName) throw new Error('يرجى إدخال اسم المعدن.');
    if (this.db.materials.some((m) => m.name_ar === cleanName)) {
      throw new Error('يوجد معدن مسجل بهذا الاسم بالفعل.');
    }
    const item: MetalSpec = {
      id: this.db.next_ids.materials++,
      name_ar: cleanName,
      name_en: params.name_en.trim(),
      category: params.category.trim() || 'مخصص',
      density_kg_m3: Number(params.density_kg_m3),
      notes: (params.notes ?? '').trim(),
      is_default: false,
      created_at: nowIso(),
    };
    this.db.materials.push(item);
    this.commit();
    return item;
  }

  updateMaterialDensity(materialId: number, densityKgM3: number, notes?: string): void {
    const m = this.db.materials.find((x) => x.id === materialId);
    if (!m) return;
    m.density_kg_m3 = Number(densityKgM3);
    if (notes !== undefined) m.notes = notes.trim();
    this.commit();
  }

  deleteMaterial(materialId: number): void {
    this.db.materials = this.db.materials.filter((m) => m.id !== materialId);
    this.commit();
  }

  // ---- Standard Profiles ----
  getProfiles(category?: string, profileType?: string): StandardProfile[] {
    let res = [...this.db.standard_profiles];
    if (category) res = res.filter((p) => p.category === category);
    if (profileType) res = res.filter((p) => p.profile_type === profileType);
    return res.sort((a, b) => {
      if (a.category !== b.category) return a.category.localeCompare(b.category);
      if (a.profile_type !== b.profile_type) return a.profile_type.localeCompare(b.profile_type);
      return a.kg_per_m - b.kg_per_m;
    });
  }

  addProfile(params: {
    category: string;
    profile_type: string;
    designation: string;
    dims: Record<string, number>;
    kg_per_m: number;
    area_cm2?: number;
    source_note?: string;
  }): StandardProfile {
    const des = params.designation.trim();
    if (!des) throw new Error('يرجى إدخال اسم القطاع.');
    if (this.db.standard_profiles.some((p) => p.designation === des)) {
      throw new Error('تسمية القطاع موجودة بالفعل.');
    }
    const item: StandardProfile = {
      id: this.db.next_ids.profiles++,
      category: params.category.trim(),
      profile_type: params.profile_type.trim() || 'CUSTOM',
      designation: des,
      dims: { ...params.dims },
      kg_per_m: Number(params.kg_per_m),
      area_cm2: Number(params.area_cm2 ?? 0),
      source_note: (params.source_note ?? 'مضاف بواسطة المستخدم').trim(),
      is_custom: true,
    };
    this.db.standard_profiles.push(item);
    this.commit();
    return item;
  }

  deleteProfile(profileId: number): void {
    this.db.standard_profiles = this.db.standard_profiles.filter((p) => p.id !== profileId);
    this.commit();
  }

  exportProfilesJson(): string {
    return JSON.stringify(this.getProfiles(), null, 2);
  }

  importProfilesJson(jsonStr: string): number {
    const data = JSON.parse(jsonStr) as Array<Record<string, unknown>>;
    if (!Array.isArray(data)) throw new Error('صيغة ملف JSON غير صالحة.');
    let count = 0;
    for (const item of data) {
      const designation = String(item.designation ?? '').trim();
      if (!designation) continue;
      const dims =
        typeof item.dims === 'object' && item.dims !== null
          ? (item.dims as Record<string, number>)
          : typeof item.dims_json === 'string'
            ? (JSON.parse(item.dims_json) as Record<string, number>)
            : {};
      const existing = this.db.standard_profiles.find((p) => p.designation === designation);
      const nextObj: StandardProfile = {
        id: existing ? existing.id : this.db.next_ids.profiles++,
        category: String(item.category ?? 'قطاعات خاصة'),
        profile_type: String(item.profile_type ?? 'CUSTOM'),
        designation,
        dims,
        kg_per_m: Number(item.kg_per_m ?? 0),
        area_cm2: Number(item.area_cm2 ?? 0),
        source_note: String(item.source_note ?? 'مستورد'),
        is_custom: true,
      };
      if (existing) {
        Object.assign(existing, nextObj);
      } else {
        this.db.standard_profiles.push(nextObj);
      }
      count++;
    }
    this.commit();
    return count;
  }

  // ---- Custom Profile Defs ----
  getCustomProfileDefs(): CustomProfileDef[] {
    return [...this.db.custom_profile_defs].sort((a, b) => b.id - a.id);
  }

  addCustomProfileDef(params: {
    name: string;
    formula_mode: string;
    params: Record<string, number>;
    kg_per_m?: number | null;
    area_mm2?: number | null;
    notes?: string;
  }): CustomProfileDef {
    const cleanName = params.name.trim();
    if (!cleanName) throw new Error('أدخل اسم القطاع.');
    if (this.db.custom_profile_defs.some((d) => d.name === cleanName)) {
      throw new Error('يوجد قطاع مخصص بهذا الاسم بالفعل.');
    }
    const item: CustomProfileDef = {
      id: this.db.next_ids.custom_defs++,
      name: cleanName,
      formula_mode: params.formula_mode,
      params: { ...params.params },
      kg_per_m: params.kg_per_m ?? null,
      area_mm2: params.area_mm2 ?? null,
      notes: (params.notes ?? '').trim(),
      created_at: nowIso(),
    };
    this.db.custom_profile_defs.push(item);
    this.commit();
    return item;
  }

  deleteCustomProfileDef(defId: number): void {
    this.db.custom_profile_defs = this.db.custom_profile_defs.filter((d) => d.id !== defId);
    this.commit();
  }

  // ---- History ----
  getHistory(search = ''): CalculationHistoryItem[] {
    const q = search.trim().toLowerCase();
    const list = [...this.db.calculation_history].sort((a, b) => b.id - a.id);
    if (!q) return list.slice(0, 500);
    return list.filter(
      (h) =>
        h.title.toLowerCase().includes(q) ||
        h.category.toLowerCase().includes(q) ||
        h.material_name.toLowerCase().includes(q) ||
        h.dimensions_text.toLowerCase().includes(q),
    );
  }

  addHistory(params: {
    title: string;
    category: string;
    material_name: string;
    density: number;
    dimensions_text: string;
    length_m?: number;
    quantity?: number;
    unit_weight_kg: number;
    total_weight_kg: number;
    total_cost?: number;
    details?: Record<string, unknown>;
  }): CalculationHistoryItem {
    const item: CalculationHistoryItem = {
      id: this.db.next_ids.history++,
      title: params.title,
      category: params.category,
      material_name: params.material_name,
      density: Number(params.density),
      dimensions_text: params.dimensions_text,
      length_m: Number(params.length_m ?? 0),
      quantity: Math.max(1, Math.trunc(params.quantity ?? 1)),
      unit_weight_kg: Number(params.unit_weight_kg),
      total_weight_kg: Number(params.total_weight_kg),
      total_cost: Number(params.total_cost ?? 0),
      details: params.details ?? {},
      created_at: nowIso(),
    };
    this.db.calculation_history.push(item);
    this.commit();
    return item;
  }

  deleteHistoryItem(itemId: number): void {
    this.db.calculation_history = this.db.calculation_history.filter((h) => h.id !== itemId);
    this.commit();
  }

  clearHistory(): void {
    this.db.calculation_history = [];
    this.commit();
  }

  // ---- BOQ ----
  getBoqItems(): BoqItem[] {
    return [...this.db.boq_items].sort((a, b) => a.id - b.id);
  }

  addBoqItem(params: {
    item_name: string;
    material_name: string;
    category: string;
    dimensions_text: string;
    thickness_mm?: number;
    length_m?: number;
    quantity?: number;
    unit_weight_kg: number;
    total_weight_kg: number;
    area_m2?: number;
    unit_price?: number;
    total_price?: number;
    notes?: string;
  }): BoqItem {
    const item: BoqItem = {
      id: this.db.next_ids.boq++,
      item_name: params.item_name,
      material_name: params.material_name,
      category: params.category,
      dimensions_text: params.dimensions_text,
      thickness_mm: Number(params.thickness_mm ?? 0),
      length_m: Number(params.length_m ?? 0),
      quantity: Math.max(1, Math.trunc(params.quantity ?? 1)),
      unit_weight_kg: Number(params.unit_weight_kg),
      total_weight_kg: Number(params.total_weight_kg),
      area_m2: Number(params.area_m2 ?? 0),
      unit_price: Number(params.unit_price ?? 0),
      total_price: Number(params.total_price ?? 0),
      notes: params.notes ?? '',
      created_at: nowIso(),
    };
    this.db.boq_items.push(item);
    this.commit();
    return item;
  }

  updateBoqQuantity(boqId: number, quantity: number): void {
    const qty = Math.max(1, Math.trunc(quantity || 1));
    const item = this.db.boq_items.find((x) => x.id === boqId);
    if (!item) return;
    const oldQty = Math.max(1, item.quantity);
    const perPieceArea = item.area_m2 / oldQty;
    item.quantity = qty;
    item.total_weight_kg = Number((item.unit_weight_kg * qty).toFixed(4));
    item.total_price = Number((item.unit_price * qty).toFixed(4));
    item.area_m2 = Number((perPieceArea * qty).toFixed(6));
    this.commit();
  }

  updateBoqUnitPrice(boqId: number, unitPrice: number): void {
    const price = Math.max(0, Number(unitPrice) || 0);
    const item = this.db.boq_items.find((x) => x.id === boqId);
    if (!item) return;
    item.unit_price = price;
    item.total_price = Number((price * Math.max(1, item.quantity)).toFixed(4));
    this.commit();
  }

  deleteBoqItem(boqId: number): void {
    this.db.boq_items = this.db.boq_items.filter((x) => x.id !== boqId);
    this.commit();
  }

  clearBoq(): void {
    this.db.boq_items = [];
    this.commit();
  }

  // ---- Settings & Summary & Backup ----
  getSettings(): AppSettings {
    return { ...this.db.settings };
  }

  getSetting<K extends keyof AppSettings>(key: K): string {
    return this.db.settings[key];
  }

  updateSettings(patch: Partial<AppSettings>): void {
    this.db.settings = {
      ...this.db.settings,
      ...patch,
    };
    this.commit();
  }

  getSummaryCounts(): {
    materials: number;
    profiles: number;
    custom_defs: number;
    boq_items: number;
    history: number;
  } {
    return {
      materials: this.db.materials.length,
      profiles: this.db.standard_profiles.length,
      custom_defs: this.db.custom_profile_defs.length,
      boq_items: this.db.boq_items.length,
      history: this.db.calculation_history.length,
    };
  }

  exportBackupJson(): string {
    return JSON.stringify(this.db, null, 2);
  }

  restoreBackupJson(jsonStr: string): void {
    const parsed = JSON.parse(jsonStr) as Partial<PersistedDatabase>;
    if (!parsed || !Array.isArray(parsed.materials) || !Array.isArray(parsed.standard_profiles)) {
      throw new Error('ملف النسخة الاحتياطية غير صالح أو لا يخص قاعدة بيانات البرنامج.');
    }
    const fallback = createSeededDatabase();
    this.db = {
      schema_version: parsed.schema_version ?? SCHEMA_VERSION,
      catalog_seed_version: parsed.catalog_seed_version ?? '2',
      next_ids: {
        materials: parsed.next_ids?.materials ?? parsed.materials.length + 10,
        profiles: parsed.next_ids?.profiles ?? parsed.standard_profiles.length + 10,
        custom_defs: parsed.next_ids?.custom_defs ?? (parsed.custom_profile_defs?.length ?? 0) + 10,
        history: parsed.next_ids?.history ?? (parsed.calculation_history?.length ?? 0) + 10,
        boq: parsed.next_ids?.boq ?? (parsed.boq_items?.length ?? 0) + 10,
      },
      materials: parsed.materials,
      standard_profiles: parsed.standard_profiles,
      custom_profile_defs: Array.isArray(parsed.custom_profile_defs) ? parsed.custom_profile_defs : [],
      calculation_history: Array.isArray(parsed.calculation_history) ? parsed.calculation_history : [],
      boq_items: Array.isArray(parsed.boq_items) ? parsed.boq_items : [],
      settings: {
        currency: parsed.settings?.currency || fallback.settings.currency,
        default_length_unit: parsed.settings?.default_length_unit || fallback.settings.default_length_unit,
        company_name: parsed.settings?.company_name || fallback.settings.company_name,
      },
    };
    this.commit();
  }
}

export const dbManager = new StorageManager();

export interface DefaultMetalSeed {
  name_ar: string;
  name_en: string;
  category: string;
  density_kg_m3: number;
  notes: string;
}

export const DEFAULT_METALS: DefaultMetalSeed[] = [
  {
    name_ar: 'حديد أسود (كربوني)',
    name_en: 'Carbon Steel',
    category: 'حديد وصلب',
    density_kg_m3: 7850.0,
    notes: 'الكثافة القياسية للصلب الكربوني 7.85 جم/سم³ (EN / ASTM)',
  },
  {
    name_ar: 'حديد مدرفل على الساخن (HR)',
    name_en: 'Hot Rolled Steel',
    category: 'حديد وصلب',
    density_kg_m3: 7850.0,
    notes: 'صلب إنشائي وألواح مدرفلة على الساخن 7.85 جم/سم³',
  },
  {
    name_ar: 'حديد مدرفل على البارد (CR)',
    name_en: 'Cold Rolled Steel',
    category: 'حديد وصلب',
    density_kg_m3: 7870.0,
    notes: 'صلب منخفض الكربون مدرفل على البارد ~7.87 جم/سم³',
  },
  {
    name_ar: 'صاج مجلفن',
    name_en: 'Galvanized Steel',
    category: 'حديد مجلفن',
    density_kg_m3: 7850.0,
    notes: 'قلب صلب 7850 كجم/م³ (تضاف طبقة الزنك الفعلية حسب الجلفنة ~100-275 جم/م²)',
  },
  {
    name_ar: 'استانلس ستيل 201',
    name_en: 'Stainless Steel 201',
    category: 'استانلس ستيل',
    density_kg_m3: 7800.0,
    notes: 'فولاذ مقاوم للصدأ أوستنيتي منخفض النيكل 7.80 جم/سم³',
  },
  {
    name_ar: 'استانلس ستيل 304',
    name_en: 'Stainless Steel 304',
    category: 'استانلس ستيل',
    density_kg_m3: 7930.0,
    notes: 'استانلس 304 القياسي (18/8) بكثافة 7.93 جم/سم³',
  },
  {
    name_ar: 'استانلس ستيل 316',
    name_en: 'Stainless Steel 316',
    category: 'استانلس ستيل',
    density_kg_m3: 7980.0,
    notes: 'استانلس بحري مقاوم للأحماض بالموليبدنوم 7.98 جم/سم³',
  },
  {
    name_ar: 'ألومنيوم نقي تجاري (1050 / 1100)',
    name_en: 'Aluminum 1050 / 1100',
    category: 'ألومنيوم',
    density_kg_m3: 2710.0,
    notes: 'ألواح وشرائح ألومنيوم نقي 2.71 جم/سم³',
  },
  {
    name_ar: 'ألومنيوم قطاعات (6061 / 6063)',
    name_en: 'Aluminum 6061 / 6063',
    category: 'ألومنيوم',
    density_kg_m3: 2700.0,
    notes: 'سبيكة البروفيلات والعلب والمواسير 2.70 جم/سم³',
  },
  {
    name_ar: 'ألومنيوم بحري (5052 / 5083)',
    name_en: 'Aluminum 5052 / 5083',
    category: 'ألومنيوم',
    density_kg_m3: 2680.0,
    notes: 'سبيكة ماغنسيوم عالية المقاومة 2.68 جم/سم³',
  },
  {
    name_ar: 'نحاس أحمر',
    name_en: 'Copper',
    category: 'نحاس',
    density_kg_m3: 8960.0,
    notes: 'نحاس نقي للتوصيلات والألواح والمواسير 8.96 جم/سم³',
  },
  {
    name_ar: 'نحاس أصفر (برونز / براس)',
    name_en: 'Brass',
    category: 'نحاس',
    density_kg_m3: 8500.0,
    notes: 'سبيكة نحاس وزنك (C36000 / C26000) ~8.50 جم/سم³',
  },
];

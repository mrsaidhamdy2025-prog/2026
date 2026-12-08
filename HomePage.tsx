import React from 'react';
import {
  Banknote,
  BookOpen,
  Box,
  Circle,
  ClipboardList,
  Compass,
  CornerDownRight,
  FileSpreadsheet,
  History,
  Layers,
  Minus,
  Settings,
  Shapes,
  Wrench,
} from 'lucide-react';
import { BrandHeroCard } from '@/src/components/BrandEmblem';
import { KpiCard } from '@/src/components/NumericInputs';
import { THEORETICAL_DISCLAIMER, formatCleanNumber } from '@/src/engine/calculator';
import { dbManager } from '@/src/storage/storageManager';
import type { AppPageId } from '@/src/types/engineering';

export interface HomePageProps {
  onNavigate: (page: AppPageId) => void;
  refreshKey: number;
}

const LAUNCH_CARDS: Array<{
  page: AppPageId;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  highlight?: boolean;
}> = [
  {
    page: 'sheet',
    title: 'الألواح والصاج والبقلاوة',
    desc: 'وزن اللوح + مقاسات قياسية + تفريد تقطيع الألواح',
    icon: Layers,
  },
  {
    page: 'drafting',
    title: 'استوديو المساليب والإفراد CAD',
    desc: 'مخروط، مسلوب لامركزي، مربع-لدائري، كوع، مشترك، ماسورة مائلة 2D/3D + DXF/PDF',
    icon: Compass,
    highlight: true,
  },
  {
    page: 'beam',
    title: 'الكمرات والمجاري القياسية',
    desc: 'IPE · IPN · HEA · HEB · UPN وأبعاد مخصصة',
    icon: Wrench,
  },
  {
    page: 'angle',
    title: 'الزوايا المتساوية وغير المتساوية',
    desc: 'حساب دقيق مع خصم التداخل والكتالوج القياسي',
    icon: CornerDownRight,
  },
  {
    page: 'box',
    title: 'العلب المربعة والمستطيلة',
    desc: 'علب مغلقة ومفتوحة وكتالوج SHS / RHS',
    icon: Box,
  },
  {
    page: 'pipe',
    title: 'المواسير والأنابيب',
    desc: 'قطر خارجي/داخلي/سمك متزامن ومواسير حتى 48 بوصة',
    icon: Circle,
  },
  {
    page: 'bar',
    title: 'الخوص والأسياخ المصمتة',
    desc: 'فلات بار · دائري · مربع · سداسي · شرائح',
    icon: Minus,
  },
  {
    page: 'other',
    title: 'قطاعات T و Z و C ومخصصة',
    desc: 'تعريف قطاعات خاصة وحفظ معادلاتها دائماً',
    icon: Shapes,
  },
  {
    page: 'cost',
    title: 'التسعير والتكلفة التجارية',
    desc: 'تسعير بالكيلو/الطن/المتر/القطعة + الهالك والربح',
    icon: Banknote,
  },
  {
    page: 'boq',
    title: 'كشف الخامات والمقايسة (BOQ)',
    desc: 'إدارة البنود وتعديل الكميات والأسعار مباشرة',
    icon: ClipboardList,
  },
  {
    page: 'reports',
    title: 'التقارير وعروض الأسعار',
    desc: 'تصدير Excel بمعادلات وPDF عربي والنسخ السريع',
    icon: FileSpreadsheet,
  },
  {
    page: 'library',
    title: 'مكتبة المعادن والقطاعات',
    desc: 'تعديل الكثافات وإضافة قطاعات واستيراد/تصدير JSON',
    icon: BookOpen,
  },
  {
    page: 'history',
    title: 'سجل الحسابات المحفوظة',
    desc: 'مراجعة والبحث في جميع العمليات الهندسية السابقة',
    icon: History,
  },
  {
    page: 'settings',
    title: 'الإعدادات والنسخ الاحتياطي',
    desc: 'اسم الشركة · العملة · حفظ واسترجاع قاعدة البيانات',
    icon: Settings,
  },
];

export const HomePage: React.FC<HomePageProps> = ({ onNavigate, refreshKey }) => {
  void refreshKey;
  const counts = dbManager.getSummaryCounts();
  const settings = dbManager.getSettings();
  const boqItems = dbManager.getBoqItems();
  const boqWeight = boqItems.reduce((s, x) => s + x.total_weight_kg, 0);

  return (
    <div className="space-y-5">
      <BrandHeroCard companyName={settings.company_name} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="المعادن والسبائك" value={`${counts.materials}`} subtext="كثافات معتمدة وقابلة للتعديل" accent="sky" />
        <KpiCard label="القطاعات القياسية" value={`${counts.profiles}`} subtext="جداول قياسية + مخصصة" accent="slate" />
        <KpiCard
          label="بنود المقايسة (BOQ)"
          value={`${counts.boq_items}`}
          subtext={`الوزن: ${formatCleanNumber(boqWeight, 1)} كجم`}
          accent="amber"
        />
        <KpiCard label="سجل العمليات" value={`${counts.history}`} subtext="عمليات محفوظة محلياً" accent="emerald" />
      </div>

      <section className="space-y-3">
        <h3 className="text-sm md:text-base font-bold text-slate-200">الوصول السريع للأقسام والأدوات</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {LAUNCH_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.page}
                type="button"
                onClick={() => onNavigate(card.page)}
                className={`text-right rounded-xl border p-4 transition flex items-start gap-3.5 min-h-[84px] active:scale-[0.99] ${
                  card.highlight
                    ? 'border-amber-500/50 bg-gradient-to-l from-amber-500/15 via-slate-900 to-slate-900 hover:border-amber-400'
                    : 'border-slate-700/80 bg-slate-900/75 hover:border-amber-400/60 hover:bg-slate-800/80'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                    card.highlight
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'bg-slate-800 text-sky-300 border border-slate-700'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-100 leading-snug">{card.title}</div>
                  <div className="text-xs text-slate-400 mt-1 leading-relaxed">{card.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="rounded-lg border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-400">
        {THEORETICAL_DISCLAIMER}
      </div>
    </div>
  );
};

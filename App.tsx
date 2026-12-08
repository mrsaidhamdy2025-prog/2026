import React, { useCallback, useRef, useState } from 'react';
import {
  Banknote,
  BookOpen,
  Box,
  Circle,
  ClipboardList,
  Compass,
  CornerDownRight,
  Download,
  FileSpreadsheet,
  History,
  Home,
  Layers,
  Menu,
  Minus,
  Settings,
  Shapes,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { BrandEmblem, SidebarBrandCard } from '@/src/components/BrandEmblem';
import {
  ConfirmModal,
  ToastContainer,
  type ConfirmDialogState,
  type ToastMessage,
} from '@/src/components/FeedbackUi';
import { useOnlineStatus, usePWAInstall } from '@/src/hooks/usePWAInstall';
import {
  AngleCalculatorPage,
  BarCalculatorPage,
  BeamCalculatorPage,
  BoxCalculatorPage,
  OtherProfileCalculatorPage,
  PipeCalculatorPage,
  SheetCalculatorPage,
  type CostTransferPayload,
} from '@/src/pages/CalculatorsPages';
import { DraftingStudioPage } from '@/src/pages/DraftingStudioPage';
import { HomePage } from '@/src/pages/HomePage';
import {
  BoqPage,
  CostCalculatorPage,
  HistoryPage,
  LibraryPage,
  ReportsPage,
  SettingsPage,
} from '@/src/pages/ManagementPages';
import { dbManager } from '@/src/storage/storageManager';
import type { AppPageId } from '@/src/types/engineering';

interface NavEntry {
  id: AppPageId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'main' | 'calculators' | 'manage';
}

const NAV_ITEMS: NavEntry[] = [
  { id: 'home', label: 'الرئيسية ولوحة التحكم', shortLabel: 'الرئيسية', icon: Home, group: 'main' },
  {
    id: 'drafting',
    label: 'استوديو المساليب CAD',
    shortLabel: 'المساليب',
    icon: Compass,
    group: 'main',
  },
  { id: 'sheet', label: 'الألواح والصاج والبقلاوة', shortLabel: 'الصاج', icon: Layers, group: 'calculators' },
  { id: 'beam', label: 'الكمرات والمجاري', shortLabel: 'الكمرات', icon: Wrench, group: 'calculators' },
  { id: 'angle', label: 'الزوايا القياسية', shortLabel: 'الزوايا', icon: CornerDownRight, group: 'calculators' },
  { id: 'box', label: 'العلب المربعة والمستطيلة', shortLabel: 'العلب', icon: Box, group: 'calculators' },
  { id: 'pipe', label: 'المواسير والأنابيب', shortLabel: 'المواسير', icon: Circle, group: 'calculators' },
  { id: 'bar', label: 'الخوص والأسياخ المصمتة', shortLabel: 'الأسياخ', icon: Minus, group: 'calculators' },
  { id: 'other', label: 'قطاعات T و Z و C ومخصصة', shortLabel: 'قطاعات أخرى', icon: Shapes, group: 'calculators' },
  { id: 'cost', label: 'التسعير والتكلفة التجارية', shortLabel: 'التسعير', icon: Banknote, group: 'manage' },
  { id: 'boq', label: 'المقايسة وكشف الخامات', shortLabel: 'المقايسة', icon: ClipboardList, group: 'manage' },
  { id: 'reports', label: 'التقارير وعروض الأسعار', shortLabel: 'التقارير', icon: FileSpreadsheet, group: 'manage' },
  { id: 'library', label: 'مكتبة المعادن والقطاعات', shortLabel: 'المكتبة', icon: BookOpen, group: 'manage' },
  { id: 'history', label: 'سجل الحسابات', shortLabel: 'السجل', icon: History, group: 'manage' },
  { id: 'settings', label: 'الإعدادات والنسخ الاحتياطي', shortLabel: 'الإعدادات', icon: Settings, group: 'manage' },
];

export default function App() {
  const [activePage, setActivePage] = useState<AppPageId>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [costTransfer, setCostTransfer] = useState<CostTransferPayload | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [installBannerDismissed, setInstallBannerDismissed] = useState(false);
  const toastIdRef = useRef(1);

  const isOnline = useOnlineStatus();
  const { canInstall, isInstalled, triggerInstall } = usePWAInstall();

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const handleDbChanged = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const navigate = useCallback((page: AppPageId) => {
    setActivePage(page);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenCostCalculator = useCallback((payload: CostTransferPayload) => {
    setCostTransfer(payload);
    setActivePage('cost');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleConfirm = useCallback((cfg: Omit<ConfirmDialogState, 'open'>) => {
    setConfirmState({ ...cfg, open: true });
  }, []);

  const handleTriggerInstall = async () => {
    const outcome = await triggerInstall();
    if (outcome === 'accepted') {
      notify('success', 'تم تثبيت تطبيق النجار للمعادن بنجاح.');
    }
  };

  const settings = dbManager.getSettings();
  const counts = dbManager.getSummaryCounts();
  const activeNav = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  const renderSidebarNav = (onPick: (id: AppPageId) => void) => (
    <nav className="space-y-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activePage === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onPick(item.id)}
            className={`w-full min-h-[44px] px-3 rounded-lg flex items-center justify-between gap-2 text-right transition ${
              isActive
                ? 'bg-amber-500/20 border border-amber-500/50 text-amber-300 font-bold'
                : 'border border-transparent text-slate-300 hover:bg-slate-800/80 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
              <span className="text-xs md:text-sm truncate">{item.label}</span>
            </div>
            {item.id === 'boq' && counts.boq_items > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[11px] font-bold shrink-0">
                {counts.boq_items}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div dir="rtl" className="min-h-screen bg-[#0b111d] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Persistent RTL Sidebar (on Right side) */}
      <aside className="hidden lg:flex lg:w-[272px] lg:shrink-0 lg:flex-col border-l border-slate-800 bg-[#0e1525] p-3.5 gap-3 sticky top-0 h-screen overflow-y-auto">
        <SidebarBrandCard companyName={settings.company_name} />
        {renderSidebarNav(navigate)}
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 border-b border-slate-800 bg-[#0e1525]/95 px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="فتح قائمة الأقسام"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-100"
          >
            <Menu className="w-5 h-5" />
          </button>
          <BrandEmblem size={30} className="shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-amber-400 truncate">النجار للمعادن</div>
            <div className="text-[11px] text-slate-300 truncate">{activeNav.shortLabel}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isOnline && (
            <span className="px-2 py-1 rounded border border-amber-500/50 bg-amber-500/15 text-[11px] text-amber-300 flex items-center gap-1">
              <WifiOff className="w-3.5 h-3.5" />
              <span>أوفلاين</span>
            </span>
          )}
          {canInstall && (
            <button
              type="button"
              onClick={handleTriggerInstall}
              className="min-h-[38px] px-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تثبيت</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Slide-Over RTL Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[82%] max-w-[310px] h-full bg-[#0e1525] border-l border-slate-700 p-4 overflow-y-auto space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <span className="text-sm font-extrabold text-amber-400">جميع الأقسام (15)</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="إغلاق القائمة"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <SidebarBrandCard companyName={settings.company_name} />
            {renderSidebarNav(navigate)}
          </div>
          <button
            type="button"
            aria-label="إغلاق الخلفية"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-slate-950/75"
          />
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-6 pb-24 lg:pb-8">
        <div className="max-w-7xl mx-auto space-y-4">
          {canInstall && !installBannerDismissed && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs md:text-sm text-amber-200 font-medium">
                يمكنك تثبيت التطبيق على شاشة هاتفك والعمل به بدون إنترنت في أي وقت.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTriggerInstall}
                  className="min-h-[38px] px-3 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
                >
                  تثبيت الآن
                </button>
                <button
                  type="button"
                  onClick={() => setInstallBannerDismissed(true)}
                  className="min-h-[38px] px-2 text-xs text-slate-300"
                >
                  إخفاء
                </button>
              </div>
            </div>
          )}

          {activePage === 'home' && <HomePage onNavigate={navigate} refreshKey={refreshKey} />}
          {activePage === 'sheet' && (
            <SheetCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onOpenCostCalculator={handleOpenCostCalculator}
            />
          )}
          {activePage === 'beam' && (
            <BeamCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onOpenCostCalculator={handleOpenCostCalculator}
            />
          )}
          {activePage === 'angle' && (
            <AngleCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onOpenCostCalculator={handleOpenCostCalculator}
            />
          )}
          {activePage === 'box' && (
            <BoxCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onOpenCostCalculator={handleOpenCostCalculator}
            />
          )}
          {activePage === 'pipe' && (
            <PipeCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onOpenCostCalculator={handleOpenCostCalculator}
            />
          )}
          {activePage === 'bar' && (
            <BarCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onOpenCostCalculator={handleOpenCostCalculator}
            />
          )}
          {activePage === 'other' && (
            <OtherProfileCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onOpenCostCalculator={handleOpenCostCalculator}
            />
          )}
          {activePage === 'drafting' && (
            <DraftingStudioPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
            />
          )}
          {activePage === 'cost' && (
            <CostCalculatorPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onConfirm={handleConfirm}
              transferPayload={costTransfer}
            />
          )}
          {activePage === 'boq' && (
            <BoqPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onConfirm={handleConfirm}
              onNavigate={navigate}
            />
          )}
          {activePage === 'library' && (
            <LibraryPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onConfirm={handleConfirm}
            />
          )}
          {activePage === 'history' && (
            <HistoryPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onConfirm={handleConfirm}
            />
          )}
          {activePage === 'reports' && (
            <ReportsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onConfirm={handleConfirm}
            />
          )}
          {activePage === 'settings' && (
            <SettingsPage
              refreshKey={refreshKey}
              onNotify={notify}
              onDbChanged={handleDbChanged}
              onConfirm={handleConfirm}
              canInstallPwa={canInstall}
              isPwaInstalled={isInstalled}
              onTriggerPwaInstall={handleTriggerInstall}
            />
          )}
        </div>
      </main>

      {/* Mobile Thumb-Zone Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 border-t border-slate-800 bg-[#0e1525]/95 px-2 grid grid-cols-5 items-center">
        {[
          { id: 'home' as const, label: 'الرئيسية', icon: Home },
          { id: 'sheet' as const, label: 'الصاج', icon: Layers },
          { id: 'drafting' as const, label: 'المساليب', icon: Compass },
          { id: 'boq' as const, label: 'المقايسة', icon: ClipboardList },
        ].map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition ${
                active ? 'text-amber-400 font-bold' : 'text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-slate-300"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[11px] whitespace-nowrap">الأقسام</span>
        </button>
      </nav>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      <ConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
    </div>
  );
}

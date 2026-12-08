import React from 'react';

export const BrandEmblem: React.FC<{ size?: number; className?: string }> = ({
  size = 48,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="شعار النجار لحاسبة المعادن"
  >
    <defs>
      <linearGradient id="naggarBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0f2544" />
        <stop offset="100%" stopColor="#163259" />
      </linearGradient>
      <linearGradient id="naggarGold" x1="16" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#fde047" />
        <stop offset="100%" stopColor="#eab308" />
      </linearGradient>
    </defs>
    <polygon
      points="32,3 57,17 57,47 32,61 7,47 7,17"
      fill="url(#naggarBg)"
      stroke="#d4a017"
      strokeWidth="2.5"
    />
    {/* Precision I-Beam Cross-Section */}
    <path
      d="M20 18 H44 V24 H35.5 V40 H44 V46 H20 V40 H28.5 V24 H20 Z"
      fill="url(#naggarGold)"
    />
    <line x1="14" y1="32" x2="21" y2="32" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" />
    <line x1="43" y1="32" x2="50" y2="32" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const BrandHeroCard: React.FC<{ companyName?: string }> = ({
  companyName = 'النجار للمعادن',
}) => (
  <div className="rounded-xl border border-slate-700/80 bg-gradient-to-l from-[#0f172a] via-[#132238] to-[#0f172a] p-4 md:p-5 shadow-lg">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3.5">
        <BrandEmblem size={56} className="shrink-0" />
        <div className="min-w-0">
          <h2 className="text-lg md:text-2xl font-extrabold text-amber-400 tracking-tight">
            النجار لحاسبة المعادن
          </h2>
          <p className="text-xs md:text-sm text-slate-300 mt-0.5">
            {companyName} · حسابات القطاعات والأوزان والتكلفة وإفرادات الصاج CAD 2D/3D
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:items-end gap-1 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-700/60 w-full sm:w-auto">
        <div className="text-xs text-slate-300 font-semibold">
          إعداد وتنفيذ: <span className="text-white">سعيد النجار</span>
        </div>
        <div className="text-sm font-mono font-bold text-amber-300 dir-ltr tabular-nums">
          01020371402
        </div>
      </div>
    </div>
  </div>
);

export const SidebarBrandCard: React.FC<{ companyName?: string }> = ({
  companyName = 'النجار للمعادن',
}) => (
  <div className="rounded-xl border border-slate-700/80 bg-[#0d1729] p-3.5">
    <div className="flex items-center gap-3">
      <BrandEmblem size={42} className="shrink-0" />
      <div className="min-w-0">
        <div className="text-sm font-extrabold text-amber-400 truncate">النجار لحاسبة المعادن</div>
        <div className="text-[11px] text-slate-400 truncate">{companyName}</div>
      </div>
    </div>
    <div className="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-300">
      <span>سعيد النجار</span>
      <span className="font-mono text-amber-300 dir-ltr tabular-nums">01020371402</span>
    </div>
  </div>
);

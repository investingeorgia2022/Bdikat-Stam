import React from 'react';
import {
  Coins,
  CreditCard,
  Database,
  FolderArchive,
  Microscope,
  Moon,
  Settings,
  Sun,
  User,
} from 'lucide-react';
import type {
  ArbitratorModel,
  Language,
  Profile,
  ThemeMode,
  WorkspaceTab,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  lang: Language;
  onChangeLang: (lang: Language) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  profile: Profile;
  onOpenAuth: () => void;
  opencvReady: boolean;
  onnxLoaded: boolean;
  arbitratorConfigured: boolean;
  arbitratorModel: ArbitratorModel;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  lang,
  onChangeLang,
  theme,
  onToggleTheme,
  profile,
  onOpenAuth,
  opencvReady,
  onnxLoaded,
  arbitratorConfigured,
  arbitratorModel,
}) => {
  const t = TRANSLATIONS[lang];

  const tabs: {
    id: WorkspaceTab;
    label: string;
    mobileLabel: string;
    Icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'studio', label: t.nav.studio, mobileLabel: t.nav.studio, Icon: Microscope },
    {
      id: 'vault',
      label: t.nav.vault,
      mobileLabel: lang === 'ka' ? 'საცავი' : t.nav.vault,
      Icon: FolderArchive,
    },
    {
      id: 'dataset',
      label: t.nav.dataset,
      mobileLabel: lang === 'en' || lang === 'ka' ? 'Dataset' : t.nav.dataset,
      Icon: Database,
    },
    { id: 'billing', label: t.nav.billing, mobileLabel: t.nav.billing, Icon: CreditCard },
    {
      id: 'settings',
      label: t.nav.settings,
      mobileLabel: lang === 'ka' ? 'მორგება' : t.nav.settings,
      Icon: Settings,
    },
  ];

  const isUnlimited =
    profile.plan_tier === 'sofer_pro' || profile.plan_tier === 'machon_enterprise';

  return (
    <header className="sticky top-0 z-40 w-full max-w-full surface-glass no-print">
      <div className="h-14 px-2.5 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
        {/* Brand Zone */}
        <button
          type="button"
          onClick={() => onSelectTab('studio')}
          className="flex items-center gap-2 min-w-0 shrink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF6A] rounded-md"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect
              x="2"
              y="2"
              width="28"
              height="28"
              rx="6"
              className="fill-[#9A7132]/12 dark:fill-[#D4AF6A]/12 stroke-[#9A7132] dark:stroke-[#D4AF6A]"
              strokeWidth="1.25"
            />
            <path
              d="M10 10.5H22M12.5 10.5V21.5M19.5 10.5V18.5C19.5 20.2 18.2 21.5 16.5 21.5H14.5"
              className="stroke-[#9A7132] dark:stroke-[#E8C98A]"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle cx="19.5" cy="7.5" r="1.2" className="fill-[#9A7132] dark:fill-[#D4AF6A]" />
            <circle cx="16" cy="7" r="1.2" className="fill-[#9A7132] dark:fill-[#D4AF6A]" />
            <circle cx="12.5" cy="7.5" r="1.2" className="fill-[#9A7132] dark:fill-[#D4AF6A]" />
          </svg>
          <span className="text-[13px] sm:text-[15px] font-semibold tracking-tight text-[#1C1917] dark:text-[#F8F5EE] truncate">
            {t.brand}
          </span>
        </button>

        {/* Center Navigation Links (Tablet & Desktop) */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-1.5 min-w-0 overflow-x-auto">
          {tabs.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`relative flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs lg:text-[13px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-[#9A7132] dark:text-[#E8C98A] bg-[#9A7132]/10 dark:bg-[#D4AF6A]/12'
                    : 'text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-3 shrink-0">
          {/* Quiet unboxed real-time engine readiness indicator (desktop xl+) */}
          <div className="hidden xl:flex items-center gap-2 text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8] pr-2 border-r border-black/10 dark:border-white/10 whitespace-nowrap">
            <span className={opencvReady ? 'text-emerald-600 dark:text-emerald-400' : ''}>
              CV:{opencvReady ? 'WASM' : 'TS'}
            </span>
            <span aria-hidden="true">·</span>
            <span className={onnxLoaded ? 'text-emerald-600 dark:text-emerald-400' : ''}>
              ONNX:{onnxLoaded ? 'Ready' : 'Geom'}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                arbitratorConfigured
                  ? 'text-cyan-700 dark:text-cyan-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            >
              {arbitratorModel === 'gemini-4-neon' ? 'G4 Neon' : 'G4 Hydro'}
            </span>
          </div>

          {/* Credits / Plan */}
          <button
            type="button"
            onClick={() => onSelectTab('billing')}
            className="hidden sm:inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-md border border-[#9A7132]/25 dark:border-[#D4AF6A]/25 bg-[#9A7132]/8 dark:bg-[#D4AF6A]/10 text-xs font-medium text-[#9A7132] dark:text-[#E8C98A] hover:border-[#9A7132]/50 dark:hover:border-[#D4AF6A]/50 transition-colors whitespace-nowrap"
          >
            <Coins className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono-tabular">
              {isUnlimited
                ? `${t.topbar.unlimited} · ${profile.credits_balance}`
                : `${profile.credits_balance} ${t.topbar.credits}`}
            </span>
          </button>

          {/* Language Segmented Selector */}
          <div className="flex items-center rounded-md border border-black/10 dark:border-white/10 p-0.5 bg-black/5 dark:bg-white/5 shrink-0">
            {(['ka', 'he', 'en'] as Language[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onChangeLang(code)}
                className={`px-1.5 sm:px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  lang === code
                    ? 'bg-[#FFFDF8] dark:bg-[#1E2638] text-[#1C1917] dark:text-[#E8C98A] shadow-xs'
                    : 'text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                }`}
              >
                {code === 'ka' ? 'ქარ' : code === 'he' ? 'עב' : 'EN'}
              </button>
            ))}
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle Obsidian / Parchment Theme"
            className="p-1.5 rounded-md border border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#9A7132] dark:hover:text-[#E8C98A] transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Profile / Auth Button */}
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-2.5 py-1 rounded-md border border-black/10 dark:border-white/10 hover:border-[#9A7132]/40 dark:hover:border-[#D4AF6A]/40 transition-colors whitespace-nowrap shrink-0"
          >
            <span className="w-5 h-5 rounded-full bg-[#9A7132]/20 dark:bg-[#D4AF6A]/20 text-[#9A7132] dark:text-[#E8C98A] flex items-center justify-center text-[11px] font-semibold shrink-0">
              {profile.full_name?.charAt(0) || <User className="w-3 h-3" />}
            </span>
            <span className="hidden lg:inline text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] max-w-[120px] truncate">
              {profile.full_name}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Compact Navigation Row — 5-column fit guarantees zero edge clipping at 360px */}
      <nav
        aria-label="Mobile workspace navigation"
        className="grid md:hidden grid-cols-5 gap-1 border-t border-black/5 dark:border-white/5 px-1.5 sm:px-3 py-1 max-w-full"
      >
        {tabs.map(({ id, mobileLabel, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 py-1 sm:py-1.5 text-[10px] sm:text-xs font-medium rounded-md min-w-0 transition-colors ${
                active
                  ? 'text-[#9A7132] dark:text-[#E8C98A] bg-[#9A7132]/12 dark:bg-[#D4AF6A]/14'
                  : 'text-[#57534E] dark:text-[#94A3B8]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="max-w-full truncate leading-tight">{mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
};

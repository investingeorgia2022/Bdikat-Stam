import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { Language, VaultVerdict } from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';

interface StatusBadgeProps {
  verdict: VaultVerdict;
  lang: Language;
  showHebrew?: boolean;
  compact?: boolean;
}

const VERDICT_STYLES: Record<
  VaultVerdict,
  { color: string; bg: string; border: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  mehadrin: {
    color: 'text-emerald-700 dark:text-emerald-400',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/30',
    Icon: CheckCircle2,
  },
  provisional_clean: {
    color: 'text-sky-800 dark:text-sky-300',
    bg: 'bg-sky-500/10',
    border: 'border-sky-500/35',
    Icon: Eye,
  },
  bdieved: {
    color: 'text-teal-700 dark:text-teal-400',
    bg: 'bg-teal-500/10',
    border: 'border-teal-500/30',
    Icon: ShieldCheck,
  },
  needs_repair: {
    color: 'text-amber-700 dark:text-amber-400',
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/30',
    Icon: AlertTriangle,
  },
  rabbi_review: {
    color: 'text-violet-700 dark:text-violet-400',
    bg: 'bg-violet-500/10',
    border: 'border-violet-500/30',
    Icon: Scale,
  },
  pasul: {
    color: 'text-red-700 dark:text-red-400',
    bg: 'bg-red-500/10',
    border: 'border-red-500/30',
    Icon: XCircle,
  },
  pending: {
    color: 'text-stone-600 dark:text-slate-400',
    bg: 'bg-stone-500/10 dark:bg-slate-500/10',
    border: 'border-stone-400/30 dark:border-slate-600/40',
    Icon: Clock,
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  verdict,
  lang,
  showHebrew = true,
  compact = false,
}) => {
  const meta = VERDICT_STYLES[verdict];
  const Icon = meta.Icon;
  const copy = TRANSLATIONS[lang].verdicts[verdict];

  return (
    <span
      className={`inline-flex flex-wrap items-center gap-1 border rounded-md font-medium max-w-full leading-tight ${meta.bg} ${meta.border} ${meta.color} ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span className="break-words">{copy.label}</span>
      {showHebrew && lang !== 'he' && (
        <span dir="rtl" className="font-stam text-sm leading-none opacity-90 shrink-0">
          {copy.hebrew}
        </span>
      )}
    </span>
  );
};

export const SacredNameBadge: React.FC<{ word?: string }> = ({ word }) => (
  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 sacred-lock-glow max-w-full">
    <ShieldAlert className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
    <span dir="rtl" className="font-stam text-sm leading-none truncate">
      שם קודש{word ? ` · ${word}` : ''}
    </span>
  </span>
);

export const ArbitratorBadge: React.FC<{
  model: string;
  source: 'gemini_live' | 'offline_preview';
}> = ({ model, source }) => (
  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium text-cyan-700 dark:text-cyan-300 arbitrator-shimmer max-w-full">
    <Sparkles className="w-3.5 h-3.5 shrink-0" />
    <span className="truncate">
      {source === 'gemini_live' ? 'AI Verified' : 'Preview'} · {model.replace('gemini-4-', 'G4 ')}
    </span>
  </span>
);

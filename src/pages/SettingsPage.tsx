import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  Database,
  Loader2,
  Settings as SettingsIcon,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  ArbitratorMode,
  ArbitratorModel,
  EngineSettings,
  Language,
  Profile,
  ScriptStyle,
  UserRole,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';
import { isSupabaseConfigured } from '../services/repository';
import type { OnnxRuntimeState } from '../engine/onnxScreener';
import type { ArbitratorTestResult } from '../engine/arbitratorClient';

interface SettingsPageProps {
  lang: Language;
  profile: Profile;
  onSaveProfile: (profile: Profile) => Promise<void>;
  settings: EngineSettings;
  onChangeSettings: (next: EngineSettings) => void;
  onnxState: OnnxRuntimeState;
  onLoadOnnxFile: (file: File) => Promise<void>;
  onUnloadOnnx: () => void;
  arbitratorConfigured: boolean;
  onTestArbitratorConnection: (model: ArbitratorModel) => Promise<ArbitratorTestResult>;
}

const SCHEMA_SUMMARY_SQL = `-- Full production DDL & RLS policies are located in /database/schema.sql
-- Tables: profiles, subscriptions, transactions, stam_vault_items,
--         inspections, letter_anomalies, physical_checks, active_learning_samples
-- Run /database/schema.sql inside Supabase SQL Editor and set VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY.`;

export const SettingsPage: React.FC<SettingsPageProps> = ({
  lang,
  profile,
  onSaveProfile,
  settings,
  onChangeSettings,
  onnxState,
  onLoadOnnxFile,
  onUnloadOnnx,
  arbitratorConfigured,
  onTestArbitratorConnection,
}) => {
  const t = TRANSLATIONS[lang];

  const [fullName, setFullName] = useState(profile.full_name);
  const [role, setRole] = useState<UserRole>(profile.role);
  const [licenseId, setLicenseId] = useState(profile.sofer_license_id);
  const [defaultScript, setDefaultScript] = useState<ScriptStyle>(profile.default_script);
  const [savedFlag, setSavedFlag] = useState(false);
  const [onnxLoading, setOnnxLoading] = useState(false);
  const [onnxError, setOnnxError] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState<ArbitratorTestResult | null>(null);

  const handleTestConnection = async () => {
    setTestingConn(true);
    setTestResult(null);
    try {
      const res = await onTestArbitratorConnection(settings.arbitratorModel);
      setTestResult(res);
    } finally {
      setTestingConn(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProfile({
      ...profile,
      full_name: fullName.trim() || profile.full_name,
      role,
      sofer_license_id: licenseId.trim(),
      default_script: defaultScript,
    });
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 2000);
  };

  const handleOnnxUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOnnxLoading(true);
    setOnnxError(null);
    try {
      await onLoadOnnxFile(file);
    } catch (err: unknown) {
      setOnnxError(err instanceof Error ? err.message : 'Failed to initialize ONNX model.');
    } finally {
      setOnnxLoading(false);
      e.target.value = '';
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SCHEMA_SUMMARY_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-3 sm:px-4 lg:px-8 py-5 sm:py-6 space-y-6 min-w-0">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-2.5">
          <SettingsIcon className="w-5 h-5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
          <span className="break-words">{t.settings.title}</span>
        </h1>
        <p className="text-xs sm:text-sm text-[#57534E] dark:text-[#94A3B8] mt-1 break-words">
          {t.settings.subtitle}
        </p>
      </div>

      {/* 1. Sofer Profile & License Stamp */}
      <form onSubmit={handleProfileSubmit} className="p-5 rounded-xl surface-panel space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
          <UserCheck className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A]" />
          <span>{t.settings.profileSection}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
              {t.settings.fullName}
            </label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-[#1C1917] dark:text-[#F8F5EE]"
            />
          </div>
          <div>
            <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
              {t.settings.soferLicense}
            </label>
            <input
              value={licenseId}
              onChange={(e) => setLicenseId(e.target.value)}
              className="w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE]"
            />
          </div>
          <div>
            <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
              {t.settings.role}
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full rounded-md border border-black/15 dark:border-white/15 bg-[#F7F3EA] dark:bg-[#0D111A] px-3 py-2 text-[#1C1917] dark:text-[#F8F5EE]"
            >
              <option value="private_owner">Private Owner</option>
              <option value="sofer">Sofer STAM / Magiah</option>
              <option value="machon_admin">Synagogue / Machon Admin</option>
            </select>
          </div>
          <div>
            <label className="block text-[#57534E] dark:text-[#94A3B8] mb-1">
              {t.settings.defaultScript}
            </label>
            <select
              value={defaultScript}
              onChange={(e) => setDefaultScript(e.target.value as ScriptStyle)}
              className="w-full rounded-md border border-black/15 dark:border-white/15 bg-[#F7F3EA] dark:bg-[#0D111A] px-3 py-2 text-[#1C1917] dark:text-[#F8F5EE]"
            >
              <option value="beis_yosef">בית יוסף (Beis Yosef)</option>
              <option value="arizal">האריז&quot;ל (Arizal)</option>
              <option value="vellish">וועליש (Vellish)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          {savedFlag && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" /> Saved
            </span>
          )}
          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold hover:opacity-90"
          >
            {t.settings.saveProfile}
          </button>
        </div>
      </form>

      {/* 2. Stage 4 Gemini 4 Vision Arbitrator Config */}
      <div className="p-4 sm:p-5 rounded-xl surface-panel space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
            <Sparkles className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <span>{t.settings.arbitratorSection}</span>
          </div>
          <span className="text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
            Server Proxy: {arbitratorConfigured ? 'Configured' : 'Check Settings > Secrets'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="block text-[#57534E] dark:text-[#94A3B8]">
              {t.settings.arbitratorModel}
            </label>
            <div className="space-y-2">
              {(
                [
                  {
                    id: 'gemini-4-hydrogen',
                    title: 'gemini-4-hydrogen (Default)',
                    desc: 'Optimal speed, ultra-low cost (< $0.005/scan), calibrated blind glyph reads.',
                  },
                  {
                    id: 'gemini-4-neon',
                    title: 'gemini-4-neon (Antique / Complex)',
                    desc: 'Maximum reasoning depth for faded antique manuscripts (requires billing-enabled key in Secrets).',
                  },
                ] as { id: ArbitratorModel; title: string; desc: string }[]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeSettings({ ...settings, arbitratorModel: m.id })}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    settings.arbitratorModel === m.id
                      ? 'border-cyan-500/60 bg-cyan-500/10'
                      : 'border-black/10 dark:border-white/10'
                  }`}
                >
                  <div className="font-mono-tabular font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                    {m.title}
                  </div>
                  <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-0.5">
                    {m.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#57534E] dark:text-[#94A3B8]">
              {t.settings.arbitratorMode}
            </label>
            <div className="space-y-2">
              {(
                [
                  {
                    id: 'live',
                    title: 'Live Server-Side Gemini 4 Proxy (/api/arbitrator)',
                    desc: 'Routes isolated 384×192 crops securely through the Express backend using server credentials.',
                  },
                  {
                    id: 'preview',
                    title: 'Offline Heuristic Preview',
                    desc: 'Demonstrates full Stage 4 UX locally without making external API calls.',
                  },
                ] as { id: ArbitratorMode; title: string; desc: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onChangeSettings({ ...settings, arbitratorMode: mode.id })}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    settings.arbitratorMode === mode.id
                      ? 'border-[#D4AF6A] bg-[#D4AF6A]/10'
                      : 'border-black/10 dark:border-white/10'
                  }`}
                >
                  <div className="font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                    {mode.title}
                  </div>
                  <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-0.5">
                    {mode.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 1-Click Server-Side Gemini 4 Proxy Connection Check */}
        <div className="p-3.5 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs min-w-0">
              <div className="font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                {lang === 'he'
                  ? 'בדיקת חיבור לשרת Gemini 4 (/api/arbitrator)'
                  : lang === 'en'
                    ? 'Server-Side Gemini 4 Connection Check'
                    : 'Live Gemini 4 სერვერული კავშირის შემოწმება'}
              </div>
              <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-0.5">
                {arbitratorConfigured
                  ? lang === 'he'
                    ? 'מפתח השרת (GEMINI_API_KEY) מוגדר באופן מאובטח בסביבת השרת.'
                    : lang === 'en'
                      ? 'Server GEMINI_API_KEY secret is configured securely on the Express backend.'
                      : 'სერვერის GEMINI_API_KEY უსაფრთხოდ არის კონფიგურირებული (server_env).'
                  : lang === 'he'
                    ? 'הגדר GEMINI_API_KEY תחת AI Studio Settings > Secrets כדי להפעיל הגהה חיה.'
                    : lang === 'en'
                      ? 'Set GEMINI_API_KEY in AI Studio Settings > Secrets to enable Live Gemini 4 Vision audits.'
                      : 'Live Gemini 4 აუდიტის გასააქტიურებლად დაამატეთ GEMINI_API_KEY პანელში Settings > Secrets.'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testingConn}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 text-xs font-semibold hover:bg-cyan-500/20 disabled:opacity-60 shrink-0"
            >
              {testingConn ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Activity className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {testingConn
                  ? lang === 'he'
                    ? 'בודק חיבור...'
                    : lang === 'en'
                      ? 'Testing...'
                      : 'მოწმდება...'
                  : lang === 'he'
                    ? 'בדוק חיבור (Test Gemini 4)'
                    : lang === 'en'
                      ? 'Test Connection (Gemini 4)'
                      : 'კავშირის შემოწმება (Test Gemini 4)'}
              </span>
            </button>
          </div>

          {testResult && (
            <div
              className={`flex items-start gap-2 p-2.5 rounded-md border text-[11px] leading-relaxed ${
                testResult.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              {testResult.ok ? (
                <Check className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              )}
              <span className="break-words">{testResult.message}</span>
            </div>
          )}
        </div>
      </div>

      {/* 3. Stage 3 Local ONNX Runtime Web Loader */}
      <div className="p-4 sm:p-5 rounded-xl surface-panel space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
            <Cpu className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <span>{t.settings.onnxSection}</span>
          </div>
          <span className="text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
            Input: [1, 1, 64, 64] float32 · 28 classes
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
          <div className="text-xs min-w-0">
            <div className="font-semibold text-[#1C1917] dark:text-[#F8F5EE] break-words">
              {onnxState.loaded ? `${t.settings.onnxLoaded}: ${onnxState.modelName}` : t.settings.onnxFallback}
            </div>
            <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-0.5 break-words">
              {onnxState.loaded
                ? 'Running real local WASM inference via onnxruntime-web ($0 cloud cost).'
                : 'Load your retrained .onnx file exported from Dataset Lab to enable neural local screening.'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onnxState.loaded && (
              <button
                type="button"
                onClick={onUnloadOnnx}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-red-500/35 text-xs text-red-600 dark:text-red-400"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
                <span>{t.settings.unloadOnnx}</span>
              </button>
            )}
            <label
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-[#9A7132]/40 dark:border-[#D4AF6A]/40 text-xs font-medium text-[#9A7132] dark:text-[#E8C98A] hover:bg-[#D4AF6A]/10 cursor-pointer ${
                onnxLoading ? 'opacity-60 pointer-events-none' : ''
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>{onnxLoading ? 'Loading...' : t.settings.uploadOnnx}</span>
              <input
                type="file"
                accept=".onnx"
                onChange={handleOnnxUpload}
                disabled={onnxLoading}
                className="sr-only"
              />
            </label>
          </div>
        </div>
        {onnxError && <div className="text-xs text-red-600 dark:text-red-400">{onnxError}</div>}
      </div>

      {/* 4. Database Mode & Supabase PostgreSQL Blueprint */}
      <div className="p-4 sm:p-5 rounded-xl surface-panel space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
            <Database className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <span>{t.settings.dbSection}</span>
          </div>
          <span className="text-[11px] font-mono-tabular text-emerald-600 dark:text-emerald-400">
            Active: {isSupabaseConfigured() ? 'Supabase PostgreSQL' : 'IndexedDB Instant Preview'}
          </span>
        </div>

        <pre className="p-3 rounded-lg bg-black/5 dark:bg-[#090C12] border border-black/10 dark:border-white/10 text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8] overflow-x-auto max-w-full">
          {SCHEMA_SUMMARY_SQL}
        </pre>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleCopySql}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-black/12 dark:border-white/12 text-xs text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/50"
          >
            {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedSql ? t.settings.sqlCopied : t.settings.copySql}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Database,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ArbitratorMode,
  ArbitratorModel,
  ChildTestStatus,
  DefectTag,
  Language,
  LetterAnomaly,
  ScriptStyle,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';
import { STAM_CLASSES } from '../halacha/canonicalTexts';
import { ArbitratorBadge, SacredNameBadge, StatusBadge } from './StatusBadge';
import { evaluateSingleLetterBlind } from '../engine/arbitratorClient';

interface ChildTestModalProps {
  anomaly: LetterAnomaly;
  lang: Language;
  scriptStyle: ScriptStyle;
  arbitratorModel: ArbitratorModel;
  arbitratorMode: ArbitratorMode;
  defaultSaveActiveLearning: boolean;
  onClose: () => void;
  onUpdateAnomaly: (updated: LetterAnomaly) => void;
  onSaveActiveLearningSample: (params: {
    verifiedChar: string;
    defectTag: DefectTag;
    binary64B64: string;
    colorCropB64: string;
  }) => Promise<void>;
}

export const ChildTestModal: React.FC<ChildTestModalProps> = ({
  anomaly,
  lang,
  scriptStyle,
  arbitratorModel,
  arbitratorMode,
  defaultSaveActiveLearning,
  onClose,
  onUpdateAnomaly,
  onSaveActiveLearningSample,
}) => {
  const t = TRANSLATIONS[lang];
  const [cropView, setCropView] = useState<'original' | 'binary' | 'skeleton'>('original');
  const [childStatus, setChildStatus] = useState<ChildTestStatus>(anomaly.child_test_status);
  const [verifiedChar, setVerifiedChar] = useState<string>(
    anomaly.arbitrator_verdict_json?.identified_letter &&
      STAM_CLASSES.includes(anomaly.arbitrator_verdict_json.identified_letter)
      ? anomaly.arbitrator_verdict_json.identified_letter
      : anomaly.expected_char || anomaly.detected_char || 'א'
  );
  const [defectTag, setDefectTag] = useState<DefectTag>(
    anomaly.anomaly_type === 'body_dibuk'
      ? 'DIBUK'
      : anomaly.anomaly_type === 'tagin_contact'
        ? 'TAGIN_ONLY'
        : anomaly.anomaly_type === 'hefsek_crack'
          ? 'DAMAGED'
          : 'CLEAN'
  );
  const [saveToDataset, setSaveToDataset] = useState(defaultSaveActiveLearning);
  const [runningArbitrator, setRunningArbitrator] = useState(false);
  const [arbitratorError, setArbitratorError] = useState<string | null>(null);
  const [arbitratorBusy, setArbitratorBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const verdict = anomaly.arbitrator_verdict_json;
  const isSmallCrop = Math.max(anomaly.bbox_json.w, anomaly.bbox_json.h) < 64;
  const isLowConf = anomaly.local_confidence < 0.5;

  const activeImageSrc =
    cropView === 'original'
      ? anomaly.color_crop_b64
      : cropView === 'binary'
        ? anomaly.binary_64_b64
        : anomaly.skeleton_crop_b64;

  const hasValidComposite = Boolean(
    anomaly.composite_384_b64 && anomaly.composite_384_b64.startsWith('data:image/')
  );

  const handleRunBlindArbitrator = async (forceMode?: ArbitratorMode) => {
    const modeToUse = forceMode || arbitratorMode;
    if (modeToUse === 'live' && !hasValidComposite) {
      setArbitratorError(
        lang === 'ka'
          ? 'იზოლირებული 384×192 ფრაგმენტი მიუწვდომელია. ხელახლა ჩატვირთეთ პერგამენტი ან გამოიყენეთ Offline Preview.'
          : lang === 'he'
            ? 'חיתוך מבודד 384×192 אינו זמין. טען מחדש את הקלף או השתמש ב-Offline Preview.'
            : 'Isolated 384×192 blind composite crop is unavailable. Reload the parchment image or use Offline Preview.'
      );
      return;
    }

    setRunningArbitrator(true);
    setArbitratorError(null);
    setArbitratorBusy(false);
    try {
      const { verdict: fresh, error, serviceBusy } = await evaluateSingleLetterBlind(
        anomaly,
        scriptStyle,
        arbitratorModel,
        modeToUse
      );
      if (error) {
        setArbitratorError(error);
        setArbitratorBusy(Boolean(serviceBusy));
        return;
      }
      if (fresh) {
        const blindChar = fresh.identified_letter?.trim();
        const validBlindChar =
          blindChar && (/[\u05D0-\u05EA]/.test(blindChar) || blindChar === 'DAMAGED' || blindChar === '?')
            ? blindChar
            : anomaly.detected_char;
        const mappedSeverity =
          fresh.halachic_assessment === 'kosher'
            ? 'mehadrin'
            : fresh.halachic_assessment === 'bdieved'
              ? 'bdieved'
              : fresh.halachic_assessment === 'needs_repair'
                ? 'needs_repair'
                : fresh.halachic_assessment === 'rabbi_review'
                  ? 'rabbi_review'
                  : 'pasul';
        const blockAutoPasul =
          anomaly.is_sacred_name ||
          fresh.confidence < 0.5 ||
          (fresh.source === 'offline_preview' &&
            (isLowConf || isSmallCrop || Boolean(anomaly.is_advisory)));
        const safeSeverity =
          anomaly.is_sacred_name
            ? 'rabbi_review'
            : mappedSeverity === 'pasul' && blockAutoPasul
              ? 'rabbi_review'
              : mappedSeverity;
        const confirmedCleanByArbitrator =
          !anomaly.is_sacred_name &&
          fresh.halachic_assessment === 'kosher' &&
          !fresh.visible_crack_or_break &&
          !fresh.internal_self_touch &&
          fresh.resemblance_risk !== 'high' &&
          (!anomaly.expected_char || validBlindChar === anomaly.expected_char);
        onUpdateAnomaly({
          ...anomaly,
          detected_char: fresh.source === 'gemini_live' ? validBlindChar : anomaly.detected_char,
          second_char: fresh.second_resemblance ?? anomaly.second_char,
          arbitrator_verdict_json: fresh,
          severity: safeSeverity,
          is_advisory:
            fresh.source === 'gemini_live' &&
            fresh.confidence >= 0.5 &&
            (safeSeverity === 'pasul' || safeSeverity === 'rabbi_review' || safeSeverity === 'needs_repair')
              ? false
              : anomaly.is_advisory,
          resolved: confirmedCleanByArbitrator ? true : anomaly.resolved,
        });
        if (STAM_CLASSES.includes(fresh.identified_letter)) {
          setVerifiedChar(fresh.identified_letter);
        }
      }
    } catch (err: unknown) {
      setArbitratorError(
        err instanceof Error ? err.message : 'Unexpected error while calling Blind Arbitrator.'
      );
    } finally {
      setRunningArbitrator(false);
    }
  };

  const handleConfirm = async () => {
    setSaving(true);
    try {
      const nextSeverity =
        childStatus === 'passed'
          ? 'bdieved'
          : childStatus === 'failed'
            ? anomaly.is_sacred_name
              ? 'rabbi_review'
              : 'pasul'
            : childStatus === 'rabbi_review'
              ? 'rabbi_review'
              : (isLowConf || isSmallCrop) &&
                  !anomaly.arbitrator_verdict_json &&
                  anomaly.severity === 'pasul'
                ? 'rabbi_review'
                : anomaly.severity;

      onUpdateAnomaly({
        ...anomaly,
        child_test_status: childStatus,
        severity: nextSeverity,
        is_advisory:
          childStatus === 'failed' || childStatus === 'rabbi_review'
            ? false
            : anomaly.is_advisory,
        detected_char: verifiedChar === 'DAMAGED' ? anomaly.detected_char : verifiedChar,
        resolved: childStatus === 'passed',
      });

      if (saveToDataset && anomaly.binary_64_b64 && anomaly.color_crop_b64) {
        await onSaveActiveLearningSample({
          verifiedChar: defectTag === 'DAMAGED' ? 'DAMAGED' : verifiedChar,
          defectTag,
          binary64B64: anomaly.binary_64_b64,
          colorCropB64: anomaly.color_crop_b64,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-4xl max-h-[85dvh] sm:max-h-[90dvh] flex flex-col rounded-xl surface-panel shadow-2xl overflow-hidden">
        {/* Sticky Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-5 py-3 sm:py-4 border-b border-[#9A7132]/20 dark:border-[#D4AF6A]/18">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <h2 className="text-sm sm:text-lg font-semibold text-[#1C1917] dark:text-[#F8F5EE] leading-snug">
                {t.childTest.title}
              </h2>
              <StatusBadge verdict={anomaly.severity} lang={lang} compact />
              {anomaly.is_sacred_name && <SacredNameBadge word={anomaly.sacred_name_word} />}
            </div>
            <p className="text-xs text-[#57534E] dark:text-[#94A3B8] mt-1 break-words">
              {t.childTest.subtitle} · Line {anomaly.line_index + 1} · #{anomaly.letter_index + 1}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8] shrink-0"
            aria-label={t.childTest.close}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body (Banners + 2-Column Content) */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4">
        {/* Critical Halachic Protection Banners */}
        {(anomaly.is_sacred_name || anomaly.kesidran_irreparable) && (
          <div className="space-y-2.5">
            {anomaly.is_sacred_name && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-indigo-500/12 border sacred-lock-glow text-xs">
                <ShieldAlert className="w-4 h-4 text-[#9A7132] dark:text-[#E8C98A] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-indigo-800 dark:text-indigo-200 leading-snug break-words">
                    {t.studio.sacredLockTitle}
                  </div>
                  <p className="text-indigo-700/90 dark:text-indigo-200/80 mt-1 leading-relaxed break-words">
                    {anomaly.kesidran_reason_ka}
                  </p>
                </div>
              </div>
            )}

            {anomaly.kesidran_irreparable && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-500/12 border border-red-500/35 text-xs">
                <AlertOctagon className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-red-700 dark:text-red-300 leading-snug break-words">
                    {t.studio.kesidranAlertTitle}
                  </div>
                  <p className="text-red-700/90 dark:text-red-200/85 mt-1 leading-relaxed break-words">
                    {anomaly.kesidran_reason_ka}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main 2-Column Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          {/* Left Column: Isolated Blind Glyph Viewport */}
          <div className="lg:col-span-5 flex flex-col gap-3 min-w-0">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10">
              {(
                [
                  { id: 'original', label: t.childTest.originalCrop },
                  { id: 'binary', label: t.childTest.binaryMask },
                  { id: 'skeleton', label: t.childTest.skeletonView },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCropView(tab.id)}
                  className={`min-w-0 px-1.5 py-1.5 text-[11px] font-medium rounded text-center leading-tight truncate transition-colors ${
                    cropView === tab.id
                      ? 'bg-[#FFFDF8] dark:bg-[#1B2335] text-[#9A7132] dark:text-[#E8C98A] shadow-xs'
                      : 'text-[#57534E] dark:text-[#94A3B8]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Pure White Masked Isolation Frame */}
            <div className="relative h-48 sm:h-56 lg:h-auto lg:aspect-square rounded-lg border border-[#9A7132]/25 dark:border-[#D4AF6A]/25 bg-white flex items-center justify-center overflow-hidden p-3 sm:p-4">
              {activeImageSrc ? (
                <img
                  src={activeImageSrc}
                  alt="Isolated STAM glyph"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                  style={{ imageRendering: cropView === 'binary' ? 'pixelated' : 'auto' }}
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 text-center px-3">
                  <span dir="rtl" className="font-stam text-7xl text-black/80 leading-none">
                    {anomaly.detected_char}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    <span>
                      {lang === 'ka'
                        ? 'გამოსახულების ფრაგმენტი მიუწვდომელია'
                        : lang === 'he'
                          ? 'תמונת חיתוך אינה זמינה'
                          : 'Crop image unavailable'}
                    </span>
                  </span>
                </div>
              )}
              <div className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/75 text-[#E8C98A] text-[10px] font-mono-tabular">
                {anomaly.bbox_json.w}×{anomaly.bbox_json.h}px
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-[#57534E] dark:text-[#94A3B8]">
              {t.childTest.isolatedNotice}
            </p>

            {/* Interactive Child Test Verdict Controls */}
            <div className="grid grid-cols-1 gap-2 pt-1">
              <button
                onClick={() => setChildStatus('passed')}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-md border text-xs font-medium transition-colors ${
                  childStatus === 'passed'
                    ? 'bg-emerald-500/20 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                    : 'border-black/10 dark:border-white/10 text-[#1C1917] dark:text-[#F8F5EE] hover:border-emerald-500/50'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>{t.childTest.passChild}</span>
              </button>
              <button
                onClick={() => setChildStatus('failed')}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-md border text-xs font-medium transition-colors ${
                  childStatus === 'failed'
                    ? 'bg-red-500/20 border-red-500 text-red-700 dark:text-red-300'
                    : 'border-black/10 dark:border-white/10 text-[#1C1917] dark:text-[#F8F5EE] hover:border-red-500/50'
                }`}
              >
                <XCircle className="w-4 h-4 text-red-500" />
                <span>{t.childTest.failChild}</span>
              </button>
              <button
                onClick={() => setChildStatus('rabbi_review')}
                className={`flex items-center justify-center gap-2 px-3 py-2 rounded-md border text-xs font-medium transition-colors ${
                  childStatus === 'rabbi_review'
                    ? 'bg-violet-500/20 border-violet-500 text-violet-700 dark:text-violet-300'
                    : 'border-black/10 dark:border-white/10 text-[#1C1917] dark:text-[#F8F5EE] hover:border-violet-500/50'
                }`}
              >
                <Scale className="w-4 h-4 text-violet-500" />
                <span>{t.childTest.referRabbi}</span>
              </button>
            </div>
          </div>

          {/* Right Column: Local Screening + Blind Gemini 4 Arbitrator + Active Learning */}
          <div className="lg:col-span-7 flex flex-col gap-4 min-w-0">
            {/* Stage 3 Local Screening Readout */}
            <div className="p-3.5 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#57534E] dark:text-[#94A3B8] mb-2">
                <span>{t.childTest.localScreening}</span>
                <span className="font-mono-tabular">
                  Top-1: {(anomaly.local_confidence * 100).toFixed(1)}%
                  {anomaly.second_char
                    ? ` · Top-2 (${anomaly.second_char}): ${((anomaly.second_prob || 0) * 100).toFixed(1)}%`
                    : ''}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <div>
                  <span className="text-[#57534E] dark:text-[#94A3B8]">Expected: </span>
                  <span dir="rtl" className="font-stam text-xl font-bold text-[#1C1917] dark:text-[#F8F5EE]">
                    {anomaly.expected_char}
                  </span>
                </div>
                <span className="opacity-30">|</span>
                <div>
                  <span className="text-[#57534E] dark:text-[#94A3B8]">Local Top-1: </span>
                  <span dir="rtl" className="font-stam text-xl font-bold text-[#9A7132] dark:text-[#E8C98A]">
                    {anomaly.detected_char}
                  </span>
                </div>
                <span className="opacity-30">|</span>
                <span className="text-[#1C1917] dark:text-[#F8F5EE] font-medium break-words">
                  {t.anomalies[anomaly.anomaly_type].title}
                </span>
                {(isLowConf || isSmallCrop || anomaly.is_advisory) &&
                  !verdict &&
                  anomaly.child_test_status === 'pending' && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                      {lang === 'ka'
                        ? `${isLowConf ? '<50%' : ''}${isLowConf && isSmallCrop ? ' · ' : ''}${isSmallCrop ? '<64px' : ''} · გადამოწმება (בדיקה מקרוב)`
                        : lang === 'he'
                          ? `${isLowConf ? '<50%' : ''}${isLowConf && isSmallCrop ? ' · ' : ''}${isSmallCrop ? '<64px' : ''} · בדיקה מקרוב`
                          : `${isLowConf ? '<50%' : ''}${isLowConf && isSmallCrop ? ' · ' : ''}${isSmallCrop ? '<64px' : ''} · Manual Verify`}
                    </span>
                  )}
              </div>
            </div>

            {/* Stage 4 Blind Gemini 4 Vision Arbitrator Result */}
            <div className="p-3.5 sm:p-4 rounded-lg border border-cyan-500/30 bg-cyan-500/[0.04] min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                  <span className="text-xs font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                    {t.childTest.blindArbitrator}
                  </span>
                  {verdict && <ArbitratorBadge model={verdict.model_used} source={verdict.source} />}
                </div>
                <button
                  onClick={() => handleRunBlindArbitrator()}
                  disabled={runningArbitrator}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-cyan-500/40 text-xs font-medium text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/10 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${runningArbitrator ? 'animate-spin' : ''}`} />
                  <span>{t.childTest.reRunArbitrator}</span>
                </button>
              </div>

              {arbitratorError && (
                <div
                  className={`p-2.5 rounded-md border text-xs mb-2 space-y-1.5 ${
                    arbitratorBusy
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200'
                      : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
                  }`}
                >
                  <div>{arbitratorError}</div>
                  <div className="flex flex-wrap items-center gap-3">
                    {arbitratorBusy && (
                      <button
                        type="button"
                        onClick={() => handleRunBlindArbitrator('live')}
                        disabled={runningArbitrator}
                        className="underline font-semibold hover:opacity-80"
                      >
                        {lang === 'ka'
                          ? 'ხელახლა ცდა (Live)'
                          : lang === 'he'
                            ? 'נסה שוב (Live)'
                            : 'Retry Live'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRunBlindArbitrator('preview')}
                      className="underline font-medium hover:opacity-80"
                    >
                      {t.studio.runOfflinePreview}
                    </button>
                  </div>
                </div>
              )}

              {verdict ? (
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
                    <div className="p-2 rounded bg-black/5 dark:bg-white/5">
                      <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8]">Blind Read</div>
                      <div dir="rtl" className="font-stam text-xl font-bold text-[#1C1917] dark:text-[#F8F5EE]">
                        {verdict.identified_letter}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-black/5 dark:bg-white/5">
                      <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8]">2nd Risk</div>
                      <div className="font-semibold text-[#1C1917] dark:text-[#F8F5EE] mt-0.5">
                        {verdict.second_resemblance || '—'} ({verdict.resemblance_risk})
                      </div>
                    </div>
                    <div className="p-2 rounded bg-black/5 dark:bg-white/5">
                      <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8]">Crack / Touch</div>
                      <div className="font-semibold text-[#1C1917] dark:text-[#F8F5EE] mt-0.5">
                        {verdict.visible_crack_or_break ? 'Crack' : 'No Crack'} /{' '}
                        {verdict.internal_self_touch ? 'Touch' : 'Clean'}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-black/5 dark:bg-white/5">
                      <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8]">Confidence</div>
                      <div className="font-semibold text-cyan-700 dark:text-cyan-300 mt-0.5">
                        {(verdict.confidence * 100).toFixed(1)}%
                      </div>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-[#1C1917] dark:text-[#F8F5EE]/90">
                    {verdict.reasoning_ka}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#57534E] dark:text-[#94A3B8]">
                  Click "{t.childTest.reRunArbitrator}" to dispatch ONLY the isolated 384×192 composite to {arbitratorModel}.
                </p>
              )}
            </div>

            {/* Active Learning Expert Verification & Quick Picker */}
            <div className="p-3.5 sm:p-4 rounded-lg border border-[#9A7132]/25 dark:border-[#D4AF6A]/20 bg-[#9A7132]/[0.03] dark:bg-[#D4AF6A]/[0.03] space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                  <Database className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span>{t.childTest.expertLabel}</span>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#1C1917] dark:text-[#F8F5EE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveToDataset}
                    onChange={(e) => setSaveToDataset(e.target.checked)}
                    className="accent-[#D4AF6A] w-3.5 h-3.5 shrink-0"
                  />
                  <span>{t.childTest.saveActiveLearning}</span>
                </label>
              </div>

              {/* Defect Tag Selector */}
              <div className="flex flex-wrap gap-1.5">
                {(['CLEAN', 'DAMAGED', 'DIBUK', 'TAGIN_ONLY'] as DefectTag[]).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setDefectTag(tag)}
                    className={`px-2.5 py-1 rounded text-[11px] font-mono-tabular border transition-colors ${
                      defectTag === tag
                        ? 'border-[#9A7132] dark:border-[#D4AF6A] bg-[#9A7132]/15 dark:bg-[#D4AF6A]/20 text-[#9A7132] dark:text-[#E8C98A]'
                        : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8]'
                    }`}
                  >
                    {tag === 'DAMAGED'
                      ? 'DAMAGED (ბზარი/დაზიანებული)'
                      : tag === 'DIBUK'
                        ? 'DIBUK (დიბუკი)'
                        : tag}
                  </button>
                ))}
              </div>

              {/* 27 Hebrew Letters Quick Picker (RTL) — valid responsive grid template */}
              <div
                dir="rtl"
                className="grid grid-cols-7 sm:grid-cols-9 md:grid-cols-[repeat(14,minmax(0,1fr))] gap-1"
              >
                {STAM_CLASSES.slice(0, 27).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setVerifiedChar(ch)}
                    className={`h-8 min-w-0 rounded font-stam text-base font-bold border transition-colors ${
                      verifiedChar === ch
                        ? 'bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] border-transparent'
                        : 'border-black/10 dark:border-white/10 text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/60'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-[#9A7132]/15 dark:border-[#D4AF6A]/15 bg-black/[0.02] dark:bg-white/[0.02]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs font-medium text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE] whitespace-nowrap"
          >
            {t.childTest.close}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={saving}
            className="min-h-[38px] flex-1 sm:flex-initial px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap text-center"
          >
            {t.childTest.confirmAndSave}
          </button>
        </div>
      </div>
    </div>
  );
};

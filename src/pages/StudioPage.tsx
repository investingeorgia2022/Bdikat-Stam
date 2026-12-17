import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Eye,
  FileUp,
  Gauge,
  Info,
  LayoutGrid,
  Play,
  Rows3,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CornerPoints,
  DocumentType,
  EngineSettings,
  HalachicDiffToken,
  HalachicVerdict,
  HolisticAuditResult,
  HolisticVisualRiskSpot,
  Inspection,
  Language,
  LetterAnomaly,
  OpticalMetrics,
  PhysicalCheck,
  PipelineProgress,
  ScriptStyle,
  SegmentedLetter,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';
import { DOCUMENT_PRESETS, SCRIPT_PROFILES } from '../halacha/canonicalTexts';
import { getHonestDisplayChar } from '../halacha/halachaEngine';
import { estimateArbitratorCostUsd } from '../engine/arbitratorClient';
import {
  ACCEPTED_IMAGE_MIME,
  type ImageSourceKind,
  type LoadedImageMeta,
} from '../engine/imageLoader';
import { ParchmentCanvas } from '../components/ParchmentCanvas';
import { ArbitratorBadge, SacredNameBadge, StatusBadge } from '../components/StatusBadge';

interface StudioPageProps {
  lang: Language;
  docType: DocumentType;
  onChangeDocType: (docType: DocumentType) => void;
  scriptStyle: ScriptStyle;
  onChangeScriptStyle: (script: ScriptStyle) => void;
  settings: EngineSettings;
  onChangeSettings: (next: EngineSettings) => void;
  originalCanvas: HTMLCanvasElement | null;
  binaryCanvas: HTMLCanvasElement | null;
  skeletonCanvas: HTMLCanvasElement | null;
  opticalMetrics: OpticalMetrics | null;
  letters: SegmentedLetter[];
  anomalies: LetterAnomaly[];
  holisticAudit: HolisticAuditResult | null;
  arbitratorConfigured: boolean;
  onnxLoaded: boolean;
  diffTokens: HalachicDiffToken[];
  overallVerdict: HalachicVerdict;
  kesidranIrreparable: boolean;
  sacredNameAlerts: number;
  currentInspection: Inspection | null;
  physicalCheck: PhysicalCheck | null;
  progress: PipelineProgress;
  arbitratorErrors: string[];
  corners: CornerPoints;
  onChangeCorners: (corners: CornerPoints) => void;
  onApplyDewarp: () => void;
  onResetCorners: () => void;
  onRunPipeline: () => void;
  onSwitchToOfflinePreviewAndRun: () => void;
  onUploadFile: (file: File, source?: ImageSourceKind) => Promise<boolean>;
  onPasteClipboard: () => Promise<boolean>;
  onLoadDemoSpecimen: () => void;
  onOpenMacroCamera: () => void;
  imageLoading: boolean;
  imageError: string | null;
  onClearImageError: () => void;
  loadedImageMeta: LoadedImageMeta | null;
  onOpenChildTest: (anomaly: LetterAnomaly) => void;
  onOpenChildTestForLetter: (letter: SegmentedLetter) => void;
  onOpenPhysicalCheck: () => void;
  onOpenCertificate: () => void;
  onOpenSettings?: () => void;
  onSaveInspectionToVault: () => Promise<void>;
  savedToVault: boolean;
}

export const StudioPage: React.FC<StudioPageProps> = ({
  lang,
  docType,
  onChangeDocType,
  scriptStyle,
  onChangeScriptStyle,
  settings,
  onChangeSettings,
  originalCanvas,
  binaryCanvas,
  skeletonCanvas,
  opticalMetrics,
  letters,
  anomalies,
  holisticAudit,
  arbitratorConfigured,
  onnxLoaded,
  diffTokens,
  overallVerdict,
  kesidranIrreparable,
  sacredNameAlerts,
  physicalCheck,
  progress,
  arbitratorErrors,
  corners,
  onChangeCorners,
  onApplyDewarp,
  onResetCorners,
  onRunPipeline,
  onSwitchToOfflinePreviewAndRun,
  onUploadFile,
  onPasteClipboard,
  onLoadDemoSpecimen,
  onOpenMacroCamera,
  imageLoading,
  imageError,
  onClearImageError,
  loadedImageMeta,
  onOpenChildTest,
  onOpenChildTestForLetter,
  onOpenPhysicalCheck,
  onOpenCertificate,
  onOpenSettings,
  onSaveInspectionToVault,
  savedToVault,
}) => {
  const t = TRANSLATIONS[lang];
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [selectedAnomalyId, setSelectedAnomalyId] = useState<string | null>(null);
  const [selectedLetterIndex, setSelectedLetterIndex] = useState<number | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [mobilePane, setMobilePane] = useState<'canvas' | 'controls' | 'audit'>('canvas');
  const [railDragOver, setRailDragOver] = useState(false);
  const [slidersExpanded, setSlidersExpanded] = useState(false);
  const [holisticExpanded, setHolisticExpanded] = useState(true);
  const [lowResGroupExpanded, setLowResGroupExpanded] = useState(false);
  const [showAllInterline, setShowAllInterline] = useState(false);
  const [visibleAnomaliesLimit, setVisibleAnomaliesLimit] = useState(40);

  // Collapsible / Compact "All Letters" RTL Strip / Grid state (compact single-row by default)
  const [showAllLettersPanel, setShowAllLettersPanel] = useState(true);
  const [allLettersExpanded, setAllLettersExpanded] = useState(false);
  const [allLettersViewMode, setAllLettersViewMode] = useState<'strip' | 'lines'>('strip');
  const [selectedLineFilter, setSelectedLineFilter] = useState<number | 'all'>('all');
  const [visibleLettersLimit, setVisibleLettersLimit] = useState(240);
  const allLettersScrollRef = useRef<HTMLDivElement>(null);

  const docPreset = DOCUMENT_PRESETS[docType];
  const scriptProfile = SCRIPT_PROFILES[scriptStyle];

  const imageMetaKey = `${loadedImageMeta?.fileName ?? ''}|${loadedImageMeta?.processedWidth ?? 0}|${loadedImageMeta?.processedHeight ?? 0}`;
  const prevImageMetaKeyRef = useRef(imageMetaKey);

  // Reset letter selection & line filter cleanly ONLY when a new image is actually loaded
  useEffect(() => {
    if (prevImageMetaKeyRef.current === imageMetaKey) return;
    prevImageMetaKeyRef.current = imageMetaKey;
    setSelectedAnomalyId(null);
    setSelectedLetterIndex(null);
    setSelectedLineFilter('all');
    setVisibleLettersLimit(240);
  }, [imageMetaKey]);

  // Derive valid selection IDs without passive-effect setState cascades
  const validSelectedAnomalyId = useMemo(
    () => (selectedAnomalyId && anomalies.some((a) => a.id === selectedAnomalyId) ? selectedAnomalyId : null),
    [anomalies, selectedAnomalyId]
  );

  const validSelectedLetterIndex = useMemo(
    () =>
      selectedLetterIndex !== null && letters.some((l) => l.index === selectedLetterIndex)
        ? selectedLetterIndex
        : null,
    [letters, selectedLetterIndex]
  );

  const anomalyByLetterIndex = useMemo(() => {
    const map = new Map<number, LetterAnomaly>();
    for (const a of anomalies) {
      if (a.anomaly_type !== 'chaser_missing' && !map.has(a.letter_index)) {
        map.set(a.letter_index, a);
      }
    }
    return map;
  }, [anomalies]);

  // Strictly right-to-left (RTL) grouped lines and flat reading-order list
  const rtlLines = useMemo(() => {
    const byLine = new Map<number, SegmentedLetter[]>();
    for (const l of letters) {
      const arr = byLine.get(l.lineIndex);
      if (arr) arr.push(l);
      else byLine.set(l.lineIndex, [l]);
    }
    return Array.from(byLine.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([lineIndex, items]) => ({
        lineIndex,
        // Strictly right-to-left: highest X (rightmost on parchment) appears first in dir="rtl"
        letters: [...items].sort((a, b) => b.bbox.x - a.bbox.x),
      }));
  }, [letters]);

  const filteredRtlLines = useMemo(
    () =>
      selectedLineFilter === 'all'
        ? rtlLines
        : rtlLines.filter((ln) => ln.lineIndex === selectedLineFilter),
    [rtlLines, selectedLineFilter]
  );

  const filteredRtlFlatLetters = useMemo(
    () => filteredRtlLines.flatMap((ln) => ln.letters),
    [filteredRtlLines]
  );

  // Keep the active letter visible inside the All Letters panel when tapped directly on the parchment
  useEffect(() => {
    if (!showAllLettersPanel || validSelectedLetterIndex === null || !allLettersScrollRef.current) return;
    const btn = allLettersScrollRef.current.querySelector<HTMLElement>(
      `[data-letter-idx="${validSelectedLetterIndex}"]`
    );
    if (btn) {
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }, [validSelectedLetterIndex, showAllLettersPanel, allLettersExpanded, allLettersViewMode, selectedLineFilter]);

  const {
    criticalAnomalies,
    advisoryAnomalies,
    inkFadingAdvisories,
    interlineAdvisories,
    lowResGenericAdvisories,
    holisticMacroSpots,
    dibukCount,
    crackCount,
    escalatedCount,
    liveArbitratedCount,
    hasLiveGeminiRun,
    isOfflinePreviewMode,
    localVerifiedCount,
    estCost,
    diffCount,
  } = useMemo(() => {
    const critical: LetterAnomaly[] = [];
    const advisory: LetterAnomaly[] = [];
    const inkFading: LetterAnomaly[] = [];
    const interline: LetterAnomaly[] = [];
    const lowResGeneric: LetterAnomaly[] = [];
    let dibuk = 0;
    let crack = 0;
    let escalated = 0;
    let liveArbitrated = 0;
    for (const a of anomalies) {
      if (a.arbitrator_verdict_json?.source === 'gemini_live') {
        liveArbitrated++;
      }
      if (
        a.is_advisory ||
        a.anomaly_type === 'interline_proximity' ||
        a.anomaly_type === 'ink_fading'
      ) {
        advisory.push(a);
        if (a.anomaly_type === 'ink_fading') {
          inkFading.push(a);
        } else if (a.anomaly_type === 'interline_proximity') {
          interline.push(a);
        } else {
          lowResGeneric.push(a);
        }
      } else {
        critical.push(a);
        if (a.anomaly_type === 'body_dibuk' || a.anomaly_type === 'tagin_contact') dibuk++;
        if (a.anomaly_type === 'hefsek_crack') crack++;
        if (a.anomaly_type !== 'chaser_missing') escalated++;
      }
    }
    // Rank inter-line proximity spots tightest pixel gap first (1px, 2px, ...)
    interline.sort((a, b) => (a.interline_gap_px ?? 99) - (b.interline_gap_px ?? 99));

    const hasLiveHolistic = holisticAudit?.source === 'gemini_live';
    const liveRun = liveArbitrated > 0 || hasLiveHolistic;
    const offlinePreview =
      !arbitratorConfigured ||
      settings.arbitratorMode === 'preview' ||
      holisticAudit?.source === 'offline_preview';

    // Avoid duplicating CV-derived interline/fading cards when in offline_preview mode
    const macroSpots =
      holisticAudit?.source === 'gemini_live'
        ? (holisticAudit.visual_risk_spots ?? []).filter(
            (s) =>
              s.severity === 'verify_macro' ||
              s.risk_type === 'interline_proximity' ||
              s.risk_type === 'ink_fading'
          )
        : [];
    let diffs = 0;
    for (const d of diffTokens) {
      if (d.status !== 'match') diffs++;
    }
    return {
      criticalAnomalies: critical,
      advisoryAnomalies: advisory,
      inkFadingAdvisories: inkFading,
      interlineAdvisories: interline,
      lowResGenericAdvisories: lowResGeneric,
      holisticMacroSpots: macroSpots,
      dibukCount: dibuk,
      crackCount: crack,
      escalatedCount: escalated,
      liveArbitratedCount: liveArbitrated,
      hasLiveGeminiRun: liveRun,
      isOfflinePreviewMode: offlinePreview,
      localVerifiedCount: Math.max(0, letters.length - escalated),
      estCost: liveRun ? estimateArbitratorCostUsd(liveArbitrated, settings.arbitratorModel) : '$0.000',
      diffCount: diffs,
    };
  }, [
    anomalies,
    arbitratorConfigured,
    diffTokens,
    holisticAudit?.source,
    holisticAudit?.visual_risk_spots,
    letters.length,
    settings.arbitratorMode,
    settings.arbitratorModel,
  ]);

  const handleSelectAnomalyAndZoom = (anomaly: LetterAnomaly) => {
    setSelectedAnomalyId(anomaly.id);
    setSelectedLetterIndex(anomaly.anomaly_type === 'chaser_missing' ? null : anomaly.letter_index);
    setFocusTrigger((n) => n + 1);
    setMobilePane('canvas');
  };

  const handleSelectLetterAndZoom = (letter: SegmentedLetter) => {
    const linked = anomalyByLetterIndex.get(letter.index) || null;
    setSelectedLetterIndex(letter.index);
    setSelectedAnomalyId(linked ? linked.id : null);
    setFocusTrigger((n) => n + 1);
    setMobilePane('canvas');
  };

  const handleFocusRiskSpot = (spot: HolisticVisualRiskSpot) => {
    if (letters.length === 0) return;
    const targetLineIdx = Math.max(0, spot.line_number - 1);
    const canvasW = Math.max(1, originalCanvas?.width ?? 1000);
    const targetX = (spot.approx_x_pct / 100) * canvasW;
    const linePool = letters.filter((l) => l.lineIndex === targetLineIdx);
    const pool = linePool.length > 0 ? linePool : letters;
    let nearest = pool[0];
    let bestDist = Infinity;
    for (const candidate of pool) {
      const cx = candidate.bbox.x + candidate.bbox.w / 2;
      const dist = Math.abs(cx - targetX);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = candidate;
      }
    }
    handleSelectLetterAndZoom(nearest);
  };

  const handleClearSelection = () => {
    setSelectedAnomalyId(null);
    setSelectedLetterIndex(null);
  };

  const handleOpenChildTestForSelected = () => {
    if (validSelectedAnomalyId) {
      const found = anomalies.find((a) => a.id === validSelectedAnomalyId);
      if (found) {
        onOpenChildTest(found);
        return;
      }
    }
    if (validSelectedLetterIndex !== null) {
      const letter = letters.find((l) => l.index === validSelectedLetterIndex);
      if (letter) {
        onOpenChildTestForLetter(letter);
      }
    }
  };

  const handleOpenAnomalyChildTest = (anomaly: LetterAnomaly) => {
    setSelectedAnomalyId(anomaly.id);
    setSelectedLetterIndex(anomaly.anomaly_type === 'chaser_missing' ? null : anomaly.letter_index);
    setFocusTrigger((n) => n + 1);
    onOpenChildTest(anomaly);
  };

  const handleFileInput = async (
    e: React.ChangeEvent<HTMLInputElement>,
    source: ImageSourceKind
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const ok = await onUploadFile(file, source);
    if (ok) {
      setMobilePane('canvas');
    }
  };

  const handleDropFile = async (file: File) => {
    const ok = await onUploadFile(file, 'drop');
    if (ok) {
      setMobilePane('canvas');
    }
  };

  const handlePasteClick = async () => {
    const ok = await onPasteClipboard();
    if (ok) {
      setMobilePane('canvas');
    }
  };

  const handleSampleClick = () => {
    onLoadDemoSpecimen();
    setMobilePane('canvas');
  };

  return (
    <div className="flex flex-col lg:flex-row flex-1 min-h-0 lg:h-[calc(100dvh-56px)] lg:max-h-[calc(100dvh-56px)] w-full max-w-full overflow-x-clip lg:overflow-hidden">
      {/* Mobile Adaptive Pane Switcher — concise non-clipping labels across KA/HE/EN */}
      <div className="shrink-0 relative z-20 flex lg:hidden items-center gap-1.5 px-2 py-2 border-b border-[#9A7132]/15 dark:border-[#D4AF6A]/15 bg-[#FFFDF8] dark:bg-[#111622] w-full max-w-full">
        {(
          [
            { id: 'controls', label: t.studio.mobileTabControls },
            { id: 'canvas', label: t.studio.mobileTabCanvas },
            { id: 'audit', label: `${t.studio.mobileTabAudit} (${criticalAnomalies.length})` },
          ] as const
        ).map((pane) => (
          <button
            key={pane.id}
            type="button"
            onClick={() => setMobilePane(pane.id)}
            className={`flex-1 min-w-0 py-1.5 px-2 text-xs font-medium rounded-md text-center whitespace-nowrap transition-colors ${
              mobilePane === pane.id
                ? 'bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12]'
                : 'text-[#57534E] dark:text-[#94A3B8] bg-black/5 dark:bg-white/5'
            }`}
          >
            {pane.label}
          </button>
        ))}
      </div>

      {/* LEFT RAIL: Calibration, Presets & Stage 1 Optical Quality Gate */}
      <aside
        className={`${
          mobilePane === 'controls' ? 'flex' : 'hidden'
        } lg:flex flex-col min-w-0 max-w-full flex-1 lg:flex-initial min-h-0 border-r border-[#9A7132]/18 dark:border-[#D4AF6A]/16 bg-[#FFFDF8] dark:bg-[#111622] transition-all duration-200 shrink-0 ${
          leftCollapsed ? 'lg:w-12' : 'w-full lg:w-[304px]'
        } overflow-y-auto overflow-x-hidden`}
      >
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-black/5 dark:border-white/5 min-w-0">
          {!leftCollapsed && (
            <span className="text-xs font-semibold tracking-tight text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-1.5 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
              <span className="truncate">{t.studio.thresholds}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => setLeftCollapsed((v) => !v)}
            className="hidden lg:flex p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8] shrink-0"
            aria-label="Toggle Calibration Rail"
          >
            {leftCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {!leftCollapsed && (
          <div className="p-3 sm:p-3.5 space-y-3 flex-1 flex flex-col min-w-0">
            {/* Card 1: Compact Parchment Source Card (supports click, capture, paste, sample, macro & drop) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setRailDragOver(true);
              }}
              onDragLeave={() => setRailDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setRailDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleDropFile(file);
              }}
              className={`rounded-xl border p-3 space-y-2 min-w-0 transition-colors ${
                railDragOver
                  ? 'border-[#D4AF6A] bg-[#D4AF6A]/10'
                  : 'border-black/8 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-1.5 min-w-0">
                  <Upload className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span className="truncate">{t.studio.inputSectionTitle}</span>
                </span>
                <span className="text-[10px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8] shrink-0">
                  JPEG · PNG · WebP
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border border-[#9A7132]/30 dark:border-[#D4AF6A]/30 bg-[#9A7132]/[0.07] dark:bg-[#D4AF6A]/[0.09] hover:border-[#D4AF6A] text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] cursor-pointer min-w-0 transition-colors">
                  <FileUp className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span className="truncate">{t.studio.uploadParchment}</span>
                  <input
                    type="file"
                    accept={ACCEPTED_IMAGE_MIME}
                    onChange={(e) => void handleFileInput(e, 'upload')}
                    className="sr-only"
                  />
                </label>

                <label className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border border-black/10 dark:border-white/10 hover:border-[#D4AF6A]/60 text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] cursor-pointer min-w-0 transition-colors">
                  <Smartphone className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span className="truncate">{t.studio.cameraCapture}</span>
                  <input
                    type="file"
                    accept={ACCEPTED_IMAGE_MIME}
                    capture="environment"
                    onChange={(e) => void handleFileInput(e, 'camera')}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => void handlePasteClick()}
                  className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-[#D4AF6A]/60 text-[11px] font-medium text-[#1C1917] dark:text-[#F8F5EE] min-w-0 transition-colors"
                >
                  <ClipboardPaste className="w-3 h-3 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span className="truncate">{t.studio.pasteImage}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSampleClick}
                  className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-[#D4AF6A]/60 text-[11px] font-medium text-[#1C1917] dark:text-[#F8F5EE] min-w-0 transition-colors"
                >
                  <Wand2 className="w-3 h-3 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span className="truncate">{t.studio.loadDemo}</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenMacroCamera}
                  className="flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:border-[#D4AF6A]/60 text-[11px] font-medium text-[#1C1917] dark:text-[#F8F5EE] min-w-0 transition-colors"
                  title={`${t.studio.macroCamera} (5–7L Guide)`}
                >
                  <Camera className="w-3 h-3 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span className="truncate">5–7L</span>
                </button>
              </div>

              <div className="text-[10.5px] leading-snug text-center text-[#57534E] dark:text-[#94A3B8] pt-0.5">
                {railDragOver ? t.studio.dropActive : t.studio.dropHint}
              </div>
            </div>

            {/* Card 2: Document Type & Calligraphy Tradition */}
            <div className="rounded-xl border border-black/8 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02] p-3 space-y-3 min-w-0">
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-medium text-[#57534E] dark:text-[#94A3B8]">
                    {t.studio.docType}
                  </label>
                  <span dir="rtl" className="font-stam text-xs text-[#9A7132] dark:text-[#E8C98A]">
                    {docPreset.linesSpec}
                  </span>
                </div>
                <select
                  value={docType}
                  onChange={(e) => onChangeDocType(e.target.value as DocumentType)}
                  className="w-full max-w-full rounded-lg border border-black/12 dark:border-white/12 bg-[#F7F3EA] dark:bg-[#0D111A] px-2.5 py-1.5 text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] focus:outline-none focus:border-[#D4AF6A]"
                >
                  {(Object.keys(DOCUMENT_PRESETS) as DocumentType[]).map((key) => (
                    <option key={key} value={key}>
                      {lang === 'en'
                        ? DOCUMENT_PRESETS[key].labelEn
                        : lang === 'he'
                          ? DOCUMENT_PRESETS[key].hebrewName
                          : DOCUMENT_PRESETS[key].labelKa}
                    </option>
                  ))}
                </select>

                {docType === 'sefer_torah' && (
                  <div className="flex items-center gap-1 pt-1">
                    {([42, 48, 60] as const).map((lines) => (
                      <button
                        key={lines}
                        type="button"
                        onClick={() => onChangeSettings({ ...settings, torahLinesPreset: lines })}
                        className={`flex-1 py-1 text-[11px] font-mono-tabular rounded border ${
                          settings.torahLinesPreset === lines
                            ? 'border-[#D4AF6A] bg-[#D4AF6A]/15 text-[#9A7132] dark:text-[#E8C98A]'
                            : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8]'
                        }`}
                      >
                        {lines}L
                      </button>
                    ))}
                  </div>
                )}

                {(docType === 'tefillin_yad' || docType === 'tefillin_rosh') && (
                  <div className="grid grid-cols-2 gap-1 pt-1">
                    {(
                      [
                        { id: 'kadesh', label: 'קדש' },
                        { id: 'vehaya_ki', label: 'והיה כי יביאך' },
                        { id: 'shema', label: 'שמע' },
                        { id: 'vehaya_im', label: 'והיה אם שמוע' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onChangeSettings({ ...settings, tefillinParshaPreset: p.id })}
                        dir="rtl"
                        className={`py-1 px-1.5 font-stam text-xs rounded border truncate ${
                          settings.tefillinParshaPreset === p.id
                            ? 'border-[#D4AF6A] bg-[#D4AF6A]/15 text-[#9A7132] dark:text-[#E8C98A]'
                            : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-black/6 dark:border-white/6 space-y-1.5 min-w-0">
                <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#94A3B8]">
                  {t.studio.scriptStyle}
                </label>
                <div className="grid grid-cols-3 gap-1">
                  {(['beis_yosef', 'arizal', 'vellish'] as ScriptStyle[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => onChangeScriptStyle(s)}
                      dir="rtl"
                      className={`py-1.5 px-1 font-stam text-xs font-medium rounded-lg border transition-colors min-w-0 truncate ${
                        scriptStyle === s
                          ? 'border-[#9A7132] dark:border-[#D4AF6A] bg-[#9A7132]/15 dark:bg-[#D4AF6A]/15 text-[#9A7132] dark:text-[#E8C98A]'
                          : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8]'
                      }`}
                    >
                      {s === 'beis_yosef' ? 'בית יוסף' : s === 'arizal' ? 'האריז"ל' : 'וועליש'}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#57534E] dark:text-[#94A3B8] leading-snug break-words">
                  {scriptProfile.notesKa}
                </p>
              </div>
            </div>

            {/* Card 3: Stage 1 Optical Quality Gate */}
            <div className="rounded-xl border border-black/8 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02] p-3 space-y-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-1.5 min-w-0">
                  <Gauge className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span className="truncate">{t.studio.opticalGate}</span>
                </span>
                <span
                  className={`text-xs font-mono-tabular font-semibold shrink-0 ${
                    (opticalMetrics?.readinessScore ?? 0) >= 80
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : (opticalMetrics?.readinessScore ?? 0) >= 55
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {opticalMetrics ? `${opticalMetrics.readinessScore}/100` : '—'}
                </span>
              </div>

              <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${opticalMetrics?.readinessScore ?? 0}%` }}
                  className={`h-full transition-all duration-300 ${
                    (opticalMetrics?.readinessScore ?? 0) >= 80
                      ? 'bg-emerald-500'
                      : (opticalMetrics?.readinessScore ?? 0) >= 55
                        ? 'bg-amber-500'
                        : 'bg-red-500'
                  }`}
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-lg bg-black/[0.025] dark:bg-white/[0.03] px-1.5 py-1.5 min-w-0">
                  <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8] truncate">
                    {t.studio.sharpness.split(' ')[0]}
                  </div>
                  <div
                    className={`text-[11px] font-mono-tabular font-semibold mt-0.5 truncate ${
                      opticalMetrics?.blurStatus === 'sharp'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : opticalMetrics?.blurStatus === 'borderline'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {opticalMetrics ? opticalMetrics.blurVariance : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-black/[0.025] dark:bg-white/[0.03] px-1.5 py-1.5 min-w-0">
                  <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8] truncate">
                    {t.studio.glare.split('/')[0]}
                  </div>
                  <div
                    className={`text-[11px] font-mono-tabular font-semibold mt-0.5 truncate ${
                      opticalMetrics?.glareStatus === 'clean'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {opticalMetrics ? `${opticalMetrics.glarePct}%` : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-black/[0.025] dark:bg-white/[0.03] px-1.5 py-1.5 min-w-0">
                  <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8] truncate">
                    {t.studio.pixelDensity}
                  </div>
                  <div
                    className={`text-[11px] font-mono-tabular font-semibold mt-0.5 truncate ${
                      opticalMetrics?.densityStatus === 'optimal'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {opticalMetrics ? `${opticalMetrics.medianLetterHeightPx}px` : '—'}
                  </div>
                </div>
              </div>

              {opticalMetrics?.densityStatus === 'low_density' && (
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 leading-snug break-words">
                  {t.studio.lowDensityBanner}
                </div>
              )}

              {opticalMetrics?.blurStatus === 'blurry' && (
                <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/25 text-[11px] text-red-700 dark:text-red-300 leading-snug break-words">
                  {t.studio.blurBlockedBanner}
                </div>
              )}

              <label className="flex items-center justify-between gap-2 text-[11px] text-[#57534E] dark:text-[#94A3B8] cursor-pointer pt-0.5">
                <span className="leading-snug">{t.studio.overrideBlur}</span>
                <input
                  type="checkbox"
                  checked={settings.expertOverrideBlur}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, expertOverrideBlur: e.target.checked })
                  }
                  className="accent-[#D4AF6A] shrink-0"
                />
              </label>
            </div>

            {/* Card 4: Expandable Fine-Tuning Sliders */}
            <div className="rounded-xl border border-black/8 dark:border-white/10 bg-black/[0.015] dark:bg-white/[0.02] overflow-hidden min-w-0">
              <button
                type="button"
                onClick={() => setSlidersExpanded((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <span className="text-[11px] font-semibold text-[#1C1917] dark:text-[#F8F5EE] truncate">
                  {t.studio.fineTuningTitle}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8] shrink-0">
                  <span>
                    C:{settings.adaptiveC} · {settings.dibukWidthRatio.toFixed(2)}× ·{' '}
                    {Math.round(settings.localConfidenceGate * 100)}%
                  </span>
                  {slidersExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>

              {slidersExpanded && (
                <div className="px-3 pb-3 pt-1.5 border-t border-black/6 dark:border-white/6 space-y-2.5 text-[11px] min-w-0">
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <span className="text-[#57534E] dark:text-[#94A3B8] leading-snug">
                        {t.studio.adaptiveC}
                      </span>
                      <span className="font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE] shrink-0">
                        {settings.adaptiveC}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={28}
                      value={settings.adaptiveC}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, adaptiveC: Number(e.target.value) })
                      }
                      className="w-full max-w-full accent-[#D4AF6A]"
                    />
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <span className="text-[#57534E] dark:text-[#94A3B8] leading-snug">
                        {t.studio.dibukRatio}
                      </span>
                      <span className="font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE] shrink-0">
                        {settings.dibukWidthRatio.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.45}
                      max={2.1}
                      step={0.05}
                      value={settings.dibukWidthRatio}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, dibukWidthRatio: Number(e.target.value) })
                      }
                      className="w-full max-w-full accent-[#D4AF6A]"
                    />
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <span className="text-[#57534E] dark:text-[#94A3B8] leading-snug">
                        {t.studio.confidenceGate}
                      </span>
                      <span className="font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE] shrink-0">
                        {Math.round(settings.localConfidenceGate * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.85}
                      max={0.99}
                      step={0.01}
                      value={settings.localConfidenceGate}
                      onChange={(e) =>
                        onChangeSettings({
                          ...settings,
                          localConfidenceGate: Number(e.target.value),
                        })
                      }
                      className="w-full max-w-full accent-[#D4AF6A]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Primary CTA Button — cleanly within easy reach */}
            <div className="mt-auto pt-1">
              <button
                type="button"
                onClick={onRunPipeline}
                disabled={progress.active || Boolean(opticalMetrics?.blockedByGate)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold hover:opacity-92 transition-opacity disabled:opacity-45 shadow-sm"
              >
                <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                <span className="truncate">
                  {progress.active ? t.studio.analyzing : t.studio.runAnalysis}
                </span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* CENTER STAGE: Full-Bleed High-DPI Parchment Canvas */}
      <main
        className={`${
          mobilePane === 'canvas' ? 'flex' : 'hidden'
        } lg:flex flex-1 min-w-0 min-h-0 flex-col max-w-full overflow-y-auto lg:overflow-hidden pb-[max(12px,env(safe-area-inset-bottom))] lg:pb-0`}
      >
        {/* Mobile Quick Capture Bar — ONLY visible when no parchment image is loaded yet; once loaded, Change Source sits compactly next to the filename */}
        {!originalCanvas && !loadedImageMeta && (
          <div className="grid lg:hidden grid-cols-4 gap-1.5 px-2.5 py-1.5 border-b border-black/8 dark:border-white/8 bg-[#FFFDF8] dark:bg-[#111622] max-w-full shrink-0">
            <label className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md border border-[#9A7132]/35 dark:border-[#D4AF6A]/35 bg-[#9A7132]/10 dark:bg-[#D4AF6A]/12 text-[11px] font-medium text-[#9A7132] dark:text-[#E8C98A] min-w-0 cursor-pointer">
              <FileUp className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.studio.uploadParchment}</span>
              <input
                type="file"
                accept={ACCEPTED_IMAGE_MIME}
                onChange={(e) => void handleFileInput(e, 'upload')}
                className="sr-only"
              />
            </label>
            <label className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md border border-black/12 dark:border-white/12 text-[11px] font-medium text-[#1C1917] dark:text-[#F8F5EE] min-w-0 cursor-pointer">
              <Camera className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
              <span className="truncate">{t.studio.cameraCapture}</span>
              <input
                type="file"
                accept={ACCEPTED_IMAGE_MIME}
                capture="environment"
                onChange={(e) => void handleFileInput(e, 'camera')}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={() => void handlePasteClick()}
              className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md border border-black/12 dark:border-white/12 text-[11px] font-medium text-[#1C1917] dark:text-[#F8F5EE] min-w-0"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
              <span className="truncate">{t.studio.pasteImage}</span>
            </button>
            <button
              type="button"
              onClick={handleSampleClick}
              className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-md border border-black/12 dark:border-white/12 text-[11px] font-medium text-[#1C1917] dark:text-[#F8F5EE] min-w-0"
            >
              <Wand2 className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
              <span className="truncate">{t.studio.loadDemo}</span>
            </button>
          </div>
        )}

        <ParchmentCanvas
          lang={lang}
          originalCanvas={originalCanvas}
          binaryCanvas={binaryCanvas}
          skeletonCanvas={skeletonCanvas}
          letters={letters}
          anomalies={anomalies}
          selectedAnomalyId={validSelectedAnomalyId}
          selectedLetterIndex={validSelectedLetterIndex}
          focusTrigger={focusTrigger}
          corners={corners}
          onChangeCorners={onChangeCorners}
          onApplyDewarp={onApplyDewarp}
          onResetCorners={onResetCorners}
          onSelectAnomaly={handleSelectAnomalyAndZoom}
          onSelectLetter={handleSelectLetterAndZoom}
          onClearSelection={handleClearSelection}
          onOpenChildTestForSelected={handleOpenChildTestForSelected}
          showAllLettersPanel={showAllLettersPanel && allLettersExpanded}
          onToggleAllLettersPanel={() => {
            if (!showAllLettersPanel) {
              setShowAllLettersPanel(true);
              setAllLettersExpanded(true);
            } else {
              setAllLettersExpanded((v) => !v);
            }
          }}
          onDropFile={(file) => void handleDropFile(file)}
          onSelectFileSource={(file, source) => void onUploadFile(file, source)}
          onPasteSource={() => void handlePasteClick()}
          onLoadDemoSource={handleSampleClick}
          onOpenMacroCamera={onOpenMacroCamera}
          imageLoading={imageLoading}
          imageError={imageError}
          onClearImageError={onClearImageError}
          loadedImageMeta={loadedImageMeta}
          progress={progress}
        />

        {/* Collapsible / Compact "All Letters" (ყველა ასო) Strictly Right-to-Left (RTL) Dock */}
        {showAllLettersPanel && (
          <section
            aria-label={t.studio.allLettersTitle}
            className="shrink-0 w-full max-w-full min-w-0 overflow-hidden border-t border-black/8 dark:border-white/8 bg-[#FFFDF8]/95 dark:bg-[#0D111A]/95"
          >
            {!allLettersExpanded ? (
              /* Compact Single-Row RTL Strip (default) — preserves canvas breathing room on mobile & desktop */
              <div className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setAllLettersExpanded(true)}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-black/10 dark:border-white/10 hover:border-[#D4AF6A]/60 text-[11px] font-medium text-[#1C1917] dark:text-[#F8F5EE] whitespace-nowrap shrink-0 transition-colors"
                  title={t.studio.expandStrip}
                >
                  <ChevronUp className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                  <span>{t.studio.allLettersBtn}</span>
                  <span className="font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
                    ({filteredRtlFlatLetters.length})
                  </span>
                </button>

                <div
                  ref={allLettersScrollRef}
                  dir="rtl"
                  className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto py-0.5"
                >
                  {letters.length === 0 ? (
                    <span dir="ltr" className="text-[11px] text-[#57534E] dark:text-[#94A3B8] px-1">
                      {t.studio.loadingImage}
                    </span>
                  ) : (
                    filteredRtlFlatLetters.slice(0, 120).map((letter) => {
                      const linkedAnomaly = anomalyByLetterIndex.get(letter.index);
                      const isSelected = validSelectedLetterIndex === letter.index;
                      const { char: displayChar, unverified } = getHonestDisplayChar(letter);
                      return (
                        <button
                          key={letter.index}
                          type="button"
                          data-letter-idx={letter.index}
                          onClick={() => handleSelectLetterAndZoom(letter)}
                          title={`L${letter.lineIndex + 1} · #${letter.index + 1} · ${displayChar}${
                            unverified ? ' (unverified canonical alignment)' : ''
                          }`}
                          className={`relative min-w-[30px] h-7 px-1 rounded-md border font-stam text-base leading-none flex items-center justify-center transition-colors shrink-0 ${
                            isSelected
                              ? 'border-[#9A7132] dark:border-[#E8C98A] bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] font-bold'
                              : linkedAnomaly
                                ? linkedAnomaly.is_advisory
                                  ? 'border-amber-500/45 border-dashed bg-amber-500/8 text-amber-800 dark:text-amber-200'
                                  : linkedAnomaly.severity === 'pasul'
                                    ? 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300'
                                    : linkedAnomaly.severity === 'rabbi_review' ||
                                        linkedAnomaly.is_sacred_name
                                      ? 'border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                                      : 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                                : letter.isSacredName
                                  ? 'border-indigo-500/35 bg-indigo-500/[0.06] text-indigo-800 dark:text-indigo-200'
                                  : unverified
                                    ? 'border-dashed border-black/15 dark:border-white/15 bg-black/[0.015] dark:bg-white/[0.02] text-[#57534E] dark:text-[#CBD5E1] hover:border-[#D4AF6A]/65'
                                    : 'border-black/8 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.02] text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/65'
                          }`}
                        >
                          <span>{displayChar}</span>
                          {unverified && !isSelected && (
                            <span
                              aria-hidden="true"
                              className="absolute top-0.5 right-0.5 w-1 h-1 rounded-full bg-slate-400/75"
                            />
                          )}
                        </button>
                      );
                    })
                  )}
                  {filteredRtlFlatLetters.length > 120 && (
                    <button
                      type="button"
                      dir="ltr"
                      onClick={() => setAllLettersExpanded(true)}
                      className="px-2 h-7 rounded-md border border-[#9A7132]/30 dark:border-[#D4AF6A]/30 text-[11px] font-medium text-[#9A7132] dark:text-[#E8C98A] whitespace-nowrap shrink-0"
                    >
                      +{filteredRtlFlatLetters.length - 120}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllLettersPanel(false)}
                  className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8] shrink-0"
                  aria-label="Hide All Letters"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              /* Expanded Full RTL Strip / By-Line Grid Panel */
              <>
                {/* Header Row: Title, Line Filter & Strip/Lines Mode Switch */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-black/6 dark:border-white/6 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-[#1C1917] dark:text-[#F8F5EE] leading-snug">
                      {t.studio.allLettersTitle}
                    </span>
                    <span className="text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8] shrink-0">
                      {filteredRtlFlatLetters.length}
                    </span>
                    <span className="hidden md:inline text-[11px] text-[#57534E] dark:text-[#94A3B8]">
                      · {t.studio.tapLetterHint}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Strip vs By-Line Segmented Switcher */}
                    <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10">
                      <button
                        type="button"
                        onClick={() => setAllLettersViewMode('strip')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                          allLettersViewMode === 'strip'
                            ? 'bg-[#FFFDF8] dark:bg-[#1B2335] text-[#9A7132] dark:text-[#E8C98A] shadow-xs'
                            : 'text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                        }`}
                      >
                        <LayoutGrid className="w-3 h-3 shrink-0" />
                        <span>{t.studio.allLettersStrip}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllLettersViewMode('lines')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                          allLettersViewMode === 'lines'
                            ? 'bg-[#FFFDF8] dark:bg-[#1B2335] text-[#9A7132] dark:text-[#E8C98A] shadow-xs'
                            : 'text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                        }`}
                      >
                        <Rows3 className="w-3 h-3 shrink-0" />
                        <span>{t.studio.allLettersLines}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setAllLettersExpanded(false)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10 text-[11px] font-medium text-[#57534E] dark:text-[#94A3B8] whitespace-nowrap"
                      title={t.studio.collapseStrip}
                    >
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      <span className="hidden sm:inline">{t.studio.collapseStrip}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAllLettersPanel(false)}
                      className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8]"
                      aria-label="Hide All Letters"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Line Filter Ribbon (only when multiple parchment lines detected) — wraps cleanly so RTL pill never clips */}
                {rtlLines.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 border-b border-black/5 dark:border-white/5 max-w-full">
                    <button
                      type="button"
                      onClick={() => setSelectedLineFilter('all')}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                        selectedLineFilter === 'all'
                          ? 'border-[#9A7132] dark:border-[#D4AF6A] bg-[#9A7132]/15 dark:bg-[#D4AF6A]/18 text-[#9A7132] dark:text-[#E8C98A]'
                          : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                      }`}
                    >
                      {t.studio.allLinesFilter} ({letters.length})
                    </button>
                    {rtlLines.map((ln) => (
                      <button
                        key={ln.lineIndex}
                        type="button"
                        onClick={() => setSelectedLineFilter(ln.lineIndex)}
                        className={`px-2 py-0.5 text-[11px] font-mono-tabular rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                          selectedLineFilter === ln.lineIndex
                            ? 'border-[#9A7132] dark:border-[#D4AF6A] bg-[#9A7132]/15 dark:bg-[#D4AF6A]/18 text-[#9A7132] dark:text-[#E8C98A] font-semibold'
                            : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                        }`}
                      >
                        L{ln.lineIndex + 1}
                      </button>
                    ))}
                  </div>
                )}

                {/* Strictly RTL Letter Tiles Area */}
                <div
                  ref={allLettersScrollRef}
                  className="w-full max-w-full max-h-[150px] sm:max-h-[184px] overflow-y-auto overflow-x-hidden px-3 py-2.5"
                >
                  {letters.length === 0 ? (
                    <div className="py-3 text-center text-xs text-[#57534E] dark:text-[#94A3B8]">
                      {t.studio.loadingImage}
                    </div>
                  ) : allLettersViewMode === 'strip' ? (
                    <div dir="rtl" className="w-full max-w-full flex flex-wrap items-center gap-1.5">
                      {filteredRtlFlatLetters.slice(0, visibleLettersLimit).map((letter, idx, arr) => {
                        const prevLine = idx > 0 ? arr[idx - 1].lineIndex : null;
                        const showLineSep =
                          selectedLineFilter === 'all' &&
                          rtlLines.length > 1 &&
                          (idx === 0 || prevLine !== letter.lineIndex);
                        const linkedAnomaly = anomalyByLetterIndex.get(letter.index);
                        const isSelected = validSelectedLetterIndex === letter.index;
                        const { char: displayChar, unverified } = getHonestDisplayChar(letter);
                        const hasMismatch =
                          !unverified &&
                          Boolean(letter.expectedChar) &&
                          letter.expectedChar !== displayChar;

                        return (
                          <React.Fragment key={letter.index}>
                            {showLineSep && (
                              <span
                                dir="ltr"
                                className="px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-[#9A7132] dark:text-[#D4AF6A] opacity-80 select-none"
                              >
                                L{letter.lineIndex + 1}
                              </span>
                            )}
                            <button
                              type="button"
                              data-letter-idx={letter.index}
                              onClick={() => handleSelectLetterAndZoom(letter)}
                              title={`L${letter.lineIndex + 1} · #${letter.index + 1} · ${displayChar}${
                                unverified
                                  ? ' · Unverified (awaiting Holistic Audit / ONNX / Child Test)'
                                  : `${letter.expectedChar ? ` (${letter.expectedChar})` : ''} · ${Math.round(letter.localConfidence * 100)}%`
                              }`}
                              className={`relative min-w-[34px] h-9 px-1.5 rounded-md border font-stam text-lg leading-none flex items-center justify-center transition-colors shrink-0 ${
                                isSelected
                                  ? 'border-[#9A7132] dark:border-[#E8C98A] bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] ring-2 ring-[#D4AF6A]/45 font-bold'
                                  : linkedAnomaly
                                    ? linkedAnomaly.is_advisory
                                      ? 'border-amber-500/50 border-dashed bg-amber-500/8 text-amber-800 dark:text-amber-200 hover:border-amber-400'
                                      : linkedAnomaly.severity === 'pasul'
                                        ? 'border-red-500/55 bg-red-500/12 text-red-700 dark:text-red-300 hover:border-red-400'
                                        : linkedAnomaly.severity === 'rabbi_review' ||
                                            linkedAnomaly.is_sacred_name
                                          ? 'border-violet-500/55 bg-violet-500/12 text-violet-700 dark:text-violet-300 hover:border-violet-400'
                                          : 'border-amber-500/55 bg-amber-500/12 text-amber-800 dark:text-amber-200 hover:border-amber-400'
                                    : letter.isSacredName
                                      ? 'border-indigo-500/40 bg-indigo-500/[0.06] text-indigo-800 dark:text-indigo-200 hover:border-[#D4AF6A]'
                                      : unverified
                                        ? 'border-dashed border-black/15 dark:border-white/15 bg-black/[0.015] dark:bg-white/[0.02] text-[#57534E] dark:text-[#CBD5E1] hover:border-[#D4AF6A]/70'
                                        : 'border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.025] text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/70'
                              }`}
                            >
                              <span>{displayChar}</span>
                              {unverified && !isSelected && (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-slate-400/70"
                                />
                              )}
                              {hasMismatch && !isSelected && (
                                <span
                                  dir="rtl"
                                  className="absolute -top-1 -left-0.5 text-[9px] leading-none font-stam text-[#9A7132] dark:text-[#E8C98A] bg-[#FFFDF8] dark:bg-[#0D111A] px-0.5 rounded"
                                >
                                  {letter.expectedChar}
                                </span>
                              )}
                            </button>
                          </React.Fragment>
                        );
                      })}
                      {filteredRtlFlatLetters.length > visibleLettersLimit && (
                        <button
                          type="button"
                          dir="ltr"
                          onClick={() => setVisibleLettersLimit((n) => n + 240)}
                          className="px-2.5 h-9 rounded-md border border-[#9A7132]/35 dark:border-[#D4AF6A]/35 text-[11px] font-medium text-[#9A7132] dark:text-[#E8C98A] hover:bg-[#D4AF6A]/10 whitespace-nowrap"
                        >
                          +{Math.min(240, filteredRtlFlatLetters.length - visibleLettersLimit)} /{' '}
                          {filteredRtlFlatLetters.length}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5 w-full max-w-full">
                      {filteredRtlLines.map((ln) => (
                        <div
                          key={ln.lineIndex}
                          dir="rtl"
                          className="flex items-start gap-2 pb-2 border-b border-black/5 dark:border-white/5 last:border-b-0 last:pb-0 min-w-0"
                        >
                          <span
                            dir="ltr"
                            className="shrink-0 w-7 pt-2 text-[10px] font-mono-tabular font-semibold text-[#9A7132] dark:text-[#D4AF6A] text-center"
                          >
                            L{ln.lineIndex + 1}
                          </span>
                          <div className="flex-1 min-w-0 flex flex-wrap gap-1.5">
                            {ln.letters.map((letter) => {
                              const linkedAnomaly = anomalyByLetterIndex.get(letter.index);
                              const isSelected = validSelectedLetterIndex === letter.index;
                              const { char: displayChar, unverified } = getHonestDisplayChar(letter);
                              const hasMismatch =
                                !unverified &&
                                Boolean(letter.expectedChar) &&
                                letter.expectedChar !== displayChar;

                              return (
                                <button
                                  key={letter.index}
                                  type="button"
                                  data-letter-idx={letter.index}
                                  onClick={() => handleSelectLetterAndZoom(letter)}
                                  title={`L${letter.lineIndex + 1} · #${letter.index + 1} · ${displayChar}${
                                    unverified
                                      ? ' · Unverified canonical alignment'
                                      : letter.expectedChar
                                        ? ` (${letter.expectedChar})`
                                        : ''
                                  }`}
                                  className={`relative min-w-[34px] h-9 px-1.5 rounded-md border font-stam text-lg leading-none flex items-center justify-center transition-colors shrink-0 ${
                                    isSelected
                                      ? 'border-[#9A7132] dark:border-[#E8C98A] bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] ring-2 ring-[#D4AF6A]/45 font-bold'
                                      : linkedAnomaly
                                        ? linkedAnomaly.is_advisory
                                          ? 'border-amber-500/50 border-dashed bg-amber-500/8 text-amber-800 dark:text-amber-200 hover:border-amber-400'
                                          : linkedAnomaly.severity === 'pasul'
                                            ? 'border-red-500/55 bg-red-500/12 text-red-700 dark:text-red-300 hover:border-red-400'
                                            : linkedAnomaly.severity === 'rabbi_review' ||
                                                linkedAnomaly.is_sacred_name
                                              ? 'border-violet-500/55 bg-violet-500/12 text-violet-700 dark:text-violet-300 hover:border-violet-400'
                                              : 'border-amber-500/55 bg-amber-500/12 text-amber-800 dark:text-amber-200 hover:border-amber-400'
                                        : letter.isSacredName
                                          ? 'border-indigo-500/40 bg-indigo-500/[0.06] text-indigo-800 dark:text-indigo-200 hover:border-[#D4AF6A]'
                                          : unverified
                                            ? 'border-dashed border-black/15 dark:border-white/15 bg-black/[0.015] dark:bg-white/[0.02] text-[#57534E] dark:text-[#CBD5E1] hover:border-[#D4AF6A]/70'
                                            : 'border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.025] text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/70'
                                  }`}
                                >
                                  <span>{displayChar}</span>
                                  {unverified && !isSelected && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-slate-400/70"
                                    />
                                  )}
                                  {hasMismatch && !isSelected && (
                                    <span
                                      dir="rtl"
                                      className="absolute -top-1 -left-0.5 text-[9px] leading-none font-stam text-[#9A7132] dark:text-[#E8C98A] bg-[#FFFDF8] dark:bg-[#0D111A] px-0.5 rounded"
                                    >
                                      {letter.expectedChar}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </main>

      {/* RIGHT DRAWER: Halachic Audit, Chaserot v'Yeterot & Clickable Anomalies */}
      <aside
        className={`${
          mobilePane === 'audit' ? 'flex' : 'hidden'
        } lg:flex flex-col flex-1 lg:flex-initial min-w-0 min-h-0 max-w-full w-full lg:w-[360px] xl:w-[392px] border-l border-[#9A7132]/18 dark:border-[#D4AF6A]/16 bg-[#FFFDF8] dark:bg-[#111622] shrink-0 overflow-y-auto overflow-x-hidden`}
      >
        {/* Verdict & Action Header */}
        <div className="p-4 border-b border-black/6 dark:border-white/7 space-y-3.5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#94A3B8] leading-snug">
              {t.studio.auditDrawer}
            </h2>
            <StatusBadge verdict={overallVerdict} lang={lang} compact />
          </div>

          {/* 4 Tabular KPI Cells — airy, non-clipping responsive grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2.5 text-center">
            <div className="py-2.5 px-2 rounded-lg border border-black/7 dark:border-white/7 bg-black/[0.015] dark:bg-white/[0.02] min-w-0">
              <div className="text-[10px] leading-snug text-[#57534E] dark:text-[#94A3B8] break-words">
                {t.studio.totalLetters}
              </div>
              <div className="text-base font-mono-tabular font-semibold text-[#1C1917] dark:text-[#F8F5EE] mt-0.5">
                {letters.length}
              </div>
            </div>
            <div className="py-2.5 px-2 rounded-lg border border-black/7 dark:border-white/7 bg-black/[0.015] dark:bg-white/[0.02] min-w-0">
              <div className="text-[10px] leading-snug text-[#57534E] dark:text-[#94A3B8] break-words">
                {t.studio.dibukCount}
              </div>
              <div
                className={`text-base font-mono-tabular font-semibold mt-0.5 ${
                  dibukCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {dibukCount}
              </div>
            </div>
            <div className="py-2.5 px-2 rounded-lg border border-black/7 dark:border-white/7 bg-black/[0.015] dark:bg-white/[0.02] min-w-0">
              <div className="text-[10px] leading-snug text-[#57534E] dark:text-[#94A3B8] break-words">
                {t.studio.crackCount}
              </div>
              <div
                className={`text-base font-mono-tabular font-semibold mt-0.5 ${
                  crackCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {crackCount}
              </div>
            </div>
            <div className="py-2.5 px-2 rounded-lg border border-black/7 dark:border-white/7 bg-black/[0.015] dark:bg-white/[0.02] min-w-0">
              <div className="text-[10px] leading-snug text-[#57534E] dark:text-[#94A3B8] break-words">
                {t.studio.sacredAlerts}
              </div>
              <div
                className={`text-base font-mono-tabular font-semibold mt-0.5 ${
                  sacredNameAlerts > 0
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-[#1C1917] dark:text-[#F8F5EE]'
                }`}
              >
                {sacredNameAlerts}
              </div>
            </div>
          </div>

          {/* Live Stage 4 Arbitrator Progress Bar */}
          {progress.active && (
            <div className="p-3 rounded-lg border border-cyan-500/30 bg-cyan-500/8 space-y-1.5 min-w-0">
              <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-cyan-800 dark:text-cyan-300">
                <span className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">{progress.label}</span>
                </span>
                {progress.arbitratorTotal > 0 && (
                  <span className="font-mono-tabular shrink-0">
                    {progress.arbitratorDone}/{progress.arbitratorTotal}
                  </span>
                )}
              </div>
              <div className="h-1.5 rounded-full bg-cyan-950/30 overflow-hidden">
                <div
                  style={{
                    width:
                      progress.arbitratorTotal > 0
                        ? `${Math.round((progress.arbitratorDone / progress.arbitratorTotal) * 100)}%`
                        : `${progress.stage * 25}%`,
                  }}
                  className="h-full bg-cyan-400 transition-all duration-200"
                />
              </div>
            </div>
          )}

          {/* Calm Efficiency & Cost Transparency Strip — truthful Offline Preview vs Live Gemini 4 reporting */}
          {isOfflinePreviewMode && !hasLiveGeminiRun ? (
            <div className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.07] text-[11px] leading-relaxed text-amber-900 dark:text-amber-200 space-y-1 break-words">
              <div className="font-medium">
                {lang === 'ka'
                  ? 'Offline Preview · არბიტრი არ გაშვებულა ($0.000)'
                  : lang === 'he'
                    ? 'Offline Preview · הבורר לא הופעל ($0.000)'
                    : 'Offline Preview · Arbitrator not run ($0.000)'}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-amber-800/90 dark:text-amber-200/85">
                <span>
                  {lang === 'ka'
                    ? 'დაამატეთ Gemini API გასაღები პარამეტრებში სრული არბიტრაჟისთვის.'
                    : lang === 'he'
                      ? 'הגדר מפתח Gemini API בהגדרות להפעלת הבורר החי.'
                      : 'Configure a Gemini API key in Settings to enable live arbitration.'}
                </span>
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="underline font-semibold text-[#9A7132] dark:text-[#E8C98A] whitespace-nowrap shrink-0"
                  >
                    {t.nav.settings} →
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="px-3 py-2 rounded-lg border border-black/7 dark:border-white/8 bg-black/[0.018] dark:bg-white/[0.025] text-[11px] leading-relaxed text-[#1C1917] dark:text-[#F8F5EE] break-words">
              <span className="font-medium text-cyan-700 dark:text-cyan-300">
                {t.studio.locallyVerified}:
              </span>{' '}
              <span className="font-mono-tabular font-semibold">
                {localVerifiedCount}/{letters.length}
              </span>{' '}
              ·{' '}
              <span className="font-medium text-[#9A7132] dark:text-[#E8C98A]">
                {settings.arbitratorModel}:
              </span>{' '}
              <span className="font-mono-tabular font-semibold">
                {hasLiveGeminiRun ? liveArbitratedCount : 0}
              </span>
              {!hasLiveGeminiRun && escalatedCount > 0 && (
                <span className="text-[#57534E] dark:text-[#94A3B8]">
                  {' '}
                  ({escalatedCount} {lang === 'ka' ? 'რიგში' : lang === 'he' ? 'בתור' : 'queued'})
                </span>
              )}{' '}
              · <span>{t.studio.estCost}</span>{' '}
              <span className="font-mono-tabular font-semibold">{estCost}</span>
            </div>
          )}

          {/* Transparent Gemini API Error / 503 Busy Surface */}
          {arbitratorErrors.length > 0 && (() => {
            const firstErr = arbitratorErrors[0];
            const isBusyNotice =
              firstErr.includes('503') ||
              firstErr.toLowerCase().includes('temporarily busy') ||
              firstErr.toLowerCase().includes('timed out');
            return (
              <div className="p-3 rounded-lg border border-amber-500/35 bg-amber-500/8 text-[11px] text-amber-900 dark:text-amber-200 space-y-1.5 break-words">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isBusyNotice
                      ? lang === 'ka'
                        ? `${settings.arbitratorModel} დროებით დატვირთულია (503)`
                        : lang === 'he'
                          ? `${settings.arbitratorModel} עמוס זמנית (503)`
                          : `${settings.arbitratorModel} Temporarily Busy (503)`
                      : 'Gemini Arbitrator Notice'}
                  </span>
                </div>
                <p className="leading-snug">{firstErr}</p>
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  {isBusyNotice && (
                    <button
                      type="button"
                      onClick={onRunPipeline}
                      disabled={progress.active}
                      className="underline font-semibold text-cyan-700 dark:text-cyan-300 disabled:opacity-50"
                    >
                      {lang === 'ka'
                        ? 'ხელახლა ცდა (Live)'
                        : lang === 'he'
                          ? 'נסה שוב (Live)'
                          : 'Retry Live Audit'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSwitchToOfflinePreviewAndRun}
                    className="underline font-semibold text-[#9A7132] dark:text-[#E8C98A]"
                  >
                    {t.studio.runOfflinePreview}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Critical Kesidran & Sacred Name Global Alerts */}
          {kesidranIrreparable && (
            <div className="p-3 rounded-lg border border-red-500/35 bg-red-500/8 flex items-start gap-2.5 text-[11px] leading-snug text-red-700 dark:text-red-300 break-words">
              <AlertOctagon className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="font-medium min-w-0">{t.studio.kesidranAlertTitle}</div>
            </div>
          )}

          {sacredNameAlerts > 0 && (
            <div className="p-3 rounded-lg border sacred-lock-glow bg-indigo-500/8 flex items-start gap-2.5 text-[11px] leading-snug text-indigo-800 dark:text-indigo-200 break-words">
              <ShieldAlert className="w-4 h-4 text-[#9A7132] dark:text-[#E8C98A] shrink-0 mt-0.5" />
              <div className="font-medium min-w-0">{t.studio.sacredLockTitle}</div>
            </div>
          )}

          {/* Action Buttons Row — full readable labels with clean wrapping and zero overflow */}
          <div className="flex flex-wrap gap-2">
            {(docType === 'tefillin_yad' || docType === 'tefillin_rosh') && (
              <button
                type="button"
                onClick={onOpenPhysicalCheck}
                className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-black/10 dark:border-white/10 text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/60 transition-colors"
              >
                <CheckSquare className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                <span className="whitespace-nowrap">
                  {t.studio.physicalAuditBtn}
                  {physicalCheck ? ' ✓' : ''}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onSaveInspectionToVault}
              className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-black/10 dark:border-white/10 text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/60 transition-colors"
            >
              {savedToVault ? (
                <BookmarkCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <BookmarkPlus className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {savedToVault ? t.studio.savedToVault : t.studio.saveToVaultBtn}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenCertificate}
              className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-[#9A7132]/30 dark:border-[#D4AF6A]/30 bg-[#9A7132]/8 dark:bg-[#D4AF6A]/10 text-xs font-medium text-[#9A7132] dark:text-[#E8C98A] hover:bg-[#9A7132]/15 transition-colors"
            >
              <Award className="w-3.5 h-3.5 shrink-0" />
              <span className="whitespace-nowrap">{t.studio.certificateBtn}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Holistic STAM Audit Card (Layout & חסרות ויתרות) */}
        <div className="px-4 py-3 border-b border-black/6 dark:border-white/7 space-y-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setHolisticExpanded((v) => !v)}
            className="w-full flex items-center justify-between gap-2 text-left min-w-0"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9A7132] dark:text-[#E8C98A] flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {lang === 'ka'
                  ? 'ჰოლისტური აუდიტი (Layout & חסרות ויתרות)'
                  : lang === 'he'
                    ? 'אבחון הוליסטי (פריסה וחסרות ויתרות)'
                    : 'Holistic Audit (Layout & Chaserot v’Yeterot)'}
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {holisticAudit && (
                <span
                  className={`text-[10px] font-mono-tabular px-1.5 py-0.5 rounded border ${
                    holisticAudit.source === 'gemini_live'
                      ? 'border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                      : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {holisticAudit.source === 'gemini_live'
                    ? 'Live G4'
                    : holisticAudit.service_busy
                      ? '503 Fallback'
                      : 'Preview'}
                </span>
              )}
              {holisticExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-[#57534E] dark:text-[#94A3B8]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[#57534E] dark:text-[#94A3B8]" />
              )}
            </div>
          </button>

          {holisticExpanded && (
            <div className="space-y-2.5 min-w-0">
              {/* Structured Mezuzah / STAM Summary Counts (דיבוק, הפסק, שם קודש, חסרות ויתרות diffs) */}
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="px-1.5 py-1.5 rounded-md border border-black/7 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.025] min-w-0">
                  <div dir="rtl" className="font-stam text-[11px] leading-none text-[#57534E] dark:text-[#94A3B8] truncate">
                    דיבוק
                  </div>
                  <div
                    className={`text-xs font-mono-tabular font-semibold mt-1 ${
                      dibukCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {dibukCount}
                  </div>
                </div>
                <div className="px-1.5 py-1.5 rounded-md border border-black/7 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.025] min-w-0">
                  <div dir="rtl" className="font-stam text-[11px] leading-none text-[#57534E] dark:text-[#94A3B8] truncate">
                    הפסק
                  </div>
                  <div
                    className={`text-xs font-mono-tabular font-semibold mt-1 ${
                      crackCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {crackCount}
                  </div>
                </div>
                <div className="px-1.5 py-1.5 rounded-md border border-black/7 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.025] min-w-0">
                  <div dir="rtl" className="font-stam text-[11px] leading-none text-[#57534E] dark:text-[#94A3B8] truncate">
                    שם קודש
                  </div>
                  <div
                    className={`text-xs font-mono-tabular font-semibold mt-1 ${
                      sacredNameAlerts > 0
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-[#1C1917] dark:text-[#F8F5EE]'
                    }`}
                  >
                    {sacredNameAlerts}
                  </div>
                </div>
                <div className="px-1.5 py-1.5 rounded-md border border-black/7 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.025] min-w-0">
                  <div dir="rtl" className="font-stam text-[11px] leading-none text-[#57534E] dark:text-[#94A3B8] truncate">
                    חסרות/יתרות
                  </div>
                  <div
                    className={`text-xs font-mono-tabular font-semibold mt-1 ${
                      diffCount > 0 ? 'text-violet-600 dark:text-violet-400' : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {diffCount}
                  </div>
                </div>
              </div>

              {/* Graceful 503 Temporarily Busy Notice OR Offline Preview Notice */}
              {holisticAudit?.service_busy ? (
                <div className="px-2.5 py-2 rounded-lg border border-amber-500/35 bg-amber-500/[0.09] text-[11px] leading-snug text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <div className="min-w-0 space-y-1">
                    <p>
                      {holisticAudit.service_notice_ka ||
                        (lang === 'he'
                          ? `${holisticAudit.model_used} עמוס זמנית (503). סיכום הפריסה המקומי ובדיקת תינוק ידנית פעילים — נסה שוב בעוד רגע.`
                          : lang === 'en'
                            ? `${holisticAudit.model_used} is temporarily busy (503). Local Stage 1–3 layout summary and manual Child Test remain available — retry shortly.`
                            : `${holisticAudit.model_used} დროებით დატვირთულია (503). ლოკალური Stage 1–3 განლაგება და Child Test ხელმისაწვდომია — სცადეთ ხელახლა.`)}
                    </p>
                    <button
                      type="button"
                      onClick={onRunPipeline}
                      disabled={progress.active}
                      className="font-semibold underline text-cyan-700 dark:text-cyan-300 disabled:opacity-50"
                    >
                      {lang === 'ka'
                        ? 'ხელახლა ცდა (Live)'
                        : lang === 'he'
                          ? 'נסה שוב (Live)'
                          : 'Retry Live'}
                    </button>
                  </div>
                </div>
              ) : (
                (!arbitratorConfigured || holisticAudit?.source === 'offline_preview') && (
                  <div className="px-2.5 py-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.07] text-[11px] leading-snug text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div className="min-w-0 space-y-1">
                      <p>
                        {lang === 'ka'
                          ? 'Offline Preview რეჟიმი (Gemini API გასაღების გარეშე): ასოები ნაჩვენებია კანონიკური მიბმით (.onnx ან Live Gemini 4 ვერიფიკაციის გარეშე).'
                          : lang === 'he'
                            ? 'מצב תצוגה מקומית (ללא מפתח Gemini API): האותיות מוצגות בהתאמה קנונית עד לאימות ONNX או Gemini 4.'
                            : 'Offline Preview mode (no Gemini API key): letters show canonical alignment until ONNX or Live Gemini 4 verifies them.'}
                      </p>
                      {!holisticAudit && (
                        <button
                          type="button"
                          onClick={onSwitchToOfflinePreviewAndRun}
                          className="font-semibold underline text-[#9A7132] dark:text-[#E8C98A]"
                        >
                          {t.studio.runOfflinePreview}
                        </button>
                      )}
                    </div>
                  </div>
                )
              )}

              {holisticAudit ? (
                <>
                  {/* Layout Checklist Pills */}
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono-tabular ${
                        holisticAudit.layout_audit.detected_line_count ===
                        holisticAudit.layout_audit.expected_line_count
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      {holisticAudit.layout_audit.detected_line_count}/
                      {holisticAudit.layout_audit.expected_line_count}{' '}
                      {lang === 'ka' ? 'ხაზი' : lang === 'he' ? 'שורות' : 'lines'}
                    </span>

                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#9A7132]/30 dark:border-[#D4AF6A]/30 bg-[#9A7132]/8 dark:bg-[#D4AF6A]/10 text-[#9A7132] dark:text-[#E8C98A] font-stam text-xs leading-none">
                      {holisticAudit.layout_audit.script_style === 'arizal'
                        ? 'אריז"ל'
                        : holisticAudit.layout_audit.script_style === 'vellish'
                          ? 'וועליש'
                          : 'בית יוסף'}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                        holisticAudit.layout_audit.parasha_stuma_valid
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                      }`}
                    >
                      <span dir="rtl" className="font-stam text-xs leading-none">
                        פרשה סתומה
                      </span>
                      <span>{holisticAudit.layout_audit.parasha_stuma_valid ? '✓' : '✕'}</span>
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                        holisticAudit.layout_audit.sirtut_visible
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8]'
                      }`}
                    >
                      <span dir="rtl" className="font-stam text-xs leading-none">
                        שרטוט
                      </span>
                      <span>{holisticAudit.layout_audit.sirtut_visible ? '✓' : '—'}</span>
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                        holisticAudit.layout_audit.top_margin_warning || opticalMetrics?.topMarginWarning
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                          : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {holisticAudit.layout_audit.top_margin_warning || opticalMetrics?.topMarginWarning
                        ? lang === 'ka'
                          ? 'ზედა მინდორი (גיליון עליון)'
                          : lang === 'he'
                            ? 'שוליים עליונים צרים'
                            : 'Tight Top Margin'
                        : lang === 'ka'
                          ? 'ზედა მინდორი ✓'
                          : lang === 'he'
                            ? 'שוליים ✓'
                            : 'Top Margin ✓'}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                        holisticAudit.layout_audit.last_line_placement_ok
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      <span dir="rtl" className="font-stam text-xs leading-none">
                        על הארץ
                      </span>
                      <span>{holisticAudit.layout_audit.last_line_placement_ok ? '✓' : '✕'}</span>
                    </span>

                    {(typeof holisticAudit.layout_audit.sacred_names_verified_count === 'number' ||
                      typeof holisticAudit.layout_audit.sacred_names_expected_count === 'number') && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono-tabular ${
                          typeof holisticAudit.layout_audit.sacred_names_verified_count === 'number' &&
                          holisticAudit.layout_audit.sacred_names_verified_count ===
                            (holisticAudit.layout_audit.sacred_names_expected_count ?? 10)
                            ? 'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                            : 'border-indigo-500/25 bg-indigo-500/[0.06] text-indigo-700/90 dark:text-indigo-300/90'
                        }`}
                      >
                        <span dir="rtl" className="font-stam text-xs leading-none">
                          שמות הקודש:
                        </span>
                        <span>
                          {typeof holisticAudit.layout_audit.sacred_names_verified_count === 'number'
                            ? `${holisticAudit.layout_audit.sacred_names_verified_count}/${holisticAudit.layout_audit.sacred_names_expected_count ?? 10}`
                            : `—/${holisticAudit.layout_audit.sacred_names_expected_count ?? 10}`}
                        </span>
                      </span>
                    )}
                  </div>

                  {/* Top Margin Guard note when גיליון עליון is tight/cropped */}
                  {(holisticAudit.layout_audit.top_margin_warning || opticalMetrics?.topMarginWarning) && (
                    <div className="px-2.5 py-1.5 rounded-md border border-amber-500/35 bg-amber-500/[0.08] text-[11px] leading-snug text-amber-900 dark:text-amber-200">
                      {lang === 'he'
                        ? 'שוליים עליונים (גיליון עליון) צרים או חתוכים בתמונה — יש למדוד פיזית.'
                        : lang === 'en'
                          ? 'Top margin (גיליון עליון) appears narrow or cropped in photo — verify physically.'
                          : 'ზედა მინდორი (גיליון עליון) ფოტოზე ვიწროა ან მოჭრილი — გადაამოწმეთ ფიზიკურად.'}
                    </div>
                  )}

                  {/* Compact Critical Words Table (חסרות ויתרות checkpoints) */}
                  {holisticAudit.critical_words_check.length > 0 && (
                    <div className="rounded-lg border border-black/8 dark:border-white/8 overflow-hidden">
                      <div className="px-2.5 py-1.5 bg-black/[0.025] dark:bg-white/[0.03] border-b border-black/6 dark:border-white/6 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#94A3B8]">
                        <span>
                          {lang === 'ka'
                            ? 'კრიტიკული სიტყვები (חסרות ויתרות)'
                            : lang === 'he'
                              ? 'מילים קריטיות (חסרות ויתרות)'
                              : "Critical Words (Chaserot v'Yeterot)"}
                        </span>
                        <span className="font-mono-tabular">
                          {holisticAudit.critical_words_check.filter((w) => w.status === 'ok').length}/
                          {holisticAudit.critical_words_check.length}
                        </span>
                      </div>
                      <div className="max-h-44 overflow-y-auto divide-y divide-black/5 dark:divide-white/5 text-[11px]">
                        {holisticAudit.critical_words_check.map((cw, idx) => (
                          <div
                            key={`${cw.line_number}-${cw.word_hebrew}-${idx}`}
                            className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[#FFFDF8] dark:bg-[#0D111A]/60"
                            title={cw.note_ka}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono-tabular text-[10px] text-[#57534E] dark:text-[#94A3B8] w-6 shrink-0">
                                L{cw.line_number}
                              </span>
                              <span
                                dir="rtl"
                                className="font-stam text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE] shrink-0"
                              >
                                {cw.word_hebrew}
                              </span>
                              {cw.observed_spelling && cw.observed_spelling !== cw.word_hebrew && (
                                <span
                                  dir="rtl"
                                  className="text-[10px] text-[#57534E] dark:text-[#94A3B8] truncate"
                                >
                                  ({cw.observed_spelling})
                                </span>
                              )}
                            </div>
                            {cw.status === 'ok' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>OK</span>
                              </span>
                            ) : cw.status === 'mismatch' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 dark:text-red-400 shrink-0">
                                <XCircle className="w-3 h-3" />
                                <span>Diff</span>
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono-tabular text-amber-700 dark:text-amber-300 shrink-0">
                                ?
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {holisticAudit.summary_ka && (
                    <p className="text-[11px] leading-relaxed text-[#57534E] dark:text-[#94A3B8]">
                      {holisticAudit.summary_ka}
                    </p>
                  )}
                </>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#57534E] dark:text-[#94A3B8] px-2.5 py-2 rounded-lg border border-dashed border-black/10 dark:border-white/10">
                    <span>
                      {lang === 'ka'
                        ? `დაფიქსირდა ${rtlLines.length} ხაზი · გაუშვით 4-ეტაპიანი აუდიტი სრული חסרות ויתרות შემოწმებისთვის.`
                        : lang === 'he'
                          ? `זוהו ${rtlLines.length} שורות · הפעל בדיקה מלאה לאימות חסרות ויתרות.`
                          : `${rtlLines.length} lines detected · Run the 4-stage audit for full Chaserot v'Yeterot verification.`}
                    </span>
                    {!onnxLoaded && (
                      <span className="font-mono-tabular text-[10px] text-[#9A7132] dark:text-[#E8C98A] shrink-0">
                        {rtlLines.length}L
                      </span>
                    )}
                  </div>
                  {opticalMetrics?.topMarginWarning && (
                    <div className="px-2.5 py-1.5 rounded-md border border-amber-500/35 bg-amber-500/[0.08] text-[11px] leading-snug text-amber-900 dark:text-amber-200">
                      {lang === 'he'
                        ? 'שוליים עליונים (גיליון עליון) צרים או חתוכים בתמונה — יש למדוד פיזית.'
                        : lang === 'en'
                          ? 'Top margin (גיליון עליון) appears narrow or cropped in photo — verify physically.'
                          : 'ზედა მინდორი (גיליון עליון) ფოტოზე ვიწროა ან მოჭრილი — გადაამოწმეთ ფიზიკურად.'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Chaserot v'Yeterot RTL Alignment Strip */}
        <div className="px-4 py-3.5 border-b border-black/6 dark:border-white/7 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#57534E] dark:text-[#94A3B8] mb-2">
            <span className="leading-snug">{t.studio.chaserYeterDiff}</span>
            <span className="font-mono-tabular shrink-0">{diffCount} diffs</span>
          </div>
          <div
            dir="rtl"
            className="w-full max-w-full p-3 rounded-lg bg-black/[0.025] dark:bg-[#0A0E16] border border-black/7 dark:border-white/7 font-stam text-lg leading-relaxed max-h-28 overflow-y-auto overflow-x-hidden flex flex-wrap gap-x-0.5 break-words"
          >
            {diffTokens.slice(0, 140).map((tok) => {
              const matchedLetter =
                tok.letterIndex !== null
                  ? letters.find((l) => l.index === tok.letterIndex) || null
                  : null;
              const isFocused = matchedLetter !== null && validSelectedLetterIndex === matchedLetter.index;
              const interactiveCls = matchedLetter
                ? 'cursor-pointer hover:ring-1 hover:ring-[#D4AF6A] transition-shadow'
                : '';
              const selectedCls = isFocused
                ? 'bg-[#D4AF6A] text-[#090C12] dark:bg-[#D4AF6A] dark:text-[#090C12] rounded px-0.5 font-bold'
                : '';

              if (tok.status === 'chaser') {
                return (
                  <span
                    key={tok.index}
                    title="חסר (Missing)"
                    className="px-0.5 rounded bg-red-500/20 text-red-600 dark:text-red-400 line-through"
                  >
                    {tok.expected}
                  </span>
                );
              }
              if (tok.status === 'yeter') {
                return (
                  <button
                    key={tok.index}
                    type="button"
                    onClick={() => matchedLetter && handleSelectLetterAndZoom(matchedLetter)}
                    title="יתר (Extra)"
                    className={`px-0.5 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300 ${interactiveCls} ${selectedCls}`}
                  >
                    {tok.detected}
                  </button>
                );
              }
              if (tok.status === 'substitution') {
                return (
                  <button
                    key={tok.index}
                    type="button"
                    onClick={() => matchedLetter && handleSelectLetterAndZoom(matchedLetter)}
                    title={`Expected ${tok.expected}, Detected ${tok.detected}`}
                    className={`px-0.5 rounded bg-violet-500/20 text-violet-700 dark:text-violet-300 underline decoration-dotted ${interactiveCls} ${selectedCls}`}
                  >
                    {tok.detected}
                  </button>
                );
              }
              return (
                <button
                  key={tok.index}
                  type="button"
                  onClick={() => matchedLetter && handleSelectLetterAndZoom(matchedLetter)}
                  className={`${
                    isFocused
                      ? selectedCls
                      : tok.isSacredName
                        ? 'text-indigo-700 dark:text-indigo-300 underline decoration-[#D4AF6A] decoration-1 underline-offset-4'
                        : 'text-[#1C1917] dark:text-[#F8F5EE]/85'
                  } ${interactiveCls}`}
                >
                  {tok.expected}
                </button>
              );
            })}
          </div>
        </div>

        {/* Grouped "Verify with Magnifier" (გადამოწმება ახლოდან) Section — Ink Fading & Top-6 Ranked Inter-Line Proximity at top, low-res noise collapsed */}
        {(advisoryAnomalies.length > 0 || holisticMacroSpots.length > 0) && (
          <div className="px-4 py-3.5 border-b border-black/6 dark:border-white/7 space-y-2.5 min-w-0 bg-amber-500/[0.03]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              <span className="flex items-center gap-1.5 leading-snug">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'ka'
                    ? 'გადამოწმება ახლოდან (בדיקה מקרוב)'
                    : lang === 'he'
                      ? 'בדיקה מקרוב (זכוכית מגדלת)'
                      : 'Verify with Magnifier (בדיקה מקרוב)'}
                </span>
              </span>
              <span className="font-mono-tabular shrink-0">
                {advisoryAnomalies.length + holisticMacroSpots.length}
              </span>
            </div>

            <div className="space-y-2">
              {/* 1. Prominent Per-Line Ink Fading Advisories */}
              {inkFadingAdvisories.map((adv) => (
                <div
                  key={adv.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectAnomalyAndZoom(adv)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectAnomalyAndZoom(adv);
                    }
                  }}
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                    validSelectedAnomalyId === adv.id
                      ? 'border-amber-500 bg-amber-500/15'
                      : 'border-amber-500/35 bg-amber-500/[0.08] hover:border-amber-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-tabular font-semibold text-amber-900 dark:text-amber-200">
                      L{adv.line_index + 1} · {lang === 'ka' ? 'მელნის სიმკვრივე' : lang === 'he' ? 'צפיפות דיו' : 'Ink Contrast'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-900 dark:text-amber-200 text-[10px] font-medium shrink-0">
                      {lang === 'ka' ? 'ფერმკრთალი მელანი' : lang === 'he' ? 'דהיית דיו' : 'Ink Fading'}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-[#57534E] dark:text-[#CBD5E1] break-words">
                    {adv.advisory_note_ka || t.anomalies.ink_fading.title}
                  </p>
                </div>
              ))}

              {/* 2. Prominent Ranked Descender-to-Ascender/Tagin Inter-Line Proximity Cards (Top 6 Tightest) */}
              {(showAllInterline ? interlineAdvisories : interlineAdvisories.slice(0, 6)).map((adv) => {
                const targetLineNum = (adv.interline_target_line ?? adv.line_index + 1) + 1;
                return (
                  <div
                    key={adv.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectAnomalyAndZoom(adv)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectAnomalyAndZoom(adv);
                      }
                    }}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                      validSelectedAnomalyId === adv.id
                        ? 'border-amber-500 bg-amber-500/15'
                        : 'border-amber-500/30 bg-amber-500/[0.06] hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular font-semibold text-amber-900 dark:text-amber-200 shrink-0">
                          L{adv.line_index + 1} → L{targetLineNum} · {adv.interline_gap_px ?? 2}px
                        </span>
                        {adv.expected_char && (
                          <span
                            dir="rtl"
                            className="font-stam text-sm font-bold text-[#1C1917] dark:text-[#F8F5EE] shrink-0"
                          >
                            {adv.expected_char}
                          </span>
                        )}
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[10px] font-medium shrink-0">
                        {lang === 'ka' ? 'გამადიდებლით' : lang === 'he' ? 'בדיקה מקרוב' : 'Macro Check'}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-[#57534E] dark:text-[#CBD5E1] break-words">
                      {adv.advisory_note_ka || t.anomalies.interline_proximity.title}
                    </p>
                  </div>
                );
              })}

              {interlineAdvisories.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllInterline((v) => !v)}
                  className="w-full py-1.5 px-2.5 rounded-md border border-amber-500/25 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 transition-colors"
                >
                  {showAllInterline
                    ? lang === 'ka'
                      ? 'მხოლოდ 6 ყველაზე მჭიდროს ჩვენება'
                      : lang === 'he'
                        ? 'הצג רק 6 הקרובים ביותר'
                        : 'Show Top 6 Tightest Only'
                    : lang === 'ka'
                      ? `კიდევ +${interlineAdvisories.length - 6} ხაზთაშორისი სიახლოვის წერტილი`
                      : lang === 'he'
                        ? `הצג עוד +${interlineAdvisories.length - 6} נקודות קרבה`
                        : `Show +${interlineAdvisories.length - 6} More Proximity Spots`}
                </button>
              )}

              {/* 3. Live Gemini 4 Holistic Macro Risk Spots */}
              {holisticMacroSpots.map((spot, i) => (
                <button
                  key={spot.id || `macro-spot-${i}`}
                  type="button"
                  onClick={() => handleFocusRiskSpot(spot)}
                  className="w-full text-left p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] hover:border-amber-400 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-tabular font-semibold text-amber-900 dark:text-amber-200 shrink-0">
                        L{spot.line_number}
                      </span>
                      {spot.word_hebrew && (
                        <span dir="rtl" className="font-stam text-sm font-bold text-[#1C1917] dark:text-[#F8F5EE]">
                          {spot.word_hebrew}
                        </span>
                      )}
                    </div>
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[10px] font-medium shrink-0">
                      {spot.risk_type === 'ink_fading'
                        ? lang === 'ka'
                          ? 'ფერმკრთალი მელანი'
                          : 'Ink Fading'
                        : lang === 'ka'
                          ? 'ხაზთაშორისი სიახლოვე'
                          : 'Inter-Line'}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-[#57534E] dark:text-[#CBD5E1] break-words">
                    {spot.note_ka}
                  </p>
                </button>
              ))}

              {/* 4. Collapsible Sub-Group for Low-Res (<52px) Generic Unverified Advisories */}
              {lowResGenericAdvisories.length > 0 && (
                <div className="rounded-lg border border-amber-500/25 bg-black/[0.02] dark:bg-white/[0.02] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setLowResGroupExpanded((v) => !v)}
                    className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left text-[11px] text-amber-900 dark:text-amber-200 hover:bg-amber-500/[0.06] transition-colors"
                  >
                    <span className="font-medium leading-snug min-w-0">
                      {lang === 'he'
                        ? `נקודות בדיקה ברזולוציה נמוכה (${lowResGenericAdvisories.length}) — מומלץ צילום מאקרו של 5–7 שורות`
                        : lang === 'en'
                          ? `Low-resolution verification spots (${lowResGenericAdvisories.length}) — 5–7 line macro photo recommended`
                          : `დაბალი გარჩევადობის გადამოწმების წერტილები (${lowResGenericAdvisories.length}) — სასურველია 5–7 სტრიქონიანი მაკრო ფოტო`}
                    </span>
                    {lowResGroupExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    )}
                  </button>

                  {lowResGroupExpanded && (
                    <div className="p-2 pt-0 space-y-1.5 border-t border-amber-500/15">
                      {lowResGenericAdvisories.map((adv) => {
                        const badgeText =
                          adv.anomaly_type === 'body_dibuk'
                            ? lang === 'ka'
                              ? 'შესაძლო דיבוק'
                              : lang === 'he'
                                ? 'חשש דיבוק'
                                : 'Possible Dibuk'
                            : adv.anomaly_type === 'hefsek_crack'
                              ? lang === 'ka'
                                ? 'მიკრო-הפסק'
                                : lang === 'he'
                                  ? 'חשש הפסק'
                                  : 'Micro-Hefsek'
                              : adv.anomaly_type === 'internal_touch'
                                ? 'ה→ח'
                                : adv.anomaly_type === 'parchment_hole'
                                  ? 'נקב ?'
                                  : lang === 'ka'
                                    ? 'გადამოწმება'
                                    : lang === 'he'
                                      ? 'בדיקה מקרוב'
                                      : 'Manual Verify';
                        return (
                          <div
                            key={adv.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => handleSelectAnomalyAndZoom(adv)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectAnomalyAndZoom(adv);
                              }
                            }}
                            className={`w-full text-left p-2 rounded-md border transition-colors cursor-pointer space-y-1 ${
                              validSelectedAnomalyId === adv.id
                                ? 'border-amber-500 bg-amber-500/15'
                                : adv.is_sacred_name
                                  ? 'border-indigo-500/35 bg-indigo-500/[0.06] hover:border-amber-400'
                                  : 'border-amber-500/20 bg-amber-500/[0.04] hover:border-amber-400'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono-tabular font-semibold text-amber-900 dark:text-amber-200 shrink-0">
                                  L{adv.line_index + 1} · #{adv.letter_index + 1}
                                </span>
                                {adv.expected_char && (
                                  <span
                                    dir="rtl"
                                    className="font-stam text-sm font-bold text-[#1C1917] dark:text-[#F8F5EE] shrink-0"
                                  >
                                    {adv.expected_char}
                                  </span>
                                )}
                                {adv.is_sacred_name && <SacredNameBadge word={adv.sacred_name_word} />}
                              </div>
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-200 text-[10px] font-medium shrink-0">
                                {badgeText}
                              </span>
                            </div>
                            <p className="text-[10.5px] leading-snug text-[#57534E] dark:text-[#CBD5E1] break-words">
                              {adv.advisory_note_ka || t.anomalies[adv.anomaly_type].title}
                            </p>
                            {adv.anomaly_type !== 'chaser_missing' && (
                              <div className="flex justify-end">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenAnomalyChildTest(adv);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/35 text-[10px] font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-500/15 transition-colors"
                                >
                                  <Eye className="w-3 h-3 shrink-0" />
                                  <span>
                                    {lang === 'ka' ? 'ბავშვის ტესტი' : lang === 'he' ? 'בדיקת תינוק' : 'Child Test'}
                                  </span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Clickable Critical / Actionable Anomaly Cards — airy, calm spacing */}
        <div className="p-4 space-y-3 flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#94A3B8]">
            <span className="leading-snug">{t.studio.anomaliesList}</span>
            <span className="font-mono-tabular shrink-0">{criticalAnomalies.length}</span>
          </div>

          {criticalAnomalies.length === 0 ? (
            overallVerdict === 'provisional_clean' ? (
              <div className="p-4 rounded-xl border border-sky-500/25 bg-sky-500/[0.06] text-xs leading-relaxed text-sky-900 dark:text-sky-200 space-y-1">
                <div className="font-semibold">
                  {lang === 'ka'
                    ? 'წინასწარი: აშკარა კრიტიკული წუნი არ ჩანს'
                    : lang === 'he'
                      ? 'בדיקה ראשונית — לא נמצא פסול ברור'
                      : 'Provisional: No Critical Defects Detected'}
                </div>
                <p className="text-[11px] opacity-90">
                  {lang === 'ka'
                    ? 'საბოლოო כשר למהדרין დასკვნისთვის საჭიროა მაკრო ფოტო (5–7 სტრიქონი, ≥55px) და Live Gemini 4 ან .onnx ვერიფიკაცია.'
                    : lang === 'he'
                      ? 'לקביעת כשר למהדרין נדרש צילום מאקרו (5–7 שורות, ≥55px) ואימות Live Gemini 4 או .onnx.'
                      : 'Awarding Kosher Mehadrin requires a high-res macro capture (5–7 lines, ≥55px) verified by Live Gemini 4 or a loaded .onnx model.'}
                </p>
              </div>
            ) : (
              <div className="p-6 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-center text-xs leading-relaxed text-emerald-700 dark:text-emerald-300">
                {t.studio.noAnomalies}
              </div>
            )
          ) : (
            criticalAnomalies.slice(0, visibleAnomaliesLimit).map((anomaly, idx) => {
              const info = t.anomalies[anomaly.anomaly_type];
              const isSelected = validSelectedAnomalyId === anomaly.id;
              return (
                <div
                  key={anomaly.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectAnomalyAndZoom(anomaly)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectAnomalyAndZoom(anomaly);
                    }
                  }}
                  className={`w-full max-w-full text-left p-3.5 rounded-xl border transition-colors space-y-2.5 min-w-0 overflow-hidden cursor-pointer ${
                    anomaly.is_sacred_name
                      ? 'sacred-lock-glow bg-indigo-500/[0.05]'
                      : isSelected
                        ? 'border-[#9A7132] dark:border-[#D4AF6A] bg-[#9A7132]/[0.05] dark:bg-[#D4AF6A]/[0.08]'
                        : 'border-black/8 dark:border-white/9 hover:border-[#D4AF6A]/55 bg-[#FFFDF8] dark:bg-[#141A28]/70'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
                          #{idx + 1} · L{anomaly.line_index + 1}
                        </span>
                        <span
                          dir="rtl"
                          className="font-stam text-lg font-bold text-[#1C1917] dark:text-[#F8F5EE] leading-none"
                        >
                          {anomaly.expected_char}
                        </span>
                        {anomaly.second_char && (
                          <span className="text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
                            vs <span className="font-stam text-sm">{anomaly.second_char}</span>
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-medium leading-snug text-[#1C1917] dark:text-[#F8F5EE] break-words">
                        {info.title}
                      </div>
                    </div>
                    <StatusBadge verdict={anomaly.severity} lang={lang} showHebrew={false} compact />
                  </div>

                  {(anomaly.is_sacred_name || anomaly.arbitrator_verdict_json || anomaly.kesidran_irreparable) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {anomaly.is_sacred_name && <SacredNameBadge word={anomaly.sacred_name_word} />}
                      {anomaly.arbitrator_verdict_json && (
                        <ArbitratorBadge
                          model={anomaly.arbitrator_verdict_json.model_used}
                          source={anomaly.arbitrator_verdict_json.source}
                        />
                      )}
                      {anomaly.kesidran_irreparable && (
                        <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                          · פסול כסדרן
                        </span>
                      )}
                    </div>
                  )}

                  {(anomaly.arbitrator_verdict_json?.reasoning_ka || anomaly.advisory_note_ka) && (
                    <p className="text-[11px] leading-relaxed text-[#57534E] dark:text-[#94A3B8] line-clamp-2 break-words">
                      {anomaly.arbitrator_verdict_json?.reasoning_ka || anomaly.advisory_note_ka}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9A7132] dark:text-[#E8C98A] pt-1 border-t border-black/5 dark:border-white/6">
                    <span className="font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
                      Local: {(anomaly.local_confidence * 100).toFixed(0)}%
                      {anomaly.local_confidence < 0.5 &&
                        !anomaly.arbitrator_verdict_json &&
                        anomaly.child_test_status === 'pending' && (
                          <span className="ml-1.5 text-[10px] font-sans font-medium text-violet-700 dark:text-violet-300">
                            · {lang === 'ka' ? 'გადამოწმება' : lang === 'he' ? 'לאימות' : 'Review'}
                          </span>
                        )}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenAnomalyChildTest(anomaly);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#9A7132]/30 dark:border-[#D4AF6A]/35 hover:bg-[#9A7132]/12 dark:hover:bg-[#D4AF6A]/15 font-medium whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Eye className="w-3 h-3 shrink-0" />
                      <span>
                        {lang === 'ka' ? 'ბავშვის ტესტი' : lang === 'he' ? 'בדיקת תינוק' : 'Child Test'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {criticalAnomalies.length > visibleAnomaliesLimit && (
            <button
              type="button"
              onClick={() => setVisibleAnomaliesLimit((n) => n + 40)}
              className="w-full py-2 px-3 rounded-md border border-[#9A7132]/30 dark:border-[#D4AF6A]/30 text-xs font-medium text-[#9A7132] dark:text-[#E8C98A] hover:bg-[#D4AF6A]/10 transition-colors"
            >
              {lang === 'ka'
                ? `მეტის ჩვენება (+${Math.min(40, criticalAnomalies.length - visibleAnomaliesLimit)} / სულ ${criticalAnomalies.length})`
                : lang === 'he'
                  ? `הצג עוד (+${Math.min(40, criticalAnomalies.length - visibleAnomaliesLimit)} מתוך ${criticalAnomalies.length})`
                  : `Show More (+${Math.min(40, criticalAnomalies.length - visibleAnomaliesLimit)} of ${criticalAnomalies.length})`}
            </button>
          )}

          {/* Photo Inspection Limitations Checklist Card */}
          <div className="mt-4 p-3.5 rounded-xl border border-black/8 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02] space-y-2 text-[11px]">
            <div className="flex items-center gap-1.5 font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
              <Info className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
              <span>
                {lang === 'he'
                  ? 'מה שלא ניתן לבדוק מתמונה קדמית אחת'
                  : lang === 'en'
                    ? 'Photo Inspection Limitations (Cannot Verify From One Front Photo)'
                    : 'რაც ერთი წინა ფოტოდან ვერ შემოწმდება'}
              </span>
            </div>
            <ul className="space-y-1 text-[#57534E] dark:text-[#94A3B8] leading-snug pl-1">
              <li className="flex items-start gap-1.5">
                <span className="text-[#9A7132] dark:text-[#D4AF6A] shrink-0">•</span>
                <span>
                  {lang === 'he'
                    ? 'כיתוב בצד האחורי (שד"י)'
                    : lang === 'en'
                      ? 'Back-side inscription (שד"י)'
                      : 'უკანა მხარის წარწერა (שד"י)'}
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-[#9A7132] dark:text-[#D4AF6A] shrink-0">•</span>
                <span>
                  {lang === 'he'
                    ? 'נקבים מיקרוסקופיים בקלף מול האור (נקב)'
                    : lang === 'en'
                      ? 'Microscopic parchment pinholes held to light (נקב)'
                      : 'პერგამენტის მიკრო-ნახვრეტები სინათლეზე (נקב)'}
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-[#9A7132] dark:text-[#D4AF6A] shrink-0">•</span>
                <span>
                  {lang === 'he'
                    ? 'מדידה פיזית של גיליון עליון ותחתון (גיליונות)'
                    : lang === 'en'
                      ? 'Physical measurement of top/bottom parchment margins (גיליונות)'
                      : 'ფიზიკური ზედა/ქვედა მინდვრების გაზომვა (גיליונות)'}
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <span className="text-[#9A7132] dark:text-[#D4AF6A] shrink-0">•</span>
                <span>
                  {lang === 'he'
                    ? 'אישור הלכתי סופי בידי מגיה מוסמך (מגיה)'
                    : lang === 'en'
                      ? 'Final Halachic certification by an authorized Magiah (מגיה)'
                      : 'საბოლოო ჰალახური დადასტურება სერტიფიცირებული მაგიის (מגיה) მიერ'}
                </span>
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </div>
  );
};

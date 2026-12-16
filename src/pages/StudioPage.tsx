import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Eye,
  FileUp,
  Gauge,
  LayoutGrid,
  Play,
  Rows3,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CornerPoints,
  DocumentType,
  EngineSettings,
  HalachicDiffToken,
  HalachicVerdict,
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

  const { dibukCount, crackCount, escalatedCount, localVerifiedCount, estCost, diffCount } =
    useMemo(() => {
      let dibuk = 0;
      let crack = 0;
      let escalated = 0;
      for (const a of anomalies) {
        if (a.anomaly_type === 'body_dibuk' || a.anomaly_type === 'tagin_contact') dibuk++;
        if (a.anomaly_type === 'hefsek_crack') crack++;
        if (a.anomaly_type !== 'chaser_missing') escalated++;
      }
      let diffs = 0;
      for (const d of diffTokens) {
        if (d.status !== 'match') diffs++;
      }
      return {
        dibukCount: dibuk,
        crackCount: crack,
        escalatedCount: escalated,
        localVerifiedCount: Math.max(0, letters.length - escalated),
        estCost: estimateArbitratorCostUsd(escalated, settings.arbitratorModel),
        diffCount: diffs,
      };
    }, [anomalies, diffTokens, letters.length, settings.arbitratorModel]);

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
    <div className="flex flex-col lg:flex-row flex-1 min-h-0 lg:h-[calc(100dvh-56px)] lg:max-h-[calc(100dvh-56px)] w-full max-w-full overflow-hidden">
      {/* Mobile Adaptive Pane Switcher — concise non-clipping labels across KA/HE/EN */}
      <div className="shrink-0 flex lg:hidden items-center gap-1.5 p-2 border-b border-[#9A7132]/15 dark:border-[#D4AF6A]/15 bg-[#FFFDF8] dark:bg-[#111622] w-full max-w-full">
        {(
          [
            { id: 'controls', label: t.studio.mobileTabControls },
            { id: 'canvas', label: t.studio.mobileTabCanvas },
            { id: 'audit', label: `${t.studio.mobileTabAudit} (${anomalies.length})` },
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
        } lg:flex flex-1 min-w-0 min-h-0 flex-col max-w-full`}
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
                      return (
                        <button
                          key={letter.index}
                          type="button"
                          data-letter-idx={letter.index}
                          onClick={() => handleSelectLetterAndZoom(letter)}
                          title={`L${letter.lineIndex + 1} · #${letter.index + 1} · ${letter.predictedChar}`}
                          className={`min-w-[30px] h-7 px-1 rounded-md border font-stam text-base leading-none flex items-center justify-center transition-colors shrink-0 ${
                            isSelected
                              ? 'border-[#9A7132] dark:border-[#E8C98A] bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] font-bold'
                              : linkedAnomaly
                                ? linkedAnomaly.severity === 'pasul'
                                  ? 'border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300'
                                  : linkedAnomaly.severity === 'rabbi_review' ||
                                      linkedAnomaly.is_sacred_name
                                    ? 'border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                                    : 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                                : letter.isSacredName
                                  ? 'border-indigo-500/35 bg-indigo-500/[0.06] text-indigo-800 dark:text-indigo-200'
                                  : 'border-black/8 dark:border-white/8 bg-black/[0.02] dark:bg-white/[0.02] text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/65'
                          }`}
                        >
                          {letter.predictedChar}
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
                        const hasMismatch =
                          Boolean(letter.expectedChar) && letter.expectedChar !== letter.predictedChar;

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
                              title={`L${letter.lineIndex + 1} · #${letter.index + 1} · ${letter.predictedChar}${
                                letter.expectedChar ? ` (${letter.expectedChar})` : ''
                              } · ${Math.round(letter.localConfidence * 100)}%`}
                              className={`relative min-w-[34px] h-9 px-1.5 rounded-md border font-stam text-lg leading-none flex items-center justify-center transition-colors shrink-0 ${
                                isSelected
                                  ? 'border-[#9A7132] dark:border-[#E8C98A] bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] ring-2 ring-[#D4AF6A]/45 font-bold'
                                  : linkedAnomaly
                                    ? linkedAnomaly.severity === 'pasul'
                                      ? 'border-red-500/55 bg-red-500/12 text-red-700 dark:text-red-300 hover:border-red-400'
                                      : linkedAnomaly.severity === 'rabbi_review' ||
                                          linkedAnomaly.is_sacred_name
                                        ? 'border-violet-500/55 bg-violet-500/12 text-violet-700 dark:text-violet-300 hover:border-violet-400'
                                        : 'border-amber-500/55 bg-amber-500/12 text-amber-800 dark:text-amber-200 hover:border-amber-400'
                                    : letter.isSacredName
                                      ? 'border-indigo-500/40 bg-indigo-500/[0.06] text-indigo-800 dark:text-indigo-200 hover:border-[#D4AF6A]'
                                      : 'border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.025] text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/70'
                              }`}
                            >
                              <span>{letter.predictedChar}</span>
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
                              const hasMismatch =
                                Boolean(letter.expectedChar) &&
                                letter.expectedChar !== letter.predictedChar;

                              return (
                                <button
                                  key={letter.index}
                                  type="button"
                                  data-letter-idx={letter.index}
                                  onClick={() => handleSelectLetterAndZoom(letter)}
                                  title={`L${letter.lineIndex + 1} · #${letter.index + 1} · ${letter.predictedChar}${
                                    letter.expectedChar ? ` (${letter.expectedChar})` : ''
                                  }`}
                                  className={`relative min-w-[34px] h-9 px-1.5 rounded-md border font-stam text-lg leading-none flex items-center justify-center transition-colors shrink-0 ${
                                    isSelected
                                      ? 'border-[#9A7132] dark:border-[#E8C98A] bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] ring-2 ring-[#D4AF6A]/45 font-bold'
                                      : linkedAnomaly
                                        ? linkedAnomaly.severity === 'pasul'
                                          ? 'border-red-500/55 bg-red-500/12 text-red-700 dark:text-red-300 hover:border-red-400'
                                          : linkedAnomaly.severity === 'rabbi_review' ||
                                              linkedAnomaly.is_sacred_name
                                            ? 'border-violet-500/55 bg-violet-500/12 text-violet-700 dark:text-violet-300 hover:border-violet-400'
                                            : 'border-amber-500/55 bg-amber-500/12 text-amber-800 dark:text-amber-200 hover:border-amber-400'
                                        : letter.isSacredName
                                          ? 'border-indigo-500/40 bg-indigo-500/[0.06] text-indigo-800 dark:text-indigo-200 hover:border-[#D4AF6A]'
                                          : 'border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.025] text-[#1C1917] dark:text-[#F8F5EE] hover:border-[#D4AF6A]/70'
                                  }`}
                                >
                                  <span>{letter.predictedChar}</span>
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

          {/* Calm Efficiency & Cost Transparency Strip */}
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
            <span className="font-mono-tabular font-semibold">{escalatedCount}</span> ·{' '}
            <span>{t.studio.estCost}</span>{' '}
            <span className="font-mono-tabular font-semibold">{estCost}</span>
          </div>

          {/* Transparent Gemini API Error Surface */}
          {arbitratorErrors.length > 0 && (
            <div className="p-3 rounded-lg border border-amber-500/35 bg-amber-500/8 text-[11px] text-amber-900 dark:text-amber-200 space-y-1.5 break-words">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Gemini Arbitrator Notice</span>
              </div>
              <p className="leading-snug">{arbitratorErrors[0]}</p>
              <button
                type="button"
                onClick={onSwitchToOfflinePreviewAndRun}
                className="underline font-semibold text-[#9A7132] dark:text-[#E8C98A]"
              >
                {t.studio.runOfflinePreview}
              </button>
            </div>
          )}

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

        {/* Clickable Anomaly Cards — airy, calm spacing */}
        <div className="p-4 space-y-3 flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#94A3B8]">
            <span className="leading-snug">{t.studio.anomaliesList}</span>
            <span className="font-mono-tabular shrink-0">{anomalies.length}</span>
          </div>

          {anomalies.length === 0 ? (
            <div className="p-6 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-center text-xs leading-relaxed text-emerald-700 dark:text-emerald-300">
              {t.studio.noAnomalies}
            </div>
          ) : (
            anomalies.slice(0, visibleAnomaliesLimit).map((anomaly, idx) => {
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

                  {anomaly.arbitrator_verdict_json?.reasoning_ka && (
                    <p className="text-[11px] leading-relaxed text-[#57534E] dark:text-[#94A3B8] line-clamp-2 break-words">
                      {anomaly.arbitrator_verdict_json.reasoning_ka}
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

          {anomalies.length > visibleAnomaliesLimit && (
            <button
              type="button"
              onClick={() => setVisibleAnomaliesLimit((n) => n + 40)}
              className="w-full py-2 px-3 rounded-md border border-[#9A7132]/30 dark:border-[#D4AF6A]/30 text-xs font-medium text-[#9A7132] dark:text-[#E8C98A] hover:bg-[#D4AF6A]/10 transition-colors"
            >
              {lang === 'ka'
                ? `მეტის ჩვენება (+${Math.min(40, anomalies.length - visibleAnomaliesLimit)} / სულ ${anomalies.length})`
                : lang === 'he'
                  ? `הצג עוד (+${Math.min(40, anomalies.length - visibleAnomaliesLimit)} מתוך ${anomalies.length})`
                  : `Show More (+${Math.min(40, anomalies.length - visibleAnomaliesLimit)} of ${anomalies.length})`}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};

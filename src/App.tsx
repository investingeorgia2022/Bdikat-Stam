import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type {
  ActiveLearningSample,
  BillingCycle,
  CornerPoints,
  DefectTag,
  DocumentType,
  EngineSettings,
  HalachicDiffToken,
  HalachicVerdict,
  HolisticAuditResult,
  Inspection,
  Language,
  LetterAnomaly,
  OpticalMetrics,
  PaymentProvider,
  PhysicalCheck,
  PipelineProgress,
  PlanTier,
  Profile,
  ScriptStyle,
  SegmentedLetter,
  StamVaultItem,
  Subscription,
  ThemeMode,
  Transaction,
  UserRole,
  WorkspaceTab,
} from './types/stam';
import { TRANSLATIONS } from './i18n/translations';
import {
  CLASS_CHAR_TO_INDEX,
  DOCUMENT_PRESETS,
  getCanonicalLetterStream,
} from './halacha/canonicalTexts';
import {
  applyHolisticTranscriptionsToLetters,
  buildHalachicAudit,
  computeDiagnosticCounts,
  computeOverallVerdict,
  realignAfterArbitration,
} from './halacha/halachaEngine';
import { generateDemoParchment, type DemoGlyphTruth } from './engine/demoParchment';
import {
  decodeImageToCanvas,
  downscaleCanvasIfNeeded,
  readImageFromClipboard,
  type ImageSourceKind,
  type LoadedImageMeta,
} from './engine/imageLoader';
import {
  buildIsolatedCropsForLetter,
  hydrateAnomaliesCropsAsync,
  initOpenCVBackground,
  runStage1And2Async,
  type CropScratchContext,
} from './engine/visionEngine';
import { PipelinePerfTracer, yieldToMain } from './engine/perfTracer';
import {
  getOnnxState,
  loadLocalOnnxModel,
  screenLettersLocally,
  unloadLocalOnnxModel,
  type OnnxRuntimeState,
} from './engine/onnxScreener';
import {
  fetchArbitratorHealth,
  runBlindArbitratorBatch,
  runHolisticAudit,
  testArbitratorConnection,
} from './engine/arbitratorClient';
import { Repository, computeNextCheckDue } from './services/repository';
import { canRunHybridScan } from './services/monetization';

import { TopBar } from './components/TopBar';
import { ChildTestModal } from './components/ChildTestModal';
import { PhysicalCheckModal } from './components/PhysicalCheckModal';
import { CertificateModal } from './components/CertificateModal';
import { MacroCameraModal } from './components/MacroCameraModal';
import { AuthModal } from './components/AuthModal';
import { StudioPage } from './pages/StudioPage';
import { VaultPage } from './pages/VaultPage';
import { DatasetLabPage } from './pages/DatasetLabPage';
import { BillingPage } from './pages/BillingPage';
import { SettingsPage } from './pages/SettingsPage';

const DEFAULT_CORNERS: CornerPoints = [
  { x: 0.0, y: 0.0 },
  { x: 1.0, y: 0.0 },
  { x: 1.0, y: 1.0 },
  { x: 0.0, y: 1.0 },
];

const DEFAULT_SETTINGS: EngineSettings = {
  adaptiveC: 10,
  blurThreshold: 110,
  glareThresholdPct: 4.5,
  dibukWidthRatio: 1.7,
  localConfidenceGate: 0.95,
  arbitratorModel: 'gemini-4-hydrogen',
  arbitratorMode: 'live',
  expertOverrideBlur: false,
  torahLinesPreset: 42,
  tefillinParshaPreset: 'shema',
  megillahPreset: 'hamelech',
};

export default function App() {
  const [lang, setLang] = useState<Language>('ka');
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('studio');

  // Persisted SaaS state (IndexedDB Instant Preview)
  const [profile, setProfile] = useState<Profile>({
    id: 'sofer-demo-001',
    email: 'sofer.david@ktavvault.studio',
    full_name: 'რაბი დავით ბენ-შლომო',
    role: 'sofer',
    sofer_license_id: 'VAAD-STAM-4821',
    default_script: 'beis_yosef',
    plan_tier: 'sofer_pro',
    credits_balance: 14,
    scans_used_this_month: 2,
    created_at: new Date().toISOString(),
  });
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [vaultItems, setVaultItems] = useState<StamVaultItem[]>([]);
  const [samples, setSamples] = useState<ActiveLearningSample[]>([]);

  // Engine readiness flags
  const [opencvReady, setOpencvReady] = useState(false);
  const [onnxState, setOnnxState] = useState<OnnxRuntimeState>(getOnnxState());
  const [arbitratorConfigured, setArbitratorConfigured] = useState(true);

  // Studio inspection state
  const [docType, setDocType] = useState<DocumentType>('mezuzah');
  const [scriptStyle, setScriptStyle] = useState<ScriptStyle>('beis_yosef');
  const [settings, setSettings] = useState<EngineSettings>(DEFAULT_SETTINGS);
  const [corners, setCorners] = useState<CornerPoints>(DEFAULT_CORNERS);
  const [activeVaultItemId, setActiveVaultItemId] = useState<string | null>(null);

  const sourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const demoTruthRef = useRef<DemoGlyphTruth[] | undefined>(undefined);
  const cropContextRef = useRef<CropScratchContext | null>(null);
  const pipelineRunIdRef = useRef(0);
  const settingsDebounceRef = useRef<number | null>(null);

  const [dewarpedCanvas, setDewarpedCanvas] = useState<HTMLCanvasElement | null>(null);
  const [binaryCanvas, setBinaryCanvas] = useState<HTMLCanvasElement | null>(null);
  const [skeletonCanvas, setSkeletonCanvas] = useState<HTMLCanvasElement | null>(null);
  const [opticalMetrics, setOpticalMetrics] = useState<OpticalMetrics | null>(null);
  const [letters, setLetters] = useState<SegmentedLetter[]>([]);
  const [anomalies, setAnomalies] = useState<LetterAnomaly[]>([]);
  const [holisticAudit, setHolisticAudit] = useState<HolisticAuditResult | null>(null);
  const [diffTokens, setDiffTokens] = useState<HalachicDiffToken[]>([]);
  const [overallVerdict, setOverallVerdict] = useState<HalachicVerdict>('needs_repair');
  const [kesidranIrreparable, setKesidranIrreparable] = useState(false);
  const [sacredNameAlerts, setSacredNameAlerts] = useState(0);
  const [currentInspection, setCurrentInspection] = useState<Inspection | null>(null);
  const [physicalCheck, setPhysicalCheck] = useState<PhysicalCheck | null>(null);
  const [savedToVault, setSavedToVault] = useState(false);

  const [progress, setProgress] = useState<PipelineProgress>({
    active: false,
    stage: 0,
    label: '',
    arbitratorDone: 0,
    arbitratorTotal: 0,
  });
  const progressThrottleRef = useRef<{
    lastTs: number;
    active: boolean;
    stage: number;
    percent: number;
    done: number;
    total: number;
  }>({
    lastTs: 0,
    active: false,
    stage: 0,
    percent: 0,
    done: 0,
    total: 0,
  });

  const pushScanProgress = useCallback((next: PipelineProgress, force = false) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = progressThrottleRef.current;
    const pct = next.percent ?? 0;
    // Skip completely redundant idle resets when already idle at the same state
    if (!next.active && !prev.active && prev.stage === next.stage && prev.percent === pct) {
      return;
    }
    const isStateTransition =
      force ||
      prev.active !== next.active ||
      prev.stage !== next.stage ||
      prev.total !== next.arbitratorTotal ||
      !next.active ||
      pct <= 10 ||
      pct >= 98;

    if (!isStateTransition) {
      const pctDelta = Math.abs(pct - prev.percent);
      const doneChanged = next.arbitratorDone !== prev.done;
      const elapsed = now - prev.lastTs;
      // Skip duplicate or ultra-rapid sub-2% intermediate ticks that flood React renders
      if (!doneChanged && pctDelta < 2 && elapsed < 90) {
        return;
      }
      if (!doneChanged && pctDelta === 0 && elapsed < 140) {
        return;
      }
    }

    progressThrottleRef.current = {
      lastTs: now,
      active: next.active,
      stage: next.stage,
      percent: pct,
      done: next.arbitratorDone,
      total: next.arbitratorTotal,
    };
    setProgress(next);
  }, []);
  const [arbitratorErrors, setArbitratorErrors] = useState<string[]>([]);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [loadedImageMeta, setLoadedImageMeta] = useState<LoadedImageMeta | null>(null);

  // Modals
  const [childTestAnomaly, setChildTestAnomaly] = useState<LetterAnomaly | null>(null);
  const [showPhysicalModal, setShowPhysicalModal] = useState(false);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showQuotaGate, setShowQuotaGate] = useState(false);

  // Apply dual theme class & RTL direction dynamically
  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') html.classList.add('dark');
    else html.classList.remove('dark');
  }, [theme]);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = TRANSLATIONS[lang].dir;
  }, [lang]);

  const nextPaintFrame = () => yieldToMain(true);

  const cancelPendingSettingsDebounce = useCallback(() => {
    if (settingsDebounceRef.current !== null) {
      window.clearTimeout(settingsDebounceRef.current);
      settingsDebounceRef.current = null;
    }
  }, []);

  // Clean up any pending settings slider debounce timer on unmount
  useEffect(() => {
    return () => {
      cancelPendingSettingsDebounce();
    };
  }, [cancelPendingSettingsDebounce]);

  // Execute Stage 1–3 cooperative async local + ONNX analysis with cancellation & phase timing
  const runLocalStages = useCallback(
    async (
      srcCanvas: HTMLCanvasElement,
      targetDocType: DocumentType,
      targetScript: ScriptStyle,
      targetCorners: CornerPoints,
      targetSettings: EngineSettings,
      truth?: DemoGlyphTruth[],
      onStageProgress?: (stage: 1 | 2 | 3, percent: number, label: string) => void,
      explicitRunId?: number
    ) => {
      const runId = explicitRunId ?? ++pipelineRunIdRef.current;
      const isCancelled = () => pipelineRunIdRef.current !== runId;
      const tracer = new PipelinePerfTracer(`LocalStages(${targetDocType})`);

      const s12 = await runStage1And2Async(
        srcCanvas,
        targetCorners,
        targetSettings,
        targetScript,
        truth,
        {
          tracer,
          isCancelled,
          onPhaseProgress: (stage, pct, label) => {
            if (!isCancelled()) onStageProgress?.(stage, pct, label);
          },
        }
      );

      if (s12.cancelled || isCancelled()) {
        tracer.finish();
        return null;
      }

      cropContextRef.current = s12.cropContext;
      setDewarpedCanvas(s12.dewarpedCanvas);
      setBinaryCanvas(s12.binaryCanvas);
      setSkeletonCanvas(s12.skeletonCanvas);
      setOpticalMetrics(s12.opticalMetrics);

      onStageProgress?.(3, 66, 'Stage 3 · Local Screening & Letter Classification...');
      await yieldToMain();
      if (isCancelled()) {
        tracer.finish();
        return null;
      }

      const canonical = getCanonicalLetterStream(
        targetDocType,
        targetSettings.tefillinParshaPreset
      );
      const s3 = await screenLettersLocally(
        s12.letters,
        targetSettings,
        canonical.chars,
        truth,
        {
          tracer,
          isCancelled,
          onProgress: (done, total) => {
            if (isCancelled() || total <= 0) return;
            const pct = Math.round(66 + (done / total) * 18);
            onStageProgress?.(3, pct, `Stage 3 · Screening (${done}/${total})...`);
          },
        }
      );

      if (s3.cancelled || isCancelled()) {
        tracer.finish();
        return null;
      }
      tracer.startPhase('Stage 3: Halachic Audit & Alignment');
      const inspectionId = `insp-${Date.now()}`;
      const audit = buildHalachicAudit(
        inspectionId,
        targetDocType,
        targetScript,
        s3.screened,
        targetSettings.tefillinParshaPreset,
        s12.opticalMetrics.medianLetterHeightPx,
        s12.opticalMetrics,
        s3.screened.some((l) => l.recognitionSource === 'onnx')
      );
      tracer.endPhase(`${audit.anomalies.length} flags`);

      if (isCancelled()) {
        tracer.finish();
        return null;
      }

      setLetters(audit.enrichedLetters);

      // Lazily hydrate true neighbor-masked PNG crops ONLY for flagged anomalies (yielded in batches of 6)
      tracer.startPhase('Stage 2b: Anomaly Neighbor-Masked Crops');
      const hydratedAnomalies = await hydrateAnomaliesCropsAsync(
        audit.anomalies,
        audit.enrichedLetters,
        s12.cropContext,
        {
          maxEagerCount: 80,
          isCancelled,
          onProgress: (done, total) => {
            if (isCancelled() || total <= 0) return;
            const pct = Math.round(84 + (done / total) * 14);
            onStageProgress?.(3, pct, `Stage 3 · Isolating Anomaly Crops (${done}/${total})...`);
          },
        }
      );
      tracer.endPhase(`${Math.min(audit.anomalies.length, 80)} hydrated`);

      if (isCancelled()) {
        tracer.finish();
        return null;
      }

      setAnomalies(hydratedAnomalies);
      setDiffTokens(audit.diffTokens);
      setOverallVerdict(audit.verdict);
      setKesidranIrreparable(audit.kesidranIrreparable);
      setSacredNameAlerts(audit.sacredNameAlerts);
      setSavedToVault(false);

      const snapshotDataUrl = s12.dewarpedCanvas.toDataURL('image/jpeg', 0.82);
      const localCounts = computeDiagnosticCounts(
        hydratedAnomalies,
        audit.diffTokens,
        audit.enrichedLetters
      );
      const insp: Inspection = {
        id: inspectionId,
        item_id: activeVaultItemId,
        user_id: profile.id,
        document_type: targetDocType,
        script_style: targetScript,
        verdict: audit.verdict,
        optical_blur_score: s12.opticalMetrics.blurVariance,
        optical_glare_pct: s12.opticalMetrics.glarePct,
        median_letter_height_px: s12.opticalMetrics.medianLetterHeightPx,
        total_letters: audit.enrichedLetters.length,
        escalated_letters_count: hydratedAnomalies.filter(
          (a) => a.anomaly_type !== 'chaser_missing' && !a.is_advisory
        ).length,
        arbitrator_model: targetSettings.arbitratorModel,
        dibuk_count: localCounts.dibukCount,
        crack_count: localCounts.crackCount,
        missing_extra_count: localCounts.missingExtraCount,
        kesidran_irreparable: audit.kesidranIrreparable,
        sacred_name_alerts: audit.sacredNameAlerts,
        notes: '',
        certificate_code: `KVS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        snapshot_data_url: snapshotDataUrl,
        created_at: new Date().toISOString(),
      };
      setCurrentInspection(insp);
      onStageProgress?.(3, 100, 'Stage 1–3 · Complete');
      tracer.finish();

      return {
        inspection: insp,
        letters: audit.enrichedLetters,
        anomalies: hydratedAnomalies,
        opticalMetrics: s12.opticalMetrics,
        dewarpedCanvas: s12.dewarpedCanvas,
      };
    },
    [activeVaultItemId, profile.id]
  );

  // Load pre-seeded demo Mezuzah parchment immediately on mount + hydrate IndexedDB + init engines
  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        const [dbData, health] = await Promise.all([
          Repository.init(),
          fetchArbitratorHealth(),
        ]);
        if (!mounted) return;
        setProfile(dbData.profile);
        setSubscription(dbData.subscription);
        setTransactions(dbData.transactions);
        setVaultItems(dbData.vaultItems);
        setSamples(dbData.samples);
        setArbitratorConfigured(health.configured);

        // Load pre-loaded interactive Mezuzah parchment specimen immediately
        const demo = generateDemoParchment('mezuzah', 'beis_yosef');
        sourceCanvasRef.current = demo.canvas;
        demoTruthRef.current = demo.glyphs;
        setDewarpedCanvas(demo.canvas);
        setLoadedImageMeta({
          fileName: 'sample-mezuzah-beis-yosef.png',
          originalWidth: demo.canvas.width,
          originalHeight: demo.canvas.height,
          processedWidth: demo.canvas.width,
          processedHeight: demo.canvas.height,
          wasDownscaled: false,
          source: 'sample',
        });
        await yieldToMain(true);
        if (!mounted) return;

        await runLocalStages(
          demo.canvas,
          'mezuzah',
          'beis_yosef',
          DEFAULT_CORNERS,
          DEFAULT_SETTINGS,
          demo.glyphs,
          undefined,
          ++pipelineRunIdRef.current
        );

        // Defer OpenCV.js WASM download slightly so initial render & interaction stay buttery smooth
        window.setTimeout(() => {
          if (!mounted) return;
          initOpenCVBackground()
            .then((res) => {
              if (mounted && res === 'ready') setOpencvReady(true);
            })
            .catch(() => {
              // Deterministic TS fallback remains active
            });
        }, 1200);
      } catch (err: unknown) {
        console.error('[KtavPerf] Bootstrap error:', err);
        if (mounted) {
          setImageError(
            err instanceof Error ? err.message : 'Studio initialization encountered an error.'
          );
        }
      }
    }

    void bootstrap();
    return () => {
      mounted = false;
      pipelineRunIdRef.current += 1;
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadSpecimenFor = useCallback(
    async (
      nextDoc: DocumentType,
      nextScript: ScriptStyle,
      overrideSettings?: EngineSettings
    ) => {
      cancelPendingSettingsDebounce();
      const runId = ++pipelineRunIdRef.current;
      const isCancelled = () => pipelineRunIdRef.current !== runId;
      const activeSettings = overrideSettings || settings;
      setImageLoading(true);
      setImageError(null);
      pushScanProgress(
        {
          active: false,
          stage: 0,
          percent: 0,
          label: '',
          arbitratorDone: 0,
          arbitratorTotal: 0,
        },
        true
      );
      try {
        const demo = generateDemoParchment(
          nextDoc,
          nextScript,
          activeSettings.tefillinParshaPreset
        );
        if (isCancelled()) return;
        sourceCanvasRef.current = demo.canvas;
        demoTruthRef.current = demo.glyphs;
        setCorners(DEFAULT_CORNERS);
        setArbitratorErrors([]);
        setHolisticAudit(null);
        setLoadedImageMeta({
          fileName: `sample-${nextDoc}-${nextScript}.png`,
          originalWidth: demo.canvas.width,
          originalHeight: demo.canvas.height,
          processedWidth: demo.canvas.width,
          processedHeight: demo.canvas.height,
          wasDownscaled: false,
          source: 'sample',
        });
        await runLocalStages(
          demo.canvas,
          nextDoc,
          nextScript,
          DEFAULT_CORNERS,
          activeSettings,
          demo.glyphs,
          undefined,
          runId
        );
      } catch (err: unknown) {
        if (!isCancelled()) {
          setImageError(err instanceof Error ? err.message : 'Failed to load sample parchment.');
        }
      } finally {
        if (!isCancelled()) {
          setImageLoading(false);
        }
      }
    },
    [cancelPendingSettingsDebounce, pushScanProgress, runLocalStages, settings]
  );

  const handleChangeDocType = (nextDoc: DocumentType) => {
    setDocType(nextDoc);
    setActiveVaultItemId(null);
    setPhysicalCheck(null);
    loadSpecimenFor(nextDoc, scriptStyle);
  };

  const handleChangeScriptStyle = (nextScript: ScriptStyle) => {
    setScriptStyle(nextScript);
    loadSpecimenFor(docType, nextScript);
  };

  const handleUploadFile = useCallback(
    async (file: File, source: ImageSourceKind = 'upload'): Promise<boolean> => {
      cancelPendingSettingsDebounce();
      const runId = ++pipelineRunIdRef.current;
      const isCancelled = () => pipelineRunIdRef.current !== runId;
      setImageLoading(true);
      setImageError(null);
      try {
        const decoded = await decodeImageToCanvas(file, {
          fileName: file.name,
          source,
        });
        if (isCancelled()) return false;

        // Paint the uploaded parchment immediately onto the canvas before scanning begins
        sourceCanvasRef.current = decoded.canvas;
        demoTruthRef.current = undefined;
        setDewarpedCanvas(decoded.canvas);
        setAnomalies([]);
        setLetters([]);
        setHolisticAudit(null);
        setCorners(DEFAULT_CORNERS);
        setArbitratorErrors([]);
        setLoadedImageMeta({
          fileName: decoded.fileName,
          originalWidth: decoded.originalWidth,
          originalHeight: decoded.originalHeight,
          processedWidth: decoded.processedWidth,
          processedHeight: decoded.processedHeight,
          wasDownscaled: decoded.wasDownscaled,
          source: decoded.source,
        });
        setImageLoading(false);

        pushScanProgress(
          {
            active: true,
            stage: 1,
            percent: 6,
            label: 'Stage 1 · Preparing Optical Gate...',
            arbitratorDone: 0,
            arbitratorTotal: 0,
          },
          true
        );
        await nextPaintFrame();
        if (isCancelled()) return false;

        const res = await runLocalStages(
          decoded.canvas,
          docType,
          scriptStyle,
          DEFAULT_CORNERS,
          settings,
          undefined,
          (stage, percent, label) => {
            if (isCancelled()) return;
            pushScanProgress({
              active: true,
              stage,
              percent,
              label,
              arbitratorDone: 0,
              arbitratorTotal: 0,
            });
          },
          runId
        );

        if (!res || isCancelled()) return false;

        pushScanProgress(
          {
            active: false,
            stage: 0,
            percent: 100,
            label: '',
            arbitratorDone: 0,
            arbitratorTotal: 0,
          },
          true
        );
        return true;
      } catch (err: unknown) {
        if (!isCancelled()) {
          pushScanProgress(
            { active: false, stage: 0, percent: 0, label: '', arbitratorDone: 0, arbitratorTotal: 0 },
            true
          );
          setImageError(
            err instanceof Error
              ? err.message
              : 'Unable to load image. Please choose a valid JPEG, PNG, or WebP photo.'
          );
        }
        return false;
      } finally {
        if (!isCancelled()) {
          setImageLoading(false);
        }
      }
    },
    [cancelPendingSettingsDebounce, docType, pushScanProgress, runLocalStages, scriptStyle, settings]
  );

  const handlePasteFromClipboard = useCallback(async (): Promise<boolean> => {
    setImageError(null);
    try {
      const file = await readImageFromClipboard();
      return await handleUploadFile(file, 'paste');
    } catch (err: unknown) {
      const code = err instanceof Error ? err.message : '';
      const copy = TRANSLATIONS[lang].studio;
      if (code === 'CLIPBOARD_EMPTY') {
        setImageError(copy.pasteEmptyHint);
      } else {
        setImageError(copy.pasteFallbackHint);
      }
      return false;
    }
  }, [handleUploadFile, lang]);

  // Global Ctrl+V / Cmd+V clipboard image paste listener when Studio is active
  useEffect(() => {
    if (activeTab !== 'studio') return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            const ext = item.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            const file = new File([blob], blob.name || `pasted-parchment.${ext}`, {
              type: item.type,
            });
            void handleUploadFile(file, 'paste');
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeTab, handleUploadFile]);

  const handleCameraCapture = async (canvas: HTMLCanvasElement) => {
    cancelPendingSettingsDebounce();
    const runId = ++pipelineRunIdRef.current;
    const isCancelled = () => pipelineRunIdRef.current !== runId;
    setImageLoading(true);
    setImageError(null);
    try {
      const normalized = downscaleCanvasIfNeeded(
        canvas,
        `macro-capture-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.jpg`,
        'camera'
      );
      sourceCanvasRef.current = normalized.canvas;
      demoTruthRef.current = undefined;
      setDewarpedCanvas(normalized.canvas);
      setAnomalies([]);
      setLetters([]);
      setHolisticAudit(null);
      setCorners(DEFAULT_CORNERS);
      setArbitratorErrors([]);
      setLoadedImageMeta({
        fileName: normalized.fileName,
        originalWidth: normalized.originalWidth,
        originalHeight: normalized.originalHeight,
        processedWidth: normalized.processedWidth,
        processedHeight: normalized.processedHeight,
        wasDownscaled: normalized.wasDownscaled,
        source: 'camera',
      });
      setImageLoading(false);

      pushScanProgress(
        {
          active: true,
          stage: 1,
          percent: 6,
          label: 'Stage 1 · Preparing Optical Gate...',
          arbitratorDone: 0,
          arbitratorTotal: 0,
        },
        true
      );
      await nextPaintFrame();
      if (isCancelled()) return;

      const res = await runLocalStages(
        normalized.canvas,
        docType,
        scriptStyle,
        DEFAULT_CORNERS,
        settings,
        undefined,
        (stage, percent, label) => {
          if (isCancelled()) return;
          pushScanProgress({
            active: true,
            stage,
            percent,
            label,
            arbitratorDone: 0,
            arbitratorTotal: 0,
          });
        },
        runId
      );

      if (!res || isCancelled()) return;

      pushScanProgress(
        {
          active: false,
          stage: 0,
          percent: 100,
          label: '',
          arbitratorDone: 0,
          arbitratorTotal: 0,
        },
        true
      );
    } catch (err: unknown) {
      if (!isCancelled()) {
        pushScanProgress(
          { active: false, stage: 0, percent: 0, label: '', arbitratorDone: 0, arbitratorTotal: 0 },
          true
        );
        setImageError(err instanceof Error ? err.message : 'Failed to process captured camera frame.');
      }
    } finally {
      if (!isCancelled()) {
        setImageLoading(false);
      }
    }
  };

  const handleApplyDewarp = async () => {
    if (!sourceCanvasRef.current) return;
    cancelPendingSettingsDebounce();
    const runId = ++pipelineRunIdRef.current;
    const isCancelled = () => pipelineRunIdRef.current !== runId;
    pushScanProgress(
      {
        active: true,
        stage: 1,
        percent: 10,
        label: 'Stage 1 · Applying Perspective Dewarp...',
        arbitratorDone: 0,
        arbitratorTotal: 0,
      },
      true
    );
    await nextPaintFrame();
    if (isCancelled()) return;
    let completed = false;
    try {
      const res = await runLocalStages(
        sourceCanvasRef.current,
        docType,
        scriptStyle,
        corners,
        settings,
        demoTruthRef.current,
        (stage, percent, label) => {
          if (isCancelled()) return;
          pushScanProgress({
            active: true,
            stage,
            percent,
            label,
            arbitratorDone: 0,
            arbitratorTotal: 0,
          });
        },
        runId
      );
      completed = Boolean(res);
    } catch {
      // Handled by finally cleanup
    } finally {
      if (!isCancelled()) {
        pushScanProgress(
          {
            active: false,
            stage: 0,
            percent: completed ? 100 : 0,
            label: '',
            arbitratorDone: 0,
            arbitratorTotal: 0,
          },
          true
        );
      }
    }
  };

  const handleResetCorners = async () => {
    setCorners(DEFAULT_CORNERS);
    if (!sourceCanvasRef.current) return;
    cancelPendingSettingsDebounce();
    const runId = ++pipelineRunIdRef.current;
    const isCancelled = () => pipelineRunIdRef.current !== runId;
    pushScanProgress(
      {
        active: true,
        stage: 1,
        percent: 10,
        label: 'Stage 1 · Resetting Perspective & Scanning...',
        arbitratorDone: 0,
        arbitratorTotal: 0,
      },
      true
    );
    await nextPaintFrame();
    if (isCancelled()) return;
    let completed = false;
    try {
      const res = await runLocalStages(
        sourceCanvasRef.current,
        docType,
        scriptStyle,
        DEFAULT_CORNERS,
        settings,
        demoTruthRef.current,
        (stage, percent, label) => {
          if (isCancelled()) return;
          pushScanProgress({
            active: true,
            stage,
            percent,
            label,
            arbitratorDone: 0,
            arbitratorTotal: 0,
          });
        },
        runId
      );
      completed = Boolean(res);
    } catch {
      // Handled by finally cleanup
    } finally {
      if (!isCancelled()) {
        pushScanProgress(
          {
            active: false,
            stage: 0,
            percent: completed ? 100 : 0,
            label: '',
            arbitratorDone: 0,
            arbitratorTotal: 0,
          },
          true
        );
      }
    }
  };

  // Full 4-Stage Pipeline Execution including Quota Gate + Blind Gemini 4 Vision Arbitration
  const executeFullPipeline = async (overrideMode?: EngineSettings['arbitratorMode']) => {
    if (!sourceCanvasRef.current) return;
    const quota = canRunHybridScan(profile);
    if (!quota.allowed) {
      setShowQuotaGate(true);
      return;
    }

    cancelPendingSettingsDebounce();
    const runId = ++pipelineRunIdRef.current;
    const isCancelled = () => pipelineRunIdRef.current !== runId;

    const effectiveSettings: EngineSettings = overrideMode
      ? { ...settings, arbitratorMode: overrideMode }
      : settings;

    setArbitratorErrors([]);
    pushScanProgress(
      {
        active: true,
        stage: 1,
        percent: 8,
        label: 'Stage 1–3 · Optical Gate, Topology & Local Screening...',
        arbitratorDone: 0,
        arbitratorTotal: 0,
      },
      true
    );
    await nextPaintFrame();

    try {
      const localResult = await runLocalStages(
        sourceCanvasRef.current,
        docType,
        scriptStyle,
        corners,
        effectiveSettings,
        demoTruthRef.current,
        (stage, localPct, label) => {
          if (isCancelled()) return;
          // Map local stages 1–3 cleanly into 8% -> 40% of the full 4-stage progress sweep
          const scaledPct = Math.round(8 + (localPct / 100) * 32);
          pushScanProgress({
            active: true,
            stage,
            percent: scaledPct,
            label,
            arbitratorDone: 0,
            arbitratorTotal: 0,
          });
        },
        runId
      );

      if (!localResult || isCancelled()) {
        return;
      }

      if (localResult.opticalMetrics.blockedByGate) {
        pushScanProgress(
          { active: false, stage: 0, percent: 0, label: '', arbitratorDone: 0, arbitratorTotal: 0 },
          true
        );
        return;
      }

      // Consume scan/credit
      const updatedProfile = await Repository.recordScanConsumption(profile, quota.willConsumeCredit);
      if (isCancelled()) return;
      setProfile(updatedProfile);

      // Holistic Multi-Strip STAM Audit Pass (full-page layout + 3-4 overlapping horizontal strips)
      pushScanProgress(
        {
          active: true,
          stage: 4,
          percent: 42,
          label: `Holistic STAM Audit · ${effectiveSettings.arbitratorModel} (${effectiveSettings.arbitratorMode})...`,
          arbitratorDone: 0,
          arbitratorTotal: 0,
        },
        true
      );

      let workingLetters = localResult.letters;
      let workingAnomalies = localResult.anomalies;
      let holisticResult: HolisticAuditResult | null = null;
      const collectedErrors: string[] = [];

      const holisticRes = await runHolisticAudit({
        canvas: localResult.dewarpedCanvas,
        letters: workingLetters,
        docType,
        scriptStyle,
        expectedLineCount: docType === 'mezuzah' ? 22 : undefined,
        model: effectiveSettings.arbitratorModel,
        mode: effectiveSettings.arbitratorMode,
        opticalMetrics: localResult.opticalMetrics,
      });

      if (isCancelled()) return;

      if (holisticRes.error) {
        collectedErrors.push(holisticRes.error);
      }

      if (holisticRes.result) {
        holisticResult = holisticRes.result;
        setHolisticAudit(holisticResult);

        // Apply verified Holistic line transcriptions onto segmented letters when available
        if (holisticResult.literal_line_transcriptions.length > 0) {
          workingLetters = applyHolisticTranscriptionsToLetters(workingLetters, holisticResult);
          const rebuilt = buildHalachicAudit(
            localResult.inspection.id,
            docType,
            scriptStyle,
            workingLetters,
            effectiveSettings.tefillinParshaPreset,
            localResult.opticalMetrics.medianLetterHeightPx,
            localResult.opticalMetrics,
            holisticResult.source === 'gemini_live' || onnxState.loaded
          );
          workingLetters = rebuilt.enrichedLetters;
          workingAnomalies = rebuilt.anomalies;
          if (cropContextRef.current && workingAnomalies.length > 0) {
            workingAnomalies = await hydrateAnomaliesCropsAsync(
              workingAnomalies,
              workingLetters,
              cropContextRef.current,
              { isCancelled }
            );
            if (isCancelled()) return;
          }
          setLetters(workingLetters);
          setDiffTokens(rebuilt.diffTokens);
        }

        // Convert high-severity Holistic visual_risk_spots into Stage 4 Blind Child Test suspects
        const existingIdx = new Set(workingAnomalies.map((a) => a.letter_index));
        const severeSpots = holisticResult.visual_risk_spots.filter(
          (spot) =>
            spot.severity !== 'verify_macro' &&
            (spot.risk_type === 'possible_dibuk' ||
              spot.risk_type === 'possible_crack' ||
              spot.risk_type === 'shape_check')
        );
        const canvasW = Math.max(1, localResult.dewarpedCanvas.width);
        let holisticSuspectsAdded = 0;

        for (const spot of severeSpots) {
          if (holisticSuspectsAdded >= 8) break;
          const targetLineIdx = Math.max(0, spot.line_number - 1);
          const targetX = (spot.approx_x_pct / 100) * canvasW;
          const lineCandidates = workingLetters.filter((l) => l.lineIndex === targetLineIdx);
          const pool = lineCandidates.length > 0 ? lineCandidates : workingLetters;
          if (pool.length === 0) continue;

          let nearest = pool[0];
          let bestDist = Infinity;
          for (const candidate of pool) {
            const cx = candidate.bbox.x + candidate.bbox.w / 2;
            const d = Math.abs(cx - targetX);
            if (d < bestDist) {
              bestDist = d;
              nearest = candidate;
            }
          }

          if (existingIdx.has(nearest.index)) continue;
          existingIdx.add(nearest.index);
          holisticSuspectsAdded++;

          const isSmallSpotCrop = Math.max(nearest.bbox.w, nearest.bbox.h) < 64;
          const mappedType: LetterAnomaly['anomaly_type'] =
            spot.risk_type === 'possible_dibuk'
              ? 'body_dibuk'
              : spot.risk_type === 'possible_crack'
                ? 'hefsek_crack'
                : 'confusable_form';
          const mappedSev: HalachicVerdict =
            spot.severity === 'pasul'
              ? isSmallSpotCrop || nearest.localConfidence < 0.5
                ? 'rabbi_review'
                : 'pasul'
              : spot.severity === 'rabbi_review'
                ? 'rabbi_review'
                : 'needs_repair';

          workingAnomalies = [
            ...workingAnomalies,
            {
              id: `anom-${localResult.inspection.id}-holistic-${nearest.index}`,
              inspection_id: localResult.inspection.id,
              letter_index: nearest.index,
              line_index: nearest.lineIndex,
              expected_char: nearest.expectedChar || nearest.predictedChar,
              detected_char: nearest.predictedChar,
              second_char: nearest.secondChar,
              second_prob: nearest.secondProb,
              bbox_json: nearest.bbox,
              anomaly_type: mappedType,
              severity: nearest.isSacredName ? 'rabbi_review' : mappedSev,
              local_confidence: nearest.localConfidence,
              arbitrator_verdict_json: null,
              child_test_status: 'pending',
              is_sacred_name: nearest.isSacredName,
              sacred_name_word: nearest.sacredNameWord,
              kesidran_irreparable: false,
              advisory_note_ka: spot.note_ka,
              resolved: false,
              composite_384_b64: nearest.composite384B64,
              binary_64_b64: nearest.binary64B64,
              color_crop_b64: nearest.colorCropB64,
              skeleton_crop_b64: nearest.skeletonCropB64,
            },
          ];
        }
      }

      // Stage 4: Targeted Blind Single-Letter "Child Test" (384x192, zero surrounding context)
      const isLiveArbitratorActive =
        effectiveSettings.arbitratorMode === 'live' && arbitratorConfigured;
      const primarySuspects = workingAnomalies.filter(
        (a) => a.anomaly_type !== 'chaser_missing' && !a.is_advisory
      );
      // In Live Gemini 4 mode, also verify up to 10 uncertain/low-res dibuk/internal_touch/hefsek_crack advisories
      // so Stage 4 Gemini 4 can authoritatively confirm or clear them.
      const lowResVerifySuspects = isLiveArbitratorActive
        ? workingAnomalies
            .filter(
              (a) =>
                a.is_advisory &&
                (a.anomaly_type === 'body_dibuk' ||
                  a.anomaly_type === 'internal_touch' ||
                  a.anomaly_type === 'hefsek_crack')
            )
            .slice(0, 10)
        : [];
      const toArbitrate = isLiveArbitratorActive
        ? [...primarySuspects, ...lowResVerifySuspects]
        : [];
      const letterByIndex = new Map<number, SegmentedLetter>();
      workingLetters.forEach((l) => letterByIndex.set(l.index, l));
      const lazyHydratedById = new Map<string, LetterAnomaly>();

      const ensureAnomalyCrop = (anomaly: LetterAnomaly): LetterAnomaly => {
        if (anomaly.composite_384_b64 || !cropContextRef.current) return anomaly;
        const srcLetter = letterByIndex.get(anomaly.letter_index);
        const crops = buildIsolatedCropsForLetter(
          cropContextRef.current,
          new Set<number>(srcLetter?.componentIds || []),
          srcLetter?.bbox ?? anomaly.bbox_json
        );
        if (!crops) return anomaly;
        const hydrated: LetterAnomaly = {
          ...anomaly,
          binary_64_b64: crops.binary64B64,
          color_crop_b64: crops.colorCropB64,
          skeleton_crop_b64: crops.skeletonCropB64,
          composite_384_b64: crops.composite384B64,
        };
        lazyHydratedById.set(hydrated.id, hydrated);
        return hydrated;
      };

      pushScanProgress(
        {
          active: true,
          stage: 4,
          percent: toArbitrate.length === 0 ? 96 : 56,
          label: `Stage 4 · Blind Child Test (${effectiveSettings.arbitratorModel})`,
          arbitratorDone: 0,
          arbitratorTotal: toArbitrate.length,
        },
        true
      );

      const { results, errors } = await runBlindArbitratorBatch(
        toArbitrate,
        scriptStyle,
        effectiveSettings.arbitratorModel,
        effectiveSettings.arbitratorMode,
        (done, total) => {
          if (isCancelled()) return;
          const stage4Pct = total > 0 ? Math.round(56 + (done / total) * 42) : 98;
          pushScanProgress({
            active: true,
            stage: 4,
            percent: stage4Pct,
            label: `Stage 4 · Blind Child Test (${effectiveSettings.arbitratorModel})`,
            arbitratorDone: done,
            arbitratorTotal: total,
          });
        },
        isCancelled,
        ensureAnomalyCrop
      );

      if (isCancelled()) return;

      for (const e of errors) {
        if (!collectedErrors.includes(e)) collectedErrors.push(e);
      }
      if (collectedErrors.length > 0) {
        setArbitratorErrors(collectedErrors);
      }

      // Merge lazily hydrated crops & Arbitrator verdicts into anomalies AND update detected_char with Gemini 4's blind read
      const initialMergedAnomalies = workingAnomalies.map((raw) => {
        const a = lazyHydratedById.get(raw.id) ?? raw;
        const verdict = results.get(a.id);
        if (!verdict) return a;
        const mappedSeverity: HalachicVerdict =
          verdict.halachic_assessment === 'kosher'
            ? 'mehadrin'
            : verdict.halachic_assessment === 'bdieved'
              ? 'bdieved'
              : verdict.halachic_assessment === 'needs_repair'
                ? 'needs_repair'
                : verdict.halachic_assessment === 'rabbi_review'
                  ? 'rabbi_review'
                  : 'pasul';
        const blindChar = verdict.identified_letter?.trim();
        const validBlindChar =
          blindChar && (/[\u05D0-\u05EA]/.test(blindChar) || blindChar === 'DAMAGED' || blindChar === '?')
            ? blindChar
            : a.detected_char;
        const isLiveVerdict = verdict.source === 'gemini_live';
        const isSmallCrop = Math.max(a.bbox_json.w, a.bbox_json.h) < 64;
        const lowConfVerdict = verdict.confidence < 0.5;
        const safeMappedSeverity: HalachicVerdict =
          a.is_sacred_name
            ? 'rabbi_review'
            : mappedSeverity === 'pasul' && (lowConfVerdict || (!isLiveVerdict && (isSmallCrop || a.local_confidence < 0.5)))
              ? 'rabbi_review'
              : mappedSeverity;
        const confirmedCleanByArbitrator =
          !a.is_sacred_name &&
          verdict.halachic_assessment === 'kosher' &&
          !verdict.visible_crack_or_break &&
          !verdict.internal_self_touch &&
          verdict.resemblance_risk !== 'high' &&
          (!a.expected_char || validBlindChar === a.expected_char);
        const promotedFromAdvisory =
          isLiveVerdict &&
          !lowConfVerdict &&
          Boolean(a.is_advisory) &&
          (safeMappedSeverity === 'pasul' ||
            safeMappedSeverity === 'rabbi_review' ||
            safeMappedSeverity === 'needs_repair');
        return {
          ...a,
          detected_char: isLiveVerdict ? validBlindChar : a.detected_char,
          second_char: verdict.second_resemblance ?? a.second_char,
          arbitrator_verdict_json: verdict,
          severity: !isLiveVerdict && a.is_advisory ? a.severity : safeMappedSeverity,
          is_advisory: promotedFromAdvisory ? false : a.is_advisory,
          resolved: confirmedCleanByArbitrator ? true : a.resolved,
        };
      });

      // Sync blind-read letters back into SegmentedLetter[] and automatically re-run Needleman-Wunsch (חסרות ויתרות)
      const arbitratedByIdx = new Map<number, LetterAnomaly>();
      initialMergedAnomalies.forEach((a) => {
        if (a.anomaly_type !== 'chaser_missing' && !a.is_advisory) {
          arbitratedByIdx.set(a.letter_index, a);
        }
      });

      const syncedLetters = workingLetters.map((l) => {
        const matched = arbitratedByIdx.get(l.index);
        if (!matched || !matched.arbitrator_verdict_json) return l;
        const blindChar = matched.arbitrator_verdict_json.identified_letter;
        return {
          ...l,
          predictedChar: /[\u05D0-\u05EA]/.test(blindChar) ? blindChar : l.predictedChar,
          localConfidence: matched.arbitrator_verdict_json.confidence,
          secondChar: matched.arbitrator_verdict_json.second_resemblance,
          recognitionSource: 'gemini_arbitrator' as const,
        };
      });
      setLetters(syncedLetters);

      const realigned = realignAfterArbitration(
        docType,
        syncedLetters,
        initialMergedAnomalies,
        effectiveSettings.tefillinParshaPreset
      );
      const mergedAnomalies = realigned.updatedAnomalies;
      setDiffTokens(realigned.diffTokens);

      const hasAuthoritativeVerification =
        onnxState.loaded ||
        holisticResult?.source === 'gemini_live' ||
        mergedAnomalies.some((a) => a.arbitrator_verdict_json?.source === 'gemini_live');
      const recomputed = computeOverallVerdict(mergedAnomalies, {
        hasAuthoritativeVerification,
        medianLetterHeightPx: localResult.opticalMetrics.medianLetterHeightPx,
      });
      setAnomalies(mergedAnomalies);
      setOverallVerdict(recomputed.verdict);
      setKesidranIrreparable(recomputed.kesidranIrreparable);
      setSacredNameAlerts(recomputed.sacredNameAlerts);

      const liveArbitratedCount = mergedAnomalies.filter(
        (a) => a.arbitrator_verdict_json?.source === 'gemini_live'
      ).length;
      const finalCounts = computeDiagnosticCounts(
        mergedAnomalies,
        realigned.diffTokens,
        syncedLetters
      );
      const finalizedInspection: Inspection = {
        ...localResult.inspection,
        verdict: recomputed.verdict,
        total_letters: syncedLetters.length,
        escalated_letters_count: liveArbitratedCount,
        dibuk_count: finalCounts.dibukCount,
        crack_count: finalCounts.crackCount,
        missing_extra_count: finalCounts.missingExtraCount,
        kesidran_irreparable: recomputed.kesidranIrreparable,
        sacred_name_alerts: recomputed.sacredNameAlerts,
        holistic_audit_json: holisticResult,
      };
      setCurrentInspection(finalizedInspection);
      await Repository.saveInspection(finalizedInspection, mergedAnomalies, physicalCheck || undefined);

      if (!isCancelled()) {
        pushScanProgress(
          { active: false, stage: 0, percent: 100, label: '', arbitratorDone: 0, arbitratorTotal: 0 },
          true
        );
      }
    } catch (err: unknown) {
      console.error('[KtavPerf] executeFullPipeline failed:', err);
      if (!isCancelled()) {
        setArbitratorErrors([
          err instanceof Error ? err.message : 'Inspection pipeline encountered an unexpected error.',
        ]);
        pushScanProgress(
          { active: false, stage: 0, percent: 0, label: '', arbitratorDone: 0, arbitratorTotal: 0 },
          true
        );
      }
    }
  };

  const handleUpdateAnomaly = (updated: LetterAnomaly) => {
    const existsInAnomalies = anomalies.some((a) => a.id === updated.id);
    const shouldPromoteAdHoc =
      !existsInAnomalies &&
      (updated.child_test_status === 'failed' ||
        updated.child_test_status === 'rabbi_review' ||
        updated.severity === 'pasul' ||
        updated.severity === 'needs_repair' ||
        updated.severity === 'rabbi_review' ||
        updated.arbitrator_verdict_json !== null);

    const nextAnomalies = existsInAnomalies
      ? anomalies.map((a) => (a.id === updated.id ? updated : a))
      : shouldPromoteAdHoc
        ? [...anomalies, updated]
        : anomalies;

    // If Child Test or Blind Arbitrator updated the detected letter, re-align Chaserot v'Yeterot immediately
    let finalAnomalies = nextAnomalies;
    let nextMissingExtraCount = currentInspection?.missing_extra_count ?? 0;

    if (letters.length > 0 && updated.anomaly_type !== 'chaser_missing') {
      const updatedLetters = letters.map((l) =>
        l.index === updated.letter_index && /[\u05D0-\u05EA]/.test(updated.detected_char)
          ? {
              ...l,
              predictedChar: updated.detected_char,
              localConfidence: updated.arbitrator_verdict_json?.confidence ?? l.localConfidence,
              recognitionSource: updated.arbitrator_verdict_json
                ? ('gemini_arbitrator' as const)
                : l.recognitionSource,
            }
          : l
      );
      setLetters(updatedLetters);
      const realigned = realignAfterArbitration(
        docType,
        updatedLetters,
        nextAnomalies,
        settings.tefillinParshaPreset
      );
      setDiffTokens(realigned.diffTokens);
      finalAnomalies = realigned.updatedAnomalies;
      nextMissingExtraCount = realigned.missingExtraCount;
    }

    const hasAuthoritative =
      onnxState.loaded ||
      holisticAudit?.source === 'gemini_live' ||
      finalAnomalies.some((a) => a.arbitrator_verdict_json?.source === 'gemini_live');
    const summary = computeOverallVerdict(finalAnomalies, {
      hasAuthoritativeVerification: hasAuthoritative,
      medianLetterHeightPx: opticalMetrics?.medianLetterHeightPx,
    });
    setAnomalies(finalAnomalies);
    setOverallVerdict(summary.verdict);
    setKesidranIrreparable(summary.kesidranIrreparable);
    setSacredNameAlerts(summary.sacredNameAlerts);

    const persistedAnomaly = finalAnomalies.find((a) => a.id === updated.id) || updated;
    if (childTestAnomaly?.id === updated.id) {
      setChildTestAnomaly(persistedAnomaly);
    }

    // Immediately persist Child Test verdict & inspection updates to IndexedDB
    if (existsInAnomalies || shouldPromoteAdHoc) {
      void Repository.updateAnomaly(persistedAnomaly);
    }
    if (currentInspection) {
      const updatedCounts = computeDiagnosticCounts(finalAnomalies, diffTokens, letters);
      const nextInsp: Inspection = {
        ...currentInspection,
        verdict: summary.verdict,
        dibuk_count: updatedCounts.dibukCount,
        crack_count: updatedCounts.crackCount,
        missing_extra_count: Math.max(nextMissingExtraCount, updatedCounts.missingExtraCount),
        kesidran_irreparable: summary.kesidranIrreparable,
        sacred_name_alerts: summary.sacredNameAlerts,
      };
      setCurrentInspection(nextInsp);
      void Repository.updateInspection(nextInsp);
    }
    if (activeVaultItemId) {
      const linked = vaultItems.find((v) => v.id === activeVaultItemId);
      if (linked) {
        const updatedVaultItem: StamVaultItem = { ...linked, latest_verdict: summary.verdict };
        setVaultItems((prev) =>
          prev.map((v) => (v.id === updatedVaultItem.id ? updatedVaultItem : v))
        );
        void Repository.upsertVaultItem(updatedVaultItem);
      }
    }
  };

  const handleSavePhysicalCheck = (check: PhysicalCheck) => {
    const syncedCheck: PhysicalCheck = {
      ...check,
      inspection_id: currentInspection?.id || check.inspection_id,
    };
    setPhysicalCheck(syncedCheck);
    void Repository.savePhysicalCheck(syncedCheck);
    if (currentInspection) {
      void Repository.saveInspection(currentInspection, anomalies, syncedCheck);
    }
  };

  const handlePersistCertificateMetadata = (meta: {
    ownerName: string;
    itemLabel: string;
    signatureDataUrl: string | null;
  }) => {
    if (!currentInspection) return;
    const nextInsp: Inspection = {
      ...currentInspection,
      certificate_owner_name: meta.ownerName,
      certificate_item_label: meta.itemLabel,
      certificate_signature_b64: meta.signatureDataUrl,
    };
    setCurrentInspection(nextInsp);
    void Repository.updateInspection(nextInsp);
  };

  const handleSaveActiveLearningSample = async (params: {
    verifiedChar: string;
    defectTag: DefectTag;
    binary64B64: string;
    colorCropB64: string;
  }) => {
    const classIdx = CLASS_CHAR_TO_INDEX[params.verifiedChar] ?? 27;
    const sample: ActiveLearningSample = {
      id: `al-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      user_id: profile.id,
      script_style: scriptStyle,
      verified_class_idx: classIdx,
      verified_char: params.verifiedChar,
      defect_tag: params.defectTag,
      binary_crop_64_b64: params.binary64B64,
      color_crop_b64: params.colorCropB64,
      source_inspection_id: currentInspection?.id || null,
      created_at: new Date().toISOString(),
    };
    await Repository.addActiveLearningSample(sample);
    setSamples((prev) => [sample, ...prev]);
  };

  const handleSaveInspectionToVault = async () => {
    const now = new Date();
    let targetItem = vaultItems.find((v) => v.id === activeVaultItemId);
    if (!targetItem) {
      targetItem = {
        id: `vault-${Date.now()}`,
        user_id: profile.id,
        owner_name: profile.full_name,
        item_type: docType,
        script_style: scriptStyle,
        room_or_label: `${DOCUMENT_PRESETS[docType].labelEn} · ${new Date().toLocaleDateString()}`,
        last_checked_at: now.toISOString(),
        next_check_due: computeNextCheckDue(docType, now),
        latest_verdict: overallVerdict,
      };
    } else {
      targetItem = {
        ...targetItem,
        last_checked_at: now.toISOString(),
        next_check_due: computeNextCheckDue(docType, now, targetItem.is_public_mezuzah),
        latest_verdict: overallVerdict,
      };
    }
    await Repository.upsertVaultItem(targetItem);
    setVaultItems((prev) => {
      const exists = prev.some((i) => i.id === targetItem!.id);
      return exists ? prev.map((i) => (i.id === targetItem!.id ? targetItem! : i)) : [targetItem!, ...prev];
    });
    setActiveVaultItemId(targetItem.id);
    if (currentInspection) {
      const snapshot =
        currentInspection.snapshot_data_url ||
        (dewarpedCanvas ? dewarpedCanvas.toDataURL('image/jpeg', 0.85) : null);
      const updatedInsp: Inspection = {
        ...currentInspection,
        item_id: targetItem.id,
        snapshot_data_url: snapshot,
        certificate_owner_name: currentInspection.certificate_owner_name || targetItem.owner_name,
        certificate_item_label: currentInspection.certificate_item_label || targetItem.room_or_label,
      };
      setCurrentInspection(updatedInsp);
      await Repository.saveInspection(updatedInsp, anomalies, physicalCheck || undefined);
    }
    setSavedToVault(true);
  };

  const handleInspectVaultItem = async (item: StamVaultItem) => {
    cancelPendingSettingsDebounce();
    const runId = ++pipelineRunIdRef.current;
    const isCancelled = () => pipelineRunIdRef.current !== runId;

    setActiveVaultItemId(item.id);
    setDocType(item.item_type);
    setScriptStyle(item.script_style);
    setActiveTab('studio');
    setImageLoading(true);
    setImageError(null);
    setArbitratorErrors([]);
    pushScanProgress(
      {
        active: false,
        stage: 0,
        percent: 0,
        label: '',
        arbitratorDone: 0,
        arbitratorTotal: 0,
      },
      true
    );

    try {
      const saved = await Repository.getLatestInspectionForItem(item.id);
      if (isCancelled()) return;

      // Prepare visual parchment canvas (saved snapshot if available, otherwise demo specimen)
      let baseCanvas: HTMLCanvasElement;
      let truth: DemoGlyphTruth[] | undefined;

      if (saved?.inspection.snapshot_data_url) {
        const res = await fetch(saved.inspection.snapshot_data_url);
        if (isCancelled()) return;
        const blob = await res.blob();
        if (isCancelled()) return;
        const file = new File([blob], `${item.room_or_label}.jpg`, {
          type: blob.type || 'image/jpeg',
        });
        const decoded = await decodeImageToCanvas(file, {
          fileName: `${item.room_or_label}.jpg`,
          source: 'upload',
        });
        if (isCancelled()) return;
        baseCanvas = decoded.canvas;
        truth = undefined;
        setLoadedImageMeta({
          fileName: item.room_or_label,
          originalWidth: decoded.originalWidth,
          originalHeight: decoded.originalHeight,
          processedWidth: decoded.processedWidth,
          processedHeight: decoded.processedHeight,
          wasDownscaled: decoded.wasDownscaled,
          source: 'upload',
        });
      } else {
        const demo = generateDemoParchment(item.item_type, item.script_style);
        baseCanvas = demo.canvas;
        truth = demo.glyphs;
        setLoadedImageMeta({
          fileName: `${item.room_or_label} (specimen)`,
          originalWidth: demo.canvas.width,
          originalHeight: demo.canvas.height,
          processedWidth: demo.canvas.width,
          processedHeight: demo.canvas.height,
          wasDownscaled: false,
          source: 'sample',
        });
      }

      sourceCanvasRef.current = baseCanvas;
      demoTruthRef.current = truth;
      setCorners(DEFAULT_CORNERS);

      // Rebuild optical layers (binary, skeleton, letters) for the canvas
      const localResult = await runLocalStages(
        baseCanvas,
        item.item_type,
        item.script_style,
        DEFAULT_CORNERS,
        settings,
        truth,
        undefined,
        runId
      );
      if (!localResult || isCancelled()) return;

      if (saved) {
        // Restore persisted inspection metadata, physical check, and saved anomalies/verdicts
        setPhysicalCheck(saved.physicalCheck);
        if (saved.anomalies.length > 0) {
          const restoredAuthoritative =
            onnxState.loaded ||
            saved.inspection.holistic_audit_json?.source === 'gemini_live' ||
            saved.anomalies.some((a) => a.arbitrator_verdict_json?.source === 'gemini_live');
          const restoredSummary = computeOverallVerdict(saved.anomalies, {
            hasAuthoritativeVerification: restoredAuthoritative,
            medianLetterHeightPx:
              saved.inspection.median_letter_height_px ||
              localResult.opticalMetrics.medianLetterHeightPx,
          });
          setAnomalies(saved.anomalies);
          setOverallVerdict(restoredSummary.verdict);
          setKesidranIrreparable(restoredSummary.kesidranIrreparable);
          setSacredNameAlerts(restoredSummary.sacredNameAlerts);
          const realigned = realignAfterArbitration(
            item.item_type,
            localResult.letters,
            saved.anomalies,
            settings.tefillinParshaPreset
          );
          setDiffTokens(realigned.diffTokens);
        }
        setCurrentInspection({
          ...saved.inspection,
          certificate_owner_name: saved.inspection.certificate_owner_name || item.owner_name,
          certificate_item_label: saved.inspection.certificate_item_label || item.room_or_label,
        });
        setSavedToVault(true);
      } else {
        setPhysicalCheck(null);
      }
    } catch (err: unknown) {
      if (!isCancelled()) {
        setImageError(err instanceof Error ? err.message : 'Failed to load Vault item into Studio.');
      }
    } finally {
      if (!isCancelled()) {
        setImageLoading(false);
      }
    }
  };

  const handleUpsertVaultItem = async (item: StamVaultItem) => {
    await Repository.upsertVaultItem(item);
    setVaultItems((prev) => {
      const exists = prev.some((v) => v.id === item.id);
      return exists ? prev.map((v) => (v.id === item.id ? item : v)) : [item, ...prev];
    });
  };

  const handleDeleteVaultItem = async (id: string) => {
    await Repository.deleteVaultItem(id);
    setVaultItems((prev) => prev.filter((v) => v.id !== id));
  };

  const handleDeleteSample = async (id: string) => {
    await Repository.deleteActiveLearningSample(id);
    setSamples((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSubscribe = async (
    planId: PlanTier,
    cycle: BillingCycle,
    amountCents: number,
    provider: PaymentProvider
  ) => {
    const res = await Repository.updateSubscription(profile, planId, cycle, amountCents, provider);
    setProfile(res.profile);
    setSubscription(res.subscription);
    setTransactions((prev) => [res.transaction, ...prev]);
  };

  const handleCancelSubscription = async () => {
    if (!subscription) return;
    const updated = await Repository.cancelSubscription(subscription);
    setSubscription(updated);
  };

  const handlePurchaseCredits = async (
    itemName: string,
    amountCents: number,
    creditsDelta: number,
    provider: PaymentProvider
  ) => {
    const res = await Repository.purchaseCreditPack(
      profile,
      itemName,
      amountCents,
      creditsDelta,
      provider
    );
    setProfile(res.profile);
    setTransactions((prev) => [res.transaction, ...prev]);
  };

  const handleSaveProfile = async (next: Profile) => {
    const saved = await Repository.saveProfile(next);
    setProfile(saved);
  };

  const handleAuthComplete = async (params: {
    email: string;
    fullName?: string;
    role?: UserRole;
  }) => {
    const nextProfile = await Repository.signUpOrSignIn(params);
    setProfile(nextProfile);
    const refreshed = await Repository.init();
    setSubscription(refreshed.subscription);
    setTransactions(refreshed.transactions);
    setVaultItems(refreshed.vaultItems);
    setSamples(refreshed.samples);
  };

  const handleLoadOnnxFile = async (file: File) => {
    const st = await loadLocalOnnxModel(file);
    setOnnxState(st);
  };

  const handleUnloadOnnx = () => {
    setOnnxState(unloadLocalOnnxModel());
  };

  // On-demand isolated crop hydration if user opens an anomaly beyond the first 80 eager crops (or restored Vault anomaly)
  const handleOpenChildTest = useCallback(
    (anomaly: LetterAnomaly) => {
      if (!anomaly.composite_384_b64 && cropContextRef.current) {
        const srcLetter =
          anomaly.anomaly_type === 'chaser_missing'
            ? letters[Math.min(anomaly.letter_index, Math.max(0, letters.length - 1))]
            : letters.find((l) => l.index === anomaly.letter_index);
        const crops = buildIsolatedCropsForLetter(
          cropContextRef.current,
          new Set<number>(srcLetter?.componentIds || []),
          srcLetter?.bbox ?? anomaly.bbox_json
        );
        if (crops) {
          const hydrated: LetterAnomaly = {
            ...anomaly,
            binary_64_b64: crops.binary64B64,
            color_crop_b64: crops.colorCropB64,
            skeleton_crop_b64: crops.skeletonCropB64,
            composite_384_b64: crops.composite384B64,
          };
          setAnomalies((prev) => prev.map((a) => (a.id === hydrated.id ? hydrated : a)));
          setChildTestAnomaly(hydrated);
          return;
        }
      }
      setChildTestAnomaly(anomaly);
    },
    [letters]
  );

  // Open Blind Child Test for ANY detected letter (clean or flagged), hydrating true neighbor-masked crops on demand
  const handleOpenChildTestForLetter = useCallback(
    (letter: SegmentedLetter) => {
      const existing = anomalies.find(
        (a) => a.letter_index === letter.index && a.anomaly_type !== 'chaser_missing'
      );
      if (existing) {
        handleOpenChildTest(existing);
        return;
      }

      const crops = cropContextRef.current
        ? buildIsolatedCropsForLetter(
            cropContextRef.current,
            new Set<number>(letter.componentIds || []),
            letter.bbox
          )
        : null;

      const synthetic: LetterAnomaly = {
        id: `letter-inspect-${currentInspection?.id || 'live'}-${letter.index}`,
        inspection_id: currentInspection?.id || 'insp-live',
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: letter.expectedChar || letter.predictedChar,
        detected_char: letter.predictedChar,
        second_char: letter.secondChar,
        second_prob: letter.secondProb,
        bbox_json: letter.bbox,
        anomaly_type:
          letter.suspectedDibuk === 'body_dibuk'
            ? 'body_dibuk'
            : letter.suspectedDibuk === 'tagin_contact'
              ? 'tagin_contact'
              : letter.suspectedCrack
                ? 'hefsek_crack'
                : letter.suspectedInternalTouch
                  ? 'internal_touch'
                  : letter.suspectedHole
                    ? 'parchment_hole'
                    : 'confusable_form',
        severity: 'mehadrin',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: letter.isSacredName,
        sacred_name_word: letter.sacredNameWord,
        kesidran_irreparable: false,
        resolved: true,
        binary_64_b64: crops?.binary64B64 || letter.binary64B64,
        color_crop_b64: crops?.colorCropB64 || letter.colorCropB64,
        skeleton_crop_b64: crops?.skeletonCropB64 || letter.skeletonCropB64,
        composite_384_b64: crops?.composite384B64 || letter.composite384B64,
      };
      setChildTestAnomaly(synthetic);
    },
    [anomalies, currentInspection?.id, handleOpenChildTest]
  );

  const t = TRANSLATIONS[lang];

  const activeVaultItem = vaultItems.find((v) => v.id === activeVaultItemId) || null;

  // Compute certificate snapshot ONLY when CertificateModal is open (prevents synchronous PNG encoding on every App render)
  const certificateSnapshotUrl = useMemo(() => {
    if (!showCertificateModal) return null;
    if (currentInspection?.snapshot_data_url) return currentInspection.snapshot_data_url;
    return dewarpedCanvas ? dewarpedCanvas.toDataURL('image/jpeg', 0.88) : null;
  }, [showCertificateModal, currentInspection?.snapshot_data_url, dewarpedCanvas]);

  // Stable default physical check object so PhysicalCheckModal never resets checkboxes on parent re-renders
  const defaultPhysicalCheck = useMemo<PhysicalCheck>(
    () => ({
      id: `phys-${currentInspection?.id || 'insp-live'}`,
      inspection_id: currentInspection?.id || 'insp-live',
      batim_square: true,
      shin_valid: true,
      shin_three_head_ok: true,
      shin_four_head_ok: true,
      titura_valid: true,
      maabarta_valid: true,
      retzuot_black: true,
      retzuot_width_ok: true,
      retzuot_knots_ok: true,
      gidin_intact: true,
      parchment_score: 96,
      notes: '',
    }),
    [currentInspection?.id]
  );

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip flex flex-col bg-[#F7F3EA] dark:bg-[#090C12] text-[#1C1917] dark:text-[#F8F5EE]">
      <div className="no-print flex-1 flex flex-col min-w-0">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lang={lang}
        onChangeLang={setLang}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        profile={profile}
        onOpenAuth={() => setShowAuthModal(true)}
        opencvReady={opencvReady}
        onnxLoaded={onnxState.loaded}
        arbitratorConfigured={arbitratorConfigured}
        arbitratorModel={settings.arbitratorModel}
      />

      {activeTab === 'studio' && (
        <StudioPage
          lang={lang}
          docType={docType}
          onChangeDocType={handleChangeDocType}
          scriptStyle={scriptStyle}
          onChangeScriptStyle={handleChangeScriptStyle}
          settings={settings}
          onChangeSettings={(next) => {
            setSettings(next);
            if (
              next.tefillinParshaPreset !== settings.tefillinParshaPreset &&
              (docType === 'tefillin_yad' || docType === 'tefillin_rosh') &&
              demoTruthRef.current
            ) {
              void loadSpecimenFor(docType, scriptStyle, next);
              return;
            }
            if (
              next.adaptiveC !== settings.adaptiveC ||
              next.dibukWidthRatio !== settings.dibukWidthRatio ||
              next.localConfidenceGate !== settings.localConfidenceGate ||
              next.expertOverrideBlur !== settings.expertOverrideBlur ||
              next.tefillinParshaPreset !== settings.tefillinParshaPreset
            ) {
              cancelPendingSettingsDebounce();
              // Debounce calibration sliders (220ms) so dragging never freezes mobile/desktop browsers
              settingsDebounceRef.current = window.setTimeout(() => {
                settingsDebounceRef.current = null;
                if (!sourceCanvasRef.current) return;
                const runId = ++pipelineRunIdRef.current;
                const isCancelled = () => pipelineRunIdRef.current !== runId;
                // Clear any interrupted scan veil cleanly before running local recalibration
                pushScanProgress(
                  {
                    active: false,
                    stage: 0,
                    percent: 0,
                    label: '',
                    arbitratorDone: 0,
                    arbitratorTotal: 0,
                  },
                  true
                );
                void runLocalStages(
                  sourceCanvasRef.current,
                  docType,
                  scriptStyle,
                  corners,
                  next,
                  demoTruthRef.current,
                  undefined,
                  runId
                ).catch((err: unknown) => {
                  if (!isCancelled()) {
                    console.error('[KtavPerf] Slider recalibration failed:', err);
                  }
                });
              }, 220);
            }
          }}
          originalCanvas={dewarpedCanvas}
          binaryCanvas={binaryCanvas}
          skeletonCanvas={skeletonCanvas}
          opticalMetrics={opticalMetrics}
          letters={letters}
          anomalies={anomalies}
          holisticAudit={holisticAudit}
          arbitratorConfigured={arbitratorConfigured}
          onnxLoaded={onnxState.loaded}
          diffTokens={diffTokens}
          overallVerdict={overallVerdict}
          kesidranIrreparable={kesidranIrreparable}
          sacredNameAlerts={sacredNameAlerts}
          currentInspection={currentInspection}
          physicalCheck={physicalCheck}
          progress={progress}
          arbitratorErrors={arbitratorErrors}
          corners={corners}
          onChangeCorners={setCorners}
          onApplyDewarp={handleApplyDewarp}
          onResetCorners={handleResetCorners}
          onRunPipeline={() => executeFullPipeline()}
          onSwitchToOfflinePreviewAndRun={() => {
            setSettings((prev) => ({ ...prev, arbitratorMode: 'preview' }));
            executeFullPipeline('preview');
          }}
          onUploadFile={handleUploadFile}
          onPasteClipboard={handlePasteFromClipboard}
          onLoadDemoSpecimen={() => loadSpecimenFor(docType, scriptStyle)}
          onOpenMacroCamera={() => setShowCameraModal(true)}
          imageLoading={imageLoading}
          imageError={imageError}
          onClearImageError={() => setImageError(null)}
          loadedImageMeta={loadedImageMeta}
          onOpenChildTest={handleOpenChildTest}
          onOpenChildTestForLetter={handleOpenChildTestForLetter}
          onOpenPhysicalCheck={() => setShowPhysicalModal(true)}
          onOpenCertificate={() => setShowCertificateModal(true)}
          onOpenSettings={() => setActiveTab('settings')}
          onSaveInspectionToVault={handleSaveInspectionToVault}
          savedToVault={savedToVault}
        />
      )}

      {activeTab === 'vault' && (
        <VaultPage
          lang={lang}
          userId={profile.id}
          items={vaultItems}
          onUpsertItem={handleUpsertVaultItem}
          onDeleteItem={handleDeleteVaultItem}
          onInspectInStudio={handleInspectVaultItem}
        />
      )}

      {activeTab === 'dataset' && (
        <DatasetLabPage
          lang={lang}
          samples={samples}
          onDeleteSample={handleDeleteSample}
        />
      )}

      {activeTab === 'billing' && (
        <BillingPage
          lang={lang}
          profile={profile}
          subscription={subscription}
          transactions={transactions}
          onSubscribe={handleSubscribe}
          onCancelSubscription={handleCancelSubscription}
          onPurchaseCredits={handlePurchaseCredits}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsPage
          lang={lang}
          profile={profile}
          onSaveProfile={handleSaveProfile}
          settings={settings}
          onChangeSettings={setSettings}
          onnxState={onnxState}
          onLoadOnnxFile={handleLoadOnnxFile}
          onUnloadOnnx={handleUnloadOnnx}
          arbitratorConfigured={arbitratorConfigured}
          onTestArbitratorConnection={async (model) => {
            const res = await testArbitratorConnection(model);
            setArbitratorConfigured(res.configured);
            return res;
          }}
        />
      )}

      {/* Interactive Blind Child Test Inspector Modal */}
      {childTestAnomaly && (
        <ChildTestModal
          key={childTestAnomaly.id}
          anomaly={childTestAnomaly}
          lang={lang}
          scriptStyle={scriptStyle}
          arbitratorModel={settings.arbitratorModel}
          arbitratorMode={settings.arbitratorMode}
          defaultSaveActiveLearning={profile.role === 'sofer' || profile.role === 'machon_admin'}
          onClose={() => setChildTestAnomaly(null)}
          onUpdateAnomaly={handleUpdateAnomaly}
          onSaveActiveLearningSample={handleSaveActiveLearningSample}
        />
      )}

      {/* Tefillin Batim & Retzuot Physical Audit Modal */}
      {showPhysicalModal && (
        <PhysicalCheckModal
          key={(physicalCheck || defaultPhysicalCheck).id}
          lang={lang}
          initial={physicalCheck || defaultPhysicalCheck}
          onSave={handleSavePhysicalCheck}
          onClose={() => setShowPhysicalModal(false)}
        />
      )}
      </div>

      {/* Official Digital Inspection Certificate Modal (outside .no-print so ONLY certificate prints) */}
      {showCertificateModal && currentInspection && (
        <CertificateModal
          inspection={currentInspection}
          anomalies={anomalies}
          physicalCheck={physicalCheck}
          profile={profile}
          snapshotDataUrl={certificateSnapshotUrl}
          defaultOwnerName={activeVaultItem?.owner_name || profile.full_name}
          defaultItemLabel={activeVaultItem?.room_or_label}
          lang={lang}
          onPersistMetadata={handlePersistCertificateMetadata}
          onClose={() => setShowCertificateModal(false)}
        />
      )}

      {/* Guided Macro-Section Camera Capture Modal */}
      {showCameraModal && (
        <div className="no-print">
          <MacroCameraModal
            lang={lang}
            onCaptureCanvas={handleCameraCapture}
            onSelectFile={(file, source) => {
              setShowCameraModal(false);
              void handleUploadFile(file, source);
            }}
            onClose={() => setShowCameraModal(false)}
          />
        </div>
      )}

      {/* Authentication & Role Switcher Modal */}
      {showAuthModal && (
        <div className="no-print">
          <AuthModal
            lang={lang}
            currentProfile={profile}
            onAuthComplete={handleAuthComplete}
            onClose={() => setShowAuthModal(false)}
          />
        </div>
      )}

      {/* Real-Time Quota Enforcement Gate Modal */}
      {showQuotaGate && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md max-h-[85dvh] flex flex-col rounded-xl surface-panel shadow-2xl overflow-hidden">
            <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-black/8 dark:border-white/8">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 min-w-0">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE] leading-snug">
                  {t.billing.quotaGateTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQuotaGate(false)}
                className="p-1 text-[#57534E] dark:text-[#94A3B8] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
              <p className="text-xs leading-relaxed text-[#57534E] dark:text-[#94A3B8]">
                {t.billing.quotaGateBody}
              </p>
            </div>
            <div className="shrink-0 flex flex-wrap justify-end gap-2 px-5 py-3.5 border-t border-black/8 dark:border-white/8">
              <button
                type="button"
                onClick={() => setShowQuotaGate(false)}
                className="px-4 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs text-[#57534E] dark:text-[#94A3B8]"
              >
                {t.childTest.close}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowQuotaGate(false);
                  setActiveTab('billing');
                }}
                className="px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold"
              >
                {t.billing.upgradePlan}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

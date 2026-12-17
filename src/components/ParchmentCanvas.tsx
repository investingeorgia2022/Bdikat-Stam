import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  ClipboardPaste,
  Crosshair,
  Eye,
  FileImage,
  FileUp,
  LayoutGrid,
  Loader2,
  Maximize2,
  Move,
  RotateCcw,
  Scan,
  Smartphone,
  SplitSquareHorizontal,
  Tag,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CornerPoints,
  Language,
  LetterAnomaly,
  PipelineProgress,
  SegmentedLetter,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';
import { getHonestDisplayChar } from '../halacha/halachaEngine';
import {
  ACCEPTED_IMAGE_MIME,
  type ImageSourceKind,
  type LoadedImageMeta,
} from '../engine/imageLoader';

type CanvasLayerMode = 'original' | 'binary' | 'skeleton' | 'split';

interface ParchmentCanvasProps {
  lang: Language;
  originalCanvas: HTMLCanvasElement | null;
  binaryCanvas: HTMLCanvasElement | null;
  skeletonCanvas: HTMLCanvasElement | null;
  letters: SegmentedLetter[];
  anomalies: LetterAnomaly[];
  selectedAnomalyId: string | null;
  selectedLetterIndex: number | null;
  focusTrigger: number;
  corners: CornerPoints;
  onChangeCorners: (corners: CornerPoints) => void;
  onApplyDewarp: () => void;
  onResetCorners: () => void;
  onSelectAnomaly: (anomaly: LetterAnomaly) => void;
  onSelectLetter: (letter: SegmentedLetter) => void;
  onClearSelection?: () => void;
  onOpenChildTestForSelected?: () => void;
  showAllLettersPanel?: boolean;
  onToggleAllLettersPanel?: () => void;
  onDropFile?: (file: File) => void;
  onSelectFileSource?: (file: File, source: ImageSourceKind) => void;
  onPasteSource?: () => void;
  onLoadDemoSource?: () => void;
  onOpenMacroCamera?: () => void;
  imageLoading?: boolean;
  imageError?: string | null;
  onClearImageError?: () => void;
  loadedImageMeta?: LoadedImageMeta | null;
  progress?: PipelineProgress;
}

export const ParchmentCanvas: React.FC<ParchmentCanvasProps> = React.memo(({
  lang,
  originalCanvas,
  binaryCanvas,
  skeletonCanvas,
  letters,
  anomalies,
  selectedAnomalyId,
  selectedLetterIndex,
  focusTrigger,
  corners,
  onChangeCorners,
  onApplyDewarp,
  onResetCorners,
  onSelectAnomaly,
  onSelectLetter,
  onClearSelection,
  onOpenChildTestForSelected,
  showAllLettersPanel = false,
  onToggleAllLettersPanel,
  onDropFile,
  onSelectFileSource,
  onPasteSource,
  onLoadDemoSource,
  onOpenMacroCamera,
  imageLoading = false,
  imageError = null,
  onClearImageError,
  loadedImageMeta = null,
  progress,
}) => {
  const t = TRANSLATIONS[lang];
  const containerRef = useRef<HTMLDivElement>(null);
  const sourceMenuRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapBaseRef = useRef<HTMLCanvasElement | null>(null);
  const dragDepthRef = useRef(0);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const viewTransformRef = useRef({ zoom: 1, panX: 0, panY: 0 });
  const [smoothZoom, setSmoothZoom] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0, moved: false });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
    centerX: number;
    centerY: number;
    zoom: number;
    panX: number;
    panY: number;
  } | null>(null);
  const draggingCornerRef = useRef<{ idx: number; pointerId: number } | null>(null);

  const commitViewTransform = (nextZoom: number, nextPanX: number, nextPanY: number) => {
    viewTransformRef.current = { zoom: nextZoom, panX: nextPanX, panY: nextPanY };
    setZoom((prev) => (Math.abs(prev - nextZoom) < 0.0005 ? prev : nextZoom));
    setPan((prev) =>
      Math.abs(prev.x - nextPanX) < 0.05 && Math.abs(prev.y - nextPanY) < 0.05
        ? prev
        : { x: nextPanX, y: nextPanY }
    );
  };

  const [layerMode, setLayerMode] = useState<CanvasLayerMode>('original');
  const [splitRightLayer, setSplitRightLayer] = useState<'binary' | 'skeleton'>('skeleton');
  const [curtainPct, setCurtainPct] = useState(52);
  const [dewarpMode, setDewarpMode] = useState(false);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState<number | null>(null);
  const [showAllBoxes, setShowAllBoxes] = useState(false);
  const [showOverlayTags, setShowOverlayTags] = useState(false);
  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [sourceMenuOpen, setSourceMenuOpen] = useState(false);

  useEffect(() => {
    if (!sourceMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (sourceMenuRef.current && !sourceMenuRef.current.contains(e.target as Node)) {
        setSourceMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSourceMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sourceMenuOpen]);

  // Show dense #id tags and non-critical boxes automatically only when zoomed in (>= 150%) or toggled on
  const isDetailZoom = zoom >= 1.5;
  const showDenseOverlay = isDetailZoom || showOverlayTags;

  // GPU-composited progressive scan veil:
  // Active scan progress is derived directly during render (ZERO setState calls per progress tick).
  // Only the brief post-completion fade-out uses local state triggered once on active: true -> false.
  const isScanning = Boolean(progress?.active);
  const liveVeilPct = useMemo(() => {
    if (!isScanning || !progress) return 0;
    const computedPct =
      typeof progress.percent === 'number'
        ? progress.percent
        : progress.stage === 4
          ? progress.arbitratorTotal > 0
            ? Math.round(42 + (progress.arbitratorDone / progress.arbitratorTotal) * 56)
            : 92
          : progress.stage === 3
            ? 68
            : progress.stage === 2
              ? 42
              : 18;
    return Math.max(4, Math.min(99, computedPct));
  }, [
    isScanning,
    progress?.percent,
    progress?.stage,
    progress?.arbitratorDone,
    progress?.arbitratorTotal,
  ]);
  const liveVeilLabel = isScanning && progress?.label ? progress.label : '';

  const [fadeOutVeil, setFadeOutVeil] = useState<{
    pct: number;
    label: string;
    opacity: number;
  } | null>(null);
  const scanSnapshotRef = useRef<{ wasActive: boolean; pct: number; label: string }>({
    wasActive: false,
    pct: 0,
    label: '',
  });
  if (isScanning) {
    scanSnapshotRef.current.wasActive = true;
    scanSnapshotRef.current.pct = liveVeilPct;
    if (liveVeilLabel) {
      scanSnapshotRef.current.label = liveVeilLabel;
    }
  }

  useEffect(() => {
    let fadeTimer: number | undefined;
    let hideTimer: number | undefined;

    if (isScanning) {
      setFadeOutVeil((prev) => (prev === null ? prev : null));
    } else if (scanSnapshotRef.current.wasActive) {
      scanSnapshotRef.current.wasActive = false;
      const aborted = progress?.percent === 0;
      const finalPct = aborted ? scanSnapshotRef.current.pct : 100;
      const finalLabel = scanSnapshotRef.current.label;
      setFadeOutVeil({ pct: finalPct, label: finalLabel, opacity: 1 });

      fadeTimer = window.setTimeout(
        () => {
          setFadeOutVeil((prev) => (prev ? { ...prev, opacity: 0 } : null));
        },
        aborted ? 30 : 180
      );
      hideTimer = window.setTimeout(
        () => {
          setFadeOutVeil(null);
        },
        aborted ? 540 : 720
      );
    }

    return () => {
      if (fadeTimer !== undefined) window.clearTimeout(fadeTimer);
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    };
  }, [isScanning, progress?.percent]);

  const veilVisible = isScanning || fadeOutVeil !== null;
  const veilOpacity = isScanning ? 1 : (fadeOutVeil?.opacity ?? 0);
  const veilPct = isScanning ? liveVeilPct : (fadeOutVeil?.pct ?? 0);
  const veilLabel = isScanning ? liveVeilLabel : (fadeOutVeil?.label ?? '');

  const imgW = originalCanvas?.width || 1240;
  const imgH = originalCanvas?.height || 760;

  const selectedAnomaly = useMemo(
    () => (selectedAnomalyId ? anomalies.find((a) => a.id === selectedAnomalyId) || null : null),
    [anomalies, selectedAnomalyId]
  );

  const selectedLetter = useMemo(
    () =>
      selectedLetterIndex !== null
        ? letters.find((l) => l.index === selectedLetterIndex) || null
        : selectedAnomaly
          ? letters.find((l) => l.index === selectedAnomaly.letter_index) || null
          : null,
    [letters, selectedLetterIndex, selectedAnomaly]
  );

  const isZoomedOrPanned = Math.abs(zoom - 1) > 0.04 || Math.abs(pan.x) > 8 || Math.abs(pan.y) > 8;

  const imageMetaKey = `${loadedImageMeta?.fileName ?? ''}|${loadedImageMeta?.processedWidth ?? 0}|${loadedImageMeta?.processedHeight ?? 0}`;
  const prevImageMetaKeyRef = useRef(imageMetaKey);

  // Reset zoom/pan cleanly only when a brand-new image actually loads
  useEffect(() => {
    if (prevImageMetaKeyRef.current === imageMetaKey) return;
    prevImageMetaKeyRef.current = imageMetaKey;
    setSmoothZoom(false);
    commitViewTransform(1, 0, 0);
  }, [imageMetaKey]);

  const lastHandledFocusTriggerRef = useRef(0);

  // Smoothly animate zoom (~2.5x) and pan onto ANY selected letter or anomaly bounding box
  useEffect(() => {
    if (focusTrigger === 0 || focusTrigger === lastHandledFocusTriggerRef.current) return;
    const targetBbox = selectedAnomaly?.bbox_json ?? selectedLetter?.bbox ?? null;
    if (!targetBbox) return;
    lastHandledFocusTriggerRef.current = focusTrigger;

    let rafId: number | null = null;
    const applyFocus = (retry = false) => {
      const container = containerRef.current;
      const canvasEl = displayCanvasRef.current;
      if (!container || !canvasEl) return;

      const rect = container.getBoundingClientRect();
      const baseW = canvasEl.offsetWidth;
      const baseH = canvasEl.offsetHeight;

      // Wait one animation frame if canvas was just unhidden on mobile tab switch
      if ((baseW <= 0 || baseH <= 0 || rect.width <= 0) && !retry) {
        rafId = window.requestAnimationFrame(() => applyFocus(true));
        return;
      }

      const fitScale = Math.min((Math.max(240, rect.width) - 32) / imgW, (Math.max(200, rect.height) - 32) / imgH);
      const baseScaleX = baseW > 0 ? baseW / imgW : fitScale;
      const baseScaleY = baseH > 0 ? baseH / imgH : fitScale;

      // Target ~2.5x–3.2x zoom so ink strokes, crowns, and hairline cracks are crisp
      const letterRenderedH = Math.max(10, targetBbox.h * baseScaleY);
      const desiredViewportFraction = rect.height > 0 ? rect.height * 0.15 : 68;
      const computedZoom = Math.round((desiredViewportFraction / letterRenderedH) * 100) / 100;
      const targetZoom = Math.max(2.4, Math.min(3.2, Number.isFinite(computedZoom) ? computedZoom : 2.5));

      const cx = targetBbox.x + targetBbox.w / 2;
      const cy = targetBbox.y + targetBbox.h / 2;

      setSmoothZoom(true);
      commitViewTransform(
        targetZoom,
        (imgW / 2 - cx) * baseScaleX * targetZoom,
        (imgH / 2 - cy) * baseScaleY * targetZoom
      );
    };

    applyFocus(false);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [selectedAnomaly, selectedLetter, focusTrigger, imgW, imgH]);

  // Draw parchment composite + split curtain + Halachic anomaly bounding boxes
  useEffect(() => {
    const canvas = displayCanvasRef.current;
    if (!canvas || !originalCanvas) return;
    canvas.width = imgW;
    canvas.height = imgH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, imgW, imgH);

    // Base layer
    if (layerMode === 'original' || layerMode === 'split') {
      ctx.drawImage(originalCanvas, 0, 0);
    } else if (layerMode === 'binary' && binaryCanvas) {
      ctx.drawImage(binaryCanvas, 0, 0);
    } else if (layerMode === 'skeleton' && skeletonCanvas) {
      ctx.drawImage(skeletonCanvas, 0, 0);
    } else {
      ctx.drawImage(originalCanvas, 0, 0);
    }

    // Split-view curtain overlay on right half
    if (layerMode === 'split') {
      const rightSource = splitRightLayer === 'binary' ? binaryCanvas : skeletonCanvas;
      if (rightSource) {
        const splitX = Math.round((curtainPct / 100) * imgW);
        ctx.save();
        ctx.beginPath();
        ctx.rect(splitX, 0, imgW - splitX, imgH);
        ctx.clip();
        ctx.drawImage(rightSource, 0, 0);
        ctx.restore();

        // Antique gold vertical curtain rule
        ctx.strokeStyle = '#D4AF6A';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, imgH);
        ctx.stroke();
      }
    }

    // Optional faint bounding boxes for all locally verified letters
    if (showAllBoxes && !dewarpMode) {
      letters.forEach((l) => {
        ctx.strokeStyle = l.isSacredName
          ? 'rgba(99, 102, 241, 0.45)'
          : 'rgba(16, 185, 129, 0.28)';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(l.bbox.x - 2, l.bbox.y - 2, l.bbox.w + 4, l.bbox.h + 4);
      });
    }

    // Draw Sacred Name protection locks & anomaly highlights (calm by default at normal zoom;
    // dense #id tags and resolved/non-critical boxes appear at >= 150% zoom or when explicitly toggled)
    if (!dewarpMode) {
      letters
        .filter((l) => l.isSacredName)
        .forEach((l) => {
          ctx.strokeStyle = showDenseOverlay
            ? 'rgba(99, 102, 241, 0.65)'
            : 'rgba(99, 102, 241, 0.38)';
          ctx.lineWidth = showDenseOverlay ? 2 : 1.5;
          ctx.beginPath();
          ctx.moveTo(l.bbox.x, l.bbox.y + l.bbox.h + 4);
          ctx.lineTo(l.bbox.x + l.bbox.w, l.bbox.y + l.bbox.h + 4);
          ctx.stroke();
        });

      anomalies.forEach((a, idx) => {
        const { x, y, w, h } = a.bbox_json;
        const isSelected = a.id === selectedAnomalyId;
        const isResolvedOrClean =
          a.child_test_status === 'passed' || a.severity === 'mehadrin' || a.resolved;

        // Hide non-critical / resolved boxes at normal zoom unless selected or explicitly enabled
        if (isResolvedOrClean && !isSelected && !showDenseOverlay && !showAllBoxes) {
          return;
        }

        let stroke = '#F59E0B';
        let fill = showDenseOverlay ? 'rgba(245, 158, 11, 0.13)' : 'rgba(245, 158, 11, 0.08)';

        if (a.is_sacred_name) {
          stroke = '#6366F1';
          fill = showDenseOverlay ? 'rgba(99, 102, 241, 0.18)' : 'rgba(99, 102, 241, 0.1)';
        } else if (isResolvedOrClean) {
          stroke = '#10B981';
          fill = 'rgba(16, 185, 129, 0.11)';
        } else if (a.severity === 'pasul') {
          stroke = '#EF4444';
          fill = showDenseOverlay ? 'rgba(239, 68, 68, 0.15)' : 'rgba(239, 68, 68, 0.1)';
        } else if (a.severity === 'rabbi_review') {
          stroke = '#8B5CF6';
          fill = showDenseOverlay ? 'rgba(139, 92, 246, 0.15)' : 'rgba(139, 92, 246, 0.09)';
        }

        const padBox = isSelected ? 4 : 3;
        ctx.fillStyle = fill;
        ctx.fillRect(x - padBox, y - padBox, w + padBox * 2, h + padBox * 2);
        ctx.strokeStyle = isSelected ? '#E8C98A' : stroke;
        ctx.lineWidth = isSelected ? 3 : showDenseOverlay ? 2 : 1.65;
        ctx.strokeRect(x - padBox, y - padBox, w + padBox * 2, h + padBox * 2);

        // Render compact #id badge ONLY when selected, zoomed >= 150%, or Tags (#) toggled on
        if (isSelected || showDenseOverlay) {
          const tagLabel = `#${idx + 1}`;
          const tagW = tagLabel.length >= 3 ? 26 : 22;
          const tagH = 16;
          const tagY = Math.max(2, y - padBox - tagH - 1);
          ctx.fillStyle = isSelected ? '#9A7132' : stroke;
          ctx.fillRect(x - padBox, tagY, tagW, tagH);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tagLabel, x - padBox + tagW / 2, tagY + tagH / 2 + 0.5);
        }
      });

      // Crisp luminous reticle highlight on ANY selected letter (clean or flagged)
      const activeHighlightBox = selectedAnomaly?.bbox_json ?? selectedLetter?.bbox ?? null;
      if (activeHighlightBox) {
        const { x, y, w, h } = activeHighlightBox;
        const pad = 6;
        const rx = x - pad;
        const ry = y - pad;
        const rw = w + pad * 2;
        const rh = h + pad * 2;
        const bracket = Math.min(12, Math.max(6, Math.round(Math.min(rw, rh) * 0.28)));

        ctx.save();
        ctx.fillStyle = 'rgba(212, 175, 106, 0.14)';
        ctx.fillRect(rx, ry, rw, rh);

        ctx.strokeStyle = 'rgba(232, 201, 138, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx, ry, rw, rh);

        // High-contrast precision corner brackets
        ctx.strokeStyle = '#FFFDF8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        // Top-left
        ctx.moveTo(rx, ry + bracket);
        ctx.lineTo(rx, ry);
        ctx.lineTo(rx + bracket, ry);
        // Top-right
        ctx.moveTo(rx + rw - bracket, ry);
        ctx.lineTo(rx + rw, ry);
        ctx.lineTo(rx + rw, ry + bracket);
        // Bottom-right
        ctx.moveTo(rx + rw, ry + rh - bracket);
        ctx.lineTo(rx + rw, ry + rh);
        ctx.lineTo(rx + rw - bracket, ry + rh);
        // Bottom-left
        ctx.moveTo(rx + bracket, ry + rh);
        ctx.lineTo(rx, ry + rh);
        ctx.lineTo(rx, ry + rh - bracket);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Rebuild cached 148x90 minimap base thumbnail + anomaly & selection dots
    if (!minimapBaseRef.current) {
      const base = document.createElement('canvas');
      base.width = 148;
      base.height = 90;
      minimapBaseRef.current = base;
    }
    const baseCanvas = minimapBaseRef.current;
    const bCtx = baseCanvas.getContext('2d');
    if (bCtx) {
      bCtx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
      bCtx.drawImage(originalCanvas, 0, 0, baseCanvas.width, baseCanvas.height);
      anomalies.forEach((a) => {
        const mx = ((a.bbox_json.x + a.bbox_json.w / 2) / imgW) * baseCanvas.width;
        const my = ((a.bbox_json.y + a.bbox_json.h / 2) / imgH) * baseCanvas.height;
        bCtx.fillStyle =
          a.severity === 'pasul' ? '#EF4444' : a.is_sacred_name ? '#6366F1' : '#F59E0B';
        bCtx.beginPath();
        bCtx.arc(mx, my, 3, 0, Math.PI * 2);
        bCtx.fill();
      });
      const focusBox = selectedAnomaly?.bbox_json ?? selectedLetter?.bbox ?? null;
      if (focusBox) {
        const mx = ((focusBox.x + focusBox.w / 2) / imgW) * baseCanvas.width;
        const my = ((focusBox.y + focusBox.h / 2) / imgH) * baseCanvas.height;
        bCtx.fillStyle = '#E8C98A';
        bCtx.strokeStyle = '#090C12';
        bCtx.lineWidth = 1.25;
        bCtx.beginPath();
        bCtx.arc(mx, my, 4, 0, Math.PI * 2);
        bCtx.fill();
        bCtx.stroke();
      }
    }
  }, [
    originalCanvas,
    binaryCanvas,
    skeletonCanvas,
    layerMode,
    splitRightLayer,
    curtainPct,
    letters,
    anomalies,
    selectedAnomalyId,
    selectedAnomaly,
    selectedLetter,
    dewarpMode,
    showAllBoxes,
    showDenseOverlay,
    imgW,
    imgH,
  ]);

  // Lightweight 60fps minimap viewport frame redraw (ONLY touches 148x90 canvas on zoom/pan!)
  useEffect(() => {
    const mini = minimapCanvasRef.current;
    const baseCanvas = minimapBaseRef.current;
    if (!mini || !baseCanvas) return;
    const mCtx = mini.getContext('2d');
    if (!mCtx) return;

    mCtx.clearRect(0, 0, mini.width, mini.height);
    mCtx.drawImage(baseCanvas, 0, 0);

    const baseW = displayCanvasRef.current?.offsetWidth || imgW;
    const baseH = displayCanvasRef.current?.offsetHeight || imgH;
    const vw = mini.width / zoom;
    const vh = mini.height / zoom;
    const normPanX = pan.x / Math.max(1, baseW * zoom);
    const normPanY = pan.y / Math.max(1, baseH * zoom);
    const vx = (mini.width - vw) / 2 - normPanX * mini.width;
    const vy = (mini.height - vh) / 2 - normPanY * mini.height;
    mCtx.strokeStyle = '#D4AF6A';
    mCtx.lineWidth = 1.5;
    mCtx.strokeRect(
      Math.max(0, Math.min(mini.width - Math.min(mini.width, vw), vx)),
      Math.max(0, Math.min(mini.height - Math.min(mini.height, vh), vy)),
      Math.min(mini.width, vw),
      Math.min(mini.height, vh)
    );
  }, [originalCanvas, anomalies, selectedAnomaly, selectedLetter, imgW, imgH, zoom, pan]);

  // Native non-passive wheel listener so preventDefault() never warns and zooms smoothly toward cursor
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setSmoothZoom(false);
      const curr = viewTransformRef.current;
      const delta = e.deltaY < 0 ? 0.16 : -0.16;
      const nextZoom = Math.max(0.6, Math.min(4.0, Math.round((curr.zoom + delta) * 100) / 100));
      if (nextZoom === curr.zoom) return;

      const rect = container.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const k = nextZoom / curr.zoom;
      const nextPanX = (e.clientX - centerX) - (e.clientX - centerX - curr.panX) * k;
      const nextPanY = (e.clientY - centerY) - (e.clientY - centerY - curr.panY) * k;
      commitViewTransform(nextZoom, nextPanX, nextPanY);
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, []);

  const updateCornerFromClientPoint = (idx: number, clientX: number, clientY: number) => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const minGap = 0.05;
    let clampedX = Math.max(0.01, Math.min(0.99, nx));
    let clampedY = Math.max(0.01, Math.min(0.99, ny));

    // Keep quadrilateral non-degenerate (TL=0, TR=1, BR=2, BL=3) so homography never inverts
    if (idx === 0) {
      clampedX = Math.min(clampedX, Math.min(corners[1].x, corners[2].x) - minGap);
      clampedY = Math.min(clampedY, Math.min(corners[3].y, corners[2].y) - minGap);
    } else if (idx === 1) {
      clampedX = Math.max(clampedX, Math.max(corners[0].x, corners[3].x) + minGap);
      clampedY = Math.min(clampedY, Math.min(corners[2].y, corners[3].y) - minGap);
    } else if (idx === 2) {
      clampedX = Math.max(clampedX, Math.max(corners[3].x, corners[0].x) + minGap);
      clampedY = Math.max(clampedY, Math.max(corners[1].y, corners[0].y) + minGap);
    } else if (idx === 3) {
      clampedX = Math.min(clampedX, Math.min(corners[2].x, corners[1].x) - minGap);
      clampedY = Math.max(clampedY, Math.max(corners[0].y, corners[1].y) + minGap);
    }

    clampedX = Math.max(0.01, Math.min(0.99, clampedX));
    clampedY = Math.max(0.01, Math.min(0.99, clampedY));

    const next: CornerPoints = [...corners] as CornerPoints;
    next[idx] = { x: clampedX, y: clampedY };
    onChangeCorners(next);
  };

  // Hit-test ANY detected letter OR anomaly marker on the parchment canvas
  const selectTargetAtPoint = (clientX: number, clientY: number) => {
    if (dewarpMode || !displayCanvasRef.current) return;
    const rect = displayCanvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const clickX = ((clientX - rect.left) / rect.width) * imgW;
    const clickY = ((clientY - rect.top) / rect.height) * imgH;
    if (clickX < -20 || clickX > imgW + 20 || clickY < -20 || clickY > imgH + 20) return;

    const pad = Math.max(8, Math.round(14 / Math.max(1, zoom)));

    // 1. Check anomaly hits first (pick closest center if overlapping)
    let bestAnomaly: LetterAnomaly | null = null;
    let bestAnomalyDist = Infinity;
    for (const a of anomalies) {
      const b = a.bbox_json;
      if (
        clickX >= b.x - pad &&
        clickX <= b.x + b.w + pad &&
        clickY >= b.y - pad &&
        clickY <= b.y + b.h + pad
      ) {
        const d = Math.hypot(clickX - (b.x + b.w / 2), clickY - (b.y + b.h / 2));
        if (d < bestAnomalyDist) {
          bestAnomalyDist = d;
          bestAnomaly = a;
        }
      }
    }

    // 2. Check ALL detected letters (pick closest center inside padded bbox)
    let bestLetter: SegmentedLetter | null = null;
    let bestLetterDist = Infinity;
    for (const l of letters) {
      const b = l.bbox;
      if (
        clickX >= b.x - pad &&
        clickX <= b.x + b.w + pad &&
        clickY >= b.y - pad &&
        clickY <= b.y + b.h + pad
      ) {
        const d = Math.hypot(clickX - (b.x + b.w / 2), clickY - (b.y + b.h / 2));
        if (d < bestLetterDist) {
          bestLetterDist = d;
          bestLetter = l;
        }
      }
    }

    // Prefer exact letter hit if it's strictly closer than a neighboring anomaly box
    if (bestAnomaly && (!bestLetter || bestAnomalyDist <= bestLetterDist + 6)) {
      onSelectAnomaly(bestAnomaly);
      return;
    }

    if (bestLetter) {
      // If this letter actually has a matching anomaly, link both seamlessly
      const linkedAnomaly = anomalies.find(
        (a) => a.letter_index === bestLetter!.index && a.anomaly_type !== 'chaser_missing'
      );
      if (linkedAnomaly) {
        onSelectAnomaly(linkedAnomaly);
      } else {
        onSelectLetter(bestLetter);
      }
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingCornerRef.current) return;
    // Only handle primary button for mouse; accept all touch/pen pointers
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    setSmoothZoom(false);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const curr = viewTransformRef.current;
    if (activePointersRef.current.size === 1) {
      pinchStartRef.current = null;
      isPanningRef.current = true;
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        panX: curr.panX,
        panY: curr.panY,
        moved: false,
      };
    } else if (activePointersRef.current.size === 2) {
      // Transition cleanly into 2-finger pinch-to-zoom anchored around pinch midpoint
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = containerRef.current?.getBoundingClientRect();
      const centerX = rect ? rect.left + rect.width / 2 : midX;
      const centerY = rect ? rect.top + rect.height / 2 : midY;
      pinchStartRef.current = {
        dist,
        midX,
        midY,
        centerX,
        centerY,
        zoom: curr.zoom,
        panX: curr.panX,
        panY: curr.panY,
      };
      panStartRef.current.moved = true;
      isPanningRef.current = false;
      setIsPanning(false);
    }
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingCornerRef.current && dewarpMode) {
      if (e.pointerId === draggingCornerRef.current.pointerId) {
        updateCornerFromClientPoint(draggingCornerRef.current.idx, e.clientX, e.clientY);
      }
      return;
    }

    if (!activePointersRef.current.has(e.pointerId)) {
      // Hover coordinate readout only when not actively panning/pinching (avoids mobile touch render churn)
      if (e.pointerType === 'mouse' && displayCanvasRef.current) {
        const rect = displayCanvasRef.current.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
        if (nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1) {
          const nextX = Math.round(nx * imgW);
          const nextY = Math.round(ny * imgH);
          setCursorCoords((prev) =>
            prev && prev.x === nextX && prev.y === nextY ? prev : { x: nextX, y: nextY }
          );
        } else {
          setCursorCoords((prev) => (prev === null ? prev : null));
        }
      }
      return;
    }
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const start = pinchStartRef.current;
      const nextZoom = Math.max(
        0.6,
        Math.min(4.0, Math.round((start.zoom * (dist / start.dist)) * 100) / 100)
      );
      const k = nextZoom / start.zoom;
      const nextPanX = (midX - start.centerX) - (start.midX - start.centerX - start.panX) * k;
      const nextPanY = (midY - start.centerY) - (start.midY - start.centerY - start.panY) * k;
      commitViewTransform(nextZoom, nextPanX, nextPanY);
      return;
    }

    if (activePointersRef.current.size === 1 && isPanningRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      if (Math.hypot(dx, dy) > 6) {
        panStartRef.current.moved = true;
      }
      const nextPanX = panStartRef.current.panX + dx;
      const nextPanY = panStartRef.current.panY + dy;
      viewTransformRef.current = {
        zoom: viewTransformRef.current.zoom,
        panX: nextPanX,
        panY: nextPanY,
      };
      setPan({ x: nextPanX, y: nextPanY });
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) {
      if (activePointersRef.current.size === 0 && isPanningRef.current) {
        isPanningRef.current = false;
        setIsPanning(false);
      }
      return;
    }

    const wasSingleTap =
      activePointersRef.current.size === 1 &&
      !panStartRef.current.moved &&
      !pinchStartRef.current &&
      !draggingCornerRef.current &&
      e.type === 'pointerup';

    // Remove pointer BEFORE releasing capture to prevent synchronous lostpointercapture re-entrancy
    activePointersRef.current.delete(e.pointerId);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if pointer capture was already released
    }

    if (wasSingleTap) {
      selectTargetAtPoint(e.clientX, e.clientY);
    }

    if (activePointersRef.current.size === 1) {
      // Smoothly re-anchor single-finger pan after releasing one pinch finger using live ref transform
      const [remaining] = Array.from(activePointersRef.current.values());
      const curr = viewTransformRef.current;
      pinchStartRef.current = null;
      panStartRef.current = {
        x: remaining.x,
        y: remaining.y,
        panX: curr.panX,
        panY: curr.panY,
        moved: true,
      };
      if (!isPanningRef.current) {
        isPanningRef.current = true;
        setIsPanning(true);
      }
    } else if (activePointersRef.current.size === 0) {
      pinchStartRef.current = null;
      if (isPanningRef.current) {
        isPanningRef.current = false;
        setIsPanning(false);
      }
    }
  };

  const handleCornerPointerDown = (idx: number, e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic pointers
    }
    draggingCornerRef.current = { idx, pointerId: e.pointerId };
    setDraggingCornerIdx(idx);
  };

  const handleCornerPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingCornerRef.current || draggingCornerRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    updateCornerFromClientPoint(draggingCornerRef.current.idx, e.clientX, e.clientY);
  };

  const handleCornerPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingCornerRef.current || draggingCornerRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    draggingCornerRef.current = null;
    setDraggingCornerIdx(null);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if pointer capture was already released
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (!onDropFile) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (!onDropFile) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!onDropFile) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!onDropFile) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onDropFile(file);
    }
  };

  const resetView = () => {
    setSmoothZoom(true);
    commitViewTransform(1, 0, 0);
  };

  const stepZoom = (delta: number) => {
    setSmoothZoom(true);
    const curr = viewTransformRef.current;
    const nextZoom = Math.max(0.6, Math.min(4, Math.round((curr.zoom + delta) * 100) / 100));
    commitViewTransform(nextZoom, curr.panX, curr.panY);
  };

  const cornerLabels = ['TL', 'TR', 'BR', 'BL'];

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex-1 min-w-0 min-h-0 flex flex-col bg-[#EFE9DC] dark:bg-[#070A0F] overflow-x-clip lg:overflow-hidden select-none"
    >
      {/* Top Canvas Instrument Toolbar — strictly <= 2 compact, unclipped rows on 360px–412px mobile */}
      <div className="shrink-0 relative flex flex-col xl:flex-row xl:items-center xl:justify-between gap-1.5 px-2.5 sm:px-3 py-2 border-b border-black/8 dark:border-white/8 bg-[#FFFDF8] dark:bg-[#0D111A] z-20 min-w-0">
        {/* Row 1: Layer Mode Segmented Control (+ Split Curtain slider when active) */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <div className="grid grid-cols-4 sm:inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.04] border border-black/8 dark:border-white/8 w-full sm:w-auto">
            {(
              [
                { id: 'original', label: t.studio.viewOriginal },
                { id: 'binary', label: t.studio.viewBinary },
                { id: 'skeleton', label: t.studio.viewSkeleton },
                { id: 'split', label: t.studio.splitCurtain },
              ] as { id: CanvasLayerMode; label: string }[]
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setLayerMode(mode.id)}
                className={`px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors text-center truncate ${
                  layerMode === mode.id
                    ? 'bg-[#FFFDF8] dark:bg-[#1B2335] text-[#9A7132] dark:text-[#E8C98A] shadow-xs'
                    : 'text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {layerMode === 'split' && (
            <div className="flex items-center gap-1.5 text-xs min-w-0">
              <SplitSquareHorizontal className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
              <input
                type="range"
                min={5}
                max={95}
                value={curtainPct}
                onChange={(e) => setCurtainPct(Number(e.target.value))}
                className="w-20 sm:w-24 accent-[#D4AF6A]"
                aria-label="Split Curtain Position"
              />
              <button
                type="button"
                onClick={() =>
                  setSplitRightLayer((prev) => (prev === 'skeleton' ? 'binary' : 'skeleton'))
                }
                className="px-2 py-0.5 rounded-md border border-black/10 dark:border-white/10 text-[11px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE] whitespace-nowrap"
              >
                {splitRightLayer === 'skeleton' ? 'R: Skel' : 'R: Bin'}
              </button>
            </div>
          )}
        </div>

        {/* Row 2: Inspection Overlays + Compact Unified Zoom (- / 100% / +) */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0 max-w-full">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {onToggleAllLettersPanel && (
              <button
                type="button"
                onClick={onToggleAllLettersPanel}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  showAllLettersPanel
                    ? 'border-[#9A7132]/60 dark:border-[#D4AF6A]/60 bg-[#9A7132]/12 dark:bg-[#D4AF6A]/15 text-[#9A7132] dark:text-[#E8C98A]'
                    : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
                }`}
                title={t.studio.allLettersTitle}
              >
                <LayoutGrid className="w-3 h-3 shrink-0" />
                <span>{t.studio.allLettersBtn}</span>
                <span className="font-mono-tabular opacity-75">({letters.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowOverlayTags((v) => !v)}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                showOverlayTags || isDetailZoom
                  ? 'border-[#9A7132]/45 dark:border-[#D4AF6A]/45 bg-[#9A7132]/10 dark:bg-[#D4AF6A]/12 text-[#9A7132] dark:text-[#E8C98A]'
                  : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
              }`}
              title={t.studio.overlayTagsBtn}
            >
              <Tag className="w-3 h-3 shrink-0" />
              <span>{t.studio.overlayTagsBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAllBoxes((v) => !v)}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                showAllBoxes
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
              }`}
              title={t.studio.overlayBoxesBtn}
            >
              <Scan className="w-3 h-3 shrink-0" />
              <span>{t.studio.overlayBoxesBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setDewarpMode((v) => !v)}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                dewarpMode
                  ? 'border-[#D4AF6A] bg-[#D4AF6A]/20 text-[#9A7132] dark:text-[#E8C98A]'
                  : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]'
              }`}
            >
              <Move className="w-3 h-3 shrink-0" />
              <span>{t.studio.dewarpMode}</span>
            </button>

            {dewarpMode && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onApplyDewarp();
                    setDewarpMode(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] hover:opacity-90 whitespace-nowrap shrink-0"
                >
                  <Check className="w-3 h-3 shrink-0" />
                  <span>{t.studio.applyDewarp}</span>
                </button>
                <button
                  type="button"
                  onClick={onResetCorners}
                  className="p-1 rounded-md border border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE] shrink-0"
                  title={t.studio.resetCorners}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {/* Unified Compact Zoom (- / 100% Reset / +) */}
          <div className="inline-flex items-center rounded-md border border-black/10 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03] shrink-0 ml-auto">
            <button
              type="button"
              onClick={() => stepZoom(-0.25)}
              className="px-1.5 py-1 hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8] rounded-l-md"
              aria-label="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetView}
              title={t.studio.resetViewBtn}
              aria-label={t.studio.resetViewBtn}
              className={`px-2 py-1 text-[11px] font-mono-tabular font-medium border-x border-black/10 dark:border-white/10 transition-colors whitespace-nowrap ${
                isZoomedOrPanned
                  ? 'bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12]'
                  : 'text-[#1C1917] dark:text-[#F8F5EE] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {isZoomedOrPanned ? `${Math.round(zoom * 100)}% ↺` : '100%'}
            </button>
            <button
              type="button"
              onClick={() => stepZoom(0.25)}
              className="px-1.5 py-1 hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8] rounded-r-md"
              aria-label="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Visible Error Banner (never silent) */}
      {imageError && (
        <div className="shrink-0 z-20 flex items-start justify-between gap-2 px-3 py-2 bg-red-500/12 border-b border-red-500/35 text-xs text-red-800 dark:text-red-200">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <span className="leading-snug break-words">{imageError}</span>
          </div>
          {onClearImageError && (
            <button
              type="button"
              onClick={onClearImageError}
              aria-label="Dismiss error"
              className="p-0.5 rounded hover:bg-red-500/15 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Active File Metadata Strip + Compact "Change Source" Dropdown */}
      {loadedImageMeta && (
        <div className="relative z-20 shrink-0 flex items-center justify-between gap-2 px-2.5 sm:px-3 py-1 bg-[#F8F4EC]/90 dark:bg-[#0B0F18]/90 border-b border-black/5 dark:border-white/5 text-[11px] text-[#57534E] dark:text-[#94A3B8]">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <FileImage className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <span className="font-medium text-[#1C1917] dark:text-[#F8F5EE] truncate">
              {loadedImageMeta.fileName}
            </span>
            <span className="font-mono-tabular shrink-0 hidden sm:inline">
              · {loadedImageMeta.processedWidth}×{loadedImageMeta.processedHeight}px
            </span>
            {loadedImageMeta.wasDownscaled && (
              <span className="text-[#9A7132] dark:text-[#E8C98A] font-mono-tabular shrink-0 hidden md:inline">
                ({t.studio.downscaledTag})
              </span>
            )}
          </div>

          {(onSelectFileSource || onPasteSource || onLoadDemoSource) && (
            <div ref={sourceMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setSourceMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#9A7132]/30 dark:border-[#D4AF6A]/30 bg-[#9A7132]/[0.07] dark:bg-[#D4AF6A]/[0.09] text-[11px] font-medium text-[#9A7132] dark:text-[#E8C98A] hover:border-[#D4AF6A] transition-colors whitespace-nowrap"
              >
                <span>{t.studio.changeSourceBtn}</span>
                <ChevronDown
                  className={`w-3 h-3 shrink-0 transition-transform ${
                    sourceMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {sourceMenuOpen && (
                <div className="absolute right-0 top-full mt-1 w-48 rounded-xl border border-[#9A7132]/25 dark:border-[#D4AF6A]/25 bg-[#FFFDF8] dark:bg-[#131926] shadow-2xl p-1.5 space-y-0.5 z-40">
                  {onSelectFileSource && (
                    <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer">
                      <FileUp className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                      <span>{t.studio.uploadParchment}</span>
                      <input
                        type="file"
                        accept={ACCEPTED_IMAGE_MIME}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          setSourceMenuOpen(false);
                          if (file) onSelectFileSource(file, 'upload');
                        }}
                        className="sr-only"
                      />
                    </label>
                  )}
                  {onSelectFileSource && (
                    <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer">
                      <Smartphone className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                      <span>{t.studio.cameraCapture}</span>
                      <input
                        type="file"
                        accept={ACCEPTED_IMAGE_MIME}
                        capture="environment"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          setSourceMenuOpen(false);
                          if (file) onSelectFileSource(file, 'camera');
                        }}
                        className="sr-only"
                      />
                    </label>
                  )}
                  {onPasteSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMenuOpen(false);
                        onPasteSource();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:bg-black/5 dark:hover:bg-white/8 text-left"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                      <span>{t.studio.pasteImage}</span>
                    </button>
                  )}
                  {onLoadDemoSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMenuOpen(false);
                        onLoadDemoSource();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:bg-black/5 dark:hover:bg-white/8 text-left"
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                      <span>{t.studio.loadDemo}</span>
                    </button>
                  )}
                  {onOpenMacroCamera && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMenuOpen(false);
                        onOpenMacroCamera();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#1C1917] dark:text-[#F8F5EE] hover:bg-black/5 dark:hover:bg-white/8 text-left border-t border-black/6 dark:border-white/6 mt-1 pt-2"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                      <span>{t.studio.macroCamera}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Zoomable & Pannable Viewport (Mouse + Touch Pan + 2-Finger Pinch-to-Zoom) */}
      <div
        ref={containerRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerUp}
        onPointerCancel={handleViewportPointerUp}
        onLostPointerCapture={handleViewportPointerUp}
        className={`relative flex-1 min-h-[210px] sm:min-h-[260px] lg:min-h-0 flex items-center justify-center overflow-hidden p-2.5 sm:p-5 touch-none ${
          dewarpMode ? 'cursor-crosshair' : isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          className={`relative max-w-full max-h-full will-change-transform ${
            smoothZoom
              ? 'transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]'
              : 'transition-none'
          }`}
        >
          <canvas
            ref={displayCanvasRef}
            className={`max-w-full ${
              (selectedLetter || selectedAnomaly) && !dewarpMode
                ? 'max-h-[38dvh] sm:max-h-[46dvh] lg:max-h-[72dvh]'
                : 'max-h-[48dvh] sm:max-h-[56dvh] lg:max-h-[72dvh]'
            } w-auto h-auto rounded-lg shadow-xl border border-[#9A7132]/25 dark:border-[#D4AF6A]/20 block`}
          />

          {/* GPU-Smooth Progressive Darkening Scan Veil (pointer-events-none, transform + opacity only) */}
          {veilVisible && (
            <div
              style={{ opacity: veilOpacity }}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-md overflow-hidden transition-opacity duration-500 ease-out will-change-[opacity]"
            >
              {/* Subtle translucent darkening across processed top portion (ink stays clearly readable) */}
              <div
                style={{
                  transform: `scaleY(${veilPct / 100})`,
                  transformOrigin: 'top center',
                }}
                className="absolute inset-0 bg-gradient-to-b from-[#090C12]/18 via-[#090C12]/22 to-[#090C12]/28 transition-transform duration-300 ease-out will-change-transform"
              />
              {/* Crisp glowing antique-gold leading scan edge tracking exact progress */}
              <div
                style={{
                  transform: `translate3d(0, ${veilPct}%, 0)`,
                }}
                className="absolute inset-0 transition-transform duration-300 ease-out will-change-transform"
              >
                <div className="absolute inset-x-0 -top-9 h-9 bg-gradient-to-b from-transparent to-[#D4AF6A]/20" />
                <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#D4AF6A]/45 via-[#E8C98A] to-[#D4AF6A]/45 shadow-[0_0_12px_rgba(232,201,138,0.88)]" />
              </div>
            </div>
          )}

          {/* Interactive 4-Corner Perspective Dewarp Overlay (Touch & Mouse) */}
          {dewarpMode && (
            <div className="absolute inset-0 pointer-events-none">
              <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                <polygon
                  points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                  fill="rgba(212, 175, 106, 0.08)"
                  stroke="#D4AF6A"
                  strokeWidth="0.6"
                  strokeDasharray="1.8 1.2"
                />
              </svg>
              {corners.map((pt, idx) => (
                <button
                  key={cornerLabels[idx]}
                  type="button"
                  onPointerDown={(e) => handleCornerPointerDown(idx, e)}
                  onPointerMove={handleCornerPointerMove}
                  onPointerUp={handleCornerPointerUp}
                  onPointerCancel={handleCornerPointerUp}
                  onLostPointerCapture={handleCornerPointerUp}
                  style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%` }}
                  aria-label={`Drag ${cornerLabels[idx]} dewarp corner`}
                  className="pointer-events-auto touch-none absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-move focus:outline-none"
                >
                  <span
                    className={`w-7 h-7 rounded-full bg-[#090C12]/92 border-2 text-[10px] font-mono-tabular font-semibold flex items-center justify-center shadow-lg transition-transform ${
                      draggingCornerIdx === idx
                        ? 'border-white text-white scale-115 ring-2 ring-[#D4AF6A]/60'
                        : 'border-[#E8C98A] text-[#E8C98A] hover:scale-110'
                    }`}
                  >
                    {cornerLabels[idx]}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Non-Blocking Top-Center Progress Pill while Scan Veil Sweeps Across Parchment */}
        {veilVisible && (
          <div
            style={{ opacity: veilOpacity }}
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] px-3 py-1.5 rounded-lg bg-[#090C12]/84 border border-[#D4AF6A]/35 backdrop-blur-md shadow-xl transition-opacity duration-500 ease-out will-change-[opacity]"
          >
            <div className="flex items-center justify-between gap-3 text-[11px] text-[#F8F5EE]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Loader2 className="w-3 h-3 text-[#E8C98A] animate-spin shrink-0" />
                <span className="truncate font-medium">
                  {veilLabel || t.studio.analyzing}
                </span>
              </div>
              <span className="font-mono-tabular text-[#E8C98A] font-semibold shrink-0">
                {Math.round(veilPct)}%
              </span>
            </div>
            <div className="mt-1.5 h-1 w-48 sm:w-64 max-w-full rounded-full bg-white/12 overflow-hidden">
              <div
                style={{
                  transform: `scaleX(${veilPct / 100})`,
                  transformOrigin: 'left center',
                }}
                className="h-full w-full bg-gradient-to-r from-[#D4AF6A] to-[#E8C98A] transition-transform duration-300 ease-out will-change-transform"
              />
            </div>
          </div>
        )}

        {/* Lightweight Non-Blocking Decoding Indicator (only before first frame paints) */}
        {imageLoading && !veilVisible && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-lg bg-[#090C12]/84 border border-[#D4AF6A]/30 backdrop-blur-md flex items-center gap-2 shadow-xl text-xs font-medium text-[#F8F5EE]">
            <Loader2 className="w-3.5 h-3.5 text-[#E8C98A] animate-spin shrink-0" />
            <span>{t.studio.loadingImage}</span>
          </div>
        )}

        {/* Drag-and-Drop Overlay */}
        {isDragOver && (
          <div className="pointer-events-none absolute inset-3 z-30 rounded-xl border-2 border-dashed border-[#D4AF6A] bg-[#090C12]/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 p-4 text-center">
            <Upload className="w-8 h-8 text-[#E8C98A]" />
            <div className="text-sm font-semibold text-[#F8F5EE]">{t.studio.dropActive}</div>
            <div className="text-xs text-[#94A3B8]">JPEG · PNG · WebP</div>
          </div>
        )}

        {/* Prominent Floating 100% / Reset View Pill when zoomed/panned without an active selection */}
        {isZoomedOrPanned && !selectedLetter && !selectedAnomaly && !dewarpMode && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              resetView();
            }}
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#090C12]/88 border border-[#D4AF6A]/45 text-[#E8C98A] text-xs font-medium backdrop-blur-md shadow-xl hover:bg-[#090C12] transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            <span>{t.studio.resetViewBtn}</span>
          </button>
        )}

        {/* Bottom-Left Coordinate & Resolution HUD (hidden on small mobile when letter bar is visible to avoid overlap) */}
        <div
          className={`${
            selectedLetter || selectedAnomaly || isZoomedOrPanned ? 'hidden xl:flex' : 'flex'
          } absolute bottom-2.5 left-2.5 max-w-[calc(100%-20px)] items-center gap-2 px-2.5 py-1 rounded-md bg-[#090C12]/80 border border-[#D4AF6A]/20 text-[11px] font-mono-tabular text-[#F8F5EE] backdrop-blur-md`}
        >
          <Crosshair className="w-3.5 h-3.5 text-[#D4AF6A] shrink-0" />
          <span className="truncate">
            {cursorCoords ? `X:${cursorCoords.x} Y:${cursorCoords.y}` : `${imgW}×${imgH}px`}
          </span>
          <span className="opacity-40">|</span>
          <span className="text-[#E8C98A] whitespace-nowrap">{anomalies.length} flags</span>
        </div>

        {/* Bottom-Right Live Minimap */}
        <div className="hidden lg:block absolute bottom-2.5 right-2.5 rounded-md overflow-hidden border border-[#D4AF6A]/35 bg-[#090C12]/90 shadow-lg p-1">
          <canvas ref={minimapCanvasRef} width={148} height={90} className="block rounded-xs" />
        </div>
      </div>

      {/* Compact Docked Selected-Letter Bar — full-width readable status + zero bottom clipping on mobile */}
      {(selectedLetter || selectedAnomaly) && !dewarpMode && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 relative z-20 border-t border-[#D4AF6A]/25 bg-[#0D111A] text-[#F8F5EE] px-3 py-2.5 pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
        >
          <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            {(() => {
              const honest = selectedLetter ? getHonestDisplayChar(selectedLetter) : null;
              const shownChar =
                selectedAnomaly?.arbitrator_verdict_json?.identified_letter ||
                (selectedAnomaly && selectedAnomaly.local_confidence >= 0.6
                  ? selectedAnomaly.detected_char
                  : honest?.char || selectedAnomaly?.expected_char || '·');
              const isUnverified =
                !selectedAnomaly?.arbitrator_verdict_json && Boolean(honest?.unverified);
              const expected = selectedAnomaly?.expected_char || selectedLetter?.expectedChar;
              return (
                <>
                  <span
                    dir="rtl"
                    className={`font-stam text-xl sm:text-2xl font-bold leading-none px-2 py-1 rounded-md bg-white/8 shrink-0 ${
                      isUnverified ? 'text-[#CBD5E1] border border-dashed border-white/25' : 'text-[#E8C98A]'
                    }`}
                    title={isUnverified ? 'Unverified canonical alignment' : undefined}
                  >
                    {shownChar}
                  </span>
                  <div className="min-w-0 flex-1 text-[11px] leading-snug space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono-tabular text-[#F8F5EE]">
                      <span className="font-semibold">
                        L{(selectedAnomaly?.line_index ?? selectedLetter?.lineIndex ?? 0) + 1} · #
                        {(selectedAnomaly?.letter_index ?? selectedLetter?.index ?? 0) + 1}
                      </span>
                      {expected && !isUnverified && expected !== shownChar && (
                        <span className="text-[#94A3B8]">
                          (
                          <span dir="rtl" className="font-stam text-xs text-[#E8C98A]">
                            {expected}
                          </span>
                          )
                        </span>
                      )}
                      <span className="text-[#94A3B8]">·</span>
                      <span className="text-[#CBD5E1]">
                        {isUnverified
                          ? lang === 'ka'
                            ? 'არავერიფიცირებული'
                            : lang === 'he'
                              ? 'ממתין לאימות'
                              : 'Unverified'
                          : `${Math.round(
                              (selectedAnomaly?.local_confidence ??
                                selectedLetter?.localConfidence ??
                                0) * 100
                            )}%`}
                      </span>
                    </div>
              <div className="text-[11px] leading-snug break-words">
                <span
                  className={
                    selectedAnomaly
                      ? selectedAnomaly.severity === 'pasul'
                        ? 'text-red-400 font-medium'
                        : selectedAnomaly.severity === 'rabbi_review'
                          ? 'text-violet-300 font-medium'
                          : 'text-amber-300 font-medium'
                      : 'text-emerald-400 font-medium'
                  }
                >
                  {selectedAnomaly
                    ? t.anomalies[selectedAnomaly.anomaly_type].title
                    : t.studio.letterCleanStatus}
                  {selectedAnomaly &&
                    selectedAnomaly.local_confidence < 0.5 &&
                    !selectedAnomaly.arbitrator_verdict_json &&
                    !selectedAnomaly.is_advisory &&
                    selectedAnomaly.severity !== 'pasul' && (
                      <span className="ml-1.5 text-[#94A3B8] font-normal">
                        ({lang === 'ka' ? 'გადამოწმება' : lang === 'he' ? 'לאימות' : 'Review'})
                      </span>
                    )}
                </span>
              </div>
            </div>
                </>
              );
            })()}
            {onClearSelection && (
              <button
                type="button"
                onClick={onClearSelection}
                className="sm:hidden p-1.5 rounded-lg hover:bg-white/10 text-[#94A3B8] hover:text-white transition-colors shrink-0 -mr-1"
                aria-label="Clear selected letter"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-1.5 shrink-0">
            {onOpenChildTestForSelected && (
              <button
                type="button"
                onClick={onOpenChildTestForSelected}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF6A] text-[#090C12] text-xs font-semibold hover:bg-[#E8C98A] transition-colors whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span>{t.studio.openChildTestBtn}</span>
              </button>
            )}
            <button
              type="button"
              onClick={resetView}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/18 bg-white/8 hover:bg-white/15 text-xs font-medium text-[#F8F5EE] transition-colors whitespace-nowrap"
              title={t.studio.resetViewBtn}
            >
              <Maximize2 className="w-3 h-3 shrink-0" />
              <span className="font-mono-tabular">100%</span>
            </button>
            {onClearSelection && (
              <button
                type="button"
                onClick={onClearSelection}
                className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-white/10 text-[#94A3B8] hover:text-white transition-colors"
                aria-label="Clear selected letter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

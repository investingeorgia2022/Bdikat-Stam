import type {
  BBox,
  CornerPoints,
  EngineSettings,
  LetterAnomaly,
  OpticalMetrics,
  ScriptStyle,
  SegmentedLetter,
} from '../types/stam';
import { CONFUSABLE_PAIRS, SCRIPT_PROFILES } from '../halacha/canonicalTexts';
import type { DemoGlyphTruth } from './demoParchment';
import { PipelinePerfTracer, yieldToMain } from './perfTracer';

declare global {
  interface Window {
    cv?: {
      Mat: new () => OpenCVMat;
      matFromImageData: (imgData: ImageData) => OpenCVMat;
      cvtColor: (src: OpenCVMat, dst: OpenCVMat, code: number) => void;
      Laplacian: (src: OpenCVMat, dst: OpenCVMat, ddepth: number) => void;
      meanStdDev: (src: OpenCVMat, mean: OpenCVMat, stddev: OpenCVMat) => void;
      COLOR_RGBA2GRAY: number;
      CV_64F: number;
    };
  }
}

interface OpenCVMat {
  data64F?: Float64Array;
  delete: () => void;
}

let opencvStatus: 'idle' | 'loading' | 'ready' | 'fallback' = 'idle';

export function getOpenCVStatus(): 'idle' | 'loading' | 'ready' | 'fallback' {
  return opencvStatus;
}

/**
 * Attempts to load OpenCV.js WASM asynchronously in the background.
 * Properly cleans up polling intervals on timeout/error so no background timers leak.
 */
export function initOpenCVBackground(): Promise<'ready' | 'fallback'> {
  if (typeof window === 'undefined') return Promise.resolve('fallback');
  if (window.cv && typeof window.cv.matFromImageData === 'function') {
    opencvStatus = 'ready';
    return Promise.resolve('ready');
  }
  if (opencvStatus === 'loading' || opencvStatus === 'fallback') {
    return Promise.resolve(opencvStatus === 'loading' ? 'fallback' : opencvStatus);
  }

  opencvStatus = 'loading';
  return new Promise((resolve) => {
    let checkInterval: number | undefined;
    let settled = false;

    const finish = (status: 'ready' | 'fallback') => {
      if (settled) return;
      settled = true;
      if (checkInterval !== undefined) {
        window.clearInterval(checkInterval);
        checkInterval = undefined;
      }
      window.clearTimeout(timeout);
      opencvStatus = status;
      resolve(status);
    };

    const timeout = window.setTimeout(() => {
      finish('fallback');
    }, 3500);

    const script = document.createElement('script');
    script.src = 'https://docs.opencv.org/4.10.0/opencv.js';
    script.async = true;
    script.onload = () => {
      if (settled) return;
      checkInterval = window.setInterval(() => {
        if (window.cv && typeof window.cv.matFromImageData === 'function') {
          finish('ready');
        }
      }, 150);
    };
    script.onerror = () => {
      finish('fallback');
    };
    document.head.appendChild(script);
  });
}

/**
 * Computes Laplacian variance (sharpness) using OpenCV.js with strict try/finally Mat.delete(),
 * or deterministic TypeScript 3x3 discrete Laplacian convolution when OpenCV WASM is not yet ready.
 */
export function computeLaplacianVariance(imgData: ImageData): {
  variance: number;
  backend: 'opencv_wasm' | 'ts_deterministic';
} {
  if (typeof window !== 'undefined' && window.cv && typeof window.cv.matFromImageData === 'function') {
    const cv = window.cv;
    const src = cv.matFromImageData(imgData);
    const gray = new cv.Mat();
    const lap = new cv.Mat();
    const mean = new cv.Mat();
    const std = new cv.Mat();
    try {
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      cv.Laplacian(gray, lap, cv.CV_64F);
      cv.meanStdDev(lap, mean, std);
      const sd = std.data64F?.[0] ?? 0;
      return { variance: Math.round(sd * sd * 10) / 10, backend: 'opencv_wasm' };
    } catch {
      // Fall through cleanly to deterministic TypeScript implementation
    } finally {
      src.delete();
      gray.delete();
      lap.delete();
      mean.delete();
      std.delete();
    }
  }

  // Deterministic TypeScript 3x3 Laplacian variance on grayscale ROI
  const { width, height, data } = imgData;
  const step = width > 900 ? 2 : 1;
  const gw = Math.floor(width / step);
  const gh = Math.floor(height / step);
  const gray = new Float32Array(gw * gh);

  for (let y = 0; y < gh; y++) {
    const srcRow = y * step * width;
    const dstRow = y * gw;
    for (let x = 0; x < gw; x++) {
      const idx = (srcRow + x * step) * 4;
      gray[dstRow + x] = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < gh - 1; y++) {
    const row = y * gw;
    for (let x = 1; x < gw - 1; x++) {
      const i = row + x;
      const lap = gray[i - gw] + gray[i + gw] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }

  const mean = count > 0 ? sum / count : 0;
  const variance = count > 0 ? sumSq / count - mean * mean : 0;
  return { variance: Math.round(variance * 10) / 10, backend: 'ts_deterministic' };
}

/**
 * Solves 8x8 linear system for exact 4-point projective homography (dst -> src).
 */
function solveHomography(
  srcPts: [number, number][],
  dstPts: [number, number][]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const [u, v] = dstPts[i];
    const [x, y] = srcPts[i];
    A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
    b.push(x);
    A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
    b.push(y);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) pivot = row;
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = A[col][col] || 1e-9;
    for (let j = col; j < n; j++) A[col][j] /= div;
    b[col] /= div;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }

  return [...b, 1];
}

/**
 * Stage 1: Cooperative Interactive 4-Point Perspective Dewarping.
 * Yields between horizontal row strips so large photos never block touch/paint frames.
 */
export async function applyPerspectiveDewarpAsync(
  sourceCanvas: HTMLCanvasElement,
  corners: CornerPoints,
  isCancelled?: () => boolean
): Promise<HTMLCanvasElement> {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  const isIdentity =
    Math.abs(corners[0].x) < 0.004 &&
    Math.abs(corners[0].y) < 0.004 &&
    Math.abs(corners[1].x - 1) < 0.004 &&
    Math.abs(corners[1].y) < 0.004 &&
    Math.abs(corners[2].x - 1) < 0.004 &&
    Math.abs(corners[2].y - 1) < 0.004 &&
    Math.abs(corners[3].x) < 0.004 &&
    Math.abs(corners[3].y - 1) < 0.004;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true })!;

  if (isIdentity) {
    outCtx.drawImage(sourceCanvas, 0, 0);
    return outCanvas;
  }

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
  const srcImg = srcCtx.getImageData(0, 0, w, h);
  const dstImg = outCtx.createImageData(w, h);

  const srcPts: [number, number][] = corners.map((c) => [c.x * w, c.y * h]);
  const dstPts: [number, number][] = [
    [0, 0],
    [w - 1, 0],
    [w - 1, h - 1],
    [0, h - 1],
  ];

  const H = solveHomography(srcPts, dstPts);
  const sData = srcImg.data;
  const dData = dstImg.data;
  const H0 = H[0], H1 = H[1], H2 = H[2];
  const H3 = H[3], H4 = H[4], H5 = H[5];
  const H6 = H[6], H7 = H[7], H8 = H[8];
  const w4 = w * 4;
  const ROW_SLICE = 180;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const denom = H6 * x + H7 * y + H8;
      const sx = (H0 * x + H1 * y + H2) / denom;
      const sy = (H3 * x + H4 * y + H5) / denom;
      const di = (rowOff + x) * 4;

      if (sx >= 0 && sx < w - 1 && sy >= 0 && sy < h - 1) {
        const x0 = sx | 0;
        const y0 = sy | 0;
        const dx = sx - x0;
        const dy = sy - y0;
        const idx0 = 1 - dx;
        const idy0 = 1 - dy;
        const i00 = (y0 * w + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + w4;
        const i11 = i01 + 4;

        dData[di] = ((sData[i00] * idx0 + sData[i10] * dx) * idy0 + (sData[i01] * idx0 + sData[i11] * dx) * dy + 0.5) | 0;
        dData[di + 1] = ((sData[i00 + 1] * idx0 + sData[i10 + 1] * dx) * idy0 + (sData[i01 + 1] * idx0 + sData[i11 + 1] * dx) * dy + 0.5) | 0;
        dData[di + 2] = ((sData[i00 + 2] * idx0 + sData[i10 + 2] * dx) * idy0 + (sData[i01 + 2] * idx0 + sData[i11 + 2] * dx) * dy + 0.5) | 0;
        dData[di + 3] = 255;
      } else {
        dData[di] = 235;
        dData[di + 1] = 223;
        dData[di + 2] = 192;
        dData[di + 3] = 255;
      }
    }
    if (y > 0 && y % ROW_SLICE === 0) {
      await yieldToMain();
      if (isCancelled?.()) return outCanvas;
    }
  }

  outCtx.putImageData(dstImg, 0, 0);
  return outCanvas;
}

/**
 * Cooperative Illumination normalization + Adaptive thresholding (THRESH_BINARY_INV)
 * Yields between row batches to keep mobile UI smooth.
 */
export async function binarizeParchmentAsync(
  imgData: ImageData,
  adaptiveC: number,
  isCancelled?: () => boolean
): Promise<{
  binary: Uint8Array;
  gray: Uint8Array;
  binaryCanvas: HTMLCanvasElement;
  glarePct: number;
  inkBounds: { minX: number; minY: number; maxX: number; maxY: number };
}> {
  const w = imgData.width;
  const h = imgData.height;
  const data = imgData.data;
  const totalPixels = w * h;

  const gray = new Uint8Array(totalPixels);
  let clippedBright = 0;
  let parchmentPixels = 0;
  let lumSum = 0;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const lum = (0.299 * r + 0.587 * g + 0.114 * b + 0.5) | 0;
    gray[i] = lum;
    lumSum += lum;
    if (lum > 120) {
      parchmentPixels++;
      if (r > 245 && g > 245 && b > 245) {
        clippedBright++;
      }
    }
  }

  await yieldToMain();
  if (isCancelled?.()) {
    const emptyCanvas = document.createElement('canvas');
    emptyCanvas.width = w;
    emptyCanvas.height = h;
    return {
      binary: new Uint8Array(totalPixels),
      gray,
      binaryCanvas: emptyCanvas,
      glarePct: 0,
      inkBounds: { minX: 1, minY: 1, maxX: w - 2, maxY: h - 2 },
    };
  }

  const glarePct =
    parchmentPixels > 0 ? Math.round((clippedBright / parchmentPixels) * 1000) / 10 : 0;
  const globalMeanLum = lumSum / Math.max(1, totalPixels);
  const maxInkLum = Math.min(185, Math.max(142, Math.round(globalMeanLum * 0.78)));

  // Integral image for fast large-kernel local background illumination estimation
  const w1 = w + 1;
  const integral = new Float64Array(w1 * (h + 1));
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * w;
    const curRow = y * w1;
    const prevRow = (y - 1) * w1;
    for (let x = 1; x <= w; x++) {
      rowSum += gray[srcRow + x - 1];
      integral[curRow + x] = integral[prevRow + x] + rowSum;
    }
  }

  await yieldToMain();

  const radius = Math.max(18, Math.min(36, Math.round(Math.min(w, h) * 0.028)));
  const binary = new Uint8Array(totalPixels);
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
  const maskImg = maskCtx.createImageData(w, h);
  const mData = maskImg.data;

  const thresholdOffset = Math.max(12, Math.min(65, adaptiveC + 24));
  let minInkX = w;
  let maxInkX = 0;
  let minInkY = h;
  let maxInkY = 0;
  const ROW_SLICE = 240;

  for (let y = 0; y < h; y++) {
    const y0 = y > radius ? y - radius : 0;
    const y1 = y + radius + 1 < h ? y + radius + 1 : h;
    const dy = y1 - y0;
    const intY0 = y0 * w1;
    const intY1 = y1 * w1;
    const rowOff = y * w;

    for (let x = 0; x < w; x++) {
      const x0 = x > radius ? x - radius : 0;
      const x1 = x + radius + 1 < w ? x + radius + 1 : w;
      const area = dy * (x1 - x0);
      const sum =
        integral[intY1 + x1] -
        integral[intY0 + x1] -
        integral[intY1 + x0] +
        integral[intY0 + x0];
      const localBg = sum / area;
      const idx = rowOff + x;
      const val = gray[idx];

      const isInk = val < localBg - thresholdOffset && val < maxInkLum ? 1 : 0;
      binary[idx] = isInk;

      const p = idx * 4;
      if (isInk) {
        if (x < minInkX) minInkX = x;
        if (x > maxInkX) maxInkX = x;
        if (y < minInkY) minInkY = y;
        if (y > maxInkY) maxInkY = y;
        mData[p] = 248;
        mData[p + 1] = 245;
        mData[p + 2] = 238;
        mData[p + 3] = 255;
      } else {
        mData[p] = 10;
        mData[p + 1] = 14;
        mData[p + 2] = 22;
        mData[p + 3] = 255;
      }
    }

    if (y > 0 && y % ROW_SLICE === 0) {
      await yieldToMain();
      if (isCancelled?.()) {
        return {
          binary,
          gray,
          binaryCanvas: maskCanvas,
          glarePct,
          inkBounds: { minX: 1, minY: 1, maxX: w - 2, maxY: h - 2 },
        };
      }
    }
  }

  maskCtx.putImageData(maskImg, 0, 0);
  const inkBounds =
    maxInkX >= minInkX && maxInkY >= minInkY
      ? {
          minX: Math.max(1, minInkX),
          minY: Math.max(1, minInkY),
          maxX: Math.min(w - 2, maxInkX),
          maxY: Math.min(h - 2, maxInkY),
        }
      : { minX: 1, minY: 1, maxX: Math.max(1, w - 2), maxY: Math.max(1, h - 2) };

  return { binary, gray, binaryCanvas: maskCanvas, glarePct, inkBounds };
}

/**
 * Cooperative Zhang-Suen morphological thinning bounded tightly to the active ink region.
 * Yields between iterations so high-res smartphone images never freeze the main thread.
 */
export async function computeMorphologicalSkeletonAsync(
  binary: Uint8Array,
  w: number,
  h: number,
  inkBounds: { minX: number; minY: number; maxX: number; maxY: number },
  isCancelled?: () => boolean,
  medianH?: number
): Promise<{ skeleton: Uint8Array; skeletonCanvas: HTMLCanvasElement; skeletonRgba: Uint8ClampedArray }> {
  const skel = new Uint8Array(binary);
  const marker = new Uint8Array(w * h);

  const yStart = Math.max(1, inkBounds.minY);
  const yEnd = Math.min(h - 2, inkBounds.maxY);
  const xStart = Math.max(1, inkBounds.minX);
  const xEnd = Math.min(w - 2, inkBounds.maxX);

  // Scale thinning iterations dynamically with letter height so thick macro STAM strokes reach a 1px medial line
  const estStrokeHalfW = medianH && medianH > 0 ? Math.ceil(medianH * 0.14) : 8;
  const maxIter = Math.max(8, Math.min(12, estStrokeHalfW));

  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (let pass = 0; pass < 2; pass++) {
      let markedCount = 0;
      for (let y = yStart; y <= yEnd; y++) {
        const row = y * w;
        for (let x = xStart; x <= xEnd; x++) {
          const idx = row + x;
          if (skel[idx] === 0) continue;

          const p2 = skel[idx - w];
          const p3 = skel[idx - w + 1];
          const p4 = skel[idx + 1];
          const p5 = skel[idx + w + 1];
          const p6 = skel[idx + w];
          const p7 = skel[idx + w - 1];
          const p8 = skel[idx - 1];
          const p9 = skel[idx - w - 1];

          const neighbors = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (neighbors < 2 || neighbors > 6) continue;

          const transitions =
            (p2 === 0 && p3 === 1 ? 1 : 0) +
            (p3 === 0 && p4 === 1 ? 1 : 0) +
            (p4 === 0 && p5 === 1 ? 1 : 0) +
            (p5 === 0 && p6 === 1 ? 1 : 0) +
            (p6 === 0 && p7 === 1 ? 1 : 0) +
            (p7 === 0 && p8 === 1 ? 1 : 0) +
            (p8 === 0 && p9 === 1 ? 1 : 0) +
            (p9 === 0 && p2 === 1 ? 1 : 0);
          if (transitions !== 1) continue;

          const cond =
            pass === 0
              ? p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0
              : p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0;
          if (cond) {
            marker[idx] = 1;
            markedCount++;
            changed = true;
          }
        }
      }
      if (markedCount > 0) {
        for (let y = yStart; y <= yEnd; y++) {
          const row = y * w;
          for (let x = xStart; x <= xEnd; x++) {
            const idx = row + x;
            if (marker[idx]) {
              skel[idx] = 0;
              marker[idx] = 0;
            }
          }
        }
      }
    }
    if (!changed) break;
    await yieldToMain();
    if (isCancelled?.()) break;
  }

  const skeletonCanvas = document.createElement('canvas');
  skeletonCanvas.width = w;
  skeletonCanvas.height = h;
  const ctx = skeletonCanvas.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const total = w * h;

  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (skel[i]) {
      d[p] = 6;
      d[p + 1] = 182;
      d[p + 2] = 212;
      d[p + 3] = 255;
    } else if (binary[i]) {
      d[p] = 212;
      d[p + 1] = 175;
      d[p + 2] = 106;
      d[p + 3] = 58;
    } else {
      d[p] = 9;
      d[p + 1] = 12;
      d[p + 2] = 18;
      d[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { skeleton: skel, skeletonCanvas, skeletonRgba: d };
}

interface RawComponent {
  id: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
}

const MAX_RAW_COMPONENTS = 2800;
const MAX_LETTERS_PER_FRAME = 900;

/**
 * 8-connected components extraction on binary ink mask with resolution-scaled dust/pore filtering.
 * Records every valid component pixel ID in `componentMap` (1-based) so downstream
 * isolation & skeleton analysis strictly exclude neighboring letters.
 */
function extractConnectedComponents(
  binary: Uint8Array,
  w: number,
  h: number,
  inkBounds: { minX: number; minY: number; maxX: number; maxY: number }
): { comps: RawComponent[]; componentMap: Int32Array } {
  const visited = new Uint8Array(w * h);
  const componentMap = new Int32Array(w * h);
  const comps: RawComponent[] = [];
  const queue = new Int32Array(w * h);
  let nextId = 1;

  const yStart = Math.max(2, inkBounds.minY);
  const yEnd = Math.min(h - 2, inkBounds.maxY + 1);
  const xStart = Math.max(2, inkBounds.minX);
  const xEnd = Math.min(w - 2, inkBounds.maxX + 1);
  const maxCompW = w * 0.45;
  const maxCompH = h * 0.45;
  // Scale minimum speckle area gently with resolution so 1800px photos don't flood with 4x4 grain while preserving Yod/Tagin
  const minRawArea = Math.max(12, Math.min(26, Math.round((w * h) / 68000)));

  for (let y = yStart; y < yEnd; y++) {
    const row = y * w;
    for (let x = xStart; x < xEnd; x++) {
      const start = row + x;
      if (!binary[start] || visited[start]) continue;

      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let area = 0;

      while (qHead < qTail) {
        const cur = queue[qHead++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const yLo = cy > 0 ? -1 : 0;
        const yHi = cy + 1 < h ? 1 : 0;
        const xLo = cx > 0 ? -1 : 0;
        const xHi = cx + 1 < w ? 1 : 0;

        for (let dy = yLo; dy <= yHi; dy++) {
          const nRow = (cy + dy) * w;
          for (let dx = xLo; dx <= xHi; dx++) {
            const nIdx = nRow + (cx + dx);
            if (binary[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue[qTail++] = nIdx;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const touchesFrameBorder =
        minX <= 2 || minY <= 2 || maxX >= w - 3 || maxY >= h - 3;
      const isBorderShadow = touchesFrameBorder && (bw > w * 0.25 || bh > h * 0.25);

      if (area >= minRawArea && bw < maxCompW && bh < maxCompH && !isBorderShadow) {
        const id = nextId++;
        for (let k = 0; k < qTail; k++) {
          componentMap[queue[k]] = id;
        }
        comps.push({ id, minX, minY, maxX, maxY, area });
      }
    }
  }

  // Guard against ultra-noisy textured backgrounds without dropping genuine small letters (י, ו, Tagin)
  if (comps.length > MAX_RAW_COMPONENTS) {
    const maxTypicalH = h * 0.22;
    const maxTypicalW = w * 0.22;
    comps.sort((a, b) => {
      const aH = a.maxY - a.minY + 1;
      const bH = b.maxY - b.minY + 1;
      const aW = a.maxX - a.minX + 1;
      const bW = b.maxX - b.minX + 1;
      const aLetterLike = aH >= 6 && aH <= maxTypicalH && aW <= maxTypicalW ? 1 : 0;
      const bLetterLike = bH >= 6 && bH <= maxTypicalH && bW <= maxTypicalW ? 1 : 0;
      if (aLetterLike !== bLetterLike) return bLetterLike - aLetterLike;
      return b.area - a.area;
    });
    comps.length = MAX_RAW_COMPONENTS;
  }

  return { comps, componentMap };
}

interface GroupedBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
  parts: number;
  componentIds: number[];
  subBoxes: RawComponent[];
}

/**
 * Fast O(K log K) spatial sweep + Disjoint-Set Union grouping for multi-part STAM letters
 * (ה, ק, Tagin crowns, or horizontally split strokes). Replaces the old O(K^3) restart loop.
 */
function groupMultiPartComponentsFast(
  rawComps: RawComponent[],
  dynamicHorizSlack: number,
  dynamicTaginNarrowW: number,
  dynamicMaxGapY: number,
  dynamicMaxMergedH: number
): GroupedBox[] {
  const n = rawComps.length;
  if (n === 0) return [];

  // Sort left-to-right by minX so inner sweep breaks as soon as horizontal overlap is impossible
  const sorted = [...rawComps].sort((a, b) => a.minX - b.minX);
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;

  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    let curr = x;
    while (curr !== root) {
      const next = parent[curr];
      parent[curr] = root;
      curr = next;
    }
    return root;
  };

  // Track cluster bounding boxes to prevent runaway transitive vertical chaining across lines
  const cMinX = new Int32Array(n);
  const cMaxX = new Int32Array(n);
  const cMinY = new Int32Array(n);
  const cMaxY = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    cMinX[i] = sorted[i].minX;
    cMaxX[i] = sorted[i].maxX;
    cMinY[i] = sorted[i].minY;
    cMaxY[i] = sorted[i].maxY;
  }

  for (let i = 0; i < n; i++) {
    const a = sorted[i];
    const xLimit = a.maxX + dynamicHorizSlack;
    for (let j = i + 1; j < n; j++) {
      const b = sorted[j];
      if (b.minX > xLimit) break; // Spatial pruning!

      const ra = find(i);
      const rb = find(j);
      if (ra === rb) continue;

      const overlapX = Math.min(cMaxX[ra], cMaxX[rb]) - Math.max(cMinX[ra], cMinX[rb]);
      const minW = Math.min(cMaxX[ra] - cMinX[ra] + 1, cMaxX[rb] - cMinX[rb] + 1);
      const gapY = Math.max(0, Math.max(cMinY[ra] - cMaxY[rb], cMinY[rb] - cMaxY[ra]));
      const mergedH = Math.max(cMaxY[ra], cMaxY[rb]) - Math.min(cMinY[ra], cMinY[rb]) + 1;

      const horizAligned =
        overlapX > -dynamicHorizSlack && (overlapX > minW * 0.24 || minW < dynamicTaginNarrowW);
      const vertClose = gapY < dynamicMaxGapY && mergedH < dynamicMaxMergedH;

      if (horizAligned && vertClose) {
        parent[rb] = ra;
        cMinX[ra] = Math.min(cMinX[ra], cMinX[rb]);
        cMaxX[ra] = Math.max(cMaxX[ra], cMaxX[rb]);
        cMinY[ra] = Math.min(cMinY[ra], cMinY[rb]);
        cMaxY[ra] = Math.max(cMaxY[ra], cMaxY[rb]);
      }
    }
  }

  const map = new Map<number, GroupedBox>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const c = sorted[i];
    let box = map.get(r);
    if (!box) {
      box = {
        minX: c.minX,
        minY: c.minY,
        maxX: c.maxX,
        maxY: c.maxY,
        area: c.area,
        parts: 1,
        componentIds: [c.id],
        subBoxes: [c],
      };
      map.set(r, box);
    } else {
      if (c.minX < box.minX) box.minX = c.minX;
      if (c.minY < box.minY) box.minY = c.minY;
      if (c.maxX > box.maxX) box.maxX = c.maxX;
      if (c.maxY > box.maxY) box.maxY = c.maxY;
      box.area += c.area;
      box.parts++;
      box.componentIds.push(c.id);
      box.subBoxes.push(c);
    }
  }

  return Array.from(map.values());
}

interface TopologyAnalysisResult {
  suspectedCrack: boolean;
  suspectedInternalTouch: boolean;
  suspectedHole: boolean;
  enclosedLoops: number;
  crackConfidence: number;
  internalTouchConfidence: number;
  internalTouchKind?: 'hei_chet_bridge' | 'closed_loop' | 'double_loop';
  holeConfidence: number;
}

/**
 * Zero-GC Topology Analyzer on Zhang-Suen medial skeleton, connected-component split geometry,
 * enclosed interior background loops (Euler topology), and parchment luminance inside
 * the target letter ROI.
 *
 * Tuned to avoid false positives on clean STAM calligraphy (prunes tiny Zhang-Suen corner spurs,
 * ignores 1px binarization blinks, rejects clean Tav bottom-left feet from ה→ח checks,
 * and requires structural confidence >= 0.60 before raising hard topology flags).
 */
function analyzeLetterTopology(
  binary: Uint8Array,
  skeleton: Uint8Array,
  gray: Uint8Array,
  componentMap: Int32Array,
  allowedIds: Set<number>,
  subBoxes: RawComponent[],
  bbox: BBox,
  w: number,
  h: number,
  medianH: number
): TopologyAnalysisResult {
  const rx = Math.max(0, bbox.x);
  const ry = Math.max(0, bbox.y);
  const rw = Math.min(w - rx, bbox.w);
  const rh = Math.min(h - ry, bbox.h);
  const scaleRef = Math.max(24, medianH || rh);

  // 1. Build local ROI skeleton degree map & prune tiny Zhang-Suen corner spurs/hairs
  const roiLen = Math.max(1, rw * rh);
  const roiDeg = new Uint8Array(roiLen);
  const roiComp = new Int32Array(roiLen);
  let roiSkelPixels = 0;
  let roiInkPixels = 0;

  for (let y = 0; y < rh; y++) {
    const gy = ry + y;
    const gRow = gy * w;
    const lRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const gx = rx + x;
      const gIdx = gRow + gx;
      const cid = componentMap[gIdx];
      if (!allowedIds.has(cid)) continue;
      if (binary[gIdx]) roiInkPixels++;
      if (!skeleton[gIdx]) continue;
      roiSkelPixels++;
      roiComp[lRow + x] = cid;

      let deg = 0;
      const yLo = gy > 0 ? -1 : 0;
      const yHi = gy + 1 < h ? 1 : 0;
      const xLo = gx > 0 ? -1 : 0;
      const xHi = gx + 1 < w ? 1 : 0;
      for (let dy = yLo; dy <= yHi; dy++) {
        const nRow = (gy + dy) * w;
        for (let dx = xLo; dx <= xHi; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nIdx = nRow + (gx + dx);
          if (skeleton[nIdx] && componentMap[nIdx] === cid) {
            deg++;
          }
        }
      }
      roiDeg[lRow + x] = deg;
    }
  }

  // Estimate actual pen stroke width in pixels for resolution-aware gap & spur thresholds
  const estStrokeW = Math.max(
    2.5,
    Math.min(scaleRef * 0.24, roiInkPixels / Math.max(1, roiSkelPixels))
  );
  const maxSpurLen = Math.max(3, Math.min(7, Math.round(Math.max(scaleRef * 0.08, estStrokeW * 0.75))));

  // Collect genuine skeleton endpoints (discarding isolated deg===0 specks and tiny corner spurs <= maxSpurLen)
  const MAX_ENDPOINTS = 64;
  const epX = new Int32Array(MAX_ENDPOINTS);
  const epY = new Int32Array(MAX_ENDPOINTS);
  const epComp = new Int32Array(MAX_ENDPOINTS);
  const epDirX = new Float32Array(MAX_ENDPOINTS); // outward tangent pointing FROM stroke INTO gap
  const epDirY = new Float32Array(MAX_ENDPOINTS);
  let epCount = 0;

  for (let y = 0; y < rh && epCount < MAX_ENDPOINTS; y++) {
    const lRow = y * rw;
    for (let x = 0; x < rw && epCount < MAX_ENDPOINTS; x++) {
      const lIdx = lRow + x;
      const cid = roiComp[lIdx];
      if (cid === 0 || roiDeg[lIdx] !== 1) continue;

      // Walk along the skeleton chain up to maxSpurLen + 2 steps to prune tiny spurs & estimate branch direction
      let curX = x;
      let curY = y;
      let prevX = -1;
      let prevY = -1;
      let steps = 0;
      let isSpur = false;
      const traceLimit = maxSpurLen + 3;

      while (steps < traceLimit) {
        let nextX = -1;
        let nextY = -1;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = curY + dy;
          if (ny < 0 || ny >= rh) continue;
          const nRow = ny * rw;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = curX + dx;
            if (nx < 0 || nx >= rw) continue;
            if (nx === prevX && ny === prevY) continue;
            if (roiComp[nRow + nx] === cid) {
              nextX = nx;
              nextY = ny;
              break;
            }
          }
          if (nextX !== -1) break;
        }

        if (nextX === -1) {
          // Tiny isolated disconnected skeleton hair
          if (steps <= maxSpurLen) isSpur = true;
          break;
        }
        prevX = curX;
        prevY = curY;
        curX = nextX;
        curY = nextY;
        steps++;

        const nextDeg = roiDeg[curY * rw + curX];
        if (nextDeg >= 3) {
          // Reached a branch junction within maxSpurLen -> Zhang-Suen corner/serif spur
          if (steps <= maxSpurLen) isSpur = true;
          break;
        }
      }

      if (isSpur) continue;

      const vx = x - curX;
      const vy = y - curY;
      const vLen = Math.hypot(vx, vy) || 1;
      epX[epCount] = rx + x;
      epY[epCount] = ry + y;
      epComp[epCount] = cid;
      epDirX[epCount] = vx / vLen;
      epDirY[epCount] = vy / vLen;
      epCount++;
    }
  }

  // Filter out upper Tagin crowns and stray parchment dust flecks / ink specks so healthy letters don't false-flag
  const totalArea = subBoxes.reduce((s, c) => s + c.area, 0) || 1;
  const isSmallCrop = Math.max(rw, rh) < 64 || scaleRef < 64;
  const isThickStroke = estStrokeW >= 5.2 || estStrokeW / Math.max(1, scaleRef) >= 0.125;
  const taginCutoffY = bbox.y + bbox.h * 0.36;
  const minBodyArea = Math.max(
    24,
    Math.round(estStrokeW * estStrokeW * (isSmallCrop || isThickStroke ? 1.45 : 1.05)),
    Math.round(totalArea * 0.065)
  );
  const minBodySpan = Math.max(estStrokeW * 2.0, bbox.h * 0.28);
  const bodyParts = subBoxes.filter((c) => {
    const ch = c.maxY - c.minY + 1;
    const cw = c.maxX - c.minX + 1;
    const isUpperTagin =
      c.maxY <= taginCutoffY && c.area < totalArea * 0.18 && cw < bbox.w * 0.52;
    if (isUpperTagin) return false;
    const isTinySpeckle = c.area < minBodyArea && Math.max(cw, ch) < minBodySpan;
    return !isTinySpeckle;
  });

  // Helper: detect natural 2-part STAM letters (ה and ק) where left leg is naturally detached below roof
  const isNaturalTwoPartHeiOrKuf = (): boolean => {
    if (bodyParts.length !== 2) return false;
    const [p0, p1] = bodyParts;
    const leftPart = p0.minX <= p1.minX ? p0 : p1;
    const rightPart = leftPart === p0 ? p1 : p0;
    const leftPartMaxRelX = (leftPart.maxX - bbox.x) / Math.max(1, bbox.w);
    const leftPartTopRelY = (leftPart.minY - bbox.y) / Math.max(1, bbox.h);
    const rightH = rightPart.maxY - rightPart.minY + 1;
    const rightCoversTop =
      rightPart.minY <= leftPart.minY + bbox.h * 0.14 && rightH >= bbox.h * 0.58;
    const leftStaysOnLeft =
      leftPartMaxRelX <= 0.58 && leftPart.maxX < rightPart.maxX - bbox.w * 0.18;
    const leftBelowRoof = leftPartTopRelY >= 0.08;
    return rightCoversTop && leftStaysOnLeft && leftBelowRoof;
  };
  const naturalTwoPart = isNaturalTwoPartHeiOrKuf();

  // 2. Hairline Crack (הפסק) Detection using spur-pruned skeleton endpoints + multi-pixel corridor gap + 2-part stem geometry
  let crackConfidence = 0;
  const bodyPartById = new Map<number, RawComponent>();
  bodyParts.forEach((c) => bodyPartById.set(c.id, c));
  const strictSmallOrThick = isSmallCrop || isThickStroke;
  const minCrackCompArea = Math.max(
    strictSmallOrThick ? 44 : 32,
    Math.round(totalArea * (strictSmallOrThick ? 0.14 : 0.095)),
    Math.round(estStrokeW * estStrokeW * (strictSmallOrThick ? 2.0 : 1.35))
  );
  const minPartSpan = Math.max(
    estStrokeW * (strictSmallOrThick ? 2.0 : 1.5),
    scaleRef * (isSmallCrop ? 0.24 : 0.18)
  );
  const minEndpointDist = Math.max(strictSmallOrThick ? 3.2 : 2.8, estStrokeW * 0.48);
  const maxCrackGap = Math.max(8, Math.min(22, scaleRef * 0.22));
  const minBgPixelsRequired = Math.max(
    strictSmallOrThick ? 3 : 2,
    Math.round(estStrokeW * (strictSmallOrThick ? 0.46 : 0.34))
  );

  if (bodyParts.length >= 2 && !naturalTwoPart) {
    outer: for (let i = 0; i < epCount; i++) {
      const cidA = epComp[i];
      const partA = bodyPartById.get(cidA);
      if (!partA || partA.area < minCrackCompArea) continue;
      const spanA = Math.max(partA.maxX - partA.minX + 1, partA.maxY - partA.minY + 1);
      if (spanA < minPartSpan) continue;
      const ax = epX[i];
      const ay = epY[i];

      for (let j = i + 1; j < epCount; j++) {
        const cidB = epComp[j];
        if (cidA === cidB) continue;
        const partB = bodyPartById.get(cidB);
        if (!partB || partB.area < minCrackCompArea) continue;
        const spanB = Math.max(partB.maxX - partB.minX + 1, partB.maxY - partB.minY + 1);
        if (spanB < minPartSpan) continue;

        const bx = epX[j];
        const by = epY[j];
        const dx = bx - ax;
        const dy = by - ay;
        const dist = Math.hypot(dx, dy);

        if (dist < minEndpointDist || dist > maxCrackGap) continue;

        // Verify genuine multi-pixel background separation along segment A -> B AND across a 3px perpendicular corridor
        const ux = dx / dist;
        const uy = dy / dist;
        const px = -uy;
        const py = ux;
        const steps = Math.max(4, Math.ceil(dist));
        let maxConsecBg = 0;
        let curBg = 0;
        let totalBg = 0;
        let corridorBgSteps = 0;
        for (let s = 1; s < steps; s++) {
          const fx = ax + (dx * s) / steps;
          const fy = ay + (dy * s) / steps;
          const sx = Math.round(fx);
          const sy = Math.round(fy);
          if (sx < 0 || sx >= w || sy < 0 || sy >= h) {
            curBg = 0;
            continue;
          }
          if (binary[sy * w + sx] === 0) {
            curBg++;
            totalBg++;
            if (curBg > maxConsecBg) maxConsecBg = curBg;

            // Confirm the ink is cleanly severed laterally across +/-1px perpendicular to the gap
            let lateralClear = true;
            for (const offset of [-1, 1]) {
              const lx = Math.round(fx + px * offset);
              const ly = Math.round(fy + py * offset);
              if (lx >= 0 && lx < w && ly >= 0 && ly < h && binary[ly * w + lx] === 1) {
                lateralClear = false;
                break;
              }
            }
            if (lateralClear) corridorBgSteps++;
          } else {
            curBg = 0;
          }
        }
        if (maxConsecBg < minBgPixelsRequired) continue;
        if (corridorBgSteps < (strictSmallOrThick ? 2 : 1)) continue;

        // Verify stroke continuation: both endpoints align cleanly across the gap rather than side-by-side noise
        const alignA = epDirX[i] * ux + epDirY[i] * uy;
        const alignB = epDirX[j] * -ux + epDirY[j] * -uy;
        const opposingScore = Math.max(alignA, alignB);
        const mutualAlign = (alignA + alignB) * 0.5;
        if (strictSmallOrThick) {
          if (alignA < 0.18 || alignB < 0.18 || mutualAlign < 0.34) continue;
        } else if (opposingScore < 0.35 || mutualAlign < 0.16) {
          continue;
        }

        // Extra guard against natural upper-left ה/ק gap even if bbox was tight
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        const relMidX = (mx - bbox.x) / Math.max(1, bbox.w);
        const relMidY = (my - bbox.y) / Math.max(1, bbox.h);
        const isLikelyNaturalLegGap =
          bodyParts.length === 2 &&
          relMidX < 0.48 &&
          relMidY > 0.1 &&
          relMidY < 0.6 &&
          Math.abs(dx) < bbox.w * 0.28;
        if (isLikelyNaturalLegGap) continue;

        const conf = isSmallCrop
          ? maxConsecBg >= minBgPixelsRequired + 2 &&
            corridorBgSteps >= minBgPixelsRequired + 1 &&
            mutualAlign >= 0.52
            ? 0.86
            : totalBg >= minBgPixelsRequired + 1 && corridorBgSteps >= 2
              ? 0.72
              : 0.58
          : maxConsecBg >= minBgPixelsRequired + 1 &&
              corridorBgSteps >= minBgPixelsRequired &&
              mutualAlign >= 0.45
            ? 0.88
            : totalBg >= minBgPixelsRequired + 1 && corridorBgSteps >= 2
              ? 0.76
              : strictSmallOrThick
                ? 0.66
                : 0.64;
        if (conf > crackConfidence) {
          crackConfidence = conf;
          if (crackConfidence >= 0.85) break outer;
        }
      }
    }
  }

  // 2b. Check 2-part horizontal stem split (requires clear gap relative to stroke width + substantial top/bottom halves)
  if (crackConfidence < 0.6 && bodyParts.length === 2 && !naturalTwoPart) {
    const [topPart, botPart] =
      bodyParts[0].minY <= bodyParts[1].minY
        ? [bodyParts[0], bodyParts[1]]
        : [bodyParts[1], bodyParts[0]];
    const topH = topPart.maxY - topPart.minY + 1;
    const botH = botPart.maxY - botPart.minY + 1;
    const minSplitArea = Math.max(
      strictSmallOrThick ? 44 : 32,
      Math.round(totalArea * (strictSmallOrThick ? 0.16 : 0.12)),
      Math.round(estStrokeW * estStrokeW * (strictSmallOrThick ? 2.0 : 1.4))
    );
    const minGapY = strictSmallOrThick ? Math.max(3, Math.round(estStrokeW * 0.44)) : 2;
    const overlapX = Math.min(topPart.maxX, botPart.maxX) - Math.max(topPart.minX, botPart.minX);
    const minPartW = Math.min(topPart.maxX - topPart.minX + 1, botPart.maxX - botPart.minX + 1);
    const gapY = botPart.minY - topPart.maxY - 1;
    const botExtendsRight = botPart.maxX > bbox.x + bbox.w * 0.56;

    if (
      topPart.area >= minSplitArea &&
      botPart.area >= minSplitArea &&
      topH >= Math.max(bbox.h * 0.2, estStrokeW * 1.6) &&
      botH >= Math.max(bbox.h * 0.2, estStrokeW * 1.6) &&
      gapY >= minGapY &&
      gapY <= Math.max(10, scaleRef * 0.22) &&
      overlapX > minPartW * 0.48 &&
      botExtendsRight
    ) {
      const splitConf = isSmallCrop
        ? gapY >= minGapY + 2
          ? 0.84
          : 0.7
        : gapY >= minGapY + 1
          ? 0.88
          : 0.75;
      crackConfidence = Math.max(crackConfidence, splitConf);
    }
  }

  // 2c. Three or more genuinely substantial body islands (excluding Tagin & small specks) indicates fragmented ink
  if (crackConfidence < 0.6 && bodyParts.length >= 3) {
    const substantialParts = bodyParts.filter(
      (c) =>
        c.area >= Math.max(minCrackCompArea, totalArea * (strictSmallOrThick ? 0.15 : 0.12)) &&
        c.maxY - c.minY + 1 >= Math.max(bbox.h * 0.24, estStrokeW * 1.8) &&
        c.maxX - c.minX + 1 >= Math.max(bbox.w * 0.16, estStrokeW * 1.4)
    );
    if (substantialParts.length >= 3) {
      crackConfidence = Math.max(crackConfidence, isSmallCrop ? 0.72 : 0.82);
    }
  }

  const suspectedCrack = crackConfidence >= 0.6;

  // 3. Enclosed Background Loops & Parchment Hole (נקב) Analysis via allocation-free 4-connected BFS
  const pw = rw + 2;
  const ph = rh + 2;
  const gridLen = pw * ph;
  const maskedInk = new Uint8Array(gridLen);
  const bgState = new Uint8Array(gridLen);

  let exteriorLumSum = 0;
  let exteriorLumCount = 0;

  for (let y = 0; y < rh; y++) {
    const srcRow = (ry + y) * w + rx;
    const dstRow = (y + 1) * pw + 1;
    for (let x = 0; x < rw; x++) {
      const sIdx = srcRow + x;
      if (binary[sIdx] === 1 && allowedIds.has(componentMap[sIdx])) {
        maskedInk[dstRow + x] = 1;
      } else {
        exteriorLumSum += gray[sIdx];
        exteriorLumCount++;
      }
    }
  }
  const localParchmentLum = exteriorLumCount > 0 ? exteriorLumSum / exteriorLumCount : 210;

  const bfsQ = new Int32Array(gridLen);
  let qHead = 0;
  let qTail = 0;
  bfsQ[qTail++] = 0;
  bgState[0] = 1;

  while (qHead < qTail) {
    const cur = bfsQ[qHead++];
    const cx = cur % pw;
    const cy = (cur - cx) / pw;

    if (cx > 0) {
      const nIdx = cur - 1;
      if (!maskedInk[nIdx] && bgState[nIdx] === 0) {
        bgState[nIdx] = 1;
        bfsQ[qTail++] = nIdx;
      }
    }
    if (cx + 1 < pw) {
      const nIdx = cur + 1;
      if (!maskedInk[nIdx] && bgState[nIdx] === 0) {
        bgState[nIdx] = 1;
        bfsQ[qTail++] = nIdx;
      }
    }
    if (cy > 0) {
      const nIdx = cur - pw;
      if (!maskedInk[nIdx] && bgState[nIdx] === 0) {
        bgState[nIdx] = 1;
        bfsQ[qTail++] = nIdx;
      }
    }
    if (cy + 1 < ph) {
      const nIdx = cur + pw;
      if (!maskedInk[nIdx] && bgState[nIdx] === 0) {
        bgState[nIdx] = 1;
        bfsQ[qTail++] = nIdx;
      }
    }
  }

  let enclosedLoops = 0;
  let holeConfidence = 0;
  const bboxArea = Math.max(1, rw * rh);
  // Require meaningful interior cavity size so tiny 4x4 binarization pinholes inside thick strokes are ignored
  const minLoopArea = Math.max(24, Math.round(bboxArea * 0.035));
  const minLoopW = Math.max(5, Math.round(rw * 0.14));
  const minLoopH = Math.max(5, Math.round(rh * 0.14));

  for (let y = 1; y < ph - 1; y++) {
    const rowOff = y * pw;
    for (let x = 1; x < pw - 1; x++) {
      const start = rowOff + x;
      if (maskedInk[start] || bgState[start] !== 0) continue;

      let pHead = 0;
      let pTail = 0;
      bfsQ[pTail++] = start;
      bgState[start] = 2;

      let pArea = 0;
      let pBorderInk = 0;
      let pLumSum = 0;
      let pMaxLum = 0;
      let pMinX = x;
      let pMaxX = x;
      let pMinY = y;
      let pMaxY = y;

      while (pHead < pTail) {
        const cur = bfsQ[pHead++];
        const cx = cur % pw;
        const cy = (cur - cx) / pw;
        pArea++;
        if (cx < pMinX) pMinX = cx;
        if (cx > pMaxX) pMaxX = cx;
        if (cy < pMinY) pMinY = cy;
        if (cy > pMaxY) pMaxY = cy;

        const origLum = gray[(ry + cy - 1) * w + (rx + cx - 1)];
        pLumSum += origLum;
        if (origLum > pMaxLum) pMaxLum = origLum;

        const nL = cur - 1;
        if (maskedInk[nL]) pBorderInk++;
        else if (bgState[nL] === 0) {
          bgState[nL] = 2;
          bfsQ[pTail++] = nL;
        }

        const nR = cur + 1;
        if (maskedInk[nR]) pBorderInk++;
        else if (bgState[nR] === 0) {
          bgState[nR] = 2;
          bfsQ[pTail++] = nR;
        }

        const nU = cur - pw;
        if (maskedInk[nU]) pBorderInk++;
        else if (bgState[nU] === 0) {
          bgState[nU] = 2;
          bfsQ[pTail++] = nU;
        }

        const nD = cur + pw;
        if (maskedInk[nD]) pBorderInk++;
        else if (bgState[nD] === 0) {
          bgState[nD] = 2;
          bfsQ[pTail++] = nD;
        }
      }

      const pocketW = pMaxX - pMinX + 1;
      const pocketH = pMaxY - pMinY + 1;

      if (pArea >= minLoopArea && pocketW >= minLoopW && pocketH >= minLoopH) {
        enclosedLoops++;
      }

      const avgPocketLum = pLumSum / Math.max(1, pArea);
      const circularity = (4 * Math.PI * pArea) / Math.max(1, pBorderInk * pBorderInk);
      const isSmallCircularPocket =
        pArea >= 10 &&
        pArea <= bboxArea * 0.13 &&
        pocketW <= rw * 0.38 &&
        pocketH <= rh * 0.38 &&
        circularity >= 0.5;

      // Require pocket to be distinctly brighter than surrounding klaf (prevents false holes on bright scans)
      if (
        isSmallCircularPocket &&
        localParchmentLum < 240 &&
        (avgPocketLum > localParchmentLum + 26 ||
          (pMaxLum >= 253 && avgPocketLum > localParchmentLum + 14))
      ) {
        holeConfidence = Math.max(
          holeConfidence,
          avgPocketLum > localParchmentLum + 32 ? 0.84 : 0.72
        );
      }
    }
  }

  const suspectedHole = holeConfidence >= 0.6;

  // 4. Real Internal Self-Touch (נגיעה פנימית) Detection — Tav-safe & evidence-scored
  let internalTouchConfidence = 0;
  let internalTouchKind: TopologyAnalysisResult['internalTouchKind'];

  if (enclosedLoops >= 2) {
    internalTouchConfidence = 0.84;
    internalTouchKind = 'double_loop';
  }

  if (internalTouchConfidence < 0.6 && bodyParts.length === 1 && enclosedLoops === 0) {
    const aspect = rw / Math.max(1, rh);
    if (aspect >= 0.62 && aspect <= 1.22 && rw >= 18 && rh >= 22) {
      let roofColsWithInk = 0;
      let roofLeftX = rw + 1;
      const roofEndY = Math.max(2, Math.floor(rh * 0.3));
      for (let x = 1; x <= rw; x++) {
        for (let y = 1; y <= roofEndY; y++) {
          if (maskedInk[y * pw + x]) {
            roofColsWithInk++;
            if (x < roofLeftX) roofLeftX = x;
            break;
          }
        }
      }
      const roofCoverage = roofColsWithInk / Math.max(1, rw);

      // Measure bottom-left edge to explicitly exclude clean Tav (ת), whose left foot juts out past the roof!
      let footLeftX = rw + 1;
      const footStartY = Math.floor(rh * 0.74);
      for (let y = footStartY; y <= rh; y++) {
        const rOff = y * pw;
        for (let x = 1; x <= rw; x++) {
          if (maskedInk[rOff + x]) {
            if (x < footLeftX) footLeftX = x;
            break;
          }
        }
      }
      const hasProtrudingLeftFoot =
        roofLeftX <= rw && footLeftX <= rw && roofLeftX - footLeftX >= Math.max(3, rw * 0.1);

      const midStartX = Math.floor(rw * 0.34);
      const midEndX = Math.ceil(rw * 0.66);
      const botStartY = Math.floor(rh * 0.72);
      let botMidInk = 0;
      let botMidTotal = 0;
      for (let y = botStartY; y <= rh; y++) {
        const rOff = y * pw;
        for (let x = midStartX; x <= midEndX; x++) {
          botMidTotal++;
          if (maskedInk[rOff + x]) botMidInk++;
        }
      }
      const openBottomCavity = botMidTotal > 0 && botMidInk / botMidTotal < 0.1;

      if (!hasProtrudingLeftFoot && roofCoverage >= 0.75 && openBottomCavity) {
        const leftMaxX = Math.max(3, Math.floor(rw * 0.38));
        let minUpperBridgeWidth = Infinity;
        let maxMidLegWidth = 0;
        let maxFootWidth = 0;
        let bridgedRows = 0;
        const neckY0 = Math.floor(rh * 0.22);
        const neckY1 = Math.floor(rh * 0.42);
        // Measure mid-leg strictly ABOVE any bottom serif/foot (0.50..0.72) so feet never fake a pinch!
        const legY0 = Math.floor(rh * 0.5);
        const legY1 = Math.floor(rh * 0.72);

        for (let y = neckY0; y <= neckY1; y++) {
          let rowInk = 0;
          const rOff = y * pw;
          for (let x = 1; x <= leftMaxX; x++) {
            if (maskedInk[rOff + x]) rowInk++;
          }
          if (rowInk > 0) {
            bridgedRows++;
            if (rowInk < minUpperBridgeWidth) minUpperBridgeWidth = rowInk;
          }
        }

        for (let y = legY0; y <= legY1; y++) {
          let rowInk = 0;
          const rOff = y * pw;
          for (let x = 1; x <= leftMaxX; x++) {
            if (maskedInk[rOff + x]) rowInk++;
          }
          if (rowInk > maxMidLegWidth) maxMidLegWidth = rowInk;
        }

        for (let y = footStartY; y <= rh; y++) {
          let rowInk = 0;
          const rOff = y * pw;
          for (let x = 1; x <= Math.floor(rw * 0.46); x++) {
            if (maskedInk[rOff + x]) rowInk++;
          }
          if (rowInk > maxFootWidth) maxFootWidth = rowInk;
        }

        // Secondary Tav guard: if bottom-left flares much wider than mid-leg, it is a Tav foot, not a ה→ח bridge
        const hasFlaredTavFoot = maxMidLegWidth > 0 && maxFootWidth > maxMidLegWidth * 1.42;

        const neckHeight = Math.max(1, neckY1 - neckY0 + 1);
        const hasFullBridge = bridgedRows >= Math.floor(neckHeight * 0.88);
        const pinchRatio = maxMidLegWidth > 0 ? minUpperBridgeWidth / maxMidLegWidth : 1;

        // Confirm full right-side vertical leg so slanted glyphs (ל/ע) never trigger ה→ח
        const rightStartX = Math.max(leftMaxX + 1, Math.floor(rw * 0.62));
        let rightLegRows = 0;
        for (let y = legY0; y <= Math.floor(rh * 0.84); y++) {
          const rOff = y * pw;
          for (let x = rightStartX; x <= rw; x++) {
            if (maskedInk[rOff + x]) {
              rightLegRows++;
              break;
            }
          }
        }
        const legSpanH = Math.max(1, Math.floor(rh * 0.84) - legY0 + 1);
        const hasRightLeg = rightLegRows >= Math.floor(legSpanH * 0.72);

        if (
          !hasFlaredTavFoot &&
          hasFullBridge &&
          hasRightLeg &&
          maxMidLegWidth >= 5 &&
          minUpperBridgeWidth >= 1 &&
          minUpperBridgeWidth <= Math.max(5, Math.round(scaleRef * 0.1)) &&
          pinchRatio <= 0.54
        ) {
          internalTouchConfidence = pinchRatio <= 0.42 ? 0.78 : 0.64;
          internalTouchKind = 'hei_chet_bridge';
        }
      }
    }
  }

  const suspectedInternalTouch = internalTouchConfidence >= 0.6;

  return {
    suspectedCrack,
    suspectedInternalTouch,
    suspectedHole,
    enclosedLoops,
    crackConfidence,
    internalTouchConfidence,
    internalTouchKind,
    holeConfidence,
  };
}

/**
 * Ultra-fast pure typed-array 64x64 normalized tensor extraction for Stage 3 screening.
 * Avoids allocating DOM canvases or encoding PNGs for clean/non-escalated letters!
 */
function extractBinary64TensorFast(
  binary: Uint8Array,
  componentMap: Int32Array,
  allowedIds: Set<number>,
  bbox: BBox,
  w: number,
  h: number
): Float32Array {
  const pad = 4;
  const rx = Math.max(0, Math.floor(bbox.x - pad));
  const ry = Math.max(0, Math.floor(bbox.y - pad));
  const rw = Math.min(w - rx, Math.ceil(bbox.w + pad * 2));
  const rh = Math.min(h - ry, Math.ceil(bbox.h + pad * 2));

  const out = new Float32Array(64 * 64);
  if (rw <= 0 || rh <= 0) return out;

  const scale = Math.min(52 / rw, 52 / rh);
  const dw = Math.max(1, Math.round(rw * scale));
  const dh = Math.max(1, Math.round(rh * scale));
  const offX = (64 - dw) >> 1;
  const offY = (64 - dh) >> 1;

  for (let dy = 0; dy < dh; dy++) {
    const sy0 = Math.floor((dy * rh) / dh);
    const sy1 = Math.max(sy0 + 1, Math.ceil(((dy + 1) * rh) / dh));
    const dstRow = (offY + dy) * 64 + offX;
    for (let dx = 0; dx < dw; dx++) {
      const sx0 = Math.floor((dx * rw) / dw);
      const sx1 = Math.max(sx0 + 1, Math.ceil(((dx + 1) * rw) / dw));
      let hit = 0;
      let tot = 0;
      for (let sy = sy0; sy < sy1 && sy < rh; sy++) {
        const sRow = (ry + sy) * w + rx;
        for (let sx = sx0; sx < sx1 && sx < rw; sx++) {
          tot++;
          const idx = sRow + sx;
          if (binary[idx] === 1 && allowedIds.has(componentMap[idx])) {
            hit++;
          }
        }
      }
      out[dstRow + dx] = tot > 0 ? hit / tot : 0;
    }
  }
  return out;
}

export interface CropScratchContext {
  w: number;
  h: number;
  sourceRgba: Uint8ClampedArray;
  skeletonRgba: Uint8ClampedArray;
  binary: Uint8Array;
  componentMap: Int32Array;
}

interface SharedCropCanvases {
  colorCanvas: HTMLCanvasElement;
  cCtx: CanvasRenderingContext2D;
  c64: HTMLCanvasElement;
  ctx64: CanvasRenderingContext2D;
  skelCropCanvas: HTMLCanvasElement;
  sCtx: CanvasRenderingContext2D;
  compCanvas: HTMLCanvasElement;
  compCtx: CanvasRenderingContext2D;
  roiCanvas: HTMLCanvasElement;
  roiCtx: CanvasRenderingContext2D;
  binRoiCanvas: HTMLCanvasElement;
  binRoiCtx: CanvasRenderingContext2D;
}

function createSharedCropCanvases(): SharedCropCanvases | null {
  if (typeof document === 'undefined') return null;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 192;
  colorCanvas.height = 192;
  const c64 = document.createElement('canvas');
  c64.width = 64;
  c64.height = 64;
  const skelCropCanvas = document.createElement('canvas');
  skelCropCanvas.width = 192;
  skelCropCanvas.height = 192;
  const compCanvas = document.createElement('canvas');
  compCanvas.width = 384;
  compCanvas.height = 192;
  const roiCanvas = document.createElement('canvas');
  const binRoiCanvas = document.createElement('canvas');

  const cCtx = colorCanvas.getContext('2d');
  const ctx64 = c64.getContext('2d');
  const sCtx = skelCropCanvas.getContext('2d');
  const compCtx = compCanvas.getContext('2d');
  const roiCtx = roiCanvas.getContext('2d');
  const binRoiCtx = binRoiCanvas.getContext('2d');
  if (!cCtx || !ctx64 || !sCtx || !compCtx || !roiCtx || !binRoiCtx) {
    return null;
  }

  return {
    colorCanvas,
    cCtx,
    c64,
    ctx64,
    skelCropCanvas,
    sCtx,
    compCanvas,
    compCtx,
    roiCanvas,
    roiCtx,
    binRoiCanvas,
    binRoiCtx,
  };
}

export interface IsolatedLetterCrops {
  binary64B64: string;
  colorCropB64: string;
  skeletonCropB64: string;
  composite384B64: string;
}

/**
 * Renders strictly neighbor-masked isolated PNG crops for ONE letter using pre-extracted RGBA
 * buffers and reusable offscreen canvases. Safely clamps bounds and recovers core component IDs
 * if `allowedIds` is empty (e.g. restored Vault anomalies), returning null if buffers/canvas are unavailable.
 */
export function buildIsolatedCropsForLetter(
  ctxData: CropScratchContext | null | undefined,
  allowedIds: Set<number>,
  bbox: BBox,
  shared?: SharedCropCanvases | null
): IsolatedLetterCrops | null {
  if (!ctxData || ctxData.w <= 0 || ctxData.h <= 0) return null;
  const { w, h, sourceRgba, skeletonRgba, binary, componentMap } = ctxData;
  const pixelCount = w * h;
  if (
    sourceRgba.length < pixelCount * 4 ||
    skeletonRgba.length < pixelCount * 4 ||
    binary.length < pixelCount ||
    componentMap.length < pixelCount
  ) {
    return null;
  }

  const canvases = shared || createSharedCropCanvases();
  if (!canvases) return null;

  const safeX = Number.isFinite(bbox.x) ? bbox.x : 0;
  const safeY = Number.isFinite(bbox.y) ? bbox.y : 0;
  const safeW = Number.isFinite(bbox.w) ? Math.max(1, bbox.w) : 1;
  const safeH = Number.isFinite(bbox.h) ? Math.max(1, bbox.h) : 1;

  const pad = 4;
  const rx = Math.max(0, Math.min(w - 1, Math.floor(safeX - pad)));
  const ry = Math.max(0, Math.min(h - 1, Math.floor(safeY - pad)));
  const rw = Math.max(1, Math.min(w - rx, Math.ceil(safeW + pad * 2)));
  const rh = Math.max(1, Math.min(h - ry, Math.ceil(safeH + pad * 2)));

  // Recover core component IDs inside the unpadded bbox if caller passed an empty set (prevents blank masked crops)
  let effectiveAllowedIds = allowedIds;
  let useStrictComponentFilter = effectiveAllowedIds.size > 0;
  if (!useStrictComponentFilter) {
    const inferred = new Set<number>();
    const coreX0 = Math.max(0, Math.min(w - 1, Math.floor(safeX)));
    const coreY0 = Math.max(0, Math.min(h - 1, Math.floor(safeY)));
    const coreX1 = Math.max(coreX0 + 1, Math.min(w, Math.ceil(safeX + safeW)));
    const coreY1 = Math.max(coreY0 + 1, Math.min(h, Math.ceil(safeY + safeH)));
    for (let y = coreY0; y < coreY1; y++) {
      const rowOff = y * w;
      for (let x = coreX0; x < coreX1; x++) {
        const cid = componentMap[rowOff + x];
        if (cid !== 0) inferred.add(cid);
      }
    }
    if (inferred.size > 0) {
      effectiveAllowedIds = inferred;
      useStrictComponentFilter = true;
    }
  }

  // Build 2px-dilated foreign neighbor mask
  const foreignRaw = new Uint8Array(rw * rh);
  const foreignDilated = new Uint8Array(rw * rh);
  if (useStrictComponentFilter) {
    for (let y = 0; y < rh; y++) {
      const srcRow = (ry + y) * w + rx;
      const dstRow = y * rw;
      for (let x = 0; x < rw; x++) {
        const cid = componentMap[srcRow + x];
        if (cid !== 0 && !effectiveAllowedIds.has(cid)) {
          foreignRaw[dstRow + x] = 1;
        }
      }
    }

    for (let y = 0; y < rh; y++) {
      const rOff = y * rw;
      for (let x = 0; x < rw; x++) {
        if (!foreignRaw[rOff + x]) continue;
        const yLo = y >= 2 ? y - 2 : 0;
        const yHi = y + 2 < rh ? y + 2 : rh - 1;
        const xLo = x >= 2 ? x - 2 : 0;
        const xHi = x + 2 < rw ? x + 2 : rw - 1;
        for (let ny = yLo; ny <= yHi; ny++) {
          const nSrcRow = (ry + ny) * w + rx;
          const nDstRow = ny * rw;
          for (let nx = xLo; nx <= xHi; nx++) {
            if (!effectiveAllowedIds.has(componentMap[nSrcRow + nx])) {
              foreignDilated[nDstRow + nx] = 1;
            }
          }
        }
      }
    }
  }

  canvases.roiCanvas.width = rw;
  canvases.roiCanvas.height = rh;
  canvases.binRoiCanvas.width = rw;
  canvases.binRoiCanvas.height = rh;

  const colorRoiImg = canvases.roiCtx.createImageData(rw, rh);
  const binRoiImg = canvases.binRoiCtx.createImageData(rw, rh);
  const cData = colorRoiImg.data;
  const bData = binRoiImg.data;

  for (let y = 0; y < rh; y++) {
    const srcRow = (ry + y) * w + rx;
    const dstRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const i = dstRow + x;
      const dp = i * 4;
      const sIdx = srcRow + x;
      if (foreignDilated[i]) {
        cData[dp] = 255;
        cData[dp + 1] = 255;
        cData[dp + 2] = 255;
        cData[dp + 3] = 255;
      } else {
        const sp = sIdx * 4;
        cData[dp] = sourceRgba[sp];
        cData[dp + 1] = sourceRgba[sp + 1];
        cData[dp + 2] = sourceRgba[sp + 2];
        cData[dp + 3] = 255;
      }

      const isTargetInk =
        binary[sIdx] === 1 &&
        (!useStrictComponentFilter || effectiveAllowedIds.has(componentMap[sIdx]));
      const v = isTargetInk ? 255 : 0;
      bData[dp] = v;
      bData[dp + 1] = v;
      bData[dp + 2] = v;
      bData[dp + 3] = 255;
    }
  }

  canvases.roiCtx.putImageData(colorRoiImg, 0, 0);
  canvases.binRoiCtx.putImageData(binRoiImg, 0, 0);

  const scale = Math.min(156 / rw, 156 / rh);
  const dw = Math.max(1, Math.round(rw * scale));
  const dh = Math.max(1, Math.round(rh * scale));
  const dx = Math.round((192 - dw) / 2);
  const dy = Math.round((192 - dh) / 2);

  // 1. 192x192 isolated color crop (pure white masked surround)
  canvases.cCtx.fillStyle = '#FFFFFF';
  canvases.cCtx.fillRect(0, 0, 192, 192);
  canvases.cCtx.drawImage(canvases.roiCanvas, 0, 0, rw, rh, dx, dy, dw, dh);

  // 2. 64x64 binary mask PNG
  canvases.ctx64.fillStyle = '#000000';
  canvases.ctx64.fillRect(0, 0, 64, 64);
  const s64 = Math.min(52 / rw, 52 / rh);
  const dw64 = Math.max(1, Math.round(rw * s64));
  const dh64 = Math.max(1, Math.round(rh * s64));
  canvases.ctx64.drawImage(
    canvases.binRoiCanvas,
    0,
    0,
    rw,
    rh,
    Math.round((64 - dw64) / 2),
    Math.round((64 - dh64) / 2),
    dw64,
    dh64
  );

  // 3. 192x192 isolated skeleton crop (reuses roiCanvas)
  const skelRoiImg = canvases.roiCtx.createImageData(rw, rh);
  const rsData = skelRoiImg.data;
  for (let y = 0; y < rh; y++) {
    const srcRow = (ry + y) * w + rx;
    const dstRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const i = dstRow + x;
      const dp = i * 4;
      if (foreignDilated[i]) {
        rsData[dp] = 9;
        rsData[dp + 1] = 12;
        rsData[dp + 2] = 18;
        rsData[dp + 3] = 255;
      } else {
        const sp = (srcRow + x) * 4;
        rsData[dp] = skeletonRgba[sp];
        rsData[dp + 1] = skeletonRgba[sp + 1];
        rsData[dp + 2] = skeletonRgba[sp + 2];
        rsData[dp + 3] = skeletonRgba[sp + 3];
      }
    }
  }
  canvases.roiCtx.putImageData(skelRoiImg, 0, 0);

  canvases.sCtx.fillStyle = '#090C12';
  canvases.sCtx.fillRect(0, 0, 192, 192);
  canvases.sCtx.drawImage(canvases.roiCanvas, 0, 0, rw, rh, dx, dy, dw, dh);

  // 4. 384x192 Side-by-Side Blind Composite PNG (Left: white-masked original, Right: binary mask)
  canvases.compCtx.drawImage(canvases.colorCanvas, 0, 0);
  canvases.compCtx.fillStyle = '#000000';
  canvases.compCtx.fillRect(192, 0, 192, 192);
  canvases.compCtx.drawImage(canvases.binRoiCanvas, 0, 0, rw, rh, 192 + dx, dy, dw, dh);
  canvases.compCtx.fillStyle = '#D4AF6A';
  canvases.compCtx.fillRect(191, 0, 2, 192);

  try {
    return {
      binary64B64: canvases.c64.toDataURL('image/png'),
      colorCropB64: canvases.colorCanvas.toDataURL('image/png'),
      skeletonCropB64: canvases.skelCropCanvas.toDataURL('image/png'),
      composite384B64: canvases.compCanvas.toDataURL('image/png'),
    };
  } catch {
    return null;
  }
}

/**
 * Cooperatively generates neighbor-masked 192x192 / 384x192 PNG crops for flagged anomalies.
 * Prioritizes non-chaser anomalies for Stage 4 readiness, falls back to bbox crop recovery if
 * letter indices shifted, and yields every 6 hydrated items so UI stays responsive.
 */
export async function hydrateAnomaliesCropsAsync(
  anomalies: LetterAnomaly[],
  letters: SegmentedLetter[],
  cropContext: CropScratchContext | null | undefined,
  options?: {
    maxEagerCount?: number;
    isCancelled?: () => boolean;
    onProgress?: (done: number, total: number) => void;
  }
): Promise<LetterAnomaly[]> {
  if (!cropContext || anomalies.length === 0) return anomalies;
  const maxEager = options?.maxEagerCount ?? 80;
  const letterByIndex = new Map<number, SegmentedLetter>();
  for (const l of letters) {
    letterByIndex.set(l.index, l);
  }

  const shared = createSharedCropCanvases();
  if (!shared) return anomalies;

  const cropCache = new Map<string, IsolatedLetterCrops>();
  const hydrated: LetterAnomaly[] = [...anomalies];

  // Prioritize non-chaser anomalies (which are eligible for Stage 4 Blind Arbitration) first
  const orderedIndices: number[] = [];
  for (let i = 0; i < anomalies.length; i++) {
    if (!anomalies[i].composite_384_b64 && anomalies[i].anomaly_type !== 'chaser_missing') {
      orderedIndices.push(i);
    }
  }
  for (let i = 0; i < anomalies.length; i++) {
    if (!anomalies[i].composite_384_b64 && anomalies[i].anomaly_type === 'chaser_missing') {
      orderedIndices.push(i);
    }
  }

  const targetCount = Math.min(orderedIndices.length, maxEager);
  let hydratedCount = 0;

  for (let oi = 0; oi < targetCount; oi++) {
    const idx = orderedIndices[oi];
    const a = anomalies[idx];

    const srcLetter =
      a.anomaly_type === 'chaser_missing'
        ? letters[Math.min(a.letter_index, Math.max(0, letters.length - 1))]
        : letterByIndex.get(a.letter_index);

    const cropBbox = srcLetter ? srcLetter.bbox : a.bbox_json;
    const cacheKey = srcLetter
      ? `L:${srcLetter.index}`
      : `B:${cropBbox.x},${cropBbox.y},${cropBbox.w},${cropBbox.h}`;

    let crops = cropCache.get(cacheKey);
    if (!crops) {
      const allowedIds = new Set<number>(srcLetter?.componentIds || []);
      const built = buildIsolatedCropsForLetter(cropContext, allowedIds, cropBbox, shared);
      if (!built) continue;
      crops = built;
      cropCache.set(cacheKey, crops);
    }

    hydrated[idx] = {
      ...a,
      binary_64_b64: crops.binary64B64,
      color_crop_b64: crops.colorCropB64,
      skeleton_crop_b64: crops.skeletonCropB64,
      composite_384_b64: crops.composite384B64,
    };
    hydratedCount++;

    if (hydratedCount % 6 === 0) {
      options?.onProgress?.(hydratedCount, targetCount);
      await yieldToMain();
      if (options?.isCancelled?.()) {
        return hydrated;
      }
    }
  }

  options?.onProgress?.(targetCount, targetCount);
  return hydrated;
}

export interface Stage1And2Output {
  dewarpedCanvas: HTMLCanvasElement;
  binaryCanvas: HTMLCanvasElement;
  skeletonCanvas: HTMLCanvasElement;
  opticalMetrics: OpticalMetrics;
  letters: SegmentedLetter[];
  cropContext: CropScratchContext;
  cancelled?: boolean;
}

export interface Stage1And2Options {
  onPhaseProgress?: (stage: 1 | 2, percent: number, label: string) => void;
  isCancelled?: () => boolean;
  tracer?: PipelinePerfTracer;
}

/**
 * Cooperative Async Stage 1 (Optical Quality Gate + Dewarp + Binarization)
 * and Stage 2 (Connected Components + O(K log K) Grouping + Skeletonization +
 * Batched Per-Letter Topology & 64x64 Tensor Extraction).
 * Never freezes the main thread on large mobile photographs.
 */
export async function runStage1And2Async(
  sourceCanvas: HTMLCanvasElement,
  corners: CornerPoints,
  settings: EngineSettings,
  scriptStyle: ScriptStyle,
  demoTruth?: DemoGlyphTruth[],
  options?: Stage1And2Options
): Promise<Stage1And2Output> {
  const tracer = options?.tracer;
  const isCancelled = options?.isCancelled;
  const report = options?.onPhaseProgress;

  // 1. Perspective Dewarp
  report?.(1, 10, 'Stage 1 · Perspective Dewarp & Normalization...');
  tracer?.startPhase('Stage 1: Dewarp');
  const dewarpedCanvas = await applyPerspectiveDewarpAsync(sourceCanvas, corners, isCancelled);
  const w = dewarpedCanvas.width;
  const h = dewarpedCanvas.height;
  const ctx = dewarpedCanvas.getContext('2d', { willReadFrequently: true })!;
  const imgData = ctx.getImageData(0, 0, w, h);
  tracer?.endPhase(`${w}x${h}`);

  if (isCancelled?.()) {
    return {
      dewarpedCanvas,
      binaryCanvas: dewarpedCanvas,
      skeletonCanvas: dewarpedCanvas,
      opticalMetrics: {
        blurVariance: 0,
        blurStatus: 'sharp',
        glarePct: 0,
        glareStatus: 'clean',
        medianLetterHeightPx: 0,
        densityStatus: 'optimal',
        readinessScore: 0,
        engineBackend: 'ts_deterministic',
        blockedByGate: false,
      },
      letters: [],
      cropContext: {
        w,
        h,
        sourceRgba: imgData.data,
        skeletonRgba: imgData.data,
        binary: new Uint8Array(0),
        componentMap: new Int32Array(0),
      },
      cancelled: true,
    };
  }

  // 2. Optical Sharpness (Laplacian Variance)
  report?.(1, 18, 'Stage 1 · Optical Sharpness & Glare Gate...');
  tracer?.startPhase('Stage 1: Sharpness');
  const { variance: blurVariance, backend } = computeLaplacianVariance(imgData);
  tracer?.endPhase(`${backend} var=${blurVariance}`);
  await yieldToMain();

  // 3. Illumination Normalization + Adaptive Binarization + Glare check
  report?.(1, 24, 'Stage 1 · Adaptive Illumination & Binarization...');
  tracer?.startPhase('Stage 1: Binarize');
  const { binary, gray, binaryCanvas, glarePct, inkBounds } = await binarizeParchmentAsync(
    imgData,
    settings.adaptiveC,
    isCancelled
  );
  tracer?.endPhase(`glare=${glarePct}%`);

  if (isCancelled?.()) {
    return {
      dewarpedCanvas,
      binaryCanvas,
      skeletonCanvas: binaryCanvas,
      opticalMetrics: {
        blurVariance,
        blurStatus: 'sharp',
        glarePct,
        glareStatus: 'clean',
        medianLetterHeightPx: 0,
        densityStatus: 'optimal',
        readinessScore: 0,
        engineBackend: backend,
        blockedByGate: false,
      },
      letters: [],
      cropContext: {
        w,
        h,
        sourceRgba: imgData.data,
        skeletonRgba: imgData.data,
        binary,
        componentMap: new Int32Array(0),
      },
      cancelled: true,
    };
  }

  // 4. Connected Components Extraction with per-pixel ID map
  report?.(2, 32, 'Stage 2 · Extracting Connected Ink Components...');
  tracer?.startPhase('Stage 2: Connected Components');
  const { comps: rawComps, componentMap } = extractConnectedComponents(binary, w, h, inkBounds);
  tracer?.endPhase(`${rawComps.length} raw comps`);
  await yieldToMain();

  // Estimate preliminary median letter height dynamically BEFORE grouping
  const rawMajorHeights = rawComps
    .filter((c) => c.maxY - c.minY + 1 >= 10 && c.area >= 32)
    .map((c) => c.maxY - c.minY + 1)
    .sort((a, b) => a - b);
  const rawMedianH =
    rawMajorHeights.length > 0
      ? rawMajorHeights[Math.floor(rawMajorHeights.length * 0.55)]
      : Math.max(28, Math.round(h * 0.06));

  const dynamicMaxGapY = Math.max(10, Math.round(rawMedianH * 0.42));
  const dynamicMaxMergedH = Math.max(44, Math.round(rawMedianH * 1.95));
  const dynamicHorizSlack = Math.max(3, Math.round(rawMedianH * 0.08));
  const dynamicTaginNarrowW = Math.max(12, Math.round(rawMedianH * 0.28));

  // Fast O(K log K) Union-Find spatial grouping
  tracer?.startPhase('Stage 2: Spatial Grouping');
  const groups = groupMultiPartComponentsFast(
    rawComps,
    dynamicHorizSlack,
    dynamicTaginNarrowW,
    dynamicMaxGapY,
    dynamicMaxMergedH
  );

  // Dynamic noise filter scaled to rawMedianH (preserves narrow Yod/Vav while dropping dust/outliers)
  const minValidH = Math.max(10, Math.round(rawMedianH * 0.25));
  const minValidArea = Math.max(24, Math.round(rawMedianH * 0.55));
  let validGroups = groups.filter(
    (g) => g.maxY - g.minY + 1 >= minValidH && g.area >= minValidArea
  );
  if (validGroups.length > MAX_LETTERS_PER_FRAME) {
    // Score groups by proximity to typical letter height instead of raw area so narrow letters (י, ו) aren't dropped first
    validGroups = [...validGroups]
      .sort((a, b) => {
        const ha = a.maxY - a.minY + 1;
        const hb = b.maxY - b.minY + 1;
        const da = Math.abs(ha - rawMedianH) / Math.max(12, rawMedianH);
        const db = Math.abs(hb - rawMedianH) / Math.max(12, rawMedianH);
        const aOutlier = ha > rawMedianH * 2.6 || ha < rawMedianH * 0.28 ? 1 : 0;
        const bOutlier = hb > rawMedianH * 2.6 || hb < rawMedianH * 0.28 ? 1 : 0;
        if (aOutlier !== bOutlier) return aOutlier - bOutlier;
        return da - db;
      })
      .slice(0, MAX_LETTERS_PER_FRAME);
  }
  tracer?.endPhase(`${validGroups.length} letters`);

  const heights = validGroups.map((g) => g.maxY - g.minY + 1).sort((a, b) => a - b);
  const medianH = heights.length > 0 ? heights[Math.floor(heights.length / 2)] : 0;
  // Exclude ultra-narrow glyphs (י, ו, ז, ן) when computing medianW so clean wide letters (ש, ת, מ) don't false-trigger Dibuk
  const allWidths = validGroups.map((g) => g.maxX - g.minX + 1).sort((a, b) => a - b);
  const standardWidths = allWidths.filter((bw) => bw >= Math.max(14, medianH * 0.34));
  const widthPool = standardWidths.length >= 4 ? standardWidths : allWidths;
  const medianW = widthPool.length > 0 ? widthPool[Math.floor(widthPool.length / 2)] : 36;

  // Optical Readiness Evaluation
  const blurStatus: OpticalMetrics['blurStatus'] =
    blurVariance >= settings.blurThreshold
      ? 'sharp'
      : blurVariance >= settings.blurThreshold * 0.65
        ? 'borderline'
        : 'blurry';

  const glareStatus: OpticalMetrics['glareStatus'] =
    glarePct <= settings.glareThresholdPct
      ? 'clean'
      : glarePct <= settings.glareThresholdPct * 2
        ? 'warning'
        : 'critical';

  const densityStatus: OpticalMetrics['densityStatus'] =
    medianH >= 55 ? 'optimal' : 'low_density';

  const blurScorePart = Math.min(45, (blurVariance / Math.max(1, settings.blurThreshold * 1.4)) * 45);
  const glareScorePart = Math.max(0, 25 - glarePct * 2.5);
  const densityScorePart = Math.min(30, (medianH / 65) * 30);
  const readinessScore = Math.round(Math.min(100, blurScorePart + glareScorePart + densityScorePart));
  const blockedByGate = blurStatus === 'blurry' && !settings.expertOverrideBlur;

  const opticalMetrics: OpticalMetrics = {
    blurVariance,
    blurStatus,
    glarePct,
    glareStatus,
    medianLetterHeightPx: medianH,
    densityStatus,
    readinessScore,
    engineBackend: backend,
    blockedByGate,
  };

  // 5. Cooperative Morphological Skeletonization (scaled iterations for true 1px medial axis on high-DPI ink)
  report?.(2, 40, 'Stage 2 · Computing Medial Skeleton (Zhang-Suen)...');
  tracer?.startPhase('Stage 2: Skeletonization');
  const { skeleton, skeletonCanvas, skeletonRgba } = await computeMorphologicalSkeletonAsync(
    binary,
    w,
    h,
    inkBounds,
    isCancelled,
    medianH || rawMedianH
  );
  tracer?.endPhase(`${inkBounds.maxX - inkBounds.minX}x${inkBounds.maxY - inkBounds.minY} ROI`);

  if (isCancelled?.()) {
    return {
      dewarpedCanvas,
      binaryCanvas,
      skeletonCanvas,
      opticalMetrics,
      letters: [],
      cropContext: { w, h, sourceRgba: imgData.data, skeletonRgba, binary, componentMap },
      cancelled: true,
    };
  }

  // 6. Line Clustering (top-to-bottom) + Strict RTL Ordering (right-to-left within each line)
  const lineGroups: GroupedBox[][] = [];
  const sortedByY = [...validGroups].sort(
    (a, b) => (a.minY + a.maxY) / 2 - (b.minY + b.maxY) / 2
  );
  const lineTolerance = Math.max(24, medianH * 0.72);

  for (const g of sortedByY) {
    const cy = (g.minY + g.maxY) / 2;
    let matchedLine: GroupedBox[] | undefined;
    for (let li = 0; li < lineGroups.length; li++) {
      const line = lineGroups[li];
      let sumY = 0;
      for (let k = 0; k < line.length; k++) sumY += (line[k].minY + line[k].maxY) / 2;
      if (Math.abs(sumY / line.length - cy) < lineTolerance) {
        matchedLine = line;
        break;
      }
    }
    if (matchedLine) matchedLine.push(g);
    else lineGroups.push([g]);
  }

  lineGroups.sort((la, lb) => {
    const ya = la.reduce((acc, g) => acc + g.minY, 0) / la.length;
    const yb = lb.reduce((acc, g) => acc + g.minY, 0) / lb.length;
    return ya - yb;
  });

  const scriptProfile = SCRIPT_PROFILES[scriptStyle];
  const dibukRatioLimit = Math.min(settings.dibukWidthRatio, scriptProfile.dibukWidthTolerance);
  const letters: SegmentedLetter[] = [];
  let runningIndex = 0;
  const totalBoxes = validGroups.length || 1;
  const LETTER_BATCH_SIZE = 28;

  tracer?.startPhase('Stage 2: Per-Letter Topology & Tensors');
  for (let lineIdx = 0; lineIdx < lineGroups.length; lineIdx++) {
    const line = lineGroups[lineIdx];
    line.sort((a, b) => (b.minX + b.maxX) / 2 - (a.minX + a.maxX) / 2);

    for (let gi = 0; gi < line.length; gi++) {
      const g = line[gi];
      const bbox: BBox = {
        x: g.minX,
        y: g.minY,
        w: g.maxX - g.minX + 1,
        h: g.maxY - g.minY + 1,
      };
      const widthRatio = Math.round((bbox.w / Math.max(16, medianW)) * 100) / 100;
      const allowedIds = new Set<number>(g.componentIds);

      // Match demo ground-truth glyph ONLY if inspecting synthesized demo parchment
      let matchedTruth: DemoGlyphTruth | undefined;
      if (demoTruth && demoTruth.length > 0) {
        const cx = bbox.x + bbox.w / 2;
        const cy = bbox.y + bbox.h / 2;
        let bestDist = Infinity;
        for (const gt of demoTruth) {
          const gx = gt.x + gt.w / 2;
          const gy = gt.y + gt.h / 2;
          const dist = Math.hypot(cx - gx, cy - gy);
          if (dist < bestDist && dist < 52) {
            bestDist = dist;
            matchedTruth = gt;
          }
        }
      }

      // Deterministic Body Dibuk vs Tagin-Only Contact Classification
      let suspectedDibuk: SegmentedLetter['suspectedDibuk'] = 'none';
      let dibukConfidence = 0;
      const minDibukPxW = Math.max(medianW * dibukRatioLimit, (medianH || 40) * 1.28);
      if (widthRatio >= dibukRatioLimit && bbox.w >= minDibukPxW) {
        const midX = Math.floor(bbox.x + bbox.w * 0.5);
        let upperBridgeInk = 0;
        let bodyBridgeInk = 0;
        const upperLimitY = Math.floor(bbox.y + bbox.h * 0.28);
        const bridgeThreshold = Math.max(8, Math.round((medianH || 50) * 0.22));
        for (let y = bbox.y; y < bbox.y + bbox.h; y++) {
          const rOff = y * w;
          for (let dx = -2; dx <= 2; dx++) {
            const px = Math.min(w - 1, Math.max(0, midX + dx));
            const idx = rOff + px;
            if (binary[idx] && allowedIds.has(componentMap[idx])) {
              if (y <= upperLimitY) upperBridgeInk++;
              else bodyBridgeInk++;
            }
          }
        }
        if (bodyBridgeInk >= bridgeThreshold) {
          suspectedDibuk = 'body_dibuk';
          dibukConfidence = widthRatio >= dibukRatioLimit + 0.2 ? 0.9 : 0.8;
        } else if (bodyBridgeInk >= 3 && widthRatio >= dibukRatioLimit + 0.25) {
          suspectedDibuk = 'body_dibuk';
          dibukConfidence = 0.74;
        } else if (upperBridgeInk >= 2) {
          suspectedDibuk = 'tagin_contact';
          dibukConfidence = 0.74;
        }
      }

      // Real Stage 2 Skeleton Crack, Internal Self-Touch & Parchment Hole Topology Analysis
      const topology = analyzeLetterTopology(
        binary,
        skeleton,
        gray,
        componentMap,
        allowedIds,
        g.subBoxes,
        bbox,
        w,
        h,
        medianH
      );

      let suspectedCrack = topology.suspectedCrack;
      let crackConfidence = topology.crackConfidence;
      let suspectedInternalTouch = topology.suspectedInternalTouch;
      let internalTouchConfidence = topology.internalTouchConfidence;
      let internalTouchKind = topology.internalTouchKind;
      const suspectedHole = topology.suspectedHole;
      const holeConfidence = topology.holeConfidence;

      if (matchedTruth?.injectedDefect === 'body_dibuk') {
        suspectedDibuk = 'body_dibuk';
        dibukConfidence = 0.94;
      }
      if (matchedTruth?.injectedDefect === 'tagin_contact') {
        suspectedDibuk = 'tagin_contact';
        dibukConfidence = 0.88;
      }
      if (matchedTruth?.injectedDefect === 'hefsek_crack') {
        suspectedCrack = true;
        crackConfidence = Math.max(crackConfidence, 0.92);
      }
      if (matchedTruth?.injectedDefect === 'internal_touch') {
        suspectedInternalTouch = true;
        internalTouchConfidence = Math.max(internalTouchConfidence, 0.92);
        internalTouchKind = internalTouchKind || 'hei_chet_bridge';
      }

      // Fast pure typed-array 64x64 tensor (PNG crops are hydrated lazily ONLY for flagged anomalies!)
      const binary64Float32 = extractBinary64TensorFast(
        binary,
        componentMap,
        allowedIds,
        bbox,
        w,
        h
      );

      const expectedChar = matchedTruth?.char;
      const confusableFallback =
        expectedChar && CONFUSABLE_PAIRS[expectedChar]?.[0]
          ? CONFUSABLE_PAIRS[expectedChar][0]
          : null;

      letters.push({
        index: runningIndex++,
        lineIndex: lineIdx,
        bbox,
        inkPixels: g.area,
        componentParts: g.parts,
        enclosedLoops: topology.enclosedLoops,
        widthRatioToMedian: widthRatio,
        suspectedDibuk,
        suspectedCrack,
        suspectedInternalTouch,
        suspectedHole,
        crackConfidence,
        internalTouchConfidence,
        internalTouchKind,
        holeConfidence,
        dibukConfidence,
        expectedChar,
        predictedChar: '?',
        localConfidence: 0,
        secondChar: confusableFallback,
        secondProb: 0,
        escalated: false,
        binary64Float32,
        binary64B64: '',
        colorCropB64: '',
        skeletonCropB64: '',
        composite384B64: '',
        componentIds: g.componentIds,
        isSacredName: matchedTruth?.isSacredName ?? false,
        sacredNameWord: matchedTruth?.sacredWord,
      });

      if (runningIndex % LETTER_BATCH_SIZE === 0) {
        const pct = Math.round(44 + (runningIndex / totalBoxes) * 18);
        report?.(2, pct, `Stage 2 · Topology & Skeleton (${runningIndex}/${totalBoxes})...`);
        await yieldToMain();
        if (isCancelled?.()) {
          tracer?.endPhase(`cancelled at ${runningIndex}`);
          return {
            dewarpedCanvas,
            binaryCanvas,
            skeletonCanvas,
            opticalMetrics,
            letters,
            cropContext: { w, h, sourceRgba: imgData.data, skeletonRgba, binary, componentMap },
            cancelled: true,
          };
        }
      }
    }
  }
  tracer?.endPhase(`${letters.length} letters`);

  return {
    dewarpedCanvas,
    binaryCanvas,
    skeletonCanvas,
    opticalMetrics,
    letters,
    cropContext: {
      w,
      h,
      sourceRgba: imgData.data,
      skeletonRgba,
      binary,
      componentMap,
    },
  };
}

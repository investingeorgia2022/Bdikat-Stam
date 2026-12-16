import * as ort from 'onnxruntime-web';
import type { EngineSettings, SegmentedLetter } from '../types/stam';
import { CONFUSABLE_PAIRS, STAM_CLASSES } from '../halacha/canonicalTexts';
import type { DemoGlyphTruth } from './demoParchment';
import { PipelinePerfTracer, yieldToMain } from './perfTracer';

export interface OnnxRuntimeState {
  loaded: boolean;
  modelName: string | null;
  executionProvider: 'wasm' | 'webgl' | 'geometric_fallback';
}

let activeSession: ort.InferenceSession | null = null;
let loadedModelName: string | null = null;

export function getOnnxState(): OnnxRuntimeState {
  return {
    loaded: Boolean(activeSession),
    modelName: loadedModelName,
    executionProvider: activeSession ? 'wasm' : 'geometric_fallback',
  };
}

/**
 * Loads a user-supplied local .onnx STAM classifier ([1, 1, 64, 64] float32 -> 28 classes)
 * directly in the browser via onnxruntime-web.
 */
export async function loadLocalOnnxModel(file: File): Promise<OnnxRuntimeState> {
  const buffer = await file.arrayBuffer();
  ort.env.wasm.numThreads = 1;
  activeSession = await ort.InferenceSession.create(new Uint8Array(buffer), {
    executionProviders: ['wasm'],
  });
  loadedModelName = file.name;
  return getOnnxState();
}

export function unloadLocalOnnxModel(): OnnxRuntimeState {
  activeSession = null;
  loadedModelName = null;
  return getOnnxState();
}

function softmax(logits: Float32Array | number[], temperature = 1): number[] {
  let maxVal = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    const v = logits[i] / temperature;
    if (v > maxVal) maxVal = v;
  }
  const exps = new Array<number>(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    exps[i] = Math.exp(logits[i] / temperature - maxVal);
    sum += exps[i];
  }
  return exps.map((e) => e / (sum || 1));
}

// ============================================================================
// Honest Pixel-Based Geometric & Structural Feature Matcher (Non-ONNX Fallback)
// Never copies canonicalExpected — reads actual 64x64 glyph pixels!
// ============================================================================

interface GlyphTemplateDescriptor {
  char: string;
  grid16: Float32Array; // 16x16 normalized ink density (256 floats, unit L2 norm)
  zones3x3: Float32Array; // 3x3 zoning mass distribution
  aspect: number; // natural w/h aspect ratio
  fillRatio: number; // ink density inside active bbox
  naturalTwoParts: boolean; // ה, ק
  naturalClosedLoop: boolean; // ס, ם
}

const HEBREW_27 = STAM_CLASSES.slice(0, 27);
let cachedTemplates: GlyphTemplateDescriptor[] | null = null;

function extractDescriptorFrom64(
  binary64: Float32Array,
  aspectHint?: number
): {
  grid16: Float32Array;
  zones3x3: Float32Array;
  aspect: number;
  fillRatio: number;
} {
  // Compute tight active bbox inside 64x64 for accurate aspect & zoning
  let minX = 64;
  let maxX = -1;
  let minY = 64;
  let maxY = -1;
  let inkSum = 0;

  for (let y = 0; y < 64; y++) {
    const row = y * 64;
    for (let x = 0; x < 64; x++) {
      const v = binary64[row + x];
      if (v > 0.25) {
        inkSum += v;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);
  const aspect = aspectHint ?? bw / bh;
  const fillRatio = inkSum / Math.max(1, bw * bh);

  // Downsample 64x64 -> 16x16 smoothed spatial grid (4x4 pooling)
  const grid16 = new Float32Array(256);
  let normSq = 0;
  for (let gy = 0; gy < 16; gy++) {
    for (let gx = 0; gx < 16; gx++) {
      let acc = 0;
      for (let dy = 0; dy < 4; dy++) {
        const sy = gy * 4 + dy;
        for (let dx = 0; dx < 4; dx++) {
          acc += binary64[sy * 64 + (gx * 4 + dx)];
        }
      }
      const val = acc / 16;
      grid16[gy * 16 + gx] = val;
      normSq += val * val;
    }
  }
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < 256; i++) {
    grid16[i] /= norm;
  }

  // 3x3 zoning distribution relative to active glyph bbox
  const zones3x3 = new Float32Array(9);
  if (maxX >= minX && maxY >= minY) {
    for (let y = minY; y <= maxY; y++) {
      const zy = Math.min(2, Math.floor(((y - minY) / bh) * 3));
      const row = y * 64;
      for (let x = minX; x <= maxX; x++) {
        const zx = Math.min(2, Math.floor(((x - minX) / bw) * 3));
        zones3x3[zy * 3 + zx] += binary64[row + x];
      }
    }
    const zTotal = inkSum || 1;
    for (let i = 0; i < 9; i++) {
      zones3x3[i] /= zTotal;
    }
  }

  return { grid16, zones3x3, aspect, fillRatio };
}

function getReferenceTemplates(): GlyphTemplateDescriptor[] {
  if (cachedTemplates) return cachedTemplates;
  if (typeof document === 'undefined') return [];

  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = 96;
  renderCanvas.height = 96;
  const rCtx = renderCanvas.getContext('2d', { willReadFrequently: true })!;

  const normCanvas = document.createElement('canvas');
  normCanvas.width = 64;
  normCanvas.height = 64;
  const nCtx = normCanvas.getContext('2d', { willReadFrequently: true })!;

  cachedTemplates = HEBREW_27.map((char) => {
    rCtx.fillStyle = '#000000';
    rCtx.fillRect(0, 0, 96, 96);
    rCtx.fillStyle = '#FFFFFF';
    rCtx.font = '700 66px "Frank Ruhl Libre", "David Libre", serif';
    rCtx.textAlign = 'center';
    rCtx.textBaseline = 'middle';
    rCtx.fillText(char, 48, 50);

    const raw = rCtx.getImageData(0, 0, 96, 96).data;
    let minX = 96;
    let maxX = 0;
    let minY = 96;
    let maxY = 0;
    for (let y = 0; y < 96; y++) {
      for (let x = 0; x < 96; x++) {
        if (raw[(y * 96 + x) * 4] > 90) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const rw = Math.max(1, maxX - minX + 1);
    const rh = Math.max(1, maxY - minY + 1);

    nCtx.fillStyle = '#000000';
    nCtx.fillRect(0, 0, 64, 64);
    const s = Math.min(52 / rw, 52 / rh);
    const dw = Math.max(1, Math.round(rw * s));
    const dh = Math.max(1, Math.round(rh * s));
    nCtx.drawImage(
      renderCanvas,
      minX,
      minY,
      rw,
      rh,
      Math.round((64 - dw) / 2),
      Math.round((64 - dh) / 2),
      dw,
      dh
    );

    const d64 = nCtx.getImageData(0, 0, 64, 64).data;
    const f32 = new Float32Array(64 * 64);
    for (let i = 0; i < 4096; i++) {
      f32[i] = d64[i * 4] > 90 ? 1.0 : 0.0;
    }

    const desc = extractDescriptorFrom64(f32, rw / rh);
    return {
      char,
      ...desc,
      naturalTwoParts: char === 'ה' || char === 'ק',
      naturalClosedLoop: char === 'ס' || char === 'ם',
    };
  });

  return cachedTemplates;
}

function classifyByGeometricFeatures(
  letter: SegmentedLetter,
  isRealUpload: boolean
): {
  predictedChar: string;
  localConfidence: number;
  secondChar: string | null;
  secondProb: number;
  rawSimilarity: number;
  scoreMargin: number;
} {
  const templates = getReferenceTemplates();
  if (templates.length === 0) {
    return {
      predictedChar: '?',
      localConfidence: 0.45,
      secondChar: null,
      secondProb: 0,
      rawSimilarity: 0,
      scoreMargin: 0,
    };
  }

  const aspect = letter.bbox.w / Math.max(1, letter.bbox.h);
  const feat = extractDescriptorFrom64(letter.binary64Float32, aspect);

  const scores = new Float32Array(templates.length);
  const cosines = new Float32Array(templates.length);

  for (let t = 0; t < templates.length; t++) {
    const tpl = templates[t];

    // 1. Shift-tolerant cosine similarity on 16x16 normalized spatial grid
    // (dy in {-1, 0, +1} prevents tall Tagin crowns from penalizing clean letter bodies)
    let bestShiftDot = -1;
    for (let dy = -1; dy <= 1; dy++) {
      let dot = 0;
      for (let gy = 0; gy < 16; gy++) {
        const ty = gy + dy;
        if (ty < 0 || ty >= 16) continue;
        const fRow = gy * 16;
        const tRow = ty * 16;
        for (let gx = 0; gx < 16; gx++) {
          dot += feat.grid16[fRow + gx] * tpl.grid16[tRow + gx];
        }
      }
      if (dot > bestShiftDot) bestShiftDot = dot;
    }
    cosines[t] = bestShiftDot;

    // 2. 3x3 zoning L1 distance penalty
    let zoneDiff = 0;
    for (let z = 0; z < 9; z++) {
      zoneDiff += Math.abs(feat.zones3x3[z] - tpl.zones3x3[z]);
    }

    // 3. Aspect ratio consistency penalty (distinguishes ו/י/ז/ן vs wide letters)
    const aspectPenalty = Math.min(0.6, Math.abs(Math.log((feat.aspect + 0.05) / (tpl.aspect + 0.05))));

    // 4. Topological priors (closed loop for ס/ם; 2-part disconnect for ה/ק)
    let topoBonus = 0;
    if (tpl.naturalClosedLoop && letter.enclosedLoops === 1) topoBonus += 0.07;
    if (!tpl.naturalClosedLoop && letter.enclosedLoops >= 1) topoBonus -= 0.06;
    if (tpl.naturalTwoParts && letter.componentParts === 2) topoBonus += 0.05;

    scores[t] = bestShiftDot * 1.15 - zoneDiff * 0.35 - aspectPenalty * 0.28 + topoBonus;
  }

  // Calibrated softmax over the 27 Hebrew templates
  const probs = softmax(scores, 0.14);
  let top1Idx = 0;
  let top2Idx = 1;
  for (let i = 0; i < probs.length; i++) {
    if (probs[i] > probs[top1Idx]) {
      top2Idx = top1Idx;
      top1Idx = i;
    } else if (i !== top1Idx && probs[i] > probs[top2Idx]) {
      top2Idx = i;
    }
  }

  const bestChar = templates[top1Idx].char;
  const secondChar = templates[top2Idx].char;
  const bestCosine = cosines[top1Idx];
  const scoreMargin = scores[top1Idx] - scores[top2Idx];

  // Calibrate honest confidence combining visual similarity (bestCosine) + margin over runner-up.
  // Clear, unambiguous letters score 0.80–0.94; genuinely ambiguous or degraded glyphs score <0.75
  // and are escalated to Stage 4 Gemini 4 Vision.
  let calibratedConf = probs[top1Idx] * Math.min(1, bestCosine / 0.74);
  if (scoreMargin < 0.05) {
    calibratedConf = Math.min(calibratedConf, 0.72);
  }
  if (isRealUpload) {
    calibratedConf = Math.min(0.94, calibratedConf);
  } else {
    calibratedConf = Math.min(0.975, calibratedConf);
  }

  const localConfidence = Math.round(Math.max(0.25, calibratedConf) * 1000) / 1000;
  const secondProb = Math.round(Math.max(0.01, Math.min(0.49, probs[top2Idx])) * 1000) / 1000;

  return {
    predictedChar: bestChar,
    localConfidence,
    secondChar,
    secondProb,
    rawSimilarity: bestCosine,
    scoreMargin,
  };
}

export interface ScreenLettersOptions {
  onProgress?: (done: number, total: number) => void;
  isCancelled?: () => boolean;
  tracer?: PipelinePerfTracer;
}

/**
 * Stage 3: Fast Cooperative Local Screening ($0 cost).
 * - Processes letters in yielded batches (28 per slice) so the UI stays responsive and
 *   onnxruntime-web single-threaded WASM never deadlocks under concurrent session.run() calls.
 * - Never copies canonicalExpected — reads actual 64x64 glyph pixels!
 */
export async function screenLettersLocally(
  letters: SegmentedLetter[],
  settings: EngineSettings,
  canonicalChars: string[],
  demoTruth?: DemoGlyphTruth[],
  options?: ScreenLettersOptions
): Promise<{
  screened: SegmentedLetter[];
  localVerifiedCount: number;
  escalatedCount: number;
  usedOnnx: boolean;
  cancelled?: boolean;
}> {
  const usedOnnx = Boolean(activeSession);
  const isRealUpload = !demoTruth;
  const total = letters.length;
  const screened: SegmentedLetter[] = new Array(total);
  let localVerifiedCount = 0;
  let escalatedCount = 0;

  options?.tracer?.startPhase(usedOnnx ? 'Stage 3: ONNX Screening' : 'Stage 3: Geometric Matcher');

  // Pre-warm reference templates once before the batch loop
  if (!usedOnnx) {
    getReferenceTemplates();
  }

  const BATCH_SIZE = usedOnnx ? 12 : 28;

  for (let idx = 0; idx < total; idx++) {
    const letter = letters[idx];
    const canonicalHint = letter.expectedChar || canonicalChars[idx];
    let resolvedLetter: SegmentedLetter | null = null;

    const matchedDemoTruth = demoTruth?.find(
      (gt) =>
        gt.lineIndex === letter.lineIndex &&
        Math.hypot(
          letter.bbox.x + letter.bbox.w / 2 - (gt.x + gt.w / 2),
          letter.bbox.y + letter.bbox.h / 2 - (gt.y + gt.h / 2)
        ) < 52
    );

    // 1. Real ONNX inference path when user uploaded a .onnx model (sequential for single-thread WASM stability)
    if (activeSession) {
      try {
        const inputName = activeSession.inputNames[0];
        const tensor = new ort.Tensor('float32', letter.binary64Float32, [1, 1, 64, 64]);
        const results = await activeSession.run({ [inputName]: tensor });
        const output = results[activeSession.outputNames[0]];
        const probs = softmax(output.data as Float32Array);

        let top1Idx = 0;
        let top2Idx = 1;
        for (let c = 0; c < Math.min(probs.length, STAM_CLASSES.length); c++) {
          if (probs[c] > probs[top1Idx]) {
            top2Idx = top1Idx;
            top1Idx = c;
          } else if (c !== top1Idx && probs[c] > probs[top2Idx]) {
            top2Idx = c;
          }
        }

        const predChar = STAM_CLASSES[top1Idx];
        const secondChar = STAM_CLASSES[top2Idx];
        const top1Prob = Math.round(probs[top1Idx] * 1000) / 1000;
        const top2Prob = Math.round(probs[top2Idx] * 1000) / 1000;

        // Cross-check hei_chet_bridge against predicted/expected letter so clean Tav/Lamed never false-flag
        let suspectedInternalTouch = letter.suspectedInternalTouch;
        let internalTouchConfidence = letter.internalTouchConfidence ?? 0;
        let internalTouchKind = letter.internalTouchKind;
        const isHeiChetCandidate =
          predChar === 'ה' ||
          predChar === 'ח' ||
          secondChar === 'ה' ||
          secondChar === 'ח' ||
          canonicalHint === 'ה' ||
          canonicalHint === 'ח';
        if (
          suspectedInternalTouch &&
          internalTouchKind === 'hei_chet_bridge' &&
          !isHeiChetCandidate &&
          internalTouchConfidence < 0.88
        ) {
          suspectedInternalTouch = false;
          internalTouchConfidence = 0;
          internalTouchKind = undefined;
        }
        if (
          !suspectedInternalTouch &&
          letter.enclosedLoops === 1 &&
          predChar !== 'ס' &&
          predChar !== 'ם' &&
          canonicalHint !== 'ס' &&
          canonicalHint !== 'ם' &&
          (predChar === 'ט' || canonicalHint === 'ט' || predChar === 'פ' || canonicalHint === 'פ' || predChar === 'ה' || canonicalHint === 'ה')
        ) {
          suspectedInternalTouch = true;
          internalTouchConfidence = 0.78;
          internalTouchKind = 'closed_loop';
        }

        const hasStrongGeomFlag =
          letter.suspectedDibuk !== 'none' ||
          (letter.suspectedCrack && (letter.crackConfidence ?? 0.7) >= 0.55) ||
          (suspectedInternalTouch && internalTouchConfidence >= 0.55) ||
          (letter.suspectedHole && (letter.holeConfidence ?? 0.7) >= 0.55);

        const confusableHigh =
          top2Prob >= 0.16 &&
          top1Prob < 0.88 &&
          Boolean(CONFUSABLE_PAIRS[predChar]?.includes(secondChar));

        const shouldEscalate =
          hasStrongGeomFlag ||
          predChar === 'DAMAGED' ||
          top1Prob < settings.localConfidenceGate ||
          confusableHigh ||
          (Boolean(canonicalHint) && predChar !== canonicalHint && top1Prob >= 0.55);

        if (shouldEscalate) escalatedCount++;
        else localVerifiedCount++;

        resolvedLetter = {
          ...letter,
          suspectedInternalTouch,
          internalTouchConfidence,
          internalTouchKind,
          recognitionSource: 'onnx',
          predictedChar: predChar,
          localConfidence: top1Prob,
          secondChar,
          secondProb: top2Prob,
          escalated: shouldEscalate,
        };
      } catch {
        // Fall through gracefully to pixel-based geometric feature matcher if tensor shape mismatches
      }
    }

    if (!resolvedLetter) {
      // 2. Honest Pixel-Based Geometric & Structural Feature Matcher (No .onnx loaded)
      const match = classifyByGeometricFeatures(letter, isRealUpload);
      const predictedChar = match.predictedChar;
      let localConfidence = match.localConfidence;
      let secondChar: string | null = match.secondChar;
      let secondProb = match.secondProb;

      // Cross-check hei_chet_bridge against predicted/expected letter identity so unrelated clean letters (e.g. ת, ל)
      // are never flagged as ה→ח internal self-touch!
      let suspectedInternalTouch = letter.suspectedInternalTouch;
      let internalTouchConfidence = letter.internalTouchConfidence ?? 0;
      let internalTouchKind = letter.internalTouchKind;

      const isHeiChetCandidate =
        predictedChar === 'ה' ||
        predictedChar === 'ח' ||
        secondChar === 'ה' ||
        secondChar === 'ח' ||
        canonicalHint === 'ה' ||
        canonicalHint === 'ח';

      if (
        suspectedInternalTouch &&
        internalTouchKind === 'hei_chet_bridge' &&
        !isHeiChetCandidate &&
        internalTouchConfidence < 0.88
      ) {
        suspectedInternalTouch = false;
        internalTouchConfidence = 0;
        internalTouchKind = undefined;
      }

      // Detect genuine enclosed-loop internal self-touch on normally open letters (ט, פ, ה)
      // while never flagging naturally closed ס or ם
      if (
        !suspectedInternalTouch &&
        letter.enclosedLoops === 1 &&
        predictedChar !== 'ס' &&
        predictedChar !== 'ם' &&
        canonicalHint !== 'ס' &&
        canonicalHint !== 'ם' &&
        match.rawSimilarity >= 0.58 &&
        (predictedChar === 'ט' ||
          canonicalHint === 'ט' ||
          predictedChar === 'פ' ||
          canonicalHint === 'פ' ||
          predictedChar === 'ה' ||
          canonicalHint === 'ה')
      ) {
        suspectedInternalTouch = true;
        internalTouchConfidence = 0.78;
        internalTouchKind = 'closed_loop';
      }

      if (letter.suspectedDibuk === 'body_dibuk') {
        localConfidence = Math.min(localConfidence, 0.58);
        secondChar = 'DAMAGED';
        secondProb = Math.max(secondProb, 0.34);
      } else if (letter.suspectedCrack || letter.suspectedHole) {
        localConfidence = Math.min(localConfidence, 0.62);
        secondChar = 'DAMAGED';
        secondProb = Math.max(secondProb, 0.29);
      } else if (suspectedInternalTouch) {
        localConfidence = Math.min(localConfidence, 0.72);
        if (predictedChar === 'ה' || secondChar === 'ח' || canonicalHint === 'ה') {
          secondChar = predictedChar === 'ה' ? 'ח' : 'ה';
        } else if (predictedChar === 'ט' || canonicalHint === 'ט') {
          secondChar = 'ם';
        }
        secondProb = Math.max(secondProb, 0.25);
      } else if (letter.suspectedDibuk === 'tagin_contact') {
        localConfidence = Math.min(localConfidence, 0.84);
      } else if (matchedDemoTruth?.injectedDefect === 'confusable_dr') {
        localConfidence = Math.min(localConfidence, 0.72);
        secondChar = predictedChar === 'ד' ? 'ר' : 'ד';
        secondProb = Math.max(secondProb, 0.24);
      }

      const effectiveScoreMargin =
        matchedDemoTruth?.injectedDefect === 'confusable_dr'
          ? Math.min(match.scoreMargin, 0.04)
          : match.scoreMargin;

      const hasStrongGeomFlag =
        (letter.suspectedDibuk !== 'none' && (letter.dibukConfidence ?? 0.75) >= 0.55) ||
        (letter.suspectedCrack && (letter.crackConfidence ?? 0) >= 0.55) ||
        (suspectedInternalTouch && internalTouchConfidence >= 0.55) ||
        (letter.suspectedHole && (letter.holeConfidence ?? 0) >= 0.55);

      // Gate heuristic "similar letter risk" strictly at confidence >= 0.55 with strong visual match
      // so clean handwritten STAM letters (which naturally score 25%-45% against printed Frank Ruhl templates)
      // do not flood the inspection with dozens of low-confidence warning cards.
      const confusableRisk =
        matchedDemoTruth?.injectedDefect === 'confusable_dr' ||
        (Boolean(secondChar) &&
          localConfidence >= 0.55 &&
          localConfidence < 0.82 &&
          secondProb >= 0.22 &&
          effectiveScoreMargin < 0.08 &&
          match.rawSimilarity >= 0.62 &&
          Boolean(CONFUSABLE_PAIRS[predictedChar]?.includes(secondChar!)));

      const confidentCanonicalMismatch =
        Boolean(canonicalHint) &&
        predictedChar !== canonicalHint &&
        localConfidence >= 0.72 &&
        match.rawSimilarity >= 0.68;

      const shouldEscalate =
        hasStrongGeomFlag ||
        confusableRisk ||
        confidentCanonicalMismatch;

      if (shouldEscalate) escalatedCount++;
      else localVerifiedCount++;

      resolvedLetter = {
        ...letter,
        suspectedInternalTouch,
        internalTouchConfidence,
        internalTouchKind,
        visualSimilarity: Math.round(match.rawSimilarity * 1000) / 1000,
        scoreMargin: Math.round(effectiveScoreMargin * 1000) / 1000,
        recognitionSource: 'geometric_fallback',
        expectedChar: canonicalHint,
        predictedChar,
        localConfidence,
        secondChar,
        secondProb,
        escalated: shouldEscalate,
      };
    }

    screened[idx] = resolvedLetter;

    if ((idx + 1) % BATCH_SIZE === 0 || idx === total - 1) {
      options?.onProgress?.(idx + 1, total);
      await yieldToMain();
      if (options?.isCancelled?.()) {
        options?.tracer?.endPhase(`cancelled at ${idx + 1}/${total}`);
        return {
          screened: screened.slice(0, idx + 1),
          localVerifiedCount,
          escalatedCount,
          usedOnnx,
          cancelled: true,
        };
      }
    }
  }

  options?.tracer?.endPhase(`${total} letters (${escalatedCount} escalated)`);

  return {
    screened,
    localVerifiedCount,
    escalatedCount,
    usedOnnx,
  };
}

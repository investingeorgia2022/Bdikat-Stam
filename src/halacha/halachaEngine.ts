import type {
  AnomalyType,
  DocumentType,
  EngineSettings,
  HalachicDiffToken,
  HalachicVerdict,
  HolisticAuditResult,
  LetterAnomaly,
  OpticalMetrics,
  ScriptStyle,
  SegmentedLetter,
} from '../types/stam';
import {
  CONFUSABLE_PAIRS,
  DOCUMENT_PRESETS,
  buildLetterStreamFromLines,
  getCanonicalLetterStream,
} from './canonicalTexts';

/**
 * Selects the best matching contiguous canonical line window when inspecting
 * a macro sub-section (e.g., 5 lines of a 22-line Mezuzah) so lines outside
 * the camera frame are not falsely reported as hundreds of missing (Chaser) letters.
 */
function selectCanonicalWindow(
  docType: DocumentType,
  letters: SegmentedLetter[],
  tefillinParshaPreset?: EngineSettings['tefillinParshaPreset']
): {
  chars: string[];
  sacredFlags: boolean[];
  sacredWordAt: (string | undefined)[];
} {
  const full = getCanonicalLetterStream(docType, tefillinParshaPreset);
  if (letters.length === 0 || letters.length >= full.chars.length * 0.76) {
    return {
      chars: full.chars,
      sacredFlags: full.sacredFlags,
      sacredWordAt: full.sacredWordAt,
    };
  }

  // Determine how many lines are visible in the captured parchment section
  const detectedLineCount = Math.max(
    1,
    Math.min(
      full.lines.length,
      new Set(letters.map((l) => l.lineIndex)).size
    )
  );

  // Build letter frequency map of detected characters for fast window scoring
  const detectedFreq = new Map<string, number>();
  for (const l of letters) {
    if (/[\u05D0-\u05EA]/.test(l.predictedChar)) {
      detectedFreq.set(l.predictedChar, (detectedFreq.get(l.predictedChar) || 0) + 1);
    }
  }

  let bestStart = 0;
  let bestScore = -Infinity;
  const maxStart = Math.max(0, full.lines.length - detectedLineCount);

  for (let start = 0; start <= maxStart; start++) {
    const sliceLines = full.lines.slice(start, start + detectedLineCount);
    const stream = buildLetterStreamFromLines(sliceLines);

    // Length closeness + character multiset overlap + prefix positional bonus
    const lenDiff = Math.abs(stream.chars.length - letters.length);
    const sliceFreq = new Map<string, number>();
    for (const ch of stream.chars) {
      sliceFreq.set(ch, (sliceFreq.get(ch) || 0) + 1);
    }

    let overlap = 0;
    detectedFreq.forEach((cnt, ch) => {
      overlap += Math.min(cnt, sliceFreq.get(ch) || 0);
    });

    // Small preference for line 0 when scores tie (standard top-of-column macro capture)
    const startTieBreaker = start === 0 ? 1.5 : 0;
    const score = overlap * 2 - lenDiff * 1.4 + startTieBreaker;
    if (score > bestScore) {
      bestScore = score;
      bestStart = start;
    }
  }

  const chosenLines = full.lines.slice(bestStart, bestStart + detectedLineCount);
  const chosen = buildLetterStreamFromLines(chosenLines);
  return {
    chars: chosen.chars,
    sacredFlags: chosen.sacredFlags,
    sacredWordAt: chosen.sacredWordAt,
  };
}

export interface LetterAlignmentSignal {
  confidence: number;
  authoritative: boolean;
  visualSimilarity?: number;
}

/**
 * Needleman-Wunsch character-by-character RTL sequence alignment
 * for Chaserot v'Yeterot (חסרות ויתרות) verification.
 *
 * When operating without an authoritative OCR model (ONNX or Stage 4 Gemini),
 * low-confidence printed-font template guesses are treated as phase-preserving
 * uncertain cells rather than hard mismatches so handwritten STAM scrolls do not
 * explode into hundreds of spurious substitution/gap diffs while real missing/extra
 * letter count discrepancies and high-confidence anchors still align accurately.
 */
export function alignChaserotYeterot(
  expectedChars: string[],
  detectedChars: string[],
  sacredFlags: boolean[],
  sacredWords: (string | undefined)[],
  letterSignals?: LetterAlignmentSignal[]
): HalachicDiffToken[] {
  const m = Math.min(expectedChars.length, 900);
  const n = Math.min(detectedChars.length, 900);

  const MATCH = 3;
  const UNCERTAIN_ALIGN = 1;
  const CONFUSABLE_SUB = 0;
  const MISMATCH = -2;
  const GAP = -2;

  const isUncertainHeuristic = (detIdx: number): boolean => {
    const sig = letterSignals?.[detIdx];
    if (!sig || sig.authoritative) return false;
    return sig.confidence < 0.72 || (sig.visualSimilarity ?? 0) < 0.68;
  };

  const scoreDiag = (exp: string, det: string, detIdx: number): number => {
    if (exp === det) return MATCH;
    if (isUncertainHeuristic(detIdx)) return UNCERTAIN_ALIGN;
    if (CONFUSABLE_PAIRS[exp]?.includes(det)) return CONFUSABLE_SUB;
    return MISMATCH;
  };

  const cols = n + 1;
  const dp = new Int32Array((m + 1) * cols);
  for (let i = 0; i <= m; i++) dp[i * cols] = i * GAP;
  for (let j = 0; j <= n; j++) dp[j] = j * GAP;

  for (let i = 1; i <= m; i++) {
    const exp = expectedChars[i - 1];
    const rowOff = i * cols;
    const prevRowOff = (i - 1) * cols;
    for (let j = 1; j <= n; j++) {
      const det = detectedChars[j - 1];
      const subScore = scoreDiag(exp, det, j - 1);
      const diag = dp[prevRowOff + j - 1] + subScore;
      const up = dp[prevRowOff + j] + GAP;
      const left = dp[rowOff + j - 1] + GAP;
      dp[rowOff + j] = diag >= up ? (diag >= left ? diag : left) : up >= left ? up : left;
    }
  }

  const tokens: HalachicDiffToken[] = [];
  let i = m;
  let j = n;

  while (i > 0 || j > 0) {
    const curVal = dp[i * cols + j];
    if (i > 0 && j > 0) {
      const exp = expectedChars[i - 1];
      const det = detectedChars[j - 1];
      const subScore = scoreDiag(exp, det, j - 1);
      if (curVal === dp[(i - 1) * cols + (j - 1)] + subScore) {
        const uncertain = exp !== det && isUncertainHeuristic(j - 1);
        tokens.push({
          index: 0,
          expected: exp,
          detected: det,
          status: exp === det || uncertain ? 'match' : 'substitution',
          isSacredName: sacredFlags[i - 1] ?? false,
          sacredNameWord: sacredWords[i - 1],
          letterIndex: j - 1,
        });
        i--;
        j--;
        continue;
      }
    }
    if (i > 0 && curVal === dp[(i - 1) * cols + j] + GAP) {
      tokens.push({
        index: 0,
        expected: expectedChars[i - 1],
        detected: '',
        status: 'chaser',
        isSacredName: sacredFlags[i - 1] ?? false,
        sacredNameWord: sacredWords[i - 1],
        letterIndex: null,
      });
      i--;
    } else {
      tokens.push({
        index: 0,
        expected: '',
        detected: detectedChars[j - 1],
        status: 'yeter',
        isSacredName: false,
        letterIndex: j - 1,
      });
      j--;
    }
  }

  tokens.reverse();
  for (let idx = 0; idx < tokens.length; idx++) {
    tokens[idx].index = idx;
  }
  return tokens;
}

/**
 * Re-runs Needleman-Wunsch alignment after Stage 4 Gemini 4 Vision Arbitration
 * or Child Test updates any letter's detected character.
 */
export function realignAfterArbitration(
  docType: DocumentType,
  letters: SegmentedLetter[],
  anomalies: LetterAnomaly[],
  tefillinParshaPreset?: EngineSettings['tefillinParshaPreset']
): {
  diffTokens: HalachicDiffToken[];
  updatedAnomalies: LetterAnomaly[];
  missingExtraCount: number;
} {
  // Overlay arbitrated/verified detected characters onto the segmented letter stream
  const overrideByLetterIdx = new Map<
    number,
    { char: string; authoritative: boolean; confidence: number }
  >();
  anomalies.forEach((a) => {
    if (a.anomaly_type !== 'chaser_missing' && /[\u05D0-\u05EA]/.test(a.detected_char)) {
      const hasArbitrator = Boolean(a.arbitrator_verdict_json);
      overrideByLetterIdx.set(a.letter_index, {
        char: a.detected_char,
        authoritative: hasArbitrator || a.child_test_status !== 'pending',
        confidence: a.arbitrator_verdict_json?.confidence ?? a.local_confidence,
      });
    }
  });

  const effectiveLetters = letters.map((l) => {
    const ov = overrideByLetterIdx.get(l.index);
    return {
      ...l,
      predictedChar: ov?.char || l.predictedChar,
    };
  });

  const letterSignals: LetterAlignmentSignal[] = effectiveLetters.map((l) => {
    const ov = overrideByLetterIdx.get(l.index);
    const authoritative =
      Boolean(ov?.authoritative) ||
      l.recognitionSource === 'onnx' ||
      l.recognitionSource === 'gemini_arbitrator';
    return {
      confidence: ov?.confidence ?? l.localConfidence,
      authoritative,
      visualSimilarity: l.visualSimilarity,
    };
  });

  const canonical = selectCanonicalWindow(docType, effectiveLetters, tefillinParshaPreset);
  const detectedChars = effectiveLetters.map((l) => l.predictedChar);
  const diffTokens = alignChaserotYeterot(
    canonical.chars,
    detectedChars,
    canonical.sacredFlags,
    canonical.sacredWordAt,
    letterSignals
  );

  const alignByLetter = new Map<number, HalachicDiffToken>();
  diffTokens.forEach((tok) => {
    if (tok.letterIndex !== null) {
      alignByLetter.set(tok.letterIndex, tok);
    }
  });

  const hasAuthoritativeText = effectiveLetters.some(
    (l) => l.recognitionSource === 'onnx' || l.recognitionSource === 'holistic_audit'
  );
  const mergedDibukCount = anomalies.filter((a) => a.anomaly_type === 'body_dibuk').length;

  const updatedAnomalies = anomalies.map((a) => {
    if (a.anomaly_type === 'chaser_missing' || a.anomaly_type === 'yeter_extra') {
      if (!hasAuthoritativeText) {
        return {
          ...a,
          severity: 'bdieved' as const,
          is_advisory: true,
          kesidran_irreparable: false,
          local_confidence: Math.min(a.local_confidence, 0.38),
        };
      }
      return a;
    }
    const aligned = alignByLetter.get(a.letter_index);
    if (!aligned) return a;
    const nextExpected = aligned.expected || a.expected_char;
    const isSacred = Boolean(a.is_sacred_name || aligned.isSacredName);
    const sacredWord = a.sacred_name_word || aligned.sacredNameWord;

    // If blind Gemini 4 identified a completely different letter than expected or confirmed Pasul,
    // recompute Kesidran repairability authoritatively.
    const arb = a.arbitrator_verdict_json;
    let severity = a.severity;
    let resolved = a.resolved;
    let isAdvisory = a.is_advisory;
    let kesidranIrreparable = a.kesidran_irreparable;
    let kesidranReasonKa = a.kesidran_reason_ka;
    const hasSubsequent = a.letter_index < effectiveLetters.length - 1;

    if (
      arb &&
      arb.source === 'gemini_live' &&
      ((/[\u05D0-\u05EA]/.test(arb.identified_letter) &&
        nextExpected &&
        arb.identified_letter !== nextExpected &&
        arb.confidence >= 0.72) ||
        arb.halachic_assessment === 'pasul')
    ) {
      severity = isSacred ? 'rabbi_review' : 'pasul';
      isAdvisory = false;
      resolved = false;
      const k = evaluateKesidranRepairability(docType, a.anomaly_type, isSacred, hasSubsequent);
      kesidranIrreparable = k.irreparable;
      kesidranReasonKa = k.reasonKa;
    }

    return {
      ...a,
      expected_char: nextExpected,
      is_sacred_name: isSacred,
      sacred_name_word: sacredWord,
      severity,
      is_advisory: isAdvisory,
      resolved,
      kesidran_irreparable: kesidranIrreparable,
      kesidran_reason_ka: kesidranReasonKa,
    };
  });

  const rawChaserCount = diffTokens.filter((d) => d.status === 'chaser').length;
  const adjustedChaserCount = Math.max(0, rawChaserCount - mergedDibukCount);
  const yeterAndSubCount = diffTokens.filter(
    (d) => d.status === 'yeter' || d.status === 'substitution'
  ).length;
  const missingExtraCount = hasAuthoritativeText ? adjustedChaserCount + yeterAndSubCount : 0;

  return { diffTokens, updatedAnomalies, missingExtraCount };
}

/**
 * Kesidran (כסדרן) Repairability Engine:
 * - Sefer Torah & Megillat Esther: Both scraping excess ink AND adding ink are permitted (except erasing Sacred Names).
 * - Tefillin & Mezuzah: Separating a Dibuk by scraping excess ink is generally allowed (חק תוכות must be avoided;
 *   cannot erase Sacred Name), BUT adding ink to complete/form an invalid letter after subsequent letters exist
 *   is IRREPARABLE / PASUL (פסול — אין תקנה משום כסדרן).
 */
export function evaluateKesidranRepairability(
  docType: DocumentType,
  anomalyType: AnomalyType,
  isSacredName: boolean,
  hasSubsequentLetters: boolean
): { irreparable: boolean; reasonKa: string } {
  const isStrictKesidran = DOCUMENT_PRESETS[docType].kesidranStrict;

  if (isSacredName) {
    if (anomalyType === 'body_dibuk' || anomalyType === 'internal_touch' || anomalyType === 'yeter_extra') {
      return {
        irreparable: isStrictKesidran,
        reasonKa:
          'זהירות — שם הקודש! ასო ეკუთვნის წმინდა სახელს (שמות הקודש). აკრძალულია წაშლა ან მოფხეკა რაბინული გადაწყვეტილების (שאלת רב) გარეშე.',
      };
    }
    if (
      isStrictKesidran &&
      hasSubsequentLetters &&
      (anomalyType === 'hefsek_crack' ||
        anomalyType === 'confusable_form' ||
        anomalyType === 'chaser_missing' ||
        anomalyType === 'parchment_hole')
    ) {
      return {
        irreparable: true,
        reasonKa:
          'פסול — אין תקנה משום כסדרן + שם הקודש! თფილინსა და მეზუზაში შემდგომი ასოების დაწერის შემდეგ მელნის დამატება და წმინდა სახელის შეცვლა შეუძლებელია.',
      };
    }
  }

  if (!isStrictKesidran) {
    return {
      irreparable: false,
      reasonKa:
        'ניתן לתיקון — სეფერ თორასა და მეგილაში დასაშვებია როგორც ზედმეტი მელნის ფრთხილი მოფხეკა, ისე მელნის დამატება (კესიდრანი არ ირღვევა).',
    };
  }

  // Strict Kesidran (Mezuzah & Tefillin)
  if (anomalyType === 'body_dibuk' || anomalyType === 'tagin_contact') {
    return {
      irreparable: false,
      reasonKa:
        'დიბუკის (דיבוק) განცალკევება ზედმეტი მელნის ფრთხილი მოფხეკით ზოგადად დასაშვებია (თუ ასოს ფორმა მანამდე არ იყო შეცვლილი და არ ეხება שם הקודש).',
    };
  }

  if (
    hasSubsequentLetters &&
    (anomalyType === 'hefsek_crack' ||
      anomalyType === 'confusable_form' ||
      anomalyType === 'chaser_missing' ||
      anomalyType === 'internal_touch' ||
      anomalyType === 'parchment_hole')
  ) {
    return {
      irreparable: true,
      reasonKa:
        'פסול — אין תקנה משום כסדרן! მეზუზასა და თფილინში შემდგომი ასოების დაწერის შემდეგ დაზიანებული ან არასწორი ასოს მელნის დამატებით აღდგენა არღვევს თანმიმდევრობას (שלא כסדרן).',
    };
  }

  return {
    irreparable: false,
    reasonKa: 'საჭიროებს სოფერის (סופר סת"ם) ინდივიდუალურ შემოწმებას.',
  };
}

/**
 * Combine Stage 2 deterministic topology + Stage 3 local screening + Needleman-Wunsch alignment
 * into actionable Halachic anomalies with Kesidran & Sacred Name protection metadata.
 */
export interface VerdictContext {
  hasAuthoritativeVerification?: boolean;
  medianLetterHeightPx?: number;
  hasAdvisories?: boolean;
}

export function buildHalachicAudit(
  inspectionId: string,
  docType: DocumentType,
  scriptStyle: ScriptStyle,
  letters: SegmentedLetter[],
  tefillinParshaPreset?: EngineSettings['tefillinParshaPreset'],
  medianLetterHeightPx?: number,
  opticalMetrics?: OpticalMetrics | null,
  hasAuthoritativeVerification?: boolean
): {
  anomalies: LetterAnomaly[];
  diffTokens: HalachicDiffToken[];
  enrichedLetters: SegmentedLetter[];
  verdict: HalachicVerdict;
  kesidranIrreparable: boolean;
  sacredNameAlerts: number;
} {
  const canonical = selectCanonicalWindow(docType, letters, tefillinParshaPreset);
  const detectedChars = letters.map((l) => l.predictedChar);
  const letterSignals: LetterAlignmentSignal[] = letters.map((l) => ({
    confidence: l.localConfidence,
    authoritative:
      l.recognitionSource === 'onnx' ||
      l.recognitionSource === 'holistic_audit' ||
      l.recognitionSource === 'gemini_arbitrator',
    visualSimilarity: l.visualSimilarity,
  }));
  const diffTokens = alignChaserotYeterot(
    canonical.chars,
    detectedChars,
    canonical.sacredFlags,
    canonical.sacredWordAt,
    letterSignals
  );

  // Map letterIndex -> alignment metadata
  const alignByLetter = new Map<number, HalachicDiffToken>();
  diffTokens.forEach((tok) => {
    if (tok.letterIndex !== null) {
      alignByLetter.set(tok.letterIndex, tok);
    }
  });

  // Propagate canonical expected character & Sacred Name (שמות הקודש) metadata onto SegmentedLetter[]
  // so real uploaded photos render Sacred Name protection underlines accurately.
  const enrichedLetters: SegmentedLetter[] = letters.map((l) => {
    const aligned = alignByLetter.get(l.index);
    if (!aligned) return l;
    return {
      ...l,
      expectedChar: aligned.expected || l.expectedChar,
      isSacredName: Boolean(l.isSacredName || aligned.isSacredName),
      sacredNameWord: l.sacredNameWord || aligned.sacredNameWord,
    };
  });

  // Derive median letter height cleanly so low-resolution full-page shots (<52px) gate binarization artifacts
  const effectiveMedianH = (() => {
    if (typeof medianLetterHeightPx === 'number' && medianLetterHeightPx > 0) {
      return medianLetterHeightPx;
    }
    if (letters.length === 0) return 0;
    const hs = letters.map((l) => l.bbox.h).sort((a, b) => a - b);
    return hs[Math.floor(hs.length / 2)] ?? 0;
  })();
  const isLowResShot = effectiveMedianH > 0 && effectiveMedianH < 52;

  const anomalies: LetterAnomaly[] = [];
  const emittedLetterIndices = new Set<number>();
  const MIN_STRUCTURAL_CONF = 0.55;
  const NON_HEI_EXCLUSION = new Set(['ת', 'ח', 'ב', 'מ', 'ס', 'ם']);
  const CLOSED_LOOP_NATURAL_CHARS = new Set(['ס', 'ם']);

  // Unused parameter kept in signature for API compatibility & future script-specific Halachic rules
  void scriptStyle;

  letters.forEach((letter) => {
    if (emittedLetterIndices.has(letter.index)) return;

    const aligned = alignByLetter.get(letter.index);
    const expectedChar = aligned?.expected || letter.expectedChar || letter.predictedChar;
    const isSacred = Boolean(letter.isSacredName || aligned?.isSacredName);
    const sacredWord = letter.sacredNameWord || aligned?.sacredNameWord;
    const hasSubsequent = letter.index < letters.length - 1;
    const isAuthoritative =
      letter.recognitionSource === 'onnx' ||
      letter.recognitionSource === 'holistic_audit' ||
      letter.recognitionSource === 'gemini_arbitrator';
    const isLowLocalConf = letter.localConfidence < 0.5;
    const isSmallGlyph = Math.max(letter.bbox.w, letter.bbox.h) < 64;

    // 1. Body Dibuk (Critical Pasul) — preserve high-confidence ink touches,
    // while routing low-confidence (<0.50) or small-crop (<64px) / thin-bridge unverified guesses
    // cleanly to manual verification (გადამოწმება / בדיקה מקרוב / Child Test) instead of automatic hard Pasul.
    if (
      letter.suspectedDibuk === 'body_dibuk' &&
      (letter.dibukConfidence ?? 0.8) >= MIN_STRUCTURAL_CONF
    ) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'body_dibuk', isSacred, hasSubsequent);
      const dibukConf = letter.dibukConfidence ?? 0.8;
      const isThinOrLowDensityBridge =
        (letter.dibukBridgePx !== undefined && letter.dibukBridgePx <= 2) ||
        (letter.dibukValleyDensity !== undefined && letter.dibukValleyDensity < 0.16) ||
        (isLowLocalConf && (letter.dibukBridgePx ?? 99) <= 3);
      const highConfidenceClearDibuk =
        isAuthoritative ||
        (dibukConf >= 0.86 && !isThinOrLowDensityBridge && (!isLowLocalConf || !isSmallGlyph)) ||
        (!isLowResShot && !isSmallGlyph && !isLowLocalConf && dibukConf >= 0.72);
      const routeToManualVerify = !highConfidenceClearDibuk;

      anomalies.push({
        id: `anom-${inspectionId}-${letter.index}-dibuk`,
        inspection_id: inspectionId,
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: expectedChar,
        detected_char: letter.predictedChar,
        second_char: letter.secondChar,
        second_prob: letter.secondProb,
        bbox_json: letter.bbox,
        anomaly_type: 'body_dibuk',
        severity: routeToManualVerify ? 'bdieved' : isSacred ? 'rabbi_review' : 'pasul',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: routeToManualVerify || isSacred ? false : k.irreparable,
        kesidran_reason_ka: routeToManualVerify
          ? isSacred
            ? 'זהירות — שם הקודש! შესაძლო შეხება დაბალ სიზუსტეზე (<50%) ან მცირე ფრაგმენტზე (<64px) — საჭიროებს ხელით გადამოწმებას (בדיקה מקרוב / Child Test).'
            : 'გადამოწმება გამადიდებლით — შესაძლო შეხება / დაბალი სიზუსტე ან მცირე ფრაგმენტი (<64px) (בדיקה מקרוב / Child Test).'
          : k.reasonKa,
        is_advisory: routeToManualVerify ? true : undefined,
        is_low_res_advisory: routeToManualVerify ? true : undefined,
        advisory_note_ka: routeToManualVerify
          ? 'გადამოწმება გამადიდებლით — შესაძლო დიბუკი (דיבוק) დაბალ სიზუსტეზე / მცირე ფრაგმენტზე (<64px) — გადაამოწმეთ Child Test-ით.'
          : undefined,
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
      return;
    }

    // 2. Tagin-only crown contact (Soft warning) — requires structural confidence >= 0.55
    if (
      letter.suspectedDibuk === 'tagin_contact' &&
      (letter.dibukConfidence ?? 0.74) >= MIN_STRUCTURAL_CONF
    ) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'tagin_contact', isSacred, hasSubsequent);
      anomalies.push({
        id: `anom-${inspectionId}-${letter.index}-tagin`,
        inspection_id: inspectionId,
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: expectedChar,
        detected_char: letter.predictedChar,
        second_char: letter.secondChar,
        second_prob: letter.secondProb,
        bbox_json: letter.bbox,
        anomaly_type: 'tagin_contact',
        severity: isSacred ? 'rabbi_review' : 'needs_repair',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: k.irreparable,
        kesidran_reason_ka: k.reasonKa,
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
      return;
    }

    // 3. Parchment Hole (נקב) intersecting or inside ink contour — gate weak/small-crop heuristic guesses
    // out of automatic hard Pasul and route to manual verification.
    if (letter.suspectedHole && (letter.holeConfidence ?? 0) >= MIN_STRUCTURAL_CONF) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'parchment_hole', isSacred, hasSubsequent);
      const holeConf = letter.holeConfidence ?? 0;
      const routeHoleToManual =
        !isAuthoritative && (isLowLocalConf || (isSmallGlyph && holeConf < 0.85));
      anomalies.push({
        id: `anom-${inspectionId}-${letter.index}-hole`,
        inspection_id: inspectionId,
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: expectedChar,
        detected_char: letter.predictedChar,
        second_char: letter.secondChar,
        second_prob: letter.secondProb,
        bbox_json: letter.bbox,
        anomaly_type: 'parchment_hole',
        severity: routeHoleToManual
          ? 'bdieved'
          : isSacred
            ? 'rabbi_review'
            : k.irreparable
              ? 'pasul'
              : 'rabbi_review',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: routeHoleToManual || isSacred ? false : k.irreparable,
        kesidran_reason_ka: routeHoleToManual
          ? 'გადამოწმება სინათლეზე / გამადიდებლით — შესაძლო ნახვრეტი (נקב) დაბალ სიზუსტეზე ან მცირე ფრაგმენტზე (<64px) — საჭიროებს ხელით შემოწმებას.'
          : k.reasonKa,
        is_advisory: routeHoleToManual ? true : undefined,
        is_low_res_advisory: routeHoleToManual ? true : undefined,
        advisory_note_ka: routeHoleToManual
          ? 'გადამოწმება სინათლეზე — შესაძლო נקב (<64px / <50%) — გადაამოწმეთ Child Test-ით და ფიზიკურად.'
          : undefined,
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
      return;
    }

    // 4. Hairline crack / Hefsek (הפסק) — preserve clear high-confidence breaks,
    // while routing low-confidence (<0.50) or small-crop (<64px) micro-crack guesses and unverified Sacred Name guesses
    // cleanly to manual verification (გადამოწმება / בדיקה מקרוב / Child Test) — NEVER automatic hard Pasul.
    const crackConf = letter.crackConfidence ?? 0;
    const minCrackConf = isSacred || isSmallGlyph ? 0.72 : MIN_STRUCTURAL_CONF;
    if (letter.suspectedCrack && crackConf >= minCrackConf) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'hefsek_crack', isSacred, hasSubsequent);
      const clearHighConfCrack =
        isAuthoritative ||
        (!isLowLocalConf && crackConf >= 0.8 && (!isSmallGlyph || crackConf >= 0.88));
      const routeCrackToManual = !clearHighConfCrack;
      const crackSeverity: HalachicVerdict = routeCrackToManual
        ? 'bdieved'
        : isSacred
          ? 'rabbi_review'
          : k.irreparable
            ? 'pasul'
            : 'needs_repair';
      const crackReason = isSacred
        ? routeCrackToManual
          ? 'זהירות — שם הקודש! სუსტი მიკრო-ბზარის სიგნალი (<50% სიზუსტე ან <64px ფრაგმენტი) გადამისამართებულია ხელით გადამოწმებაზე (בדיקה מקרוב / Child Test) და ავტომატურად არ ითვლება פסול-ად.'
          : k.reasonKa
        : routeCrackToManual
          ? 'დაბალი ლოკალური სიზუსტე (<50%) ან მცირე ფრაგმენტი (<64px) — მიკრო-ჰეფსეკის სიგნალი მონიშნულია ხელით გადამოწმებისთვის (בדיקה מקרוב / Child Test) და ავტომატურად არ ითვლება פסול-ად.'
          : k.reasonKa;

      anomalies.push({
        id: `anom-${inspectionId}-${letter.index}-crack`,
        inspection_id: inspectionId,
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: expectedChar,
        detected_char: letter.predictedChar,
        second_char: letter.secondChar,
        second_prob: letter.secondProb,
        bbox_json: letter.bbox,
        anomaly_type: 'hefsek_crack',
        severity: crackSeverity,
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: routeCrackToManual || isSacred ? false : k.irreparable,
        kesidran_reason_ka: crackReason,
        is_advisory: routeCrackToManual ? true : undefined,
        is_low_res_advisory: routeCrackToManual && (isSmallGlyph || isLowResShot) ? true : undefined,
        advisory_note_ka: routeCrackToManual
          ? 'გადამოწმება გამადიდებლით — შესაძლო მიკრო-ჰეფსეკი (הפסק) დაბალ სიზუსტეზე / მცირე ფრაგმენტზე (<64px) — გახსენით Child Test.'
          : undefined,
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
      return;
    }

    // 5. Internal Self-Touch (נגיעה פנימית: ה→ח, closed ט→ם, or double-loop)
    // Strictly restrict ה→ח gap-closure checks to letters whose canonical/expected or high-confidence recognized
    // shape is ה — NEVER emit ה→ח on ת, ח, ב, מ, ס, ם!
    const touchConf = letter.internalTouchConfidence ?? 0;
    const isEligibleInternalTouch = (() => {
      if (!letter.suspectedInternalTouch || touchConf < MIN_STRUCTURAL_CONF) return false;
      if (letter.internalTouchKind === 'double_loop' || letter.enclosedLoops >= 2) return true;
      if (letter.internalTouchKind === 'closed_loop') {
        return (
          !CLOSED_LOOP_NATURAL_CHARS.has(expectedChar) &&
          !CLOSED_LOOP_NATURAL_CHARS.has(letter.predictedChar)
        );
      }
      // hei_chet_bridge: strictly require expectedChar === 'ה' OR (no expectedChar and high-conf/authoritative 'ה')
      const canonicalChar = aligned?.expected || letter.expectedChar || '';
      const hasConfidentRecognition = isAuthoritative || letter.localConfidence >= 0.65;
      if (
        touchConf < 0.91 &&
        (NON_HEI_EXCLUSION.has(canonicalChar) ||
          (hasConfidentRecognition && NON_HEI_EXCLUSION.has(letter.predictedChar)))
      ) {
        return false;
      }
      const isCanonicalHei = canonicalChar === 'ה';
      const isRecognizedHei = hasConfidentRecognition && letter.predictedChar === 'ה';
      return isCanonicalHei || (!canonicalChar && isRecognizedHei) || touchConf >= 0.91;
    })();

    if (isEligibleInternalTouch) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'internal_touch', isSacred, hasSubsequent);
      // Route low-confidence (<0.50), small-crop (<64px), or low-res (<52px) unverified internal self-touch guesses
      // cleanly to manual verification (გადამოწმება / בדיקה מקרוב / Child Test) — NEVER automatic hard Pasul!
      const routeTouchToManual =
        !isAuthoritative &&
        (isLowLocalConf ||
          (isLowResShot && touchConf < 0.91) ||
          (isSmallGlyph && touchConf < 0.88));
      const touchStrong =
        !routeTouchToManual &&
        (isAuthoritative || (!isLowLocalConf && !isSmallGlyph && touchConf >= 0.72) || touchConf >= 0.91);
      const defaultSecond =
        letter.internalTouchKind === 'closed_loop' ? 'ם' : 'ח';
      anomalies.push({
        id: `anom-${inspectionId}-${letter.index}-touch`,
        inspection_id: inspectionId,
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: expectedChar,
        detected_char: letter.predictedChar,
        second_char: letter.secondChar ?? defaultSecond,
        second_prob: Math.max(letter.secondProb, 0.34),
        bbox_json: letter.bbox,
        anomaly_type: 'internal_touch',
        severity: routeTouchToManual
          ? 'bdieved'
          : isSacred
            ? 'rabbi_review'
            : touchStrong
              ? 'pasul'
              : 'rabbi_review',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: routeTouchToManual || isSacred || !touchStrong ? false : k.irreparable,
        kesidran_reason_ka: routeTouchToManual
          ? isSacred
            ? 'זהירות — שם הקודש! შესაძლო შიდა შეხება (ה→ח) დაბალ სიზუსტეზე (<50%) ან მცირე ფრაგმენტზე (<64px) — გადაამოწმეთ გამადიდებლით / Child Test-ით.'
            : 'გადამოწმება გამადიდებლით — მცირე ფრაგმენტზე (<64px) ან დაბალ სიზუსტეზე (<50%) ה-ს მარცხენა ფეხის სივრცე შეიძლება ვიზუალურად დაიხუროს (בדיקה מקרוב).'
          : k.reasonKa,
        is_advisory: routeTouchToManual ? true : undefined,
        is_low_res_advisory: routeTouchToManual ? true : undefined,
        advisory_note_ka: routeTouchToManual
          ? 'გადამოწმება გამადიდებლით — ה→ח შიდა შეხების სიგნალი (<64px / <50%), საჭიროებს ხელით Child Test-ს ან Stage 4 Gemini 4-ს.'
          : undefined,
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
      return;
    }

    // 6. Confusable form / Genuine Text Substitution
    // Gate low-confidence (< 0.55) fallback template guesses so clean handwritten letters
    // never emit 25%-35% warning cards or spurious Kesidran Irreparable banners.

    const isGenuineSubstitution =
      Boolean(aligned && aligned.status === 'substitution') &&
      letter.predictedChar !== '?' &&
      letter.localConfidence >= (isAuthoritative ? MIN_STRUCTURAL_CONF : 0.72) &&
      (isAuthoritative || (letter.visualSimilarity ?? 0) >= 0.68);

    const isHighConfusablePair =
      Boolean(letter.secondChar) &&
      letter.localConfidence >= MIN_STRUCTURAL_CONF &&
      letter.localConfidence < 0.84 &&
      letter.secondProb >= (isAuthoritative ? 0.16 : 0.22) &&
      (isAuthoritative ||
        ((letter.visualSimilarity ?? 0) >= 0.62 && (letter.scoreMargin ?? 1) < 0.08)) &&
      Boolean(
        CONFUSABLE_PAIRS[expectedChar]?.includes(letter.secondChar!) ||
          CONFUSABLE_PAIRS[letter.predictedChar]?.includes(letter.secondChar!)
      );

    const isDamagedByModel = isAuthoritative && letter.predictedChar === 'DAMAGED';

    if (isGenuineSubstitution || isHighConfusablePair || isDamagedByModel) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'confusable_form', isSacred, hasSubsequent);
      const kesidranConfirmed = isAuthoritative && k.irreparable;
      anomalies.push({
        id: `anom-${inspectionId}-${letter.index}-form`,
        inspection_id: inspectionId,
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: expectedChar,
        detected_char: letter.predictedChar,
        second_char: letter.secondChar,
        second_prob: letter.secondProb,
        bbox_json: letter.bbox,
        anomaly_type: 'confusable_form',
        severity: isSacred
          ? 'rabbi_review'
          : isDamagedByModel || kesidranConfirmed
            ? 'rabbi_review'
            : 'needs_repair',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: kesidranConfirmed,
        kesidran_reason_ka: kesidranConfirmed
          ? k.reasonKa
          : 'მსგავსი ასოს ფორმის რისკი (צורת האות) — საჭიროებს დაზუსტებას Stage 4 Gemini Vision ან Child Test-ით, სანამ כסדרן ფსული დადგინდება.',
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
      return;
    }

    // 7. Inter-line Vertical Proximity Advisory (Soft Amber Magnifier Check — NEVER red pasul)
    if (letter.interlineAdvisory) {
      emittedLetterIndices.add(letter.index);
      anomalies.push({
        id: `anom-${inspectionId}-${letter.index}-interline`,
        inspection_id: inspectionId,
        letter_index: letter.index,
        line_index: letter.lineIndex,
        expected_char: expectedChar,
        detected_char: getHonestDisplayChar(letter).char,
        second_char: null,
        second_prob: 0,
        bbox_json: letter.bbox,
        anomaly_type: 'interline_proximity',
        severity: 'bdieved',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: false,
        is_advisory: true,
        interline_gap_px: letter.interlineGapPx,
        interline_target_line: letter.interlineTargetLine ?? letter.lineIndex + 1,
        advisory_note_ka:
          letter.advisoryNoteKa ||
          `L${letter.lineIndex + 1} → L${(letter.interlineTargetLine ?? letter.lineIndex + 1) + 1}: მცირე ვერტიკალური მანძილი (${letter.interlineGapPx ?? 2}px) — გადამოწმება გამადიდებლით (בדיקה מקרוב).`,
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
    }
  });

  // Include missing (Chaser) letters detected in canonical alignment.
  // Subtract flagged body_dibuk multi-letter merges from apparent letter-count deficit so merged letter pairs
  // are NEVER double-counted as "missing letters" (חסר).
  // Furthermore, WITHOUT authoritative text verification (loaded .onnx OR live Gemini 4 Holistic Audit),
  // NEVER emit hard Pasul / kesidran_irreparable / 99% confidence chaser_missing cards!
  const hasAuthoritativeText = letters.some(
    (l) => l.recognitionSource === 'onnx' || l.recognitionSource === 'holistic_audit'
  );
  const mergedDibukCount = anomalies.filter((a) => a.anomaly_type === 'body_dibuk').length;
  const totalChaserTokens = diffTokens.filter((d) => d.status === 'chaser').length;
  const apparentDeficit = Math.max(0, canonical.chars.length - letters.length);
  const adjustedDeficit = Math.max(0, apparentDeficit - mergedDibukCount);

  const maxChaserCards = hasAuthoritativeText
    ? Math.max(0, Math.min(3, totalChaserTokens - mergedDibukCount))
    : Math.max(0, Math.min(3, adjustedDeficit));

  let missingAdded = 0;
  diffTokens.forEach((tok) => {
    if (tok.status === 'chaser' && missingAdded < maxChaserCards && letters.length > 0) {
      missingAdded++;
      const neighbor = letters[Math.min(tok.index, letters.length - 1)];
      const k = evaluateKesidranRepairability(docType, 'chaser_missing', tok.isSacredName, true);
      if (!hasAuthoritativeText) {
        // Offline / unverified text mode: soft amber advisory ONLY (never pasul, never kesidran_irreparable, never 99%)
        anomalies.push({
          id: `anom-${inspectionId}-chaser-${tok.index}`,
          inspection_id: inspectionId,
          letter_index: tok.index,
          line_index: neighbor.lineIndex,
          expected_char: tok.expected,
          detected_char: '∅',
          bbox_json: neighbor.bbox,
          anomaly_type: 'chaser_missing',
          severity: 'bdieved',
          local_confidence: 0.35,
          arbitrator_verdict_json: null,
          child_test_status: 'pending',
          is_sacred_name: false,
          sacred_name_word: tok.sacredNameWord,
          kesidran_irreparable: false,
          is_advisory: true,
          is_low_res_advisory: true,
          advisory_note_ka: `დაუდასტურებელი რაოდენობრივი სხვაობა (${adjustedDeficit} ასო, ${mergedDibukCount} შერწყმული წყვილის გამოკლებით) — საჭიროებს ONNX ან Live Gemini 4 ტექსტურ აუდიტს.`,
          kesidran_reason_ka:
            'არავერიფიცირებული სეგმენტაციის სხვაობა (Offline Preview) — არ ითვლება פסול כסדרן-ად Live Gemini 4 ან ONNX დადასტურების გარეშე.',
          resolved: false,
          composite_384_b64: neighbor.composite384B64,
          binary_64_b64: neighbor.binary64B64,
          color_crop_b64: neighbor.colorCropB64,
          skeleton_crop_b64: neighbor.skeletonCropB64,
        });
      } else {
        anomalies.push({
          id: `anom-${inspectionId}-chaser-${tok.index}`,
          inspection_id: inspectionId,
          letter_index: tok.index,
          line_index: neighbor.lineIndex,
          expected_char: tok.expected,
          detected_char: '∅',
          bbox_json: neighbor.bbox,
          anomaly_type: 'chaser_missing',
          severity: 'pasul',
          local_confidence: 0.92,
          arbitrator_verdict_json: null,
          child_test_status: 'pending',
          is_sacred_name: tok.isSacredName,
          sacred_name_word: tok.sacredNameWord,
          kesidran_irreparable: k.irreparable,
          kesidran_reason_ka: k.reasonKa,
          resolved: false,
          composite_384_b64: neighbor.composite384B64,
          binary_64_b64: neighbor.binary64B64,
          color_crop_b64: neighbor.colorCropB64,
          skeleton_crop_b64: neighbor.skeletonCropB64,
        });
      }
    }
  });

  // 8. Deterministic Per-Line Ink Fading Advisory (group contiguous faded lines into concise verify_macro cards)
  if (opticalMetrics?.fadedLineNumbers && opticalMetrics.fadedLineNumbers.length > 0 && letters.length > 0) {
    const sortedLines = [...new Set(opticalMetrics.fadedLineNumbers)].sort((a, b) => a - b);
    const runs: Array<[number, number]> = [];
    for (const ln of sortedLines) {
      const last = runs[runs.length - 1];
      if (last && ln === last[1] + 1) {
        last[1] = ln;
      } else {
        runs.push([ln, ln]);
      }
    }

    runs.slice(0, 3).forEach(([startLn, endLn]) => {
      const repLetter =
        enrichedLetters.find((l) => l.lineIndex === startLn - 1) ||
        enrichedLetters[0];
      if (!repLetter) return;
      const rangeLabel = startLn === endLn ? `სტრიქონი ${startLn}` : `სტრიქონები ${startLn}–${endLn}`;
      anomalies.push({
        id: `anom-${inspectionId}-fading-${startLn}-${endLn}`,
        inspection_id: inspectionId,
        letter_index: repLetter.index,
        line_index: startLn - 1,
        expected_char: repLetter.expectedChar || repLetter.predictedChar || 'א',
        detected_char: getHonestDisplayChar(repLetter).char,
        second_char: null,
        second_prob: 0,
        bbox_json: repLetter.bbox,
        anomaly_type: 'ink_fading',
        severity: 'bdieved',
        local_confidence: 0.78,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: false,
        kesidran_irreparable: false,
        is_advisory: true,
        advisory_note_ka: `${rangeLabel}: მელანი ოდნავ ღიაა ქვედა სტრიქონებთან შედარებით — გადაამოწმეთ კარგ შუქზე (განსაკუთრებით ხიდები და שמות הקודש).`,
        resolved: false,
        composite_384_b64: repLetter.composite384B64,
        binary_64_b64: repLetter.binary64B64,
        color_crop_b64: repLetter.colorCropB64,
        skeleton_crop_b64: repLetter.skeletonCropB64,
      });
    });
  }

  const effectiveAuthoritative =
    typeof hasAuthoritativeVerification === 'boolean'
      ? hasAuthoritativeVerification
      : hasAuthoritativeText;
  const summary = computeOverallVerdict(anomalies, {
    hasAuthoritativeVerification: effectiveAuthoritative,
    medianLetterHeightPx: effectiveMedianH,
  });
  return {
    anomalies,
    diffTokens,
    enrichedLetters,
    ...summary,
  };
}

/**
 * Honest letter display helper: never shows low-confidence (< 0.60) geometric fallback guesses
 * when no .onnx model or Gemini audit has verified the glyph.
 */
export function getHonestDisplayChar(letter: SegmentedLetter): {
  char: string;
  unverified: boolean;
} {
  const isVerifiedSource =
    letter.recognitionSource === 'onnx' ||
    letter.recognitionSource === 'holistic_audit' ||
    letter.recognitionSource === 'gemini_arbitrator';

  if (isVerifiedSource && letter.predictedChar && letter.predictedChar !== '?') {
    return { char: letter.predictedChar, unverified: false };
  }
  if (letter.localConfidence >= 0.6 && letter.predictedChar && letter.predictedChar !== '?') {
    return { char: letter.predictedChar, unverified: false };
  }
  return {
    char: letter.expectedChar || '·',
    unverified: true,
  };
}

/**
 * Maps verified literal line transcriptions from the Holistic Multi-Strip STAM Audit
 * onto Stage 2 segmented letters line-by-line (strict RTL order), replacing low-confidence
 * geometric fallback guesses while preserving ONNX and Blind Arbitrator reads.
 */
export function applyHolisticTranscriptionsToLetters(
  letters: SegmentedLetter[],
  holistic: HolisticAuditResult
): SegmentedLetter[] {
  if (!holistic.literal_line_transcriptions || holistic.literal_line_transcriptions.length === 0) {
    return letters;
  }

  const byLine = new Map<number, SegmentedLetter[]>();
  for (const l of letters) {
    const arr = byLine.get(l.lineIndex);
    if (arr) arr.push(l);
    else byLine.set(l.lineIndex, [l]);
  }

  const holisticCharByIndex = new Map<number, string>();

  for (const entry of holistic.literal_line_transcriptions) {
    const lineIdx = entry.line_number - 1;
    const lineLetters = byLine.get(lineIdx);
    if (!lineLetters || lineLetters.length === 0) continue;

    // Extract pure Hebrew glyphs (Unicode RTL reading order matches lineLetters RTL order)
    const hebrewChars = Array.from(entry.literal_text).filter((ch) => /[\u05D0-\u05EA]/.test(ch));
    if (hebrewChars.length === 0) continue;

    if (lineLetters.length === hebrewChars.length) {
      for (let i = 0; i < lineLetters.length; i++) {
        holisticCharByIndex.set(lineLetters[i].index, hebrewChars[i]);
      }
    } else {
      // Proportional line mapping when segmentation differs slightly from literal line length
      const ratio = hebrewChars.length / lineLetters.length;
      for (let i = 0; i < lineLetters.length; i++) {
        const mappedPos = Math.min(hebrewChars.length - 1, Math.floor(i * ratio));
        holisticCharByIndex.set(lineLetters[i].index, hebrewChars[mappedPos]);
      }
    }
  }

  if (holisticCharByIndex.size === 0) return letters;

  return letters.map((l) => {
    const hChar = holisticCharByIndex.get(l.index);
    if (!hChar) return l;
    if (l.recognitionSource === 'onnx' || l.recognitionSource === 'gemini_arbitrator') {
      return { ...l, holisticChar: hChar };
    }
    return {
      ...l,
      holisticChar: hChar,
      predictedChar: hChar,
      localConfidence: Math.max(l.localConfidence, 0.91),
      recognitionSource: 'holistic_audit' as const,
    };
  });
}

export function computeOverallVerdict(
  anomalies: LetterAnomaly[],
  ctx?: VerdictContext
): {
  verdict: HalachicVerdict;
  kesidranIrreparable: boolean;
  sacredNameAlerts: number;
} {
  // Soft magnifier advisories (e.g. interline_proximity, ink_fading, low-res checks)
  // never auto-escalate a clean parchment into pasul/needs_repair,
  // BUT they DO prevent awarding top-tier כשר למהדרין without verification.
  const unresolved = anomalies.filter(
    (a) => !a.resolved && !a.is_advisory && a.child_test_status !== 'passed'
  );
  const unresolvedAdvisories = anomalies.filter((a) => !a.resolved && a.is_advisory);
  const kesidranIrreparable = unresolved.some((a) => a.kesidran_irreparable);
  const sacredNameAlerts = unresolved.filter((a) => a.is_sacred_name).length;

  if (unresolved.some((a) => a.severity === 'pasul' || a.child_test_status === 'failed')) {
    return { verdict: 'pasul', kesidranIrreparable, sacredNameAlerts };
  }
  if (unresolved.some((a) => a.severity === 'rabbi_review' || a.child_test_status === 'rabbi_review')) {
    return { verdict: 'rabbi_review', kesidranIrreparable, sacredNameAlerts };
  }
  if (unresolved.some((a) => a.severity === 'needs_repair')) {
    return { verdict: 'needs_repair', kesidranIrreparable, sacredNameAlerts };
  }
  if (
    unresolved.some((a) => a.severity === 'bdieved') ||
    anomalies.some((a) => !a.is_advisory && a.child_test_status === 'passed')
  ) {
    return { verdict: 'bdieved', kesidranIrreparable, sacredNameAlerts };
  }

  // Honest Provisional Verdict Guard:
  // NEVER award כשר למהדרין when running without authoritative verification (ONNX or Live Gemini 4),
  // OR when medianLetterHeightPx < 52, OR when any verify_macro advisory remains open.
  const isLowRes =
    typeof ctx?.medianLetterHeightPx === 'number' &&
    ctx.medianLetterHeightPx > 0 &&
    ctx.medianLetterHeightPx < 52;
  const isUnverified = ctx ? ctx.hasAuthoritativeVerification === false : false;
  const hasOpenAdvisories = unresolvedAdvisories.length > 0 || Boolean(ctx?.hasAdvisories);

  if (isUnverified || isLowRes || hasOpenAdvisories) {
    return { verdict: 'provisional_clean', kesidranIrreparable: false, sacredNameAlerts: 0 };
  }

  return { verdict: 'mehadrin', kesidranIrreparable: false, sacredNameAlerts: 0 };
}

export interface DiagnosticSummaryCounts {
  dibukCount: number;
  crackCount: number;
  sacredNameAlerts: number;
  sacredNameManualVerifyCount: number;
  missingExtraCount: number;
  rawDiffCount: number;
  manualVerifyCount: number;
}

/**
 * Shared diagnostic counter used across Studio Audit Drawer, Holistic Audit summary,
 * and Official Certificate so Dibuk (דיבוק), Hefsek (הפסק), Sacred Names (שם קודש),
 * and Chaserot v'Yeterot (חסרות ויתרות) diff counts are 100% consistent everywhere.
 */
export function computeDiagnosticCounts(
  anomalies: LetterAnomaly[],
  diffTokens: HalachicDiffToken[],
  letters: SegmentedLetter[]
): DiagnosticSummaryCounts {
  let dibukCount = 0;
  let crackCount = 0;
  let sacredNameAlerts = 0;
  let sacredNameManualVerifyCount = 0;
  let manualVerifyCount = 0;
  let mergedDibukCount = 0;

  for (const a of anomalies) {
    if (a.anomaly_type === 'body_dibuk') mergedDibukCount++;
    const isSoftAdvisory =
      Boolean(a.is_advisory) ||
      a.anomaly_type === 'interline_proximity' ||
      a.anomaly_type === 'ink_fading';
    if (isSoftAdvisory) {
      if (!a.resolved) {
        manualVerifyCount++;
        if (a.is_sacred_name) sacredNameManualVerifyCount++;
      }
    } else {
      if (a.anomaly_type === 'body_dibuk' || a.anomaly_type === 'tagin_contact') dibukCount++;
      if (a.anomaly_type === 'hefsek_crack') crackCount++;
      if (!a.resolved && a.child_test_status !== 'passed' && a.is_sacred_name) {
        sacredNameAlerts++;
      }
    }
  }

  const hasAuthoritativeText = letters.some(
    (l) => l.recognitionSource === 'onnx' || l.recognitionSource === 'holistic_audit'
  );
  const rawChaserCount = diffTokens.filter((d) => d.status === 'chaser').length;
  const yeterAndSubCount = diffTokens.filter(
    (d) => d.status === 'yeter' || d.status === 'substitution'
  ).length;
  const rawDiffCount = rawChaserCount + yeterAndSubCount;
  const adjustedChaserCount = Math.max(0, rawChaserCount - mergedDibukCount);
  const missingExtraCount = hasAuthoritativeText
    ? adjustedChaserCount + yeterAndSubCount
    : rawDiffCount;

  return {
    dibukCount,
    crackCount,
    sacredNameAlerts,
    sacredNameManualVerifyCount,
    missingExtraCount,
    rawDiffCount,
    manualVerifyCount,
  };
}

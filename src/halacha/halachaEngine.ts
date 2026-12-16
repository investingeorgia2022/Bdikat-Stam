import type {
  AnomalyType,
  DocumentType,
  EngineSettings,
  HalachicDiffToken,
  HalachicVerdict,
  LetterAnomaly,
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

  const updatedAnomalies = anomalies.map((a) => {
    if (a.anomaly_type === 'chaser_missing') return a;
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
    let kesidranIrreparable = a.kesidran_irreparable;
    let kesidranReasonKa = a.kesidran_reason_ka;
    const hasSubsequent = a.letter_index < effectiveLetters.length - 1;

    if (
      arb &&
      ((/[\u05D0-\u05EA]/.test(arb.identified_letter) &&
        nextExpected &&
        arb.identified_letter !== nextExpected &&
        arb.confidence >= 0.72) ||
        arb.halachic_assessment === 'pasul')
    ) {
      severity = isSacred ? 'rabbi_review' : 'pasul';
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
      resolved,
      kesidran_irreparable: kesidranIrreparable,
      kesidran_reason_ka: kesidranReasonKa,
    };
  });

  const missingExtraCount = diffTokens.filter(
    (d) => d.status === 'chaser' || d.status === 'yeter' || d.status === 'substitution'
  ).length;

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
export function buildHalachicAudit(
  inspectionId: string,
  docType: DocumentType,
  scriptStyle: ScriptStyle,
  letters: SegmentedLetter[],
  tefillinParshaPreset?: EngineSettings['tefillinParshaPreset']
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
      l.recognitionSource === 'onnx' || l.recognitionSource === 'gemini_arbitrator',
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

  const anomalies: LetterAnomaly[] = [];
  const emittedLetterIndices = new Set<number>();
  const MIN_STRUCTURAL_CONF = 0.55;
  const HEI_CHET_TOUCH_CHARS = new Set(['ה', 'ח']);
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

    // 1. Body Dibuk (Critical Pasul) — requires structural confidence >= 0.55
    if (
      letter.suspectedDibuk === 'body_dibuk' &&
      (letter.dibukConfidence ?? 0.8) >= MIN_STRUCTURAL_CONF
    ) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'body_dibuk', isSacred, hasSubsequent);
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
        severity: isSacred ? 'rabbi_review' : 'pasul',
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

    // 3. Parchment Hole (נקב) intersecting or inside ink contour — requires structural confidence >= 0.55
    if (letter.suspectedHole && (letter.holeConfidence ?? 0) >= MIN_STRUCTURAL_CONF) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'parchment_hole', isSacred, hasSubsequent);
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
        severity: isSacred ? 'rabbi_review' : k.irreparable ? 'pasul' : 'rabbi_review',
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

    const isAuthoritative =
      letter.recognitionSource === 'onnx' || letter.recognitionSource === 'gemini_arbitrator';
    const isSmallGlyph = Math.max(letter.bbox.w, letter.bbox.h) < 64;
    const isLowLocalConf = letter.localConfidence < 0.5;

    // 4. Hairline crack / Hefsek (הפסק) — stricter confidence on small (<64px) crops & Sacred Names,
    // and never auto-promote low-confidence (< 0.50) heuristic guesses into hard Pasul without ONNX / Stage 4 confirmation
    const crackConf = letter.crackConfidence ?? 0;
    const minCrackConf = isSacred || isSmallGlyph ? 0.74 : MIN_STRUCTURAL_CONF;
    if (letter.suspectedCrack && crackConf >= minCrackConf) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'hefsek_crack', isSacred, hasSubsequent);
      const strongCrackConfirmed =
        isAuthoritative ||
        (!isLowLocalConf && !isSacred && (!isSmallGlyph || crackConf >= 0.88) && crackConf >= 0.8);
      const autoPasulBlocked = !strongCrackConfirmed;
      const crackSeverity: HalachicVerdict = autoPasulBlocked
        ? 'rabbi_review'
        : k.irreparable
          ? 'pasul'
          : isSacred
            ? 'rabbi_review'
            : 'needs_repair';
      const crackReason = isSacred
        ? autoPasulBlocked
          ? 'זהירות — שם הקודש! სავარაუდო მცირე ბზარი/გაყოფა (დაბალი სიზუსტე <50% ან მცირე ფრაგმენტი). საჭიროებს Stage 4 არბიტრის ან რაბინის გადამოწმებას, სანამ ფსული დადგინდება.'
          : k.reasonKa
        : autoPasulBlocked
          ? 'დაბალი ლოკალური სიზუსტე (<50%) ან მცირე ფრაგმენტი (<64px) — მცირე ჰეფსეკის სიგნალი მონიშნულია გადამოწმებისთვის (Stage 4 / Child Test) და ავტომატურად არ ითვლება פסול-ად.'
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
        kesidran_irreparable: autoPasulBlocked ? false : k.irreparable,
        kesidran_reason_ka: crackReason,
        resolved: false,
        composite_384_b64: letter.composite384B64,
        binary_64_b64: letter.binary64B64,
        color_crop_b64: letter.colorCropB64,
        skeleton_crop_b64: letter.skeletonCropB64,
      });
      return;
    }

    // 5. Internal Self-Touch (נגיעה פנימית: ה→ח, closed ט→ם, or double-loop)
    // Strictly gated by structural evidence >= 0.55 AND topological/character eligibility so clean ת/ל never false-flag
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
      // hei_chet_bridge: only fire on letters that actually relate to ה or ח (or strong confirmed demo truth)
      return (
        touchConf >= 0.88 ||
        HEI_CHET_TOUCH_CHARS.has(expectedChar) ||
        HEI_CHET_TOUCH_CHARS.has(letter.predictedChar) ||
        (Boolean(letter.secondChar) && HEI_CHET_TOUCH_CHARS.has(letter.secondChar!))
      );
    })();

    if (isEligibleInternalTouch) {
      emittedLetterIndices.add(letter.index);
      const k = evaluateKesidranRepairability(docType, 'internal_touch', isSacred, hasSubsequent);
      const touchStrong =
        isAuthoritative || (!isLowLocalConf && !isSmallGlyph && touchConf >= 0.72) || touchConf >= 0.88;
      const defaultSecond =
        letter.internalTouchKind === 'closed_loop'
          ? 'ם'
          : expectedChar === 'ח' || letter.predictedChar === 'ח'
            ? 'ה'
            : 'ח';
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
        severity: isSacred ? 'rabbi_review' : touchStrong ? 'pasul' : 'rabbi_review',
        local_confidence: letter.localConfidence,
        arbitrator_verdict_json: null,
        child_test_status: 'pending',
        is_sacred_name: isSacred,
        sacred_name_word: sacredWord,
        kesidran_irreparable: isSacred || !touchStrong ? false : k.irreparable,
        kesidran_reason_ka: k.reasonKa,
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
    }
  });

  // Include missing (Chaser) letters detected in canonical alignment.
  // Without an authoritative ONNX/Gemini model, cap emissions by true letter-count deficit
  // so alignment jitter on full handwritten scrolls never fabricates false Kesidran-Pasul cards.
  const hasAuthoritativeModel = letters.some(
    (l) => l.recognitionSource === 'onnx' || l.recognitionSource === 'gemini_arbitrator'
  );
  const maxChaserCards = hasAuthoritativeModel
    ? 3
    : Math.max(0, Math.min(3, canonical.chars.length - letters.length));

  let missingAdded = 0;
  diffTokens.forEach((tok) => {
    if (tok.status === 'chaser' && missingAdded < maxChaserCards && letters.length > 0) {
      missingAdded++;
      const neighbor = letters[Math.min(tok.index, letters.length - 1)];
      const k = evaluateKesidranRepairability(docType, 'chaser_missing', tok.isSacredName, true);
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
        local_confidence: 0.99,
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
  });

  const summary = computeOverallVerdict(anomalies);
  return {
    anomalies,
    diffTokens,
    enrichedLetters,
    ...summary,
  };
}

export function computeOverallVerdict(anomalies: LetterAnomaly[]): {
  verdict: HalachicVerdict;
  kesidranIrreparable: boolean;
  sacredNameAlerts: number;
} {
  const unresolved = anomalies.filter((a) => !a.resolved && a.child_test_status !== 'passed');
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
  if (unresolved.some((a) => a.severity === 'bdieved') || anomalies.some((a) => a.child_test_status === 'passed')) {
    return { verdict: 'bdieved', kesidranIrreparable, sacredNameAlerts };
  }
  return { verdict: 'mehadrin', kesidranIrreparable: false, sacredNameAlerts: 0 };
}

import type {
  ArbitratorMode,
  ArbitratorModel,
  ArbitratorVerdict,
  DocumentType,
  HolisticAuditResult,
  HolisticCriticalWordCheck,
  HolisticVisualRiskSpot,
  LetterAnomaly,
  OpticalMetrics,
  ScriptStyle,
  SegmentedLetter,
} from '../types/stam';
import { MEZUZAH_22_LINES } from '../halacha/canonicalTexts';
import { measureAsyncPhase } from './perfTracer';

export interface ArbitratorHealth {
  configured: boolean;
  liveKeySource: 'server_env' | 'none';
  defaultModel: ArbitratorModel;
  supportedModels: ArbitratorModel[];
}

export interface ArbitratorTestResult {
  ok: boolean;
  configured: boolean;
  liveKeySource: 'server_env' | 'none';
  model: ArbitratorModel;
  latencyMs?: number;
  message: string;
}

export interface HolisticStripPayload {
  index: number;
  lineRangeHint: string;
  imageBase64: string;
  yStartPct: number;
  yEndPct: number;
}

export async function fetchArbitratorHealth(): Promise<ArbitratorHealth> {
  try {
    const res = await fetch('/api/arbitrator/health');
    if (!res.ok) {
      return {
        configured: false,
        liveKeySource: 'none',
        defaultModel: 'gemini-4-hydrogen',
        supportedModels: ['gemini-4-hydrogen', 'gemini-4-neon'],
      };
    }
    const data = (await res.json()) as Partial<ArbitratorHealth>;
    return {
      configured: Boolean(data.configured),
      liveKeySource: data.liveKeySource === 'server_env' ? 'server_env' : data.configured ? 'server_env' : 'none',
      defaultModel: data.defaultModel || 'gemini-4-hydrogen',
      supportedModels: data.supportedModels || ['gemini-4-hydrogen', 'gemini-4-neon'],
    };
  } catch {
    return {
      configured: false,
      liveKeySource: 'none',
      defaultModel: 'gemini-4-hydrogen',
      supportedModels: ['gemini-4-hydrogen', 'gemini-4-neon'],
    };
  }
}

export async function testArbitratorConnection(
  model: ArbitratorModel
): Promise<ArbitratorTestResult> {
  try {
    const res = await fetch('/api/arbitrator/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model }),
    });
    const data = (await res.json()) as Partial<ArbitratorTestResult>;
    return {
      ok: Boolean(data.ok) && res.ok,
      configured: Boolean(data.configured),
      liveKeySource: data.liveKeySource === 'server_env' ? 'server_env' : 'none',
      model: data.model || model,
      latencyMs: data.latencyMs,
      message: data.message || (res.ok ? 'Connected.' : `HTTP ${res.status}`),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      configured: false,
      liveKeySource: 'none',
      model,
      message: err instanceof Error ? err.message : 'Network error testing Gemini 4 proxy.',
    };
  }
}

/**
 * Slices a dewarped parchment canvas into:
 *  - 1 downscaled full-page layout image (max 960px dimension)
 *  - 3–4 overlapping horizontal high-resolution strips (~5–7 lines per strip, ~14% vertical overlap)
 */
export function sliceParchmentForHolisticAudit(
  canvas: HTMLCanvasElement,
  detectedLineCount: number
): { fullPageImageBase64: string; strips: HolisticStripPayload[] } {
  const srcW = canvas.width;
  const srcH = canvas.height;

  // 1. Downscaled full-page layout image
  const maxFullDim = 960;
  const fullScale = Math.min(1, maxFullDim / Math.max(srcW, srcH));
  const fullW = Math.max(64, Math.round(srcW * fullScale));
  const fullH = Math.max(64, Math.round(srcH * fullScale));
  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = fullW;
  fullCanvas.height = fullH;
  const fullCtx = fullCanvas.getContext('2d');
  if (fullCtx) {
    fullCtx.imageSmoothingEnabled = true;
    fullCtx.imageSmoothingQuality = 'high';
    fullCtx.drawImage(canvas, 0, 0, fullW, fullH);
  }
  const fullPageImageBase64 = fullCanvas.toDataURL('image/jpeg', 0.84);

  // 2. Determine optimal strip count: 4 strips for 22-line Mezuzah (~5-6 lines/strip), 3 strips for shorter columns
  const effectiveLines = Math.max(1, detectedLineCount || 22);
  const stripCount = effectiveLines >= 18 ? 4 : effectiveLines >= 10 ? 3 : Math.max(1, Math.min(3, Math.ceil(effectiveLines / 5)));
  const overlapFrac = stripCount > 1 ? 0.14 : 0;
  const baseSpan = 1 / stripCount;

  const strips: HolisticStripPayload[] = [];
  const maxStripW = 1480;
  const stripCanvas = document.createElement('canvas');
  const stripCtx = stripCanvas.getContext('2d');

  for (let i = 0; i < stripCount; i++) {
    const startFrac = Math.max(0, i * baseSpan - (i > 0 ? overlapFrac * baseSpan : 0));
    const endFrac = Math.min(1, (i + 1) * baseSpan + (i < stripCount - 1 ? overlapFrac * baseSpan : 0));
    const sy = Math.floor(startFrac * srcH);
    const sh = Math.max(32, Math.min(srcH - sy, Math.ceil((endFrac - startFrac) * srcH)));

    const scale = Math.min(1, maxStripW / srcW);
    const dw = Math.max(64, Math.round(srcW * scale));
    const dh = Math.max(32, Math.round(sh * scale));

    stripCanvas.width = dw;
    stripCanvas.height = dh;
    if (stripCtx) {
      stripCtx.clearRect(0, 0, dw, dh);
      stripCtx.imageSmoothingEnabled = true;
      stripCtx.imageSmoothingQuality = 'high';
      stripCtx.drawImage(canvas, 0, sy, srcW, sh, 0, 0, dw, dh);
    }

    const lineStart = Math.max(1, Math.floor(startFrac * effectiveLines) + 1);
    const lineEnd = Math.min(effectiveLines, Math.ceil(endFrac * effectiveLines));
    strips.push({
      index: i + 1,
      lineRangeHint: `Lines ~${lineStart}–${lineEnd} (${Math.round(startFrac * 100)}%–${Math.round(endFrac * 100)}%)`,
      imageBase64: stripCanvas.toDataURL('image/jpeg', 0.88),
      yStartPct: Math.round(startFrac * 100),
      yEndPct: Math.round(endFrac * 100),
    });
  }

  return { fullPageImageBase64, strips };
}

const MEZUZAH_CRITICAL_CHECKPOINTS: Array<{
  line_number: number;
  word_hebrew: string;
  expected_spelling: string;
  note_ka: string;
}> = [
  { line_number: 1, word_hebrew: 'שמע', expected_spelling: 'שמע (ע רבתי)', note_ka: 'დიდი აინი (ע רבתי) პირველ ხაზზე' },
  { line_number: 1, word_hebrew: 'אחד', expected_spelling: 'אחד (ד רבתי)', note_ka: 'დიდი დალეთი (ד רבתי) პირველ ხაზზე' },
  { line_number: 5, word_hebrew: 'לטטפת', expected_spelling: 'לטטפת (חסר)', note_ka: 'მე-5 ხაზი: ორივე ו-ს გარეშე (חסר)' },
  { line_number: 6, word_hebrew: 'מזזות', expected_spelling: 'מזזות (חסר)', note_ka: 'მე-6 ხაზი: ერთი ו-თი (חסר)' },
  { line_number: 7, word_hebrew: 'שמע', expected_spelling: 'שמע (חסר)', note_ka: 'მე-7 ხაზი: ו-ს გარეშე (חסר)' },
  { line_number: 10, word_hebrew: 'ותירשך', expected_spelling: 'ותירשך (חסר)', note_ka: 'მე-10 ხაზი: ש-მდე ו-ს გარეშე (חסר)' },
  { line_number: 14, word_hebrew: 'יבולה', expected_spelling: 'יבולה (מלא)', note_ka: 'მე-14 ხაზი: სრული ფორმა ו-თი (מלא)' },
  { line_number: 15, word_hebrew: 'הטבה', expected_spelling: 'הטבה / נתן', note_ka: 'მე-15 ხაზი: הטבה (חסר) · נתן' },
  { line_number: 17, word_hebrew: 'לטוטפת', expected_spelling: 'לטוטפת (מלא)', note_ka: 'მე-17 ხაზი: პირველი ו-თი (מלא)' },
  { line_number: 19, word_hebrew: 'מזוזות', expected_spelling: 'מזוזות (מלא)', note_ka: 'მე-19 ხაზი: ორი ו-თი (מלא)' },
  { line_number: 21, word_hebrew: 'לאבתיכם', expected_spelling: 'לאבתיכם (חסר)', note_ka: '21-ე ხაზი: ו-ს გარეშე (חסר)' },
];

/**
 * Deterministic Offline Preview holistic report built ONLY from Stage 2 CV geometry
 * when the user explicitly selects Offline Preview mode (no Gemini API key).
 * Never pretends to be live Gemini visual OCR.
 */
function buildOfflinePreviewHolisticAudit(
  letters: SegmentedLetter[],
  canvas: HTMLCanvasElement,
  docType: DocumentType,
  scriptStyle: ScriptStyle,
  model: ArbitratorModel,
  stripsCount: number,
  opticalMetrics?: OpticalMetrics | null
): HolisticAuditResult {
  const uniqueLines = Array.from(new Set(letters.map((l) => l.lineIndex))).sort((a, b) => a - b);
  const detectedLineCount = uniqueLines.length;
  const expectedLineCount = docType === 'mezuzah' ? 22 : detectedLineCount || 7;

  const minTopY = letters.length > 0 ? Math.min(...letters.map((l) => l.bbox.y)) : canvas.height * 0.05;
  const topMarginWarning =
    typeof opticalMetrics?.topMarginWarning === 'boolean'
      ? opticalMetrics.topMarginWarning
      : minTopY < canvas.height * 0.025;

  // Check Parasha Stuma geometry on lines 6 and 7 (0-indexed 5 and 6) if Mezuzah
  let parashaStumaValid = true;
  if (docType === 'mezuzah' && detectedLineCount >= 7) {
    const line6 = letters.filter((l) => l.lineIndex === 5);
    const line7 = letters.filter((l) => l.lineIndex === 6);
    if (line6.length > 0 && line7.length > 0) {
      const line6LeftMost = Math.min(...line6.map((l) => l.bbox.x));
      const allRightMost = Math.max(...letters.map((l) => l.bbox.x + l.bbox.w));
      const line7RightMost = Math.max(...line7.map((l) => l.bbox.x + l.bbox.w));
      // Either line 6 leaves a left gap OR line 7 is indented from right edge
      const leftGap = line6LeftMost / Math.max(1, canvas.width);
      const rightIndent = (allRightMost - line7RightMost) / Math.max(1, canvas.width);
      parashaStumaValid = leftGap > 0.14 || rightIndent > 0.08;
    }
  }

  // Last line placement check (for Mezuzah, line 22 should have ~6-9 letters for "על הארץ")
  let lastLinePlacementOk = true;
  if (docType === 'mezuzah' && detectedLineCount === 22) {
    const lastLineLetters = letters.filter((l) => l.lineIndex === 21);
    lastLinePlacementOk = lastLineLetters.length >= 4 && lastLineLetters.length <= 12;
  }

  // Build visual risk spots from Stage 2 inter-line proximity & ink fading
  const visualRiskSpots: HolisticVisualRiskSpot[] = [];
  if (opticalMetrics?.fadedLineNumbers && opticalMetrics.fadedLineNumbers.length > 0) {
    const firstFaded = opticalMetrics.fadedLineNumbers[0];
    visualRiskSpots.push({
      id: `cv-fading-${firstFaded}`,
      line_number: firstFaded,
      word_hebrew: 'דיו',
      risk_type: 'ink_fading',
      severity: 'verify_macro',
      note_ka:
        opticalMetrics.fadedLinesNoteKa ||
        `სტრიქონი ${firstFaded}: მელანი ოდნავ ღიაა ქვედა სტრიქონებთან შედარებით — გადაამოწმეთ კარგ შუქზე.`,
      approx_x_pct: 50,
      approx_y_pct: Math.min(95, Math.max(5, Math.round((firstFaded / Math.max(1, detectedLineCount)) * 100))),
    });
  }
  for (const l of letters) {
    if (l.interlineAdvisory) {
      visualRiskSpots.push({
        id: `cv-interline-${l.index}`,
        line_number: l.lineIndex + 1,
        word_hebrew: l.expectedChar || '·',
        risk_type: 'interline_proximity',
        severity: 'verify_macro',
        note_ka:
          l.advisoryNoteKa ||
          `L${l.lineIndex + 1} → L${(l.interlineTargetLine ?? l.lineIndex + 1) + 1} (${l.interlineGapPx ?? 2}px): მცირე ვერტიკალური მანძილი — გადამოწმება გამადიდებლით (בדיקה מקרוב).`,
        approx_x_pct: Math.round(((l.bbox.x + l.bbox.w / 2) / Math.max(1, canvas.width)) * 1000) / 10,
        approx_y_pct: Math.round(((l.bbox.y + l.bbox.h) / Math.max(1, canvas.height)) * 1000) / 10,
      });
    }
  }

  // Critical words checklist — in Offline Preview without live Gemini OCR, mark as 'unclear' (pending live OCR) unless verified
  const criticalWordsCheck: HolisticCriticalWordCheck[] =
    docType === 'mezuzah'
      ? MEZUZAH_CRITICAL_CHECKPOINTS.map((cp) => ({
          line_number: cp.line_number,
          word_hebrew: cp.word_hebrew,
          expected_spelling: cp.expected_spelling,
          observed_spelling: '— (Offline Preview)',
          status: 'unclear',
          note_ka: `${cp.note_ka} · ვიზუალური დადასტურებისთვის საჭიროა Live Gemini 4 ჰოლისტური აუდიტი.`,
        }))
      : [];

  // In offline preview, do NOT fabricate fake literal OCR — leave literal_line_transcriptions empty
  // so honest UI falls back cleanly to canonical reference (unverified) rather than claiming Gemini read it.
  const literalLineTranscriptions =
    docType === 'mezuzah' && detectedLineCount === MEZUZAH_22_LINES.length
      ? []
      : [];

  return {
    layout_audit: {
      detected_line_count: detectedLineCount,
      expected_line_count: expectedLineCount,
      script_style: scriptStyle,
      parasha_stuma_valid: parashaStumaValid,
      last_line_placement_ok: lastLinePlacementOk,
      top_margin_warning: topMarginWarning,
      sirtut_visible: false,
      sacred_names_expected_count: docType === 'mezuzah' ? 10 : undefined,
      notes_ka:
        'Offline Preview რეჟიმი: განლაგება გამოთვლილია Stage 2 კომპიუტერული ხედვის გეომეტრიით. სრული חסרות ויתרות ტექსტური აუდიტისთვის საჭიროა Live Gemini 4 API გასაღები.',
    },
    literal_line_transcriptions: literalLineTranscriptions,
    critical_words_check: criticalWordsCheck,
    visual_risk_spots: visualRiskSpots.slice(0, 24),
    model_used: model,
    source: 'offline_preview',
    strips_analyzed: stripsCount,
    summary_ka:
      'გაშვებულია Offline Preview რეჟიმში (API გასაღების გარეშე). სტრუქტურული ანალიზი, მელნის სიმკვრივე და ხაზთაშორისი სიახლოვის შემოწმება შესრულდა ლოკალურად.',
  };
}

/**
 * Holistic Multi-Strip STAM Audit Pass (mirrors real Sofer/Magiah full-parchment inspection).
 * Sends 1 downscaled full-page layout image + 3–4 overlapping high-res horizontal strips to
 * POST /api/arbitrator/holistic-audit (server-side Gemini 4).
 */
export async function runHolisticAudit(params: {
  canvas: HTMLCanvasElement;
  letters: SegmentedLetter[];
  docType: DocumentType;
  scriptStyle: ScriptStyle;
  expectedLineCount?: number;
  model: ArbitratorModel;
  mode: ArbitratorMode;
  opticalMetrics?: OpticalMetrics | null;
}): Promise<{
  result?: HolisticAuditResult;
  error?: string;
  offlineFallback?: boolean;
  serviceBusy?: boolean;
}> {
  const { canvas, letters, docType, scriptStyle, expectedLineCount, model, mode, opticalMetrics } = params;
  const detectedLines = new Set(letters.map((l) => l.lineIndex)).size || expectedLineCount || 22;
  const { fullPageImageBase64, strips } = sliceParchmentForHolisticAudit(canvas, detectedLines);

  if (mode === 'preview') {
    await new Promise((r) => setTimeout(r, 150));
    return {
      result: buildOfflinePreviewHolisticAudit(
        letters,
        canvas,
        docType,
        scriptStyle,
        model,
        strips.length,
        opticalMetrics
      ),
      offlineFallback: true,
    };
  }

  return measureAsyncPhase(
    'Holistic Multi-Strip STAM Audit',
    async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 65_000);
      try {
        const res = await fetch('/api/arbitrator/holistic-audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            fullPageImageBase64,
            strips: strips.map((s) => ({
              index: s.index,
              lineRangeHint: s.lineRangeHint,
              imageBase64: s.imageBase64,
            })),
            docType,
            scriptStyle,
            expectedLineCount: expectedLineCount ?? (docType === 'mezuzah' ? 22 : detectedLines),
            model,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
          retryable?: boolean;
        };
        if (!res.ok) {
          const isApiKeyMissing = res.status === 503 && data?.error === 'API_KEY_NOT_CONFIGURED';
          const isBusy =
            res.status === 503 ||
            res.status === 504 ||
            data?.error === 'MODEL_TEMPORARILY_BUSY' ||
            Boolean(data?.retryable);

          if (isApiKeyMissing || isBusy) {
            const fallback = buildOfflinePreviewHolisticAudit(
              letters,
              canvas,
              docType,
              scriptStyle,
              model,
              strips.length,
              opticalMetrics
            );
            const busyNoticeKa = `${model} დროებით დატვირთულია (503). ლოკალური Stage 1–3 აუდიტი, სტრუქტურული შეჯამება და ხელით გადამოწმება (Child Test) სრულად ხელმისაწვდომია — სცადეთ ხელახლა რამდენიმე წამში.`;
            if (!isApiKeyMissing) {
              fallback.service_busy = true;
              fallback.service_notice_ka = busyNoticeKa;
              fallback.summary_ka = busyNoticeKa;
            }
            return {
              result: fallback,
              error:
                data?.message ||
                (isApiKeyMissing
                  ? 'GEMINI_API_KEY is not configured.'
                  : `${model} is temporarily busy (503). Local Stage 1–3 audit remains available — please retry shortly.`),
              offlineFallback: true,
              serviceBusy: !isApiKeyMissing,
            };
          }
          return { error: data?.message || `Holistic Audit HTTP ${res.status}` };
        }
        return { result: data as HolisticAuditResult };
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          const fallback = buildOfflinePreviewHolisticAudit(
            letters,
            canvas,
            docType,
            scriptStyle,
            model,
            strips.length,
            opticalMetrics
          );
          fallback.service_busy = true;
          fallback.service_notice_ka = `${model} პასუხის დრო ამოიწურა (timeout). ლოკალური Stage 1–3 სტრუქტურული ანალიზი შენარჩუნებულია — შეგიძლიათ ხელახლა სცადოთ.`;
          return {
            result: fallback,
            error: `${model} Holistic Audit timed out after 65s. Local geometry summary preserved — please retry shortly.`,
            offlineFallback: true,
            serviceBusy: true,
          };
        }
        return {
          error: err instanceof Error ? err.message : 'Network error calling Holistic STAM Audit.',
        };
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    `${strips.length} strips + full layout · ${model}`
  );
}

/**
 * Explicit Offline Preview evaluation (ONLY used when user explicitly selects "Offline Preview" mode).
 * Never silently masks real Gemini API errors.
 */
function evaluateOfflinePreview(
  anomaly: LetterAnomaly,
  model: ArbitratorModel
): ArbitratorVerdict {
  const isSmallCrop = Math.max(anomaly.bbox_json.w, anomaly.bbox_json.h) < 64;
  const isUncertainHeuristic =
    anomaly.local_confidence < 0.5 ||
    Boolean(anomaly.is_advisory) ||
    (isSmallCrop && anomaly.local_confidence < 0.72);

  if (anomaly.anomaly_type === 'body_dibuk') {
    const safeAssessment =
      anomaly.is_sacred_name || isUncertainHeuristic ? 'rabbi_review' : 'pasul';
    return {
      identified_letter: isUncertainHeuristic ? anomaly.expected_char || anomaly.detected_char || '?' : 'UNREADABLE',
      second_resemblance: anomaly.detected_char || null,
      resemblance_risk: isUncertainHeuristic ? 'low' : 'high',
      visible_crack_or_break: false,
      internal_self_touch: false,
      halachic_assessment: safeAssessment,
      reasoning_ka: isUncertainHeuristic
        ? 'დაბალი ლოკალური სიზუსტე (<50%) ან მცირე ფრაგმენტი (<64px) — შესაძლო შეხება გადამისამართებულია ხელით გადამოწმებაზე (בדיקה מקרוב / Child Test) და ავტომატურად არ ითვლება פסול-ად. (Offline Preview)'
        : 'იზოლირებულ გამოსახულებაზე ფიქსირდება მელნის სქელი შეერთება — დიბუკი (דיבוק), რომელიც არღვევს მუკაფ გვილის (מוקף גוויל) წესს. (Offline Preview)',
      confidence: isUncertainHeuristic ? Math.min(0.49, Math.max(0.32, anomaly.local_confidence)) : 0.96,
      model_used: model,
      source: 'offline_preview',
    };
  }
  if (anomaly.anomaly_type === 'hefsek_crack') {
    const safeAssessment =
      anomaly.is_sacred_name || isUncertainHeuristic
        ? 'rabbi_review'
        : anomaly.kesidran_irreparable
          ? 'pasul'
          : 'needs_repair';
    return {
      identified_letter: anomaly.detected_char || anomaly.expected_char || 'UNREADABLE',
      second_resemblance: null,
      resemblance_risk: isUncertainHeuristic ? 'low' : 'high',
      visible_crack_or_break: !isUncertainHeuristic,
      internal_self_touch: false,
      halachic_assessment: safeAssessment,
      reasoning_ka: isUncertainHeuristic
        ? 'დაბალი ლოკალური სიზუსტე (<50%) ან მცირე ფრაგმენტი (<64px) — სუსტი მიკრო-ბზარის სიგნალი საჭიროებს ხელით გადამოწმებას (בדיקה מקרוב / Child Test) და ავტომატურად არ ითვლება פסול-ად. (Offline Preview)'
        : 'ასოს ძირითად ღერძზე ჩანს მელნის წყვეტა — ჰეფსეკი (הפסק/שבר). ბავშვის ტესტში წაკითხვა საეჭვოა და საჭიროებს დაუყოვნებლივ ჰალახურ შეფასებას. (Offline Preview)',
      confidence: isUncertainHeuristic ? Math.min(0.49, Math.max(0.32, anomaly.local_confidence)) : 0.93,
      model_used: model,
      source: 'offline_preview',
    };
  }
  if (anomaly.anomaly_type === 'internal_touch') {
    const safeAssessment =
      anomaly.is_sacred_name || isUncertainHeuristic ? 'rabbi_review' : 'pasul';
    return {
      identified_letter: isUncertainHeuristic ? anomaly.expected_char || 'ה' : 'ח',
      second_resemblance: isUncertainHeuristic ? 'ח' : 'ה',
      resemblance_risk: isUncertainHeuristic ? 'low' : 'high',
      visible_crack_or_break: false,
      internal_self_touch: !isUncertainHeuristic,
      halachic_assessment: safeAssessment,
      reasoning_ka: isUncertainHeuristic
        ? 'დაბალი ლოკალური სიზუსტე (<50%) ან მცირე ფრაგმენტი (<64px) — შიდა შეხების სიგნალი (ה→ח) გადამისამართებულია ხელით გადამოწმებაზე (בדיקה מקרוב / Child Test). (Offline Preview)'
        : 'მარცხენა ფეხი ეხება ზედა თაღს, რის გამოც იზოლირებული ასო „ה“ აღიქმება როგორც „ח“ (נגיעה פנימית). საჭიროა რაბინული აუდიტი (שאלת רב). (Offline Preview)',
      confidence: isUncertainHeuristic ? Math.min(0.49, Math.max(0.32, anomaly.local_confidence)) : 0.91,
      model_used: model,
      source: 'offline_preview',
    };
  }
  if (anomaly.anomaly_type === 'tagin_contact') {
    return {
      identified_letter: anomaly.detected_char || 'ש',
      second_resemblance: null,
      resemblance_risk: 'low',
      visible_crack_or_break: false,
      internal_self_touch: false,
      halachic_assessment: anomaly.is_sacred_name ? 'rabbi_review' : 'needs_repair',
      reasoning_ka:
        'შეხება ფიქსირდება მხოლოდ ზედა გვირგვინის — ტაგინის (תגין) დონეზე; ასოს ძირითადი ტანი დაუზიანებელია და ფრთხილი გაწმენდით გამოსწორებადია. (Offline Preview)',
      confidence: 0.89,
      model_used: model,
      source: 'offline_preview',
    };
  }
  return {
    identified_letter: anomaly.detected_char || 'ד',
    second_resemblance: anomaly.second_char || 'ר',
    resemblance_risk: isUncertainHeuristic ? 'low' : 'high',
    visible_crack_or_break: false,
    internal_self_touch: false,
    halachic_assessment: 'rabbi_review',
    reasoning_ka:
      'მარჯვენა ზედა კუთხე (תג/עקב) ოდნავ მომრგვალებულია, რაც ქმნის მსგავსების რისკს წყვილთან (ד/ר). რეკომენდებულია ბავშვის ტესტი (תינוק דלא חכים ולא טיפש). (Offline Preview)',
    confidence: isUncertainHeuristic ? Math.min(0.49, Math.max(0.32, anomaly.local_confidence)) : 0.86,
    model_used: model,
    source: 'offline_preview',
  };
}

/**
 * Calls the server-side blind Gemini 4 Vision Arbitrator for ONE isolated 384x192 letter composite.
 * ZERO word context or expected reference letter is ever sent.
 */
export async function evaluateSingleLetterBlind(
  anomaly: LetterAnomaly,
  scriptStyle: ScriptStyle,
  model: ArbitratorModel,
  mode: ArbitratorMode
): Promise<{ verdict?: ArbitratorVerdict; error?: string; serviceBusy?: boolean }> {
  if (mode === 'preview') {
    await new Promise((r) => setTimeout(r, 180));
    return { verdict: evaluateOfflinePreview(anomaly, model) };
  }

  if (!anomaly.composite_384_b64 || !anomaly.composite_384_b64.startsWith('data:image/')) {
    return { error: 'Missing or invalid 384x192 blind composite crop for arbitration.' };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 25_000);

  try {
    const res = await fetch('/api/arbitrator/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        compositeImageBase64: anomaly.composite_384_b64,
        scriptStyle,
        model,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<ArbitratorVerdict> & {
      error?: string;
      message?: string;
      retryable?: boolean;
    };
    if (!res.ok) {
      const isBusy =
        (res.status === 503 && data?.error !== 'API_KEY_NOT_CONFIGURED') ||
        res.status === 504 ||
        data?.error === 'MODEL_TEMPORARILY_BUSY' ||
        Boolean(data?.retryable);
      return {
        error:
          data?.message ||
          (isBusy
            ? `${model} is temporarily busy (503). Uncertain letters remain queued for manual Child Test / retry.`
            : `Arbitrator HTTP ${res.status}`),
        serviceBusy: isBusy,
      };
    }
    return { verdict: data as ArbitratorVerdict };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        error: `${model} blind evaluation timed out after 25s — please retry or use manual Child Test.`,
        serviceBusy: true,
      };
    }
    return { error: err instanceof Error ? err.message : 'Network error calling Gemini Arbitrator.' };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Stage 4: Rate-limited concurrent queue (max 4 parallel requests) for ONLY escalated letters.
 * Includes phase timing logs, cancellation support, and graceful 503 overload circuit-breaking.
 */
export async function runBlindArbitratorBatch(
  anomalies: LetterAnomaly[],
  scriptStyle: ScriptStyle,
  model: ArbitratorModel,
  mode: ArbitratorMode,
  onProgress: (done: number, total: number) => void,
  isCancelled?: () => boolean,
  ensureAnomalyCrop?: (anomaly: LetterAnomaly) => LetterAnomaly
): Promise<{
  results: Map<string, ArbitratorVerdict>;
  errors: string[];
  serviceBusy?: boolean;
}> {
  const queue = anomalies.filter(
    (a) =>
      a.anomaly_type !== 'chaser_missing' &&
      a.anomaly_type !== 'interline_proximity' &&
      a.anomaly_type !== 'ink_fading' &&
      (!a.is_advisory ||
        (mode === 'live' &&
          (a.anomaly_type === 'body_dibuk' ||
            a.anomaly_type === 'internal_touch' ||
            a.anomaly_type === 'hefsek_crack'))) &&
      (Boolean(a.composite_384_b64) || Boolean(ensureAnomalyCrop))
  );
  const results = new Map<string, ArbitratorVerdict>();
  const errors: string[] = [];
  const total = queue.length;
  let completed = 0;
  let cursor = 0;
  let consecutiveBusyCount = 0;
  let abortedForBusy = false;

  onProgress(0, total);
  if (total === 0) return { results, errors, serviceBusy: false };

  return measureAsyncPhase(
    'Stage 4: Blind Arbitrator Queue',
    async () => {
      const MAX_PARALLEL = 4;

      const worker = async () => {
        while (cursor < total) {
          if (isCancelled?.() || abortedForBusy) return;
          const idx = cursor++;
          let anomaly = queue[idx];
          if (!anomaly.composite_384_b64 && ensureAnomalyCrop) {
            anomaly = ensureAnomalyCrop(anomaly);
          }
          const { verdict, error, serviceBusy } = await evaluateSingleLetterBlind(
            anomaly,
            scriptStyle,
            model,
            mode
          );
          if (isCancelled?.()) return;
          if (verdict) {
            consecutiveBusyCount = 0;
            results.set(anomaly.id, verdict);
          } else if (error) {
            if (!errors.includes(error)) errors.push(error);
            if (serviceBusy) {
              consecutiveBusyCount++;
              if (consecutiveBusyCount >= 2) {
                abortedForBusy = true;
              }
            }
          }
          completed++;
          onProgress(abortedForBusy ? total : completed, total);
        }
      };

      const workers = Array.from({ length: Math.min(MAX_PARALLEL, total) }, () => worker());
      await Promise.all(workers);

      return { results, errors, serviceBusy: abortedForBusy || consecutiveBusyCount > 0 };
    },
    `${total} letters · ${model} (${mode})`
  );
}

export function estimateArbitratorCostUsd(escalatedCount: number, model: ArbitratorModel): string {
  const perLetter = model === 'gemini-4-neon' ? 0.0018 : 0.00045;
  const total = escalatedCount * perLetter;
  if (total === 0) return '$0.000';
  if (total < 0.005) return '< $0.005';
  return `$${total.toFixed(3)}`;
}

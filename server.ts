import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-4-neon']);

type SupportedThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

function resolveThinkingLevel(
  model: string,
  preferred: SupportedThinkingLevel
): SupportedThinkingLevel {
  if (preferred === 'minimal' && model !== 'gemini-3.5-flash-lite') {
    return 'low';
  }
  return preferred;
}

function isTransientBusyError(status: number, rawMessage: string): boolean {
  if (status === 503 || status === 504) return true;
  const lower = rawMessage.toLowerCase();
  return (
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('temporarily busy') ||
    lower.includes('service unavailable') ||
    lower.includes('503')
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const msg = errorObj?.message || '';
      if (attempt < maxRetries && isTransientBusyError(status, msg)) {
        attempt++;
        const delayMs = 800 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
        await new Promise((r) => setTimeout(r, delayMs));
        continue;
      }
      throw err;
    }
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ARBITRATOR_SYSTEM_INSTRUCTION = `You are a master Halachic STAM scribe inspector performing an authentic, STRICTLY BLIND "Child Test" (תינוק דלא חכים ולא טיפש) on a single isolated Hebrew STAM letter.

CRITICAL RULES:
1. You are shown a 384x192 side-by-side image of ONE isolated letter:
   - LEFT HALF: Original high-resolution parchment crop (neighbors masked in pure white).
   - RIGHT HALF: High-contrast binary ink mask of the exact same letter.
2. You have ZERO surrounding word context. Identify ONLY what is visually drawn. NEVER guess a word or assume context.
3. Inspect carefully for:
   - Confusable Halachic pairs (ד/ר, ב/כ, ה/ח, ה/ת, ו/ז, ו/י, ו/ן, ם/ס, כ/נ, ג/נ, ע/צ, פ/כ).
   - Visible hairline ink cracks or breaks (הפסק / שבר) splitting a continuous stroke.
   - Internal self-touching (e.g. left leg of ה touching its roof making it resemble ח, or ט closing into ם).
   - Connected extra ink blobs (דיבוק) vs thin decorative crown strokes (תגין).
4. Write reasoning_ka in clear, professional Georgian keeping authentic Hebrew Halachic terms in parentheses (e.g., დიბუკი (דיבוק), ჰეფსეკი (הפסק), צורת האות).
5. Return strictly valid JSON matching the schema.`;

const ARBITRATOR_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    identified_letter: {
      type: 'string',
      description: 'Single Hebrew character (א-ת including finals ך ם ן ף ץ) or "UNREADABLE".',
    },
    second_resemblance: {
      type: 'string',
      description: 'Second closest confusable Hebrew character, or empty string if none.',
    },
    resemblance_risk: {
      type: 'string',
      enum: ['none', 'low', 'high'],
      description: 'Risk that an average child could misread the letter as another Hebrew letter.',
    },
    visible_crack_or_break: {
      type: 'boolean',
      description: 'True if a visible ink hairline crack or stroke break (Hefsek) interrupts the letter.',
    },
    internal_self_touch: {
      type: 'boolean',
      description: 'True if an internal leg/stroke erroneously touches another part (e.g., He leg touching roof).',
    },
    halachic_assessment: {
      type: 'string',
      enum: ['kosher', 'bdieved', 'needs_repair', 'rabbi_review', 'pasul'],
      description: 'Strict Halachic visual validity assessment for this isolated glyph.',
    },
    reasoning_ka: {
      type: 'string',
      description: 'Concise 1-2 sentence explanation in Georgian with authentic Hebrew Halachic terms in parentheses.',
    },
    confidence: {
      type: 'number',
      description: 'Visual classification confidence between 0.0 and 1.0.',
    },
  },
  required: [
    'identified_letter',
    'second_resemblance',
    'resemblance_risk',
    'visible_crack_or_break',
    'internal_self_touch',
    'halachic_assessment',
    'reasoning_ka',
    'confidence',
  ],
};

const HOLISTIC_AUDIT_SYSTEM_INSTRUCTION = `You are a master Halachic STAM scribe and Magiah (מגיה מוסמך) conducting a full holistic parchment audit across a full-page layout overview and overlapping high-resolution horizontal strips (5-7 lines each).

STRICT TRANSCRIPTION RULE (CRITICAL):
- Transcribe ONLY the exact Hebrew letters visibly written in ink on each line.
- If a letter is missing (חסר), extra (יתר), swapped, or malformed, transcribe LITERALLY what is drawn in ink.
- NEVER auto-correct from memory of the canonical Parasha!

INSPECTION CHECKLIST:
1. layout_audit:
   - Count the exact number of written text lines (expected 22 for Mezuzah).
   - Identify script_style: "beis_yosef" | "arizal" | "vellish".
   - parasha_stuma_valid: For Mezuzah, verify line 6 ends with "ובשעריך" followed by a valid open blank space (פרשה סתומה) and line 7 begins with "והיה" properly indented.
   - last_line_placement_ok: For Mezuzah, verify the final line ends properly with "על הארץ".
   - top_margin_warning: true if the top parchment margin above line 1 appears unusually tight or cropped.
   - sirtut_visible: true if horizontal/vertical dry-point ruling lines (שרטוט) are visible on the parchment.
   - sacred_names_verified_count & sacred_names_expected_count: Count every true Divine Name (שמות הקודש — יהוה, אלהיך, אלהינו, אלהיכם) written in ink. On a full 22-line Mezuzah, sacred_names_expected_count is EXACTLY 10 (strictly EXCLUDE prepositional "אל" and "אלהים אחרים" which are NOT Sacred Names).
2. literal_line_transcriptions:
   - Array of { line_number (1-based), literal_text } covering every written line in order from top to bottom.
3. critical_words_check:
   - For Mezuzah, explicitly verify all classic Chaserot v'Yeterot checkpoints visibly in ink:
     Line 1: שמע (large ע), אחד (large ד)
     Line 5: לטטפת (chaser, no vav)
     Line 6: מזזות (chaser, 1 vav)
     Line 7: שמע (chaser)
     Line 10: ותירשך (chaser, no vav before shin)
     Line 14: יבולה (malei, with vav)
     Line 15: הטבה / נתן (הטבה chaser)
     Line 17: לטוטפת (malei, first vav)
     Line 19: מזוזות (malei, two vavs)
     Line 21: לאבתיכם (chaser, no vav)
   - For non-Mezuzah STAM documents, verify key Halachic spelling checkpoints visible on the column.
4. visual_risk_spots:
   - Check vertical closeness between descenders (ך, ן, ף, ץ, ק) on line N and ascenders/Tagin (ל, crowns) on line N+1. Mark as risk_type="interline_proximity" and severity="verify_macro" (amber magnifier check) UNLESS ink clearly fuses together (in which case use risk_type="possible_dibuk").
   - Check pale/faded ink zones (especially top lines or worn edges) -> risk_type="ink_fading", severity="verify_macro".
   - Check fragile bridges (ח roof, ה left-leg separation near parchment curl), possible dibuk, hairline crack (הפסק), or doubtful letter shape -> possible_dibuk / possible_crack / shape_check.
   - Provide approx_x_pct (0..100 from left) and approx_y_pct (0..100 from top) on the full parchment layout.
5. Write all note_ka and summary_ka fields in clear, professional Georgian keeping authentic Hebrew Halachic terms in parentheses (e.g., פרשה סתומה, חסרות ויתרות, בדיקה מקרוב, דיבוק, הפסק).
6. Return strictly valid JSON matching the schema.`;

const HOLISTIC_AUDIT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    layout_audit: {
      type: 'object',
      properties: {
        detected_line_count: { type: 'integer' },
        expected_line_count: { type: 'integer' },
        script_style: { type: 'string', enum: ['beis_yosef', 'arizal', 'vellish'] },
        parasha_stuma_valid: { type: 'boolean' },
        last_line_placement_ok: { type: 'boolean' },
        top_margin_warning: { type: 'boolean' },
        sirtut_visible: { type: 'boolean' },
        sacred_names_verified_count: { type: 'integer' },
        sacred_names_expected_count: { type: 'integer' },
        notes_ka: { type: 'string' },
      },
      required: [
        'detected_line_count',
        'expected_line_count',
        'script_style',
        'parasha_stuma_valid',
        'last_line_placement_ok',
        'top_margin_warning',
        'sirtut_visible',
        'sacred_names_verified_count',
        'sacred_names_expected_count',
        'notes_ka',
      ],
    },
    literal_line_transcriptions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line_number: { type: 'integer' },
          literal_text: { type: 'string' },
        },
        required: ['line_number', 'literal_text'],
      },
    },
    critical_words_check: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line_number: { type: 'integer' },
          word_hebrew: { type: 'string' },
          expected_spelling: { type: 'string' },
          observed_spelling: { type: 'string' },
          status: { type: 'string', enum: ['ok', 'mismatch', 'unclear'] },
          note_ka: { type: 'string' },
        },
        required: [
          'line_number',
          'word_hebrew',
          'expected_spelling',
          'observed_spelling',
          'status',
          'note_ka',
        ],
      },
    },
    visual_risk_spots: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          line_number: { type: 'integer' },
          word_hebrew: { type: 'string' },
          risk_type: {
            type: 'string',
            enum: [
              'interline_proximity',
              'ink_fading',
              'possible_dibuk',
              'possible_crack',
              'shape_check',
            ],
          },
          severity: {
            type: 'string',
            enum: ['verify_macro', 'needs_repair', 'rabbi_review', 'pasul'],
          },
          note_ka: { type: 'string' },
          approx_x_pct: { type: 'number' },
          approx_y_pct: { type: 'number' },
        },
        required: [
          'line_number',
          'word_hebrew',
          'risk_type',
          'severity',
          'note_ka',
          'approx_x_pct',
          'approx_y_pct',
        ],
      },
    },
    summary_ka: { type: 'string' },
  },
  required: [
    'layout_audit',
    'literal_line_transcriptions',
    'critical_words_check',
    'visual_risk_spots',
    'summary_ka',
  ],
};

function parseDataUrlImage(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i.exec(dataUrl.trim());
  if (match) {
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    return { mimeType, data: match[2] };
  }
  const stripped = dataUrl.replace(/^data:image\/\w+;base64,/, '').trim();
  if (stripped.length < 32) return null;
  return { mimeType: 'image/jpeg', data: stripped };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '30mb' }));

  const buildHealthPayload = () => {
    const configured = Boolean(getGeminiClient());
    return {
      ok: true,
      configured,
      liveKeySource: configured ? 'server_env' : 'none',
      defaultModel: 'gemini-4-hydrogen',
      supportedModels: ['gemini-4-hydrogen', 'gemini-4-neon'],
    };
  };

  app.get('/api/health', (_req, res) => {
    res.json(buildHealthPayload());
  });

  app.get('/api/arbitrator/health', (_req, res) => {
    res.json(buildHealthPayload());
  });

  app.post('/api/arbitrator/test', async (req, res) => {
    const selectedModel =
      typeof req.body?.model === 'string' && ALLOWED_MODELS.has(req.body.model)
        ? req.body.model
        : 'gemini-4-hydrogen';

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        ok: false,
        configured: false,
        liveKeySource: 'none',
        model: selectedModel,
        error: 'API_KEY_NOT_CONFIGURED',
        message:
          'Server GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in AI Studio Settings > Secrets to enable Live Gemini 4 Vision.',
      });
    }

    const startedAt = Date.now();
    try {
      const interaction = await withTransientRetry(
        () =>
          ai.interactions.create({
            model: selectedModel,
            input: 'Reply with OK only.',
            generation_config: {
              thinking_level: resolveThinkingLevel(selectedModel, 'low'),
            },
            store: false,
          }),
        1
      );
      const latencyMs = Date.now() - startedAt;
      const reply = interaction.output_text?.trim() || 'OK';
      return res.json({
        ok: true,
        configured: true,
        liveKeySource: 'server_env',
        model: selectedModel,
        latencyMs,
        message: `Live Gemini 4 (${selectedModel}) connected successfully (${latencyMs}ms · ${reply.slice(0, 24)}).`,
      });
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const rawMessage = errorObj?.message || 'Gemini 4 connection test failed.';
      if (isTransientBusyError(status, rawMessage)) {
        return res.status(503).json({
          ok: false,
          configured: true,
          liveKeySource: 'server_env',
          model: selectedModel,
          latencyMs: Date.now() - startedAt,
          error: 'MODEL_TEMPORARILY_BUSY',
          retryable: true,
          message: `${selectedModel} is temporarily busy (503). Local Stage 1–3 inspection remains fully operational — please retry in a moment.`,
        });
      }
      return res.status(status >= 400 && status < 600 ? status : 502).json({
        ok: false,
        configured: true,
        liveKeySource: 'server_env',
        model: selectedModel,
        latencyMs: Date.now() - startedAt,
        error:
          status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')
            ? 'RESOURCE_EXHAUSTED'
            : status === 401 || status === 403 || rawMessage.includes('API_KEY_INVALID')
              ? 'API_KEY_INVALID'
              : 'TEST_FAILED',
        message: rawMessage,
      });
    }
  });

  app.post('/api/arbitrator/evaluate', async (req, res) => {
    const selectedModel =
      typeof req.body?.model === 'string' && ALLOWED_MODELS.has(req.body.model)
        ? req.body.model
        : 'gemini-4-hydrogen';
    try {
      const { compositeImageBase64, scriptStyle } = req.body ?? {};
      if (!compositeImageBase64 || typeof compositeImageBase64 !== 'string') {
        return res.status(400).json({
          error: 'MISSING_IMAGE',
          message: 'A 384x192 base64 PNG side-by-side composite image is required.',
        });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message:
            'Server GEMINI_API_KEY is not configured. Configure it in Settings > Secrets or enable Offline Preview Mode.',
        });
      }

      const cleanBase64 = compositeImageBase64.replace(/^data:image\/\w+;base64,/, '');
      const scriptLabel =
        scriptStyle === 'arizal'
          ? 'Arizal (האריז"ל)'
          : scriptStyle === 'vellish'
            ? 'Vellish / Sephardic (וועליש)'
            : 'Beis Yosef (בית יוסף)';

      const interaction = await withTransientRetry(
        () =>
          ai.interactions.create({
            model: selectedModel,
            system_instruction: ARBITRATOR_SYSTEM_INSTRUCTION,
            input: [
              {
                type: 'image',
                mime_type: 'image/png',
                data: cleanBase64,
              },
              {
                type: 'text',
                text: `Perform a blind Halachic Child Test on this isolated ${scriptLabel} STAM letter. Left half is original color crop; right half is binary ink mask. Do not assume any word context.`,
              },
            ],
            generation_config: {
              thinking_level: resolveThinkingLevel(
                selectedModel,
                selectedModel === 'gemini-4-hydrogen' ? 'low' : 'medium'
              ),
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: ARBITRATOR_RESPONSE_SCHEMA,
            },
            store: false,
          }),
        2
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'EMPTY_MODEL_RESPONSE',
          message: 'Gemini Arbitrator returned an empty response.',
        });
      }

      const parsed = JSON.parse(rawText);
      const verdict = {
        identified_letter: String(parsed.identified_letter || 'UNREADABLE'),
        second_resemblance:
          parsed.second_resemblance && String(parsed.second_resemblance).trim() !== ''
            ? String(parsed.second_resemblance).trim()
            : null,
        resemblance_risk: ['none', 'low', 'high'].includes(parsed.resemblance_risk)
          ? parsed.resemblance_risk
          : 'low',
        visible_crack_or_break: Boolean(parsed.visible_crack_or_break),
        internal_self_touch: Boolean(parsed.internal_self_touch),
        halachic_assessment: ['kosher', 'bdieved', 'needs_repair', 'rabbi_review', 'pasul'].includes(
          parsed.halachic_assessment
        )
          ? parsed.halachic_assessment
          : 'rabbi_review',
        reasoning_ka: String(parsed.reasoning_ka || ''),
        confidence:
          typeof parsed.confidence === 'number'
            ? Math.max(0, Math.min(1, parsed.confidence))
            : 0.85,
        model_used: selectedModel,
        source: 'gemini_live',
      };

      return res.json(verdict);
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string; code?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const rawMessage = errorObj?.message || 'Unexpected Gemini Arbitrator error.';

      if (isTransientBusyError(status, rawMessage)) {
        return res.status(503).json({
          error: 'MODEL_TEMPORARILY_BUSY',
          retryable: true,
          message: `${selectedModel} is temporarily busy (503). Uncertain letters remain queued for manual Child Test / retry.`,
        });
      }
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        return res.status(429).json({
          error: 'RESOURCE_EXHAUSTED',
          message:
            'Quota exceeded or paid key required for the selected model. Switch to gemini-4-hydrogen or configure a billing-enabled key in Settings > Secrets.',
        });
      }
      if (status === 401 || status === 403 || rawMessage.includes('API_KEY_INVALID')) {
        return res.status(403).json({
          error: 'API_KEY_INVALID',
          message: 'Invalid or unauthorized Gemini API key. Check Settings > Secrets.',
        });
      }

      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'ARBITRATOR_ERROR',
        message: rawMessage,
      });
    }
  });

  app.post('/api/arbitrator/holistic-audit', async (req, res) => {
    const selectedModel =
      typeof req.body?.model === 'string' && ALLOWED_MODELS.has(req.body.model)
        ? req.body.model
        : 'gemini-4-hydrogen';
    try {
      const { fullPageImageBase64, strips, docType, scriptStyle, expectedLineCount } =
        req.body ?? {};

      if (!fullPageImageBase64 || typeof fullPageImageBase64 !== 'string') {
        return res.status(400).json({
          error: 'MISSING_FULL_PAGE_IMAGE',
          message: 'A downscaled full-page layout image (base64) is required for holistic audit.',
        });
      }
      if (!Array.isArray(strips) || strips.length === 0) {
        return res.status(400).json({
          error: 'MISSING_STRIPS',
          message: 'At least one overlapping horizontal high-res strip is required.',
        });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message:
            'Server GEMINI_API_KEY is not configured. Configure it in Settings > Secrets or enable Offline Preview Mode.',
        });
      }

      const parsedFull = parseDataUrlImage(fullPageImageBase64);
      if (!parsedFull) {
        return res.status(400).json({
          error: 'INVALID_FULL_PAGE_IMAGE',
          message: 'Full-page image data URL could not be decoded.',
        });
      }

      const validStrips: Array<{ index: number; lineRangeHint: string; mimeType: string; data: string }> = [];
      for (const rawStrip of strips.slice(0, 5)) {
        if (!rawStrip || typeof rawStrip.imageBase64 !== 'string') continue;
        const parsedStrip = parseDataUrlImage(rawStrip.imageBase64);
        if (!parsedStrip) continue;
        validStrips.push({
          index: Number(rawStrip.index) || validStrips.length + 1,
          lineRangeHint: String(rawStrip.lineRangeHint || `Strip ${validStrips.length + 1}`),
          mimeType: parsedStrip.mimeType,
          data: parsedStrip.data,
        });
      }

      if (validStrips.length === 0) {
        return res.status(400).json({
          error: 'INVALID_STRIPS',
          message: 'No valid base64 horizontal strip images were provided.',
        });
      }

      const expectedLines =
        typeof expectedLineCount === 'number' && expectedLineCount > 0
          ? Math.round(expectedLineCount)
          : docType === 'mezuzah'
            ? 22
            : 7;

      const scriptHint =
        scriptStyle === 'arizal'
          ? 'Arizal (האריז"ל)'
          : scriptStyle === 'vellish'
            ? 'Vellish / Sephardic (וועליש)'
            : 'Beis Yosef (בית יוסף)';

      const inputParts: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [
        {
          type: 'text',
          text: `Document type: ${String(docType || 'mezuzah')} (expected lines: ${expectedLines}). User-selected script hint: ${scriptHint}. Image 1 below is the full-page parchment layout overview (check total line count, top margin, sirtut ruling, parasha stuma on lines 6-7, and last line placement):`,
        },
        {
          type: 'image',
          mime_type: parsedFull.mimeType,
          data: parsedFull.data,
        },
      ];

      for (const strip of validStrips) {
        inputParts.push({
          type: 'text',
          text: `High-resolution horizontal strip ${strip.index} of ${validStrips.length} (${strip.lineRangeHint}) — inspect every letter literally as written in ink, check Chaserot v'Yeterot, inter-line vertical proximity between descenders and Tagin/ascenders, ink fading, and fragile bridges:`,
        });
        inputParts.push({
          type: 'image',
          mime_type: strip.mimeType,
          data: strip.data,
        });
      }

      inputParts.push({
        type: 'text',
        text: 'Return strictly valid JSON following the schema. Remember: NEVER auto-correct letters from memory; transcribe ONLY what is physically drawn in ink.',
      });

      const interaction = await withTransientRetry(
        () =>
          ai.interactions.create({
            model: selectedModel,
            system_instruction: HOLISTIC_AUDIT_SYSTEM_INSTRUCTION,
            input: inputParts,
            generation_config: {
              thinking_level: resolveThinkingLevel(
                selectedModel,
                selectedModel === 'gemini-4-neon' ? 'medium' : 'low'
              ),
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: HOLISTIC_AUDIT_RESPONSE_SCHEMA,
            },
            store: false,
          }),
        2
      );

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'EMPTY_MODEL_RESPONSE',
          message: 'Holistic STAM Audit returned an empty response.',
        });
      }

      const parsed = JSON.parse(rawText);
      const validStyles = new Set(['beis_yosef', 'arizal', 'vellish']);
      const validRiskTypes = new Set([
        'interline_proximity',
        'ink_fading',
        'possible_dibuk',
        'possible_crack',
        'shape_check',
      ]);
      const validSeverities = new Set(['verify_macro', 'needs_repair', 'rabbi_review', 'pasul']);
      const validWordStatus = new Set(['ok', 'mismatch', 'unclear']);

      const layoutRaw = parsed.layout_audit ?? {};
      const normalized = {
        layout_audit: {
          detected_line_count:
            typeof layoutRaw.detected_line_count === 'number'
              ? Math.max(0, Math.round(layoutRaw.detected_line_count))
              : expectedLines,
          expected_line_count:
            typeof layoutRaw.expected_line_count === 'number' && layoutRaw.expected_line_count > 0
              ? Math.round(layoutRaw.expected_line_count)
              : expectedLines,
          script_style: validStyles.has(layoutRaw.script_style)
            ? layoutRaw.script_style
            : validStyles.has(scriptStyle)
              ? scriptStyle
              : 'beis_yosef',
          parasha_stuma_valid: Boolean(layoutRaw.parasha_stuma_valid),
          last_line_placement_ok: Boolean(layoutRaw.last_line_placement_ok),
          top_margin_warning: Boolean(layoutRaw.top_margin_warning),
          sirtut_visible: Boolean(layoutRaw.sirtut_visible),
          sacred_names_verified_count:
            typeof layoutRaw.sacred_names_verified_count === 'number'
              ? Math.max(0, Math.round(layoutRaw.sacred_names_verified_count))
              : undefined,
          sacred_names_expected_count:
            typeof layoutRaw.sacred_names_expected_count === 'number' &&
            layoutRaw.sacred_names_expected_count > 0
              ? Math.round(layoutRaw.sacred_names_expected_count)
              : docType === 'mezuzah' && expectedLines === 22
                ? 10
                : undefined,
          notes_ka: String(layoutRaw.notes_ka || ''),
        },
        literal_line_transcriptions: Array.isArray(parsed.literal_line_transcriptions)
          ? parsed.literal_line_transcriptions
              .map((entry: Record<string, unknown>, idx: number) => ({
                line_number:
                  typeof entry?.line_number === 'number' ? Math.round(entry.line_number) : idx + 1,
                literal_text: String(entry?.literal_text || '').trim(),
              }))
              .filter((e: { line_number: number; literal_text: string }) => e.line_number > 0)
              .sort((a: { line_number: number }, b: { line_number: number }) => a.line_number - b.line_number)
          : [],
        critical_words_check: Array.isArray(parsed.critical_words_check)
          ? parsed.critical_words_check.map((w: Record<string, unknown>, idx: number) => ({
              line_number: typeof w?.line_number === 'number' ? Math.round(w.line_number) : idx + 1,
              word_hebrew: String(w?.word_hebrew || ''),
              expected_spelling: String(w?.expected_spelling || w?.word_hebrew || ''),
              observed_spelling: String(w?.observed_spelling || ''),
              status: validWordStatus.has(String(w?.status)) ? String(w.status) : 'unclear',
              note_ka: String(w?.note_ka || ''),
            }))
          : [],
        visual_risk_spots: Array.isArray(parsed.visual_risk_spots)
          ? parsed.visual_risk_spots.map((spot: Record<string, unknown>, idx: number) => ({
              id: `holistic-risk-${idx + 1}`,
              line_number: typeof spot?.line_number === 'number' ? Math.round(spot.line_number) : 1,
              word_hebrew: String(spot?.word_hebrew || ''),
              risk_type: validRiskTypes.has(String(spot?.risk_type))
                ? String(spot.risk_type)
                : 'shape_check',
              severity: validSeverities.has(String(spot?.severity))
                ? String(spot.severity)
                : 'verify_macro',
              note_ka: String(spot?.note_ka || ''),
              approx_x_pct:
                typeof spot?.approx_x_pct === 'number'
                  ? Math.max(0, Math.min(100, spot.approx_x_pct))
                  : 50,
              approx_y_pct:
                typeof spot?.approx_y_pct === 'number'
                  ? Math.max(0, Math.min(100, spot.approx_y_pct))
                  : 50,
            }))
          : [],
        summary_ka: String(parsed.summary_ka || ''),
        model_used: selectedModel,
        source: 'gemini_live',
        strips_analyzed: validStrips.length,
      };

      return res.json(normalized);
    } catch (err: unknown) {
      const errorObj = err as { status?: number; message?: string; code?: string };
      const status = typeof errorObj?.status === 'number' ? errorObj.status : 500;
      const rawMessage = errorObj?.message || 'Unexpected Holistic STAM Audit error.';

      if (isTransientBusyError(status, rawMessage)) {
        return res.status(503).json({
          error: 'MODEL_TEMPORARILY_BUSY',
          retryable: true,
          message: `${selectedModel} is temporarily busy (503). Local Stage 1–3 layout & diagnostic metrics are preserved — please retry shortly or review manually.`,
        });
      }
      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        return res.status(429).json({
          error: 'RESOURCE_EXHAUSTED',
          message:
            'Quota exceeded or paid key required for the selected model. Switch to gemini-4-hydrogen or configure a billing-enabled key in Settings > Secrets.',
        });
      }
      if (status === 401 || status === 403 || rawMessage.includes('API_KEY_INVALID')) {
        return res.status(403).json({
          error: 'API_KEY_INVALID',
          message: 'Invalid or unauthorized Gemini API key. Check Settings > Secrets.',
        });
      }

      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'HOLISTIC_AUDIT_ERROR',
        message: rawMessage,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`K'tav Vault Studio running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

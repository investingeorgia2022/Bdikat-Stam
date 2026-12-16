import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-4-neon']);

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/arbitrator/health', (_req, res) => {
    const client = getGeminiClient();
    res.json({
      configured: Boolean(client),
      defaultModel: 'gemini-4-hydrogen',
      supportedModels: ['gemini-4-hydrogen', 'gemini-4-neon'],
    });
  });

  app.post('/api/arbitrator/evaluate', async (req, res) => {
    try {
      const { compositeImageBase64, scriptStyle, model } = req.body ?? {};
      if (!compositeImageBase64 || typeof compositeImageBase64 !== 'string') {
        return res.status(400).json({
          error: 'MISSING_IMAGE',
          message: 'A 384x192 base64 PNG side-by-side composite image is required.',
        });
      }

      const selectedModel =
        typeof model === 'string' && ALLOWED_MODELS.has(model) ? model : 'gemini-4-hydrogen';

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

      const interaction = await ai.interactions.create({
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
          thinking_level: selectedModel === 'gemini-4-hydrogen' ? 'low' : 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ARBITRATOR_RESPONSE_SCHEMA,
        },
        store: false,
      });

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

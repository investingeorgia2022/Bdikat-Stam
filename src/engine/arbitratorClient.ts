import type {
  ArbitratorMode,
  ArbitratorModel,
  ArbitratorVerdict,
  LetterAnomaly,
  ScriptStyle,
} from '../types/stam';
import { measureAsyncPhase } from './perfTracer';

export interface ArbitratorHealth {
  configured: boolean;
  defaultModel: ArbitratorModel;
  supportedModels: ArbitratorModel[];
}

export async function fetchArbitratorHealth(): Promise<ArbitratorHealth> {
  try {
    const res = await fetch('/api/arbitrator/health');
    if (!res.ok) {
      return {
        configured: false,
        defaultModel: 'gemini-4-hydrogen',
        supportedModels: ['gemini-4-hydrogen', 'gemini-4-neon'],
      };
    }
    return (await res.json()) as ArbitratorHealth;
  } catch {
    return {
      configured: false,
      defaultModel: 'gemini-4-hydrogen',
      supportedModels: ['gemini-4-hydrogen', 'gemini-4-neon'],
    };
  }
}

/**
 * Explicit Offline Preview evaluation (ONLY used when user explicitly selects "Offline Preview" mode).
 * Never silently masks real Gemini API errors.
 */
function evaluateOfflinePreview(
  anomaly: LetterAnomaly,
  model: ArbitratorModel
): ArbitratorVerdict {
  if (anomaly.anomaly_type === 'body_dibuk') {
    return {
      identified_letter: 'UNREADABLE',
      second_resemblance: anomaly.detected_char || null,
      resemblance_risk: 'high',
      visible_crack_or_break: false,
      internal_self_touch: false,
      halachic_assessment: 'pasul',
      reasoning_ka:
        'იზოლირებულ გამოსახულებაზე ფიქსირდება მელნის სქელი შეერთება — დიბუკი (דיבוק), რომელიც არღვევს მუკაფ გვილის (מוקף גוויל) წესს. (Offline Preview)',
      confidence: 0.96,
      model_used: model,
      source: 'offline_preview',
    };
  }
  if (anomaly.anomaly_type === 'hefsek_crack') {
    return {
      identified_letter: anomaly.detected_char || 'UNREADABLE',
      second_resemblance: null,
      resemblance_risk: 'high',
      visible_crack_or_break: true,
      internal_self_touch: false,
      halachic_assessment: anomaly.kesidran_irreparable ? 'pasul' : 'needs_repair',
      reasoning_ka:
        'ასოს ძირითად ღერძზე ჩანს მელნის წყვეტა — ჰეფსეკი (הפסק/שבר). ბავშვის ტესტში წაკითხვა საეჭვოა და საჭიროებს დაუყოვნებლივ ჰალახურ შეფასებას. (Offline Preview)',
      confidence: 0.93,
      model_used: model,
      source: 'offline_preview',
    };
  }
  if (anomaly.anomaly_type === 'internal_touch') {
    return {
      identified_letter: 'ח',
      second_resemblance: 'ה',
      resemblance_risk: 'high',
      visible_crack_or_break: false,
      internal_self_touch: true,
      halachic_assessment: anomaly.is_sacred_name ? 'rabbi_review' : 'pasul',
      reasoning_ka:
        'მარცხენა ფეხი ეხება ზედა თაღს, რის გამოც იზოლირებული ასო „ה“ აღიქმება როგორც „ח“ (נגיעה פנימית). საჭიროა რაბინული აუდიტი (שאלת רב). (Offline Preview)',
      confidence: 0.91,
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
      halachic_assessment: 'needs_repair',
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
    resemblance_risk: 'high',
    visible_crack_or_break: false,
    internal_self_touch: false,
    halachic_assessment: 'rabbi_review',
    reasoning_ka:
      'მარჯვენა ზედა კუთხე (תג/עקב) ოდნავ მომრგვალებულია, რაც ქმნის მსგავსების რისკს წყვილთან (ד/ר). რეკომენდებულია ბავშვის ტესტი (תינוק דלא חכים ולא טיפש). (Offline Preview)',
    confidence: 0.86,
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
): Promise<{ verdict?: ArbitratorVerdict; error?: string }> {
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

    const data = await res.json();
    if (!res.ok) {
      return { error: data?.message || `Arbitrator HTTP ${res.status}` };
    }
    return { verdict: data as ArbitratorVerdict };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { error: 'Gemini Arbitrator request timed out after 25s.' };
    }
    return { error: err instanceof Error ? err.message : 'Network error calling Gemini Arbitrator.' };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

/**
 * Stage 4: Rate-limited concurrent queue (max 4 parallel requests) for ONLY escalated letters.
 * Includes phase timing logs and cancellation support.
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
}> {
  const queue = anomalies.filter(
    (a) => a.anomaly_type !== 'chaser_missing' && (Boolean(a.composite_384_b64) || Boolean(ensureAnomalyCrop))
  );
  const results = new Map<string, ArbitratorVerdict>();
  const errors: string[] = [];
  const total = queue.length;
  let completed = 0;
  let cursor = 0;

  onProgress(0, total);
  if (total === 0) return { results, errors };

  return measureAsyncPhase(
    'Stage 4: Blind Arbitrator Queue',
    async () => {
      const MAX_PARALLEL = 4;

      const worker = async () => {
        while (cursor < total) {
          if (isCancelled?.()) return;
          const idx = cursor++;
          let anomaly = queue[idx];
          if (!anomaly.composite_384_b64 && ensureAnomalyCrop) {
            anomaly = ensureAnomalyCrop(anomaly);
          }
          const { verdict, error } = await evaluateSingleLetterBlind(
            anomaly,
            scriptStyle,
            model,
            mode
          );
          if (isCancelled?.()) return;
          if (verdict) {
            results.set(anomaly.id, verdict);
          } else if (error) {
            if (!errors.includes(error)) errors.push(error);
          }
          completed++;
          onProgress(completed, total);
        }
      };

      const workers = Array.from({ length: Math.min(MAX_PARALLEL, total) }, () => worker());
      await Promise.all(workers);

      return { results, errors };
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

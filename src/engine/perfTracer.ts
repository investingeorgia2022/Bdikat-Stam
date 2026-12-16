/**
 * Lightweight browser performance instrumentation & cooperative main-thread yielding
 * for K'tav Vault Studio's 4-Stage STAM Inspection Pipeline and IndexedDB persistence.
 */

export interface PhaseTimingRecord {
  phase: string;
  durationMs: number;
  meta?: string;
}

const LOG_PREFIX = '[KtavPerf]';

/**
 * Yields control back to the browser event loop so touch/pointer input,
 * paint frames, and the progressive parchment scan veil stay smooth at 60fps.
 */
export function yieldToMain(useRaf = false): Promise<void> {
  return new Promise((resolve) => {
    if (useRaf && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });
}

/**
 * Lightweight phase tracer backed by console.time/timeEnd + performance.now().
 */
export class PipelinePerfTracer {
  private readonly runLabel: string;
  private readonly runStart: number;
  private readonly records: PhaseTimingRecord[] = [];
  private activePhase: { name: string; label: string; start: number } | null = null;

  constructor(runLabel: string) {
    this.runLabel = runLabel;
    this.runStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  startPhase(name: string): void {
    if (this.activePhase) {
      this.endPhase();
    }
    const label = `${LOG_PREFIX} ${this.runLabel} · ${name}`;
    try {
      console.time(label);
    } catch {
      // Ignore if duplicate timer label exists
    }
    this.activePhase = {
      name,
      label,
      start: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
  }

  endPhase(meta?: string): number {
    if (!this.activePhase) return 0;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationMs = Math.round((now - this.activePhase.start) * 10) / 10;
    try {
      console.timeEnd(this.activePhase.label);
    } catch {
      // Ignore timer mismatch
    }
    this.records.push({ phase: this.activePhase.name, durationMs, meta });
    this.activePhase = null;
    return durationMs;
  }

  finish(): PhaseTimingRecord[] {
    if (this.activePhase) {
      this.endPhase();
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const totalMs = Math.round((now - this.runStart) * 10) / 10;
    const summary = this.records
      .map((r) => `${r.phase}: ${r.durationMs}ms${r.meta ? ` (${r.meta})` : ''}`)
      .join(' | ');
    console.info(`${LOG_PREFIX} ${this.runLabel} TOTAL ${totalMs}ms -> ${summary}`);
    return [...this.records];
  }
}

/**
 * Simple helper for standalone async operations (e.g. IndexedDB writes, Stage 4 queue).
 */
export async function measureAsyncPhase<T>(
  phaseName: string,
  fn: () => Promise<T>,
  meta?: string
): Promise<T> {
  const label = `${LOG_PREFIX} ${phaseName}${meta ? ` (${meta})` : ''}`;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    console.time(label);
  } catch {
    // ignore
  }
  try {
    return await fn();
  } finally {
    try {
      console.timeEnd(label);
    } catch {
      const elapsed = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;
      console.info(`${label}: ${elapsed}ms`);
    }
  }
}

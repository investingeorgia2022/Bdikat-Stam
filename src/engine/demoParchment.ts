import type { DocumentType, EngineSettings, ScriptStyle } from '../types/stam';
import {
  SCRIPT_PROFILES,
  getCanonicalLinesForDoc,
  isSacredWord,
} from '../halacha/canonicalTexts';

export interface DemoGlyphTruth {
  lineIndex: number;
  rtlIndexInLine: number;
  globalIndex: number;
  char: string;
  x: number;
  y: number;
  w: number;
  h: number;
  isSacredName: boolean;
  sacredWord?: string;
  injectedDefect?: 'body_dibuk' | 'tagin_contact' | 'hefsek_crack' | 'internal_touch' | 'confusable_dr';
}

export interface DemoSpecimenResult {
  canvas: HTMLCanvasElement;
  dataUrl: string;
  width: number;
  height: number;
  glyphs: DemoGlyphTruth[];
}

/**
 * Generates a realistic high-DPI parchment specimen canvas (1240x760) with:
 * - Warm organic calfskin Klaf texture, slight vignette, subtle ruled Sirtut (שרטוט) scoring lines
 * - Authentic Frank Ruhl Libre / STAM strokes rendered RTL with Tagin crowns
 * - Genuine pixel-level defects so Stage 1 & Stage 2 CV detect them directly from pixels:
 *   1. Body Dibuk (thick ink bridge fusing two adjacent letters)
 *   2. Hairline Hefsek Crack (thin parchment fissure slicing through a stem)
 *   3. Tagin-only upper crown contact
 *   4. Internal self-touch on ה (leg bridged to roof, resembling ח)
 *   5. Confusable rounded ד resembling ר
 *   6. Sacred Divine Names (יהוה / אלהים)
 */
export function generateDemoParchment(
  docType: DocumentType,
  scriptStyle: ScriptStyle,
  tefillinParshaPreset?: EngineSettings['tefillinParshaPreset']
): DemoSpecimenResult {
  const width = 1240;
  const height = 760;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // 1. Aged calfskin parchment base gradient
  const grad = ctx.createRadialGradient(
    width * 0.48,
    height * 0.45,
    80,
    width * 0.5,
    height * 0.5,
    width * 0.72
  );
  grad.addColorStop(0, '#F5EBCD');
  grad.addColorStop(0.55, '#EFE1BA');
  grad.addColorStop(1, '#E2CFA0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. Deterministic subtle parchment grain & calfskin pores
  let seed = docType.length * 137 + scriptStyle.length * 41;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 4200; i++) {
    const px = rand() * width;
    const py = rand() * height;
    const alpha = rand() * 0.065;
    ctx.fillStyle = rand() > 0.5 ? `rgba(120, 88, 42, ${alpha})` : `rgba(255, 250, 235, ${alpha})`;
    ctx.fillRect(px, py, 2, 2);
  }

  // Subtle parchment border & vertical margin scoring (שרטוט)
  ctx.strokeStyle = 'rgba(138, 108, 66, 0.24)';
  ctx.lineWidth = 1;
  ctx.strokeRect(48, 36, width - 96, height - 72);

  const scriptProfile = SCRIPT_PROFILES[scriptStyle];
  // Render a crisp 5-line macro preview section so 78px STAM strokes stay sharp inside 1240x760
  const lines = getCanonicalLinesForDoc(docType, tefillinParshaPreset).slice(0, 5);

  const topStart = 128;
  const lineSpacing = 122;
  const rightMargin = width - 92;

  // Draw horizontal Sirtut (שרטוט) scoring lines above each line of script
  lines.forEach((_, idx) => {
    const yRule = topStart + idx * lineSpacing - 58;
    ctx.beginPath();
    ctx.moveTo(56, yRule);
    ctx.lineTo(width - 56, yRule);
    ctx.strokeStyle = 'rgba(130, 99, 58, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // Font settings tailored to script tradition
  const fontSize = scriptStyle === 'vellish' ? 74 : 78;
  const fontFamily =
    scriptStyle === 'arizal'
      ? '"David Libre", "Frank Ruhl Libre", serif'
      : '"Frank Ruhl Libre", "David Libre", serif';
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'right';

  const glyphs: DemoGlyphTruth[] = [];
  let globalIdx = 0;

  // Pick specific indices for realistic Halachic test cases
  const dibukTarget = { line: 1, indexInLine: 6 }; // thick ink bridge between 6 and 7
  const crackTarget = { line: 2, indexInLine: 4 }; // hairline Hefsek crack
  const taginTarget = { line: 0, indexInLine: 2 }; // upper Tagin crown contact
  const internalTouchTarget = { line: 0, indexInLine: 11 }; // ה leg touching roof (inside/near Sacred Name!)
  const confusableTarget = { line: 3, indexInLine: 7 }; // rounded ד -> ר

  lines.forEach((line, lineIdx) => {
    const baselineY = topStart + lineIdx * lineSpacing;
    let cursorX = rightMargin;
    let rtlInLine = 0;
    const words = line.trim().split(/\s+/);

    words.forEach((word, wIdx) => {
      const prevWord = wIdx > 0 ? words[wIdx - 1] : undefined;
      const nextWord = wIdx + 1 < words.length ? words[wIdx + 1] : undefined;
      const sacred = isSacredWord(word, prevWord, nextWord);
      const chars = Array.from(word).filter((c) => /[\u05D0-\u05EA]/.test(c));

      chars.forEach((ch, cIdx) => {
        const metrics = ctx.measureText(ch);
        const charW = Math.max(22, Math.round(metrics.width));
        const charH = Math.round(fontSize * 0.78);
        const drawX = cursorX;
        const leftX = drawX - charW;
        const topY = baselineY - charH + 8;

        // Iron-gall STAM ink (very deep charcoal-black)
        ctx.fillStyle = '#15120F';
        ctx.fillText(ch, drawX, baselineY);

        // Draw delicate Tagin crowns on שעטנ"ז ג"ץ
        if (scriptProfile.tripleTaginLetters.includes(ch)) {
          ctx.strokeStyle = '#191511';
          ctx.lineWidth = 1.6;
          for (let t = 0; t < 3; t++) {
            const tx = leftX + charW * (0.28 + t * 0.22);
            ctx.beginPath();
            ctx.moveTo(tx, topY + 6);
            ctx.lineTo(tx - 1 + t, topY - 10);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(tx - 1 + t, topY - 11, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (scriptProfile.singleTaginLetters.includes(ch)) {
          ctx.strokeStyle = '#191511';
          ctx.lineWidth = 1.5;
          const tx = leftX + charW * 0.35;
          ctx.beginPath();
          ctx.moveTo(tx, topY + 6);
          ctx.lineTo(tx - 2, topY - 8);
          ctx.stroke();
        }

        let injectedDefect: DemoGlyphTruth['injectedDefect'];

        // Inject Defect 1: Body Dibuk (thick ink bridge extending left to fuse with next letter)
        if (lineIdx === dibukTarget.line && rtlInLine === dibukTarget.indexInLine && cIdx < chars.length - 1) {
          injectedDefect = 'body_dibuk';
          ctx.fillStyle = '#15120F';
          ctx.fillRect(leftX - 18, topY + charH * 0.36, 26, 12);
        }

        // Inject Defect 2: Hairline Hefsek Crack (thin parchment break splitting the glyph)
        if (lineIdx === crackTarget.line && rtlInLine === crackTarget.indexInLine) {
          injectedDefect = 'hefsek_crack';
          ctx.strokeStyle = '#EFE1BA';
          ctx.lineWidth = 4.2;
          ctx.beginPath();
          ctx.moveTo(leftX - 3, topY + charH * 0.48);
          ctx.lineTo(drawX + 3, topY + charH * 0.56);
          ctx.stroke();
        }

        // Inject Defect 3: Tagin-Only Upper Crown Contact (thin top stroke touching neighbor)
        if (lineIdx === taginTarget.line && rtlInLine === taginTarget.indexInLine) {
          injectedDefect = 'tagin_contact';
          ctx.strokeStyle = '#15120F';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(leftX + 4, topY - 6);
          ctx.lineTo(leftX - 18, topY - 4);
          ctx.stroke();
        }

        // Inject Defect 4: Internal Self-Touch (bridging left leg of ה to roof, making it resemble ח)
        if (
          (lineIdx === internalTouchTarget.line && rtlInLine === internalTouchTarget.indexInLine) ||
          (lineIdx === 0 && ch === 'ה' && sacred && !glyphs.some((g) => g.injectedDefect === 'internal_touch'))
        ) {
          injectedDefect = 'internal_touch';
          ctx.fillStyle = '#15120F';
          ctx.fillRect(leftX + charW * 0.16, topY + 8, 6, 20);
        }

        // Inject Defect 5: Confusable Dalet/Resh shoulder softening
        if (lineIdx === confusableTarget.line && rtlInLine === confusableTarget.indexInLine) {
          injectedDefect = 'confusable_dr';
          // Slightly round right shoulder with parchment tone
          ctx.fillStyle = '#EFE1BA';
          ctx.fillRect(drawX - 5, topY + 4, 7, 10);
        }

        glyphs.push({
          lineIndex: lineIdx,
          rtlIndexInLine: rtlInLine,
          globalIndex: globalIdx,
          char: ch,
          x: Math.max(0, leftX - 4),
          y: Math.max(0, topY - 12),
          w: charW + 8,
          h: charH + 18,
          isSacredName: sacred,
          sacredWord: sacred ? word : undefined,
          injectedDefect,
        });

        // Advance RTL with crisp inter-letter spacing (tighter on dibukTarget so components merge naturally)
        const interLetterGap =
          injectedDefect === 'body_dibuk' ? 4 : injectedDefect === 'tagin_contact' ? 7 : 12;
        cursorX -= charW + interLetterGap;
        rtlInLine++;
        globalIdx++;
      });

      // Space between words (except after last word)
      if (wIdx < words.length - 1) {
        cursorX -= 34;
      }
    });
  });

  // Subtle parchment corner shadow / studio lighting authenticity
  const edgeShade = ctx.createLinearGradient(0, 0, width, height);
  edgeShade.addColorStop(0, 'rgba(255,255,255,0.06)');
  edgeShade.addColorStop(0.5, 'rgba(0,0,0,0)');
  edgeShade.addColorStop(1, 'rgba(65,45,20,0.07)');
  ctx.fillStyle = edgeShade;
  ctx.fillRect(0, 0, width, height);

  return {
    canvas,
    dataUrl: canvas.toDataURL('image/png'),
    width,
    height,
    glyphs,
  };
}

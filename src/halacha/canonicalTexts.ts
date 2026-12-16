import type { DocumentType, EngineSettings, ScriptStyle } from '../types/stam';

// 28 Classes: 27 Hebrew letters (22 standard + 5 final forms) + class 27 DAMAGED
export const STAM_CLASSES: readonly string[] = [
  'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י',
  'כ', 'ך', 'ל', 'מ', 'ם', 'נ', 'ן', 'ס', 'ע', 'פ',
  'ף', 'צ', 'ץ', 'ק', 'ר', 'ש', 'ת', 'DAMAGED',
] as const;

export const CLASS_CHAR_TO_INDEX: Record<string, number> = Object.fromEntries(
  STAM_CLASSES.map((c, idx) => [c, idx])
);

/**
 * Unconditionally non-erasable Sacred Divine Names (שמות הקודש שאינם נמחקים).
 * NOTE: Bare "אל" is intentionally excluded from unconditional matching because
 * it is also the common Hebrew preposition "to/toward" (e.g. "אל מצותי", "אל ארץ").
 * Divine "אל" is detected contextually in `isSacredWord`.
 */
export const SACRED_NAMES: readonly string[] = [
  'יהוה',
  'אדני',
  'אלהים',
  'אלהיכם',
  'אלהינו',
  'אלהיך',
  'אלוה',
  'שדי',
  'צבאות',
] as const;

export const CORE_SEVEN_NAMES = ['יהוה', 'אדני', 'אל', 'אלוה', 'אלהים', 'שדי', 'צבאות'] as const;

// Divine epithets that confirm "אל" is the Sacred Name rather than the preposition "to"
const DIVINE_EL_NEXT_WORDS = new Set([
  'עליון',
  'שדי',
  'חי',
  'קנא',
  'רחום',
  'חנון',
  'גדול',
  'הגדול',
  'אלהים',
  'אלהי',
  'ישראל',
  'עולם',
  'דעות',
  'נקמות',
  'האלים',
  'גבור',
  'נורא',
  'נאמן',
  'אמונה',
  'מסתתר',
  'ישועתי',
  'רואי',
  'בית',
]);

const DIVINE_EL_PREV_WORDS = new Set(['האל', 'לאל', 'כאל']);

// All 12 classical Halachic confusable letter pairs
export const CONFUSABLE_PAIRS: Record<string, string[]> = {
  'ד': ['ר', 'ך'],
  'ר': ['ד', 'ך'],
  'ב': ['כ'],
  'כ': ['ב', 'נ', 'פ'],
  'ה': ['ח', 'ת'],
  'ח': ['ה', 'ת'],
  'ת': ['ח', 'ה'],
  'ו': ['ז', 'י', 'ן'],
  'ז': ['ו', 'ן'],
  'י': ['ו'],
  'ן': ['ו', 'ז'],
  'ם': ['ס', 'ט'],
  'ס': ['ם'],
  'נ': ['כ', 'ג'],
  'ג': ['נ'],
  'ע': ['צ'],
  'צ': ['ע'],
  'פ': ['כ'],
  'ט': ['ם'],
};

export interface ScriptProfile {
  id: ScriptStyle;
  hebrewName: string;
  labelKa: string;
  labelEn: string;
  tripleTaginLetters: string[]; // שעטנ"ז ג"ץ
  singleTaginLetters: string[]; // בד"ק חי"ה (Arizal / Beis Yosef customs)
  dibukWidthTolerance: number;
  minCrownClearanceRatio: number;
  notesKa: string;
}

export const SCRIPT_PROFILES: Record<ScriptStyle, ScriptProfile> = {
  beis_yosef: {
    id: 'beis_yosef',
    hebrewName: 'כתב בית יוסף',
    labelKa: 'ბეის იოსეფი (בית יוסף)',
    labelEn: 'Beis Yosef (Ashkenaz)',
    tripleTaginLetters: ['ש', 'ע', 'ט', 'נ', 'ז', 'ג', 'ץ', 'צ'],
    singleTaginLetters: ['ב', 'ד', 'ק', 'ח', 'י', 'ה'],
    dibukWidthTolerance: 1.72,
    minCrownClearanceRatio: 0.14,
    notesKa: 'აშკენაზური კლასიკური ტრადიცია — მკვეთრი კუთხეები, სრული שעטנ"ז ג"ץ ტაგინები.',
  },
  arizal: {
    id: 'arizal',
    hebrewName: 'כתב האריז"ל',
    labelKa: 'არიზალი (האריז"ל)',
    labelEn: 'Arizal (Chabad / Chassidic)',
    tripleTaginLetters: ['ש', 'ע', 'ט', 'נ', 'ז', 'ג', 'ץ', 'צ'],
    singleTaginLetters: ['ב', 'ד', 'ק', 'ח', 'י', 'ה'],
    dibukWidthTolerance: 1.68,
    minCrownClearanceRatio: 0.16,
    notesKa: 'ქაბალისტური არიზალის ტრადიცია — დახვეწილი იუდის კუდი (קוצו של יו"ד) და בד"ק חי"ה გვირგვინები.',
  },
  vellish: {
    id: 'vellish',
    hebrewName: 'כתב וועליש (ספרדי)',
    labelKa: 'ველიში / სეფარდული (וועליש)',
    labelEn: 'Vellish (Sephardic)',
    tripleTaginLetters: ['ש', 'ע', 'ט', 'נ', 'ז', 'ג', 'ץ', 'צ'],
    singleTaginLetters: [],
    dibukWidthTolerance: 1.78,
    minCrownClearanceRatio: 0.12,
    notesKa: 'სეფარდული ტრადიცია — შედარებით რბილი ჰორიზონტალური თაღები და ზომიერი სიგანის პროპორციები.',
  },
};

export interface TefillinParshaSpec {
  id: EngineSettings['tefillinParshaPreset'];
  hebrewName: string;
  sourceRef: string;
  lines: string[];
}

/**
 * Complete canonical Masoretic STAM text of all 4 Tefillin Parshiot
 * (קדש לי, והיה כי יביאך, שמע, והיה אם שמוע) with exact Chaserot v'Yeterot orthography.
 */
export const TEFILLIN_PARSHIOT: Record<EngineSettings['tefillinParshaPreset'], TefillinParshaSpec> = {
  kadesh: {
    id: 'kadesh',
    hebrewName: 'קדש לי (שמות יג:א-י)',
    sourceRef: 'Exodus 13:1–10',
    lines: [
      'וידבר יהוה אל משה לאמר קדש לי כל בכור פטר כל רחם בבני ישראל',
      'באדם ובבהמה לי הוא ויאמר משה אל העם זכור את היום הזה אשר יצאתם',
      'ממצרים מבית עבדים כי בחזק יד הוציא יהוה אתכם מזה ולא יאכל חמץ',
      'היום אתם יצאים בחדש האביב והיה כי יביאך יהוה אל ארץ הכנעני',
      'והחתי והאמרי והחוי והיבוסי אשר נשבע לאבתיך לתת לך ארץ זבת חלב',
      'ודבש ועבדת את העבדה הזאת בחדש הזה שבעת ימים תאכל מצת וביום',
      'השביעי חג ליהוה מצות יאכל את שבעת הימים ולא יראה לך חמץ ולא',
      'יראה לך שאר בכל גבלך והגדת לבנך ביום ההוא לאמר בעבור זה עשה',
      'יהוה לי בצאתי ממצרים והיה לך לאות על ידך ולזכרון בין עיניך למען',
      'תהיה תורת יהוה בפיך כי ביד חזקה הוצאך יהוה ממצרים ושמרת את',
      'החקה הזאת למועדה מימים ימימה',
    ],
  },
  vehaya_ki: {
    id: 'vehaya_ki',
    hebrewName: 'והיה כי יביאך (שמות יג:יא-טז)',
    sourceRef: 'Exodus 13:11–16',
    lines: [
      'והיה כי יבאך יהוה אל ארץ הכנעני כאשר נשבע לך ולאבתיך ונתנה לך',
      'והעברת כל פטר רחם ליהוה וכל פטר שגר בהמה אשר יהיה לך הזכרים',
      'ליהוה וכל פטר חמר תפדה בשה ואם לא תפדה וערפתו וכל בכור אדם',
      'בבניך תפדה והיה כי ישאלך בנך מחר לאמר מה זאת ואמרת אליו בחזק',
      'יד הוציאנו יהוה ממצרים מבית עבדים ויהי כי הקשה פרעה לשלחנו',
      'ויהרג יהוה כל בכור בארץ מצרים מבכר אדם ועד בכור בהמה על כן אני',
      'זבח ליהוה כל פטר רחם הזכרים וכל בכור בני אפדה והיה לאות על ידכה',
      'ולטוטפת בין עיניך כי בחזק יד הוציאנו יהוה ממצרים',
    ],
  },
  shema: {
    id: 'shema',
    hebrewName: 'שמע ישראל (דברים ו:ד-ט)',
    sourceRef: 'Deuteronomy 6:4–9',
    lines: [
      'שמע ישראל יהוה אלהינו יהוה אחד',
      'ואהבת את יהוה אלהיך בכל לבבך ובכל נפשך',
      'ובכל מאדך והיו הדברים האלה אשר אנכי מצוך',
      'היום על לבבך ושננתם לבניך ודברת בם בשבתך',
      'בביתך ובלכתך בדרך ובשכבך ובקומך וקשרתם',
      'לאות על ידך והיו לטטפת בין עיניך וכתבתם',
      'על מזזות ביתך ובשעריך',
    ],
  },
  vehaya_im: {
    id: 'vehaya_im',
    hebrewName: 'והיה אם שמוע (דברים יא:יג-כא)',
    sourceRef: 'Deuteronomy 11:13–21',
    lines: [
      'והיה אם שמע תשמעו אל מצותי אשר אנכי מצוה אתכם',
      'היום לאהבה את יהוה אלהיכם ולעבדו בכל לבבכם ובכל',
      'נפשכם ונתתי מטר ארצכם בעתו יורה ומלקוש ואספת',
      'דגנך ותירשך ויצהרך ונתתי עשב בשדך לבהמתך ואכלת',
      'ושבעת השמרו לכם פן יפתה לבבכם וסרתם ועבדתם',
      'אלהים אחרים והשתחויתם להם וחרה אף יהוה בכם',
      'ועצר את השמים ולא יהיה מטר והאדמה לא תתן',
      'את יבולה ואבדתם מהרה מעל הארץ הטבה אשר יהוה',
      'נתן לכם ושמתם את דברי אלה על לבבכם ועל נפשכם',
      'וקשרתם אתם לאות על ידכם והיו לטוטפת בין עיניכם',
      'ולמדתם אתם את בניכם לדבר בם בשבתך בביתך',
      'ובלכתך בדרך ובשכבך ובקומך וכתבתם על מזוזות',
      'ביתך ובשעריך למען ירבו ימיכם וימי בניכם על האדמה',
      'אשר נשבע יהוה לאבתיכם לתת להם כימי השמים',
      'על הארץ',
    ],
  },
};

/**
 * Complete canonical 22-line Mezuzah text (שמע + והיה אם שמוע · 713 letters)
 * following the traditional 22-line Ashkenaz/Sefard Mezuzah layout ending on "על הארץ".
 */
export const MEZUZAH_22_LINES: string[] = [
  ...TEFILLIN_PARSHIOT.shema.lines,
  ...TEFILLIN_PARSHIOT.vehaya_im.lines,
];

export interface DocumentPreset {
  id: DocumentType;
  hebrewName: string;
  labelKa: string;
  labelEn: string;
  linesSpec: string;
  kesidranStrict: boolean;
  canonicalLines: string[];
  layoutNotesKa: string;
}

export const DOCUMENT_PRESETS: Record<DocumentType, DocumentPreset> = {
  mezuzah: {
    id: 'mezuzah',
    hebrewName: 'מזוזה (22 שורות)',
    labelKa: 'მეზუზა (מזוזה)',
    labelEn: 'Mezuzah (22 Lines)',
    linesSpec: '22 שורות · שמע + והיה אם שמוע · 713 אותיות · שד"י',
    kesidranStrict: true,
    canonicalLines: MEZUZAH_22_LINES,
    layoutNotesKa:
      'ზუსტად 22 ხაზი (713 ასო), ღია/დახურული პარაშას წესი (פתוחה/סתומה), უკანა მხარეს შადაი (שד"י). შემოწმება ყოველ 3.5 წელში (7 წელში 2-ჯერ).',
  },
  tefillin_yad: {
    id: 'tefillin_yad',
    hebrewName: 'תפילין של יד',
    labelKa: 'თფილინ შელ იად (תפילין של יד)',
    labelEn: 'Tefillin Shel Yad',
    linesSpec: '1 קלף · 4 פרשיות מלאות (קדש, והיה כי יביאך, שמע, והיה אם שמוע)',
    kesidranStrict: true,
    canonicalLines: [
      ...TEFILLIN_PARSHIOT.kadesh.lines,
      ...TEFILLIN_PARSHIOT.vehaya_ki.lines,
      ...TEFILLIN_PARSHIOT.shema.lines,
      ...TEFILLIN_PARSHIOT.vehaya_im.lines,
    ],
    layoutNotesKa:
      'ერთიანი პერგამენტი 4 სრული პარაშით (קדש, והיה כי יביאך, שמע, והיה אם שמוע). მოითხოვს მკაცრ კესიდრანს (כסדרן) და ბათიმ/რეცუოთის ფიზიკურ აუდიტს.',
  },
  tefillin_rosh: {
    id: 'tefillin_rosh',
    hebrewName: 'תפילין של ראש',
    labelKa: 'თფილინ შელ როშ (תפילין של ראש)',
    labelEn: 'Tefillin Shel Rosh',
    linesSpec: '4 בתים נפרדים · 4 פרשיות מלאות · שין של 3 ושל 4 ראשים',
    kesidranStrict: true,
    canonicalLines: [
      ...TEFILLIN_PARSHIOT.kadesh.lines,
      ...TEFILLIN_PARSHIOT.vehaya_ki.lines,
      ...TEFILLIN_PARSHIOT.shema.lines,
      ...TEFILLIN_PARSHIOT.vehaya_im.lines,
    ],
    layoutNotesKa:
      '4 განცალკევებული პერგამენტი 4 განყოფილებაში. 3-თავიანი და 4-თავიანი შინი (שין), ריבוע, תיתורא, מעברתא, გიდინი და რეცუოთი.',
  },
  sefer_torah: {
    id: 'sefer_torah',
    hebrewName: 'ספר תורה (245 עמודים)',
    labelKa: 'სეფერ თორა (ספר תורה)',
    labelEn: 'Sefer Torah Scroll',
    linesSpec: '42 / 48 / 60 שורות · וו"י העמודים · פתוחות וסתומות',
    kesidranStrict: false,
    canonicalLines: [
      'בראשית ברא אלהים את השמים ואת הארץ',
      'והארץ היתה תהו ובהו וחשך על פני תהום',
      'ורוח אלהים מרחפת על פני המים',
      'ויאמר אלהים יהי אור ויהי אור',
      'וירא אלהים את האור כי טוב ויבדל',
      'אלהים בין האור ובין החשך ויקרא אלהים',
      'לאור יום ולחשך קרא לילה ויהי ערב ויהי בקר יום אחד',
    ],
    layoutNotesKa:
      '42/48/60 ხაზის ფორმატი, ვავეი ჰაამუდიმ (וו"י העמודים), შირათ ჰაიამ/ჰააზინუს პოეტური განლაგება. მელნის დამატებაც და მოფხეკაც დასაშვებია (გარდა שם קודש).',
  },
  megillah: {
    id: 'megillah',
    hebrewName: 'מגילת אסתר',
    labelKa: 'მეგილათ ესთერი (מגילת אסתר)',
    labelEn: 'Megillat Esther',
    linesSpec: 'עמודי המלך · עשרת בני המן · 11 / 21 / 28 שורות',
    kesidranStrict: false,
    canonicalLines: [
      'ויהי בימי אחשורוש הוא אחשורוש המלך',
      'מהדו ועד כוש שבע ועשרים ומאה מדינה',
      'בימים ההם כשבת המלך אחשורוש',
      'על כסא מלכותו אשר בשושן הבירה',
      'וישמע המלך אל דברי מרדכי היהודי',
    ],
    layoutNotesKa:
      'სვეტების დასაწყისი „המלך“-ით, ათი ჰამანის ძის (עשרת בני המן) სპეციალური სიმეტრიული განლაგება და ნაკერების უწყვეტობა.',
  },
};

function cleanHebrew(word?: string): string {
  return (word || '').replace(/[^\u05D0-\u05EA]/g, '');
}

/**
 * Context-aware Halachic Sacred Divine Name detector (שמות הקודש שאינם נמחקים).
 * - Protects all 7 non-erasable Names + inflections and prefixes (ליהוה, באלהים, ואדני).
 * - Prevents false positives on the common Hebrew preposition "אל" ("to/toward", e.g.,
 *   "אל מצותי", "אל ארץ", "אל דברי", "אל משה") unless verified as Divine "אל" by context.
 * - Excludes "אלהים אחרים" ("other gods"), which is Halachically chol (non-sacred).
 */
export function isSacredWord(word: string, prevWord?: string, nextWord?: string): boolean {
  const clean = cleanHebrew(word);
  if (!clean) return false;
  const prevClean = cleanHebrew(prevWord);
  const nextClean = cleanHebrew(nextWord);

  // Halachic exception: "אלהים אחרים" (Devarim 11:16) refers to idols and is NOT a Sacred Name
  if ((clean === 'אלהים' || clean === 'ואלהים') && nextClean === 'אחרים') {
    return false;
  }

  // Contextual verification for Divine "אל" vs. preposition "אל" ("to/toward")
  if (clean === 'אל') {
    return DIVINE_EL_NEXT_WORDS.has(nextClean) || DIVINE_EL_PREV_WORDS.has(prevClean);
  }
  if (clean === 'האל' || clean === 'לאל' || clean === 'כאל') {
    // Definite/prefixed "האל" (e.g. "האל הגדול") is Divine; avoid "ואל"/"באל" prepositional ambiguity
    return clean === 'האל' || DIVINE_EL_NEXT_WORDS.has(nextClean);
  }

  if ((SACRED_NAMES as readonly string[]).includes(clean)) return true;

  // Common Hebrew prefixes ב/ה/ו/כ/ל/מ on non-erasable Divine Names (e.g. ליהוה, באלהים, ואדני)
  if (clean.length >= 3 && 'בהוכלמ'.includes(clean[0])) {
    const stem = clean.slice(1);
    if (stem === 'אלהים' && nextClean === 'אחרים') return false;
    if ((SACRED_NAMES as readonly string[]).includes(stem)) {
      return true;
    }
  }
  return false;
}

export function getCanonicalLinesForDoc(
  docType: DocumentType,
  tefillinParshaPreset?: EngineSettings['tefillinParshaPreset']
): string[] {
  if ((docType === 'tefillin_yad' || docType === 'tefillin_rosh') && tefillinParshaPreset) {
    return TEFILLIN_PARSHIOT[tefillinParshaPreset].lines;
  }
  return DOCUMENT_PRESETS[docType].canonicalLines;
}

export function buildLetterStreamFromLines(lines: string[]): {
  chars: string[];
  sacredFlags: boolean[];
  sacredWordAt: (string | undefined)[];
  lineForIndex: number[];
  lineLetterCounts: number[];
} {
  const chars: string[] = [];
  const sacredFlags: boolean[] = [];
  const sacredWordAt: (string | undefined)[] = [];
  const lineForIndex: number[] = [];
  const lineLetterCounts: number[] = [];

  // Flatten words with line metadata so cross-line context ("אלהים" at line end + "אחרים" at next line start) works!
  const flatWords: { word: string; lineIdx: number }[] = [];
  lines.forEach((line, lineIdx) => {
    const words = line.trim().split(/\s+/).filter(Boolean);
    words.forEach((word) => flatWords.push({ word, lineIdx }));
    lineLetterCounts.push(0);
  });

  flatWords.forEach((entry, idx) => {
    const prevWord = idx > 0 ? flatWords[idx - 1].word : undefined;
    const nextWord = idx + 1 < flatWords.length ? flatWords[idx + 1].word : undefined;
    const sacred = isSacredWord(entry.word, prevWord, nextWord);
    for (const ch of entry.word) {
      if (/[\u05D0-\u05EA]/.test(ch)) {
        chars.push(ch);
        sacredFlags.push(sacred);
        sacredWordAt.push(sacred ? entry.word : undefined);
        lineForIndex.push(entry.lineIdx);
        lineLetterCounts[entry.lineIdx]++;
      }
    }
  });

  return { chars, sacredFlags, sacredWordAt, lineForIndex, lineLetterCounts };
}

export function getCanonicalLetterStream(
  docType: DocumentType,
  tefillinParshaPreset?: EngineSettings['tefillinParshaPreset']
): {
  lines: string[];
  chars: string[];
  sacredFlags: boolean[];
  sacredWordAt: (string | undefined)[];
  lineForIndex: number[];
  lineLetterCounts: number[];
} {
  const lines = getCanonicalLinesForDoc(docType, tefillinParshaPreset);
  return {
    lines,
    ...buildLetterStreamFromLines(lines),
  };
}

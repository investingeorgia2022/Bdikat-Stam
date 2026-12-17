import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Award, Eraser, Printer, X } from 'lucide-react';
import type {
  Inspection,
  Language,
  LetterAnomaly,
  PhysicalCheck,
  Profile,
} from '../types/stam';
import { DOCUMENT_PRESETS, SCRIPT_PROFILES } from '../halacha/canonicalTexts';
import { computeNextCheckDue } from '../services/repository';
import { StatusBadge } from './StatusBadge';

interface CertificateModalProps {
  inspection: Inspection;
  anomalies: LetterAnomaly[];
  physicalCheck: PhysicalCheck | null;
  profile: Profile;
  snapshotDataUrl: string | null;
  defaultOwnerName?: string;
  defaultItemLabel?: string;
  lang: Language;
  onPersistMetadata?: (meta: {
    ownerName: string;
    itemLabel: string;
    signatureDataUrl: string | null;
  }) => void;
  onClose: () => void;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  inspection,
  anomalies,
  physicalCheck,
  profile,
  snapshotDataUrl,
  defaultOwnerName,
  defaultItemLabel,
  lang,
  onPersistMetadata,
  onClose,
}) => {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [ownerName, setOwnerName] = useState(
    inspection.certificate_owner_name || defaultOwnerName || profile.full_name || 'Private Owner'
  );
  const [itemLabel, setItemLabel] = useState(
    inspection.certificate_item_label ||
      defaultItemLabel ||
      `${DOCUMENT_PRESETS[inspection.document_type].labelEn} · #1`
  );
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(Boolean(inspection.certificate_signature_b64));
  const signatureDataRef = useRef<string | null>(inspection.certificate_signature_b64 || null);

  const nextDueIso = computeNextCheckDue(inspection.document_type, new Date(inspection.created_at));
  const nextDueFormatted = new Date(nextDueIso).toLocaleDateString();

  // Hydrate previously persisted digital signature onto canvas
  useEffect(() => {
    const savedSig = inspection.certificate_signature_b64;
    const canvas = sigCanvasRef.current;
    if (!savedSig || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setHasSignature(true);
      signatureDataRef.current = savedSig;
    };
    img.src = savedSig;
  }, [inspection.id, inspection.certificate_signature_b64]);

  useEffect(() => {
    const verifyPayload = JSON.stringify({
      cert: inspection.certificate_code,
      verdict: inspection.verdict,
      doc: inspection.document_type,
      script: inspection.script_style,
      sofer: profile.sofer_license_id || profile.full_name,
      date: inspection.created_at.slice(0, 10),
    });
    QRCode.toDataURL(verifyPayload, {
      width: 140,
      margin: 1,
      color: { dark: '#1C1917', light: '#FFFDF8' },
    })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [inspection, profile]);

  const persistNow = (
    nextOwner = ownerName,
    nextLabel = itemLabel,
    nextSig = signatureDataRef.current
  ) => {
    onPersistMetadata?.({
      ownerName: nextOwner,
      itemLabel: nextLabel,
      signatureDataUrl: nextSig,
    });
  };

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const handleSigDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = '#1C1917';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const handleSigMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPointerPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasSignature(true);
  };

  const handleSigUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = sigCanvasRef.current;
    if (canvas) {
      const dataUrl = canvas.toDataURL('image/png');
      signatureDataRef.current = dataUrl;
      persistNow(ownerName, itemLabel, dataUrl);
    }
  };

  const clearSignature = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    signatureDataRef.current = null;
    persistNow(ownerName, itemLabel, null);
  };

  const handlePrint = () => {
    persistNow();
    window.print();
  };

  const docPreset = DOCUMENT_PRESETS[inspection.document_type];
  const scriptProfile = SCRIPT_PROFILES[inspection.script_style];

  return (
    <div
      className="print-certificate-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="print-certificate-shell w-full max-w-4xl max-h-[90dvh] flex flex-col">
        {/* Non-printable pinned action bar */}
        <div className="no-print shrink-0 flex flex-wrap items-center justify-between gap-2 mb-3 px-1">
          <div className="flex items-center gap-2 text-xs text-[#E8C98A] min-w-0">
            <Award className="w-4 h-4 shrink-0" />
            <span className="font-medium truncate">
              {lang === 'ka'
                ? 'ოფიციალური ციფრული სერტიფიკატი (תעודת בדיקה)'
                : lang === 'he'
                  ? 'תעודת בדיקה הלכתית רשמית'
                  : 'Official Halachic Inspection Certificate'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#D4AF6A] text-[#090C12] text-xs font-semibold hover:opacity-90"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'ka' ? 'ბეჭდვა / PDF' : lang === 'he' ? 'הדפס / PDF' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                persistNow();
                onClose();
              }}
              aria-label="Close certificate"
              className="p-1.5 rounded-md bg-white/10 text-white hover:bg-white/20"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Luxury Printable Museum Parchment Certificate */}
        <div className="print-certificate-scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden rounded-xl">
        <div className="print-certificate rounded-xl bg-[#FFFDF8] text-[#1C1917] border-2 border-[#9A7132] p-4 sm:p-8 shadow-2xl">
          <div className="border border-[#9A7132]/40 rounded-lg p-4 sm:p-7 space-y-6">
            {/* Certificate Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[#9A7132]/25 pb-5">
              <div>
                <div className="text-[11px] font-mono-tabular uppercase tracking-widest text-[#9A7132]">
                  K&apos;tav Vault Studio · Sacred Precision Certification
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mt-1">
                  <span dir="rtl" className="font-stam">
                    תעודת בדיקת סת&quot;ם
                  </span>{' '}
                  <span className="text-lg font-medium text-[#57534E]">
                    / Inspection Certificate
                  </span>
                </h1>
                <div className="text-xs font-mono-tabular text-[#57534E] mt-1.5">
                  Certificate ID: <strong className="text-[#1C1917]">{inspection.certificate_code}</strong> · Issued:{' '}
                  {new Date(inspection.created_at).toLocaleDateString()}
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <StatusBadge verdict={inspection.verdict} lang={lang} />
                  <div className="text-[11px] font-mono-tabular text-[#57534E] mt-1.5">
                    Next Due: <strong className="text-[#1C1917]">{nextDueFormatted}</strong>
                  </div>
                </div>
                {qrUrl && (
                  <img
                    src={qrUrl}
                    alt="Certificate QR Verification"
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded border border-[#9A7132]/30 p-1 bg-white shrink-0"
                  />
                )}
              </div>
            </div>

            {/* Editable Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#57534E]">
                  Owner / Synagogue
                </label>
                <input
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  onBlur={() => persistNow(ownerName, itemLabel, signatureDataRef.current)}
                  className="mt-1 w-full border-b border-[#9A7132]/30 bg-transparent py-0.5 font-semibold text-[#1C1917] focus:outline-none focus:border-[#9A7132]"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#57534E]">
                  STAM Item Label
                </label>
                <input
                  value={itemLabel}
                  onChange={(e) => setItemLabel(e.target.value)}
                  onBlur={() => persistNow(ownerName, itemLabel, signatureDataRef.current)}
                  className="mt-1 w-full border-b border-[#9A7132]/30 bg-transparent py-0.5 font-semibold text-[#1C1917] focus:outline-none focus:border-[#9A7132]"
                />
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#57534E]">
                  Document &amp; Script
                </div>
                <div className="mt-1 font-semibold text-[#1C1917]">
                  {docPreset.hebrewName} · {scriptProfile.hebrewName}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#57534E]">
                  4-Stage Engine Telemetry
                </div>
                <div className="mt-1 font-mono-tabular text-[#1C1917]">
                  {inspection.total_letters} letters · {inspection.escalated_letters_count} arbitrated ({inspection.arbitrator_model})
                </div>
              </div>
            </div>

            {/* Annotated Snapshot + Anomaly Summary */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-7">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E] mb-1.5">
                  Annotated Parchment Snapshot
                </div>
                {snapshotDataUrl ? (
                  <img
                    src={snapshotDataUrl}
                    alt="Annotated STAM parchment snapshot"
                    referrerPolicy="no-referrer"
                    className="w-full rounded-md border border-[#9A7132]/35 object-contain max-h-56 bg-[#F2E6C8]"
                  />
                ) : (
                  <div className="h-40 rounded-md border border-dashed border-[#9A7132]/40 flex items-center justify-center text-xs text-[#57534E]">
                    Snapshot recorded
                  </div>
                )}
              </div>

              <div className="md:col-span-5 space-y-2.5 text-xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                  Halachic Diagnostic Breakdown
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono-tabular">
                  <div className="p-2.5 rounded border border-[#9A7132]/20 bg-[#F7F3EA]">
                    <div className="text-[10px] text-[#57534E]">
                      Dibuk (<span dir="rtl" className="font-stam text-xs">דיבוק</span>)
                    </div>
                    <div className="text-base font-bold">{inspection.dibuk_count}</div>
                  </div>
                  <div className="p-2.5 rounded border border-[#9A7132]/20 bg-[#F7F3EA]">
                    <div className="text-[10px] text-[#57534E]">
                      Hefsek (<span dir="rtl" className="font-stam text-xs">הפסק</span>)
                    </div>
                    <div className="text-base font-bold">{inspection.crack_count}</div>
                  </div>
                  <div className="p-2.5 rounded border border-[#9A7132]/20 bg-[#F7F3EA]">
                    <div className="text-[10px] text-[#57534E]">
                      Diffs (<span dir="rtl" className="font-stam text-xs">חסרות ויתרות</span>)
                    </div>
                    <div className="text-base font-bold">{inspection.missing_extra_count}</div>
                  </div>
                  <div className="p-2.5 rounded border border-[#9A7132]/20 bg-[#F7F3EA]">
                    <div className="text-[10px] text-[#57534E]">
                      Sacred (<span dir="rtl" className="font-stam text-xs">שם קודש</span>)
                    </div>
                    <div className="text-base font-bold text-indigo-700">
                      {inspection.sacred_name_alerts}
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded border border-[#9A7132]/20 bg-[#F7F3EA] text-[11px] leading-relaxed">
                  <strong>Kesidran (כסדרן):</strong>{' '}
                  {inspection.kesidran_irreparable
                    ? 'IRREPARABLE / PASUL — Defect requires adding ink after subsequent letters.'
                    : 'No irreparable Kesidran violation recorded.'}
                </div>

                {physicalCheck && (
                  <div className="p-2.5 rounded border border-[#9A7132]/20 bg-[#F7F3EA] text-[11px]">
                    <strong>Batim &amp; Retzuot:</strong> Ribua {physicalCheck.batim_square ? 'OK' : 'Issue'} ·
                    Shin {physicalCheck.shin_valid ? 'OK' : 'Issue'} · Retzuot{' '}
                    {physicalCheck.retzuot_black && physicalCheck.retzuot_width_ok ? 'OK' : 'Issue'} ·
                    Klaf {physicalCheck.parchment_score}/100
                  </div>
                )}

                <div className="text-[11px] text-[#57534E]">
                  Open critical findings:{' '}
                  {anomalies.filter((a) => !a.resolved && !a.is_advisory).length} /{' '}
                  {anomalies.filter((a) => !a.is_advisory).length}
                  {anomalies.some((a) => a.is_advisory) && (
                    <span className="ml-2 text-amber-700">
                      · Manual / Macro verify (בדיקה מקרוב): {anomalies.filter((a) => a.is_advisory).length}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Holistic Layout & Chaserot v'Yeterot Structured Report (when available) */}
            {inspection.holistic_audit_json && (
              <div className="rounded-lg border border-[#9A7132]/30 bg-[#F7F3EA]/70 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9A7132]">
                    Holistic STAM Audit · Layout &amp; חסרות ויתרות ({inspection.holistic_audit_json.model_used})
                  </div>
                  <span
                    className={`text-[10px] font-mono-tabular px-2 py-0.5 rounded border ${
                      inspection.holistic_audit_json.service_busy
                        ? 'border-amber-600/35 bg-amber-50 text-amber-800'
                        : 'border-[#9A7132]/30 bg-white text-[#57534E]'
                    }`}
                  >
                    {inspection.holistic_audit_json.source === 'gemini_live'
                      ? `Live · ${inspection.holistic_audit_json.strips_analyzed} strips`
                      : inspection.holistic_audit_json.service_busy
                        ? '503 Busy · Local Geometry Fallback'
                        : 'Offline Preview'}
                  </span>
                </div>

                {inspection.holistic_audit_json.service_busy && (
                  <div className="px-2.5 py-1.5 rounded border border-amber-600/30 bg-amber-50 text-[11px] text-amber-900">
                    {inspection.holistic_audit_json.service_notice_ka ||
                      `${inspection.holistic_audit_json.model_used} was temporarily busy (503). Local Stage 1–3 structural diagnostics were recorded; re-run Live audit when available.`}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5 text-[11px] font-mono-tabular">
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      inspection.holistic_audit_json.layout_audit.detected_line_count ===
                      inspection.holistic_audit_json.layout_audit.expected_line_count
                        ? 'border-emerald-600/30 bg-emerald-50 text-emerald-800'
                        : 'border-amber-600/35 bg-amber-50 text-amber-800'
                    }`}
                  >
                    Lines: {inspection.holistic_audit_json.layout_audit.detected_line_count}/
                    {inspection.holistic_audit_json.layout_audit.expected_line_count}
                  </span>
                  <span className="px-2 py-0.5 rounded border border-[#9A7132]/25 bg-white text-[#1C1917]">
                    {inspection.holistic_audit_json.layout_audit.script_style === 'arizal'
                      ? 'אריז"ל'
                      : inspection.holistic_audit_json.layout_audit.script_style === 'vellish'
                        ? 'וועליש'
                        : 'בית יוסף'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      inspection.holistic_audit_json.layout_audit.parasha_stuma_valid
                        ? 'border-emerald-600/30 bg-emerald-50 text-emerald-800'
                        : 'border-red-600/35 bg-red-50 text-red-800'
                    }`}
                  >
                    פרשה סתומה:{' '}
                    {inspection.holistic_audit_json.layout_audit.parasha_stuma_valid ? 'OK' : 'Check'}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border ${
                      inspection.holistic_audit_json.layout_audit.last_line_placement_ok
                        ? 'border-emerald-600/30 bg-emerald-50 text-emerald-800'
                        : 'border-amber-600/35 bg-amber-50 text-amber-800'
                    }`}
                  >
                    על הארץ:{' '}
                    {inspection.holistic_audit_json.layout_audit.last_line_placement_ok ? 'OK' : 'Check'}
                  </span>
                  <span className="px-2 py-0.5 rounded border border-[#9A7132]/25 bg-white text-[#57534E]">
                    שרטוט: {inspection.holistic_audit_json.layout_audit.sirtut_visible ? 'Visible' : 'Faint/NA'}
                  </span>
                  {inspection.holistic_audit_json.layout_audit.top_margin_warning && (
                    <span className="px-2 py-0.5 rounded border border-amber-600/35 bg-amber-50 text-amber-800">
                      Top Margin Tight (גיליון עליון)
                    </span>
                  )}
                  {(typeof inspection.holistic_audit_json.layout_audit.sacred_names_verified_count === 'number' ||
                    typeof inspection.holistic_audit_json.layout_audit.sacred_names_expected_count === 'number') && (
                    <span className="px-2 py-0.5 rounded border border-indigo-600/30 bg-indigo-50 text-indigo-800">
                      שמות הקודש:{' '}
                      {typeof inspection.holistic_audit_json.layout_audit.sacred_names_verified_count === 'number'
                        ? `${inspection.holistic_audit_json.layout_audit.sacred_names_verified_count}/${inspection.holistic_audit_json.layout_audit.sacred_names_expected_count ?? 10}`
                        : `—/${inspection.holistic_audit_json.layout_audit.sacred_names_expected_count ?? 10}`}
                    </span>
                  )}
                </div>

                {inspection.holistic_audit_json.critical_words_check.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                    {inspection.holistic_audit_json.critical_words_check.map((cw, i) => (
                      <div
                        key={`${cw.line_number}-${cw.word_hebrew}-${i}`}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 rounded border border-[#9A7132]/20 bg-white text-[11px]"
                      >
                        <span className="font-mono-tabular text-[10px] text-[#57534E]">
                          L{cw.line_number}
                        </span>
                        <span dir="rtl" className="font-stam text-sm font-semibold text-[#1C1917]">
                          {cw.word_hebrew}
                        </span>
                        <span
                          className={`text-[10px] font-semibold ${
                            cw.status === 'ok'
                              ? 'text-emerald-700'
                              : cw.status === 'mismatch'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {cw.status === 'ok' ? '✓' : cw.status === 'mismatch' ? '✕' : '?'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Photo Inspection Limitations Note */}
            <div className="rounded-lg border border-[#9A7132]/25 bg-[#F7F3EA]/60 px-4 py-3 text-[11px] text-[#57534E] space-y-1.5">
              <div className="font-semibold text-[#1C1917]">
                {lang === 'he'
                  ? 'מגבלות בדיקה מתמונה קדמית אחת (מה שטעון בדיקה פיזית):'
                  : lang === 'en'
                    ? 'Photo Inspection Limitations (Requires Physical Verification):'
                    : 'რაც ერთი წინა ფოტოდან ვერ შემოწმდება (Photo Inspection Limitations):'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 leading-snug">
                <div>• {lang === 'he' ? 'כיתוב בצד האחורי (שד"י)' : lang === 'en' ? 'Back-side inscription (שד"י)' : 'უკანა მხარის წარწერა (שד"י)'}</div>
                <div>• {lang === 'he' ? 'נקבים מיקרוסקופיים מול האור (נקב)' : lang === 'en' ? 'Parchment pinholes against light (נקב)' : 'პერგამენტის მიკრო-ნახვრეტები სინათლეზე (נקב)'}</div>
                <div>• {lang === 'he' ? 'מדידה פיזית של גיליונות עליון/תחתון' : lang === 'en' ? 'Physical top/bottom margins (גיליונות)' : 'ფიზიკური ზედა/ქვედა მინდვრების გაზომვა (גיליונות)'}</div>
                <div>• {lang === 'he' ? 'אישור הלכתי סופי בידי מגיה מוסמך (מגיה)' : lang === 'en' ? 'Final Halachic confirmation by a certified Magiah (מגיה)' : 'საბოლოო ჰალახური დადასტურება სერტიფიცირებული მაგიის (מגיה) მიერ'}</div>
              </div>
            </div>

            {/* Sofer Credentials & Interactive HTML5 Digital Signature Pad */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-[#9A7132]/25 items-end">
              <div className="text-xs space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-[#57534E]">
                  Certified Sofer STAM / Magiah
                </div>
                <div className="text-sm font-bold text-[#1C1917]">{profile.full_name}</div>
                <div className="font-mono-tabular text-[#57534E]">
                  License / Stamp ID: {profile.sofer_license_id || 'CERT-UNASSIGNED'}
                </div>
                <div className="font-mono-tabular text-[#57534E]">{profile.email}</div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[10px] uppercase tracking-wider text-[#57534E]">
                    Sofer Digital Signature (Sign below)
                  </span>
                  <button
                    type="button"
                    onClick={clearSignature}
                    className="no-print inline-flex items-center gap-1 text-[11px] text-[#9A7132] hover:underline"
                  >
                    <Eraser className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                </div>
                <div className="relative rounded border border-[#9A7132]/40 bg-white">
                  <canvas
                    ref={sigCanvasRef}
                    width={360}
                    height={84}
                    onPointerDown={handleSigDown}
                    onPointerMove={handleSigMove}
                    onPointerUp={handleSigUp}
                    className="w-full h-20 cursor-crosshair touch-none block"
                  />
                  {!hasSignature && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-stone-400 italic">
                      Draw signature here with mouse or touch
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};

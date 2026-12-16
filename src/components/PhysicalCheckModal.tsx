import React, { useState } from 'react';
import { CheckSquare, ShieldCheck, X } from 'lucide-react';
import type { Language, PhysicalCheck } from '../types/stam';

interface PhysicalCheckModalProps {
  initial: PhysicalCheck;
  lang: Language;
  onSave: (check: PhysicalCheck) => void;
  onClose: () => void;
}

export const PhysicalCheckModal: React.FC<PhysicalCheckModalProps> = ({
  initial,
  lang,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<PhysicalCheck>(initial);

  const checks: {
    key: keyof Pick<
      PhysicalCheck,
      | 'batim_square'
      | 'shin_three_head_ok'
      | 'shin_four_head_ok'
      | 'titura_valid'
      | 'maabarta_valid'
      | 'gidin_intact'
      | 'retzuot_black'
      | 'retzuot_width_ok'
      | 'retzuot_knots_ok'
    >;
    hebrew: string;
    labelKa: string;
    labelEn: string;
  }[] = [
    {
      key: 'batim_square',
      hebrew: 'ריבוע הבתים והתיתורא',
      labelKa: 'ბათიმის ზუსტი კვადრატულობა (რიბუა)',
      labelEn: 'Batim & Base True Squareness (Ribua)',
    },
    {
      key: 'shin_three_head_ok',
      hebrew: 'שין של שלשה ראשים',
      labelKa: '3-თავიანი შინი (მარჯვენა მხარე)',
      labelEn: '3-Headed Shin (Right Side of Shel Rosh)',
    },
    {
      key: 'shin_four_head_ok',
      hebrew: 'שין של ארבעה ראשים',
      labelKa: '4-თავიანი შინი (მარცხენა მხარე)',
      labelEn: '4-Headed Shin (Left Side of Shel Rosh)',
    },
    {
      key: 'titura_valid',
      hebrew: 'תיתורא (בסיס)',
      labelKa: 'თითურას მთლიანობა და ნაკერების დალუქვა',
      labelEn: 'Titura Base Integrity & Seam Closure',
    },
    {
      key: 'maabarta_valid',
      hebrew: 'מעברתא',
      labelKa: 'მააბართას არხი და საღებავის მდგრადობა',
      labelEn: "Ma'abarta Strap Channel & Black Paint",
    },
    {
      key: 'gidin_intact',
      hebrew: 'גידים (תפירה)',
      labelKa: 'გიდინის 12 ნაკერის უწყვეტობა',
      labelEn: 'Gidin (Sinew Stitching) Intactness',
    },
    {
      key: 'retzuot_black',
      hebrew: 'שחור ברצועות',
      labelKa: 'რეცუოთის (თასმების) სრული სიშავე',
      labelEn: 'Retzuot (Straps) Continuous Blackness',
    },
    {
      key: 'retzuot_width_ok',
      hebrew: 'שיעור רוחב הרצועות (≥ 9–11 מ"מ)',
      labelKa: 'თასმების ჰალახური სიგანე (შიურ)',
      labelEn: 'Retzuot Minimum Halachic Width (Shiur)',
    },
    {
      key: 'retzuot_knots_ok',
      hebrew: 'קשר של תפילין (דל"ת / יו"ד)',
      labelKa: 'თფილინის კვანძების ფორმა (קשר)',
      labelEn: 'Tefillin Knots Integrity (Kesher Dalet/Yud)',
    },
  ];

  const passCount = checks.filter((c) => form[c.key]).length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...form,
      shin_valid: form.shin_three_head_ok && form.shin_four_head_ok,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl max-h-[85dvh] sm:max-h-[90dvh] flex flex-col rounded-xl surface-panel shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[#9A7132]/20 dark:border-[#D4AF6A]/18">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckSquare className="w-5 h-5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-[#1C1917] dark:text-[#F8F5EE] leading-snug">
                {lang === 'ka'
                  ? 'ფიზიკური ინსპექცია — ბათიმი და რეცუოთი'
                  : lang === 'he'
                    ? 'בדיקת בתים, תיתורא, גידים ורצועות'
                    : 'Tefillin Physical Inspection (Batim & Retzuot)'}
              </h2>
              <p dir="rtl" className="font-stam text-sm text-[#9A7132] dark:text-[#E8C98A]">
                בדיקת בתים ורצועות · {passCount}/{checks.length} תקין
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/10 text-[#57534E] dark:text-[#94A3B8] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {checks.map((item) => (
              <label
                key={item.key}
                className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition-colors min-w-0 ${
                  form[item.key]
                    ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                    : 'border-red-500/35 bg-red-500/[0.07]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={form[item.key]}
                  onChange={(e) => setForm({ ...form, [item.key]: e.target.checked })}
                  className="mt-0.5 accent-[#D4AF6A] w-4 h-4 shrink-0"
                />
                <div className="text-xs min-w-0">
                  <div className="font-medium text-[#1C1917] dark:text-[#F8F5EE] break-words">
                    {lang === 'en' ? item.labelEn : lang === 'he' ? item.hebrew : item.labelKa}
                  </div>
                  <div dir="rtl" className="font-stam text-xs text-[#57534E] dark:text-[#94A3B8] mt-0.5 break-words">
                    {item.hebrew}
                  </div>
                </div>
              </label>
            ))}
          </div>

          <div className="p-3.5 rounded-lg border border-black/10 dark:border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#1C1917] dark:text-[#F8F5EE]">
                {lang === 'ka'
                  ? 'პერგამენტის (קלף) ფიზიკური მდგომარეობა'
                  : lang === 'he'
                    ? 'איכות הקלף ומצב הדיו'
                    : 'Parchment (Klaf) Physical Condition Score'}
              </span>
              <span className="font-mono-tabular font-semibold text-[#9A7132] dark:text-[#E8C98A]">
                {form.parchment_score} / 100
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={form.parchment_score}
              onChange={(e) => setForm({ ...form, parchment_score: Number(e.target.value) })}
              className="w-full max-w-full accent-[#D4AF6A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#57534E] dark:text-[#94A3B8] mb-1">
              {lang === 'ka' ? 'სოფერის შენიშვნები' : lang === 'he' ? 'הערות הסופר' : 'Sofer Inspection Notes'}
            </label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-xs text-[#1C1917] dark:text-[#F8F5EE] focus:outline-none focus:border-[#D4AF6A]"
              placeholder="e.g., Batim repainted with kosher paint, Retzuot width verified at 11mm..."
            />
          </div>
        </div>

        <div className="shrink-0 flex flex-wrap items-center justify-end gap-2.5 px-4 sm:px-5 py-3.5 border-t border-[#9A7132]/15 dark:border-[#D4AF6A]/15">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs font-medium text-[#57534E] dark:text-[#94A3B8]"
          >
            {lang === 'ka' ? 'გაუქმება' : lang === 'he' ? 'ביטול' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold hover:opacity-90"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{lang === 'ka' ? 'შენახვა' : lang === 'he' ? 'שמור בדיקה' : 'Save Physical Audit'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

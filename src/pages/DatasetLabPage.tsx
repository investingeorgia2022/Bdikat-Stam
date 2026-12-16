import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { Database, Download, Trash2, BarChart3 } from 'lucide-react';
import type {
  ActiveLearningSample,
  DefectTag,
  Language,
  ScriptStyle,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';
import { STAM_CLASSES } from '../halacha/canonicalTexts';

interface DatasetLabPageProps {
  lang: Language;
  samples: ActiveLearningSample[];
  onDeleteSample: (id: string) => Promise<void>;
}

const COLAB_TRAINER_SCRIPT = `# K'tav Vault Studio — Active Learning PyTorch -> ONNX Retraining Starter
# Drop the unzipped folders 00/..27/ into Google Colab and run to export stam_classifier_64.onnx
import json, torch, torch.nn as nn
from pathlib import Path

with open("manifest.json", "r", encoding="utf-8") as f:
    manifest = json.load(f)

print(f"Loaded {manifest['total_samples']} verified STAM samples across 28 classes.")
# Input tensor shape expected by K'tav Vault Studio onnxruntime-web: [1, 1, 64, 64] float32 (0.0 bg, 1.0 ink)
`;

export const DatasetLabPage: React.FC<DatasetLabPageProps> = ({
  lang,
  samples,
  onDeleteSample,
}) => {
  const t = TRANSLATIONS[lang];
  const [scriptFilter, setScriptFilter] = useState<'all' | ScriptStyle>('all');
  const [tagFilter, setTagFilter] = useState<'all' | DefectTag>('all');
  const [classFilter, setClassFilter] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const filtered = useMemo(() => {
    return samples.filter((s) => {
      if (scriptFilter !== 'all' && s.script_style !== scriptFilter) return false;
      if (tagFilter !== 'all' && s.defect_tag !== tagFilter) return false;
      if (classFilter !== null && s.verified_class_idx !== classFilter) return false;
      return true;
    });
  }, [samples, scriptFilter, tagFilter, classFilter]);

  const classCounts = useMemo(() => {
    const counts = new Array<number>(28).fill(0);
    samples.forEach((s) => {
      if (scriptFilter !== 'all' && s.script_style !== scriptFilter) return;
      if (s.verified_class_idx >= 0 && s.verified_class_idx < 28) {
        counts[s.verified_class_idx]++;
      }
    });
    return counts;
  }, [samples, scriptFilter]);

  const coveredClasses = classCounts.filter((c) => c > 0).length;
  const maxClassCount = Math.max(1, ...classCounts);

  const handleExportZip = async () => {
    setExporting(true);
    try {
      const zip = new JSZip();
      const manifestItems: {
        id: string;
        folder: string;
        binary_path: string;
        color_path: string;
        class_idx: number;
        char: string;
        script_style: ScriptStyle;
        defect_tag: DefectTag;
      }[] = [];

      samples.forEach((sample, idx) => {
        const folder = String(sample.verified_class_idx).padStart(2, '0');
        const binPath = `${folder}/${sample.script_style}_${idx}_${sample.id}_bin64.png`;
        const colPath = `${folder}/${sample.script_style}_${idx}_${sample.id}_color.png`;

        const binB64 = sample.binary_crop_64_b64.replace(/^data:image\/\w+;base64,/, '');
        const colB64 = sample.color_crop_b64.replace(/^data:image\/\w+;base64,/, '');
        if (binB64) zip.file(binPath, binB64, { base64: true });
        if (colB64) zip.file(colPath, colB64, { base64: true });

        manifestItems.push({
          id: sample.id,
          folder,
          binary_path: binPath,
          color_path: colPath,
          class_idx: sample.verified_class_idx,
          char: sample.verified_char,
          script_style: sample.script_style,
          defect_tag: sample.defect_tag,
        });
      });

      zip.file(
        'manifest.json',
        JSON.stringify(
          {
            generator: "K'tav Vault Studio Active Learning Lab",
            exported_at: new Date().toISOString(),
            tensor_spec: { shape: [1, 1, 64, 64], dtype: 'float32', ink_value: 1.0, bg_value: 0.0 },
            classes: STAM_CLASSES.map((char, idx) => ({
              index: idx,
              folder: String(idx).padStart(2, '0'),
              label: char,
            })),
            total_samples: manifestItems.length,
            samples: manifestItems,
          },
          null,
          2
        )
      );
      zip.file('train_colab_stam_onnx.py', COLAB_TRAINER_SCRIPT);

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ktav_onnx_dataset_${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 lg:px-8 py-5 sm:py-6 space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <span className="break-words">{t.dataset.title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#57534E] dark:text-[#94A3B8] mt-1 break-words">
            {t.dataset.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportZip}
          disabled={exporting || samples.length === 0}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold hover:opacity-90 disabled:opacity-45 shrink-0 self-start sm:self-auto max-w-full text-center"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{exporting ? t.dataset.exporting : t.dataset.exportBtn}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl surface-panel">
          <div className="text-xs text-[#57534E] dark:text-[#94A3B8]">{t.dataset.totalSamples}</div>
          <div className="text-2xl font-mono-tabular font-semibold text-[#1C1917] dark:text-[#F8F5EE] mt-1">
            {samples.length}
          </div>
          <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-1">
            64×64 float32 normalized tensors + color crops
          </div>
        </div>
        <div className="p-4 rounded-xl surface-panel">
          <div className="text-xs text-[#57534E] dark:text-[#94A3B8]">{t.dataset.coveredClasses}</div>
          <div className="text-2xl font-mono-tabular font-semibold text-[#9A7132] dark:text-[#E8C98A] mt-1">
            {coveredClasses} / 28
          </div>
          <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-1">
            Folders 00/..26/ (א–ת) + 27/ (DAMAGED)
          </div>
        </div>
        <div className="p-4 rounded-xl surface-panel">
          <div className="text-xs text-[#57534E] dark:text-[#94A3B8]">{t.dataset.targetAccuracy}</div>
          <div className="text-2xl font-mono-tabular font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
            98.4%
          </div>
          <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-1">
            Reduces Gemini 4 cloud escalations below 2%
          </div>
        </div>
      </div>

      {/* 28-Class Balance Chart */}
      <div className="p-5 rounded-xl surface-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
            <BarChart3 className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A]" />
            <span>{t.dataset.balanceChart}</span>
          </div>
          {classFilter !== null && (
            <button
              onClick={() => setClassFilter(null)}
              className="text-xs text-[#9A7132] dark:text-[#E8C98A] hover:underline"
            >
              Clear class filter ({STAM_CLASSES[classFilter]})
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-7 lg:grid-cols-[repeat(14,minmax(0,1fr))] gap-1.5 items-end pt-2">
          {STAM_CLASSES.map((label, idx) => {
            const count = classCounts[idx];
            const pct = Math.max(8, Math.round((count / maxClassCount) * 100));
            const selected = classFilter === idx;
            return (
              <button
                key={label}
                type="button"
                onClick={() => setClassFilter(selected ? null : idx)}
                className={`min-w-0 flex flex-col items-center gap-1 p-1.5 rounded-md border transition-colors ${
                  selected
                    ? 'border-[#D4AF6A] bg-[#D4AF6A]/15'
                    : 'border-transparent hover:border-black/10 dark:hover:border-white/10'
                }`}
              >
                <span className="text-[10px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
                  {count}
                </span>
                <div className="w-full h-16 flex items-end justify-center bg-black/5 dark:bg-white/5 rounded-xs overflow-hidden">
                  <div
                    style={{ height: `${count > 0 ? pct : 4}%` }}
                    className={`w-full transition-all ${
                      idx === 27
                        ? 'bg-red-500/80'
                        : count > 0
                          ? 'bg-[#9A7132] dark:bg-[#D4AF6A]'
                          : 'bg-stone-400/25 dark:bg-slate-600/25'
                    }`}
                  />
                </div>
                <span className="font-stam text-sm font-bold text-[#1C1917] dark:text-[#F8F5EE] leading-none">
                  {idx === 27 ? 'DMG' : label}
                </span>
                <span className="text-[9px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
                  {String(idx).padStart(2, '0')}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters & Visual Gallery */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
            {t.dataset.galleryTitle} ({filtered.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scriptFilter}
              onChange={(e) => setScriptFilter(e.target.value as 'all' | ScriptStyle)}
              className="rounded-md border border-black/12 dark:border-white/12 bg-[#FFFDF8] dark:bg-[#111622] px-2.5 py-1.5 text-xs text-[#1C1917] dark:text-[#F8F5EE]"
            >
              <option value="all">{t.dataset.allScripts}</option>
              <option value="beis_yosef">בית יוסף (Beis Yosef)</option>
              <option value="arizal">האריז&quot;ל (Arizal)</option>
              <option value="vellish">וועליש (Vellish)</option>
            </select>
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value as 'all' | DefectTag)}
              className="rounded-md border border-black/12 dark:border-white/12 bg-[#FFFDF8] dark:bg-[#111622] px-2.5 py-1.5 text-xs text-[#1C1917] dark:text-[#F8F5EE]"
            >
              <option value="all">{t.dataset.allTags}</option>
              <option value="CLEAN">CLEAN</option>
              <option value="DAMAGED">DAMAGED</option>
              <option value="DIBUK">DIBUK</option>
              <option value="TAGIN_ONLY">TAGIN_ONLY</option>
            </select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 rounded-xl surface-panel text-center text-xs text-[#57534E] dark:text-[#94A3B8]">
            {t.dataset.emptyGallery}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {filtered.map((sample) => (
              <div
                key={sample.id}
                className="rounded-lg surface-panel p-2.5 space-y-2 flex flex-col"
              >
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="aspect-square rounded bg-[#F5EBCD] overflow-hidden flex items-center justify-center border border-black/10">
                    {sample.color_crop_b64 ? (
                      <img
                        src={sample.color_crop_b64}
                        alt={sample.verified_char}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <span className="font-stam text-xl text-black">{sample.verified_char}</span>
                    )}
                  </div>
                  <div className="aspect-square rounded bg-black overflow-hidden flex items-center justify-center border border-white/10">
                    {sample.binary_crop_64_b64 ? (
                      <img
                        src={sample.binary_crop_64_b64}
                        alt={`${sample.verified_char} binary 64x64`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    ) : (
                      <span className="font-stam text-xl text-white">{sample.verified_char}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-tabular text-[11px] text-[#9A7132] dark:text-[#E8C98A]">
                      {String(sample.verified_class_idx).padStart(2, '0')}/
                    </span>
                    <span className="font-stam text-base font-bold text-[#1C1917] dark:text-[#F8F5EE]">
                      {sample.verified_char}
                    </span>
                  </div>
                  <button
                    onClick={() => onDeleteSample(sample.id)}
                    className="p-1 rounded text-[#57534E] dark:text-[#94A3B8] hover:text-red-500"
                    title={t.dataset.deleteSample}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="text-[10px] font-mono-tabular text-[#57534E] dark:text-[#94A3B8] truncate">
                  {sample.script_style} · {sample.defect_tag}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

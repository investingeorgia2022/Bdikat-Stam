import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  FolderArchive,
  Microscope,
  Pencil,
  Plus,
  ScrollText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DocumentType,
  Language,
  ScriptStyle,
  StamVaultItem,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';
import { DOCUMENT_PRESETS, SCRIPT_PROFILES } from '../halacha/canonicalTexts';
import { computeNextCheckDue } from '../services/repository';
import { StatusBadge } from '../components/StatusBadge';

interface VaultPageProps {
  lang: Language;
  userId: string;
  items: StamVaultItem[];
  onUpsertItem: (item: StamVaultItem) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onInspectInStudio: (item: StamVaultItem) => void;
}

function getDueStatus(nextDueIso: string | null): 'overdue' | 'due_soon' | 'up_to_date' {
  if (!nextDueIso) return 'up_to_date';
  const diffDays = (new Date(nextDueIso).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return 'overdue';
  if (diffDays <= 90) return 'due_soon';
  return 'up_to_date';
}

export const VaultPage: React.FC<VaultPageProps> = ({
  lang,
  userId,
  items,
  onUpsertItem,
  onDeleteItem,
  onInspectInStudio,
}) => {
  const t = TRANSLATIONS[lang];
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | DocumentType>('all');
  const [editingItem, setEditingItem] = useState<StamVaultItem | null>(null);
  const [showModal, setShowModal] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [itemType, setItemType] = useState<DocumentType>('mezuzah');
  const [scriptStyle, setScriptStyle] = useState<ScriptStyle>('beis_yosef');
  const [roomLabel, setRoomLabel] = useState('');
  const [isPublicMezuzah, setIsPublicMezuzah] = useState(false);
  const [columnsChecked, setColumnsChecked] = useState(0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.item_type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.owner_name.toLowerCase().includes(q) ||
        item.room_or_label.toLowerCase().includes(q) ||
        DOCUMENT_PRESETS[item.item_type].labelEn.toLowerCase().includes(q)
      );
    });
  }, [items, search, typeFilter]);

  const overdueCount = items.filter((i) => getDueStatus(i.next_check_due) === 'overdue').length;
  const dueSoonCount = items.filter((i) => getDueStatus(i.next_check_due) === 'due_soon').length;
  const torahItems = items.filter((i) => i.item_type === 'sefer_torah');

  const openCreateModal = () => {
    setEditingItem(null);
    setOwnerName('');
    setItemType('mezuzah');
    setScriptStyle('beis_yosef');
    setRoomLabel('');
    setIsPublicMezuzah(false);
    setColumnsChecked(0);
    setShowModal(true);
  };

  const openEditModal = (item: StamVaultItem) => {
    setEditingItem(item);
    setOwnerName(item.owner_name);
    setItemType(item.item_type);
    setScriptStyle(item.script_style);
    setRoomLabel(item.room_or_label);
    setIsPublicMezuzah(Boolean(item.is_public_mezuzah));
    setColumnsChecked(item.columns_checked || 0);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerName.trim()) return;
    const now = new Date();
    const record: StamVaultItem = {
      id: editingItem?.id || `vault-${Date.now()}`,
      user_id: userId,
      owner_name: ownerName.trim(),
      item_type: itemType,
      script_style: scriptStyle,
      room_or_label: roomLabel.trim() || DOCUMENT_PRESETS[itemType].labelEn,
      is_public_mezuzah: itemType === 'mezuzah' ? isPublicMezuzah : false,
      columns_checked: itemType === 'sefer_torah' ? columnsChecked : undefined,
      total_columns: itemType === 'sefer_torah' ? 245 : undefined,
      last_checked_at: editingItem?.last_checked_at ?? now.toISOString(),
      next_check_due:
        editingItem?.next_check_due ?? computeNextCheckDue(itemType, now, isPublicMezuzah),
      latest_verdict: editingItem?.latest_verdict ?? 'pending',
    };
    await onUpsertItem(record);
    setShowModal(false);
  };

  const handleIncrementTorahColumn = async (item: StamVaultItem) => {
    const next = Math.min(item.total_columns || 245, (item.columns_checked || 0) + 1);
    await onUpsertItem({
      ...item,
      columns_checked: next,
      last_checked_at: new Date().toISOString(),
    });
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 lg:px-8 py-5 sm:py-6 space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-2.5">
            <FolderArchive className="w-5 h-5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <span className="break-words">{t.vault.title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#57534E] dark:text-[#94A3B8] mt-1 break-words">
            {t.vault.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>{t.vault.addItem}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl surface-panel">
          <div className="text-xs text-[#57534E] dark:text-[#94A3B8]">Total STAM Assets</div>
          <div className="text-2xl font-mono-tabular font-semibold text-[#1C1917] dark:text-[#F8F5EE] mt-1">
            {items.length}
          </div>
          <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-1">
            Mezuzot · Tefillin · Sifrei Torah · Megillot
          </div>
        </div>

        <div className="p-4 rounded-xl surface-panel">
          <div className="text-xs text-[#57534E] dark:text-[#94A3B8] flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-amber-500" />
            <span>{t.vault.dueReminders}</span>
          </div>
          <div className="flex items-baseline gap-3 mt-1 font-mono-tabular">
            <span className="text-2xl font-semibold text-red-600 dark:text-red-400">
              {overdueCount}
            </span>
            <span className="text-xs text-red-600 dark:text-red-400">{t.vault.overdue}</span>
            <span className="text-stone-400">·</span>
            <span className="text-xl font-semibold text-amber-600 dark:text-amber-400">
              {dueSoonCount}
            </span>
            <span className="text-xs text-amber-600 dark:text-amber-400">{t.vault.dueSoon}</span>
          </div>
          <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8] mt-1">
            3.5-year private · 25-year public schedule
          </div>
        </div>

        <div className="p-4 rounded-xl surface-panel">
          <div className="text-xs text-[#57534E] dark:text-[#94A3B8] flex items-center gap-1.5">
            <ScrollText className="w-3.5 h-3.5 text-[#9A7132] dark:text-[#D4AF6A]" />
            <span>{t.vault.torahTracker}</span>
          </div>
          {torahItems.length > 0 ? (
            <div className="mt-1.5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-mono-tabular">
                <span className="font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                  {torahItems[0].columns_checked || 0} / {torahItems[0].total_columns || 245} cols
                </span>
                <button
                  onClick={() => handleIncrementTorahColumn(torahItems[0])}
                  className="text-[11px] text-[#9A7132] dark:text-[#E8C98A] hover:underline font-medium"
                >
                  +1 Column Audited
                </button>
              </div>
              <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                <div
                  style={{
                    width: `${Math.round(
                      ((torahItems[0].columns_checked || 0) / (torahItems[0].total_columns || 245)) *
                        100
                    )}%`,
                  }}
                  className="h-full bg-[#9A7132] dark:bg-[#D4AF6A]"
                />
              </div>
            </div>
          ) : (
            <div className="text-xs text-[#57534E] dark:text-[#94A3B8] mt-2">
              No Sefer Torah registered yet.
            </div>
          )}
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 min-w-0">
        <div className="relative flex-1 w-full max-w-md min-w-0">
          <Search className="w-4 h-4 text-[#57534E] dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.vault.searchPlaceholder}
            className="w-full max-w-full pl-9 pr-3 py-2 rounded-lg border border-black/12 dark:border-white/12 bg-[#FFFDF8] dark:bg-[#111622] text-xs text-[#1C1917] dark:text-[#F8F5EE] focus:outline-none focus:border-[#D4AF6A]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 max-w-full overflow-x-auto">
          {(
            [
              { id: 'all', label: t.vault.allTypes },
              { id: 'mezuzah', label: 'מזוזה' },
              { id: 'tefillin_yad', label: 'תפילין יד' },
              { id: 'tefillin_rosh', label: 'תפילין ראש' },
              { id: 'sefer_torah', label: 'ספר תורה' },
              { id: 'megillah', label: 'מגילה' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === f.id
                  ? 'bg-[#FFFDF8] dark:bg-[#1B2335] text-[#9A7132] dark:text-[#E8C98A]'
                  : 'text-[#57534E] dark:text-[#94A3B8]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vault Inventory Table */}
      <div className="rounded-xl surface-panel overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#57534E] dark:text-[#94A3B8]">
            {t.vault.emptyState}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-black/8 dark:border-white/8 text-[11px] uppercase tracking-wider text-[#57534E] dark:text-[#94A3B8]">
                  <th className="py-3 px-4 font-medium">{t.vault.ownerName}</th>
                  <th className="py-3 px-4 font-medium">Type &amp; Script</th>
                  <th className="py-3 px-4 font-medium">{t.vault.lastChecked}</th>
                  <th className="py-3 px-4 font-medium">{t.vault.nextCheck}</th>
                  <th className="py-3 px-4 font-medium">Verdict</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/6 dark:divide-white/6 text-xs">
                {filtered.map((item) => {
                  const dueStatus = getDueStatus(item.next_check_due);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                          {item.owner_name}
                        </div>
                        <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8]">
                          {item.room_or_label}
                          {item.item_type === 'sefer_torah' &&
                            ` · ${item.columns_checked || 0}/${item.total_columns || 245} cols`}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#1C1917] dark:text-[#F8F5EE]">
                          {DOCUMENT_PRESETS[item.item_type].hebrewName}
                        </div>
                        <div className="text-[11px] text-[#57534E] dark:text-[#94A3B8]">
                          {SCRIPT_PROFILES[item.script_style].hebrewName}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
                        {item.last_checked_at
                          ? new Date(item.last_checked_at).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular">
                        <div
                          className={`inline-flex items-center gap-1 font-medium ${
                            dueStatus === 'overdue'
                              ? 'text-red-600 dark:text-red-400'
                              : dueStatus === 'due_soon'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {dueStatus === 'overdue' && <AlertCircle className="w-3.5 h-3.5" />}
                          <span>
                            {item.next_check_due
                              ? new Date(item.next_check_due).toLocaleDateString()
                              : '—'}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#57534E] dark:text-[#94A3B8]">
                          {dueStatus === 'overdue'
                            ? t.vault.overdue
                            : dueStatus === 'due_soon'
                              ? t.vault.dueSoon
                              : t.vault.upToDate}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge verdict={item.latest_verdict} lang={lang} compact />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => onInspectInStudio(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#9A7132]/35 dark:border-[#D4AF6A]/35 text-[#9A7132] dark:text-[#E8C98A] hover:bg-[#D4AF6A]/10 font-medium"
                          >
                            <Microscope className="w-3.5 h-3.5" />
                            <span>{t.vault.inspectInStudio}</span>
                          </button>
                          <button
                            onClick={() => openEditModal(item)}
                            className="p-1.5 rounded border border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-[#1C1917] dark:hover:text-[#F8F5EE]"
                            aria-label="Edit item"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDeleteItem(item.id)}
                            className="p-1.5 rounded border border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8] hover:text-red-500"
                            aria-label={t.vault.deleteConfirm}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Vault Item Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg max-h-[85dvh] flex flex-col rounded-xl surface-panel shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-black/8 dark:border-white/8">
              <h2 className="text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE] truncate">
                {editingItem ? 'Edit STAM Asset' : t.vault.addItem}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded text-[#57534E] dark:text-[#94A3B8] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-[#57534E] dark:text-[#94A3B8] mb-1">
                  {t.vault.ownerName}
                </label>
                <input
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-[#1C1917] dark:text-[#F8F5EE]"
                  placeholder="e.g., ოჯახი კოენი / Tbilisi Synagogue"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block font-medium text-[#57534E] dark:text-[#94A3B8] mb-1">
                    {t.studio.docType}
                  </label>
                  <select
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value as DocumentType)}
                    className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-[#F7F3EA] dark:bg-[#0D111A] px-2.5 py-2 text-[#1C1917] dark:text-[#F8F5EE]"
                  >
                    {(Object.keys(DOCUMENT_PRESETS) as DocumentType[]).map((k) => (
                      <option key={k} value={k}>
                        {DOCUMENT_PRESETS[k].hebrewName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block font-medium text-[#57534E] dark:text-[#94A3B8] mb-1">
                    {t.studio.scriptStyle}
                  </label>
                  <select
                    value={scriptStyle}
                    onChange={(e) => setScriptStyle(e.target.value as ScriptStyle)}
                    className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-[#F7F3EA] dark:bg-[#0D111A] px-2.5 py-2 text-[#1C1917] dark:text-[#F8F5EE]"
                  >
                    <option value="beis_yosef">בית יוסף (Beis Yosef)</option>
                    <option value="arizal">האריז&quot;ל (Arizal)</option>
                    <option value="vellish">וועליש (Vellish)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#57534E] dark:text-[#94A3B8] mb-1">
                  {t.vault.locationLabel}
                </label>
                <input
                  value={roomLabel}
                  onChange={(e) => setRoomLabel(e.target.value)}
                  className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 text-[#1C1917] dark:text-[#F8F5EE]"
                  placeholder="e.g., Front Door 15cm / Shel Rosh"
                />
              </div>

              {itemType === 'mezuzah' && (
                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={isPublicMezuzah}
                    onChange={(e) => setIsPublicMezuzah(e.target.checked)}
                    className="accent-[#D4AF6A] shrink-0"
                  />
                  <span className="text-[#1C1917] dark:text-[#F8F5EE]">{t.vault.publicMezuzah}</span>
                </label>
              )}

              {itemType === 'sefer_torah' && (
                <div>
                  <label className="block font-medium text-[#57534E] dark:text-[#94A3B8] mb-1">
                    Audited Columns (0–245)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={245}
                    value={columnsChecked}
                    onChange={(e) => setColumnsChecked(Number(e.target.value))}
                    className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE]"
                  />
                </div>
              )}
            </div>

            <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3.5 border-t border-black/8 dark:border-white/8">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs text-[#57534E] dark:text-[#94A3B8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold"
              >
                Save Asset
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

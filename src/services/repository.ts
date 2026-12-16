import type {
  ActiveLearningSample,
  BillingCycle,
  DocumentType,
  Inspection,
  LetterAnomaly,
  PaymentProvider,
  PhysicalCheck,
  PlanTier,
  Profile,
  ScriptStyle,
  StamVaultItem,
  Subscription,
  Transaction,
  UserRole,
} from '../types/stam';
import { STAM_CLASSES } from '../halacha/canonicalTexts';
import { measureAsyncPhase } from '../engine/perfTracer';

const DB_NAME = 'ktav_vault_studio_v1';
const DB_VERSION = 1;
const AUTH_KEY = 'ktav_active_user_id';
const STORES = [
  'profiles',
  'subscriptions',
  'transactions',
  'stam_vault_items',
  'inspections',
  'letter_anomalies',
  'physical_checks',
  'active_learning_samples',
] as const;

type StoreName = (typeof STORES)[number];

export function isSupabaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
  );
}

// Singleton IDBDatabase connection + graceful in-memory fallback for restricted private/iframe browsers
let cachedDbPromise: Promise<IDBDatabase | null> | null = null;
const memoryFallback = new Map<StoreName, Map<string, unknown>>();

function getMemoryStore(storeName: StoreName): Map<string, unknown> {
  let map = memoryFallback.get(storeName);
  if (!map) {
    map = new Map<string, unknown>();
    memoryFallback.set(storeName, map);
  }
  return map;
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (cachedDbPromise) return cachedDbPromise;
  if (typeof indexedDB === 'undefined') {
    cachedDbPromise = Promise.resolve(null);
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        STORES.forEach((store) => {
          if (!db.objectStoreNames.contains(store)) {
            db.createObjectStore(store, { keyPath: 'id' });
          }
        });
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        console.warn('[KtavPerf] IndexedDB unavailable, using in-memory session store:', req.error);
        resolve(null);
      };
      req.onblocked = () => {
        console.warn('[KtavPerf] IndexedDB open blocked, falling back to in-memory store.');
        resolve(null);
      };
    } catch (err) {
      console.warn('[KtavPerf] IndexedDB exception, using in-memory store:', err);
      resolve(null);
    }
  });

  return cachedDbPromise;
}

async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  if (!db) {
    return Array.from(getMemoryStore(storeName).values()) as T[];
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut<T extends { id: string }>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    getMemoryStore(storeName).set(value.id, value);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

async function idbPutBatch(
  entries: Array<{ storeName: StoreName; items: Array<{ id: string }> }>
): Promise<void> {
  const activeEntries = entries.filter((e) => e.items.length > 0);
  if (activeEntries.length === 0) return;

  const db = await openDatabase();
  if (!db) {
    for (const entry of activeEntries) {
      const store = getMemoryStore(entry.storeName);
      for (const item of entry.items) store.set(item.id, item);
    }
    return;
  }

  const storeNames = Array.from(new Set(activeEntries.map((e) => e.storeName)));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, 'readwrite');
    for (const entry of activeEntries) {
      const objectStore = tx.objectStore(entry.storeName);
      for (const item of entry.items) {
        objectStore.put(item);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('IndexedDB batch transaction aborted'));
  });
}

async function idbDelete(storeName: StoreName, id: string): Promise<void> {
  const db = await openDatabase();
  if (!db) {
    getMemoryStore(storeName).delete(id);
    return;
  }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Generates crisp synthetic 64x64 binary + color sample crops for initial Dataset Lab seeding.
 */
function createSeedLetterCrops(char: string, defectTag: ActiveLearningSample['defect_tag']): {
  binary64: string;
  color: string;
} {
  if (typeof document === 'undefined') {
    return { binary64: '', color: '' };
  }
  const cBin = document.createElement('canvas');
  cBin.width = 64;
  cBin.height = 64;
  const bCtx = cBin.getContext('2d')!;
  bCtx.fillStyle = '#000000';
  bCtx.fillRect(0, 0, 64, 64);
  bCtx.fillStyle = '#FFFFFF';
  bCtx.font = '700 44px "Frank Ruhl Libre", serif';
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText(char === 'DAMAGED' ? 'ה' : char, 32, 34);
  if (defectTag === 'DAMAGED') {
    bCtx.strokeStyle = '#000000';
    bCtx.lineWidth = 3;
    bCtx.beginPath();
    bCtx.moveTo(10, 32);
    bCtx.lineTo(54, 36);
    bCtx.stroke();
  }

  const cCol = document.createElement('canvas');
  cCol.width = 96;
  cCol.height = 96;
  const colCtx = cCol.getContext('2d')!;
  colCtx.fillStyle = '#F2E5C4';
  colCtx.fillRect(0, 0, 96, 96);
  colCtx.fillStyle = '#181410';
  colCtx.font = '700 62px "Frank Ruhl Libre", serif';
  colCtx.textAlign = 'center';
  colCtx.textBaseline = 'middle';
  colCtx.fillText(char === 'DAMAGED' ? 'ה' : char, 48, 52);
  if (defectTag === 'DAMAGED') {
    colCtx.strokeStyle = '#F2E5C4';
    colCtx.lineWidth = 4;
    colCtx.beginPath();
    colCtx.moveTo(16, 48);
    colCtx.lineTo(80, 54);
    colCtx.stroke();
  }

  return {
    binary64: cBin.toDataURL('image/png'),
    color: cCol.toDataURL('image/png'),
  };
}

function addMonthsIso(date: Date, months: number): string {
  const copy = new Date(date.getTime());
  copy.setMonth(copy.getMonth() + months);
  return copy.toISOString();
}

export function computeNextCheckDue(
  itemType: DocumentType,
  fromDate: Date,
  isPublicMezuzah = false
): string {
  if (itemType === 'mezuzah') {
    // Twice in 7 years = every 42 months (3.5 years); public Mezuzot = twice in 50 years (25 years)
    return addMonthsIso(fromDate, isPublicMezuzah ? 300 : 42);
  }
  if (itemType === 'tefillin_yad' || itemType === 'tefillin_rosh') {
    return addMonthsIso(fromDate, 42);
  }
  return addMonthsIso(fromDate, 60);
}

const DEFAULT_USER_ID = 'sofer-demo-001';

async function ensureSeeded(): Promise<void> {
  const profiles = await idbGetAll<Profile>('profiles');
  if (profiles.length > 0) return;

  const now = new Date();
  const profile: Profile = {
    id: DEFAULT_USER_ID,
    email: 'sofer.david@ktavvault.studio',
    full_name: 'რაბი დავით ბენ-შლომო',
    role: 'sofer',
    sofer_license_id: 'VAAD-STAM-4821',
    default_script: 'beis_yosef',
    plan_tier: 'sofer_pro',
    credits_balance: 14,
    scans_used_this_month: 2,
    stripe_customer_id: 'cus_ktav_demo_4821',
    created_at: addMonthsIso(now, -8),
  };
  await idbPut('profiles', profile);

  const sub: Subscription = {
    id: 'sub-demo-001',
    user_id: DEFAULT_USER_ID,
    plan_id: 'sofer_pro',
    billing_cycle: 'annual',
    status: 'active',
    current_period_end: addMonthsIso(now, 9),
    cancel_at_period_end: false,
  };
  await idbPut('subscriptions', sub);

  const seedTransactions: Transaction[] = [
    {
      id: 'tx-1001',
      user_id: DEFAULT_USER_ID,
      type: 'subscription',
      item_name: 'Sofer Pro (Annual -20%)',
      amount_cents: 27900,
      currency: 'USD',
      credits_delta: 0,
      status: 'paid',
      provider_ref: 'pi_3Qx8Ktav92a1',
      provider: 'stripe',
      created_at: addMonthsIso(now, -3),
    },
    {
      id: 'tx-1002',
      user_id: DEFAULT_USER_ID,
      type: 'one_time',
      item_name: 'Home Mezuzah Bundle (10 Credits)',
      amount_cents: 1999,
      currency: 'USD',
      credits_delta: 10,
      status: 'paid',
      provider_ref: 'bog_ipay_884210',
      provider: 'bog_ipay',
      created_at: addMonthsIso(now, -1),
    },
  ];
  for (const tx of seedTransactions) await idbPut('transactions', tx);

  const seedVault: StamVaultItem[] = [
    {
      id: 'vault-mez-01',
      user_id: DEFAULT_USER_ID,
      owner_name: 'ოჯახი გოლდშტეინი (თბილისი)',
      item_type: 'mezuzah',
      script_style: 'beis_yosef',
      room_or_label: 'მთავარი შესასვლელი კარი · 15 სმ',
      is_public_mezuzah: false,
      last_checked_at: addMonthsIso(now, -44), // Overdue (> 42 months!)
      next_check_due: addMonthsIso(now, -2),
      latest_verdict: 'needs_repair',
    },
    {
      id: 'vault-mez-02',
      user_id: DEFAULT_USER_ID,
      owner_name: 'დიდი სინაგოგა (ლესელიძე)',
      item_type: 'mezuzah',
      script_style: 'vellish',
      room_or_label: 'დარბაზის ცენტრალური შესასვლელი (Public)',
      is_public_mezuzah: true,
      last_checked_at: addMonthsIso(now, -18),
      next_check_due: addMonthsIso(now, 282),
      latest_verdict: 'mehadrin',
    },
    {
      id: 'vault-tef-01',
      user_id: DEFAULT_USER_ID,
      owner_name: 'იოსებ მიხელაშვილი',
      item_type: 'tefillin_rosh',
      script_style: 'arizal',
      room_or_label: 'თფილინ შელ როშ · גסות מהודרות',
      last_checked_at: addMonthsIso(now, -40),
      next_check_due: addMonthsIso(now, 2), // Due soon!
      latest_verdict: 'bdieved',
    },
    {
      id: 'vault-torah-01',
      user_id: DEFAULT_USER_ID,
      owner_name: 'თბილისის ცენტრალური სინაგოგა',
      item_type: 'sefer_torah',
      script_style: 'beis_yosef',
      room_or_label: 'სეფერ თორა #04 · 42 ხაზი (וו"י העמודים)',
      columns_checked: 168,
      total_columns: 245,
      last_checked_at: addMonthsIso(now, -1),
      next_check_due: addMonthsIso(now, 59),
      latest_verdict: 'mehadrin',
    },
    {
      id: 'vault-meg-01',
      user_id: DEFAULT_USER_ID,
      owner_name: 'მაქონ „ქთავ კოდეშ“',
      item_type: 'megillah',
      script_style: 'beis_yosef',
      room_or_label: 'მეგილათ ესთერი · 21 ხაზი (המלך)',
      last_checked_at: addMonthsIso(now, -10),
      next_check_due: addMonthsIso(now, 50),
      latest_verdict: 'mehadrin',
    },
  ];
  for (const item of seedVault) await idbPut('stam_vault_items', item);

  const seedInspection: Inspection = {
    id: 'insp-seed-01',
    item_id: 'vault-mez-01',
    user_id: DEFAULT_USER_ID,
    document_type: 'mezuzah',
    script_style: 'beis_yosef',
    verdict: 'needs_repair',
    optical_blur_score: 482.4,
    optical_glare_pct: 0.4,
    median_letter_height_px: 64,
    total_letters: 126,
    escalated_letters_count: 5,
    arbitrator_model: 'gemini-4-hydrogen',
    dibuk_count: 1,
    crack_count: 1,
    missing_extra_count: 0,
    kesidran_irreparable: false,
    sacred_name_alerts: 1,
    notes: 'საწყისი დემო აუდიტი — დაფიქსირდა 1 დიბუკი და 1 სუსტი ბზარი.',
    certificate_code: 'KVS-2026-4821-MEZ',
    created_at: addMonthsIso(now, -1),
  };
  await idbPut('inspections', seedInspection);

  // Seed initial Active Learning 64x64 crops across key Hebrew letters + DAMAGED
  const seedSpecs: { char: string; script: ScriptStyle; tag: ActiveLearningSample['defect_tag'] }[] = [
    { char: 'ש', script: 'beis_yosef', tag: 'CLEAN' },
    { char: 'מ', script: 'beis_yosef', tag: 'CLEAN' },
    { char: 'ע', script: 'beis_yosef', tag: 'CLEAN' },
    { char: 'ד', script: 'beis_yosef', tag: 'CLEAN' },
    { char: 'ר', script: 'beis_yosef', tag: 'CLEAN' },
    { char: 'ה', script: 'arizal', tag: 'CLEAN' },
    { char: 'ח', script: 'arizal', tag: 'CLEAN' },
    { char: 'י', script: 'arizal', tag: 'CLEAN' },
    { char: 'ו', script: 'vellish', tag: 'CLEAN' },
    { char: 'א', script: 'vellish', tag: 'CLEAN' },
    { char: 'ל', script: 'beis_yosef', tag: 'CLEAN' },
    { char: 'DAMAGED', script: 'beis_yosef', tag: 'DAMAGED' },
  ];

  for (let i = 0; i < seedSpecs.length; i++) {
    const spec = seedSpecs[i];
    const crops = createSeedLetterCrops(spec.char, spec.tag);
    const classIdx = Math.max(0, STAM_CLASSES.indexOf(spec.char));
    const sample: ActiveLearningSample = {
      id: `al-seed-${i + 1}`,
      user_id: DEFAULT_USER_ID,
      script_style: spec.script,
      verified_class_idx: classIdx,
      verified_char: spec.char,
      defect_tag: spec.tag,
      binary_crop_64_b64: crops.binary64,
      color_crop_b64: crops.color,
      source_inspection_id: 'insp-seed-01',
      created_at: addMonthsIso(now, 0),
    };
    await idbPut('active_learning_samples', sample);
  }

  localStorage.setItem(AUTH_KEY, DEFAULT_USER_ID);
}

export const Repository = {
  async init(): Promise<{
    profile: Profile;
    subscription: Subscription | null;
    transactions: Transaction[];
    vaultItems: StamVaultItem[];
    inspections: Inspection[];
    samples: ActiveLearningSample[];
  }> {
    await ensureSeeded();
    const activeId = localStorage.getItem(AUTH_KEY) || DEFAULT_USER_ID;
    const profiles = await idbGetAll<Profile>('profiles');
    const profile = profiles.find((p) => p.id === activeId) || profiles[0];

    const [subs, txs, vault, inspections, samples] = await Promise.all([
      idbGetAll<Subscription>('subscriptions'),
      idbGetAll<Transaction>('transactions'),
      idbGetAll<StamVaultItem>('stam_vault_items'),
      idbGetAll<Inspection>('inspections'),
      idbGetAll<ActiveLearningSample>('active_learning_samples'),
    ]);

    return {
      profile,
      subscription: subs.find((s) => s.user_id === profile.id) || null,
      transactions: txs
        .filter((t) => t.user_id === profile.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      vaultItems: vault.filter((v) => v.user_id === profile.id),
      inspections: inspections
        .filter((i) => i.user_id === profile.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      samples: samples
        .filter((s) => s.user_id === profile.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    };
  },

  async saveProfile(profile: Profile): Promise<Profile> {
    await idbPut('profiles', profile);
    localStorage.setItem(AUTH_KEY, profile.id);
    return profile;
  },

  async signUpOrSignIn(params: {
    email: string;
    fullName?: string;
    role?: UserRole;
  }): Promise<Profile> {
    const profiles = await idbGetAll<Profile>('profiles');
    const existing = profiles.find(
      (p) => p.email.toLowerCase() === params.email.trim().toLowerCase()
    );
    if (existing) {
      localStorage.setItem(AUTH_KEY, existing.id);
      return existing;
    }

    const created: Profile = {
      id: `user-${Date.now()}`,
      email: params.email.trim().toLowerCase(),
      full_name: params.fullName?.trim() || params.email.split('@')[0],
      role: params.role || 'sofer',
      sofer_license_id: params.role === 'sofer' ? `STAM-${Math.floor(1000 + Math.random() * 9000)}` : '',
      default_script: 'beis_yosef',
      plan_tier: 'starter',
      credits_balance: 3,
      scans_used_this_month: 0,
      created_at: new Date().toISOString(),
    };
    await idbPut('profiles', created);
    localStorage.setItem(AUTH_KEY, created.id);
    return created;
  },

  async recordScanConsumption(profile: Profile, consumeCredit: boolean): Promise<Profile> {
    const updated: Profile = {
      ...profile,
      scans_used_this_month: profile.scans_used_this_month + 1,
      credits_balance: consumeCredit ? Math.max(0, profile.credits_balance - 1) : profile.credits_balance,
    };
    await idbPut('profiles', updated);
    return updated;
  },

  async updateSubscription(
    profile: Profile,
    planId: PlanTier,
    cycle: BillingCycle,
    amountCents: number,
    provider: PaymentProvider
  ): Promise<{ profile: Profile; subscription: Subscription; transaction: Transaction }> {
    const now = new Date();
    const updatedProfile: Profile = { ...profile, plan_tier: planId };
    await idbPut('profiles', updatedProfile);

    const subscription: Subscription = {
      id: `sub-${profile.id}`,
      user_id: profile.id,
      plan_id: planId,
      billing_cycle: cycle,
      status: 'active',
      current_period_end: addMonthsIso(now, cycle === 'annual' ? 12 : 1),
      cancel_at_period_end: false,
    };
    await idbPut('subscriptions', subscription);

    const transaction: Transaction = {
      id: `tx-${Date.now()}`,
      user_id: profile.id,
      type: 'subscription',
      item_name: `${planId.replace('_', ' ').toUpperCase()} (${cycle})`,
      amount_cents: amountCents,
      currency: 'USD',
      credits_delta: 0,
      status: 'paid',
      provider_ref: `${provider}_${Math.random().toString(36).slice(2, 10)}`,
      provider,
      created_at: now.toISOString(),
    };
    await idbPut('transactions', transaction);

    return { profile: updatedProfile, subscription, transaction };
  },

  async cancelSubscription(subscription: Subscription): Promise<Subscription> {
    const updated: Subscription = { ...subscription, cancel_at_period_end: true };
    await idbPut('subscriptions', updated);
    return updated;
  },

  async purchaseCreditPack(
    profile: Profile,
    itemName: string,
    amountCents: number,
    creditsDelta: number,
    provider: PaymentProvider
  ): Promise<{ profile: Profile; transaction: Transaction }> {
    const updatedProfile: Profile = {
      ...profile,
      credits_balance: profile.credits_balance + creditsDelta,
    };
    await idbPut('profiles', updatedProfile);

    const transaction: Transaction = {
      id: `tx-${Date.now()}`,
      user_id: profile.id,
      type: 'one_time',
      item_name: itemName,
      amount_cents: amountCents,
      currency: 'USD',
      credits_delta: creditsDelta,
      status: 'paid',
      provider_ref: `${provider}_${Math.random().toString(36).slice(2, 10)}`,
      provider,
      created_at: new Date().toISOString(),
    };
    await idbPut('transactions', transaction);
    return { profile: updatedProfile, transaction };
  },

  async upsertVaultItem(item: StamVaultItem): Promise<StamVaultItem> {
    await idbPut('stam_vault_items', item);
    return item;
  },

  async deleteVaultItem(id: string): Promise<void> {
    await idbDelete('stam_vault_items', id);
  },

  async saveInspection(
    inspection: Inspection,
    anomalies: LetterAnomaly[],
    physicalCheck?: PhysicalCheck
  ): Promise<void> {
    // Cap persisted anomalies per inspection (max 120) and batch into a SINGLE IndexedDB transaction
    const cappedAnomalies = anomalies.slice(0, 120);
    await measureAsyncPhase(
      'IndexedDB: saveInspection',
      () =>
        idbPutBatch([
          { storeName: 'inspections', items: [inspection] },
          { storeName: 'letter_anomalies', items: cappedAnomalies },
          { storeName: 'physical_checks', items: physicalCheck ? [physicalCheck] : [] },
        ]),
      `1 inspection + ${cappedAnomalies.length} anomalies`
    );
  },

  async updateInspection(inspection: Inspection): Promise<void> {
    await measureAsyncPhase('IndexedDB: updateInspection', () =>
      idbPut('inspections', inspection)
    );
  },

  async updateAnomaly(anomaly: LetterAnomaly): Promise<void> {
    await measureAsyncPhase('IndexedDB: updateAnomaly', () =>
      idbPut('letter_anomalies', anomaly)
    );
  },

  async savePhysicalCheck(check: PhysicalCheck): Promise<void> {
    await measureAsyncPhase('IndexedDB: savePhysicalCheck', () =>
      idbPut('physical_checks', check)
    );
  },

  async getLatestInspectionForItem(itemId: string): Promise<{
    inspection: Inspection;
    anomalies: LetterAnomaly[];
    physicalCheck: PhysicalCheck | null;
  } | null> {
    const [allInspections, allAnomalies, allChecks] = await Promise.all([
      idbGetAll<Inspection>('inspections'),
      idbGetAll<LetterAnomaly>('letter_anomalies'),
      idbGetAll<PhysicalCheck>('physical_checks'),
    ]);
    const matching = allInspections
      .filter((i) => i.item_id === itemId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (matching.length === 0) return null;

    const latest = matching[0];
    const anomalies = allAnomalies
      .filter((a) => a.inspection_id === latest.id)
      .sort((a, b) => a.letter_index - b.letter_index);
    const physicalCheck =
      allChecks.find((c) => c.inspection_id === latest.id) || null;

    return { inspection: latest, anomalies, physicalCheck };
  },

  async addActiveLearningSample(sample: ActiveLearningSample): Promise<ActiveLearningSample> {
    await idbPut('active_learning_samples', sample);
    return sample;
  },

  async deleteActiveLearningSample(id: string): Promise<void> {
    await idbDelete('active_learning_samples', id);
  },
};

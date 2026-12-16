import type {
  BillingCycle,
  PaymentProvider,
  PlanTier,
  Profile,
} from '../types/stam';

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audienceKa: string;
  audienceEn: string;
  monthlyUsd: number;
  annualUsd: number;
  monthlyScanLimit: number | 'unlimited';
  includesArbitrator: boolean;
  includesTorah245: boolean;
  featuresKa: string[];
  featuresEn: string[];
}

export interface CreditPackDefinition {
  id: string;
  name: string;
  nameKa: string;
  priceUsd: number;
  amountCents: number;
  credits: number;
  descriptionKa: string;
  descriptionEn: string;
}

export const SUBSCRIPTION_PLANS: PlanDefinition[] = [
  {
    id: 'starter',
    name: 'Starter',
    audienceKa: 'კერძო მფლობელებისთვის',
    audienceEn: 'For private STAM owners',
    monthlyUsd: 0,
    annualUsd: 0,
    monthlyScanLimit: 3,
    includesArbitrator: false,
    includesTorah245: false,
    featuresKa: [
      '3 სკანირება თვეში (ოპტიკური კარიბჭე + ლოკალური OpenCV)',
      'ბავშვის ტესტის (תינוק) ინტერაქტიული მოდალი',
      '4-კუთხის პერსპექტივის გასწორება და სკელეტონი',
      'მეზუზების 3.5-წლიანი შეხსენებები (5 ერთეულამდე)',
    ],
    featuresEn: [
      '3 scans/month (Optical Gate + Local OpenCV topology)',
      'Interactive Blind Child Test modal',
      '4-corner perspective dewarp & morphological skeleton',
      '3.5-year Mezuzah reminders (up to 5 vault items)',
    ],
  },
  {
    id: 'sofer_pro',
    name: 'Sofer Pro',
    audienceKa: 'სერტიფიცირებული სოფერებისა და მაგიჰებისთვის',
    audienceEn: 'For certified Soferim & Magihim',
    monthlyUsd: 29,
    annualUsd: 279,
    monthlyScanLimit: 'unlimited',
    includesArbitrator: true,
    includesTorah245: false,
    featuresKa: [
      'ულიმიტო მეზუზა, თფილინი და მეგილას აუდიტი',
      'ლოკალური ONNX + ბრმა Gemini 4 Vision არბიტრი',
      'חסרות ויתרות, კესიდრანის (כסדרן) და שם קודש დაცვა',
      'בתים ורצועות აუდიტი, ბრენდირებული PDF სერტიფიკატები და Dataset Lab',
    ],
    featuresEn: [
      'Unlimited Mezuzah, Tefillin & Megillah hybrid scans',
      'Local ONNX + Targeted Blind Gemini 4 Vision Arbitrator',
      "Chaserot v'Yeterot, Kesidran & Sacred Name Protection Lock",
      'Batim/Retzuot checks, Branded PDF Certificates & Active Learning Lab',
    ],
  },
  {
    id: 'machon_enterprise',
    name: 'Machon Enterprise',
    audienceKa: 'სინაგოგებისა და STAM ინსტიტუტებისთვის',
    audienceEn: 'For Synagogues & Machon Institutions',
    monthlyUsd: 89,
    annualUsd: 849,
    monthlyScanLimit: 'unlimited',
    includesArbitrator: true,
    includesTorah245: true,
    featuresKa: [
      'ყველაფერი Sofer Pro გეგმიდან',
      '245-სვეტიანი სეფერ თორას აუდიტის ტრეკერი',
      'მრავალმომხმარებლიანი გუნდის მართვა და ჯგუფური სკანირება',
      'საკუთარი ONNX მოდელის კალიბრაციის ZIP/Manifest ექსპორტი',
    ],
    featuresEn: [
      'Everything included in Sofer Pro',
      '245-Column Sefer Torah Audit Tracker',
      'Multi-seat Machon access & batch column scanning',
      'Custom ONNX calibration export for PyTorch / Colab',
    ],
  },
];

export const CREDIT_PACKS: CreditPackDefinition[] = [
  {
    id: 'pack_single_deep',
    name: 'Single Deep Check Pass',
    nameKa: 'ერთჯერადი სრული შემოწმება',
    priceUsd: 4.99,
    amountCents: 499,
    credits: 1,
    descriptionKa: '1 სრული 4-ეტაპიანი ჰიბრიდული სკანირება + ოფიციალური PDF სერტიფიკატი',
    descriptionEn: '1 full 4-stage hybrid scan + official signed PDF Certificate',
  },
  {
    id: 'pack_home_mezuzah',
    name: 'Home Mezuzah Bundle',
    nameKa: 'სახლის მეზუზების პაკეტი (10x)',
    priceUsd: 19.99,
    amountCents: 1999,
    credits: 10,
    descriptionKa: '10 ჰიბრიდული კრედიტი + 3.5-წლიანი შეხსენებების ციფრული საცავი',
    descriptionEn: '10 hybrid inspection credits + 3.5-year reminder vault tracking',
  },
  {
    id: 'pack_sefer_torah',
    name: 'Full Sefer Torah Audit Pack',
    nameKa: 'სრული სეფერ თორას აუდიტი (250x)',
    priceUsd: 79.99,
    amountCents: 7999,
    credits: 250,
    descriptionKa: '250 სვეტის კრედიტი სრული 245-სვეტიანი სეფერ თორას აუდიტისთვის',
    descriptionEn: '250 column credits covering a full 245-column Sefer Torah audit',
  },
];

export const PAYMENT_PROVIDERS: { id: PaymentProvider; name: string; region: string }[] = [
  { id: 'stripe', name: 'Stripe', region: 'Global (USD / EUR)' },
  { id: 'tranzila', name: 'Tranzila', region: 'Israel (ILS / USD)' },
  { id: 'cardcom', name: 'Cardcom', region: 'Israel (ILS)' },
  { id: 'bog_ipay', name: 'BOG iPay', region: 'Georgia (GEL / USD)' },
];

export function canRunHybridScan(profile: Profile): {
  allowed: boolean;
  willConsumeCredit: boolean;
  remainingLabel: string;
} {
  if (profile.plan_tier === 'sofer_pro' || profile.plan_tier === 'machon_enterprise') {
    return { allowed: true, willConsumeCredit: false, remainingLabel: 'Unlimited' };
  }
  if (profile.scans_used_this_month < 3) {
    return {
      allowed: true,
      willConsumeCredit: false,
      remainingLabel: `${3 - profile.scans_used_this_month}/3 Free`,
    };
  }
  if (profile.credits_balance > 0) {
    return {
      allowed: true,
      willConsumeCredit: true,
      remainingLabel: `${profile.credits_balance} Credits`,
    };
  }
  return { allowed: false, willConsumeCredit: false, remainingLabel: '0 Remaining' };
}

export function getPlanPriceCents(plan: PlanDefinition, cycle: BillingCycle): number {
  return Math.round((cycle === 'annual' ? plan.annualUsd : plan.monthlyUsd) * 100);
}

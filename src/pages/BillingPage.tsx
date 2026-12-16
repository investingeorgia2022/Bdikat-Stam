import React, { useState } from 'react';
import {
  Check,
  Coins,
  CreditCard,
  Lock,
  Receipt,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  BillingCycle,
  Language,
  PaymentProvider,
  PlanTier,
  Profile,
  Subscription,
  Transaction,
} from '../types/stam';
import { TRANSLATIONS } from '../i18n/translations';
import {
  CREDIT_PACKS,
  PAYMENT_PROVIDERS,
  SUBSCRIPTION_PLANS,
  getPlanPriceCents,
} from '../services/monetization';

interface BillingPageProps {
  lang: Language;
  profile: Profile;
  subscription: Subscription | null;
  transactions: Transaction[];
  onSubscribe: (
    planId: PlanTier,
    cycle: BillingCycle,
    amountCents: number,
    provider: PaymentProvider
  ) => Promise<void>;
  onCancelSubscription: () => Promise<void>;
  onPurchaseCredits: (
    itemName: string,
    amountCents: number,
    creditsDelta: number,
    provider: PaymentProvider
  ) => Promise<void>;
}

interface CheckoutIntent {
  kind: 'subscription' | 'pack';
  title: string;
  amountCents: number;
  planId?: PlanTier;
  cycle?: BillingCycle;
  creditsDelta?: number;
}

export const BillingPage: React.FC<BillingPageProps> = ({
  lang,
  profile,
  subscription,
  transactions,
  onSubscribe,
  onCancelSubscription,
  onPurchaseCredits,
}) => {
  const t = TRANSLATIONS[lang];
  const [cycle, setCycle] = useState<BillingCycle>(subscription?.billing_cycle || 'annual');
  const [checkout, setCheckout] = useState<CheckoutIntent | null>(null);
  const [provider, setProvider] = useState<PaymentProvider>('stripe');
  const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4242');
  const [cardExpiry, setCardExpiry] = useState('09 / 29');
  const [cardCvc, setCardCvc] = useState('842');
  const [processing, setProcessing] = useState(false);

  const handleConfirmCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkout) return;
    setProcessing(true);
    await new Promise((r) => setTimeout(r, 420));
    if (checkout.kind === 'subscription' && checkout.planId && checkout.cycle) {
      await onSubscribe(checkout.planId, checkout.cycle, checkout.amountCents, provider);
    } else if (checkout.kind === 'pack' && checkout.creditsDelta) {
      await onPurchaseCredits(checkout.title, checkout.amountCents, checkout.creditsDelta, provider);
    }
    setProcessing(false);
    setCheckout(null);
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 lg:px-8 py-5 sm:py-6 space-y-8 min-w-0">
      {/* Header + Billing Cycle Toggle */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-2.5">
            <CreditCard className="w-5 h-5 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
            <span className="break-words">{t.billing.title}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#57534E] dark:text-[#94A3B8] mt-1 break-words">
            {t.billing.subtitle}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 self-start max-w-full">
          <button
            type="button"
            onClick={() => setCycle('monthly')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              cycle === 'monthly'
                ? 'bg-[#FFFDF8] dark:bg-[#1B2335] text-[#1C1917] dark:text-[#F8F5EE]'
                : 'text-[#57534E] dark:text-[#94A3B8]'
            }`}
          >
            {t.billing.monthly}
          </button>
          <button
            type="button"
            onClick={() => setCycle('annual')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center gap-1.5 ${
              cycle === 'annual'
                ? 'bg-[#FFFDF8] dark:bg-[#1B2335] text-[#9A7132] dark:text-[#E8C98A]'
                : 'text-[#57534E] dark:text-[#94A3B8]'
            }`}
          >
            <span>{t.billing.annual}</span>
            <span className="text-[10px] font-mono-tabular text-emerald-600 dark:text-emerald-400">
              {t.billing.save20}
            </span>
          </button>
        </div>
      </div>

      {/* 3 Subscription Tiers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isCurrent = profile.plan_tier === plan.id;
          const displayPrice = cycle === 'annual' ? plan.annualUsd : plan.monthlyUsd;
          const features = lang === 'en' ? plan.featuresEn : plan.featuresKa;
          const highlight = plan.id === 'sofer_pro';

          return (
            <div
              key={plan.id}
              className={`rounded-xl p-6 flex flex-col justify-between border ${
                highlight
                  ? 'border-[#9A7132] dark:border-[#D4AF6A] bg-[#FFFDF8] dark:bg-[#141B2B]'
                  : 'surface-panel'
              }`}
            >
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-[#9A7132] dark:text-[#E8C98A]">
                    {lang === 'en' ? plan.audienceEn : plan.audienceKa}
                  </div>
                  <div className="flex items-center justify-between mt-1">
                    <h2 className="text-lg font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                      {plan.name}
                    </h2>
                    {isCurrent && (
                      <span className="text-[11px] font-mono-tabular text-emerald-600 dark:text-emerald-400 font-semibold">
                        {t.billing.currentPlan}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-baseline gap-1 font-mono-tabular">
                  <span className="text-3xl font-bold text-[#1C1917] dark:text-[#F8F5EE]">
                    ${displayPrice}
                  </span>
                  <span className="text-xs text-[#57534E] dark:text-[#94A3B8]">
                    {displayPrice === 0 ? '/ forever' : cycle === 'annual' ? '/ year' : '/ month'}
                  </span>
                </div>

                <ul className="space-y-2.5 pt-2 border-t border-black/8 dark:border-white/8 text-xs text-[#1C1917] dark:text-[#F8F5EE]/90">
                  {features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-6 space-y-2">
                {isCurrent ? (
                  <>
                    <div className="w-full py-2 text-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      {t.billing.currentPlan}
                      {subscription?.cancel_at_period_end ? ' (Cancels at period end)' : ''}
                    </div>
                    {plan.id !== 'starter' && subscription && !subscription.cancel_at_period_end && (
                      <button
                        onClick={onCancelSubscription}
                        className="w-full py-1.5 text-[11px] text-[#57534E] dark:text-[#94A3B8] hover:text-red-500"
                      >
                        {t.billing.cancelSub}
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    onClick={() => {
                      const amountCents = getPlanPriceCents(plan, cycle);
                      if (amountCents === 0) {
                        onSubscribe(plan.id, cycle, 0, 'stripe');
                      } else {
                        setCheckout({
                          kind: 'subscription',
                          title: `${plan.name} (${cycle})`,
                          amountCents,
                          planId: plan.id,
                          cycle,
                        });
                      }
                    }}
                    className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-opacity hover:opacity-90 ${
                      highlight
                        ? 'bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12]'
                        : 'border border-[#9A7132]/40 dark:border-[#D4AF6A]/40 text-[#9A7132] dark:text-[#E8C98A]'
                    }`}
                  >
                    {t.billing.upgradePlan}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* One-Time Credit Packs */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A]" />
            <span>{t.billing.creditPacksTitle}</span>
          </h2>
          <p className="text-xs text-[#57534E] dark:text-[#94A3B8] mt-0.5">
            {t.billing.creditPacksSub}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {CREDIT_PACKS.map((pack) => (
            <div key={pack.id} className="p-5 rounded-xl surface-panel flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                    {lang === 'ka' ? pack.nameKa : pack.name}
                  </h3>
                  <span className="font-mono-tabular text-base font-bold text-[#9A7132] dark:text-[#E8C98A]">
                    ${pack.priceUsd.toFixed(2)}
                  </span>
                </div>
                <p className="text-xs text-[#57534E] dark:text-[#94A3B8]">
                  {lang === 'en' ? pack.descriptionEn : pack.descriptionKa}
                </p>
              </div>
              <button
                onClick={() =>
                  setCheckout({
                    kind: 'pack',
                    title: `${pack.name} (${pack.credits} Credits)`,
                    amountCents: pack.amountCents,
                    creditsDelta: pack.credits,
                  })
                }
                className="w-full py-2 px-3 rounded-lg border border-[#9A7132]/40 dark:border-[#D4AF6A]/40 text-xs font-semibold text-[#9A7132] dark:text-[#E8C98A] hover:bg-[#D4AF6A]/10 transition-colors"
              >
                {t.billing.buyPack} · +{pack.credits} {t.topbar.credits}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Invoices & Transactions Ledger */}
      <section className="rounded-xl surface-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black/8 dark:border-white/8 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE] flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A]" />
            <span>{t.billing.invoicesTitle}</span>
          </h2>
          <span className="text-xs font-mono-tabular text-[#57534E] dark:text-[#94A3B8]">
            Balance: {profile.credits_balance} credits
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-black/6 dark:border-white/6 text-[11px] uppercase tracking-wider text-[#57534E] dark:text-[#94A3B8]">
                <th className="py-2.5 px-5 font-medium">Date</th>
                <th className="py-2.5 px-5 font-medium">Item</th>
                <th className="py-2.5 px-5 font-medium">Gateway Ref</th>
                <th className="py-2.5 px-5 font-medium text-right">Credits</th>
                <th className="py-2.5 px-5 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/6 dark:divide-white/6 font-mono-tabular">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-2.5 px-5 text-[#57534E] dark:text-[#94A3B8]">
                    {new Date(tx.created_at).toLocaleDateString()}
                  </td>
                  <td className="py-2.5 px-5 font-sans font-medium text-[#1C1917] dark:text-[#F8F5EE]">
                    {tx.item_name}
                  </td>
                  <td className="py-2.5 px-5 text-[#57534E] dark:text-[#94A3B8]">
                    {tx.provider_ref}
                  </td>
                  <td className="py-2.5 px-5 text-right text-emerald-600 dark:text-emerald-400">
                    {tx.credits_delta > 0 ? `+${tx.credits_delta}` : '—'}
                  </td>
                  <td className="py-2.5 px-5 text-right font-semibold text-[#1C1917] dark:text-[#F8F5EE]">
                    ${(tx.amount_cents / 100).toFixed(2)} {tx.currency}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Stripe-Styled Multi-Provider Checkout Modal */}
      {checkout && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmCheckout}
            className="w-full max-w-md max-h-[85dvh] flex flex-col rounded-xl surface-panel shadow-2xl overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-black/8 dark:border-white/8">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-4 h-4 text-[#9A7132] dark:text-[#D4AF6A] shrink-0" />
                <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F8F5EE] truncate">
                  {t.billing.checkoutTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckout(null)}
                className="p-1 text-[#57534E] dark:text-[#94A3B8] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-5 space-y-4 text-xs">
              <div className="p-3 rounded-lg bg-black/[0.03] dark:bg-white/[0.03] border border-black/8 dark:border-white/8 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[#1C1917] dark:text-[#F8F5EE] break-words">
                  {checkout.title}
                </span>
                <span className="font-mono-tabular text-base font-bold text-[#9A7132] dark:text-[#E8C98A] shrink-0">
                  ${(checkout.amountCents / 100).toFixed(2)}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#57534E] dark:text-[#94A3B8] mb-1.5">
                  {t.billing.payProvider}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {PAYMENT_PROVIDERS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProvider(p.id)}
                      className={`p-2 rounded-md border text-left transition-colors min-w-0 ${
                        provider === p.id
                          ? 'border-[#D4AF6A] bg-[#D4AF6A]/15 text-[#1C1917] dark:text-[#F8F5EE]'
                          : 'border-black/10 dark:border-white/10 text-[#57534E] dark:text-[#94A3B8]'
                      }`}
                    >
                      <div className="font-semibold truncate">{p.name}</div>
                      <div className="text-[10px] opacity-80 truncate">{p.region}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] text-[#57534E] dark:text-[#94A3B8] mb-1">
                    Card Number
                  </label>
                  <input
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="min-w-0">
                    <label className="block text-[11px] text-[#57534E] dark:text-[#94A3B8] mb-1">
                      Expiry
                    </label>
                    <input
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                      className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE]"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] text-[#57534E] dark:text-[#94A3B8] mb-1">
                      CVC
                    </label>
                    <input
                      value={cardCvc}
                      onChange={(e) => setCardCvc(e.target.value)}
                      className="w-full max-w-full rounded-md border border-black/15 dark:border-white/15 bg-transparent px-3 py-2 font-mono-tabular text-[#1C1917] dark:text-[#F8F5EE]"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-[#57534E] dark:text-[#94A3B8]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Instant Preview Sandbox Adapter — credits apply immediately.</span>
              </div>
            </div>

            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-black/8 dark:border-white/8 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckout(null)}
                className="px-4 py-2 rounded-md border border-black/10 dark:border-white/10 text-xs text-[#57534E] dark:text-[#94A3B8]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={processing}
                className="px-4 py-2 rounded-md bg-[#9A7132] dark:bg-[#D4AF6A] text-white dark:text-[#090C12] text-xs font-semibold disabled:opacity-50"
              >
                {processing ? 'Processing...' : t.billing.completePayment}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

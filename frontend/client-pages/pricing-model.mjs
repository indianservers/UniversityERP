// Shared with backend/school_billing.py. Public estimates never collect payment.
import catalog from '../public/pricing-catalog.json' with { type: 'json' };
export const PRICING = catalog;

export function estimate(students, requests, annual = false) {
  const tier = PRICING.tiers.find(item => students <= item.max);
  if (!tier) return null;
  const base = tier.price * (annual ? 1 - PRICING.annualDiscount : 1);
  const extra = Math.max(0, requests - PRICING.includedRequests);
  const usage = extra / 1000 * PRICING.perThousand;
  return { tier, base, extra, usage, total: base + usage, annualBase: base * 12 };
}

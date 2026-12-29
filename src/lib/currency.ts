/**
 * Centralized Indian Rupee (INR / ₹) currency formatting and deterministic
 * application-side budget calculation helpers for GRUHABUDDY.
 *
 * IMPORTANT: Catalog reference prices are stored internally in USD for backward
 * compatibility with existing saved projects. All UI displays, AI prompts,
 * budget calculations, and exports use INR (₹) by default and label generated
 * amounts as "Estimated Prices" (never verified market/vendor quotes).
 */

export const DEFAULT_CURRENCY = 'INR' as const;
export const DEFAULT_CURRENCY_SYMBOL = '₹' as const;

/** Fixed reference conversion rate used solely to derive estimated INR catalog prices. */
export const USD_TO_INR_RATE = 84;

export type BudgetStatusCode = 'within_budget' | 'budget_exceeded' | 'no_budget_set';

export interface BudgetRecommendationJson {
  item: string;
  quantity: number;
  price_inr: number;
  price_type: 'estimated';
}

export interface BudgetSummaryJson {
  currency: 'INR';
  currency_symbol: '₹';
  user_budget_inr: number | null;
  recommendations: BudgetRecommendationJson[];
  total_cost_inr: number;
  remaining_budget_inr: number | null;
  budget_status: BudgetStatusCode;
}

const inrNumberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

/**
 * Formats a numeric amount using Indian digit grouping (e.g. 150000 -> "1,50,000").
 */
export function formatInrNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return inrNumberFormatter.format(safe);
}

/**
 * Formats an amount in Indian Rupees with symbol (e.g. 150000 -> "₹1,50,000").
 */
export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (safe < 0) {
    return `-₹${inrNumberFormatter.format(Math.abs(safe))}`;
  }
  return `₹${inrNumberFormatter.format(safe)}`;
}

/**
 * Converts a reference USD catalog price into a realistic rounded INR estimate.
 * - >= ₹1,000: rounded to nearest ₹100
 * - >= ₹100: rounded to nearest ₹50
 * - < ₹100: rounded to nearest ₹1
 */
export function usdToInr(usd: number): number {
  if (!Number.isFinite(usd) || usd <= 0) return 0;
  const raw = usd * USD_TO_INR_RATE;
  if (raw >= 1000) return Math.round(raw / 100) * 100;
  if (raw >= 100) return Math.round(raw / 50) * 50;
  return Math.round(raw);
}

/**
 * Converts a user-entered INR amount to approximate USD only for legacy numeric fields.
 */
export function inrToUsd(inr: number): number {
  if (!Number.isFinite(inr) || inr <= 0) return 0;
  return Math.round(inr / USD_TO_INR_RATE);
}

/**
 * Resolves an item's effective unit price in INR.
 * Prefers explicit user-entered customPriceInr over legacy customPriceUsd or base priceUsd.
 */
export function getItemUnitPriceInr(item: {
  priceUsd: number;
  customPriceUsd?: number;
  customPriceInr?: number;
}): number {
  if (
    typeof item.customPriceInr === 'number' &&
    Number.isFinite(item.customPriceInr) &&
    item.customPriceInr >= 0
  ) {
    return Math.round(item.customPriceInr);
  }
  if (
    typeof item.customPriceUsd === 'number' &&
    Number.isFinite(item.customPriceUsd) &&
    item.customPriceUsd >= 0
  ) {
    return usdToInr(item.customPriceUsd);
  }
  return usdToInr(item.priceUsd);
}

/**
 * Returns true if the item carries a user-overridden price instead of a studio estimate.
 */
export function hasCustomItemPrice(item: {
  customPriceUsd?: number;
  customPriceInr?: number;
}): boolean {
  return (
    (typeof item.customPriceInr === 'number' &&
      Number.isFinite(item.customPriceInr) &&
      item.customPriceInr >= 0) ||
    (typeof item.customPriceUsd === 'number' &&
      Number.isFinite(item.customPriceUsd) &&
      item.customPriceUsd >= 0)
  );
}

export function getBudgetStatusLabel(status: BudgetStatusCode): string {
  if (status === 'within_budget') return 'Within Budget';
  if (status === 'budget_exceeded') return 'Budget Exceeded';
  return 'No Budget Set';
}

/**
 * Deterministically computes the exact INR budget summary JSON on the application
 * side so totals and remaining amounts never depend on LLM arithmetic.
 */
export function buildBudgetSummaryJson(
  items: { item: string; quantity: number; price_inr: number }[],
  userBudgetInr?: number | null
): BudgetSummaryJson {
  const normalized: BudgetRecommendationJson[] = items
    .map((entry) => {
      const qty = Math.max(1, Math.round(Number.isFinite(entry.quantity) ? entry.quantity : 1));
      const price = Math.max(0, Math.round(Number.isFinite(entry.price_inr) ? entry.price_inr : 0));
      return {
        item: String(entry.item ?? '').trim() || 'Item',
        quantity: qty,
        price_inr: price,
        price_type: 'estimated' as const,
      };
    });

  const totalCostInr = normalized.reduce((sum, r) => sum + r.price_inr * r.quantity, 0);
  const validBudget =
    typeof userBudgetInr === 'number' && Number.isFinite(userBudgetInr) && userBudgetInr > 0
      ? Math.round(userBudgetInr)
      : null;
  const remainingBudgetInr = validBudget !== null ? validBudget - totalCostInr : null;
  const budgetStatus: BudgetStatusCode =
    validBudget === null
      ? 'no_budget_set'
      : totalCostInr <= validBudget
        ? 'within_budget'
        : 'budget_exceeded';

  return {
    currency: DEFAULT_CURRENCY,
    currency_symbol: DEFAULT_CURRENCY_SYMBOL,
    user_budget_inr: validBudget,
    recommendations: normalized,
    total_cost_inr: totalCostInr,
    remaining_budget_inr: remainingBudgetInr,
    budget_status: budgetStatus,
  };
}

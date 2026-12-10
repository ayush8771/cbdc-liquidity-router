import { formatPercent, formatUsd } from "../../lib/format";

// The routing contract permits a float32 overshoot of up to 1e-6 in the completion ratio.
export const SHARE_TOLERANCE = 1e-6;

const preciseUsd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

export function isTransactionAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isFinite(amount) && amount >= 0;
}

export function formatTransactionUsd(amount: unknown): string {
  if (!isTransactionAmount(amount)) return "Not available";
  if (amount === 0) return "$0";
  if (amount < 0.01) return "<$0.01";
  return amount < 1 ? preciseUsd.format(amount) : formatUsd(amount);
}

export function transactionCompletionText(
  amountUsd: number,
  executedUsd: number | null,
  completionRatio: number | null,
  hasUnroutedBalance = false,
): string | null {
  if (!isTransactionAmount(amountUsd) || amountUsd === 0 || !isTransactionAmount(executedUsd) ||
      !isTransactionAmount(completionRatio) || completionRatio > 1 + SHARE_TOLERANCE) return null;
  if (Math.abs(executedUsd / amountUsd - completionRatio) > SHARE_TOLERANCE) return null;

  const display = formatPercent(completionRatio === 0 ? 0 : Math.min(1, completionRatio));
  if (executedUsd > 0 && display === formatPercent(0)) return "<0.1%";
  if ((hasUnroutedBalance || executedUsd < amountUsd) && display === formatPercent(1)) return "<100%";
  return display;
}

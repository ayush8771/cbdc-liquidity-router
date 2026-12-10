import type { DecisionView } from "../detailTypes";
import { SHARE_TOLERANCE, isTransactionAmount, transactionCompletionText } from "../transactionAmounts";

export function detailCompletionText(amountUsd: number, totals: DecisionView["totals"] | null | undefined): string | null {
  if (!totals || !isTransactionAmount(amountUsd) || amountUsd === 0) return null;
  const { completionRatio, executedUsd, requestedUsd, unroutedAmountBasedUsd } = totals;
  if (![executedUsd, requestedUsd, unroutedAmountBasedUsd].every(isTransactionAmount)) return null;

  const accountedShare = executedUsd / amountUsd + unroutedAmountBasedUsd / amountUsd;
  if (Math.abs(accountedShare - 1) > SHARE_TOLERANCE) return null;
  return transactionCompletionText(amountUsd, executedUsd, completionRatio, unroutedAmountBasedUsd > 0);
}

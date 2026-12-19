/**
 * Supplier-invoice operational local amounts keep the first two decimal
 * places of amount × ROE (truncate, do not round). Example: 484.2677 → 484.26.
 * Any leftover difference versus Inv/CRN is entered by the user as a
 * separate round-off charge.
 */

import {
  clampMoneyAmountBound,
  isMoneyWholeNumberMode,
} from "./nonDecimalMoneyAmount";

export function rawChargeLocalAmount(
  amount: number | null | undefined,
  roe: number | null | undefined,
): number {
  const raw = (amount ?? 0) * (roe ?? 0);
  return Number.isFinite(raw) ? raw : 0;
}

/** Keep the first two decimal places; do not round the third digit up. */
export function truncateLocalAmountToTwoDecimals(
  value: number | null | undefined,
): number | null {
  if (value == null || !Number.isFinite(value)) {
    return value === undefined ? null : (value ?? null);
  }
  if (isMoneyWholeNumberMode()) {
    return clampMoneyAmountBound(value);
  }
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(value) * 100 + 1e-8)) / 100;
}

export function truncatedChargeLocalAmount(
  amount: number | null | undefined,
  roe: number | null | undefined,
): number | null {
  return truncateLocalAmountToTwoDecimals(rawChargeLocalAmount(amount, roe));
}

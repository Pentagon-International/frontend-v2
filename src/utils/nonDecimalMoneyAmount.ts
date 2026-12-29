/**
 * Monetary amount decimal handling.
 * When non-decimal mode is enabled (currently Vietnam branches): whole numbers via Math.round.
 * Otherwise: 2 decimal places.
 *
 * Pages that round amounts during render/submit should call
 * `bindMoneyWholeNumberMode(isVietnamBranchFromUser(user))` each render
 * so module-level helpers (clampAmount, houseChargeAmounts) stay in sync.
 */

import { getDefaultUserBranch } from "./userNumberFormat";
import { roundToDecimals } from "./numberInputUtils";
import { formatAmountForDisplay } from "./amountDisplayFormat";

export type VietnamBranchDetectInput = {
  countryCode?: string | null;
  countryName?: string | null;
  branchCode?: string | null;
  branchName?: string | null;
  currencyCode?: string | null;
};

export type VietnamBranchUser = {
  branches?: Array<{
    is_default?: boolean;
    branch_code?: string | null;
    branch_name?: string | null;
    country?: {
      country_code?: string | null;
      country_name?: string | null;
    } | null;
    currency?: { currency_code?: string | null } | null;
  } | null> | null;
  country?: {
    country_code?: string | null;
    country_name?: string | null;
  } | null;
} | null | undefined;

export function isVietnamBranch(input: VietnamBranchDetectInput): boolean {
  const country = String(input.countryCode ?? "")
    .trim()
    .toUpperCase();
  if (country === "VN" || country === "VNM") return true;

  const countryName = String(input.countryName ?? "")
    .trim()
    .toUpperCase();
  if (
    countryName.includes("VIETNAM") ||
    countryName.includes("VIET NAM")
  ) {
    return true;
  }

  const branchCode = String(input.branchCode ?? "")
    .trim()
    .toUpperCase();
  if (
    branchCode === "VN" ||
    branchCode === "VNM" ||
    branchCode.includes("VIETNAM")
  ) {
    return true;
  }

  const branchName = String(input.branchName ?? "")
    .trim()
    .toUpperCase();
  if (
    branchName.includes("VIETNAM") ||
    branchName.includes("VIET NAM")
  ) {
    return true;
  }

  // Fallback when only currency is known (e.g. sparse branch payloads).
  if (!country && !branchCode && !branchName) {
    const currency = String(input.currencyCode ?? "")
      .trim()
      .toUpperCase();
    if (currency === "VND") return true;
  }

  return false;
}

export function isVietnamBranchFromUser(user: VietnamBranchUser): boolean {
  const branch = getDefaultUserBranch(user?.branches);
  if (
    isVietnamBranch({
      countryCode: branch?.country?.country_code,
      countryName: branch?.country?.country_name,
      branchCode: branch?.branch_code,
      branchName: branch?.branch_name,
      currencyCode: branch?.currency?.currency_code,
    })
  ) {
    return true;
  }

  return isVietnamBranch({
    countryCode: user?.country?.country_code,
    countryName: user?.country?.country_name,
  });
}

/** Mantine NumberInput decimalScale for money fields (0 = non-decimal). */
export function getAmountDecimalScale(noDecimals: boolean): 0 | 2 {
  return noDecimals ? 0 : 2;
}

/**
 * Round a finite monetary value.
 * Non-decimal mode: nearest whole number (100.5 → 101, 100.3 → 100).
 * Else: 2 decimal places.
 */
export function roundMoneyAmount(value: number, noDecimals: boolean): number {
  if (!Number.isFinite(value)) return value;
  return noDecimals ? Math.round(value) : parseFloat(value.toFixed(2));
}

export function clampMoneyAmount(
  value: number | null | undefined,
  noDecimals = false,
): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return roundMoneyAmount(n, noDecimals);
}

export function formatMoneyAmount(
  value: number | null | undefined,
  noDecimals: boolean,
): string {
  const clamped = clampMoneyAmount(value ?? 0, noDecimals);
  if (clamped == null) return noDecimals ? "0" : "0.00";
  return noDecimals ? String(clamped) : clamped.toFixed(2);
}

/** Session flag so existing module-level clampAmount helpers pick up non-decimal mode. */
let moneyWholeNumberMode = false;

export function bindMoneyWholeNumberMode(noDecimals: boolean): void {
  moneyWholeNumberMode = Boolean(noDecimals);
}

export function isMoneyWholeNumberMode(): boolean {
  return moneyWholeNumberMode;
}

export function clampMoneyAmountBound(
  value: number | null | undefined,
): number | null {
  return clampMoneyAmount(value, moneyWholeNumberMode);
}

export function roundMoneyAmountBound(value: number): number {
  return roundMoneyAmount(value, moneyWholeNumberMode);
}

export function formatMoneyAmountBound(
  value: number | null | undefined,
): string {
  return formatMoneyAmount(value, moneyWholeNumberMode);
}

/**
 * UI-only grouped amount (totals / amount columns).
 * Keeps Vietnam whole-number rounding. Do not use for inputs or payloads.
 */
export function formatMoneyAmountForUi(
  value: number | null | undefined,
  noDecimals = moneyWholeNumberMode,
): string {
  const clamped = clampMoneyAmount(value ?? 0, noDecimals);
  return formatAmountForDisplay(clamped ?? 0, {
    fractionDigits: noDecimals ? 0 : 2,
  });
}

/** UI-only grouped currency amount (always 2 decimal places). */
export function formatCurrencyAmountForUi(
  value: number | null | undefined,
): string {
  return formatMoneyAmountForUi(value, false);
}

export function getBoundAmountDecimalScale(): 0 | 2 {
  return getAmountDecimalScale(moneyWholeNumberMode);
}

/**
 * Currency charge fields (amount, cost, per-unit): always 2 decimal places.
 */
export function roundCurrencyMoneyToDecimals(
  value: number | string | null | undefined,
): number | null | undefined {
  return roundToDecimals(value, 2);
}

/**
 * Local amount fields: whole numbers when non-decimal mode (Vietnam) is bound.
 */
export function roundLocalMoneyToDecimals(
  value: number | string | null | undefined,
): number | null | undefined {
  if (moneyWholeNumberMode) {
    if (value === null) return null;
    if (value === undefined) return undefined;
    if (value === "") return undefined;
    const num = typeof value === "string" ? parseFloat(value) : value;
    if (!Number.isFinite(num)) return undefined;
    return Math.round(num);
  }
  return roundToDecimals(value, 2);
}

/**
 * Drop-in for currency amount fields that currently use `roundToDecimals(..., 2)`.
 * Always 2 decimal places (not affected by Vietnam whole-number mode).
 */
export function roundMoneyToDecimals(
  value: number | string | null | undefined,
): number | null | undefined {
  return roundCurrencyMoneyToDecimals(value);
}

export function clampCurrencyMoneyAmountBound(
  value: number | null | undefined,
): number | null {
  return clampMoneyAmount(value, false);
}

/**
 * GST amount rounding: always 2 decimal places.
 * Uses the third decimal only — 0–4 keeps the first two digits,
 * 5–9 rounds the second decimal up.
 * e.g. 12.344 → 12.34, 12.345 → 12.35, 6705.585 → 6705.59.
 * Independent of Vietnam whole-number mode.
 */
export function roundGstMoneyHalfUp(value: number): number {
  if (!Number.isFinite(value)) return value;
  const sign = value < 0 ? -1 : 1;
  // Stabilize IEEE-754 noise so values like 8.575 are not read as 8.574999...
  const [intPart, frac = ""] = Math.abs(value).toFixed(8).split(".");
  const first = Number(frac[0] ?? "0");
  const second = Number(frac[1] ?? "0");
  const third = Number(frac[2] ?? "0");
  let hundredths = Number(intPart) * 100 + first * 10 + second;
  if (third >= 5) hundredths += 1;
  return (sign * hundredths) / 100;
}

export function clampGstMoneyAmount(
  value: number | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return roundGstMoneyHalfUp(n);
}

export function formatGstMoneyAmount(
  value: number | null | undefined,
): string {
  const clamped = clampGstMoneyAmount(value ?? 0);
  return (clamped ?? 0).toFixed(2);
}

export function roundGstMoneyToDecimals(
  value: number | string | null | undefined,
): number | null | undefined {
  if (value === null) return null;
  if (value === undefined) return undefined;
  if (value === "") return undefined;
  const num = typeof value === "string" ? parseFloat(value) : value;
  if (!Number.isFinite(num)) return undefined;
  return roundGstMoneyHalfUp(num);
}

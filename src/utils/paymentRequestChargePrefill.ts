/**
 * Maps job/house/estimate charge rows into Payment Request create navigation state.
 * PRQ cost fields use amount_per_unit (cost/unit) and amount (total cost).
 */

import {
  clampGstMoneyAmount,
  clampMoneyAmountBound,
} from "./nonDecimalMoneyAmount";

export type ChargeSourceForPrqPrefill = {
  charge_id?: number | null;
  charge_name?: string;
  currency?: string;
  currency_code?: string;
  currency_id?: string | number | null;
  roe?: number | null;
  /** House charges: cost-side FX (PRQ uses cost only — no sell fallback). */
  cost_currency?: string;
  cost_currency_code?: string;
  cost_currency_id?: string | number | null;
  cost_roe?: number | null;
  unit_code?: string;
  unit?: string;
  unit_id?: string | number | null;
  no_of_unit?: number | null;
  no_of_units?: number | null;
  unit_cost?: number | null;
  cost_per_unit?: number | null;
  total_cost?: number | null;
  cost_local_amount?: number | null;
  local_amount?: number | null;
  supplier_code?: string | null;
  supplier_name?: string | null;
};

export type PaymentRequestChargePrefillContext = {
  job_no: string;
  sub_job?: string;
  segment?: string;
  cn_r?: string;
};

export type PaymentRequestPrefillSource = "estimate" | "house";

export type PartyAddressLike = {
  address_type?: string;
  gst_id?: string | null;
  gst_registration_status?: string | null;
  state_id?: number | null;
  state?: unknown;
};

/** True when party address GST registration status is Registered. */
export function isGstRegistrationRegistered(status: unknown): boolean {
  return (
    String(status ?? "")
      .trim()
      .toLowerCase() === "registered"
  );
}

function toNumOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clampPrqAmount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return clampMoneyAmountBound(value);
}

/** CGST/SGST/IGST: always 2 dp, rounded by the third decimal. */
function clampPrqGstAmount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return clampGstMoneyAmount(value);
}

/** Cost/unit for PRQ — house charges use unit_cost; estimates use cost_per_unit. */
export function resolvePrqCostPerUnit(
  charge: ChargeSourceForPrqPrefill,
): number | null {
  return toNumOrNull(charge.unit_cost ?? charge.cost_per_unit);
}

/** Total cost for PRQ — never falls back to sell amount. */
export function resolvePrqTotalCost(
  charge: ChargeSourceForPrqPrefill,
): number | null {
  const total = toNumOrNull(charge.total_cost);
  if (total != null) return total;

  const qty = toNumOrNull(charge.no_of_unit ?? charge.no_of_units);
  const costPerUnit = resolvePrqCostPerUnit(charge);
  if (qty != null && costPerUnit != null && qty > 0 && costPerUnit > 0) {
    return clampPrqAmount(qty * costPerUnit);
  }

  return null;
}

/** PRQ amount/local amount from qty × cost/unit and amount × ROE. */
export function recalculatePrqChargeAmounts(charge: {
  no_of_unit?: number | null;
  amount_per_unit?: number | null;
  roe?: number | null;
}): { amount: number | null; amount_in_local: number | null } {
  const qty = toNumOrNull(charge.no_of_unit);
  const costPerUnit = toNumOrNull(charge.amount_per_unit);
  const roe = toNumOrNull(charge.roe);

  let amount: number | null = null;
  if (qty != null && costPerUnit != null && qty > 0 && costPerUnit > 0) {
    amount = clampPrqAmount(qty * costPerUnit);
  }

  let amount_in_local: number | null = null;
  if (amount != null && roe != null && roe > 0) {
    amount_in_local = clampPrqAmount(amount * roe);
  }

  return { amount, amount_in_local };
}

/**
 * Billable PRQ charge completeness: Local Amount only.
 * Do not validate no_of_unit / amount_per_unit — those are input drivers for
 * calculated Amount / Local Amount (and GST rows often have neither).
 * ROE rules are validated separately via validateRoeForCurrency.
 */
export function getPrqChargeRowCompletenessErrors(charge: {
  amount_in_local?: number | null;
  local_amount?: number | null;
}): {
  amount_in_local?: string;
} {
  const localAmount = toNumOrNull(
    charge.amount_in_local ?? charge.local_amount,
  );
  if (localAmount == null || localAmount <= 0) {
    return { amount_in_local: "Local Amount is required" };
  }
  return {};
}

export function isPrqChargeRowComplete(charge: {
  amount_in_local?: number | null;
  local_amount?: number | null;
  roe?: number | null;
}): boolean {
  if (Object.keys(getPrqChargeRowCompletenessErrors(charge)).length > 0) {
    return false;
  }
  const roe = toNumOrNull(charge.roe);
  return roe != null && roe > 0;
}

export function findPrimaryPartyAddress(
  addresses: PartyAddressLike[] | undefined | null,
): PartyAddressLike | undefined {
  if (!Array.isArray(addresses) || addresses.length === 0) return undefined;
  return (
    addresses.find(
      (address) =>
        String(address.address_type ?? "").trim().toUpperCase() === "PRIMARY",
    ) ?? addresses[0]
  );
}

/** Resolve GST registration from primary (or first) party address. */
export function isPartyGstRegistered(
  addresses: PartyAddressLike[] | undefined | null,
): boolean {
  const primary = findPrimaryPartyAddress(addresses);
  if (!primary) return false;
  return isGstRegistrationRegistered(primary.gst_registration_status);
}

/**
 * True only when status is explicitly Unregistered.
 * Blank/missing status keeps existing GST behaviour (backward compatible).
 */
export function isPartyGstUnregistered(
  addresses: PartyAddressLike[] | undefined | null,
): boolean {
  const primary = findPrimaryPartyAddress(addresses);
  if (!primary) return false;
  return (
    String(primary.gst_registration_status ?? "")
      .trim()
      .toLowerCase() === "unregistered"
  );
}

export function getPartyGstFromPrimaryAddress(
  addresses: PartyAddressLike[] | undefined | null,
): string {
  const primary = findPrimaryPartyAddress(addresses);
  const gst = primary?.gst_id;
  return gst != null && String(gst).trim() !== "" ? String(gst).trim() : "";
}

export type PartyGstOption = {
  value: string;
  address: PartyAddressLike;
};

/** Unique GST numbers from party addresses (primary first when present). */
export function collectPartyGstOptions(
  addresses: PartyAddressLike[] | undefined | null,
): PartyGstOption[] {
  if (!Array.isArray(addresses) || addresses.length === 0) return [];

  const primary = findPrimaryPartyAddress(addresses);
  const seen = new Set<string>();
  const options: PartyGstOption[] = [];

  const pushOption = (address: PartyAddressLike) => {
    const gst =
      address.gst_id != null ? String(address.gst_id).trim() : "";
    if (!gst || seen.has(gst)) return;
    seen.add(gst);
    options.push({ value: gst, address });
  };

  if (primary) pushOption(primary);
  for (const address of addresses) pushOption(address);

  return options;
}

export function findPartyAddressByGst(
  addresses: PartyAddressLike[] | undefined | null,
  gst: string,
): PartyAddressLike | undefined {
  const target = String(gst ?? "").trim();
  if (!target || !Array.isArray(addresses)) return undefined;
  return addresses.find(
    (address) => String(address.gst_id ?? "").trim() === target,
  );
}

export function resolveStateCodeFromPartyAddress(
  address: PartyAddressLike | undefined,
  stateOptions: Array<{ value: string; label?: string }>,
): string {
  if (!address) return "";

  const stateCandidate = address.state_id ?? address.state;
  if (stateCandidate == null || String(stateCandidate).trim() === "") {
    return "";
  }

  const candidateStr = String(stateCandidate).trim();
  const numericMatch = candidateStr.match(/^\d+$/);
  const matchedState = numericMatch
    ? (stateOptions.find((s) => String(s.value).trim() === candidateStr) ??
      null)
    : (stateOptions.find(
        (s) =>
          String(s.label ?? "")
            .trim()
            .toLowerCase() === candidateStr.toLowerCase(),
      ) ?? null);

  return (
    matchedState?.value ?? (numericMatch ? candidateStr : candidateStr)
  );
}

export function findPartyAddressByStateId(
  addresses: PartyAddressLike[] | undefined | null,
  stateId: string,
  stateOptions: Array<{ value: string; label?: string }>,
): PartyAddressLike | undefined {
  const target = String(stateId ?? "").trim();
  if (!target || !Array.isArray(addresses)) return undefined;

  return addresses.find(
    (address) => resolveStateCodeFromPartyAddress(address, stateOptions) === target,
  );
}

export function getPartyGstForStateId(
  addresses: PartyAddressLike[] | undefined | null,
  stateId: string,
  stateOptions: Array<{ value: string; label?: string }>,
): string {
  const address = findPartyAddressByStateId(addresses, stateId, stateOptions);
  const gst = address?.gst_id;
  return gst != null && String(gst).trim() !== "" ? String(gst).trim() : "";
}

/** Unique state options from party addresses (primary first when present). */
export function collectPartyStateOptions(
  addresses: PartyAddressLike[] | undefined | null,
  stateOptions: Array<{ value: string; label?: string }>,
): Array<{ value: string; label: string }> {
  if (!Array.isArray(addresses) || addresses.length === 0) return [];

  const primary = findPrimaryPartyAddress(addresses);
  const seen = new Set<string>();
  const options: Array<{ value: string; label: string }> = [];

  const pushOption = (address: PartyAddressLike) => {
    const value = resolveStateCodeFromPartyAddress(address, stateOptions);
    if (!value || seen.has(value)) return;
    seen.add(value);
    const masterLabel = stateOptions.find((s) => s.value === value)?.label;
    const addressStateLabel =
      address.state != null ? String(address.state).trim() : "";
    options.push({
      value,
      label: masterLabel ?? (addressStateLabel || value),
    });
  };

  if (primary) pushOption(primary);
  for (const address of addresses) pushOption(address);

  return options;
}

export function extractPartyAddressesFromRecord(
  record: unknown,
): PartyAddressLike[] {
  if (!record || typeof record !== "object") return [];
  const data = record as {
    addresses_data?: PartyAddressLike[];
    addresses?: PartyAddressLike[];
  };
  const addresses = data.addresses_data ?? data.addresses;
  return Array.isArray(addresses) ? addresses : [];
}

export type PartyTdsSectionLike = {
  section_id?: number | null;
  section_code?: string | null;
  section_name?: string | null;
  tds_section_code?: string | null;
  tds_section_name?: string | null;
};

export function extractPartyTdsSectionsFromRecord(
  record: unknown,
): PartyTdsSectionLike[] {
  if (!record || typeof record !== "object") return [];
  const data = record as {
    tds_section_data?: PartyTdsSectionLike[];
    tds_sections?: PartyTdsSectionLike[];
  };
  const rows = data.tds_section_data ?? data.tds_sections;
  return Array.isArray(rows) ? rows : [];
}

/**
 * TDS section code mapped from a party (vendor/agent/customer) master record.
 * Matched against the TDS section master options so an inactive or unknown code
 * is never pushed into the dropdown. Options built as `{name} - {code}`.
 */
export function resolvePartyTdsSectionCode(
  tdsSections: PartyTdsSectionLike[] | null | undefined,
  tdsSectionOptions?: Array<{ value: string; label?: string }>,
): string {
  const rows = Array.isArray(tdsSections) ? tdsSections : [];
  const options = Array.isArray(tdsSectionOptions) ? tdsSectionOptions : [];

  for (const row of rows) {
    const code = String(row.section_code ?? row.tds_section_code ?? "").trim();
    if (code) {
      if (options.length === 0) return code;
      const matched = options.find(
        (option) =>
          String(option.value).trim().toUpperCase() === code.toUpperCase(),
      );
      if (matched) return matched.value;
    }

    const name = String(row.section_name ?? row.tds_section_name ?? "")
      .trim()
      .toUpperCase();
    if (!name || options.length === 0) continue;
    const matchedByName = options.find((option) => {
      const label = String(option.label ?? "")
        .trim()
        .toUpperCase();
      return label === name || label.startsWith(`${name} - `);
    });
    if (matchedByName) return matchedByName.value;
  }

  return "";
}

export function mergeStateOptionsWithPartyAddresses(
  stateOptions: Array<{ value: string; label?: string }>,
  partyStateOptions: Array<{ value: string; label: string }>,
): Array<{ value: string; label: string }> {
  const merged = stateOptions.map((option) => ({
    value: option.value,
    label: option.label ?? option.value,
  }));
  const seen = new Set(merged.map((option) => option.value));

  for (const option of partyStateOptions) {
    if (seen.has(option.value)) continue;
    seen.add(option.value);
    merged.push(option);
  }

  return merged;
}

export const PRQ_GST_CHARGE_NAME = {
  SGST: "STATE GOODS AND SERVICE TAX",
  CGST: "CENTRAL GOODS AND SERVICE TAX",
  IGST: "INTEGRATED GOODS AND SERVICE TAX",
} as const;

const PRQ_GST_CHARGE_NAME_SET = new Set<string>(
  Object.values(PRQ_GST_CHARGE_NAME),
);

export function isPrqGstChargeName(chargeName: unknown): boolean {
  return PRQ_GST_CHARGE_NAME_SET.has(
    String(chargeName ?? "").trim().toUpperCase(),
  );
}

/** Same-row GST cleared state (India operational charges). */
export const PRQ_EMPTY_SAME_ROW_GST = {
  igst_rate: null as number | null,
  igst: null as number | null,
  cgst_rate: null as number | null,
  cgst: null as number | null,
  sgst_rate: null as number | null,
  sgst: null as number | null,
};

export type PrqGstRates = {
  igst: number | null;
  cgst: number | null;
  sgst: number | null;
  same_state: boolean;
};

/** Parse gst-rates-by-state-sac response (Supplier Invoice parity). */
export function parsePrqGstRatesPayload(res: unknown): PrqGstRates | null {
  const resObj = res as {
    data?: { data?: Record<string, unknown>; [k: string]: unknown };
    [k: string]: unknown;
  };
  const payload = resObj?.data?.data ?? resObj?.data ?? res;
  const data = payload as Record<string, unknown> | null | undefined;
  if (!data || typeof data !== "object") return null;
  const igstRaw = data.igst_percent;
  const cgstRaw = data.cgst_percent;
  const sgstRaw = data.sgst_percent;
  const igst = igstRaw == null || igstRaw === "" ? null : Number(igstRaw);
  const cgst = cgstRaw == null || cgstRaw === "" ? null : Number(cgstRaw);
  const sgst = sgstRaw == null || sgstRaw === "" ? null : Number(sgstRaw);
  const rawSame = data.same_state;
  let same_state = false;
  if (rawSame === true || rawSame === "true" || rawSame === "True") {
    same_state = true;
  } else if (rawSame === false || rawSame === "false" || rawSame === "False") {
    same_state = false;
  } else if ((cgst ?? 0) > 0 || (sgst ?? 0) > 0) {
    same_state = true;
  } else if ((igst ?? 0) > 0) {
    same_state = false;
  }
  return {
    igst: Number.isFinite(igst as number) ? igst : null,
    cgst: Number.isFinite(cgst as number) ? cgst : null,
    sgst: Number.isFinite(sgst as number) ? sgst : null,
    same_state,
  };
}

/** local × rate / 100 onto the same operational charge (SI parity). */
export function computePrqSameRowGstAmounts(
  localAmount: number,
  rates: PrqGstRates | null,
): {
  igst_rate: number;
  cgst_rate: number;
  sgst_rate: number;
  igst: number | null;
  cgst: number | null;
  sgst: number | null;
} {
  if (!rates) {
    return {
      igst_rate: 0,
      cgst_rate: 0,
      sgst_rate: 0,
      igst: 0,
      cgst: 0,
      sgst: 0,
    };
  }
  const igstRate = rates.igst ?? 0;
  const cgstRate = rates.cgst ?? 0;
  const sgstRate = rates.sgst ?? 0;
  const sameState = rates.same_state;
  const taxBase = clampPrqAmount(localAmount) ?? 0;
  const igstAmt =
    sameState || igstRate <= 0
      ? 0
      : clampPrqGstAmount((taxBase * Number(igstRate)) / 100);
  const cgstAmt =
    !sameState || cgstRate <= 0
      ? 0
      : clampPrqGstAmount((taxBase * Number(cgstRate)) / 100);
  const sgstAmt =
    !sameState || sgstRate <= 0
      ? 0
      : clampPrqGstAmount((taxBase * Number(sgstRate)) / 100);
  return {
    igst_rate: sameState ? 0 : igstRate,
    cgst_rate: sameState ? cgstRate : 0,
    sgst_rate: sameState ? sgstRate : 0,
    igst: igstAmt,
    cgst: cgstAmt,
    sgst: sgstAmt,
  };
}

export function isPrqTdsChargeRow(charge: Record<string, unknown>): boolean {
  return (
    (charge.charge_id == null || charge.charge_id === "") &&
    String(charge.account_code ?? "").trim() !== "" &&
    !isPrqGstChargeName(charge.charge_name)
  );
}

/**
 * True only for genuine TDS ledger rows — not direct-account operational rows.
 *
 * `isPrqTdsChargeRow` alone (no `charge_id` + `account_code`) also matches
 * direct-account PRQ charges, which are entered via the Account dropdown
 * instead of Charge Master. Those rows are operational: they carry a SAC
 * (`tax_code` on form rows, `sac_code` on API rows), unit/qty or amt/unit
 * drivers, and same-row GST. The PRQ API does not round-trip the form's
 * `is_tds_row: false` marker, so without these guards a direct-account PRQ
 * was emptied out of the taxable/non-taxable split on PRQ → CRJ.
 * Mirrors `isChargeTdsRow` (Payment Request) / `isSupplierTdsChargeRow` (SI).
 */
export function isPrqTdsLedgerChargeRow(
  charge: Record<string, unknown>,
): boolean {
  if (charge.is_tds_row === true) return true;
  // Direct-account / charge-master operational rows are explicitly non-TDS.
  if (charge.is_tds_row === false) return false;
  const raw =
    charge.is_tds_calcualted_record ?? charge.is_tds_calculated_record;
  if (raw === true || raw === 1) return true;
  if (raw === false || raw === 0) return false;
  const normalized = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  // Account + SAC / unit / qty / amt-unit rows are operational charges.
  if (
    String(charge.tax_code ?? "").trim() !== "" ||
    String(charge.sac_code ?? "").trim() !== ""
  ) {
    return false;
  }
  if (String(charge.unit_code ?? "").trim() !== "") return false;
  if (charge.no_of_unit != null && Number(charge.no_of_unit) > 0) return false;
  if (charge.no_of_units != null && Number(charge.no_of_units) > 0) {
    return false;
  }
  if (
    charge.amount_per_unit != null &&
    Number(charge.amount_per_unit) > 0
  ) {
    return false;
  }
  // Bare account-only ledger rows (no operational drivers) are TDS.
  return isPrqTdsChargeRow(charge);
}

function parsePrqChargeAmount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function parsePrqChargeLocalAmount(
  charge: Record<string, unknown>,
): number | null {
  return (
    parsePrqChargeAmount(charge.local_amount) ??
    parsePrqChargeAmount(charge.amount_in_local) ??
    parsePrqChargeAmount(charge.amount)
  );
}

export type PrqAgentInvAmountSplit = {
  taxable_amount: number | null;
  non_taxable_amount: number | null;
  cgst_amount: number | null;
  sgst_amount: number | null;
  igst_amount: number | null;
  charges: Record<string, unknown>[];
};

/**
 * Derive the Agent INV/CRN header amounts from PRQ charges so the supplier
 * invoice mirrors the payment request without a manual GST calculation.
 *
 * GST charge local amounts feed the CGST/SGST/IGST fields and the remaining
 * ("actual") charge local amounts feed Taxable Amount. With no GST rows at
 * all, that local-amount total becomes the Non Taxable Amount instead.
 * Charge-master and direct-account rows both count as actual charges; only
 * GST and genuine TDS ledger rows are excluded from the taxable split.
 * Charge rows are carried over as-is.
 */
export function splitPrqChargesForSupplierInvoiceAgentInv(
  charges: unknown[],
  fallbackTotalAmount: number | null,
): PrqAgentInvAmountSplit {
  const rows = Array.isArray(charges) ? charges : [];
  const carriedCharges: Record<string, unknown>[] = [];
  let cgst_amount: number | null = null;
  let sgst_amount: number | null = null;
  let igst_amount: number | null = null;
  let actualSum = 0;
  let hasActualRow = false;

  let sameRowCgst = 0;
  let sameRowSgst = 0;
  let sameRowIgst = 0;
  let hasSameRowGst = false;

  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const charge = raw as Record<string, unknown>;
    carriedCharges.push(charge);

    const nameUpper = String(charge.charge_name ?? "").trim().toUpperCase();
    const localAmount = parsePrqChargeLocalAmount(charge);

    if (nameUpper === PRQ_GST_CHARGE_NAME.CGST) {
      // Sum all CGST rows so Agent INV/CRN gets the overall GST total.
      if (localAmount != null) {
        cgst_amount = (cgst_amount ?? 0) + localAmount;
      }
      continue;
    }
    if (nameUpper === PRQ_GST_CHARGE_NAME.SGST) {
      if (localAmount != null) {
        sgst_amount = (sgst_amount ?? 0) + localAmount;
      }
      continue;
    }
    if (nameUpper === PRQ_GST_CHARGE_NAME.IGST) {
      if (localAmount != null) {
        igst_amount = (igst_amount ?? 0) + localAmount;
      }
      continue;
    }

    // Skip only genuine TDS ledger rows. Direct-account rows (no charge_id,
    // account filled, with SAC/qty/amt-unit) are operational and must feed
    // Taxable / Non Taxable — the raw isPrqTdsChargeRow check dropped them,
    // leaving the Agent INV/CRN middle section blank for direct-account PRQs
    // (PRQ header `amount` is null, so the fallback total could not rescue it).
    if (isPrqTdsLedgerChargeRow(charge)) continue;

    // Defensive: when GST ChargeMaster rows are absent, use same-row GST.
    const rowCgst = parsePrqChargeAmount(charge.cgst);
    const rowSgst = parsePrqChargeAmount(charge.sgst);
    const rowIgst = parsePrqChargeAmount(charge.igst);
    if (rowCgst != null && rowCgst !== 0) {
      sameRowCgst += rowCgst;
      hasSameRowGst = true;
    }
    if (rowSgst != null && rowSgst !== 0) {
      sameRowSgst += rowSgst;
      hasSameRowGst = true;
    }
    if (rowIgst != null && rowIgst !== 0) {
      sameRowIgst += rowIgst;
      hasSameRowGst = true;
    }

    if (localAmount != null) {
      actualSum += localAmount;
      hasActualRow = true;
    }
  }

  const actualTotal = hasActualRow ? clampPrqAmount(actualSum) : null;
  cgst_amount = clampPrqGstAmount(cgst_amount);
  sgst_amount = clampPrqGstAmount(sgst_amount);
  igst_amount = clampPrqGstAmount(igst_amount);
  const hasGstRows =
    cgst_amount != null || sgst_amount != null || igst_amount != null;

  if (hasGstRows) {
    return {
      taxable_amount: actualTotal,
      non_taxable_amount: null,
      cgst_amount,
      sgst_amount,
      igst_amount,
      charges: carriedCharges,
    };
  }

  if (hasSameRowGst) {
    return {
      taxable_amount: actualTotal,
      non_taxable_amount: null,
      cgst_amount: clampPrqGstAmount(sameRowCgst),
      sgst_amount: clampPrqGstAmount(sameRowSgst),
      igst_amount: clampPrqGstAmount(sameRowIgst),
      charges: carriedCharges,
    };
  }

  return {
    taxable_amount: null,
    non_taxable_amount: actualTotal ?? fallbackTotalAmount,
    cgst_amount: null,
    sgst_amount: null,
    igst_amount: null,
    charges: carriedCharges,
  };
}

export function mapChargeToPaymentRequestPrefill(
  charge: ChargeSourceForPrqPrefill,
  context: PaymentRequestChargePrefillContext,
  options?: { source?: PaymentRequestPrefillSource },
): Record<string, unknown> {
  const source = options?.source ?? "house";
  // PRQ is cost-side:
  // - house: cost_currency_* / cost_roe only (never sell FX)
  // - estimate: single currency_id/roe on the row are already cost-only
  const costCurrencyLabel =
    source === "estimate"
      ? String(charge.currency_code ?? charge.currency ?? "").trim()
      : String(
          charge.cost_currency_code ??
            (charge.cost_currency != null &&
            !/^\d+$/.test(String(charge.cost_currency))
              ? charge.cost_currency
              : ""),
        ).trim();
  const roe =
    source === "estimate"
      ? toNumOrNull(charge.roe)
      : toNumOrNull(charge.cost_roe);
  const noOfUnit = toNumOrNull(charge.no_of_unit ?? charge.no_of_units);
  const amountPerUnit = resolvePrqCostPerUnit(charge);
  const costCurrencyId =
    source === "estimate"
      ? charge.currency_id != null && String(charge.currency_id) !== ""
        ? charge.currency_id
        : null
      : charge.cost_currency_id != null && String(charge.cost_currency_id) !== ""
        ? charge.cost_currency_id
        : null;

  const base = {
    charge_id: charge.charge_id ?? null,
    charge_name: charge.charge_name ?? "",
    segment: context.segment ?? "",
    job_no: context.job_no,
    sub_job: context.sub_job ?? "",
    cn_r: context.cn_r ?? "",
    currency: costCurrencyLabel,
    currency_id: costCurrencyId ?? "",
    roe,
    unit_code: charge.unit_code ?? charge.unit ?? "",
    unit_id: charge.unit_id ?? "",
    no_of_unit: noOfUnit,
    amount_per_unit: amountPerUnit,
    tax_code: "",
    tax: "false",
  };

  // Estimates "Total" often includes ROE; PRQ Amount is currency cost (qty × cost/unit).
  // Prefer qty × cost/unit so Amount is never a ROE-inclusive total.
  const totalCost =
    noOfUnit != null && amountPerUnit != null && noOfUnit > 0 && amountPerUnit > 0
      ? clampPrqAmount(noOfUnit * amountPerUnit)
      : source === "estimate"
        ? null
        : resolvePrqTotalCost(charge);

  // Local Amt only when ROE is known — never copy cost_local/amount as a stand-in
  // (integration often ships local = currency amount when ROE was never applied).
  const amount_in_local =
    totalCost != null && roe != null && roe > 0
      ? clampPrqAmount(totalCost * roe)
      : null;

  return {
    ...base,
    amount: totalCost,
    amount_in_local,
    supplier_code: String(charge.supplier_code ?? "").trim(),
    supplier_name: String(charge.supplier_name ?? "").trim(),
  };
}

export function normalizePartyMatchKey(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Match a charge supplier to the party selected on Payment Request. */
export function chargeMatchesSelectedParty(
  charge: { supplier_code?: unknown; supplier_name?: unknown },
  partyCode: unknown,
  partyName: unknown,
): boolean {
  const codeKey = normalizePartyMatchKey(partyCode);
  const nameKey = normalizePartyMatchKey(partyName);
  const rowCode = normalizePartyMatchKey(charge.supplier_code);
  const rowName = normalizePartyMatchKey(charge.supplier_name);
  if (codeKey && rowCode && rowCode === codeKey) return true;
  if (nameKey && rowName && rowName === nameKey) return true;
  return false;
}

/** Job/house PRQ navigations carry a supplier on each charge and wait for party selection. */
export function prefillChargesRequirePartySelection(
  charges: Array<Record<string, unknown>> | null | undefined,
): boolean {
  if (!Array.isArray(charges) || charges.length === 0) return false;
  return charges.some(
    (charge) =>
      normalizePartyMatchKey(charge.supplier_code) !== "" ||
      normalizePartyMatchKey(charge.supplier_name) !== "",
  );
}

export type EstimateRowForMasterPrq = ChargeSourceForPrqPrefill & {
  charge_id?: number | null;
  charge_name?: string | null;
  supplier_code?: string | null;
  supplier_name?: string | null;
};

export type MasterJobCreatePrqPrefill =
  | {
      ok: true;
      jobId: string;
      chargesFromEstimates: Array<Record<string, unknown>>;
      supplier: { supplier_code: string; supplier_name: string };
    }
  | { ok: false; message: string };

/**
 * Master job Estimates → Create PRQ: require job id, vendor, and cost
 * (same gates as Create Supplier Invoice on house/master charges).
 */
export function buildMasterJobCreatePrqPrefill(
  estimates: EstimateRowForMasterPrq[] | null | undefined,
  jobIdRaw: unknown,
): MasterJobCreatePrqPrefill {
  const toStr = (v: unknown) => String(v ?? "").trim();
  const jobId = toStr(jobIdRaw);
  if (!jobId) {
    return {
      ok: false,
      message: "Job ID not found for Payment Request prefill.",
    };
  }

  const rows = Array.isArray(estimates) ? estimates : [];

  const withChargeAndSupplier = rows.filter(
    (e) =>
      e?.charge_id != null &&
      (toStr(e.supplier_code) || toStr(e.supplier_name)),
  );

  if (withChargeAndSupplier.length === 0) {
    return {
      ok: false,
      message: "Select a supplier/vendor to create PRQ",
    };
  }

  const withCost = withChargeAndSupplier.filter((e) => {
    const qty = toNumOrNull(e.no_of_unit ?? e.no_of_units);
    const costPerUnit = resolvePrqCostPerUnit(e);
    return qty != null && costPerUnit != null && qty > 0 && costPerUnit > 0;
  });

  if (withCost.length === 0) {
    return {
      ok: false,
      message: "Fill cost values on the charge(s) to create PRQ",
    };
  }

  const chargesFromEstimates = withCost.map((e) =>
    mapChargeToPaymentRequestPrefill(
      e,
      { job_no: jobId },
      { source: "estimate" },
    ),
  );

  const firstSupplier = withCost[0];
  return {
    ok: true,
    jobId,
    chargesFromEstimates,
    supplier: {
      supplier_code: toStr(firstSupplier.supplier_code),
      supplier_name: toStr(firstSupplier.supplier_name),
    },
  };
}

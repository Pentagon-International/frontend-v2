import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  Grid,
  Group,
  Loader,
  Menu,
  Modal,
  NumberInput,
  ScrollArea,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useDisclosure } from "@mantine/hooks";
import { Dropzone } from "@mantine/dropzone";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconDotsVertical,
  IconDownload,
  IconFileInvoice,
  IconListDetails,
  IconPlus,
  IconTrash,
  IconUpload,
  IconX,
} from "@tabler/icons-react";
import type { FC } from "react";
import {
  useMemo,
  useCallback,
  useState,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { URL } from "../../../api/serverUrls";
import { apiCallProtected } from "../../../api/axios";
import {
  SearchableSelect,
  Dropdown,
  ToastNotification,
  SingleDateInput,
} from "../../../components";
import { getAPICall } from "../../../service/getApiCall";
import { API_HEADER } from "../../../store/storeKeys";
import { postAPICall } from "../../../service/postApiCall";
import { commonSearchAPI } from "../../../service/searchApi";
import {
  findJobCreateDropdownRow,
  jobCreateDropdownDisplayFormat,
  mapJobCreateDropdownOptions,
} from "../../../utils/jobCreateDropdown";
import { CCT_PULSE_ID } from "../../../utils/pdfCompanyBranding";
import useAuthStore from "../../../store/authStore";
import {
  getBranchGstNo,
  getDefaultBranchCountryCode,
  getDefaultBranchCurrencyCode,
  getDefaultUserBranch,
  isIndianOutstandingBranch,
  isIndianUserCountry,
} from "../../../utils/userNumberFormat";
import dayjs from "dayjs";
import {
  bindMoneyWholeNumberMode,
  clampGstMoneyAmount,
  clampMoneyAmountBound,
  formatMoneyAmountForUi,
  getAmountDecimalScale,
  isVietnamBranchFromUser,
} from "../../../utils/nonDecimalMoneyAmount";
import { buildChargeTaxTotals } from "../../../utils/chargeTaxTotals";
import { ChargeTaxTotalsStrip } from "../../../components/ChargeTaxTotalsStrip";
import { getAmountNumberInputFormatProps } from "../../../utils/amountDisplayFormat";
import {
  getApiFailureMessage,
  getServerErrorMessage,
  isApiOverrideResponse,
  isCreditLimitOverrideMessage,
  unwrapApiStatusBody,
} from "../../../utils/apiErrorMessage";
import EditPageHeadingRow from "../../../components/EditPageHeadingRow";
import { navigateFinanceReturn } from "../../accounts/invoices/financeDocumentNavigation";
import { useViewAllocationDocs } from "../../../hooks/useViewAllocationDocs";
import { useAccountsDocumentCurrencyRoe } from "../../../hooks/useAccountsDocumentCurrencyRoe";
import {
  ROE_DECIMAL_PLACES,
  type CurrencyMasterItem,
} from "../../../utils/exchangeRateRoe";
import {
  appendEditPageAuditPatch,
  mergeEditPageAuditSources,
} from "../../../utils/editPageAuditInfo";
import {
  collectPartyGstOptions,
  collectPartyStateOptions,
  extractPartyAddressesFromRecord,
  extractPartyTdsSectionsFromRecord,
  findPartyAddressByGst,
  findPrimaryPartyAddress,
  getPartyGstForStateId,
  getPartyGstFromPrimaryAddress,
  computePrqSameRowGstAmounts,
  getPrqChargeRowCompletenessErrors,
  isPartyGstUnregistered,
  isPrqTdsChargeRow,
  parsePrqGstRatesPayload,
  PRQ_EMPTY_SAME_ROW_GST,
  type PartyAddressLike,
  type PrqGstRates,
  chargeMatchesSelectedParty,
  prefillChargesRequirePartySelection,
  recalculatePrqChargeAmounts,
  resolvePartyTdsSectionCode,
  resolveStateCodeFromPartyAddress,
} from "../../../utils/paymentRequestChargePrefill";
import { hasUploadedSupportingDocument } from "../../../utils/customerVerificationFormData";

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatReferenceDisplayValue(value: unknown): string {
  const text = String(value ?? "").trim();
  return text !== "" ? text : "-";
}

/**
 * Vendor GSTN is the party GST (`customer_gst_no`).
 * Location GSTN prefers the document/saved value so approval at another branch
 * does not overwrite the creating location's GSTN; falls back to the active
 * branch GST only when location is empty (create / missing data).
 * Recovers swapped API values when vendor holds the branch GST and location
 * holds the party GST (same-branch create/edit only).
 */
function resolvePaymentRequestGstnFields(
  customerGstNo: string | null | undefined,
  locationGstNo: string | null | undefined,
  branchLocationGstNo: string,
): { customer_gst_no: string; location_gst_no: string } {
  const vendor = String(customerGstNo ?? "").trim();
  const location = String(locationGstNo ?? "").trim();
  const branch = String(branchLocationGstNo ?? "").trim();

  // Same-branch swap recovery only: vendor field incorrectly holds the current
  // branch GST while location holds the party GST. Do not treat a non-empty
  // document location as vendor GST when vendor is empty — that would overwrite
  // a creating-branch location GSTN during cross-branch approval.
  if (branch && vendor && vendor === branch && location && location !== branch) {
    return { customer_gst_no: location, location_gst_no: branch };
  }

  return {
    customer_gst_no: vendor,
    // Prefer saved document location; only default to current branch when empty.
    location_gst_no: location || branch,
  };
}

function resolvePaymentRequestGstPayloadValues(
  values: { customer_gst_no?: string; location_gst_no?: string },
  branchLocationGstNo: string,
) {
  return resolvePaymentRequestGstnFields(
    values.customer_gst_no,
    values.location_gst_no,
    branchLocationGstNo,
  );
}

function clampAmount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value))
    return value === undefined ? null : value;
  const rounded = clampMoneyAmountBound(value);
  if (rounded == null) return null;
  const maxVal = 99999999.99;
  if (Math.abs(rounded) > maxVal) return rounded > 0 ? maxVal : -maxVal;
  return rounded;
}

function parseOptionalGstNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

async function fetchPrqGstRatesByStateSac(payload: {
  state_id: number;
  sac_code: string;
}) {
  return postAPICall("invoice/gst-rates-by-state-sac/", payload, API_HEADER);
}

function formatPaymentRequestPayloadAmount(
  value: number | null | undefined,
): number | undefined {
  if (value == null) return undefined;
  const rounded = clampAmount(value);
  return rounded == null ? undefined : rounded;
}

type PaymentRequestTaxBreakup = {
  sac_wise_totals?: Array<{
    is_tax?: boolean;
    sac_code?: string;
    charge_name?: string;
    charge_code?: string;
    total_amount?: number | string;
    charge_names?: string[];
    charge_count?: number;
    charge_id?: number;
    rate?: number | string;
    rate_type?: string;
    Dr_Cr?: string;
    roe?: number | string;
    currency_code?: string;
    currency_id?: number | string;
    job_id?: string;
    /** Breakup may echo ops job as shipment_no (PRQ path). */
    shipment_no?: string;
    account_code?: string;
    account_name?: string;
    subledger_code?: string;
    narration?: string;
  }>;
  cgst_total?: string | number;
  sgst_total?: string | number;
  igst_total?: string | number;
  total?: string | number;
};

function parsePaymentRequestGstBreakupResponse(
  response: unknown,
): PaymentRequestTaxBreakup {
  const axiosBody = (response as { data?: unknown })?.data ?? response;
  const statusBody = unwrapApiStatusBody(axiosBody) as Record<string, unknown>;
  const nested =
    statusBody.data &&
    typeof statusBody.data === "object" &&
    !Array.isArray(statusBody.data)
      ? (statusBody.data as Record<string, unknown>)
      : null;

  if (
    nested &&
    (Array.isArray(nested.sac_wise_totals) ||
      nested.total != null ||
      nested.cgst_total != null ||
      nested.sgst_total != null ||
      nested.igst_total != null)
  ) {
    return nested as PaymentRequestTaxBreakup;
  }

  return statusBody as PaymentRequestTaxBreakup;
}

function formatGstBreakupRate(
  rate: number | string | null | undefined,
  rateType: string | null | undefined,
): string {
  if (rate == null || String(rate).trim() === "") return "—";
  const typeStr = String(rateType ?? "").trim();
  if (typeStr === "%" || typeStr === "％") return `${rate}%`;
  if (typeStr !== "") return `${rate}${typeStr}`;
  return String(rate);
}

function parseGstBreakupAmount(value: unknown): number {
  if (value == null || String(value).trim() === "") return 0;
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

type ChargeGstKind = "IGST" | "CGST" | "SGST";

function resolvePrqGstKind(chargeName: unknown): ChargeGstKind | null {
  const name = String(chargeName ?? "").trim().toUpperCase();
  if (!name) return null;
  if (name === "IGST" || name.includes("INTEGRATED GOODS")) return "IGST";
  if (name === "CGST" || name.includes("CENTRAL GOODS")) return "CGST";
  if (name === "SGST" || name.includes("STATE GOODS")) return "SGST";
  return null;
}

/** GST/tax rows from Calculate GST or API (CGST/SGST/IGST) — no qty/amt-unit drivers. */
function isChargeTaxRow(charge: {
  is_tax_row?: boolean;
  charge_code?: string | null;
  charge_name?: string | null;
}): boolean {
  if (charge.is_tax_row === true) return true;
  const code = String(charge.charge_code ?? "")
    .trim()
    .toUpperCase();
  if (
    code === "IGST" ||
    code === "CGST" ||
    code === "SGST" ||
    code === "VAT"
  ) {
    return true;
  }
  const name = String(charge.charge_name ?? "").trim();
  if (resolvePrqGstKind(name) != null) return true;
  return /^(c\s*gst|s\s*gst|i\s*gst|cgst|sgst|igst)\b/i.test(name);
}

function isChargeTdsRow(charge: {
  is_tds_row?: boolean;
  is_tds_calcualted_record?: unknown;
  is_tds_calculated_record?: unknown;
  charge_id?: number | null;
  account_code?: string | null;
  charge_name?: string | null;
  tax_code?: string | null;
  unit_code?: string | null;
  no_of_unit?: number | null;
  amount_per_unit?: number | null;
}): boolean {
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
  // Account + SAC / qty / amt-unit rows are operational charges, not TDS ledger.
  // (Same idea as Supplier Invoice: do not treat direct-account entries as TDS.)
  if (String(charge.tax_code ?? "").trim() !== "") return false;
  if (String(charge.unit_code ?? "").trim() !== "") return false;
  if (charge.no_of_unit != null && Number(charge.no_of_unit) > 0) return false;
  if (charge.amount_per_unit != null && Number(charge.amount_per_unit) > 0) {
    return false;
  }
  // API often omits TDS flags; treat bare account-only ledger rows as TDS.
  return isPrqTdsChargeRow({
    charge_id: charge.charge_id,
    account_code: charge.account_code,
    charge_name: charge.charge_name,
  });
}

/** Charge-master or direct-account operational row (excludes GST/TDS ledger). */
function isPrqOperationalChargeRow(charge: {
  is_tax_row?: boolean;
  is_tds_row?: boolean;
  is_tds_calcualted_record?: unknown;
  is_tds_calculated_record?: unknown;
  charge_id?: number | null;
  account_id?: number | null;
  account_code?: string;
  account_name?: string;
  charge_name?: string;
  charge_code?: string;
  tax_code?: string;
  unit_code?: string;
  no_of_unit?: number | null;
  amount_per_unit?: number | null;
}): boolean {
  if (isChargeTaxRow(charge) || isChargeTdsRow(charge)) return false;
  if (charge.charge_id != null) return true;
  return (
    charge.account_id != null ||
    String(charge.account_code ?? "").trim() !== "" ||
    String(charge.account_name ?? "").trim() !== ""
  );
}

/** True when same-row GST or GST ChargeMaster rows are already present. */
function chargesHaveManualGstApplied(
  charges: Array<{
    is_tax_row?: boolean;
    charge_code?: string | null;
    charge_name?: string | null;
    is_tds_row?: boolean;
    is_tds_calcualted_record?: unknown;
    is_tds_calculated_record?: unknown;
    charge_id?: number | null;
    account_code?: string;
    cgst?: number | null;
    sgst?: number | null;
    igst?: number | null;
    cgst_rate?: number | null;
    sgst_rate?: number | null;
    igst_rate?: number | null;
  }>,
): boolean {
  return charges.some((c) => {
    if (isChargeTaxRow(c)) return true;
    if (isChargeTdsRow(c)) return false;
    return (
      (Number(c.cgst) || 0) > 0 ||
      (Number(c.sgst) || 0) > 0 ||
      (Number(c.igst) || 0) > 0 ||
      (Number(c.cgst_rate) || 0) > 0 ||
      (Number(c.sgst_rate) || 0) > 0 ||
      (Number(c.igst_rate) || 0) > 0
    );
  });
}

/** A real service/direct-account charge is required to create or update a PRQ. GST/TDS rows do not count. */
function hasBillablePaymentRequestCharge(
  charges:
    | Array<{
        is_tax_row?: boolean;
        is_tds_row?: boolean;
        is_tds_calcualted_record?: unknown;
        is_tds_calculated_record?: unknown;
        charge_id?: number | null;
        account_id?: number | null;
        account_code?: string;
        account_name?: string;
        charge_name?: string;
        charge_code?: string;
        tax_code?: string;
        unit_code?: string;
        no_of_unit?: number | null;
        amount_per_unit?: number | null;
      }>
    | null
    | undefined,
): boolean {
  return (charges ?? []).some((c) => isPrqOperationalChargeRow(c));
}

/** Patch one charge row without N separate setFieldValue calls (keeps typing snappy). */
function patchPrqChargeRow<T extends object>(
  charges: T[],
  index: number,
  patch: Partial<T>,
): T[] {
  return charges.map((c, i) => (i === index ? { ...c, ...patch } : c));
}

/** Amount = qty × amt/unit; local = amount × ROE. TDS/GST rows keep amount and only recalc local. */
function recalculatePrqChargeRowAmounts(charge: {
  no_of_unit?: number | null;
  amount_per_unit?: number | null;
  roe?: number | null;
  amount?: number | null;
  amount_in_local?: number | null;
  is_tds_row?: boolean;
  is_tax_row?: boolean;
  charge_id?: number | null;
  charge_code?: string;
  account_code?: string | null;
  account_id?: number | null;
  charge_name?: string | null;
  tax_code?: string | null;
  unit_code?: string | null;
  is_tds_calcualted_record?: unknown;
  is_tds_calculated_record?: unknown;
  currency?: string;
  currency_id?: string;
}): { amount: number | null; amount_in_local: number | null } {
  const { amount: calcAmount } = recalculatePrqChargeAmounts(charge);
  // Always prefer qty × amt/unit when drivers are present. Direct-account rows
  // can look like TDS via isPrqTdsChargeRow (no charge_id + account_code) and
  // must still calculate Amount / Local Amount.
  if (calcAmount != null) {
    const roe =
      charge.roe != null && Number.isFinite(Number(charge.roe))
        ? Number(charge.roe)
        : null;
    const amount_in_local =
      roe != null && roe > 0 ? clampAmount(calcAmount * roe) : null;
    return { amount: calcAmount, amount_in_local };
  }

  if (isChargeTdsRow(charge) || isChargeTaxRow(charge)) {
    const amount = charge.amount ?? null;
    const roe = charge.roe;
    const roundLocal = isChargeTaxRow(charge) ? clampGstMoneyAmount : clampAmount;
    const amount_in_local =
      amount != null && roe != null && roe > 0
        ? roundLocal(amount * roe)
        : (charge.amount_in_local ?? null);
    return { amount, amount_in_local };
  }

  // Prefer qty × amt/unit. Keep API/prefill amount only when drivers are incomplete
  // (edit load). Never keep stale local without a valid ROE — integration often
  // copies currency amount into local when ROE was never applied.
  const amount = charge.amount ?? null;
  const roe =
    charge.roe != null && Number.isFinite(Number(charge.roe))
      ? Number(charge.roe)
      : null;
  const amount_in_local =
    amount != null && roe != null && roe > 0 ? clampAmount(amount * roe) : null;
  return { amount, amount_in_local };
}

function collectBillableChargeCompletenessErrors(
  charges: ChargeItem[] | null | undefined,
): Record<number, Record<string, string>> {
  const next: Record<number, Record<string, string>> = {};
  (charges ?? []).forEach((charge, index) => {
    // Charge-master or direct-account operational rows; skip GST/TDS ledger.
    if (!isPrqOperationalChargeRow(charge)) return;
    const rowErrors = getPrqChargeRowCompletenessErrors(charge);
    if (Object.keys(rowErrors).length > 0) {
      next[index] = rowErrors;
    }
  });
  return next;
}

function clearChargeRowFieldError(
  setChargeErrors: Dispatch<
    SetStateAction<Record<number, Record<string, string>>>
  >,
  index: number,
  field: string,
) {
  setChargeErrors((prev) => {
    if (!prev[index]?.[field]) return prev;
    const next = { ...prev };
    const row = { ...(next[index] ?? {}) };
    delete row[field];
    if (Object.keys(row).length === 0) {
      delete next[index];
    } else {
      next[index] = row;
    }
    return next;
  });
}

/** Required order: currency → ROE → Local Amount. */
function collectBillableChargeCurrencyErrors(
  charges: ChargeItem[] | null | undefined,
  resolveCode: (charge: ChargeItem) => string,
): { errors: Record<number, Record<string, string>>; toast: string | null } {
  const errors: Record<number, Record<string, string>> = {};
  let toast: string | null = null;
  (charges ?? []).forEach((charge, index) => {
    if (!isPrqOperationalChargeRow(charge)) return;
    const currencyCode = resolveCode(charge);
    const hasCurrency = Boolean(
      currencyCode || String(charge.currency_id ?? "").trim(),
    );
    if (hasCurrency) return;
    errors[index] = {
      ...(errors[index] ?? {}),
      currency: "Currency is required",
    };
    if (!toast) toast = "Currency is required";
  });
  return { errors, toast };
}

/**
 * Invoice-style charge ROE (after currency is set):
 * required; local must be 1; foreign cannot be 1.
 */
function collectBillableChargeRoeErrors(
  charges: ChargeItem[] | null | undefined,
  resolveCode: (charge: ChargeItem) => string,
  validateToast: (
    currencyCode: string | null | undefined,
    roe: number | null | undefined,
    currencyId?: string | null,
  ) => string | null,
  validateField: (
    currencyCode: string | null | undefined,
    roe: number | null | undefined,
    currencyId?: string | null,
  ) => string | null,
): { errors: Record<number, Record<string, string>>; toast: string | null } {
  const errors: Record<number, Record<string, string>> = {};
  let toast: string | null = null;
  (charges ?? []).forEach((charge, index) => {
    if (!isPrqOperationalChargeRow(charge)) return;
    const currencyCode = resolveCode(charge);
    const hasCurrency = Boolean(
      currencyCode || String(charge.currency_id ?? "").trim(),
    );
    if (!hasCurrency) return;
    const toastError = validateToast(
      currencyCode,
      charge.roe,
      charge.currency_id,
    );
    if (!toastError) return;
    errors[index] = {
      ...(errors[index] ?? {}),
      roe:
        validateField(currencyCode, charge.roe, charge.currency_id) ??
        toastError,
    };
    if (!toast) toast = toastError;
  });
  return { errors, toast };
}

function applyChargeFieldErrors(
  setChargeErrors: Dispatch<
    SetStateAction<Record<number, Record<string, string>>>
  >,
  fieldErrors: Record<number, Record<string, string>>,
) {
  setChargeErrors((prev) => {
    const next: Record<number, Record<string, string>> = {};
    // Drop legacy qty/amt-unit errors from all rows (completeness = Local Amount only).
    Object.entries(prev).forEach(([idx, errs]) => {
      const row = { ...errs };
      delete row.no_of_unit;
      delete row.amount_per_unit;
      if (Object.keys(row).length > 0) next[Number(idx)] = row;
    });
    Object.entries(fieldErrors).forEach(([idx, errs]) => {
      const i = Number(idx);
      const row = { ...(next[i] ?? {}), ...errs };
      delete row.no_of_unit;
      delete row.amount_per_unit;
      if (Object.keys(row).length === 0) {
        delete next[i];
      } else {
        next[i] = row;
      }
    });
    return next;
  });
}

function normalizeChargeDrCr(value: unknown): "Dr" | "Cr" {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  if (raw === "cr" || raw === "credit") return "Cr";
  return "Dr";
}

/** Map account/subledger from charge-master selection response (frontend-only). */
function mapAccountFieldsFromChargeOriginal(
  originalData?: Record<string, unknown> | null,
): {
  account_id: number | null;
  account_code: string;
  account_name: string;
  subledger_code: string;
} {
  if (!originalData) {
    return {
      account_id: null,
      account_code: "",
      account_name: "",
      subledger_code: "",
    };
  }
  const idRaw = originalData.account_id;
  const account_id =
    idRaw != null &&
    String(idRaw).trim() !== "" &&
    Number.isFinite(Number(idRaw))
      ? Number(idRaw)
      : null;
  const account_code = String(
    originalData.account_code ?? originalData.gl_account_code ?? "",
  ).trim();
  const name = String(originalData.account_name ?? "").trim();
  const glName = String(originalData.gl_name ?? "").trim();
  const account_name =
    [account_code, name, glName].filter(Boolean).join(" - ") || name;
  const subledger_code = String(
    originalData.subledger_code ?? originalData.sl_code ?? "",
  ).trim();
  return { account_id, account_code, account_name, subledger_code };
}

function clearChargeRowAccountFields(
  index: number,
  setFieldValue: (path: string, value: unknown) => void,
) {
  setFieldValue(`charges.${index}.account_id`, null);
  setFieldValue(`charges.${index}.account_code`, "");
  setFieldValue(`charges.${index}.account_name`, "");
  setFieldValue(`charges.${index}.subledger_code`, "");
}

function applyChargeAccountFieldsToRow(
  index: number,
  originalData: Record<string, unknown> | null | undefined,
  setFieldValue: (path: string, value: unknown) => void,
) {
  const accountFields = mapAccountFieldsFromChargeOriginal(originalData);
  setFieldValue(`charges.${index}.account_id`, accountFields.account_id);
  setFieldValue(`charges.${index}.account_code`, accountFields.account_code);
  setFieldValue(`charges.${index}.account_name`, accountFields.account_name);
  setFieldValue(
    `charges.${index}.subledger_code`,
    accountFields.subledger_code,
  );
}

function calcPaymentRequestLocalTotal(charges: ChargeItem[]): number {
  return charges.reduce((sum, charge) => {
    if (isChargeTdsRow(charge)) return sum;
    const local = charge.amount_in_local;
    if (local == null || !Number.isFinite(local)) return sum;
    return sum + local;
  }, 0);
}

function normalizeDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const raw = String(value).trim();
  if (!raw) return null;
  const native = new Date(raw);
  if (!isNaN(native.getTime())) return native;
  const m = raw.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (m) {
    const d = new Date(
      Number(m[3]),
      Number(m[2]) - 1,
      Number(m[1]),
      m[4] ? Number(m[4]) : 0,
      m[5] ? Number(m[5]) : 0,
      m[6] ? Number(m[6]) : 0,
    );
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

// ─── API fetchers ────────────────────────────────────────────────────────────

const fetchCurrencyMaster = async () => {
  try {
    return await getAPICall(`${URL.currencyMaster}`, API_HEADER);
  } catch {
    return [];
  }
};

const fetchUnitMaster = async (serviceType: string) => {
  try {
    const response = await postAPICall(
      URL.unitMasterFilter,
      { filters: { service_type: serviceType } },
      API_HEADER,
    );
    return (response as any)?.data || [];
  } catch {
    return [];
  }
};

const fetchStateMaster = async () => {
  try {
    const response = await getAPICall(`${URL.state}`, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? response ?? [];
  } catch {
    return [];
  }
};

const fetchTdsSectionMaster = async () => {
  try {
    const response = await getAPICall(`${URL.tdsSectionMaster}`, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? response ?? [];
  } catch {
    return [];
  }
};

// Fetch effective SAC (tax code) for charge + service
const fetchGetEffectiveSac = async (
  items: { charge_id: number; service_id: number }[],
): Promise<
  Array<{
    charge_id: number;
    service_id: number;
    sac_code?: string | null;
    error?: string;
  }>
> => {
  try {
    const response = await postAPICall(
      (URL as any).gstChargeMappingGetEffectiveSac,
      { items },
      API_HEADER,
    );
    return (
      (
        response as {
          data?: Array<{
            charge_id: number;
            service_id: number;
            sac_code?: string | null;
            error?: string;
          }>;
        }
      )?.data ?? []
    );
  } catch {
    return [];
  }
};

// ─── Types ───────────────────────────────────────────────────────────────────

type ChargeItem = {
  id?: number | null;
  charge_id: number | null;
  charge_code?: string;
  charge_name: string;
  account_id?: number | null;
  account_code?: string;
  account_name?: string;
  subledger_code?: string;
  narration?: string;
  segment: string;
  job_no: string;
  job_id?: string;
  sub_job: string;
  cn_r: string;
  currency: string;
  currency_id?: string;
  roe: number | null;
  unit_code: string;
  unit_id?: string;
  no_of_unit: number | null;
  amount_per_unit: number | null;
  amount: number | null;
  amount_in_local: number | null;
  tax_code: string;
  tax: string;
  /** Same-row GST (India) — Supplier Invoice parity. */
  igst_rate: number | null;
  igst: number | null;
  cgst_rate: number | null;
  cgst: number | null;
  sgst_rate: number | null;
  sgst: number | null;
  Dr_Cr: "Dr" | "Cr";
  /** ChargeMaster.tax from the database; drives the totals strip. */
  is_tax?: boolean;
  is_tds_row?: boolean;
  is_tax_row?: boolean;
  is_tds_calcualted_record?: boolean;
  is_tds_calculated_record?: boolean;
};

type PaymentRequestFormData = {
  request_no: string;
  job_reference_1: string;
  job_reference_2: string;
  payment_crj_did: string;
  date: Date | null;
  rejected_request_no: string;
  proforma_invoice_no_1: string;
  proforma_invoice_no_2: string;
  proforma_invoice_date: Date | null;
  payment_type: string;
  voucher_type: string;
  cinv: boolean;
  actual_invoice_no: string;
  actual_invoice_date: Date | null;
  account_id: string;
  account_code: string;
  currency: string;
  amount: number | null;
  crj_date: Date | null;
  paid_to_type: string;
  not_over: string;
  paid_to: string;
  approved: string;
  state_code_1: string;
  state_code_2: string;
  approved_by_1: string;
  approved_by_2: string;
  tds_section_code: string;
  approved_date: Date | null;
  accountant_note: string;
  prepared_by_1: string;
  prepared_by_2: string;
  note: string;
  customer_gst_no: string;
  rejected_note: string;
  on_hold_note: string;
  location_gst_no: string;
  charges: ChargeItem[];
};

type SaveResponse = {
  id?: number;
  request_no?: string;
  status?: string;
};

type PaymentRequestFromApi = {
  id?: number;
  request_no?: string;
  created_by?: string;
  created_by_name?: string;
  created_at?: string | null;
  updated_by?: string;
  updated_by_name?: string;
  updated_at?: string | null;
  job_reference?: string;
  crj_number?: string;
  approved_by?: string;
  approved_date?: string | null;
  customer_gst_no?: string;
  location_gst_no?: string;
  date?: string | null;
  payment_type?: string;
  vouchar_type?: string;
  CINV?: boolean;
  proforma_inv_no?: string;
  proforma_inv_date?: string | null;
  actual_inv_no?: string;
  actual_inv_date?: string | null;
  account_id?: number;
  account_code?: string;
  subledger_code?: string;
  amount?: number | string | null;
  crj_date?: string | null;
  paid_to_type?: string;
  paid_to?: string;
  paid_to_name?: string;
  not_over?: string;
  tds_section_code?: string;
  account_note?: string;
  note?: string;
  rejected_note?: string | null;
  on_hold_note?: string | null;
  status?: string;
  currency_code?: string;
  currency_id?: number;
  state_id?: number;
  reporting_name?: string;
  reporting_address?: string;
  // API returns charges as "charges" (both POST and GET responses)
  charges?: Array<{
    id?: number;
    charge_id?: number;
    charge_code?: string;
    charge_name?: string;
    account_id?: number;
    account_code?: string;
    account_name?: string;
    subledger_code?: string;
    narration?: string;
    segment?: string;
    job_no?: string;
    job_id?: string;
    sub_job?: string;
    cn_r?: string;
    currency_code?: string;
    currency_id?: number;
    roe?: number | string;
    unit_code?: string;
    unit_id?: number;
    no_of_unit?: number | string;
    amount_per_unit?: number | string;
    amount?: number | string;
    local_amount?: number | string;
    sac_code?: string;
    igst?: number | string | null;
    cgst?: number | string | null;
    sgst?: number | string | null;
    igst_rate?: number | string | null;
    cgst_rate?: number | string | null;
    sgst_rate?: number | string | null;
    tax?: boolean | string;
    Dr_Cr?: string;
    is_tds_calcualted_record?: boolean;
    is_tds_calculated_record?: boolean;
  }>;
  documents?: Array<{
    id?: number;
    document_id?: number;
    name?: string;
    document_name?: string;
    original_document_name?: string;
    file_name?: string;
    document_url?: string;
    document_download_url?: string;
  }>;
  supporting_documents?: Array<{
    id?: number;
    document_id?: number;
    name?: string;
    document_name?: string;
    original_document_name?: string;
    file_name?: string;
    document_url?: string;
    document_download_url?: string;
  }>;
};

type SupportingDocumentItem = {
  name: string;
  file: File | null;
  document_url?: string;
  document_id?: number;
  original_document_name?: string;
};

const FORM_DATA_HEADERS = { "Content-Type": "multipart/form-data" } as const;

const mapApiDocumentsToSupportingDocuments = (
  docs: unknown,
): SupportingDocumentItem[] => {
  if (!Array.isArray(docs)) return [];
  return docs.map((d: any) => ({
    name: (d?.document_name ?? d?.name ?? "").toString(),
    file: null,
    document_id:
      d?.document_id != null
        ? Number(d.document_id)
        : d?.id != null
          ? Number(d.id)
          : undefined,
    document_url: (d?.document_url ?? "").toString().trim() || undefined,
    original_document_name:
      (d?.original_document_name ?? d?.document_name ?? d?.name ?? "")
        .toString()
        .trim() || undefined,
  }));
};

const buildPaymentRequestFormData = (
  payload: Record<string, unknown>,
  supportingDocuments: SupportingDocumentItem[],
) => {
  const formData = new FormData();
  formData.append("payment_request", JSON.stringify(payload));

  let docIndex = 0;
  supportingDocuments.forEach((doc) => {
    if (doc.file) {
      formData.append(
        `document_names[${docIndex}]`,
        (doc.name ?? "").toString(),
      );
      formData.append(`document[${docIndex}]`, doc.file);
      if (doc.document_id != null) {
        formData.append(`document_id[${docIndex}]`, String(doc.document_id));
      }
      docIndex += 1;
      return;
    }
    if (doc.document_id != null) {
      formData.append(`document_id[${docIndex}]`, String(doc.document_id));
      docIndex += 1;
    }
  });

  return formData;
};

const PAYMENT_TYPE_OPTIONS = [
  { value: "Bank", label: "Bank" },
  { value: "CASH", label: "Cash" },
  { value: "PDC", label: "Pdc" },
  { value: "ONLINE TRANSFER", label: "Online Transfer" },
  { value: "DD/PO", label: "Dd/Po" },
  { value: "TT", label: "Tt" },
];

function normalizePaymentTypeValue(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const match = PAYMENT_TYPE_OPTIONS.find(
    (option) =>
      option.value.toLowerCase() === raw.toLowerCase() ||
      option.label.toLowerCase() === raw.toLowerCase(),
  );
  return match?.value ?? raw;
}

const VOUCHER_TYPE_OPTIONS = [
  { value: "SEA EXPORTS", label: "Sea Exports" },
  { value: "SEA IMPORTS", label: "Sea Imports" },
  { value: "CFS", label: "CFS" },
  { value: "BROKERAGE", label: "Brokerage" },
  { value: "AIR EXPORTS", label: "Air Exports" },
  { value: "AIR IMPORTS", label: "Air Imports" },
  { value: "TRANSPORTATION", label: "Transportation" },
  { value: "COASTAL", label: "Coastal" },
];

const PAID_TO_TYPE_OPTIONS = [
  { value: "supplier", label: "Supplier" },
  { value: "agent", label: "Agent" },
];

const SUPPLIER_ACCOUNT_NAME_ACCOUNT_CODES = ["1203010002", "1203010007"];

function supplierAccountNameSearchBody(query: string) {
  return {
    filters: {
      search: query.trim(),
      customer_type: "Supplier",
      term_code: "CASH",
      account_code: SUPPLIER_ACCOUNT_NAME_ACCOUNT_CODES,
    },
  };
}

const APPROVED_OPTIONS = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "pending", label: "Pending" },
];

const CN_R_OPTIONS = [
  { value: "C", label: "C" },
  { value: "N", label: "N" },
  { value: "R", label: "R" },
];

function resolveAccountNameEndpointByPaidToType(
  paidToType: string,
  pulseId?: string | null,
): string {
  const type = (paidToType ?? "").trim().toLowerCase();
  if (type === "supplier") {
    // P2CCT: full supplier list via by-type endpoint.
    // Other pulse IDs: cash vendors only via customer-master filter.
    const isCct =
      String(pulseId ?? "")
        .trim()
        .toUpperCase() === CCT_PULSE_ID;
    return isCct ? URL.supplierByType : URL.customerFilter;
  }
  if (type === "agent") return URL.agent;
  return "";
}

function resolveVoucherTypeFromServiceType(serviceType: unknown): string {
  // Air Export Job flow
  if (typeof serviceType === "string") {
    const normalized = serviceType.trim().toUpperCase();
    if (normalized === "AIR") return "AIR EXPORTS";
  }

  // Export Job (sea) flow typically passes ["FCL", "LCL"]
  if (Array.isArray(serviceType)) {
    const normalizedList = serviceType.map((item) =>
      String(item ?? "")
        .trim()
        .toUpperCase(),
    );
    if (
      normalizedList.includes("FCL") ||
      normalizedList.includes("LCL") ||
      normalizedList.includes("SEA")
    ) {
      return "SEA EXPORTS";
    }
  }

  return "";
}

function resolveVoucherTypeFromSourceState(state: unknown): string {
  const explicitVoucherType =
    state && typeof state === "object" && "voucherType" in state
      ? String((state as { voucherType?: unknown }).voucherType ?? "").trim()
      : "";

  if (explicitVoucherType) {
    return explicitVoucherType.toUpperCase();
  }

  const serviceType =
    state && typeof state === "object" && "serviceType" in state
      ? (state as { serviceType?: unknown }).serviceType
      : undefined;

  return resolveVoucherTypeFromServiceType(serviceType);
}

function formatChargeNameWithCode(
  name?: string | null,
  code?: string | null,
): string {
  const chargeName = String(name ?? "").trim();
  const chargeCode = String(code ?? "").trim();
  if (!chargeName) return chargeCode;
  if (!chargeCode || chargeName.includes(`(${chargeCode})`)) return chargeName;
  return `${chargeName} (${chargeCode})`;
}

const emptyCharge = (): ChargeItem => ({
  charge_id: null,
  charge_code: "",
  charge_name: "",
  account_id: null,
  account_code: "",
  account_name: "",
  subledger_code: "",
  narration: "",
  segment: "",
  job_no: "",
  sub_job: "",
  cn_r: "",
  currency: "",
  currency_id: "",
  roe: null,
  unit_code: "",
  unit_id: "",
  no_of_unit: null,
  amount_per_unit: null,
  amount: null,
  amount_in_local: null,
  tax_code: "",
  tax: "",
  ...PRQ_EMPTY_SAME_ROW_GST,
  Dr_Cr: "Dr",
});

/** India: fetch GST rates by state+SAC and write onto operational charge rows. */
async function enrichPrqChargesWithSameRowGst(
  charges: ChargeItem[],
  stateId: number | null,
): Promise<ChargeItem[]> {
  if (stateId == null || !Number.isFinite(stateId) || stateId <= 0) {
    return charges;
  }
  const cache = new Map<string, PrqGstRates | null>();
  return Promise.all(
    charges.map(async (c) => {
      if (isChargeTaxRow(c) || isChargeTdsRow(c)) {
        return { ...c, ...PRQ_EMPTY_SAME_ROW_GST };
      }
      // Direct-account + SAC rows are taxable like charge-master rows (SI parity).
      // Do not require charge_id — that skipped same-row CGST/SGST/IGST for
      // account-only expenses even when SAC and local amount were present.
      const sac = String(c.tax_code ?? "").trim();
      if (!sac) {
        return { ...c, ...PRQ_EMPTY_SAME_ROW_GST };
      }
      const local = clampAmount(c.amount_in_local ?? 0) ?? 0;
      let rates = cache.get(sac);
      if (rates === undefined) {
        try {
          const res = await fetchPrqGstRatesByStateSac({
            state_id: stateId,
            sac_code: sac,
          });
          rates = parsePrqGstRatesPayload(res);
        } catch {
          rates = null;
        }
        cache.set(sac, rates);
      }
      return { ...c, ...computePrqSameRowGstAmounts(local, rates) };
    }),
  );
}

function resolvePaymentRequestJobReference(options: {
  locationState: unknown;
  savedJobReference: string;
  useSavedReference: boolean;
}): string {
  const saved = String(options.savedJobReference ?? "").trim();
  // Prefer the form / navigated value so house-level Create PRQ keeps shipment id
  // and master-level Create PRQ keeps job id (do not overwrite with job.job_id).
  if (saved) return saved;
  if (options.useSavedReference) return saved;

  const fromState = String(
    (options.locationState as { job_reference_1?: unknown } | null)
      ?.job_reference_1 ?? "",
  ).trim();
  if (fromState) return fromState;

  const job = (
    options.locationState as {
      job?: { job_id?: unknown; id?: unknown };
    } | null
  )?.job;
  const jobId = String(job?.job_id ?? "").trim();
  if (jobId) return jobId;
  return String(job?.id ?? "").trim();
}

function paymentRequestPartyCodePayload(
  partyCode: string | null | undefined,
): Record<string, string> {
  const code = String(partyCode ?? "").trim();
  return code ? { subledger_code: code } : {};
}

function formatPaymentRequestDate(d: Date | null): string | null {
  if (!d) return null;
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${year}-${month}-${day}`;
}

function mapPaymentRequestChargeToPayload(
  c: ChargeItem,
): Record<string, unknown> {
  const sac = String(c.tax_code ?? "").trim();
  // Ops row + empty SAC (or cleared GST after Agent toggle): send null (Decimal)
  // so partial update clears stale same-row GST. Omitting leaves old values in DB.
  const clearSameRowGst =
    !isChargeTaxRow(c) && !isChargeTdsRow(c) && sac === "";
  const gstRatePayload = (value: number | null | undefined): number | null => {
    if (clearSameRowGst || value == null) return null;
    return formatPaymentRequestPayloadAmount(value) ?? null;
  };
  const gstAmountPayload = (value: number | null | undefined): number | null => {
    if (clearSameRowGst || value == null) return null;
    return clampGstMoneyAmount(value);
  };

  return {
    ...(c.id != null ? { id: c.id } : {}),
    charge_id: c.charge_id != null ? Number(c.charge_id) : undefined,
    charge_name: c.charge_name ?? "",
    ...(c.account_id != null ? { account_id: Number(c.account_id) } : {}),
    account_code: c.account_code || undefined,
    account_name: c.account_name || undefined,
    subledger_code: c.subledger_code || undefined,
    narration: c.narration || undefined,
    cn_r: c.cn_r || undefined,
    // Echo each row's Dr_Cr from form/API as-is (PRQ has no Dr/Cr editor).
    Dr_Cr:
      c.Dr_Cr === "Cr"
        ? "Cr"
        : c.Dr_Cr === "Dr"
          ? "Dr"
          : normalizeChargeDrCr(c.Dr_Cr ?? c.cn_r),
    job_id: (c.job_no ?? "") || (c.job_id ?? ""),
    currency_id: c.currency_id ? Number(c.currency_id) : undefined,
    unit_id: c.unit_id ? Number(c.unit_id) : undefined,
    roe: c.roe != null ? Number(c.roe) : undefined,
    no_of_unit: c.no_of_unit != null ? Number(c.no_of_unit) : undefined,
    amount_per_unit: formatPaymentRequestPayloadAmount(c.amount_per_unit),
    amount: formatPaymentRequestPayloadAmount(c.amount),
    local_amount: formatPaymentRequestPayloadAmount(c.amount_in_local),
    // String field: "" clears SAC.
    sac_code: sac,
    igst: gstAmountPayload(c.igst),
    cgst: gstAmountPayload(c.cgst),
    sgst: gstAmountPayload(c.sgst),
    igst_rate: gstRatePayload(c.igst_rate),
    cgst_rate: gstRatePayload(c.cgst_rate),
    sgst_rate: gstRatePayload(c.sgst_rate),
  };
}

function mapApiChargeToChargeItem(
  c: NonNullable<PaymentRequestFromApi["charges"]>[number],
): ChargeItem {
  const drCr = normalizeChargeDrCr(
    c.Dr_Cr ??
      c.cn_r ??
      (c as { Dr_cr?: string; dr_cr?: string }).Dr_cr ??
      (c as { dr_cr?: string }).dr_cr,
  );
  return {
    id: c.id != null ? Number(c.id) : null,
    charge_id: c.charge_id != null ? Number(c.charge_id) : null,
    charge_code: c.charge_code ?? "",
    charge_name: c.charge_name ?? "",
    account_id: c.account_id != null ? Number(c.account_id) : null,
    account_code: c.account_code ?? "",
    account_name: c.account_name ?? "",
    subledger_code: c.subledger_code ?? "",
    narration: c.narration ?? "",
    segment: c.segment ?? "",
    job_no: (c.job_no ?? "") || (c.job_id ?? ""),
    sub_job: c.sub_job ?? "",
    cn_r: drCr,
    currency: c.currency_code ?? "",
    currency_id: c.currency_id != null ? String(c.currency_id) : "",
    roe: c.roe != null ? Number(c.roe) : null,
    unit_code: c.unit_code ?? "",
    unit_id: c.unit_id != null ? String(c.unit_id) : "",
    no_of_unit: c.no_of_unit != null ? Number(c.no_of_unit) : null,
    amount_per_unit:
      c.amount_per_unit != null ? clampAmount(Number(c.amount_per_unit)) : null,
    amount: c.amount != null ? clampAmount(Number(c.amount)) : null,
    amount_in_local:
      c.local_amount != null ? clampAmount(Number(c.local_amount)) : null,
    tax_code: c.sac_code ?? "",
    tax: c.tax === true || c.tax === "true" ? "true" : "false",
    igst_rate: parseOptionalGstNumber(c.igst_rate),
    igst: clampGstMoneyAmount(parseOptionalGstNumber(c.igst)),
    cgst_rate: parseOptionalGstNumber(c.cgst_rate),
    cgst: clampGstMoneyAmount(parseOptionalGstNumber(c.cgst)),
    sgst_rate: parseOptionalGstNumber(c.sgst_rate),
    sgst: clampGstMoneyAmount(parseOptionalGstNumber(c.sgst)),
    Dr_Cr: drCr,
    is_tax: (c as { is_tax?: boolean | null }).is_tax === true,
    is_tax_row: isChargeTaxRow({
      is_tax_row: (c as { is_tax_row?: boolean }).is_tax_row,
      charge_code: c.charge_code,
      charge_name: c.charge_name,
    }),
    is_tds_row: isChargeTdsRow({
      ...c,
      is_tds_row: (c as { is_tds_row?: boolean }).is_tds_row,
      // Use form-mapped field names so direct-account rows are not misclassified.
      tax_code: c.sac_code ?? "",
      unit_code: c.unit_code ?? "",
      no_of_unit: c.no_of_unit != null ? Number(c.no_of_unit) : null,
      amount_per_unit:
        c.amount_per_unit != null ? Number(c.amount_per_unit) : null,
    }),
    is_tds_calcualted_record: c.is_tds_calcualted_record,
    is_tds_calculated_record: c.is_tds_calculated_record,
  };
}

function mapChargesFromState(
  state: unknown,
): { charges: ChargeItem[]; job_reference_1: string } | null {
  const s = state as {
    chargesFromEstimates?: Array<Record<string, unknown>>;
    job_reference_1?: string;
  } | null;
  if (!s?.chargesFromEstimates?.length) return null;
  const charges: ChargeItem[] = s.chargesFromEstimates.map(
    (c: Record<string, unknown>) => ({
      ...emptyCharge(),
      charge_id: c.charge_id != null ? Number(c.charge_id) : null,
      charge_code: String(c.charge_code ?? ""),
      charge_name: String(c.charge_name ?? ""),
      segment: String(c.segment ?? ""),
      job_no: String(c.job_no ?? "") || String(c.job_id ?? ""),
      sub_job: String(c.sub_job ?? ""),
      cn_r: String(c.cn_r ?? ""),
      currency: String(c.currency ?? ""),
      currency_id: c.currency_id != null ? String(c.currency_id) : "",
      roe: c.roe != null && c.roe !== "" ? Number(c.roe) : null,
      unit_code: String(c.unit_code ?? ""),
      unit_id: c.unit_id != null ? String(c.unit_id) : "",
      no_of_unit:
        c.no_of_unit != null && c.no_of_unit !== ""
          ? Number(c.no_of_unit)
          : c.no_of_units != null && c.no_of_units !== ""
            ? Number(c.no_of_units)
            : null,
      amount_per_unit:
        c.amount_per_unit != null && c.amount_per_unit !== ""
          ? Number(c.amount_per_unit)
          : c.unit_cost != null && c.unit_cost !== ""
            ? Number(c.unit_cost)
            : c.cost_per_unit != null && c.cost_per_unit !== ""
              ? Number(c.cost_per_unit)
              : null,
      amount:
        c.amount != null && c.amount !== ""
          ? Number(c.amount)
          : c.total_cost != null && c.total_cost !== ""
            ? Number(c.total_cost)
            : null,
      amount_in_local:
        c.amount_in_local != null && c.amount_in_local !== ""
          ? Number(c.amount_in_local)
          : null,
      tax_code: String(c.tax_code ?? ""),
      tax: String(c.tax ?? ""),
    }),
  );
  return {
    charges,
    job_reference_1: s.job_reference_1 ?? "",
  };
}

const inputStyles = {
  input: { fontSize: "13px", fontFamily: "Inter", height: "36px" },
  label: { fontSize: "13px", fontFamily: "Inter", marginBottom: "4px" },
};

const textareaStyles = {
  input: { fontSize: "13px", fontFamily: "Inter" },
  label: { fontSize: "13px", fontFamily: "Inter", marginBottom: "4px" },
};

// ─── Component ───────────────────────────────────────────────────────────────

function PaymentRequest() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: requestId } = useParams<{ id: string }>();
  const handlePaymentRequestBack = useCallback(() => {
    navigateFinanceReturn(navigate, location.state);
  }, [navigate, location.state]);
  const user = useAuthStore((state) => state.user);
  const { openViewAllocationDocs, viewAllocationDocsUi } =
    useViewAllocationDocs();
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const amountDecimalScale = getAmountDecimalScale(isVietnamBranch);

  const isIndiaUser = useMemo(() => {
    const branchCountryCode = getDefaultBranchCountryCode(user?.branches);
    const branchCurrencyCode = getDefaultBranchCurrencyCode(user?.branches);
    if (branchCountryCode || branchCurrencyCode) {
      return isIndianOutstandingBranch(branchCountryCode, branchCurrencyCode);
    }
    return (
      isIndianUserCountry(user?.country?.country_code) ||
      String(user?.country?.country_name ?? "")
        .toLowerCase()
        .includes("india")
    );
  }, [
    user?.branches,
    user?.country?.country_code,
    user?.country?.country_name,
  ]);

  const isViewMode = location.pathname.includes("/view/");
  const isEditMode = location.pathname.includes("/edit/");
  const isEditOrViewMode = Boolean(requestId && (isViewMode || isEditMode));
  const isReadOnly = isViewMode;

  // Approve/Reject only for the Payment Request Approval list flow — not when
  // opened from a job Accounts documents table (fromJobAccounts).
  const showApprovalActions =
    (location.state as { fromPaymentRequestApproval?: boolean } | null)
      ?.fromPaymentRequestApproval === true &&
    (location.state as { fromJobAccounts?: boolean } | null)
      ?.fromJobAccounts !== true;

  // service_id for get-effective-sac API (available when navigating from a job page)
  const jobServiceId =
    (location.state as { job?: { service_id?: number } } | null)?.job
      ?.service_id ?? 0;

  const shouldApproveRef = useRef(false);
  const shouldRejectRef = useRef(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  /** India: same-row GST cols + GST ChargeMaster rows only after Calculate GST (or edit load). */
  const [gstApplied, setGstApplied] = useState(false);
  const [sacCodeLoadingByIndex, setSacCodeLoadingByIndex] = useState<
    Record<number, boolean>
  >({});
  const [saveResponse, setSaveResponse] = useState<SaveResponse | null>(null);
  const [auditPatch, setAuditPatch] = useState<Record<string, unknown> | null>(
    null,
  );
  const [chargesTabActive, setChargesTabActive] = useState("charges");
  const [gstBreakup, setGstBreakup] = useState<PaymentRequestTaxBreakup | null>(
    null,
  );
  const [gstBreakupLoading, setGstBreakupLoading] = useState(false);
  /**
   * Once Actual Invoice No + Date exist on an approved PRQ (from load or after
   * one-time update), they cannot be changed again (supplier-invoice fapiao style).
   */
  const [actualInvAlreadySet, setActualInvAlreadySet] = useState(false);

  const MAX_FILE_SIZE = 10 * 1024 * 1024;
  const [fileErrors, setFileErrors] = useState<{ [key: number]: string }>({});
  const [
    documentsModalOpened,
    { open: openDocumentsModal, close: closeDocumentsModal },
  ] = useDisclosure(false);
  const [
    rejectModalOpened,
    { open: openRejectModal, close: closeRejectModal },
  ] = useDisclosure(false);
  const [
    overrideModalOpened,
    { open: openOverrideModal, close: closeOverrideModal },
  ] = useDisclosure(false);
  const [overrideModalMessage, setOverrideModalMessage] = useState("");
  const [supportingDocuments, setSupportingDocuments] = useState<
    SupportingDocumentItem[]
  >([]);

  const downloadFile = (url: string, fileName: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.target = "_blank";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };
  const [paymentRequestDataFromApi, setPaymentRequestDataFromApi] =
    useState<PaymentRequestFromApi | null>(null);
  const [chargeErrors, setChargeErrors] = useState<
    Record<number, Record<string, string>>
  >({});
  /** Keep last charge-master originalData per row so Job Id can be selected after Charge. */
  const chargeOriginalByIndexRef = useRef<
    Record<number, Record<string, unknown> | null>
  >({});
  const [accountNameDisplay, setAccountNameDisplay] = useState<string | null>(
    null,
  );
  const [partyAddresses, setPartyAddresses] = useState<PartyAddressLike[]>([]);

  /** Explicit Unregistered only; blank status keeps GST (CRJ parity). */
  const vendorGstUnregistered = useMemo(
    () => isIndiaUser && isPartyGstUnregistered(partyAddresses),
    [isIndiaUser, partyAddresses],
  );
  /** India GST calc / charge cols / tax tab — off for Unregistered. */
  const showGstTax = isIndiaUser && !vendorGstUnregistered;

  // isUpdate: driven by saveResponse.id OR requestId in URL
  const isUpdate =
    (saveResponse?.id != null && saveResponse.id > 0) || Boolean(requestId);

  const defaultBranch = getDefaultUserBranch(user?.branches);
  const defaultBranchCurrency = defaultBranch?.currency?.currency_code ?? "";
  const defaultBranchCurrencyIdFromBranch =
    defaultBranch?.currency?.currency_id != null
      ? String(defaultBranch.currency.currency_id)
      : "";
  const branchLocationGstNo = getBranchGstNo(defaultBranch);

  const {
    defaultBranchCurrencyId: hookBranchCurrencyId,
    isLocalCurrency,
    syncRoeForCurrencyChange,
    onRoeValueChange,
    validateRoeField,
    validateRoeToast,
    isChargeBaseCurrencyFor,
    resolveCurrencyCode,
    resolveRoeForCurrency,
  } = useAccountsDocumentCurrencyRoe();

  const defaultBranchCurrencyId =
    hookBranchCurrencyId || defaultBranchCurrencyIdFromBranch;

  // ─── Queries ───────────────────────────────────────────────────────────────

  const { data: currencyData = [], isLoading: isCurrencyLoading } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
  });

  const { data: unitData = [] } = useQuery({
    queryKey: ["unitMaster", "AIR"],
    queryFn: () => fetchUnitMaster(location.state?.serviceType),
    staleTime: Infinity,
  });

  const { data: stateData = [], isLoading: isStateLoading } = useQuery({
    queryKey: ["stateMaster"],
    queryFn: fetchStateMaster,
    staleTime: Infinity,
  });

  const { data: tdsSectionData = [], isLoading: isTdsSectionLoading } =
    useQuery({
      queryKey: ["tdsSectionMaster"],
      queryFn: fetchTdsSectionMaster,
      staleTime: Infinity,
    });

  const { data: sacCodeRecords = [] } = useQuery({
    queryKey: ["gstSacMasterFilter", "payment-request"],
    queryFn: async () => {
      try {
        const res = await postAPICall(URL.gstSacMasterFilter, {}, API_HEADER);
        const maybeAxios = res as { data?: unknown };
        const payloadUnknown: unknown = maybeAxios?.data ?? res;
        const isObj = (v: unknown): v is Record<string, unknown> =>
          typeof v === "object" && v !== null && !Array.isArray(v);

        let rows: unknown[] = [];
        if (Array.isArray(payloadUnknown)) {
          rows = payloadUnknown;
        } else if (
          isObj(payloadUnknown) &&
          Array.isArray(payloadUnknown.data)
        ) {
          rows = payloadUnknown.data as unknown[];
        } else if (
          isObj(payloadUnknown) &&
          isObj(payloadUnknown.data) &&
          Array.isArray((payloadUnknown.data as Record<string, unknown>).data)
        ) {
          rows = (payloadUnknown.data as Record<string, unknown>)
            .data as unknown[];
        }

        const list = rows as Array<{
          sac_code?: unknown;
          sac_name?: unknown;
        }>;
        const byCode = new Map<string, string>();
        for (const r of list) {
          const code = String(r?.sac_code ?? "").trim();
          if (!code || byCode.has(code)) continue;
          const name = String(r?.sac_name ?? "").trim();
          byCode.set(code, name ? `${code} (${name})` : code);
        }
        return Array.from(byCode.entries()).map(([value, label]) => ({
          value,
          label,
        }));
      } catch (e) {
        console.error("Error fetching SAC master:", e);
        return [] as Array<{ value: string; label: string }>;
      }
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const stateOptions = useMemo(() => {
    const data = stateData as {
      id?: number;
      state_name?: string;
      name?: string;
    }[];
    if (!Array.isArray(data)) return [];
    return data.map((item) => ({
      value: String(item.id ?? ""),
      label: item.state_name ?? item.name ?? "",
    }));
  }, [stateData]);

  const tdsSectionOptions = useMemo(() => {
    const data = tdsSectionData as {
      tds_section_code?: string | number;
      tds_section_name?: string;
    }[];
    if (!Array.isArray(data)) return [];
    return data
      .map((item) => {
        const code = String(item.tds_section_code ?? "").trim();
        const name = String(item.tds_section_name ?? "").trim();
        const label = name && code ? `${name} - ${code}` : name || code;
        return { value: code, label };
      })
      .filter((o) => o.value);
  }, [tdsSectionData]);

  const sacCodeOptions = useMemo(
    () => (Array.isArray(sacCodeRecords) ? sacCodeRecords : []),
    [sacCodeRecords],
  );

  // Fetch payment request data when opening edit/view URL (/edit/:id or /view/:id)
  const { data: requestFetchRes, isFetching: requestFetchLoading } = useQuery({
    queryKey: ["payment-request-view", requestId, location.key],
    enabled: Boolean(isEditOrViewMode && requestId),
    queryFn: async () =>
      getAPICall(`${(URL as any).paymentRequest}${requestId}/`, API_HEADER),
    staleTime: 5 * 60 * 1000,
    refetchOnMount: true,
    refetchOnReconnect: true,
  });

  // Extract API data from response and store in state
  useEffect(() => {
    if (!isEditOrViewMode || !requestId) return;
    const payload = requestFetchRes as any;
    const data = payload?.data?.data ?? payload?.data ?? payload;
    if (data && typeof data === "object" && !Array.isArray(data)) {
      setPaymentRequestDataFromApi(data as PaymentRequestFromApi);
    } else {
      setPaymentRequestDataFromApi(null);
    }
  }, [requestId, isEditOrViewMode, requestFetchRes]);

  // ─── Options ──────────────────────────────────────────────────────────────

  const currencyOptions = useMemo(() => {
    const data = currencyData as any[];
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => {
      const code = item.currency_code ?? item.code ?? "";
      const id = item.id != null ? String(item.id) : "";
      return { value: id || code, label: `${code || id}` };
    });
  }, [currencyData]);

  const billingCurrencyOptions = useMemo(() => {
    const data = currencyData as any[];
    if (!Array.isArray(data)) return [];
    return data
      .map((item: any) => {
        const code = (item.currency_code ?? item.code ?? "").toString().trim();
        return { value: code, label: code ? code.toUpperCase() : "" };
      })
      .filter((o) => o.value !== "");
  }, [currencyData]);

  const unitOptions = useMemo(() => {
    const data = unitData as any[];
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => ({
      value: String(item.id ?? ""),
      label: item.unit_code ?? item.unit_name ?? String(item.id ?? ""),
    }));
  }, [unitData]);

  // ─── Prefill from Air Export Job (Create PR) ───────────────────────────────
  // Use initialValues from location.state so charges are set on first render (no useEffect timing)
  const prefillChargeSources = useMemo(() => {
    if (requestId) return [] as Array<Record<string, unknown>>;
    const sources = (
      location.state as {
        chargesFromEstimates?: Array<Record<string, unknown>>;
      } | null
    )?.chargesFromEstimates;
    return Array.isArray(sources) ? sources : [];
  }, [location.state, requestId]);

  const deferChargesUntilParty = useMemo(
    () => prefillChargesRequirePartySelection(prefillChargeSources),
    [prefillChargeSources],
  );

  const prefillFromState = useMemo(() => {
    if (requestId) return null;
    return mapChargesFromState(location.state);
  }, [location.state, requestId]);

  const jobReferenceFromNav = useMemo(() => {
    if (requestId) return "";
    const fromPrefill = String(prefillFromState?.job_reference_1 ?? "").trim();
    if (fromPrefill) return fromPrefill;
    return String(
      (location.state as { job_reference_1?: unknown } | null)
        ?.job_reference_1 ?? "",
    ).trim();
  }, [location.state, prefillFromState?.job_reference_1, requestId]);

  const defaultVoucherTypeFromSource = useMemo(
    () => resolveVoucherTypeFromSourceState(location.state),
    [location.state],
  );

  // ─── Form ─────────────────────────────────────────────────────────────────

  const form = useForm<PaymentRequestFormData>({
    initialValues: {
      request_no: "",
      job_reference_1: jobReferenceFromNav,
      job_reference_2: "",
      payment_crj_did: "",
      date: new Date(),
      rejected_request_no: "",
      proforma_invoice_no_1: "",
      proforma_invoice_no_2: "",
      proforma_invoice_date: null,
      payment_type: "",
      voucher_type: defaultVoucherTypeFromSource,
      cinv: false,
      actual_invoice_no: "",
      actual_invoice_date: null,
      account_id: "",
      account_code: "",
      currency: defaultBranchCurrency,
      amount: null,
      crj_date: null,
      paid_to_type: "",
      not_over: "",
      paid_to: "",
      approved: "",
      state_code_1: "",
      state_code_2: "",
      approved_by_1: "",
      approved_by_2: "",
      tds_section_code: "",
      approved_date: null,
      accountant_note: "",
      prepared_by_1: "",
      prepared_by_2: "",
      note: "",
      customer_gst_no: "",
      rejected_note: "",
      on_hold_note: "",
      location_gst_no: branchLocationGstNo,
      charges: deferChargesUntilParty
        ? [emptyCharge()]
        : (prefillFromState?.charges ?? [emptyCharge()]),
    },
    validate: {
      date: (v) => (!v ? "Date is required" : null),
      payment_type: (v) => (!v ? "Payment Type is required" : null),
      paid_to: (v) => (!v?.trim() ? "Paid To is required" : null),
      customer_gst_no: (v, values) => {
        if (!isIndiaUser) return null;
        // Agent paid-to: Vendor GSTN not required (Overseas / agent path).
        if (
          String(values.paid_to_type ?? "").trim().toLowerCase() === "agent"
        ) {
          return null;
        }
        const hasAccount =
          Boolean(values.account_id?.trim()) || Boolean(values.paid_to?.trim());
        if (!hasAccount) return null;
        return !String(v ?? "").trim() ? "Vendor GSTN is required" : null;
      },
      location_gst_no: (v) => {
        if (!isIndiaUser) return null;
        const gst = String(v ?? "").trim() || branchLocationGstNo;
        return !gst ? "Location GSTN is required" : null;
      },
    },
  });

  const isPaidToSelected =
    !!String(form.values.paid_to ?? "").trim() ||
    !!String(form.values.account_id ?? "").trim() ||
    !!String(accountNameDisplay ?? "").trim();

  /** Agent paid-to: no India GST/TDS calc (CRJ Overseas daybook parity). */
  const isAgentPaidTo =
    String(form.values.paid_to_type ?? "").trim().toLowerCase() === "agent";
  /** Tax tab visible when GST applies; Agent skips breakup fetch only. */
  const showTaxTab = showGstTax;

  /** Cache service_id by job/shipment id for get-effective-sac (SI parity). */
  const jobServiceIdCacheRef = useRef<Record<string, number | null>>({});

  const getServiceIdByJobNoAsync = useCallback(
    async (jobNo: string | null | undefined): Promise<number | null> => {
      const key = String(jobNo ?? "").trim();
      const fallback =
        jobServiceId != null && Number(jobServiceId) > 0
          ? Number(jobServiceId)
          : null;
      if (!key) return fallback;

      if (key in jobServiceIdCacheRef.current) {
        return jobServiceIdCacheRef.current[key] ?? fallback;
      }

      try {
        const results = await commonSearchAPI({
          endpoint: URL.filterJobCreate,
          query: key,
        });
        const arr = Array.isArray(results)
          ? (results as Array<Record<string, unknown>>)
          : [];
        const match = findJobCreateDropdownRow(arr, key);
        const serviceIdRaw =
          match?.service_id ??
          (match as { serviceId?: unknown } | undefined)?.serviceId ??
          null;
        const serviceId =
          serviceIdRaw != null && Number.isFinite(Number(serviceIdRaw))
            ? Number(serviceIdRaw)
            : null;
        jobServiceIdCacheRef.current[key] = serviceId;
        return serviceId ?? fallback;
      } catch {
        jobServiceIdCacheRef.current[key] = null;
        return fallback;
      }
    },
    [jobServiceId],
  );

  /** India: resolve service_id from Job Id → get-effective-sac → set tax_code. */
  const fetchSacForChargeRow = useCallback(
    (index: number, chargeId: number | null, jobNo: string) => {
      if (!isIndiaUser || chargeId == null) return;
      void (async () => {
        setSacCodeLoadingByIndex((prev) => ({ ...prev, [index]: true }));
        try {
          const serviceId = await getServiceIdByJobNoAsync(
            String(jobNo ?? "").trim() || null,
          );
          if (serviceId == null || serviceId <= 0) return;
          const data = await fetchGetEffectiveSac([
            { charge_id: chargeId, service_id: serviceId },
          ]);
          const item =
            data.find(
              (x) =>
                Number(x.charge_id) === Number(chargeId) &&
                Number(x.service_id) === Number(serviceId),
            ) ?? data[0];
          if (item?.sac_code != null && item.sac_code !== "") {
            form.setFieldValue(`charges.${index}.tax_code`, item.sac_code);
          }
        } finally {
          setSacCodeLoadingByIndex((prev) => ({ ...prev, [index]: false }));
        }
      })();
    },
    [getServiceIdByJobNoAsync, form, isIndiaUser],
  );

  const partyGstOptions = useMemo(
    () => collectPartyGstOptions(partyAddresses),
    [partyAddresses],
  );

  const partyStateOptions = useMemo(
    () => collectPartyStateOptions(partyAddresses, stateOptions),
    [partyAddresses, stateOptions],
  );

  const effectiveStateOptions = useMemo(() => {
    const currentStateId = String(form.values.state_code_1 ?? "").trim();
    let options: Array<{ value: string; label: string }>;

    if (partyStateOptions.length > 0) {
      options = [...partyStateOptions];
    } else if (isPaidToSelected) {
      // Party selected but addresses not loaded yet — keep current value visible.
      options = [];
    } else {
      options = stateOptions.map((option) => ({
        value: option.value,
        label: option.label ?? option.value,
      }));
    }

    if (
      currentStateId &&
      !options.some((option) => option.value === currentStateId)
    ) {
      const masterLabel = stateOptions.find(
        (option) => option.value === currentStateId,
      )?.label;
      options = [
        { value: currentStateId, label: masterLabel ?? currentStateId },
        ...options,
      ];
    }

    return options;
  }, [
    form.values.state_code_1,
    isPaidToSelected,
    partyStateOptions,
    stateOptions,
  ]);

  const resolvedGstn = resolvePaymentRequestGstnFields(
    form.values.customer_gst_no,
    form.values.location_gst_no,
    branchLocationGstNo,
  );
  const resolvedLocationGstNo = resolvedGstn.location_gst_no;
  const resolvedVendorGstNo = resolvedGstn.customer_gst_no;

  useEffect(() => {
    if (!branchLocationGstNo) return;
    const next = resolvePaymentRequestGstnFields(
      form.values.customer_gst_no,
      form.values.location_gst_no,
      branchLocationGstNo,
    );
    if (form.values.location_gst_no !== next.location_gst_no) {
      form.setFieldValue("location_gst_no", next.location_gst_no);
    }
    if (
      form.values.customer_gst_no !== next.customer_gst_no &&
      next.customer_gst_no
    ) {
      form.setFieldValue("customer_gst_no", next.customer_gst_no);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    branchLocationGstNo,
    form.values.customer_gst_no,
    form.values.location_gst_no,
  ]);

  const applyPartyAddressState = useCallback(
    (address: PartyAddressLike | undefined) => {
      const stateCode = resolveStateCodeFromPartyAddress(address, stateOptions);
      if (stateCode) {
        form.setFieldValue("state_code_1", stateCode);
      }
    },
    [form, stateOptions],
  );

  const handlePartyStateChange = useCallback(
    (stateId: string | null) => {
      const nextStateId = stateId ?? "";
      form.setFieldValue("state_code_1", nextStateId);
      if (!nextStateId) {
        form.setFieldValue("customer_gst_no", "");
        return;
      }

      const gstForState = getPartyGstForStateId(
        partyAddresses,
        nextStateId,
        stateOptions,
      );
      if (gstForState) {
        form.setFieldValue("customer_gst_no", gstForState);
        form.clearFieldError("customer_gst_no");
      }
    },
    [form, partyAddresses, stateOptions],
  );

  const fetchPartyAddresses = useCallback(
    async (query: string, applyPrimary = true) => {
      const trimmed = String(query ?? "").trim();
      if (!trimmed) return;

      const endpoint = resolveAccountNameEndpointByPaidToType(
        form.values.paid_to_type,
        user?.pulse_id,
      );
      if (!endpoint) return;

      const paidToType = form.values.paid_to_type?.trim().toLowerCase();
      const usePostBody =
        paidToType === "supplier" &&
        String(user?.pulse_id ?? "")
          .trim()
          .toUpperCase() !== CCT_PULSE_ID;

      try {
        const response = usePostBody
          ? await postAPICall(
              endpoint,
              supplierAccountNameSearchBody(trimmed),
              API_HEADER,
            )
          : await getAPICall(
              `${endpoint}?search=${encodeURIComponent(trimmed)}`,
              API_HEADER,
            );

        const first = Array.isArray(response)
          ? response[0]
          : Array.isArray((response as { data?: unknown[] })?.data)
            ? (response as { data: unknown[] }).data[0]
            : null;

        const fetchedAddresses = extractPartyAddressesFromRecord(first);
        if (fetchedAddresses.length === 0) return;

        setPartyAddresses(fetchedAddresses);

        if (!applyPrimary) return;

        form.setFieldValue(
          "customer_gst_no",
          getPartyGstFromPrimaryAddress(fetchedAddresses),
        );
        form.clearFieldError("customer_gst_no");
        applyPartyAddressState(findPrimaryPartyAddress(fetchedAddresses));
        form.setFieldValue(
          "tds_section_code",
          resolvePartyTdsSectionCode(
            extractPartyTdsSectionsFromRecord(first),
            tdsSectionOptions,
          ),
        );
      } catch {
        // State / Vendor GSTN can still be set manually if party fetch fails.
      }
    },
    [
      applyPartyAddressState,
      form,
      tdsSectionOptions,
      user?.pulse_id,
    ],
  );

  const partyAddressFetchKeyRef = useRef("");

  const sacCodeOptionsForForm = useMemo(() => {
    const byValue = new Map(
      sacCodeOptions.map((o) => [o.value, o] as const),
    );
    (form.values.charges ?? []).forEach((c) => {
      const v = String(c.tax_code ?? "").trim();
      if (v && !byValue.has(v)) {
        byValue.set(v, { value: v, label: v });
      }
    });
    return Array.from(byValue.values());
  }, [sacCodeOptions, form.values.charges]);

  const sacLabelByCode = useMemo(() => {
    const m = new Map<string, string>();
    sacCodeOptionsForForm.forEach((o) => m.set(o.value, o.label));
    return m;
  }, [sacCodeOptionsForForm]);

  const prefillJobId = useMemo(() => {
    const fromForm = String(form.values.job_reference_1 ?? "").trim();
    if (fromForm) return fromForm;
    const stateJob = (
      location.state as { job?: { job_id?: unknown; id?: unknown } } | null
    )?.job;
    return String(stateJob?.job_id ?? stateJob?.id ?? "").trim();
  }, [form.values.job_reference_1, location.state]);

  const isJobChargesPrefillFlow =
    !isEditOrViewMode && prefillFromState != null && prefillJobId !== "";

  const [prefillJobOptions, setPrefillJobOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);

  useEffect(() => {
    if (!isJobChargesPrefillFlow || !prefillJobId) {
      setPrefillJobOptions([]);
      return;
    }

    commonSearchAPI({ endpoint: URL.filterJobCreate, query: prefillJobId })
      .then((rows) => {
        const arr = Array.isArray(rows)
          ? (rows as Array<Record<string, unknown>>)
          : [];
        const opts = mapJobCreateDropdownOptions(arr);
        if (prefillJobId && !opts.some((o) => o.value === prefillJobId)) {
          opts.unshift({ value: prefillJobId, label: prefillJobId });
        }
        setPrefillJobOptions(opts);
      })
      .catch(() =>
        setPrefillJobOptions(
          prefillJobId ? [{ value: prefillJobId, label: prefillJobId }] : [],
        ),
      );
  }, [isJobChargesPrefillFlow, prefillJobId]);

  const prqStatusUpper = (saveResponse?.status ?? form.values.approved ?? "")
    .toString()
    .trim()
    .toUpperCase();
  // POSTED (after CRJ create) locks the form the same way as APPROVED.
  const isApprovedStatus =
    prqStatusUpper === "APPROVED" || prqStatusUpper === "POSTED";
  /** Approved/Posted edit: all fields locked except one-shot actual inv (when allowed). */
  const formFieldsReadOnly = isReadOnly || isApprovedStatus;
  const docsReadOnly = formFieldsReadOnly;
  const hasProformaSet =
    Boolean(String(form.values.proforma_invoice_no_1 ?? "").trim()) &&
    form.values.proforma_invoice_date != null;
  /**
   * Approved + proforma set + actual inv not yet saved: allow one-time insert
   * of Actual Invoice No + Date (same pattern as supplier-invoice Inv/Crn after post).
   */
  const canEditActualInvAfterApproved =
    !isViewMode &&
    isApprovedStatus &&
    hasProformaSet &&
    !actualInvAlreadySet &&
    saveResponse?.id != null &&
    saveResponse.id > 0;
  const actualInvFieldReadOnly =
    isViewMode || (isApprovedStatus && !canEditActualInvAfterApproved);

  const chargesDropdownZIndex = 200;

  const chargesLocalTotal = useMemo(
    () => clampAmount(calcPaymentRequestLocalTotal(form.values.charges)) ?? 0,
    [form.values.charges],
  );

  /** India totals strip, from the Charge Master tax flag. TDS rows are left out. */
  const chargeTaxTotals = useMemo(
    () =>
      buildChargeTaxTotals(
        (form.values.charges ?? [])
          .filter(
            (charge) => charge.is_tax === true || !isChargeTdsRow(charge),
          )
          .map((charge) => ({
            charge_id: charge.charge_id,
            charge_code: charge.charge_code,
            charge_name: charge.charge_name,
            is_tax: charge.is_tax,
            amount: charge.amount_in_local,
          })),
      ),
    [form.values.charges],
  );

  /** Invoice/SI parity: same-state → CGST+SGST columns; inter-state → IGST. */
  const indiaGstSameState = useMemo((): boolean | undefined => {
    if (!isIndiaUser) return undefined;
    const ops = (form.values.charges ?? []).filter(
      (c) => !isChargeTaxRow(c) && !isChargeTdsRow(c),
    );
    if (ops.some((c) => (c.cgst ?? 0) > 0 || (c.sgst ?? 0) > 0)) return true;
    if (ops.some((c) => (c.igst ?? 0) > 0)) return false;
    if (ops.some((c) => (c.cgst_rate ?? 0) > 0 || (c.sgst_rate ?? 0) > 0)) {
      return true;
    }
    if (ops.some((c) => (c.igst_rate ?? 0) > 0)) return false;
    return undefined;
  }, [isIndiaUser, form.values.charges]);

  const headerShowCgstSgst =
    gstApplied &&
    showGstTax &&
    !isAgentPaidTo &&
    indiaGstSameState !== false;
  const headerShowIgst =
    gstApplied && showGstTax && !isAgentPaidTo && indiaGstSameState === false;

  /** Spans always total 12 so the charges grid fills full width. */
  const chargeColSpans = useMemo(() => {
    const showCgst = headerShowCgstSgst;
    const showIgst = headerShowIgst;
    const actions = formFieldsReadOnly ? 0 : 0.7;
    const cols =
      !isIndiaUser || (!showCgst && !showIgst)
        ? {
            sno: 0.4,
            jobId: formFieldsReadOnly ? 1.8 : 1.5,
            charge: 1.2,
            account: 1.1,
            subledger: 0.75,
            currency: 0.7,
            roe: 0.6,
            unit: 0.7,
            noOfUnit: 0.8,
            amtUnit: 0.8,
            amount: 0.85,
            localAmt: 0.85,
            sac: 1,
            cgst: 0,
            sgst: 0,
            igst: 0,
            actions,
          }
        : {
            sno: 0.35,
            jobId: formFieldsReadOnly ? 1.35 : 1.15,
            charge: 1.0,
            account: 0.95,
            subledger: 0.65,
            currency: 0.6,
            roe: 0.5,
            unit: 0.6,
            noOfUnit: 0.65,
            amtUnit: 0.65,
            amount: 0.7,
            localAmt: 0.7,
            sac: 0.7,
            cgst: showCgst ? 0.55 : 0,
            sgst: showCgst ? 0.55 : 0,
            igst: showIgst ? 0.7 : 0,
            actions,
          };
    // Absorb leftover into Charge so nowrap rows use the full 12-col width.
    const used = Object.values(cols).reduce((sum, n) => sum + n, 0);
    if (used < 12) cols.charge += 12 - used;
    return cols;
  }, [
    formFieldsReadOnly,
    headerShowCgstSgst,
    headerShowIgst,
    isIndiaUser,
    showGstTax,
  ]);

  const gstBreakupTotals = useMemo(
    () => ({
      igst_total: parseGstBreakupAmount(gstBreakup?.igst_total),
      cgst_total: parseGstBreakupAmount(gstBreakup?.cgst_total),
      sgst_total: parseGstBreakupAmount(gstBreakup?.sgst_total),
      total: parseGstBreakupAmount(gstBreakup?.total),
    }),
    [gstBreakup],
  );

  // Edit/view already has an id in the URL. Create only has one after save.
  const savedPaymentRequestId = useMemo(() => {
    if (isEditOrViewMode && requestId) {
      const idNum = Number(requestId);
      if (Number.isFinite(idNum) && idNum > 0) return idNum;
    }
    if (saveResponse?.id != null && Number(saveResponse.id) > 0) {
      return Number(saveResponse.id);
    }
    return null;
  }, [isEditOrViewMode, requestId, saveResponse?.id]);

  const showSavedTaxTab = showTaxTab && savedPaymentRequestId != null;

  // Same as invoice: opening the Tax tab loads the saved GST breakup.
  // Agent paid-to: keep Tax tab, do not hit breakup API.
  useEffect(() => {
    if (chargesTabActive !== "tax" || !savedPaymentRequestId || !showTaxTab) {
      return;
    }
    if (isAgentPaidTo) {
      setGstBreakup(null);
      setGstBreakupLoading(false);
      return;
    }
    let cancelled = false;
    setGstBreakupLoading(true);
    postAPICall(
      URL.invoiceCalculateGstBreakup,
      { payment_request_id: savedPaymentRequestId },
      API_HEADER,
    )
      .then((response) => {
        if (!cancelled) {
          setGstBreakup(parsePaymentRequestGstBreakupResponse(response));
        }
      })
      .catch(() => {
        if (!cancelled) setGstBreakup(null);
      })
      .finally(() => {
        if (!cancelled) setGstBreakupLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chargesTabActive, savedPaymentRequestId, showTaxTab, isAgentPaidTo]);

  useEffect(() => {
    // In create flow, if voucher type is empty, auto-fill from source screen.
    if (isEditOrViewMode) return;
    if (!defaultVoucherTypeFromSource) return;
    if ((form.values.voucher_type ?? "").trim() !== "") return;
    form.setFieldValue("voucher_type", defaultVoucherTypeFromSource);
  }, [
    isEditOrViewMode,
    defaultVoucherTypeFromSource,
    form.values.voucher_type,
    form,
  ]);

  const partyChargeApplySeqRef = useRef(0);

  const applyPrefillChargesForSelectedParty = useCallback(
    (partyCode: string, partyName: string) => {
      if (!deferChargesUntilParty) return;
      const seq = ++partyChargeApplySeqRef.current;
      const filtered = prefillChargeSources.filter((charge) =>
        chargeMatchesSelectedParty(charge, partyCode, partyName),
      );
      const mapped = mapChargesFromState({ chargesFromEstimates: filtered });
      const charges = (mapped?.charges ?? []).map((charge) => {
        const { amount, amount_in_local } =
          recalculatePrqChargeRowAmounts(charge);
        return { ...charge, amount, amount_in_local };
      });
      form.setFieldValue(
        "charges",
        charges.length > 0 ? charges : [emptyCharge()],
      );
      if (charges.length === 0) return;

      const chargesWithIds = charges
        .map((charge, idx) => ({ charge, originalIdx: idx }))
        .filter(({ charge }) => charge.charge_id != null);
      if (chargesWithIds.length === 0) return;

      // Resolve service_id per Job Id (SI parity) — not only nav jobServiceId.
      void (async () => {
        for (const { charge, originalIdx } of chargesWithIds) {
          if (partyChargeApplySeqRef.current !== seq) return;
          fetchSacForChargeRow(
            originalIdx,
            charge.charge_id,
            String(charge.job_no ?? ""),
          );
        }
      })();
    },
    [
      deferChargesUntilParty,
      fetchSacForChargeRow,
      form,
      prefillChargeSources,
    ],
  );

  // ─── Prefill Paid To from Air Export Job Supplier ──────────────────────
  useEffect(() => {
    if (isEditOrViewMode) return;
    // House/job charges are applied only after the user selects the party.
    if (deferChargesUntilParty) return;
    // Avoid repeated overriding during re-renders.
    if (form.values.paid_to_type?.trim()) return;

    const stateAny = location.state as any;

    // When opened from Air Export Job (serviceType AIR), do not auto-map
    // Paid To Type / Account Name / Paid To / State.
    const sourceServiceType = stateAny?.serviceType;
    const isAirSource =
      (typeof sourceServiceType === "string" &&
        sourceServiceType.trim().toUpperCase() === "AIR") ||
      (Array.isArray(sourceServiceType) &&
        sourceServiceType.some(
          (x) =>
            String(x ?? "")
              .trim()
              .toUpperCase() === "AIR",
        ));
    const isExportJobSource =
      Array.isArray(sourceServiceType) &&
      sourceServiceType.some((x) => {
        const v = String(x ?? "")
          .trim()
          .toUpperCase();
        return v === "FCL" || v === "LCL";
      });
    if (isAirSource || isExportJobSource) return;

    const supplierDetails =
      stateAny?.supplier ??
      stateAny?.Supplier ??
      stateAny?.supplier_details ??
      stateAny?.supplierData ??
      stateAny?.job?.supplier ??
      stateAny?.job?.supplier_details ??
      stateAny?.job?.supplierData ??
      null;

    if (!supplierDetails) return;

    const supplierName = (supplierDetails.supplier_name ??
      supplierDetails.supplierName ??
      supplierDetails.name ??
      supplierDetails.customer_name ??
      supplierDetails.account_name ??
      "") as string;

    const supplierId =
      supplierDetails.supplier_id ??
      supplierDetails.id ??
      supplierDetails.account_id ??
      null;

    const supplierCode =
      supplierDetails.supplier_code ??
      supplierDetails.customer_code ??
      supplierDetails.code ??
      null;

    const nextAccountId =
      supplierId != null && !Number.isNaN(Number(supplierId))
        ? String(supplierId)
        : supplierCode != null
          ? String(supplierCode)
          : "";

    if (!supplierName?.trim() || !nextAccountId.trim()) return;

    form.setFieldValue("paid_to_type", "supplier");
    form.setFieldValue("account_id", nextAccountId);
    form.setFieldValue(
      "account_code",
      supplierCode != null ? String(supplierCode) : "",
    );
    setAccountNameDisplay(supplierName);
    // Keep the "Paid To" text input in sync with the selected supplier.
    form.setFieldValue("paid_to", supplierName);

    const applyStateFromAddresses = (
      addresses: PartyAddressLike[] | null | undefined,
    ) => {
      if (!Array.isArray(addresses) || addresses.length === 0) {
        setPartyAddresses([]);
        return;
      }

      setPartyAddresses(addresses);

      const primaryAddress = findPrimaryPartyAddress(addresses);
      form.setFieldValue(
        "customer_gst_no",
        getPartyGstFromPrimaryAddress(addresses),
      );
      form.clearFieldError("customer_gst_no");
      form.setFieldValue("location_gst_no", branchLocationGstNo);
      applyPartyAddressState(primaryAddress);
    };

    const applyTdsFromPartyRecord = (record: unknown) => {
      const nextTdsCode = resolvePartyTdsSectionCode(
        extractPartyTdsSectionsFromRecord(record),
        tdsSectionOptions,
      );
      form.setFieldValue("tds_section_code", nextTdsCode);
    };

    // Auto-fill state from PRIMARY address if already provided in supplier object.
    const addresses = (supplierDetails.addresses_data ??
      supplierDetails.addresses ??
      []) as Array<any>;
    applyTdsFromPartyRecord(supplierDetails);

    if (Array.isArray(addresses) && addresses.length > 0) {
      applyStateFromAddresses(addresses);
      return;
    }

    // Otherwise, fetch supplier details by supplier code/id, then apply PRIMARY address state.
    if (form.values.state_code_1?.trim()) return;

    const supplierEndpoint = URL.supplierByType;

    if (!supplierEndpoint) return;

    (async () => {
      try {
        const query =
          supplierCode != null ? String(supplierCode) : nextAccountId;
        const response = await getAPICall(
          `${supplierEndpoint}?search=${encodeURIComponent(String(query))}`,
          API_HEADER,
        );

        const first = Array.isArray(response)
          ? response[0]
          : Array.isArray((response as any)?.data)
            ? (response as any).data[0]
            : null;

        const fetchedAddresses =
          (first as any)?.addresses_data ?? (first as any)?.addresses;

        applyStateFromAddresses(fetchedAddresses);
        applyTdsFromPartyRecord(first);

        const fetchedId =
          (first as any)?.id ??
          (first as any)?.supplier_id ??
          (first as any)?.account_id ??
          null;
        const fetchedCode =
          (first as any)?.customer_code ??
          (first as any)?.supplier_code ??
          (first as any)?.account_code ??
          (first as any)?.code ??
          null;
        const fetchedDisplayName =
          (first as any)?.customer_name ??
          (first as any)?.supplier_name ??
          (first as any)?.account_name ??
          (first as any)?.name ??
          supplierName;

        if (fetchedId != null && !Number.isNaN(Number(fetchedId))) {
          form.setFieldValue("account_id", String(fetchedId));
        }
        if (fetchedCode != null) {
          form.setFieldValue("account_code", String(fetchedCode));
        }
        if (fetchedDisplayName != null && String(fetchedDisplayName).trim()) {
          setAccountNameDisplay(String(fetchedDisplayName));
          form.setFieldValue("paid_to", String(fetchedDisplayName));
        }
      } catch {
        // Ignore; state_code_1 can be set manually if fetch fails.
      }
    })();
  }, [
    isEditOrViewMode,
    deferChargesUntilParty,
    location.state,
    stateOptions,
    tdsSectionOptions,
    branchLocationGstNo,
    form,
    applyPartyAddressState,
  ]);

  // ─── Derive PRQ amount/local amount from qty × cost/unit × ROE ──
  // India same-row GST is applied only via Calculate GST (not live).
  // Do not include derived `amount` / `amount_in_local` — that re-fires this
  // effect after every keystroke write and makes charge entry feel laggy.
  const chargesAmountCalcKey = form.values.charges
    .map(
      (c) =>
        `${c.no_of_unit}|${c.amount_per_unit}|${c.roe}|${c.is_tds_row ? 1 : 0}|${c.currency}|${c.currency_id}|${String(c.tax_code ?? "").trim()}`,
    )
    .join(",");
  /** Currency-only key so clearing ROE does not re-trigger master fetch (invoice-style clearable ROE). */
  const chargeCurrencyRoeKey = form.values.charges
    .map((c) => `${c.currency}|${c.currency_id}`)
    .join(",");
  const chargeRoeFetchedForCurrencyRef = useRef<Record<number, string>>({});

  useEffect(() => {
    if (formFieldsReadOnly) return;

    let changed = false;
    const currencyRows = (currencyData as CurrencyMasterItem[]) ?? [];
    const nextCharges = form.values.charges.map((charge) => {
      let next = charge;
      if (
        (charge.currency || charge.currency_id) &&
        isChargeBaseCurrencyFor(charge, currencyRows) &&
        charge.roe !== 1
      ) {
        next = { ...charge, roe: 1 };
        changed = true;
      }
      const { amount, amount_in_local } = recalculatePrqChargeRowAmounts(next);
      let row: ChargeItem = next;
      if (amount !== next.amount || amount_in_local !== next.amount_in_local) {
        changed = true;
        row = { ...next, amount, amount_in_local };
      }
      // India: sync local only. Clear same-row GST when SAC removed; otherwise
      // keep values set by Calculate GST (do not live-recompute from rates).
      // India: sync local only. Clear same-row GST when SAC removed; otherwise
      // keep values set by Calculate GST (do not live-recompute from rates).
      if (
        showGstTax &&
        !isChargeTaxRow(row) &&
        !isChargeTdsRow(row)
      ) {
        const sac = String(row.tax_code ?? "").trim();
        if (!sac) {
          if (
            row.igst_rate != null ||
            row.cgst_rate != null ||
            row.sgst_rate != null ||
            row.igst != null ||
            row.cgst != null ||
            row.sgst != null
          ) {
            changed = true;
            return { ...row, ...PRQ_EMPTY_SAME_ROW_GST };
          }
        }
      } else if (
        !showGstTax &&
        isIndiaUser &&
        !isChargeTaxRow(row) &&
        !isChargeTdsRow(row)
      ) {
        if (
          row.igst_rate != null ||
          row.cgst_rate != null ||
          row.sgst_rate != null ||
          row.igst != null ||
          row.cgst != null ||
          row.sgst != null
        ) {
          changed = true;
          return { ...row, ...PRQ_EMPTY_SAME_ROW_GST };
        }
      }
      return row;
    });

    if (changed) {
      form.setFieldValue("charges", nextCharges);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargesAmountCalcKey, formFieldsReadOnly, currencyData, showGstTax, isIndiaUser]);

  // India same-row GST rates are fetched only inside Calculate GST (not on state/SAC change).

  // Unregistered: clear same-row GST + GST ChargeMaster rows (CRJ parity).
  useEffect(() => {
    if (!isIndiaUser || showGstTax || formFieldsReadOnly) return;
    if (gstApplied) setGstApplied(false);
    let changed = false;
    const next = (form.values.charges ?? [])
      .filter((c) => {
        if (isChargeTaxRow(c)) {
          changed = true;
          return false;
        }
        return true;
      })
      .map((c) => {
        if (
          c.igst != null ||
          c.cgst != null ||
          c.sgst != null ||
          c.igst_rate != null ||
          c.cgst_rate != null ||
          c.sgst_rate != null
        ) {
          changed = true;
          return { ...c, ...PRQ_EMPTY_SAME_ROW_GST };
        }
        return c;
      });
    if (changed) form.setFieldValue("charges", next);
    if (gstBreakup != null) setGstBreakup(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showGstTax, isIndiaUser, formFieldsReadOnly]);

  // Agent paid-to: clear same-row GST + GST ChargeMaster rows; hide charge GST cols.
  useEffect(() => {
    if (!isIndiaUser || !isAgentPaidTo || formFieldsReadOnly) return;
    if (gstApplied) setGstApplied(false);
    let changed = false;
    const next = (form.values.charges ?? [])
      .filter((c) => {
        if (isChargeTaxRow(c)) {
          changed = true;
          return false;
        }
        return true;
      })
      .map((c) => {
        if (
          c.igst != null ||
          c.cgst != null ||
          c.sgst != null ||
          c.igst_rate != null ||
          c.cgst_rate != null ||
          c.sgst_rate != null
        ) {
          changed = true;
          return { ...c, ...PRQ_EMPTY_SAME_ROW_GST };
        }
        return c;
      });
    if (changed) form.setFieldValue("charges", next);
    if (gstBreakup != null) setGstBreakup(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAgentPaidTo, isIndiaUser, formFieldsReadOnly]);

  // Fetch ROE from exchange-rate master when charge currency is set/changed only.
  // Do not re-fetch when the user clears ROE to type a new value.
  useEffect(() => {
    if (formFieldsReadOnly) return;

    const currencyRows = (currencyData as CurrencyMasterItem[]) ?? [];
    form.values.charges.forEach((charge, index) => {
      if (isChargeTdsRow(charge) || isChargeTaxRow(charge)) return;
      const code = String(charge.currency ?? "").trim();
      const currencyKey = `${code}|${String(charge.currency_id ?? "").trim()}`;
      if (!code && !String(charge.currency_id ?? "").trim()) {
        delete chargeRoeFetchedForCurrencyRef.current[index];
        return;
      }
      if (isChargeBaseCurrencyFor(charge, currencyRows)) {
        chargeRoeFetchedForCurrencyRef.current[index] = currencyKey;
        return;
      }
      if (!code) return;
      if (chargeRoeFetchedForCurrencyRef.current[index] === currencyKey) {
        return;
      }
      chargeRoeFetchedForCurrencyRef.current[index] = currencyKey;

      const hasValidForeignRoe =
        charge.roe != null &&
        Number.isFinite(charge.roe) &&
        charge.roe > 0 &&
        charge.roe !== 1;
      if (hasValidForeignRoe) return;

      syncRoeForCurrencyChange(
        code,
        (roe) => {
          const current = form.values.charges[index];
          if (!current) return;
          // Ignore stale responses if currency changed after request.
          if (String(current.currency ?? "").trim() !== code) return;
          const { amount, amount_in_local } = recalculatePrqChargeRowAmounts({
            ...current,
            roe,
          });
          form.setFieldValue(
            "charges",
            patchPrqChargeRow(form.values.charges, index, {
              roe,
              amount,
              amount_in_local,
            }),
          );
          if (roe == null) {
            setChargeErrors((prev) => ({
              ...prev,
              [index]: {
                ...(prev[index] ?? {}),
                roe: "ROE is required",
              },
            }));
          }
        },
        charge.currency_id,
        (_roe, fieldError) => {
          if (!fieldError) return;
          setChargeErrors((prev) => ({
            ...prev,
            [index]: { ...(prev[index] ?? {}), roe: fieldError },
          }));
        },
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargeCurrencyRoeKey, formFieldsReadOnly, currencyData]);

  // ─── Batch-fetch SAC codes for charges prefilled from location.state ─────
  useEffect(() => {
    if (deferChargesUntilParty) return;
    if (!prefillFromState?.charges?.length) return;
    const chargesWithIds = prefillFromState.charges
      .map((c, idx) => ({ charge: c, originalIdx: idx }))
      .filter(({ charge }) => charge.charge_id != null);
    if (chargesWithIds.length === 0) return;

    // Resolve service_id from each row's Job Id (SI parity).
    chargesWithIds.forEach(({ charge, originalIdx }) => {
      fetchSacForChargeRow(
        originalIdx,
        charge.charge_id,
        String(charge.job_no ?? ""),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Submit ───────────────────────────────────────────────────────────────

  const handleApprove = async () => {
    const validation = form.validate();
    if (validation.hasErrors) return;
    shouldApproveRef.current = true;
    await handleSubmit(form.values);
  };

  const handleReject = async () => {
    const validation = form.validate();
    if (validation.hasErrors) return;
    openRejectModal();
  };

  const confirmReject = async () => {
    closeRejectModal();
    shouldRejectRef.current = true;
    await handleSubmit(form.values);
  };

  const confirmOverride = async () => {
    const updateId = saveResponse?.id ?? Number(requestId);
    if (!updateId || Number.isNaN(updateId)) {
      ToastNotification({
        message: "Payment request id not found.",
        type: "error",
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const raw = (await apiCallProtected.patch(
        `${(URL as any).paymentRequest}${updateId}/`,
        { id: updateId, status: "Override" },
        API_HEADER,
      )) as unknown;
      const failureMessage = getApiFailureMessage(
        raw,
        "Failed to mark payment request for override approval.",
      );
      if (failureMessage) {
        ToastNotification({ message: failureMessage, type: "error" });
        return;
      }
      ToastNotification({
        message: "Payment request sent for override approval successfully.",
        type: "success",
      });
      closeOverrideModal();
      handlePaymentRequestBack();
    } catch (error: unknown) {
      ToastNotification({
        message: getServerErrorMessage(
          error,
          "Failed to mark payment request for override approval.",
        ),
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Approved PRQ one-shot: insert Actual Invoice No + Date once (fapiao-style),
   * then lock those fields.
   */
  const handleUpdateActualInvAfterApproved = async () => {
    if (!canEditActualInvAfterApproved || !saveResponse?.id) {
      ToastNotification({
        message: "Actual invoice details cannot be updated.",
        type: "error",
      });
      return;
    }

    const actualInvNo = String(form.values.actual_invoice_no ?? "").trim();
    const actualInvDate = form.values.actual_invoice_date;
    if (!actualInvNo || actualInvDate == null) {
      ToastNotification({
        message: "Both Actual Invoice No and Actual Invoice Date are required.",
        type: "error",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const values = form.values;
      const formatDate = (d: Date | null) => {
        if (!d) return null;
        const day = String(d.getDate()).padStart(2, "0");
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const year = d.getFullYear();
        return `${year}-${month}-${day}`;
      };

      const currencyList = currencyData as Array<{
        id?: number;
        currency_code?: string;
        code?: string;
      }>;
      const mainCurrencyId = currencyList?.find(
        (item) =>
          (item.currency_code ?? item.code ?? "")
            .toString()
            .trim()
            .toUpperCase() ===
          (values.currency ?? "").toString().trim().toUpperCase(),
      )?.id;

      const stateIdNum = values.state_code_1
        ? Number(values.state_code_1)
        : undefined;

      const payload: Record<string, unknown> = {
        id: saveResponse.id,
        job_reference: resolvePaymentRequestJobReference({
          locationState: location.state,
          savedJobReference: values.job_reference_1,
          useSavedReference: isUpdate,
        }),
        crj_number: values.payment_crj_did ?? "",
        approved_by: values.approved_by_1 ?? "",
        approved_date: formatDate(values.approved_date),
        ...resolvePaymentRequestGstPayloadValues(values, branchLocationGstNo),
        date: formatDate(values.date),
        payment_type: values.payment_type ?? "",
        vouchar_type: values.voucher_type ?? "",
        CINV: values.cinv ?? false,
        proforma_inv_no: values.proforma_invoice_no_1 ?? "",
        proforma_inv_date: formatDate(values.proforma_invoice_date),
        actual_inv_no: actualInvNo,
        actual_inv_date: formatDate(actualInvDate),
        ...paymentRequestPartyCodePayload(values.account_code),
        amount: formatPaymentRequestPayloadAmount(values.amount) ?? null,
        crj_date: formatDate(values.crj_date),
        paid_to_type: values.paid_to_type ?? "",
        paid_to: values.paid_to ?? "",
        not_over: values.not_over ?? "",
        tds_section_code: values.tds_section_code ?? "",
        account_note: values.accountant_note ?? "",
        note: values.note ?? "",
        rejected_note: values.rejected_note || null,
        on_hold_note: values.on_hold_note || null,
        status: "Approved",
        charges_data: values.charges.map(mapPaymentRequestChargeToPayload),
      };
      if (mainCurrencyId != null && !Number.isNaN(mainCurrencyId)) {
        payload.currency_id = mainCurrencyId;
      }
      if (stateIdNum != null && !Number.isNaN(stateIdNum)) {
        payload.state_id = stateIdNum;
      }

      const rawPut = (await apiCallProtected.put(
        `${(URL as any).paymentRequest}${saveResponse.id}/`,
        buildPaymentRequestFormData(
          payload as Record<string, unknown>,
          supportingDocuments,
        ),
        {
          headers: {
            ...FORM_DATA_HEADERS,
            ...API_HEADER.headers,
          },
        },
      )) as any;

      const d: PaymentRequestFromApi =
        rawPut?.data?.data ?? rawPut?.data ?? rawPut;

      if (d?.actual_inv_no != null) {
        form.setFieldValue("actual_invoice_no", String(d.actual_inv_no));
      }
      if (d?.actual_inv_date != null) {
        form.setFieldValue(
          "actual_invoice_date",
          normalizeDate(d.actual_inv_date),
        );
      }
      setActualInvAlreadySet(true);
      setAuditPatch((prev) => appendEditPageAuditPatch(prev, d));
      setSaveResponse((prev) =>
        prev
          ? {
              ...prev,
              status: d.status ?? prev.status ?? "Approved",
            }
          : prev,
      );

      ToastNotification({
        message: "Actual invoice details updated successfully",
        type: "success",
      });
    } catch (error: unknown) {
      ToastNotification({
        message:
          (error as { message?: string })?.message ??
          "Failed to update actual invoice details",
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCalculateGst = async () => {
    if (!showGstTax || formFieldsReadOnly || isAgentPaidTo) return;
    if (vendorGstUnregistered) {
      ToastNotification({
        type: "error",
        message: "Party is GST Unregistered. GST cannot be calculated.",
      });
      return;
    }
    const validation = form.validate();
    if (validation.hasErrors) return;
    if (!hasBillablePaymentRequestCharge(form.values.charges)) {
      ToastNotification({
        type: "error",
        message: "Please enter at least one charge before calculating GST.",
      });
      return;
    }
    {
      const currencyRows = (currencyData as CurrencyMasterItem[]) ?? [];
      const resolveCode = (charge: ChargeItem) =>
        resolveCurrencyCode(charge, currencyRows);

      const { errors: currencyErrors, toast: currencyToast } =
        collectBillableChargeCurrencyErrors(form.values.charges, resolveCode);
      if (currencyToast) {
        applyChargeFieldErrors(setChargeErrors, currencyErrors);
        ToastNotification({ type: "error", message: currencyToast });
        return;
      }

      const { errors: roeErrors, toast: roeToast } =
        collectBillableChargeRoeErrors(
          form.values.charges,
          resolveCode,
          validateRoeToast,
          validateRoeField,
        );
      if (roeToast) {
        applyChargeFieldErrors(setChargeErrors, roeErrors);
        ToastNotification({ type: "error", message: roeToast });
        return;
      }

      const incompleteErrors = collectBillableChargeCompletenessErrors(
        form.values.charges,
      );
      if (Object.keys(incompleteErrors).length > 0) {
        applyChargeFieldErrors(setChargeErrors, incompleteErrors);
        ToastNotification({
          type: "error",
          message:
            "Please ensure Local Amount is filled for all charge rows before calculating GST.",
        });
        return;
      }
    }
    setIsSubmitting(true);
    try {
      const values = form.values;
      const formatDate = (d: Date | null) => {
        if (!d) return null;
        const day = String(d.getDate()).padStart(2, "0");
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const year = d.getFullYear();
        return `${year}-${month}-${day}`;
      };

      const currencyList = currencyData as Array<{
        id?: number;
        currency_code?: string;
        code?: string;
      }>;
      const mainCurrencyId = currencyList?.find(
        (item) =>
          (item.currency_code ?? item.code ?? "")
            .toString()
            .trim()
            .toUpperCase() ===
          (values.currency ?? "").toString().trim().toUpperCase(),
      )?.id;

      const stateIdNum = values.state_code_1
        ? Number(values.state_code_1)
        : undefined;

      const payload: Record<string, unknown> = {
        ...(isUpdate ? { id: saveResponse?.id ?? Number(requestId) } : {}),
        job_reference: resolvePaymentRequestJobReference({
          locationState: location.state,
          savedJobReference: values.job_reference_1,
          useSavedReference: isUpdate,
        }),
        crj_number: values.payment_crj_did ?? "",
        approved_by: values.approved_by_1 ?? "",
        approved_date: formatDate(values.approved_date),
        ...resolvePaymentRequestGstPayloadValues(values, branchLocationGstNo),
        date: formatDate(values.date),
        payment_type: values.payment_type ?? "",
        vouchar_type: values.voucher_type ?? "",
        CINV: values.cinv ?? false,
        proforma_inv_no: values.proforma_invoice_no_1 ?? "",
        proforma_inv_date: formatDate(values.proforma_invoice_date),
        actual_inv_no: values.actual_invoice_no ?? "",
        actual_inv_date: formatDate(values.actual_invoice_date),
        ...paymentRequestPartyCodePayload(values.account_code),
        amount: formatPaymentRequestPayloadAmount(values.amount) ?? null,
        crj_date: formatDate(values.crj_date),
        paid_to_type: values.paid_to_type ?? "",
        paid_to: values.paid_to ?? "",
        not_over: values.not_over ?? "",
        tds_section_code: values.tds_section_code ?? "",
        account_note: values.accountant_note ?? "",
        note: values.note ?? "",
        rejected_note: values.rejected_note || null,
        on_hold_note: values.on_hold_note || null,
        ...(values.approved ? { status: values.approved } : {}),
        charges_data: values.charges.map(mapPaymentRequestChargeToPayload),
      };
      if (mainCurrencyId != null && !Number.isNaN(mainCurrencyId)) {
        payload.currency_id = mainCurrencyId;
      }
      if (stateIdNum != null && !Number.isNaN(stateIdNum)) {
        payload.state_id = stateIdNum;
      }

      let rawResponse: any = null;
      if (isUpdate) {
        const updateId = saveResponse?.id ?? Number(requestId);
        rawResponse = await apiCallProtected.put(
          `${(URL as any).paymentRequest}${updateId}/`,
          buildPaymentRequestFormData(
            payload as Record<string, unknown>,
            supportingDocuments,
          ),
          {
            headers: {
              ...FORM_DATA_HEADERS,
              ...API_HEADER.headers,
            },
          },
        );
      } else {
        rawResponse = await apiCallProtected.post(
          (URL as any).paymentRequest,
          buildPaymentRequestFormData(
            payload as Record<string, unknown>,
            supportingDocuments,
          ),
          {
            headers: {
              ...FORM_DATA_HEADERS,
              ...API_HEADER.headers,
            },
          },
        );
      }

      const saveData: PaymentRequestFromApi =
        rawResponse?.data?.data ?? rawResponse?.data ?? rawResponse;
      const paymentRequestId =
        saveData?.id != null ? Number(saveData.id) : undefined;
      if (!paymentRequestId || Number.isNaN(paymentRequestId)) {
        throw new Error("Payment request id not found in response.");
      }

      setSaveResponse({
        id: paymentRequestId,
        request_no: saveData.request_no ?? saveResponse?.request_no ?? "",
        status: saveData.status ?? saveResponse?.status,
      });
      if (saveData.request_no) {
        form.setFieldValue("request_no", saveData.request_no);
      }

      const gstBreakupResponse = parsePaymentRequestGstBreakupResponse(
        await postAPICall(
          URL.invoiceCalculateGstBreakup,
          { payment_request_id: paymentRequestId },
          API_HEADER,
        ),
      );

      const sacWiseTotals = Array.isArray(gstBreakupResponse?.sac_wise_totals)
        ? gstBreakupResponse.sac_wise_totals
        : [];
      // Always strip prior GST ChargeMaster rows, re-enrich ops, then re-append
      // (empty totals → clear old GST rows), matching CRJ recalculate behavior.
      const chargesWithoutTax = form.values.charges.filter(
        (c) => !isChargeTaxRow(c),
      );
      const stateForEnrich = Number(values.state_code_1);
      const enrichedOps = await enrichPrqChargesWithSameRowGst(
        chargesWithoutTax,
        Number.isFinite(stateForEnrich) && stateForEnrich > 0
          ? stateForEnrich
          : null,
      );
      // SI parity: fall back to first enriched-ops Job Id when breakup omits it
      // (same as CRJ defaultTaxShipmentNo from enriched charges).
      const defaultTaxJobNo =
        enrichedOps
          .map((c) => String(c.job_no ?? "").trim())
          .find((s) => s.length > 0) ?? "";
      // Skip zero-value GST rows — do not append 0% / 0.00 tax lines.
      const gstCharges: ChargeItem[] = sacWiseTotals
        .filter((item) => {
          const name = String(item.charge_name ?? "")
            .trim()
            .toUpperCase();
          const rate = Number(item.rate ?? 0);
          const amount = Math.abs(Number(item.total_amount ?? 0));
          if (amount === 0) return false;
          if (
            (name === "IGST" || name === "CGST" || name === "SGST") &&
            rate <= 0
          )
            return false;
          return true;
        })
        .map((item) => {
          const totalAmountRaw = item.total_amount;
          const totalAmount =
            totalAmountRaw !== undefined &&
            totalAmountRaw !== null &&
            String(totalAmountRaw).trim() !== ""
              ? Number(totalAmountRaw)
              : null;
          const gstAmount = clampGstMoneyAmount(totalAmount);
          const roeRaw = item.roe;
          const roeValue =
            roeRaw !== undefined &&
            roeRaw !== null &&
            String(roeRaw).trim() !== ""
              ? Number(roeRaw)
              : 1;
          const currencyCode = String(item.currency_code ?? "").trim();
          const currencyId =
            item.currency_id !== undefined && item.currency_id !== null
              ? String(item.currency_id)
              : "";
          // Breakup job_id / shipment_no first; else first ops Job Id (CRJ shipment fill).
          const breakupJob = String(
            item.job_id ?? item.shipment_no ?? "",
          ).trim();
          return {
            ...emptyCharge(),
            charge_id:
              item.charge_id !== undefined && item.charge_id !== null
                ? Number(item.charge_id)
                : null,
            charge_code: String(item.charge_code ?? ""),
            charge_name: String(item.charge_name ?? ""),
            // CRJ fills GL/SL/narration from breakup onto GST ChargeMaster rows.
            account_code: String(item.account_code ?? ""),
            account_name: String(item.account_name ?? ""),
            subledger_code: String(item.subledger_code ?? ""),
            narration: String(item.narration ?? ""),
            job_no: breakupJob || defaultTaxJobNo,
            cn_r: String(item.Dr_Cr ?? ""),
            Dr_Cr: normalizeChargeDrCr(item.Dr_Cr),
            currency: currencyCode,
            currency_id: currencyId,
            roe: roeValue,
            amount: gstAmount,
            amount_in_local:
              gstAmount != null
                ? clampGstMoneyAmount(gstAmount * roeValue)
                : null,
            is_tax: item.is_tax === true,
            is_tax_row: true,
          };
        });

      // When breakup is IGST-only, write same-row IGST and clear leftover CGST/SGST.
      const gstKinds = new Set(
        gstCharges
          .map((r) => resolvePrqGstKind(r.charge_name))
          .filter((k): k is ChargeGstKind => k != null),
      );
      const breakupIsIgstOnly =
        gstKinds.has("IGST") && !gstKinds.has("CGST") && !gstKinds.has("SGST");
      const igstRateBySac = new Map<string, number>();
      let fallbackIgstRate = 0;
      for (const t of sacWiseTotals) {
        const kind = resolvePrqGstKind(t.charge_name);
        if (kind !== "IGST") continue;
        const rate = Number(t.rate ?? 0);
        if (rate <= 0) continue;
        const sac = String(t.sac_code ?? "").trim();
        if (sac && !igstRateBySac.has(sac)) igstRateBySac.set(sac, rate);
        if (fallbackIgstRate <= 0) fallbackIgstRate = rate;
      }
      const opsForMerge = breakupIsIgstOnly
        ? enrichedOps.map((row) => {
            if (isChargeTaxRow(row) || isChargeTdsRow(row)) return row;
            const sac = String(row.tax_code ?? "").trim();
            if (!sac) {
              return { ...row, ...PRQ_EMPTY_SAME_ROW_GST };
            }
            const local = clampAmount(row.amount_in_local ?? 0) ?? 0;
            let igstRate = Number(row.igst_rate) || 0;
            if (igstRate <= 0) {
              igstRate =
                (Number(row.cgst_rate) || 0) + (Number(row.sgst_rate) || 0);
            }
            if (igstRate <= 0) {
              igstRate = igstRateBySac.get(sac) ?? fallbackIgstRate;
            }
            return {
              ...row,
              ...computePrqSameRowGstAmounts(local, {
                igst: igstRate,
                cgst: 0,
                sgst: 0,
                same_state: false,
              }),
            };
          })
        : enrichedOps;

      const nextCharges = [...opsForMerge, ...gstCharges];
      form.setFieldValue("charges", nextCharges);
      setGstApplied(true);

      // Persist GST rows + same-row GST so Approval → CRJ gets complete charges.
      const persistPayload: Record<string, unknown> = {
        ...payload,
        id: paymentRequestId,
        charges_data: nextCharges.map(mapPaymentRequestChargeToPayload),
      };
      const persistRaw = await apiCallProtected.put(
        `${(URL as any).paymentRequest}${paymentRequestId}/`,
        buildPaymentRequestFormData(persistPayload, supportingDocuments),
        {
          headers: {
            ...FORM_DATA_HEADERS,
            ...API_HEADER.headers,
          },
        },
      );
      const persistData: PaymentRequestFromApi =
        (persistRaw as { data?: { data?: PaymentRequestFromApi } })?.data
          ?.data ??
        (persistRaw as { data?: PaymentRequestFromApi })?.data ??
        (persistRaw as PaymentRequestFromApi);
      if (Array.isArray(persistData?.charges) && persistData.charges.length) {
        const mapped = persistData.charges.map(mapApiChargeToChargeItem);
        form.setFieldValue("charges", mapped);
        setGstApplied(chargesHaveManualGstApplied(mapped));
      }

      setGstBreakup(gstBreakupResponse);

      ToastNotification({
        message: "GST calculated successfully",
        type: "success",
      });
    } catch (error: unknown) {
      ToastNotification({
        message:
          (error as { message?: string })?.message ?? "Failed to calculate GST",
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCalculateTds = async () => {
    if (isAgentPaidTo || formFieldsReadOnly) return;
    const validation = form.validate();
    if (validation.hasErrors) return;
    if (!hasBillablePaymentRequestCharge(form.values.charges)) {
      ToastNotification({
        type: "error",
        message: "Please enter at least one charge before calculating TDS.",
      });
      return;
    }
    {
      const currencyRows = (currencyData as CurrencyMasterItem[]) ?? [];
      const resolveCode = (charge: ChargeItem) =>
        resolveCurrencyCode(charge, currencyRows);

      const { errors: currencyErrors, toast: currencyToast } =
        collectBillableChargeCurrencyErrors(form.values.charges, resolveCode);
      if (currencyToast) {
        applyChargeFieldErrors(setChargeErrors, currencyErrors);
        ToastNotification({ type: "error", message: currencyToast });
        return;
      }

      const { errors: roeErrors, toast: roeToast } =
        collectBillableChargeRoeErrors(
          form.values.charges,
          resolveCode,
          validateRoeToast,
          validateRoeField,
        );
      if (roeToast) {
        applyChargeFieldErrors(setChargeErrors, roeErrors);
        ToastNotification({ type: "error", message: roeToast });
        return;
      }

      const incompleteTdsChargeErrors = collectBillableChargeCompletenessErrors(
        form.values.charges,
      );
      if (Object.keys(incompleteTdsChargeErrors).length > 0) {
        applyChargeFieldErrors(setChargeErrors, incompleteTdsChargeErrors);
        ToastNotification({
          type: "error",
          message:
            "Please ensure Local Amount is filled for all charge rows before calculating TDS.",
        });
        return;
      }
    }
    setIsSubmitting(true);
    try {
      const values = form.values;
      const formatDate = (d: Date | null) => {
        if (!d) return null;
        const day = String(d.getDate()).padStart(2, "0");
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const year = d.getFullYear();
        return `${year}-${month}-${day}`;
      };

      const currencyList = currencyData as Array<{
        id?: number;
        currency_code?: string;
        code?: string;
      }>;
      const mainCurrencyId = currencyList?.find(
        (item) =>
          (item.currency_code ?? item.code ?? "")
            .toString()
            .trim()
            .toUpperCase() ===
          (values.currency ?? "").toString().trim().toUpperCase(),
      )?.id;

      const stateIdNum = values.state_code_1
        ? Number(values.state_code_1)
        : undefined;

      const payload: Record<string, unknown> = {
        ...(isUpdate ? { id: saveResponse?.id ?? Number(requestId) } : {}),
        job_reference: resolvePaymentRequestJobReference({
          locationState: location.state,
          savedJobReference: values.job_reference_1,
          useSavedReference: isUpdate,
        }),
        crj_number: values.payment_crj_did ?? "",
        approved_by: values.approved_by_1 ?? "",
        approved_date: formatDate(values.approved_date),
        ...resolvePaymentRequestGstPayloadValues(values, branchLocationGstNo),
        date: formatDate(values.date),
        payment_type: values.payment_type ?? "",
        vouchar_type: values.voucher_type ?? "",
        CINV: values.cinv ?? false,
        proforma_inv_no: values.proforma_invoice_no_1 ?? "",
        proforma_inv_date: formatDate(values.proforma_invoice_date),
        actual_inv_no: values.actual_invoice_no ?? "",
        actual_inv_date: formatDate(values.actual_invoice_date),
        ...paymentRequestPartyCodePayload(values.account_code),
        amount: formatPaymentRequestPayloadAmount(values.amount) ?? null,
        crj_date: formatDate(values.crj_date),
        paid_to_type: values.paid_to_type ?? "",
        paid_to: values.paid_to ?? "",
        not_over: values.not_over ?? "",
        tds_section_code: values.tds_section_code ?? "",
        account_note: values.accountant_note ?? "",
        note: values.note ?? "",
        rejected_note: values.rejected_note || null,
        on_hold_note: values.on_hold_note || null,
        ...(values.approved ? { status: values.approved } : {}),
        charges_data: values.charges.map(mapPaymentRequestChargeToPayload),
      };
      if (mainCurrencyId != null && !Number.isNaN(mainCurrencyId)) {
        payload.currency_id = mainCurrencyId;
      }
      if (stateIdNum != null && !Number.isNaN(stateIdNum)) {
        payload.state_id = stateIdNum;
      }

      let rawResponse: unknown = null;
      if (isUpdate) {
        const updateId = saveResponse?.id ?? Number(requestId);
        rawResponse = await apiCallProtected.put(
          `${(URL as any).paymentRequest}${updateId}/`,
          buildPaymentRequestFormData(
            payload as Record<string, unknown>,
            supportingDocuments,
          ),
          {
            headers: {
              ...FORM_DATA_HEADERS,
              ...API_HEADER.headers,
            },
          },
        );
      } else {
        rawResponse = await apiCallProtected.post(
          (URL as any).paymentRequest,
          buildPaymentRequestFormData(
            payload as Record<string, unknown>,
            supportingDocuments,
          ),
          {
            headers: {
              ...FORM_DATA_HEADERS,
              ...API_HEADER.headers,
            },
          },
        );
      }

      const saveData: PaymentRequestFromApi =
        (rawResponse as { data?: { data?: PaymentRequestFromApi } })?.data
          ?.data ??
        (rawResponse as { data?: PaymentRequestFromApi })?.data ??
        (rawResponse as PaymentRequestFromApi);
      const paymentRequestId =
        saveData?.id != null ? Number(saveData.id) : undefined;
      if (!paymentRequestId || Number.isNaN(paymentRequestId)) {
        throw new Error("Payment request id not found in response.");
      }

      setSaveResponse({
        id: paymentRequestId,
        request_no: saveData.request_no ?? saveResponse?.request_no ?? "",
        status: saveData.status ?? saveResponse?.status,
      });

      const res = await postAPICall(
        URL.tdsCalculation,
        { payment_request_id: paymentRequestId },
        API_HEADER,
      );

      const data = unwrapApiStatusBody(res) as Record<string, unknown>;
      const failureMessage = getApiFailureMessage(
        res,
        "TDS calculation failed.",
      );
      if (failureMessage) {
        ToastNotification({
          type: "error",
          message: failureMessage,
        });
        return;
      }

      const rows =
        (data.data as Array<Record<string, unknown>> | undefined) ?? [];

      if (!Array.isArray(rows) || rows.length === 0) {
        ToastNotification({
          type: "error",
          message: "No TDS rows returned from calculation.",
        });
        return;
      }

      const existing = form.values.charges;
      const tdsCharges: ChargeItem[] = rows
        .map((item): ChargeItem | null => {
          const amountRaw = item.amount;
          if (
            amountRaw === undefined ||
            amountRaw === null ||
            String(amountRaw).trim() === ""
          ) {
            return null;
          }
          const amount = Number(amountRaw);
          if (!Number.isFinite(amount)) return null;
          const roeRaw = item.roe;
          const roeValue =
            roeRaw !== undefined &&
            roeRaw !== null &&
            String(roeRaw).trim() !== ""
              ? Number(roeRaw)
              : 1;
          const currencyId =
            item.currency_id !== undefined && item.currency_id !== null
              ? String(item.currency_id)
              : "";
          const currencyCode =
            String(item.currency_code ?? "").trim() ||
            (currencyList?.find((c) => String(c.id ?? "") === currencyId)
              ?.currency_code ??
              currencyList?.find((c) => String(c.id ?? "") === currencyId)
                ?.code ??
              "");
          const drCr = String(
            (item.Dr_cr as unknown) ??
              (item.Dr_Cr as unknown) ??
              (item.dr_cr as unknown) ??
              (item.cr_dr as unknown) ??
              "",
          );
          const roe = Number.isFinite(roeValue) ? roeValue : 1;
          return {
            ...emptyCharge(),
            charge_id:
              item.charge_id !== undefined && item.charge_id !== null
                ? Number(item.charge_id)
                : null,
            charge_name: String(item.charge_name ?? ""),
            account_id:
              item.account_id !== undefined && item.account_id !== null
                ? Number(item.account_id)
                : null,
            account_code: String(item.account_code ?? ""),
            account_name: String(item.account_name ?? ""),
            subledger_code: String(item.subledger_code ?? ""),
            narration: String(item.narration ?? ""),
            job_no: String(item.job_id ?? item.job_no ?? ""),
            cn_r: drCr,
            Dr_Cr: normalizeChargeDrCr(drCr),
            currency: String(currencyCode),
            currency_id: currencyId,
            roe,
            amount: clampAmount(amount),
            amount_in_local: clampAmount(amount * roe),
            is_tds_row: true,
          };
        })
        .filter((x): x is ChargeItem => x !== null);

      // Replace TDS rows (GST Calculate pattern) — never append duplicates.
      const withoutTds = existing.filter((c) => !isChargeTdsRow(c));
      const nextCharges = [...withoutTds, ...tdsCharges];
      form.setFieldValue("charges", nextCharges);

      // Persist replaced TDS rows so Approval → CRJ gets complete charges.
      const persistPayload: Record<string, unknown> = {
        ...payload,
        id: paymentRequestId,
        charges_data: nextCharges.map(mapPaymentRequestChargeToPayload),
      };
      const persistRaw = await apiCallProtected.put(
        `${(URL as any).paymentRequest}${paymentRequestId}/`,
        buildPaymentRequestFormData(persistPayload, supportingDocuments),
        {
          headers: {
            ...FORM_DATA_HEADERS,
            ...API_HEADER.headers,
          },
        },
      );
      const persistData: PaymentRequestFromApi =
        (persistRaw as { data?: { data?: PaymentRequestFromApi } })?.data
          ?.data ??
        (persistRaw as { data?: PaymentRequestFromApi })?.data ??
        (persistRaw as PaymentRequestFromApi);
      if (Array.isArray(persistData?.charges) && persistData.charges.length) {
        form.setFieldValue(
          "charges",
          persistData.charges.map(mapApiChargeToChargeItem),
        );
      }

      ToastNotification({
        message: "TDS calculated successfully",
        type: "success",
      });
    } catch (error: unknown) {
      ToastNotification({
        type: "error",
        message: getServerErrorMessage(error, "TDS calculation failed."),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (values: PaymentRequestFormData) => {
    const isApproveAction = shouldApproveRef.current;
    const isRejectAction = shouldRejectRef.current;
    shouldApproveRef.current = false;
    shouldRejectRef.current = false;

    // Charge selected without Job Id → infield error (create/edit).
    // GST/TDS rows do not need Job Id (SI: GST breakup rows skip shipment).
    const missingJobErrors: Record<number, Record<string, string>> = {};
    (values.charges ?? []).forEach((c, index) => {
      if (isChargeTdsRow(c) || isChargeTaxRow(c)) return;
      if (c.charge_id != null && String(c.job_no ?? "").trim() === "") {
        missingJobErrors[index] = {
          ...(missingJobErrors[index] ?? {}),
          job_no: "Job Id is required",
        };
      }
    });
    if (Object.keys(missingJobErrors).length > 0) {
      setChargeErrors((prev) => {
        const next = { ...prev };
        Object.entries(missingJobErrors).forEach(([idx, errs]) => {
          const i = Number(idx);
          next[i] = { ...(next[i] ?? {}), ...errs };
        });
        return next;
      });
      ToastNotification({
        type: "error",
        message: "Please select Job Id for charge rows before saving.",
      });
      return;
    }

    // Required order: currency → ROE → Local Amount
    if (!isRejectAction) {
      const currencyRows = (currencyData as CurrencyMasterItem[]) ?? [];
      const resolveCode = (charge: ChargeItem) =>
        resolveCurrencyCode(charge, currencyRows);

      const { errors: currencyErrors, toast: currencyToast } =
        collectBillableChargeCurrencyErrors(values.charges, resolveCode);
      if (currencyToast) {
        applyChargeFieldErrors(setChargeErrors, currencyErrors);
        ToastNotification({ type: "error", message: currencyToast });
        return;
      }

      const { errors: nextRoeErrors, toast: chargeRoeToast } =
        collectBillableChargeRoeErrors(
          values.charges,
          resolveCode,
          validateRoeToast,
          validateRoeField,
        );
      if (chargeRoeToast) {
        applyChargeFieldErrors(setChargeErrors, nextRoeErrors);
        ToastNotification({ type: "error", message: chargeRoeToast });
        return;
      }

      const incompleteErrors = collectBillableChargeCompletenessErrors(
        values.charges,
      );
      if (Object.keys(incompleteErrors).length > 0) {
        applyChargeFieldErrors(setChargeErrors, incompleteErrors);
        ToastNotification({
          type: "error",
          message:
            "Please ensure Local Amount is filled for all charge rows before saving.",
        });
        return;
      }
    }

    if (!isRejectAction && !hasBillablePaymentRequestCharge(values.charges)) {
      ToastNotification({
        type: "error",
        message: "Please enter at least one charge before saving.",
      });
      return;
    }

    if (
      !isRejectAction &&
      !hasUploadedSupportingDocument(supportingDocuments)
    ) {
      ToastNotification({
        type: "error",
        message:
          "Please attach at least one supporting document before saving.",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const formatDate = (d: Date | null) => {
        if (!d) return null;
        const day = String(d.getDate()).padStart(2, "0");
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const year = d.getFullYear();
        return `${year}-${month}-${day}`;
      };

      // Resolve billing currency code → numeric id
      const currencyList = currencyData as Array<{
        id?: number;
        currency_code?: string;
        code?: string;
      }>;
      const mainCurrencyId = currencyList?.find(
        (item) =>
          (item.currency_code ?? item.code ?? "")
            .toString()
            .trim()
            .toUpperCase() ===
          (values.currency ?? "").toString().trim().toUpperCase(),
      )?.id;

      const stateIdNum = values.state_code_1
        ? Number(values.state_code_1)
        : undefined;

      const payload: Record<string, unknown> = {
        ...(isUpdate ? { id: saveResponse?.id ?? Number(requestId) } : {}),
        job_reference: resolvePaymentRequestJobReference({
          locationState: location.state,
          savedJobReference: values.job_reference_1,
          useSavedReference: isUpdate,
        }),
        crj_number: values.payment_crj_did ?? "",
        approved_by: values.approved_by_1 ?? "",
        approved_date: formatDate(values.approved_date),
        ...resolvePaymentRequestGstPayloadValues(values, branchLocationGstNo),
        date: formatDate(values.date),
        payment_type: values.payment_type ?? "",
        vouchar_type: values.voucher_type ?? "",
        CINV: values.cinv ?? false,
        proforma_inv_no: values.proforma_invoice_no_1 ?? "",
        proforma_inv_date: formatDate(values.proforma_invoice_date),
        actual_inv_no: values.actual_invoice_no ?? "",
        actual_inv_date: formatDate(values.actual_invoice_date),
        ...paymentRequestPartyCodePayload(values.account_code),
        amount: formatPaymentRequestPayloadAmount(values.amount) ?? null,
        crj_date: formatDate(values.crj_date),
        paid_to_type: values.paid_to_type ?? "",
        paid_to: values.paid_to ?? "",
        not_over: values.not_over ?? "",
        tds_section_code: values.tds_section_code ?? "",
        account_note: values.accountant_note ?? "",
        note: values.note ?? "",
        rejected_note: values.rejected_note || null,
        on_hold_note: values.on_hold_note || null,
        // status: isApproveAction ? "Approved" : (values.approved || ""),
        charges_data: values.charges.map(mapPaymentRequestChargeToPayload),
      };

      if (isApproveAction) {
        payload.status = "Approved";
      } else if (isRejectAction) {
        payload.status = "Rejected";
      } else if (values.approved) {
        payload.status = values.approved;
      }
      if (mainCurrencyId != null && !Number.isNaN(mainCurrencyId)) {
        payload.currency_id = mainCurrencyId;
      }
      if (stateIdNum != null && !Number.isNaN(stateIdNum)) {
        payload.state_id = stateIdNum;
      }

      if (isUpdate) {
        // PUT — update existing record (stays on same page)
        const updateId = saveResponse?.id ?? Number(requestId);
        const rawPut = (await apiCallProtected.put(
          `${(URL as any).paymentRequest}${updateId}/`,
          buildPaymentRequestFormData(
            payload as Record<string, unknown>,
            supportingDocuments,
          ),
          {
            headers: {
              ...FORM_DATA_HEADERS,
              ...API_HEADER.headers,
            },
          },
        )) as any;

        const putFailureMessage = getApiFailureMessage(
          rawPut,
          "Failed to save payment request",
        );
        if (putFailureMessage) {
          const shouldOfferOverride =
            isApproveAction &&
            (isApiOverrideResponse(rawPut) ||
              isCreditLimitOverrideMessage(putFailureMessage));
          if (shouldOfferOverride) {
            setOverrideModalMessage(putFailureMessage);
            openOverrideModal();
          } else {
            ToastNotification({
              message: putFailureMessage,
              type: "error",
            });
          }
          return;
        }

        if (rawPut) {
          // Handle wrapped response: { status, message, data: {...} } or unwrapped
          const d: PaymentRequestFromApi =
            rawPut?.data?.data ?? rawPut?.data ?? rawPut;

          setSaveResponse((prev) => ({
            ...prev,
            id: d.id ?? prev?.id,
            request_no: d.request_no ?? prev?.request_no ?? "",
            status: d.status ?? prev?.status,
          }));
          setAuditPatch((prev) => appendEditPageAuditPatch(prev, d));

          if (d.request_no) {
            form.setFieldValue("request_no", d.request_no);
          }
          setSupportingDocuments(
            mapApiDocumentsToSupportingDocuments(
              (d as any).documents ?? (d as any).supporting_documents,
            ),
          );

          // Merge returned charge ids back into form
          const resCharges = d.charges;
          if (resCharges && Array.isArray(resCharges)) {
            form.setFieldValue(
              "charges",
              values.charges.map((c, i) => ({
                ...c,
                id: resCharges[i]?.id != null ? Number(resCharges[i].id) : c.id,
              })),
            );
          }
          setActualInvAlreadySet(
            Boolean(
              String(
                d.actual_inv_no ?? values.actual_invoice_no ?? "",
              ).trim() &&
              (normalizeDate(d.actual_inv_date) ?? values.actual_invoice_date),
            ),
          );
          ToastNotification({
            message: "Payment request updated successfully",
            type: "success",
          });
          if (isApproveAction || isRejectAction) {
            handlePaymentRequestBack();
          }
        }
      } else {
        // POST — create new record, then switch to edit mode in-place
        const rawResponse = (await apiCallProtected.post(
          (URL as any).paymentRequest,
          buildPaymentRequestFormData(
            payload as Record<string, unknown>,
            supportingDocuments,
          ),
          {
            headers: {
              ...FORM_DATA_HEADERS,
              ...API_HEADER.headers,
            },
          },
        )) as any;
        if (rawResponse) {
          // Handle wrapped response: { status, message, data: {...} } or unwrapped
          const d: PaymentRequestFromApi =
            rawResponse?.data?.data ?? rawResponse?.data ?? rawResponse;

          if (d && d.id) {
            setSaveResponse({
              id: d.id,
              request_no: d.request_no ?? "",
              status: d.status,
            });
            setAuditPatch((prev) => appendEditPageAuditPatch(prev, d));
            setPaymentRequestDataFromApi(d);
            setAccountNameDisplay(String(d.paid_to ?? "").trim() || null);
            setSupportingDocuments(
              mapApiDocumentsToSupportingDocuments(
                (d as any).documents ?? (d as any).supporting_documents,
              ),
            );

            // Populate the form with all saved values so the screen is in edit mode
            form.setValues({
              request_no: d.request_no ?? "",
              job_reference_1:
                String(d.job_reference ?? "").trim() ||
                resolvePaymentRequestJobReference({
                  locationState: location.state,
                  savedJobReference: values.job_reference_1,
                  useSavedReference: false,
                }),
              job_reference_2: form.values.job_reference_2,
              payment_crj_did: d.crj_number ?? "",
              date: normalizeDate(d.date) ?? values.date,
              rejected_request_no: form.values.rejected_request_no,
              proforma_invoice_no_1: d.proforma_inv_no ?? "",
              proforma_invoice_no_2: form.values.proforma_invoice_no_2,
              proforma_invoice_date: normalizeDate(d.proforma_inv_date),
              payment_type: normalizePaymentTypeValue(d.payment_type),
              voucher_type: d.vouchar_type ?? "",
              cinv: d.CINV ?? false,
              actual_invoice_no: d.actual_inv_no ?? "",
              actual_invoice_date: normalizeDate(d.actual_inv_date),
              account_id: d.account_id != null ? String(d.account_id) : "",
              account_code: String(d.subledger_code ?? d.account_code ?? ""),
              currency: d.currency_code ?? values.currency,
              amount: d.amount != null ? clampAmount(Number(d.amount)) : null,
              crj_date: normalizeDate(d.crj_date),
              paid_to_type: d.paid_to_type ?? "",
              not_over: d.not_over ?? "",
              paid_to: String(d.paid_to ?? ""),
              approved: d.status ?? "",
              state_code_1:
                d.state_id != null ? String(d.state_id) : values.state_code_1,
              state_code_2: form.values.state_code_2,
              approved_by_1: d.approved_by ?? "",
              approved_by_2: form.values.approved_by_2,
              tds_section_code: d.tds_section_code ?? "",
              approved_date: normalizeDate(d.approved_date),
              accountant_note: d.account_note ?? "",
              prepared_by_1: form.values.prepared_by_1,
              prepared_by_2: form.values.prepared_by_2,
              note: d.note ?? "",
              ...resolvePaymentRequestGstnFields(
                d.customer_gst_no,
                d.location_gst_no,
                branchLocationGstNo,
              ),
              rejected_note: d.rejected_note ?? "",
              on_hold_note: d.on_hold_note ?? "",
              charges:
                d.charges && d.charges.length > 0
                  ? d.charges.map(mapApiChargeToChargeItem)
                  : values.charges,
            });
            setActualInvAlreadySet(
              Boolean(
                String(d.actual_inv_no ?? "").trim() &&
                normalizeDate(d.actual_inv_date),
              ),
            );
          }

          ToastNotification({
            message: "Payment request saved successfully",
            type: "success",
          });
        }
      }
    } catch (error: unknown) {
      console.error("Error saving payment request:", error);
      const errorMessage = getServerErrorMessage(
        error,
        "Failed to save payment request",
      );
      const shouldOfferOverride =
        isApproveAction &&
        (isApiOverrideResponse(error) ||
          isCreditLimitOverrideMessage(errorMessage));
      if (shouldOfferOverride) {
        setOverrideModalMessage(errorMessage);
        openOverrideModal();
      } else {
        ToastNotification({
          message: errorMessage,
          type: "error",
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // ─── Populate form when opening edit/view URL ─────────────────────────────
  useEffect(() => {
    if (!isEditOrViewMode || !requestId || !paymentRequestDataFromApi) return;
    const d = paymentRequestDataFromApi;

    setSaveResponse({
      id: d.id,
      request_no: d.request_no ?? "",
      status: d.status,
    });
    const loadedActualNo = String(d.actual_inv_no ?? "").trim();
    const loadedActualDate = normalizeDate(d.actual_inv_date);
    setActualInvAlreadySet(Boolean(loadedActualNo && loadedActualDate));

    setAccountNameDisplay(String(d.paid_to ?? "").trim() || null);
    setSupportingDocuments(
      mapApiDocumentsToSupportingDocuments(
        (d as any).documents ?? (d as any).supporting_documents,
      ),
    );

    form.setValues({
      request_no: d.request_no ?? "",
      job_reference_1: d.job_reference ?? "",
      job_reference_2: "",
      payment_crj_did: d.crj_number ?? "",
      date: normalizeDate(d.date) ?? new Date(),
      rejected_request_no: "",
      proforma_invoice_no_1: d.proforma_inv_no ?? "",
      proforma_invoice_no_2: "",
      proforma_invoice_date: normalizeDate(d.proforma_inv_date),
      payment_type: normalizePaymentTypeValue(d.payment_type),
      voucher_type: d.vouchar_type ?? "",
      cinv: d.CINV ?? false,
      actual_invoice_no: d.actual_inv_no ?? "",
      actual_invoice_date: normalizeDate(d.actual_inv_date),
      account_id: d.account_id != null ? String(d.account_id) : "",
      account_code: String(d.subledger_code ?? d.account_code ?? ""),
      currency: d.currency_code ?? defaultBranchCurrency,
      amount: d.amount != null ? clampAmount(Number(d.amount)) : null,
      crj_date: normalizeDate(d.crj_date),
      paid_to_type: d.paid_to_type ?? "",
      not_over: d.not_over ?? "",
      paid_to: String(d.paid_to ?? ""),
      approved: d.status ?? "",
      state_code_1: d.state_id != null ? String(d.state_id) : "",
      state_code_2: "",
      approved_by_1: d.approved_by ?? "",
      approved_by_2: "",
      tds_section_code: d.tds_section_code ?? "",
      approved_date: normalizeDate(d.approved_date),
      accountant_note: d.account_note ?? "",
      prepared_by_1: "",
      prepared_by_2: "",
      note: d.note ?? "",
      ...resolvePaymentRequestGstnFields(
        d.customer_gst_no,
        d.location_gst_no,
        branchLocationGstNo,
      ),
      rejected_note: d.rejected_note ?? "",
      on_hold_note: d.on_hold_note ?? "",
      charges:
        d.charges && d.charges.length > 0
          ? d.charges.map(mapApiChargeToChargeItem)
          : [emptyCharge()],
    });
    const loadedCharges =
      d.charges && d.charges.length > 0
        ? d.charges.map(mapApiChargeToChargeItem)
        : [];
    setGstApplied(chargesHaveManualGstApplied(loadedCharges));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestId, isEditOrViewMode, paymentRequestDataFromApi]);

  // Edit/view: re-fetch party addresses so State / Vendor GSTN can be corrected
  // without overwriting the saved state and GSTN values.
  useEffect(() => {
    if (!isEditOrViewMode) {
      partyAddressFetchKeyRef.current = "";
      return;
    }

    const paidToType = String(form.values.paid_to_type ?? "").trim();
    const query =
      String(form.values.account_code ?? "").trim() ||
      String(form.values.account_id ?? "").trim();
    if (!paidToType || !query) return;

    const key = `${requestId}|${paidToType}|${query}`;
    if (partyAddressFetchKeyRef.current === key) return;
    partyAddressFetchKeyRef.current = key;

    void fetchPartyAddresses(query, false);
  }, [
    fetchPartyAddresses,
    form.values.account_code,
    form.values.account_id,
    form.values.paid_to_type,
    isEditOrViewMode,
    requestId,
  ]);

  const showAuditInfo =
    isEditOrViewMode || Boolean(saveResponse?.id) || Boolean(auditPatch);
  const paymentRequestAuditSource = useMemo(
    () =>
      mergeEditPageAuditSources(
        paymentRequestDataFromApi as Record<string, unknown> | null,
        saveResponse as Record<string, unknown> | null,
        auditPatch,
      ),
    [paymentRequestDataFromApi, saveResponse, auditPatch],
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <Box p="md" style={{ position: "relative" }}>
      {viewAllocationDocsUi}
      {/* Full-page loader overlay when saving or loading edit data */}
      {(isSubmitting || requestFetchLoading) && (
        <Box
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(255,255,255,0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
          }}
        >
          <Stack align="center" gap="md">
            <Loader size="lg" color="#105476" />
            <Text size="sm" c="#105476" fw={500}>
              {requestFetchLoading
                ? "Loading payment request..."
                : "Saving payment request..."}
            </Text>
          </Stack>
        </Box>
      )}

      <Stack gap="md">
        {/* ── Page header ── */}
        <Group justify="space-between" mb="xs" wrap="nowrap">
          <EditPageHeadingRow
            visible={showAuditInfo && Boolean(paymentRequestAuditSource)}
            auditSource={paymentRequestAuditSource}
            animateKey={
              (paymentRequestAuditSource as { id?: number })?.id ?? requestId
            }
            ariaLabel="Payment request audit info"
          >
            <Text size="xl" fw={600} c="#105476">
              Payment Request
            </Text>
          </EditPageHeadingRow>
          <Group gap="md" wrap="nowrap">
            {saveResponse && (
              <Group gap="sm" wrap="nowrap">
                {saveResponse.request_no && (
                  <Group gap="xs" wrap="nowrap" align="center">
                    <Text size="sm" fw={500} c="dimmed">
                      Request No
                    </Text>
                    <Badge
                      size="sm"
                      variant="light"
                      color="#105476"
                      styles={{ root: { textTransform: "none" } }}
                    >
                      {saveResponse.request_no}
                    </Badge>
                  </Group>
                )}
                {saveResponse.status && (
                  <Group gap="xs" wrap="nowrap">
                    <Text size="sm" fw={500} c="dimmed">
                      Status:
                    </Text>
                    <Badge
                      size="sm"
                      variant="light"
                      color={
                        saveResponse.status?.toUpperCase() === "POSTED"
                          ? "green"
                          : saveResponse.status?.toUpperCase() === "APPROVED"
                            ? "orange"
                            : saveResponse.status?.toUpperCase() === "REJECTED"
                              ? "red"
                              : "gray"
                      }
                      styles={{ root: { textTransform: "none" } }}
                    >
                      {saveResponse.status?.toUpperCase()}
                    </Badge>
                  </Group>
                )}
              </Group>
            )}
            <Button
              variant="outline"
              color="#105476"
              leftSection={<IconArrowLeft size={16} />}
              onClick={handlePaymentRequestBack}
            >
              Back
            </Button>
            <Menu shadow="md" width={220} position="bottom-end">
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="#105476"
                  size="lg"
                  styles={{
                    root: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      border: "1px solid #E9ECEF",
                      borderRadius: "8px",
                      "&:hover": {
                        backgroundColor: "#F8F9FA",
                      },
                    },
                  }}
                >
                  <IconDotsVertical size={18} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown
                styles={{
                  dropdown: {
                    border: "1px solid #E9ECEF",
                    borderRadius: "8px",
                    padding: "8px",
                    boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
                  },
                }}
              >
                <Menu.Item
                  disabled={formFieldsReadOnly}
                  leftSection={
                    <Box
                      style={{
                        backgroundColor: "#E7F5FF",
                        borderRadius: "6px",
                        padding: "6px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconFileInvoice size={16} color="#105476" />
                    </Box>
                  }
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      marginBottom: "4px",
                      "&:hover": {
                        backgroundColor: "#F8F9FA",
                      },
                    },
                    itemLabel: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#424242",
                    },
                  }}
                >
                  Get OBL Charges
                </Menu.Item>
                <Menu.Item
                  disabled={formFieldsReadOnly}
                  leftSection={
                    <Box
                      style={{
                        backgroundColor: "#E7F5FF",
                        borderRadius: "6px",
                        padding: "6px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconFileInvoice size={16} color="#105476" />
                    </Box>
                  }
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      marginBottom: "4px",
                      "&:hover": {
                        backgroundColor: "#F8F9FA",
                      },
                    },
                    itemLabel: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#424242",
                    },
                  }}
                >
                  Get Carrier Rate
                </Menu.Item>
                <Menu.Item
                  disabled={formFieldsReadOnly}
                  leftSection={
                    <Box
                      style={{
                        backgroundColor: "#E7F5FF",
                        borderRadius: "6px",
                        padding: "6px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconFileInvoice size={16} color="#105476" />
                    </Box>
                  }
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      marginBottom: "4px",
                      "&:hover": {
                        backgroundColor: "#F8F9FA",
                      },
                    },
                    itemLabel: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#424242",
                    },
                  }}
                >
                  Get Default Cost
                </Menu.Item>
                <Menu.Item
                  disabled={formFieldsReadOnly}
                  leftSection={
                    <Box
                      style={{
                        backgroundColor: "#E7F5FF",
                        borderRadius: "6px",
                        padding: "6px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconFileInvoice size={16} color="#105476" />
                    </Box>
                  }
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      marginBottom: "4px",
                      "&:hover": {
                        backgroundColor: "#F8F9FA",
                      },
                    },
                    itemLabel: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#424242",
                    },
                  }}
                >
                  Get Cost From Tariff
                </Menu.Item>
                <Menu.Item
                  disabled={formFieldsReadOnly}
                  leftSection={
                    <Box
                      style={{
                        backgroundColor: "#E7F5FF",
                        borderRadius: "6px",
                        padding: "6px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconFileInvoice size={16} color="#105476" />
                    </Box>
                  }
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      "&:hover": {
                        backgroundColor: "#F8F9FA",
                      },
                    },
                    itemLabel: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#424242",
                    },
                  }}
                >
                  Get Provisional Cost
                </Menu.Item>
                <Menu.Item
                  leftSection={
                    <Box
                      style={{
                        backgroundColor: "#E7F5FF",
                        borderRadius: "6px",
                        padding: "6px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <IconListDetails size={16} color="#105476" />
                    </Box>
                  }
                  disabled={!String(saveResponse?.request_no ?? "").trim()}
                  onClick={() =>
                    void openViewAllocationDocs(
                      String(saveResponse?.request_no ?? ""),
                    )
                  }
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      "&:hover": {
                        backgroundColor: "#F8F9FA",
                      },
                    },
                    itemLabel: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#424242",
                    },
                  }}
                >
                  View Allocation Docs
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>

        {/* ── Form ── */}
        <Box
          component="form"
          onSubmit={
            formFieldsReadOnly
              ? (e) => e.preventDefault()
              : form.onSubmit(handleSubmit)
          }
          style={
            isReadOnly
              ? {
                  opacity: 0.92,
                  backgroundColor: "#f5f5f5",
                  borderRadius: 8,
                  padding: 16,
                }
              : undefined
          }
        >
          <Grid columns={12} gutter="md">
            {/* ── Row 1 (3+3+3+3): Date | Payment Type | Voucher Type | CINV ── */}
            <Grid.Col span={2}>
              <SingleDateInput
                label="Date"
                placeholder="Select date"
                value={normalizeDate(form.values.date)}
                onChange={(date) => form.setFieldValue("date", date)}
                withAsterisk
                readOnly={formFieldsReadOnly}
                error={
                  form.errors.date
                    ? typeof form.errors.date === "string"
                      ? form.errors.date
                      : String(form.errors.date)
                    : undefined
                }
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <Dropdown
                label="Payment Type"
                placeholder="Select payment type"
                data={PAYMENT_TYPE_OPTIONS}
                value={form.values.payment_type || null}
                onChange={(value) =>
                  form.setFieldValue("payment_type", value ?? "")
                }
                withAsterisk
                readOnly={formFieldsReadOnly}
                error={form.errors.payment_type}
                styles={inputStyles}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <Dropdown
                label="Voucher Type"
                placeholder="Select voucher type"
                data={VOUCHER_TYPE_OPTIONS}
                value={form.values.voucher_type || null}
                onChange={(value) =>
                  form.setFieldValue("voucher_type", value ?? "")
                }
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <TextInput
                label="Proforma Invoice No."
                placeholder="Enter proforma invoice no"
                value={form.values.proforma_invoice_no_1}
                onChange={(e) =>
                  form.setFieldValue("proforma_invoice_no_1", e.target.value)
                }
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <SingleDateInput
                label="Proforma Invoice Date"
                placeholder="Select date"
                value={normalizeDate(form.values.proforma_invoice_date)}
                onChange={(date) =>
                  form.setFieldValue("proforma_invoice_date", date)
                }
                readOnly={formFieldsReadOnly}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <TextInput
                label="Actual Invoice No."
                placeholder="Enter actual invoice no"
                value={form.values.actual_invoice_no}
                onChange={(e) =>
                  form.setFieldValue("actual_invoice_no", e.target.value)
                }
                readOnly={actualInvFieldReadOnly}
                styles={canEditActualInvAfterApproved ? inputStyles : undefined}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <SingleDateInput
                label="Actual Invoice Date"
                placeholder="Select date"
                value={normalizeDate(form.values.actual_invoice_date)}
                onChange={(date) =>
                  form.setFieldValue("actual_invoice_date", date)
                }
                readOnly={actualInvFieldReadOnly}
                styles={canEditActualInvAfterApproved ? inputStyles : undefined}
              />
            </Grid.Col>
            {/* ── Row 2 (6+6): Proforma Invoice No | Actual Invoice No ── */}
            {/* <Grid.Col span={6}>
              <TextInput
                label="Proforma Invoice No"
                placeholder="Enter proforma invoice no"
                value={form.values.proforma_invoice_no_1}
                onChange={(e) =>
                  form.setFieldValue("proforma_invoice_no_1", e.target.value)
                }
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col> */}

            {/* ── Row 3 (2+2+2+2+4): Account Code | Subledger Code | Currency | Amount | CRJ Date ── */}
            <Grid.Col span={2}>
              <Dropdown
                label="Paid To Type"
                placeholder="Select paid to type"
                data={PAID_TO_TYPE_OPTIONS}
                value={form.values.paid_to_type || null}
                onChange={(value) => {
                  form.setFieldValue("paid_to_type", value ?? "");
                  // Reset account selection when type changes to avoid mismatch.
                  form.setFieldValue("account_id", "");
                  form.setFieldValue("account_code", "");
                  form.setFieldValue("customer_gst_no", "");
                  form.clearFieldError("customer_gst_no");
                  // Keep saved location GSTN on existing PRQs (e.g. approval at another branch).
                  if (
                    !String(form.values.location_gst_no ?? "").trim() &&
                    branchLocationGstNo
                  ) {
                    form.setFieldValue("location_gst_no", branchLocationGstNo);
                  }
                  form.setFieldValue("paid_to", "");
                  setAccountNameDisplay(null);
                  setPartyAddresses([]);
                  if (deferChargesUntilParty) {
                    partyChargeApplySeqRef.current += 1;
                    form.setFieldValue("charges", [emptyCharge()]);
                  }
                }}
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <SearchableSelect
                label="Party Name"
                placeholder={
                  form.values.paid_to_type
                    ? "Type to search party name"
                    : "Select paid to type first"
                }
                apiEndpoint={
                  resolveAccountNameEndpointByPaidToType(
                    form.values.paid_to_type,
                    user?.pulse_id,
                  ) || undefined
                }
                postBody={
                  form.values.paid_to_type?.trim().toLowerCase() ===
                    "supplier" &&
                  String(user?.pulse_id ?? "")
                    .trim()
                    .toUpperCase() !== CCT_PULSE_ID
                    ? supplierAccountNameSearchBody
                    : undefined
                }
                searchFields={["customer_name", "customer_code", "id"]}
                displayFormat={(item: Record<string, unknown>) => ({
                  value: String(item.id ?? item.customer_code ?? ""),
                  label: String(
                    item.customer_name ??
                      item.name ??
                      item.account_name ??
                      item.customer_code ??
                      "",
                  ),
                })}
                value={form.values.account_id || null}
                displayValue={String(form.values.paid_to ?? "").trim()}
                hideValueInDisplay
                returnOriginalData
                onChange={(value, selectedData, originalData) => {
                  form.setFieldValue("account_id", value ?? "");
                  const selectedAccountName = selectedData?.label ?? "";
                  setAccountNameDisplay(selectedAccountName || null);
                  const nextAccountCode = String(
                    (originalData as any)?.customer_code ??
                      (originalData as any)?.account_code ??
                      (originalData as any)?.code ??
                      "",
                  ).trim();
                  form.setFieldValue(
                    "account_code",
                    value && nextAccountCode ? nextAccountCode : "",
                  );
                  // Auto-fill Paid To from selected account name; user can edit later.
                  form.setFieldValue("paid_to", selectedAccountName);

                  if (!value) {
                    form.setFieldValue("customer_gst_no", "");
                    form.setFieldValue("state_code_1", "");
                    form.setFieldValue("tds_section_code", "");
                    setPartyAddresses([]);
                    if (deferChargesUntilParty) {
                      partyChargeApplySeqRef.current += 1;
                      form.setFieldValue("charges", [emptyCharge()]);
                    }
                    return;
                  }

                  const normalizedAddresses = extractPartyAddressesFromRecord(
                    originalData,
                  );
                  setPartyAddresses(normalizedAddresses);

                  if (normalizedAddresses.length > 0) {
                    form.setFieldValue(
                      "customer_gst_no",
                      getPartyGstFromPrimaryAddress(normalizedAddresses),
                    );
                    form.clearFieldError("customer_gst_no");
                    applyPartyAddressState(
                      findPrimaryPartyAddress(normalizedAddresses),
                    );
                  } else {
                    form.setFieldValue("customer_gst_no", "");
                    form.setFieldValue("state_code_1", "");
                    void fetchPartyAddresses(
                      nextAccountCode || String(value ?? ""),
                      true,
                    );
                  }

                  // Do not replace a saved location GSTN with the approver's branch.
                  if (
                    !String(form.values.location_gst_no ?? "").trim() &&
                    branchLocationGstNo
                  ) {
                    form.setFieldValue("location_gst_no", branchLocationGstNo);
                  }
                  form.setFieldValue(
                    "tds_section_code",
                    resolvePartyTdsSectionCode(
                      extractPartyTdsSectionsFromRecord(originalData),
                      tdsSectionOptions,
                    ),
                  );

                  applyPrefillChargesForSelectedParty(
                    nextAccountCode,
                    selectedAccountName,
                  );
                }}
                minSearchLength={3}
                dropdownZIndex={chargesDropdownZIndex}
                disabled={!form.values.paid_to_type || formFieldsReadOnly}
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <Dropdown
                label="State"
                placeholder={isStateLoading ? "Loading..." : "Select state"}
                data={effectiveStateOptions}
                value={form.values.state_code_1 || null}
                onChange={handlePartyStateChange}
                searchable
                disabled={
                  isStateLoading ||
                  formFieldsReadOnly ||
                  !isPaidToSelected
                }
                styles={inputStyles}
              />
            </Grid.Col>

            {isIndiaUser ? (
              <Grid.Col span={2}>
                <Dropdown
                  label="TDS Section Code"
                  placeholder={
                    isTdsSectionLoading ? "Loading..." : "Select TDS section"
                  }
                  data={tdsSectionOptions}
                  value={form.values.tds_section_code || null}
                  onChange={(v) =>
                    form.setFieldValue("tds_section_code", v ?? "")
                  }
                  searchable
                  clearable
                  disabled={
                    isTdsSectionLoading ||
                    formFieldsReadOnly ||
                    !isPaidToSelected
                  }
                  styles={inputStyles}
                />
              </Grid.Col>
            ) : null}

            <Grid.Col span={1}>
              <Dropdown
                key={`currency-${form.values.currency}`}
                label="Currency"
                placeholder="Select currency"
                data={billingCurrencyOptions}
                value={form.values.currency || null}
                onChange={(value) =>
                  form.setFieldValue("currency", value ?? "")
                }
                searchable
                readOnly={isCurrencyLoading || formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col>

            {/* <Grid.Col span={2}>
              <NumberInput
                label="Amount"
                placeholder="Enter amount"
                value={form.values.amount ?? undefined}
                onChange={(value) =>
                  form.setFieldValue("amount", (value as number) ?? null)
                }
                min={0}
                decimalScale={2}
                hideControls
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col> */}

            <Grid.Col span={2}>
              <SingleDateInput
                label="CRJ Date"
                placeholder="Select CRJ date"
                value={normalizeDate(form.values.crj_date)}
                onChange={(date) => form.setFieldValue("crj_date", date)}
                readOnly={formFieldsReadOnly}
              />
            </Grid.Col>
            <Grid.Col span={2}>
              <TextInput
                label="Paid To"
                placeholder="Enter paid to"
                withAsterisk
                value={form.values.paid_to}
                onChange={(e) => {
                  form.setFieldValue("paid_to", e.target.value);
                  if (form.errors.paid_to) form.clearFieldError("paid_to");
                }}
                readOnly={formFieldsReadOnly}
                error={
                  form.errors.paid_to ? String(form.errors.paid_to) : undefined
                }
                styles={inputStyles}
              />
            </Grid.Col>

            {/* ── Row 4 (2+4+2+2+2): Paid To Type | Paid To | Not Over | Approved | (spacer) ── */}

            <Grid.Col span={2}>
              <Dropdown
                label="Not Over"
                placeholder="Select"
                data={[
                  { value: "30", label: "30 Days" },
                  { value: "60", label: "60 Days" },
                  { value: "90", label: "90 Days" },
                  { value: "120", label: "120 Days" },
                ]}
                value={form.values.not_over || null}
                onChange={(value) =>
                  form.setFieldValue("not_over", value ?? "")
                }
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col>

            {/* <Grid.Col span={2}>
              <Dropdown
                label="Approved"
                placeholder="Select approved"
                data={APPROVED_OPTIONS}
                value={form.values.approved || null}
                onChange={(value) =>
                  form.setFieldValue("approved", value ?? "")
                }
                readOnly={formFieldsReadOnly}
                styles={inputStyles}
              />
            </Grid.Col> */}

            {/* ── Notes ── */}
            <Grid.Col span={2}>
              <Textarea
                label="Accountant Note"
                placeholder="Enter accountant note"
                value={form.values.accountant_note}
                onChange={(e) =>
                  form.setFieldValue("accountant_note", e.target.value)
                }
                readOnly={formFieldsReadOnly}
                rows={3}
                styles={textareaStyles}
              />
            </Grid.Col>

            <Grid.Col span={2}>
              <Textarea
                label="Note"
                placeholder="Enter note"
                value={form.values.note}
                onChange={(e) => form.setFieldValue("note", e.target.value)}
                readOnly={formFieldsReadOnly}
                rows={3}
                styles={textareaStyles}
              />
            </Grid.Col>

            {/* Rejected Note is now collected via the rejection modal.
               On Hold Note is not needed for now.
            {saveResponse?.id ? (
              <>
                <Grid.Col span={3}>
                  <Textarea
                    label="Rejected Note"
                    placeholder="Enter rejected note"
                    value={form.values.rejected_note}
                    onChange={(e) =>
                      form.setFieldValue("rejected_note", e.target.value)
                    }
                    readOnly={formFieldsReadOnly}
                    rows={3}
                    styles={textareaStyles}
                  />
                </Grid.Col>

                <Grid.Col span={3}>
                  <Textarea
                    label="On Hold Note"
                    placeholder="Enter on hold note"
                    value={form.values.on_hold_note}
                    onChange={(e) =>
                      form.setFieldValue("on_hold_note", e.target.value)
                    }
                    readOnly={formFieldsReadOnly}
                    rows={3}
                    styles={textareaStyles}
                  />
                </Grid.Col>
              </>
            ) : null} */}
          </Grid>

          <Group
            justify="space-between"
            align="flex-start"
            mt="md"
            mb="sm"
            wrap="nowrap"
          >
            <Group
              gap="lg"
              align="center"
              wrap="nowrap"
              style={{ flexShrink: 0 }}
            >
              <Group gap={6} align="center" wrap="nowrap">
                <Text
                  size="sm"
                  fw={600}
                  c="#105476"
                  style={{ fontFamily: "Inter", whiteSpace: "nowrap" }}
                >
                  Vendor GSTN
                  {isIndiaUser && !isAgentPaidTo ? (
                    <Text component="span" c="red">
                      {" "}
                      *
                    </Text>
                  ) : null}
                  :
                </Text>
                {partyGstOptions.length > 0 ? (
                  <Dropdown
                    placeholder="Select GSTN"
                    data={(() => {
                      const options = partyGstOptions.map((option) => ({
                        value: option.value,
                        label: option.value,
                      }));
                      const current = String(resolvedVendorGstNo ?? "").trim();
                      if (
                        current &&
                        !options.some((option) => option.value === current)
                      ) {
                        options.unshift({ value: current, label: current });
                      }
                      return options;
                    })()}
                    value={resolvedVendorGstNo || null}
                    onChange={(gst) => {
                      if (!gst) return;
                      form.setFieldValue("customer_gst_no", gst);
                      form.clearFieldError("customer_gst_no");
                      // Preserve document location GSTN when already set.
                      if (
                        !String(form.values.location_gst_no ?? "").trim() &&
                        branchLocationGstNo
                      ) {
                        form.setFieldValue(
                          "location_gst_no",
                          branchLocationGstNo,
                        );
                      }
                      applyPartyAddressState(
                        findPartyAddressByGst(partyAddresses, gst),
                      );
                    }}
                    disabled={formFieldsReadOnly || !isPaidToSelected}
                    searchable
                    dropdownZIndex={chargesDropdownZIndex}
                    styles={{
                      ...inputStyles,
                      root: { minWidth: 200 },
                    }}
                    error={form.errors.customer_gst_no}
                  />
                ) : (
                  <Text size="sm" style={{ fontFamily: "Inter" }}>
                    {formatReferenceDisplayValue(resolvedVendorGstNo)}
                  </Text>
                )}
                {partyGstOptions.length === 0 && form.errors.customer_gst_no ? (
                  <Text size="xs" c="red" style={{ whiteSpace: "nowrap" }}>
                    {form.errors.customer_gst_no}
                  </Text>
                ) : null}
              </Group>
              <Group gap={6} align="center" wrap="nowrap">
                <Text
                  size="sm"
                  fw={600}
                  c="#105476"
                  style={{ fontFamily: "Inter", whiteSpace: "nowrap" }}
                >
                  Location GSTN
                  {isIndiaUser ? (
                    <Text component="span" c="red">
                      {" "}
                      *
                    </Text>
                  ) : null}
                  :
                </Text>
                <Text size="sm" style={{ fontFamily: "Inter" }}>
                  {formatReferenceDisplayValue(resolvedLocationGstNo)}
                </Text>
                {form.errors.location_gst_no ? (
                  <Text size="xs" c="red" style={{ whiteSpace: "nowrap" }}>
                    {form.errors.location_gst_no}
                  </Text>
                ) : null}
              </Group>
            </Group>
            <Group justify="flex-end" style={{ flexShrink: 0 }}>
              {showGstTax ? (
                <Button
                  type="button"
                  variant="light"
                  color="#105476"
                  size="sm"
                  onClick={handleCalculateGst}
                  loading={isSubmitting}
                  disabled={formFieldsReadOnly || isAgentPaidTo}
                >
                  Calculate GST
                </Button>
              ) : null}
              {isIndiaUser &&
              String(form.values.tds_section_code ?? "").trim() !== "" ? (
                <Button
                  type="button"
                  variant="light"
                  color="#105476"
                  size="sm"
                  onClick={handleCalculateTds}
                  loading={isSubmitting}
                  disabled={
                    formFieldsReadOnly || !isPaidToSelected || isAgentPaidTo
                  }
                >
                  Calculate TDS
                </Button>
              ) : null}
            </Group>
          </Group>

          {/* ── Charges Section ── */}
          <Box mt="md">
            <Tabs
              variant="default"
              color="#105476"
              value={chargesTabActive}
              onChange={(v) => setChargesTabActive(v ?? "charges")}
              defaultValue="charges"
            >
              {showSavedTaxTab && (
                <Tabs.List>
                  <Tabs.Tab value="charges">Charges</Tabs.Tab>
                  <Tabs.Tab value="tax">Tax</Tabs.Tab>
                </Tabs.List>
              )}

              <Tabs.Panel value="charges">
                <Box>
                  {/* Charges header row (sticky) */}
                  <Grid
                    w="100%"
                    py="sm"
                    mb="sm"
                    gutter="xs"
                    style={{
                      flexWrap: "nowrap",
                      position: "sticky",
                      top: 45,
                      zIndex: 2,
                      backgroundColor: "white",
                      fontWeight: 600,
                      color: "#105476",
                    }}
                  >
                    <Grid.Col
                      span={chargeColSpans.sno}
                      style={{ fontSize: "13px" }}
                    >
                      SNo
                    </Grid.Col>
                    {/* <Grid.Col span={0.5} style={{ fontSize: "13px" }}>
                Seg
              </Grid.Col> */}
                    <Grid.Col
                      span={chargeColSpans.jobId}
                      style={{ fontSize: "13px" }}
                    >
                      Job Id
                    </Grid.Col>
                    {/* <Grid.Col span={0.6} style={{ fontSize: "13px" }}>
                Subjob
              </Grid.Col>
              <Grid.Col span={0.6} style={{ fontSize: "13px" }}>
                C/N/R
              </Grid.Col> */}
                    <Grid.Col
                      span={chargeColSpans.charge}
                      style={{ fontSize: "13px" }}
                    >
                      Charge
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.account}
                      style={{ fontSize: "13px" }}
                    >
                      Account Name
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.subledger}
                      style={{ fontSize: "13px" }}
                    >
                      Subledger
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.currency}
                      style={{ fontSize: "13px" }}
                    >
                      Currency
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.roe}
                      style={{ fontSize: "13px" }}
                    >
                      ROE
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.unit}
                      style={{ fontSize: "13px" }}
                    >
                      Unit
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.noOfUnit}
                      style={{ fontSize: "13px" }}
                    >
                      No of Unit
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.amtUnit}
                      style={{ fontSize: "13px" }}
                    >
                      Amt/Unit
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.amount}
                      style={{ fontSize: "13px" }}
                    >
                      Amount
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.localAmt}
                      style={{ fontSize: "13px" }}
                    >
                      Local Amt
                    </Grid.Col>
                    <Grid.Col
                      span={chargeColSpans.sac}
                      style={{ fontSize: "13px" }}
                    >
                      SAC Code
                    </Grid.Col>
                    {chargeColSpans.cgst > 0 ? (
                      <Grid.Col
                        span={chargeColSpans.cgst}
                        style={{ fontSize: "13px" }}
                      >
                        CGST
                      </Grid.Col>
                    ) : null}
                    {chargeColSpans.sgst > 0 ? (
                      <Grid.Col
                        span={chargeColSpans.sgst}
                        style={{ fontSize: "13px" }}
                      >
                        SGST
                      </Grid.Col>
                    ) : null}
                    {chargeColSpans.igst > 0 ? (
                      <Grid.Col
                        span={chargeColSpans.igst}
                        style={{ fontSize: "13px" }}
                      >
                        IGST
                      </Grid.Col>
                    ) : null}
                    {/* <Grid.Col span={0.5} style={{ fontSize: "13px" }}>
                Tax
              </Grid.Col> */}
                    {!formFieldsReadOnly && (
                      <Grid.Col
                        span={chargeColSpans.actions}
                        style={{
                          fontSize: "13px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "flex-start",
                          paddingLeft: 2,
                        }}
                      >
                        Actions
                      </Grid.Col>
                    )}
                  </Grid>

                  {/* Charge rows */}
                  {form.values.charges.map((charge, index) => (
                    <Grid
                      key={index}
                      w="100%"
                      gutter="xs"
                      mt={index !== 0 ? "sm" : "xs"}
                      style={{ flexWrap: "nowrap" }}
                    >
                      {/* SNo */}
                      <Grid.Col span={chargeColSpans.sno}>
                        <TextInput
                          value={String(index + 1)}
                          readOnly
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                              backgroundColor: "var(--mantine-color-gray-0)",
                              textAlign: "center",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Seg */}
                      {/* <Grid.Col span={0.5}>
                  <TextInput
                    placeholder="Seg"
                    value={charge.segment}
                    onChange={(e) =>
                      form.setFieldValue(
                        `charges.${index}.segment`,
                        e.target.value,
                      )
                    }
                    readOnly={formFieldsReadOnly}
                    styles={{
                      input: {
                        fontSize: "13px",
                        fontFamily: "Inter",
                        height: "36px",
                      },
                    }}
                  />
                </Grid.Col> */}

                      {/* Job No */}
                      <Grid.Col span={chargeColSpans.jobId}>
                        {isJobChargesPrefillFlow ? (
                          <Dropdown
                            placeholder="Select job id"
                            data={prefillJobOptions}
                            value={charge.job_no || null}
                            onChange={(value) => {
                              const nextJob = String(value ?? "").trim();
                              form.setFieldValue(
                                `charges.${index}.job_no`,
                                nextJob,
                              );
                              if (nextJob) {
                                setChargeErrors((prev) => {
                                  if (!prev[index]?.job_no) return prev;
                                  const next = { ...prev };
                                  const row = { ...(next[index] ?? {}) };
                                  delete row.job_no;
                                  if (Object.keys(row).length === 0) {
                                    delete next[index];
                                  } else {
                                    next[index] = row;
                                  }
                                  return next;
                                });
                                if (charge.charge_id != null) {
                                  applyChargeAccountFieldsToRow(
                                    index,
                                    chargeOriginalByIndexRef.current[index],
                                    form.setFieldValue,
                                  );
                                  fetchSacForChargeRow(
                                    index,
                                    charge.charge_id,
                                    nextJob,
                                  );
                                }
                              } else if (charge.charge_id != null) {
                                clearChargeRowAccountFields(
                                  index,
                                  form.setFieldValue,
                                );
                                form.setFieldValue(
                                  `charges.${index}.tax_code`,
                                  "",
                                );
                                setChargeErrors((prev) => ({
                                  ...prev,
                                  [index]: {
                                    ...(prev[index] ?? {}),
                                    job_no: "Job Id is required",
                                  },
                                }));
                              }
                            }}
                            searchable
                            readOnly={formFieldsReadOnly}
                            error={chargeErrors[index]?.job_no}
                            disabled={
                              formFieldsReadOnly ||
                              charge.account_id != null ||
                              String(charge.account_code ?? "").trim() !== "" ||
                              String(charge.account_name ?? "").trim() !== ""
                            }
                            styles={{
                              input: {
                                fontSize: "13px",
                                fontFamily: "Inter",
                                height: "36px",
                              },
                            }}
                          />
                        ) : (
                          <SearchableSelect
                            placeholder="Search by job id"
                            apiEndpoint={URL.filterJobCreate}
                            value={charge.job_no || null}
                            displayValue={charge.job_no || undefined}
                            minSearchLength={1}
                            searchFields={["shipment_id", "job_id", "type"]}
                            displayFormat={jobCreateDropdownDisplayFormat}
                            readOnly={formFieldsReadOnly}
                            error={chargeErrors[index]?.job_no}
                            disabled={
                              formFieldsReadOnly ||
                              charge.account_id != null ||
                              String(charge.account_code ?? "").trim() !== "" ||
                              String(charge.account_name ?? "").trim() !== ""
                            }
                            dropdownZIndex={chargesDropdownZIndex}
                            onChange={(value) => {
                              const nextJob = String(value ?? "").trim();
                              form.setFieldValue(
                                `charges.${index}.job_no`,
                                nextJob,
                              );
                              if (nextJob) {
                                setChargeErrors((prev) => {
                                  if (!prev[index]?.job_no) return prev;
                                  const next = { ...prev };
                                  const row = { ...(next[index] ?? {}) };
                                  delete row.job_no;
                                  if (Object.keys(row).length === 0) {
                                    delete next[index];
                                  } else {
                                    next[index] = row;
                                  }
                                  return next;
                                });
                                if (charge.charge_id != null) {
                                  applyChargeAccountFieldsToRow(
                                    index,
                                    chargeOriginalByIndexRef.current[index],
                                    form.setFieldValue,
                                  );
                                  fetchSacForChargeRow(
                                    index,
                                    charge.charge_id,
                                    nextJob,
                                  );
                                }
                              } else if (charge.charge_id != null) {
                                clearChargeRowAccountFields(
                                  index,
                                  form.setFieldValue,
                                );
                                form.setFieldValue(
                                  `charges.${index}.tax_code`,
                                  "",
                                );
                                setChargeErrors((prev) => ({
                                  ...prev,
                                  [index]: {
                                    ...(prev[index] ?? {}),
                                    job_no: "Job Id is required",
                                  },
                                }));
                              }
                            }}
                            styles={{
                              input: {
                                fontSize: "13px",
                                fontFamily: "Inter",
                                height: "36px",
                              },
                            }}
                          />
                        )}
                      </Grid.Col>

                      {/* Subjob */}
                      {/* <Grid.Col span={0.6}>
                  <TextInput
                    placeholder="Subjob"
                    value={charge.sub_job}
                    onChange={(e) =>
                      form.setFieldValue(
                        `charges.${index}.sub_job`,
                        e.target.value,
                      )
                    }
                    readOnly={formFieldsReadOnly}
                    styles={{
                      input: {
                        fontSize: "13px",
                        fontFamily: "Inter",
                        height: "36px",
                      },
                    }}
                  />
                </Grid.Col> */}

                      {/* C/N/R */}
                      {/* <Grid.Col span={0.6}>
                  <Dropdown
                    placeholder="C/N/R"
                    data={CN_R_OPTIONS}
                    value={charge.cn_r || null}
                    readOnly={formFieldsReadOnly}
                    onChange={(value) =>
                      form.setFieldValue(
                        `charges.${index}.cn_r`,
                        value ?? "",
                      )
                    }
                    styles={{
                      input: {
                        fontSize: "13px",
                        fontFamily: "Inter",
                        height: "36px",
                      },
                    }}
                  />
                </Grid.Col> */}

                      {/* Charge */}
                      <Grid.Col span={chargeColSpans.charge}>
                        <SearchableSelect
                          placeholder="Search charge"
                          apiEndpoint={(URL as any).chargeMaster}
                          searchFields={["charge_name", "charge_code"]}
                          displayFormat={(item: Record<string, unknown>) => {
                            const name = String(item.charge_name ?? "");
                            const code = String(item.charge_code ?? "").trim();
                            return {
                              value: String(item.id ?? ""),
                              label:
                                formatChargeNameWithCode(name, code) || name,
                            };
                          }}
                          value={
                            charge.charge_id != null
                              ? String(charge.charge_id)
                              : null
                          }
                          displayValue={
                            formatChargeNameWithCode(
                              charge.charge_name,
                              charge.charge_code,
                            ) || undefined
                          }
                          returnOriginalData
                          onChange={(value, _selectedData, originalData) => {
                            const chargeId = value ? Number(value) : null;
                            const chargeCode = String(
                              originalData?.charge_code ?? "",
                            ).trim();
                            const chargeName = String(
                              originalData?.charge_name ?? "",
                            ).trim();
                            form.setFieldValue(
                              `charges.${index}.charge_id`,
                              chargeId,
                            );
                            form.setFieldValue(
                              `charges.${index}.charge_name`,
                              chargeName,
                            );
                            form.setFieldValue(
                              `charges.${index}.charge_code`,
                              chargeId != null ? chargeCode : "",
                            );
                            form.setFieldValue(
                              `charges.${index}.is_tax`,
                              chargeId != null && originalData?.tax === true,
                            );
                            form.setFieldValue(`charges.${index}.tax_code`, "");
                            if (chargeErrors[index]?.charge_name) {
                              const newErrors = { ...chargeErrors };
                              if (newErrors[index]) {
                                delete newErrors[index].charge_name;
                                if (
                                  Object.keys(newErrors[index]).length === 0
                                ) {
                                  delete newErrors[index];
                                }
                              }
                              setChargeErrors(newErrors);
                            }

                            const jobNo = String(charge.job_no ?? "").trim();
                            if (chargeId == null) {
                              chargeOriginalByIndexRef.current[index] = null;
                              clearChargeRowAccountFields(
                                index,
                                form.setFieldValue,
                              );
                              setChargeErrors((prev) => {
                                if (!prev[index]?.job_no) return prev;
                                const next = { ...prev };
                                const row = { ...(next[index] ?? {}) };
                                delete row.job_no;
                                if (Object.keys(row).length === 0) {
                                  delete next[index];
                                } else {
                                  next[index] = row;
                                }
                                return next;
                              });
                            } else {
                              chargeOriginalByIndexRef.current[index] =
                                (originalData as Record<
                                  string,
                                  unknown
                                > | null) ?? null;
                              if (!jobNo) {
                                clearChargeRowAccountFields(
                                  index,
                                  form.setFieldValue,
                                );
                                setChargeErrors((prev) => ({
                                  ...prev,
                                  [index]: {
                                    ...(prev[index] ?? {}),
                                    job_no: "Job Id is required",
                                  },
                                }));
                              } else {
                                applyChargeAccountFieldsToRow(
                                  index,
                                  originalData as
                                    Record<string, unknown> | null | undefined,
                                  form.setFieldValue,
                                );
                                setChargeErrors((prev) => {
                                  if (!prev[index]?.job_no) return prev;
                                  const next = { ...prev };
                                  const row = { ...(next[index] ?? {}) };
                                  delete row.job_no;
                                  if (Object.keys(row).length === 0) {
                                    delete next[index];
                                  } else {
                                    next[index] = row;
                                  }
                                  return next;
                                });
                              }
                            }

                            // Auto-fetch SAC from Job Id → service_id (SI parity)
                            if (chargeId != null) {
                              fetchSacForChargeRow(index, chargeId, jobNo);
                            }
                          }}
                          withAsterisk
                          readOnly={formFieldsReadOnly}
                          disabled={
                            formFieldsReadOnly ||
                            charge.account_id != null ||
                            String(charge.account_code ?? "").trim() !== "" ||
                            String(charge.account_name ?? "").trim() !== ""
                          }
                          error={chargeErrors[index]?.charge_name}
                          minSearchLength={2}
                          dropdownZIndex={chargesDropdownZIndex}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Account Name */}
                      <Grid.Col span={chargeColSpans.account}>
                        <SearchableSelect
                          placeholder="Search by account name"
                          apiEndpoint={URL.chartOfAccounts}
                          value={
                            charge.account_id != null
                              ? String(charge.account_id)
                              : null
                          }
                          dropdownZIndex={chargesDropdownZIndex}
                          minSearchLength={1}
                          searchFields={[
                            "gl_name",
                            "gl_account_code",
                            "account_name",
                            "id",
                          ]}
                          displayFormat={(item: Record<string, unknown>) => {
                            const id = String(item.id ?? "").trim();
                            const glName = String(item.gl_name ?? "").trim();
                            const gl = String(
                              item.gl_account_code ?? "",
                            ).trim();
                            const name = String(item.account_name ?? "").trim();
                            return {
                              value: id,
                              label: [name, gl, glName]
                                .filter(Boolean)
                                .join(" - "),
                            };
                          }}
                          displayValue={
                            charge.account_name
                              ? `${charge.account_name}${
                                  charge.account_code
                                    ? ` - ${charge.account_code}`
                                    : ""
                                }`
                              : charge.account_code || undefined
                          }
                          returnOriginalData
                          onChange={(value, _selectedData, originalData) => {
                            if (!value || !originalData) {
                              form.setFieldValue(
                                "charges",
                                patchPrqChargeRow(form.values.charges, index, {
                                  account_id: null,
                                  account_code: "",
                                  subledger_code: "",
                                  account_name: "",
                                  is_tds_row: undefined,
                                }),
                              );
                              return;
                            }
                            const accountId = Number.isFinite(Number(value))
                              ? Number(value)
                              : null;
                            const accountCode =
                              originalData.gl_account_code !== undefined &&
                              originalData.gl_account_code !== null
                                ? String(originalData.gl_account_code)
                                : "";
                            const subledgerCode =
                              originalData.sl_code !== undefined &&
                              originalData.sl_code !== null
                                ? String(originalData.sl_code)
                                : "";
                            const accountName = [
                              String(
                                (originalData as Record<string, unknown>)
                                  .gl_account_code ?? "",
                              ).trim(),
                              String(
                                (originalData as Record<string, unknown>)
                                  .account_name ?? "",
                              ).trim(),
                              String(
                                (originalData as Record<string, unknown>)
                                  .gl_name ?? "",
                              ).trim(),
                            ]
                              .filter(Boolean)
                              .join(" - ");
                            // One write: keep is_tds_row=false sticky so later
                            // qty/amt patches from stale state cannot reclassify
                            // this direct-account row as TDS (which skips calc).
                            form.setFieldValue(
                              "charges",
                              patchPrqChargeRow(form.values.charges, index, {
                                account_id: accountId,
                                account_code: accountCode,
                                subledger_code: subledgerCode,
                                account_name: accountName,
                                is_tds_row: false,
                              }),
                            );
                          }}
                          disabled={
                            formFieldsReadOnly ||
                            charge.charge_id != null ||
                            String(charge.job_no ?? "").trim() !== ""
                          }
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Subledger */}
                      <Grid.Col span={chargeColSpans.subledger}>
                        <TextInput
                          placeholder="Subledger"
                          value={charge.subledger_code ?? ""}
                          readOnly
                          disabled={
                            formFieldsReadOnly ||
                            charge.charge_id != null ||
                            String(charge.job_no ?? "").trim() !== ""
                          }
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Currency */}
                      <Grid.Col span={chargeColSpans.currency}>
                        <Dropdown
                          placeholder="Curr."
                          searchable
                          clearable
                          data={currencyOptions}
                          dropdownZIndex={chargesDropdownZIndex}
                          value={charge.currency_id || charge.currency || null}
                          readOnly={formFieldsReadOnly}
                          error={chargeErrors[index]?.currency}
                          onChange={(value) => {
                            const v = value ?? "";
                            const opt = currencyOptions.find(
                              (o) => o.value === v,
                            );
                            const code = opt ? (opt.label ?? opt.value) : v;
                            // Currency changed — allow master ROE fetch for the new code
                            delete chargeRoeFetchedForCurrencyRef.current[
                              index
                            ];
                            setChargeErrors((prev) => {
                              if (!prev[index]?.roe && !prev[index]?.currency) {
                                return prev;
                              }
                              const next = { ...prev };
                              const row = { ...(next[index] ?? {}) };
                              delete row.roe;
                              delete row.currency;
                              if (Object.keys(row).length === 0) {
                                delete next[index];
                              } else {
                                next[index] = row;
                              }
                              return next;
                            });
                            if (!code) {
                              const { amount, amount_in_local } =
                                recalculatePrqChargeRowAmounts({
                                  ...form.values.charges[index],
                                  currency: "",
                                  currency_id: "",
                                  roe: null,
                                });
                              form.setFieldValue(
                                "charges",
                                patchPrqChargeRow(form.values.charges, index, {
                                  currency_id: "",
                                  currency: "",
                                  roe: null,
                                  amount,
                                  amount_in_local,
                                }),
                              );
                              return;
                            }
                            // Commit currency in the same write as amount/ROE so a
                            // later patch from stale form.values cannot wipe it
                            // (dropdown would reopen / selection would vanish).
                            form.setFieldValue(
                              "charges",
                              patchPrqChargeRow(form.values.charges, index, {
                                currency_id: v,
                                currency: code,
                              }),
                            );
                            syncRoeForCurrencyChange(
                              code,
                              (roe) => {
                                const currentCharge =
                                  form.values.charges[index];
                                const { amount, amount_in_local } =
                                  recalculatePrqChargeRowAmounts({
                                    ...currentCharge,
                                    currency: code,
                                    currency_id: v,
                                    roe,
                                  });
                                form.setFieldValue(
                                  "charges",
                                  patchPrqChargeRow(
                                    form.values.charges,
                                    index,
                                    {
                                      currency_id: v,
                                      currency: code,
                                      roe,
                                      amount,
                                      amount_in_local,
                                    },
                                  ),
                                );
                                chargeRoeFetchedForCurrencyRef.current[index] =
                                  `${code}|${v}`;
                                if (roe == null) {
                                  setChargeErrors((prev) => ({
                                    ...prev,
                                    [index]: {
                                      ...(prev[index] ?? {}),
                                      roe: "ROE is required",
                                    },
                                  }));
                                }
                              },
                              v,
                              (_roe, fieldError) => {
                                if (fieldError) {
                                  setChargeErrors((prev) => ({
                                    ...prev,
                                    [index]: {
                                      ...(prev[index] ?? {}),
                                      roe: fieldError,
                                    },
                                  }));
                                } else {
                                  setChargeErrors((prev) => {
                                    if (!prev[index]?.roe) return prev;
                                    const next = { ...prev };
                                    const row = { ...(next[index] ?? {}) };
                                    delete row.roe;
                                    if (Object.keys(row).length === 0) {
                                      delete next[index];
                                    } else {
                                      next[index] = row;
                                    }
                                    return next;
                                  });
                                }
                              },
                            );
                          }}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* ROE — clearable so user can re-type full value (invoice-style) */}
                      <Grid.Col span={chargeColSpans.roe}>
                        <NumberInput
                          placeholder="ROE"
                          min={0}
                          hideControls
                          decimalScale={ROE_DECIMAL_PLACES}
                          readOnly={
                            formFieldsReadOnly ||
                            isLocalCurrency(charge.currency, charge.currency_id)
                          }
                          value={charge.roe ?? undefined}
                          error={chargeErrors[index]?.roe}
                          onChange={(value) => {
                            const currentCharge = form.values.charges[index];
                            if (
                              isLocalCurrency(
                                currentCharge.currency,
                                currentCharge.currency_id,
                              )
                            ) {
                              const { amount, amount_in_local } =
                                recalculatePrqChargeRowAmounts({
                                  ...currentCharge,
                                  roe: 1,
                                });
                              form.setFieldValue(
                                "charges",
                                patchPrqChargeRow(form.values.charges, index, {
                                  roe: 1,
                                  amount,
                                  amount_in_local,
                                }),
                              );
                              setChargeErrors((prev) => {
                                if (
                                  !prev[index]?.roe &&
                                  !prev[index]?.amount_in_local
                                ) {
                                  return prev;
                                }
                                const next = { ...prev };
                                const row = { ...(next[index] ?? {}) };
                                delete row.roe;
                                if (
                                  amount_in_local != null &&
                                  amount_in_local > 0
                                ) {
                                  delete row.amount_in_local;
                                }
                                if (Object.keys(row).length === 0) {
                                  delete next[index];
                                } else {
                                  next[index] = row;
                                }
                                return next;
                              });
                              return;
                            }
                            const rawRoe =
                              typeof value === "number"
                                ? value
                                : value === "" || value == null
                                  ? null
                                  : Number(value);
                            onRoeValueChange(
                              currentCharge.currency,
                              Number.isFinite(rawRoe as number)
                                ? (rawRoe as number)
                                : null,
                              (roe) => {
                                const { amount, amount_in_local } =
                                  recalculatePrqChargeRowAmounts({
                                    ...currentCharge,
                                    roe,
                                  });
                                form.setFieldValue(
                                  "charges",
                                  patchPrqChargeRow(
                                    form.values.charges,
                                    index,
                                    { roe, amount, amount_in_local },
                                  ),
                                );
                                if (
                                  amount_in_local != null &&
                                  amount_in_local > 0
                                ) {
                                  clearChargeRowFieldError(
                                    setChargeErrors,
                                    index,
                                    "amount_in_local",
                                  );
                                }
                              },
                              (_field, message) => {
                                setChargeErrors((prev) => ({
                                  ...prev,
                                  [index]: {
                                    ...(prev[index] ?? {}),
                                    roe: message,
                                  },
                                }));
                              },
                              () => {
                                setChargeErrors((prev) => {
                                  if (!prev[index]?.roe) return prev;
                                  const next = { ...prev };
                                  const row = { ...(next[index] ?? {}) };
                                  delete row.roe;
                                  if (Object.keys(row).length === 0) {
                                    delete next[index];
                                  } else {
                                    next[index] = row;
                                  }
                                  return next;
                                });
                              },
                              "roe",
                              currentCharge.currency_id,
                            );
                          }}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Unit */}
                      <Grid.Col span={chargeColSpans.unit}>
                        <Dropdown
                          placeholder="Unit"
                          searchable
                          data={unitOptions}
                          dropdownZIndex={chargesDropdownZIndex}
                          value={charge.unit_id || charge.unit_code || null}
                          readOnly={formFieldsReadOnly}
                          onChange={(value) => {
                            const v = value ?? "";
                            form.setFieldValue(`charges.${index}.unit_id`, v);
                            const opt = unitOptions.find((o) => o.value === v);
                            form.setFieldValue(
                              `charges.${index}.unit_code`,
                              opt ? String(opt.label || opt.value) : v,
                            );
                          }}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* No of Unit */}
                      <Grid.Col span={chargeColSpans.noOfUnit}>
                        <NumberInput
                          placeholder="Units"
                          min={0}
                          hideControls
                          readOnly={formFieldsReadOnly}
                          value={charge.no_of_unit ?? undefined}
                          onChange={(value) => {
                            const noOfUnit = value as number | null;
                            const currentCharge = form.values.charges[index];
                            const isDirectAccount =
                              currentCharge.charge_id == null &&
                              (currentCharge.account_id != null ||
                                String(currentCharge.account_code ?? "").trim() !==
                                  "");
                            const { amount, amount_in_local } =
                              recalculatePrqChargeRowAmounts({
                                ...currentCharge,
                                no_of_unit: noOfUnit,
                                ...(isDirectAccount
                                  ? { is_tds_row: false }
                                  : {}),
                              });
                            form.setFieldValue(
                              "charges",
                              patchPrqChargeRow(form.values.charges, index, {
                                no_of_unit: noOfUnit,
                                amount,
                                amount_in_local,
                                ...(isDirectAccount
                                  ? { is_tds_row: false }
                                  : {}),
                              }),
                            );
                            if (
                              amount_in_local != null &&
                              amount_in_local > 0 &&
                              chargeErrors[index]?.amount_in_local
                            ) {
                              clearChargeRowFieldError(
                                setChargeErrors,
                                index,
                                "amount_in_local",
                              );
                            }
                          }}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Amount per Unit — editable driver for amount */}
                      <Grid.Col span={chargeColSpans.amtUnit}>
                        <NumberInput
                          placeholder="Amt/Unit"
                          min={0}
                          hideControls
                          decimalScale={amountDecimalScale}
                          readOnly={formFieldsReadOnly}
                          value={charge.amount_per_unit ?? undefined}
                          onChange={(value) => {
                            const amtPerUnit = value as number | null;
                            const currentCharge = form.values.charges[index];
                            const isDirectAccount =
                              currentCharge.charge_id == null &&
                              (currentCharge.account_id != null ||
                                String(currentCharge.account_code ?? "").trim() !==
                                  "");
                            const { amount, amount_in_local } =
                              recalculatePrqChargeRowAmounts({
                                ...currentCharge,
                                amount_per_unit: amtPerUnit,
                                ...(isDirectAccount
                                  ? { is_tds_row: false }
                                  : {}),
                              });
                            form.setFieldValue(
                              "charges",
                              patchPrqChargeRow(form.values.charges, index, {
                                amount_per_unit: amtPerUnit,
                                amount,
                                amount_in_local,
                                ...(isDirectAccount
                                  ? { is_tds_row: false }
                                  : {}),
                              }),
                            );
                            if (
                              amount_in_local != null &&
                              amount_in_local > 0 &&
                              chargeErrors[index]?.amount_in_local
                            ) {
                              clearChargeRowFieldError(
                                setChargeErrors,
                                index,
                                "amount_in_local",
                              );
                            }
                          }}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Amount — calculated (qty × amt/unit), readonly */}
                      <Grid.Col span={chargeColSpans.amount}>
                        <NumberInput
                          placeholder="Amount"
                          min={0}
                          hideControls
                          decimalScale={amountDecimalScale}
                          readOnly
                          value={charge.amount ?? undefined}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                              backgroundColor: "var(--mantine-color-gray-0)",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* Local Amount — calculated (amount × ROE), readonly */}
                      <Grid.Col span={chargeColSpans.localAmt}>
                        <NumberInput
                          placeholder="Local Amt"
                          hideControls
                          decimalScale={amountDecimalScale}
                          {...getAmountNumberInputFormatProps()}
                          readOnly
                          value={charge.amount_in_local ?? undefined}
                          error={chargeErrors[index]?.amount_in_local}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                              backgroundColor: "var(--mantine-color-gray-0)",
                            },
                          }}
                        />
                      </Grid.Col>

                      {/* SAC Code */}
                      <Grid.Col span={chargeColSpans.sac}>
                        {(() => {
                          const sacVal = String(charge.tax_code ?? "").trim();
                          const sacLabel = sacVal
                            ? (sacLabelByCode.get(sacVal) ?? sacVal)
                            : "";
                          return (
                            <Tooltip
                              label={sacLabel}
                              disabled={!sacLabel}
                              withArrow
                              multiline
                              maw={420}
                              openDelay={300}
                            >
                              <Box>
                                <Dropdown
                                  searchable
                                  clearable
                                  placeholder="SAC Code"
                                  data={sacCodeOptionsForForm}
                                  value={sacVal || null}
                                  onChange={(val) => {
                                    const nextSac = String(val ?? "").trim();
                                    form.setFieldValue(
                                      `charges.${index}.tax_code`,
                                      nextSac,
                                    );
                                    // Clearing SAC must wipe same-row CGST/SGST/IGST immediately.
                                    if (
                                      !nextSac &&
                                      !isChargeTaxRow(charge) &&
                                      !isChargeTdsRow(charge)
                                    ) {
                                      form.setFieldValue(
                                        `charges.${index}.igst_rate`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges.${index}.igst`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges.${index}.cgst_rate`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges.${index}.cgst`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges.${index}.sgst_rate`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges.${index}.sgst`,
                                        null,
                                      );
                                    }
                                  }}
                                  disabled={formFieldsReadOnly}
                                  dropdownZIndex={chargesDropdownZIndex}
                                  comboboxProps={{
                                    styles: {
                                      dropdown: {
                                        width:
                                          "500px",
                                        minWidth:
                                          "300px",
                                      },
                                    },
                                  }}
                                  styles={{
                                    input: {
                                      fontSize: "13px",
                                      fontFamily: "Inter",
                                      height: "36px",
                                    },
                                  }}
                                />
                              </Box>
                            </Tooltip>
                          );
                        })()}
                      </Grid.Col>

                      {/* Same-row GST amounts (India) — readonly like Supplier Invoice */}
                      {chargeColSpans.cgst > 0 ? (
                        <Grid.Col span={chargeColSpans.cgst}>
                          <NumberInput
                            placeholder="CGST"
                            hideControls
                            decimalScale={2}
                            fixedDecimalScale
                            {...getAmountNumberInputFormatProps()}
                            readOnly
                            value={
                              isChargeTaxRow(charge) || isChargeTdsRow(charge)
                                ? undefined
                                : (charge.cgst ?? undefined)
                            }
                            styles={{
                              input: {
                                fontSize: "13px",
                                fontFamily: "Inter",
                                height: "36px",
                                backgroundColor: "var(--mantine-color-gray-0)",
                              },
                            }}
                          />
                        </Grid.Col>
                      ) : null}
                      {chargeColSpans.sgst > 0 ? (
                        <Grid.Col span={chargeColSpans.sgst}>
                          <NumberInput
                            placeholder="SGST"
                            hideControls
                            decimalScale={2}
                            fixedDecimalScale
                            {...getAmountNumberInputFormatProps()}
                            readOnly
                            value={
                              isChargeTaxRow(charge) || isChargeTdsRow(charge)
                                ? undefined
                                : (charge.sgst ?? undefined)
                            }
                            styles={{
                              input: {
                                fontSize: "13px",
                                fontFamily: "Inter",
                                height: "36px",
                                backgroundColor: "var(--mantine-color-gray-0)",
                              },
                            }}
                          />
                        </Grid.Col>
                      ) : null}
                      {chargeColSpans.igst > 0 ? (
                        <Grid.Col span={chargeColSpans.igst}>
                          <NumberInput
                            placeholder="IGST"
                            hideControls
                            decimalScale={2}
                            fixedDecimalScale
                            {...getAmountNumberInputFormatProps()}
                            readOnly
                            value={
                              isChargeTaxRow(charge) || isChargeTdsRow(charge)
                                ? undefined
                                : (charge.igst ?? undefined)
                            }
                            styles={{
                              input: {
                                fontSize: "13px",
                                fontFamily: "Inter",
                                height: "36px",
                                backgroundColor: "var(--mantine-color-gray-0)",
                              },
                            }}
                          />
                        </Grid.Col>
                      ) : null}

                      {/* Tax */}
                      {/* <Grid.Col span={0.5} style={{ justifyContent: "center", marginLeft: "10px", }}>
                  <Box
                    style={{
                      display: "flex",
                      alignItems: "center",
                      height: "36px",
                    }}
                  >
                    <Checkbox
                      checked={
                        charge.tax === "true" || charge.tax === true as any
                      }
                      onChange={(e) =>
                        form.setFieldValue(
                          `charges.${index}.tax`,
                          e.currentTarget.checked ? "true" : "false",
                        )
                      }
                      disabled={formFieldsReadOnly}
                      color="#105476"
                      styles={{
                        label: { fontSize: "13px", fontFamily: "Inter" },
                      }}
                    />
                  </Box>
                </Grid.Col> */}

                      {/* Actions */}
                      {!formFieldsReadOnly && (
                        <Grid.Col
                          span={chargeColSpans.actions}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-start",
                          }}
                        >
                          <Group gap={4} wrap="nowrap">
                            {form.values.charges.length > 1 && (
                              <Button
                                radius="sm"
                                px={8}
                                size="sm"
                                variant="light"
                                color="red"
                                onClick={() => {
                                  setChargeErrors((prev) => {
                                    const next: Record<
                                      number,
                                      Record<string, string>
                                    > = {};
                                    Object.entries(prev).forEach(
                                      ([key, value]) => {
                                        const idx = Number(key);
                                        if (Number.isNaN(idx) || idx === index)
                                          return;
                                        next[idx > index ? idx - 1 : idx] =
                                          value;
                                      },
                                    );
                                    return next;
                                  });
                                  const nextRef: Record<
                                    number,
                                    Record<string, unknown> | null
                                  > = {};
                                  Object.entries(
                                    chargeOriginalByIndexRef.current,
                                  ).forEach(([key, value]) => {
                                    const i = Number(key);
                                    if (i < index) nextRef[i] = value;
                                    else if (i > index) nextRef[i - 1] = value;
                                  });
                                  chargeOriginalByIndexRef.current = nextRef;
                                  form.removeListItem("charges", index);
                                }}
                              >
                                <IconTrash size={14} />
                              </Button>
                            )}
                            {form.values.charges.length - 1 === index && (
                              <Button
                                radius="sm"
                                px={8}
                                size="sm"
                                variant="light"
                                color="#105476"
                                onClick={() => {
                                  const newChargeCurrency =
                                    defaultBranchCurrency || "";
                                  const newChargeCurrencyId =
                                    defaultBranchCurrencyId ||
                                    (currencyOptions.find(
                                      (o) =>
                                        (o.label || "").toUpperCase() ===
                                        (newChargeCurrency || "").toUpperCase(),
                                    )?.value ??
                                      "");
                                  const defaultJobNo =
                                    String(charge.job_no ?? "").trim() ||
                                    String(
                                      form.values.charges.find((row) =>
                                        String(row.job_no ?? "").trim(),
                                      )?.job_no ?? "",
                                    ).trim() ||
                                    prefillJobId;
                                  const newIndex = form.values.charges.length;
                                  const initialRoe = isLocalCurrency(
                                    newChargeCurrency,
                                    newChargeCurrencyId,
                                  )
                                    ? 1
                                    : null;
                                  form.insertListItem("charges", {
                                    ...emptyCharge(),
                                    job_no: defaultJobNo,
                                    currency: newChargeCurrency,
                                    currency_id: newChargeCurrencyId,
                                    roe: initialRoe,
                                  });
                                  if (newChargeCurrency) {
                                    void resolveRoeForCurrency(
                                      newChargeCurrency,
                                    ).then((roe) => {
                                      form.setFieldValue(
                                        `charges.${newIndex}.roe`,
                                        roe,
                                      );
                                    });
                                  }
                                }}
                              >
                                <IconPlus size={14} />
                              </Button>
                            )}
                          </Group>
                        </Grid.Col>
                      )}
                    </Grid>
                  ))}

                  {form.values.charges.length > 0 && (
                    <Box
                      mt="xl"
                      p="md"
                      style={{
                        backgroundColor: "#f8f9fa",
                        borderRadius: 8,
                        border: "1px solid #dee2e6",
                      }}
                    >
                      <Grid gutter="md">
                        {isIndiaUser ? (
                          <ChargeTaxTotalsStrip boxes={chargeTaxTotals} />
                        ) : (
                          <Grid.Col span={6}>
                            <Box>
                              <Text size="sm" fw={500} c="dimmed" mb={4}>
                                Local Amount Total
                              </Text>
                              <Text size="lg" fw={600} c="#105476">
                                {formatMoneyAmountForUi(chargesLocalTotal)}
                              </Text>
                            </Box>
                          </Grid.Col>
                        )}
                      </Grid>
                    </Box>
                  )}
                </Box>
              </Tabs.Panel>

              {showSavedTaxTab && (
                <Tabs.Panel value="tax">
                  {gstBreakupLoading && (
                    <Stack align="center" py="xl">
                      <Loader size="md" color="#105476" />
                      <Text size="sm" c="dimmed">
                        Loading GST breakup...
                      </Text>
                    </Stack>
                  )}
                  {!gstBreakupLoading &&
                    !gstBreakup &&
                    chargesTabActive === "tax" &&
                    savedPaymentRequestId && (
                      <Text size="sm" c="dimmed" py="md">
                        {formFieldsReadOnly
                          ? "No tax breakup available."
                          : "Click Calculate GST to load tax breakup."}
                      </Text>
                    )}
                  {!gstBreakupLoading && gstBreakup && (
                    <>
                      <Grid gutter="md" mt="md">
                        <Grid.Col span={3}>
                          <Box>
                            <Text size="sm" fw={500} c="dimmed" mb={4}>
                              IGST Total
                            </Text>
                            <Text size="lg" fw={600} c="#105476">
                              {formatMoneyAmountForUi(
                                gstBreakupTotals.igst_total,
                              )}
                            </Text>
                          </Box>
                        </Grid.Col>
                        <Grid.Col span={3}>
                          <Box>
                            <Text size="sm" fw={500} c="dimmed" mb={4}>
                              CGST Total
                            </Text>
                            <Text size="lg" fw={600} c="#105476">
                              {formatMoneyAmountForUi(
                                gstBreakupTotals.cgst_total,
                              )}
                            </Text>
                          </Box>
                        </Grid.Col>
                        <Grid.Col span={3}>
                          <Box>
                            <Text size="sm" fw={500} c="dimmed" mb={4}>
                              SGST Total
                            </Text>
                            <Text size="lg" fw={600} c="#105476">
                              {formatMoneyAmountForUi(
                                gstBreakupTotals.sgst_total,
                              )}
                            </Text>
                          </Box>
                        </Grid.Col>
                        <Grid.Col span={3}>
                          <Box>
                            <Text size="sm" fw={500} c="dimmed" mb={4}>
                              GST Total
                            </Text>
                            <Text size="lg" fw={600} c="#105476">
                              {formatMoneyAmountForUi(gstBreakupTotals.total)}
                            </Text>
                          </Box>
                        </Grid.Col>
                      </Grid>
                      <ScrollArea mt="md">
                        <Table
                          withTableBorder
                          withColumnBorders
                          striped
                          highlightOnHover
                          style={{ minWidth: 400 }}
                        >
                          <Table.Thead>
                            <Table.Tr>
                              <Table.Th
                                style={{ fontSize: "12px", fontWeight: 600 }}
                              >
                                SAC
                              </Table.Th>
                              <Table.Th
                                style={{ fontSize: "12px", fontWeight: 600 }}
                              >
                                Charge Name
                              </Table.Th>
                              <Table.Th
                                style={{ fontSize: "12px", fontWeight: 600 }}
                              >
                                Rate
                              </Table.Th>
                              <Table.Th
                                style={{ fontSize: "12px", fontWeight: 600 }}
                              >
                                Amount
                              </Table.Th>
                            </Table.Tr>
                          </Table.Thead>
                          <Table.Tbody>
                            {(gstBreakup.sac_wise_totals ?? []).map(
                              (row, idx) => (
                                <Table.Tr key={idx}>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.sac_code ?? "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {formatChargeNameWithCode(
                                      row.charge_name,
                                      row.charge_code,
                                    ) || "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {formatGstBreakupRate(
                                      row.rate,
                                      row.rate_type,
                                    )}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.total_amount != null
                                      ? formatMoneyAmountForUi(
                                          Number(row.total_amount),
                                        )
                                      : "—"}
                                  </Table.Td>
                                </Table.Tr>
                              ),
                            )}
                          </Table.Tbody>
                          <Table.Tfoot>
                            <Table.Tr>
                              <Table.Td style={{ fontSize: "13px" }} />
                              <Table.Td style={{ fontSize: "13px" }} />
                              <Table.Td
                                style={{
                                  fontSize: "13px",
                                  fontWeight: 600,
                                  color: "#105476",
                                }}
                              >
                                Total:
                              </Table.Td>
                              <Table.Td
                                style={{
                                  fontSize: "13px",
                                  fontWeight: 600,
                                  color: "#105476",
                                }}
                              >
                                {formatMoneyAmountForUi(gstBreakupTotals.total)}
                              </Table.Td>
                            </Table.Tr>
                          </Table.Tfoot>
                        </Table>
                      </ScrollArea>
                    </>
                  )}
                  {chargesTabActive === "tax" && !savedPaymentRequestId && (
                    <Text size="sm" c="dimmed" py="md">
                      Click Calculate GST to save and load tax breakup.
                    </Text>
                  )}
                </Tabs.Panel>
              )}
            </Tabs>
          </Box>

          {/* ── Form action buttons ── */}
          <Group justify="space-between" mt="xl">
            <Button
              variant="outline"
              color="#105476"
              onClick={handlePaymentRequestBack}
            >
              Cancel
            </Button>
            <Group gap="sm">
              <Button
                variant="outline"
                color="#105476"
                onClick={() => {
                  const canAttach = !formFieldsReadOnly;
                  if (canAttach && supportingDocuments.length === 0) {
                    setSupportingDocuments([{ name: "", file: null }]);
                  }
                  const newErrors: { [key: number]: string } = {};
                  supportingDocuments.forEach((doc, idx) => {
                    if (doc.file && doc.file.size > MAX_FILE_SIZE) {
                      newErrors[idx] =
                        `File size exceeds 10MB limit. Current size: ${(doc.file.size / (1024 * 1024)).toFixed(2)}MB`;
                    }
                  });
                  setFileErrors(newErrors);
                  openDocumentsModal();
                }}
                disabled={isSubmitting}
              >
                {!formFieldsReadOnly
                  ? "Attach supporting document"
                  : "View supporting document(s)"}
              </Button>
              {!formFieldsReadOnly && (
                <>
                  {showApprovalActions && isEditMode && saveResponse?.id && (
                    <>
                      <Button
                        color="red"
                        leftSection={<IconX size={16} />}
                        loading={isSubmitting}
                        onClick={handleReject}
                      >
                        Reject
                      </Button>
                      <Button
                        color="green"
                        leftSection={<IconCheck size={16} />}
                        loading={isSubmitting}
                        onClick={handleApprove}
                      >
                        Approve
                      </Button>
                    </>
                  )}
                  {/* Keep this as a route-based fallback for existing edit flows. */}
                  {showApprovalActions && !saveResponse?.id && isEditMode && (
                    <Button
                      color="green"
                      leftSection={<IconCheck size={16} />}
                      loading={isSubmitting}
                      onClick={handleApprove}
                    >
                      Approve
                    </Button>
                  )}
                  <Button
                    type="submit"
                    color="#105476"
                    rightSection={<IconChevronRight size={16} />}
                    loading={isSubmitting}
                  >
                    {saveResponse?.id ? "Update" : "Save"}
                  </Button>
                </>
              )}
              {canEditActualInvAfterApproved && (
                <Button
                  type="button"
                  color="#105476"
                  rightSection={<IconChevronRight size={16} />}
                  loading={isSubmitting}
                  onClick={handleUpdateActualInvAfterApproved}
                >
                  Update Actual Invoice
                </Button>
              )}
            </Group>
          </Group>
        </Box>
      </Stack>

      {/* ── Reject Confirmation Modal ── */}
      <Modal
        opened={rejectModalOpened}
        onClose={closeRejectModal}
        title="Reject Payment Request"
        size="md"
        centered
        style={{ fontFamily: "Inter" }}
      >
        <Stack gap="md">
          <Textarea
            label="Rejected Note"
            placeholder="Enter reason for rejection"
            value={form.values.rejected_note}
            onChange={(e) =>
              form.setFieldValue("rejected_note", e.target.value)
            }
            rows={4}
            styles={textareaStyles}
            withAsterisk
          />
          <Group justify="flex-end" gap="sm">
            <Button variant="outline" color="gray" onClick={closeRejectModal}>
              Cancel
            </Button>
            <Button
              color="red"
              leftSection={<IconX size={16} />}
              onClick={confirmReject}
              loading={isSubmitting}
              disabled={!form.values.rejected_note?.trim()}
            >
              Confirm Reject
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* ── Credit-limit Override Confirmation Modal ── */}
      <Modal
        opened={overrideModalOpened}
        onClose={closeOverrideModal}
        title={
          <Group gap="sm" wrap="nowrap">
            <Box
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "#fff7ed",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <IconAlertTriangle size={20} color="#c2410c" />
            </Box>
            <Text
              fw={700}
              size="lg"
              c="#0f172a"
              style={{ fontFamily: "Inter", letterSpacing: "-0.01em" }}
            >
              Credit limit warning
            </Text>
          </Group>
        }
        size="md"
        centered
        radius="md"
        padding="lg"
        styles={{
          header: { marginBottom: 4 },
          title: { width: "100%" },
          body: { paddingTop: 8 },
        }}
      >
        <Stack gap="lg">
          <Box
            p="md"
            style={{
              background: "#fff7ed",
              border: "1px solid #fed7aa",
              borderRadius: 10,
            }}
          >
            <Text
              size="sm"
              c="#7c2d12"
              lh={1.55}
              style={{ whiteSpace: "pre-wrap", fontFamily: "Inter" }}
            >
              {overrideModalMessage}
            </Text>
          </Box>

          <Text size="sm" fw={600} c="#0f172a" style={{ fontFamily: "Inter" }}>
            Do you want to override and send for approval?
          </Text>

          <Group justify="flex-end" gap="sm">
            <Button
              variant="default"
              onClick={closeOverrideModal}
              styles={{ root: { fontFamily: "Inter" } }}
            >
              No
            </Button>
            <Button
              color="#105476"
              leftSection={<IconCheck size={16} />}
              onClick={() => void confirmOverride()}
              loading={isSubmitting}
              styles={{ root: { fontFamily: "Inter" } }}
            >
              Yes
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* ── Supporting Documents Modal ── */}
      <Modal
        opened={documentsModalOpened}
        onClose={closeDocumentsModal}
        title={
          docsReadOnly ? "Supporting Documents" : "Attach Supporting Documents"
        }
        size="xl"
        centered
        style={{ fontFamily: "Inter" }}
      >
        <Stack gap="xs">
          {supportingDocuments.map((doc, index) => (
            <Grid key={index} columns={12} gutter="sm" align="flex-end">
              <Grid.Col span={5.5}>
                <TextInput
                  label="Document Name"
                  placeholder="Enter document name"
                  value={doc.name}
                  disabled={docsReadOnly}
                  onChange={(e) => {
                    const updated = [...supportingDocuments];
                    updated[index] = {
                      ...updated[index],
                      name: e.target.value,
                    };
                    setSupportingDocuments(updated);
                  }}
                />
              </Grid.Col>
              <Grid.Col span={5.5}>
                <Box>
                  <Text size="sm" fw={500} mb={4}>
                    File
                  </Text>
                  <Dropzone
                    onDrop={(files: File[]) => {
                      if (docsReadOnly) return;
                      if (files.length === 0) return;
                      const file = files[0];
                      if (fileErrors[index]) {
                        const newErrors = { ...fileErrors };
                        delete newErrors[index];
                        setFileErrors(newErrors);
                      }
                      if (file.size > MAX_FILE_SIZE) {
                        const newErrors = { ...fileErrors };
                        newErrors[index] =
                          `File size exceeds 10MB limit. Current size: ${(file.size / (1024 * 1024)).toFixed(2)}MB`;
                        setFileErrors(newErrors);
                        ToastNotification({
                          type: "error",
                          message: `File "${file.name}" exceeds 10MB limit`,
                        });
                        return;
                      }
                      const updated = [...supportingDocuments];
                      updated[index] = {
                        ...updated[index],
                        file,
                        document_url: undefined,
                      };
                      setSupportingDocuments(updated);
                    }}
                    onReject={(files: any[]) => {
                      if (docsReadOnly) return;
                      const rejection = files[0];
                      if (
                        rejection?.errors?.some(
                          (e: any) => e.code === "file-too-large",
                        )
                      ) {
                        const newErrors = { ...fileErrors };
                        newErrors[index] = "File size exceeds 10MB limit";
                        setFileErrors(newErrors);
                      }
                    }}
                    maxSize={MAX_FILE_SIZE}
                    accept={undefined}
                    multiple={false}
                    disabled={docsReadOnly}
                    styles={{
                      root: {
                        border: "1px solid var(--mantine-color-gray-4)",
                        borderRadius: "var(--mantine-radius-sm)",
                        backgroundColor: "var(--mantine-color-white)",
                        minHeight: "36px",
                        padding: "0",
                      },
                      inner: {
                        padding: "0",
                        minHeight: "36px",
                      },
                    }}
                  >
                    <Group
                      justify="space-between"
                      gap="xs"
                      px="sm"
                      style={{
                        minHeight: "36px",
                        pointerEvents: "none",
                        cursor: "pointer",
                      }}
                    >
                      <Group gap="xs" style={{ flex: 1, minWidth: 0 }}>
                        {doc.file ? (
                          <>
                            <IconUpload
                              size={16}
                              color="var(--mantine-color-dimmed)"
                            />
                            <Text
                              size="sm"
                              truncate
                              style={{
                                flex: 1,
                                color: "var(--mantine-color-dark)",
                              }}
                            >
                              {doc.file.name}
                            </Text>
                          </>
                        ) : doc.document_url ? (
                          <>
                            <IconDownload
                              size={16}
                              color="var(--mantine-color-blue-6)"
                            />
                            <Text
                              size="sm"
                              truncate
                              style={{
                                flex: 1,
                                color: "var(--mantine-color-blue-6)",
                                cursor: "pointer",
                                textDecoration: "underline",
                                pointerEvents: "auto",
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (
                                  doc.document_url &&
                                  doc.original_document_name
                                ) {
                                  downloadFile(
                                    doc.document_url,
                                    doc.original_document_name,
                                  );
                                }
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.opacity = "0.8";
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.opacity = "1";
                              }}
                            >
                              {doc.original_document_name || "Download file"}
                            </Text>
                          </>
                        ) : (
                          <>
                            <IconUpload
                              size={16}
                              color="var(--mantine-color-dimmed)"
                            />
                            <Text
                              size="sm"
                              c="dimmed"
                              truncate
                              style={{ flex: 1 }}
                            >
                              Drag and drop or click to select file
                            </Text>
                          </>
                        )}
                      </Group>
                      {!docsReadOnly && (doc.file || doc.document_url) && (
                        <Button
                          variant="subtle"
                          color="red"
                          size="xs"
                          p={4}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (fileErrors[index]) {
                              const newErrors = { ...fileErrors };
                              delete newErrors[index];
                              setFileErrors(newErrors);
                            }
                            const updated = [...supportingDocuments];
                            updated[index] = {
                              ...updated[index],
                              file: null,
                              document_url: undefined,
                              document_id: undefined,
                            };
                            setSupportingDocuments(updated);
                          }}
                          style={{ pointerEvents: "auto" }}
                        >
                          <IconX size={14} />
                        </Button>
                      )}
                    </Group>
                  </Dropzone>
                  {fileErrors[index] && (
                    <Text size="xs" c="red" mt={4}>
                      {fileErrors[index]}
                    </Text>
                  )}
                </Box>
              </Grid.Col>
              <Grid.Col span={1}>
                <Button
                  variant="light"
                  color="red"
                  disabled={docsReadOnly}
                  onClick={() => {
                    if (docsReadOnly) return;
                    if (fileErrors[index]) {
                      const newErrors = { ...fileErrors };
                      delete newErrors[index];
                      setFileErrors(newErrors);
                    }
                    if (supportingDocuments.length === 1) {
                      setSupportingDocuments([{ name: "", file: null }]);
                    } else {
                      const updated = supportingDocuments.filter(
                        (_, i) => i !== index,
                      );
                      setSupportingDocuments(updated);
                      const newErrors: { [key: number]: string } = {};
                      Object.keys(fileErrors).forEach((key) => {
                        const keyNum = parseInt(key);
                        if (keyNum < index)
                          newErrors[keyNum] = fileErrors[keyNum];
                        else if (keyNum > index)
                          newErrors[keyNum - 1] = fileErrors[keyNum];
                      });
                      setFileErrors(newErrors);
                    }
                  }}
                >
                  <IconTrash size={16} />
                </Button>
              </Grid.Col>
              <Grid.Col span={1} offset={11}>
                {!docsReadOnly && index === supportingDocuments.length - 1 && (
                  <Button
                    variant="light"
                    color="#105476"
                    onClick={() => {
                      setSupportingDocuments([
                        ...supportingDocuments,
                        { name: "", file: null },
                      ]);
                    }}
                  >
                    <IconPlus size={16} />
                  </Button>
                )}
              </Grid.Col>
            </Grid>
          ))}

          {supportingDocuments.length === 0 && (
            <Button
              variant="light"
              color="#105476"
              leftSection={<IconPlus size={16} />}
              disabled={docsReadOnly}
              onClick={() => {
                if (docsReadOnly) return;
                setSupportingDocuments([{ name: "", file: null }]);
              }}
              fullWidth
            >
              Add Document
            </Button>
          )}

          <Group justify="flex-end" mt="md">
            <Button variant="outline" onClick={closeDocumentsModal}>
              Close
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}

export default PaymentRequest as unknown as FC;

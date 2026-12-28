import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Center,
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
import {
  IconArrowLeft,
  IconChevronRight,
  IconDotsVertical,
  IconEye,
  IconPlus,
  IconTrash,
  IconUpload,
  IconDownload,
  IconListDetails,
  IconX,
} from "@tabler/icons-react";
import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useDisclosure } from "@mantine/hooks";
import { Dropzone } from "@mantine/dropzone";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import EditPageHeadingRow from "../../../components/EditPageHeadingRow";
import { useQuery } from "@tanstack/react-query";
import { URL } from "../../../api/serverUrls";
import { apiCallProtected } from "../../../api/axios";
import {
  Dropdown,
  SearchableSelect,
  SingleDateInput,
  ToastNotification,
} from "../../../components";
import { commonSearchAPI } from "../../../service/searchApi";
import {
  findJobCreateDropdownRow,
  jobCreateDropdownDisplayFormat,
  mapJobCreateDropdownOptions,
} from "../../../utils/jobCreateDropdown";
import { getAPICall } from "../../../service/getApiCall";
import { API_HEADER } from "../../../store/storeKeys";
import { postAPICall } from "../../../service/postApiCall";
import useAuthStore from "../../../store/authStore";
import {
  MAKER_CHECKER_DOCUMENT,
  useCanPostDocuments,
} from "../../../hooks/useCanPostDocuments";
import { useViewAllocationDocs } from "../../../hooks/useViewAllocationDocs";
import { useAccountsDocumentCurrencyRoe } from "../../../hooks/useAccountsDocumentCurrencyRoe";
import {
  formatRoeForAccountsPayload,
  parseRoeForPayload,
  ROE_DECIMAL_PLACES,
} from "../../../utils/exchangeRateRoe";
import {
  getDefaultBranchCountryCode,
  isIndianOutstandingBranch,
  isIndianUserCountry,
} from "../../../utils/userNumberFormat";
import {
  bindMoneyWholeNumberMode,
  clampCurrencyMoneyAmountBound,
  clampGstMoneyAmount,
  clampMoneyAmountBound,
  formatCurrencyAmountForUi,
  formatGstMoneyAmount,
  formatMoneyAmount,
  formatMoneyAmountBound,
  formatMoneyAmountForUi,
  getAmountDecimalScale,
  isVietnamBranchFromUser,
  roundGstMoneyHalfToEven,
  roundGstMoneyToDecimals,
  roundLocalMoneyToDecimals,
} from "../../../utils/nonDecimalMoneyAmount";
import { buildChargeTaxTotals } from "../../../utils/chargeTaxTotals";
import { ChargeTaxTotalsStrip } from "../../../components/ChargeTaxTotalsStrip";
import { getAmountNumberInputFormatProps } from "../../../utils/amountDisplayFormat";
import {
  truncateLocalAmountToTwoDecimals,
  truncatedChargeLocalAmount,
} from "../../../utils/supplierInvoiceChargeLocalRounding";
import { formatDateForUi } from "../../../utils/dateFormat";
import useDateFormat from "../../../hooks/useDateFormat";
import { navigateFinanceReturn } from "../invoices/financeDocumentNavigation";
import {
  mergeEditPageAuditSources,
  appendEditPageAuditPatch,
} from "../../../utils/editPageAuditInfo";
import {
  getApiFailureMessage,
  getServerErrorMessage,
  unwrapApiStatusBody,
} from "../../../utils/apiErrorMessage";
import {
  collectPartyStateOptions,
  extractPartyAddressesFromRecord,
  extractPartyTdsSectionsFromRecord,
  findPrimaryPartyAddress,
  getPartyGstForStateId,
  getPartyGstFromPrimaryAddress,
  isPartyGstUnregistered,
  isPrqGstChargeName,
  isPrqTdsChargeRow,
  isPrqTdsLedgerChargeRow,
  resolvePartyTdsSectionCode,
  resolveStateCodeFromPartyAddress,
  splitPrqChargesForSupplierInvoiceAgentInv,
  type PartyAddressLike,
} from "../../../utils/paymentRequestChargePrefill";
import { hasUploadedSupportingDocument } from "../../../utils/customerVerificationFormData";

const fetchCurrencyMaster = async () => {
  try {
    const response = await getAPICall(`${URL.currencyMaster}`, API_HEADER);
    return response;
  } catch (error) {
    console.error("Error fetching currency master:", error);
    return [];
  }
};

const fetchStateMaster = async () => {
  try {
    const response = await getAPICall(`${URL.state}`, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? response ?? [];
  } catch (error) {
    console.error("Error fetching state master:", error);
    return [];
  }
};

const fetchTdsSectionMaster = async () => {
  try {
    const response = await getAPICall(`${URL.tdsSectionMaster}`, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? response ?? [];
  } catch (error) {
    console.error("Error fetching TDS section master:", error);
    return [];
  }
};

const fetchDaybookByType = async (
  documentType: "CRJ" | "CRJREV",
): Promise<unknown[]> => {
  try {
    const payload = { filters: { document_type: documentType } };
    const response = await postAPICall(URL.daybook, payload, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? [];
  } catch (error) {
    console.error("Error fetching daybook:", error);
    return [];
  }
};

const fetchChargeMaster = async () => {
  try {
    const response = await postAPICall(
      URL.chargeMasterFilter,
      { filters: {} },
      API_HEADER,
    );
    return (response as { data?: unknown[] })?.data ?? [];
  } catch (error) {
    console.error("Error fetching charge master:", error);
    return [];
  }
};

// GET job-create dropdown list (shipment_id, service_id for get-effective-sac)
const fetchJobCreate = async () => {
  try {
    const response = await getAPICall(URL.filterJobCreate, API_HEADER);
    return (
      (response as { data?: { shipment_id?: string; service_id?: number }[] })
        ?.data ?? []
    );
  } catch (error) {
    console.error("Error fetching job-create:", error);
    return [];
  }
};

// Fetch effective SAC for charge + service: POST { items: [{ charge_id, service_id }] }
const fetchGetEffectiveSac = async (
  items: { charge_id: number; service_id: number }[],
) => {
  try {
    const response = await postAPICall(
      URL.gstChargeMappingGetEffectiveSac,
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
            sac_name?: string | null;
            error?: string;
          }>;
        }
      )?.data ?? []
    );
  } catch (error) {
    console.error("Error fetching get-effective-sac:", error);
    return [];
  }
};

const CRN_OPTIONS = [
  { value: "Cost", label: "Cost" },
  { value: "Revenue", label: "Revenue" },
  { value: "Neutral", label: "Neutral" },
];

type ChargeRow = {
  id?: number;
  account_id?: number | null;
  account_code: string;
  account_name?: string;
  subledger_code: string;
  CRN: string;
  narration: string;
  shipment_no: string;
  charge_id: number | null;
  charge_name?: string;
  /** Charge master code when returned by API (e.g. VAT). */
  charge_code?: string;
  /** ChargeMaster.tax from the database; drives the totals strip. */
  is_tax?: boolean;
  /** GST breakup rows appended by Calculate GST do not require shipment no. */
  is_gst_breakup?: boolean;
  currency_id: number | null;
  roe: number | null;
  amount: number | null;
  amount_in_local: number | null;
  tax_code: string;
  Dr_Cr: "Cr" | "Dr";
  /** Same-row GST (India) / VAT (overseas uses igst* only). */
  igst_rate: number | null;
  igst: number | null;
  cgst_rate: number | null;
  cgst: number | null;
  sgst_rate: number | null;
  sgst: number | null;
};

type SupportingDocument = {
  name: string;
  file: File | null;
  document_url?: string;
  document_id?: number;
  original_document_name?: string;
};

type SupplierInvoiceFormValues = {
  cbp_number: string;
  cost_center: string;
  day_book_id: string;
  date: Date | null;
  due_date: Date | null;
  creditor_agent: string;
  agent_code: string;
  state_id: string;
  tds_section_code: string;
  note: string;
  narration: string;
  fapiao_no: string;
  customer_gst_no: string;
  location_gst_no: string;
  type: "INV" | "CRN";
  proforma_no: string;
  proforma_date: Date | null;
  Inv_Crn_note: Date | null;
  Inv_Crn_no: string;
  roe: number | null;
  currency_id: string;
  taxable_amount: number | null;
  non_taxable_amount: number | null;
  cgst_amount: number | null;
  sgst_amount: number | null;
  igst_amount: number | null;
  Inv_crn_amount: number | null;
  approved_amount: number | null;
  difference_amount: number | null;
  status: string;
  Dr_Cr: "Cr" | "Dr"; // Sent in payload; no UI field. Supplier Invoice = "Dr", Reverse = "Cr"
  charges_data: ChargeRow[];
  supporting_documents: SupportingDocument[];
};

type SupplierInvoicePrefillFromJob = {
  source: "air-import-job" | "service-job";
  /** Job id (e.g. JB-2604-0008) used to build common shipment options */
  job_id?: string;
  charges?: Array<{
    // shipment_no will be pre-decided by caller based on rules (job vs house)
    shipment_no: string;
    charge_id: number | null;
    charge_name?: string;
    currency_id?: string | number | null;
    roe?: string | number | null;
    amount?: string | number | null;
    // Optional: propagate supplier fields for debugging/display in caller only
    supplier_code?: string;
    supplier_name?: string;
  }>;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;
  const d = new Date(value as string);
  return isNaN(d.getTime()) ? null : d;
}

const AMOUNT_MAX = 9999999999999.99; // 13 digits + 2 decimals = 15 digits max

function clampAmount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value))
    return value === undefined ? null : value;
  const rounded = clampCurrencyMoneyAmountBound(value);
  if (rounded == null) return null;
  if (Math.abs(rounded) > AMOUNT_MAX)
    return rounded > 0 ? AMOUNT_MAX : -AMOUNT_MAX;
  return rounded;
}

/** Local amounts: whole numbers for Vietnam branch; else 2 decimals. */
function clampLocalAmount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value))
    return value === undefined ? null : value;
  const rounded = clampMoneyAmountBound(value);
  if (rounded == null) return null;
  if (Math.abs(rounded) > AMOUNT_MAX)
    return rounded > 0 ? AMOUNT_MAX : -AMOUNT_MAX;
  return rounded;
}

/**
 * Operational charge local amount: amount × ROE, keeping the first two
 * decimal places (484.2677 → 484.26). Round-off versus Inv/CRN is a
 * separate charge entered by the user.
 */
function computeChargeLocalAmount(
  amount: number | null | undefined,
  roe: number | null | undefined,
): number | null {
  return truncatedChargeLocalAmount(amount, roe);
}

/**
 * Inv/Crn Amount = (taxable + non-taxable) × ROE + GST/VAT.
 * Keep the first two decimal places; do not round (71015.125 → 71015.12).
 */
function computeInvCrnAmountFromHeader(
  taxable: number,
  nonTaxable: number,
  roe: number,
  gstOrVat: number,
): number {
  const raw = (taxable + nonTaxable) * roe + gstOrVat;
  const truncated = truncateLocalAmountToTwoDecimals(raw) ?? 0;
  if (Math.abs(truncated) > AMOUNT_MAX) {
    return truncated > 0 ? AMOUNT_MAX : -AMOUNT_MAX;
  }
  return truncated;
}

function headerGstOrVatAmount(
  cgst: unknown,
  sgst: unknown,
  igst: unknown,
): number {
  const n = (v: unknown) => {
    if (v == null || v === "") return 0;
    const parsed = typeof v === "number" ? v : parseFloat(String(v));
    return Number.isFinite(parsed) ? parsed : 0;
  };
  return n(cgst) + n(sgst) + n(igst);
}

/** Approved Amount = |sum(Dr) − sum(Cr)| of truncated charge local amounts. */
function computeApprovedAmountFromCharges(
  charges: ChargeRow[],
  options: { isIndiaUser: boolean },
): number {
  const hasVatBreakupRows = charges.some((row) =>
    isSupplierVatBreakupRow(row),
  );
  const netLocal = round2(
    charges.reduce((acc, row) => {
      const amt =
        truncateLocalAmountToTwoDecimals(
          row.amount_in_local == null ? 0 : Number(row.amount_in_local),
        ) ?? 0;
      const tax =
        !options.isIndiaUser && !hasVatBreakupRows
          ? Number(row.igst ?? 0) || 0
          : 0;
      const total = amt + tax;
      if (!total) return acc;
      return row.Dr_Cr === "Cr" ? acc - total : acc + total;
    }, 0),
  );
  return clampLocalAmount(Math.abs(netLocal)) ?? 0;
}

function toLocalAmount(
  value: number | string | null | undefined,
): number | null {
  const rounded = roundLocalMoneyToDecimals(value);
  return rounded == null || !Number.isFinite(rounded) ? null : rounded;
}

/** CGST/SGST/IGST: always 2 dp with half-to-even (never Vietnam whole numbers). */
function toGstAmount(
  value: number | string | null | undefined,
): number | null {
  const rounded = roundGstMoneyToDecimals(value);
  return rounded == null || !Number.isFinite(rounded) ? null : rounded;
}

function clampGstAmount(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value))
    return value === undefined ? null : value;
  const rounded = clampGstMoneyAmount(value);
  if (rounded == null) return null;
  if (Math.abs(rounded) > AMOUNT_MAX)
    return rounded > 0 ? AMOUNT_MAX : -AMOUNT_MAX;
  return rounded;
}

function formatGstAmountToTwoDecimals(
  value: number | null | undefined,
): string {
  if (value == null || !Number.isFinite(value)) {
    return formatGstMoneyAmount(0);
  }
  return formatGstMoneyAmount(clampGstAmount(value));
}

function parseOptionalNumber(
  value: number | string | null | undefined,
): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "string" ? parseFloat(value) : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** VAT amount = local amount × VAT rate / 100. Null rate or local → null. */
function calcChargeVatAmount(
  localAmount: number | null | undefined,
  vatRate: number | null | undefined,
): number | null {
  if (
    localAmount == null ||
    vatRate == null ||
    !Number.isFinite(localAmount) ||
    !Number.isFinite(vatRate)
  ) {
    return null;
  }
  // Tax base stays display-rounded so VAT is unchanged by raw FX locals.
  const taxBase = clampLocalAmount(localAmount) ?? 0;
  return clampLocalAmount((taxBase * vatRate) / 100);
}

/** Empty same-row GST fields for new / tax / TDS charge rows. */
const EMPTY_SAME_ROW_GST = {
  igst_rate: null as number | null,
  igst: null as number | null,
  cgst_rate: null as number | null,
  cgst: null as number | null,
  sgst_rate: null as number | null,
  sgst: null as number | null,
};

type GstRatesBySacResponse = {
  igst_percent?: number | string | null;
  cgst_percent?: number | string | null;
  sgst_percent?: number | string | null;
  same_state?: boolean | string | null;
};

type GstRates = {
  igst: number | null;
  cgst: number | null;
  sgst: number | null;
  same_state: boolean;
};

const fetchGstRatesByStateSac = async (payload: {
  state_id: number;
  sac_code: string;
}) => {
  return postAPICall("invoice/gst-rates-by-state-sac/", payload, API_HEADER);
};

function parseGstRatesPayload(res: unknown): GstRates | null {
  const resObj = res as {
    data?: { data?: GstRatesBySacResponse; [k: string]: unknown };
    [k: string]: unknown;
  };
  const payload = resObj?.data?.data ?? resObj?.data ?? res;
  const data = payload as GstRatesBySacResponse | null | undefined;
  if (!data || typeof data !== "object") return null;
  const igstRaw = data.igst_percent;
  const cgstRaw = data.cgst_percent;
  const sgstRaw = data.sgst_percent;
  const igst = igstRaw == null || igstRaw === "" ? null : Number(igstRaw);
  const cgst = cgstRaw == null || cgstRaw === "" ? null : Number(cgstRaw);
  const sgst = sgstRaw == null || sgstRaw === "" ? null : Number(sgstRaw);
  const parsedIgst = Number.isFinite(igst as number) ? (igst as number) : null;
  const parsedCgst = Number.isFinite(cgst as number) ? (cgst as number) : null;
  const parsedSgst = Number.isFinite(sgst as number) ? (sgst as number) : null;
  // No positive rate (null or 0%) → treat as no GST mapping; do not tax.
  if (
    (parsedIgst == null || parsedIgst <= 0) &&
    (parsedCgst == null || parsedCgst <= 0) &&
    (parsedSgst == null || parsedSgst <= 0)
  ) {
    return null;
  }
  const rawSame = data.same_state;
  let same_state = false;
  if (rawSame === true || rawSame === "true" || rawSame === "True") {
    same_state = true;
  } else if (rawSame === false || rawSame === "false" || rawSame === "False") {
    same_state = false;
  } else if ((parsedCgst ?? 0) > 0 || (parsedSgst ?? 0) > 0) {
    same_state = true;
  } else if ((parsedIgst ?? 0) > 0) {
    same_state = false;
  }
  return {
    igst: parsedIgst,
    cgst: parsedCgst,
    sgst: parsedSgst,
    same_state,
  };
}

/** Invoice-parity: local × rate / 100 onto the same operational charge. */
function computeSameRowGstAmounts(
  localAmount: number,
  rates: GstRates | null,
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
  // Tax base: normal 2 dp. GST amounts: half-to-even so 6705.585 → 6705.58.
  const taxBase = clampAmount(localAmount) ?? 0;
  const igstAmt =
    sameState || igstRate <= 0
      ? 0
      : clampGstAmount((taxBase * Number(igstRate)) / 100);
  const cgstAmt =
    !sameState || cgstRate <= 0
      ? 0
      : clampGstAmount((taxBase * Number(cgstRate)) / 100);
  const sgstAmt =
    !sameState || sgstRate <= 0
      ? 0
      : clampGstAmount((taxBase * Number(sgstRate)) / 100);
  // Keep only situation-relevant rates so UI same-state detection cannot
  // see leftover CGST/SGST/IGST percents from the rates API at once.
  return {
    igst_rate: sameState ? 0 : igstRate,
    cgst_rate: sameState ? cgstRate : 0,
    sgst_rate: sameState ? sgstRate : 0,
    igst: igstAmt,
    cgst: cgstAmt,
    sgst: sgstAmt,
  };
}

/** VAT/GST breakup from calculate-gst-breakup — Invoice Tax-tab shape. */
type SupplierTaxBreakup = {
  vat?: boolean;
  percentage_wise_totals?: Array<{
    is_tax?: boolean;
    charge_id?: number;
    charge_name?: string;
    charge_code?: string;
    vat_charge_id?: number;
    vat_charge_name?: string;
    vat_charge_code?: string;
    rate_name?: string;
    rate?: number;
    tax_rate?: number;
    rate_type?: string;
    taxable_total?: number;
    amount_in_local?: number;
    account_code?: string;
    account_name?: string;
    subledger_code?: string;
    narration?: string;
    currency_id?: number;
    roe?: number;
    Dr_Cr?: string;
  }>;
  sac_wise_totals?: Array<{
    is_tax?: boolean;
    charge_id?: number;
    charge_name?: string;
    sac_code?: string;
    rate?: number;
    rate_name?: string;
    total_amount?: number;
    amount_in_local?: number;
    account_code?: string;
    account_name?: string;
    subledger_code?: string;
    narration?: string;
    shipment_no?: string;
    currency_id?: number;
    roe?: number;
    Dr_Cr?: string;
  }>;
  cgst_total?: string | number;
  sgst_total?: string | number;
  igst_total?: string | number;
  vat_total?: string;
  total?: string;
};

async function fetchSupplierTaxBreakup(
  payload: {
    supplier_invoice_id?: number;
    reverse_supplier_invoice_id?: number;
  },
  options?: { vat?: boolean },
): Promise<SupplierTaxBreakup> {
  const response = await postAPICall(
    URL.invoiceCalculateGstBreakup,
    { ...payload, ...(options?.vat ? { vat: true } : {}) },
    API_HEADER,
  );
  const raw = response as { data?: SupplierTaxBreakup; [k: string]: unknown };
  return (raw?.data ?? response) as SupplierTaxBreakup;
}

/** Appended VAT ChargeMaster rows (Invoice post pattern) / name+code detect. */
function isSupplierVatBreakupRow(row: {
  charge_name?: string;
  charge_code?: string;
  is_gst_breakup?: boolean;
}): boolean {
  const code = String(row.charge_code ?? "")
    .trim()
    .toUpperCase();
  if (code === "VAT") return true;
  const name = String(row.charge_name ?? "")
    .trim()
    .toUpperCase();
  if (!name) return false;
  return (
    name === "VAT" ||
    name.includes("VALUE ADDED TAX") ||
    name.includes("VAT") ||
    (row.is_gst_breakup === true && name.includes("VAT"))
  );
}

type AmountCalcBaselineInput = {
  taxable_amount: number | null;
  non_taxable_amount: number | null;
  cgst_amount: number | null;
  sgst_amount: number | null;
  igst_amount: number | null;
  roe: number | null;
  charges_data: ChargeRow[];
};

function buildAmountCalcBaseline(values: AmountCalcBaselineInput): string {
  const agentPart = [
    values.taxable_amount,
    values.non_taxable_amount,
    values.cgst_amount,
    values.sgst_amount,
    values.igst_amount,
    values.roe,
  ].join("|");
  const chargesPart = (values.charges_data ?? [])
    .map(
      (c) =>
        `${c.amount ?? ""}-${c.roe ?? ""}-${c.Dr_Cr ?? ""}-${c.igst_rate ?? ""}-${c.igst ?? ""}`,
    )
    .join(";");
  return `${agentPart}::${chargesPart}`;
}

function formatAmountToTwoDecimals(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) {
    return formatMoneyAmount(0, false);
  }
  const clamped = clampAmount(value);
  return formatMoneyAmount(clamped ?? 0, false);
}

function formatLocalAmount(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) {
    return formatMoneyAmountBound(0);
  }
  const clamped = clampLocalAmount(value);
  return formatMoneyAmountBound(clamped ?? 0);
}

/** YYYY-MM-DD for supplier invoice API payloads (local calendar day) */
function formatDDMMYYYY(d: Date): string {
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${year}-${month}-${day}`;
}

type SezStatusResult = {
  sez: boolean;
  credit_day: number | null;
  credit_amount: number | null;
  sez_valid_date: string | null;
};

const EMPTY_SEZ_STATUS: SezStatusResult = {
  sez: false,
  credit_day: null,
  credit_amount: null,
  sez_valid_date: null,
};

const fetchCheckSezStatus = async (payload: {
  customer_code: string;
  address: string;
  document_date?: string;
  service_id?: number | null;
  branch_id?: number | null;
  country_id?: number | null;
}): Promise<SezStatusResult> => {
  try {
    const body: {
      customer_code: string;
      address: string;
      document_date?: string;
      service_id?: number;
      branch_id?: number;
      country_id?: number;
    } = {
      customer_code: payload.customer_code,
      address: payload.address,
    };
    if (payload.document_date) {
      body.document_date = payload.document_date;
    }
    if (payload.service_id != null && Number.isFinite(Number(payload.service_id))) {
      body.service_id = Number(payload.service_id);
    }
    if (payload.branch_id != null && Number.isFinite(Number(payload.branch_id))) {
      body.branch_id = Number(payload.branch_id);
    }
    if (
      payload.country_id != null &&
      Number.isFinite(Number(payload.country_id))
    ) {
      body.country_id = Number(payload.country_id);
    }
    const response = await postAPICall(URL.checkSezStatus, body, API_HEADER);
    const root = response as {
      sez?: unknown;
      credit_day?: unknown;
      credit_amount?: unknown;
      sez_valid_date?: unknown;
      data?: {
        sez?: unknown;
        credit_day?: unknown;
        credit_amount?: unknown;
        sez_valid_date?: unknown;
      };
    };
    const data = root?.data && typeof root.data === "object" ? root.data : root;
    const creditRaw = data?.credit_day ?? root?.credit_day;
    const creditDayNum =
      creditRaw == null || creditRaw === "" ? null : Number(creditRaw);
    const amountRaw = data?.credit_amount ?? root?.credit_amount;
    const creditAmountNum =
      amountRaw == null || amountRaw === "" ? null : Number(amountRaw);
    const sezValid = data?.sez_valid_date ?? root?.sez_valid_date;
    return {
      sez: Boolean(data?.sez ?? root?.sez),
      credit_day:
        creditDayNum != null && Number.isFinite(creditDayNum)
          ? creditDayNum
          : null,
      credit_amount:
        creditAmountNum != null && Number.isFinite(creditAmountNum)
          ? creditAmountNum
          : null,
      sez_valid_date:
        sezValid != null && String(sezValid).trim() !== ""
          ? String(sezValid)
          : null,
    };
  } catch (error) {
    console.error("Error checking SEZ status:", error);
    return EMPTY_SEZ_STATUS;
  }
};

/** Due date = document date + credit days; credit_day 0 keeps document date. */
function dueDateFromDocumentAndCredit(
  documentDate: Date,
  creditDay: number,
): Date {
  const base = new Date(
    documentDate.getFullYear(),
    documentDate.getMonth(),
    documentDate.getDate(),
  );
  const days = Number(creditDay);
  if (!Number.isFinite(days) || days <= 0) return base;
  base.setDate(base.getDate() + days);
  return base;
}

function normalizeDrCr(value: unknown): "Dr" | "Cr" {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase();
  if (raw === "CR" || raw === "CREDIT") return "Cr";
  if (raw === "DR" || raw === "DEBIT") return "Dr";
  return "Dr";
}

function invertNormalizedDrCr(value: "Dr" | "Cr"): "Dr" | "Cr" {
  return value === "Dr" ? "Cr" : "Dr";
}

function isGstChargeRow(chargeName: unknown): boolean {
  return isPrqGstChargeName(chargeName);
}

type ChargeGstKind = "IGST" | "CGST" | "SGST";

function resolveSupplierGstKind(chargeName: unknown): ChargeGstKind | null {
  const name = String(chargeName ?? "").trim().toUpperCase();
  if (!name) return null;
  if (name === "IGST" || name.includes("INTEGRATED GOODS")) return "IGST";
  if (name === "CGST" || name.includes("CENTRAL GOODS")) return "CGST";
  if (name === "SGST" || name.includes("STATE GOODS")) return "SGST";
  return null;
}

/** GST/VAT tax lines (appended by Calculate GST / post VAT) are charges without a shipment. */
function isSupplierGstChargeRow(row: {
  charge_id?: number | null;
  charge_name?: string;
  charge_code?: string;
  is_gst_breakup?: boolean;
  CRN?: string;
  shipment_no?: string;
  account_code?: string;
  account_name?: string;
}): boolean {
  if (row.is_gst_breakup) return true;
  if (isSupplierVatBreakupRow(row)) return true;
  if (
    isGstChargeRow(row.charge_name) ||
    resolveSupplierGstKind(row.charge_name) != null
  ) {
    return true;
  }
  const shipmentEmpty = String(row.shipment_no ?? "").trim() === "";
  const accountFilled =
    String(row.account_code ?? "").trim() !== "" ||
    String(row.account_name ?? "").trim() !== "";
  return (
    row.charge_id != null &&
    shipmentEmpty &&
    accountFilled &&
    String(row.CRN ?? "").trim().toLowerCase() === "neutral"
  );
}

/** True when same-row GST or India GST ChargeMaster rows are already present. */
function chargesHaveManualGstApplied(charges: ChargeRow[]): boolean {
  return charges.some((c) => {
    if (isSupplierVatBreakupRow(c)) return false;
    if (isSupplierGstChargeRow(c)) return true;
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

/** TDS ledger rows: no charge_id, account filled, empty CRN, not GST (PRQ/SI parity). */
function isSupplierTdsChargeRow(row: {
  charge_id?: number | null;
  charge_name?: string;
  account_code?: string;
  is_gst_breakup?: boolean;
  CRN?: string;
  shipment_no?: string;
  account_name?: string;
  charge_code?: string;
  tax_code?: string;
}): boolean {
  if (isSupplierGstChargeRow(row)) return false;
  // Account + SAC operational rows are taxable (same-row GST), not TDS ledger.
  if (String(row.tax_code ?? "").trim() !== "") return false;
  // Direct-account operational rows keep CRN Cost/Revenue/Neutral.
  // TDS calc rows intentionally leave CRN empty — do not treat account-only
  // operational charges as TDS or Calculate TDS will drop them on merge.
  const crn = String(row.CRN ?? "").trim().toLowerCase();
  if (crn === "cost" || crn === "revenue" || crn === "neutral") return false;
  return isPrqTdsChargeRow({
    charge_id: row.charge_id,
    account_code: row.account_code,
    charge_name: row.charge_name,
  });
}

/** GST/VAT breakup rows keep API/breakup locals; all other rows sync from amount × ROE. */
function shouldPreserveChargeLocalAmount(row: {
  charge_id?: number | null;
  charge_name?: string;
  charge_code?: string;
  is_gst_breakup?: boolean;
  CRN?: string;
  shipment_no?: string;
  account_code?: string;
  account_name?: string;
}): boolean {
  return isSupplierVatBreakupRow(row) || isSupplierGstChargeRow(row);
}

function hasStoredChargeLocalAmount(
  value: number | null | undefined,
): boolean {
  return value != null && Number.isFinite(Number(value)) && Number(value) !== 0;
}

function withSyncedChargeLocalAmount<T extends ChargeRow>(row: T): T {
  if (shouldPreserveChargeLocalAmount(row)) return row;
  // Keep API / PRQ / grid locals (e.g. 2,130.75). Truncate amount × ROE only
  // when local is missing or a stale zero.
  if (hasStoredChargeLocalAmount(row.amount_in_local)) return row;
  const local = computeChargeLocalAmount(row.amount, row.roe);
  if (local === (row.amount_in_local ?? null)) return row;
  return { ...row, amount_in_local: local };
}

/**
 * India only: fetch GST rates by state+SAC and write cgst/sgst/igst onto
 * operational charge rows (Invoice pattern). Skips GST/VAT/TDS breakup rows.
 * SEZ → zero rates/amounts (Invoice parity).
 */
async function enrichChargesWithSameRowGst(
  charges: ChargeRow[],
  stateId: number | null,
  options?: { hasSez?: boolean },
): Promise<ChargeRow[]> {
  const hasSez = options?.hasSez === true;
  if (
    !hasSez &&
    (stateId == null || !Number.isFinite(stateId) || stateId <= 0)
  ) {
    return charges;
  }
  const cache = new Map<string, GstRates | null>();
  const zeroRates: GstRates = {
    igst: 0,
    cgst: 0,
    sgst: 0,
    same_state: false,
  };
  return Promise.all(
    charges.map(async (c) => {
      if (isSupplierGstChargeRow(c)) {
        return { ...c, ...EMPTY_SAME_ROW_GST };
      }
      // Always derive local from amount × ROE so async GST enrich cannot
      // re-apply a stale amount_in_local=0 snapshot over a corrected row.
      const synced = withSyncedChargeLocalAmount(c);
      // No SAC → clear same-row GST (account + SAC rows fetch like charge rows).
      const sac = String(c.tax_code ?? "").trim();
      if (!sac) {
        return { ...synced, ...EMPTY_SAME_ROW_GST };
      }
      // Display-round local first; GST itself uses half-to-even in computeSameRowGstAmounts.
      const local = clampAmount(synced.amount_in_local ?? 0) ?? 0;
      if (hasSez) {
        return { ...synced, ...computeSameRowGstAmounts(local, zeroRates) };
      }
      let rates = cache.get(sac);
      if (rates === undefined) {
        try {
          const res = await fetchGstRatesByStateSac({
            state_id: stateId as number,
            sac_code: sac,
          });
          rates = parseGstRatesPayload(res);
        } catch {
          rates = null;
        }
        cache.set(sac, rates);
      }
      // Null/0% mapping → clear GST; do not write zero tax as if calculated.
      if (!rates) {
        return { ...synced, ...EMPTY_SAME_ROW_GST };
      }
      return { ...synced, ...computeSameRowGstAmounts(local, rates) };
    }),
  );
}

function signedByDrCr(
  amount: number,
  drCr: "Dr" | "Cr" | null | undefined,
  netDirection: "drMinusCr" | "crMinusDr",
): number {
  if (!Number.isFinite(amount)) return 0;
  const isDr = drCr === "Dr";
  if (netDirection === "drMinusCr") return isDr ? amount : -amount;
  return isDr ? -amount : amount;
}

function resolveDaybookLabelFromPaidToType(paidToType: unknown): string {
  const type = String(paidToType ?? "")
    .trim()
    .toLowerCase();
  if (type === "agent") return "OVERSEAS CRJ";
  return "LOCAL CRJ";
}

function mapPaymentRequestChargeToSupplierRow(
  c: Record<string, unknown>,
): ChargeRow {
  const chargeName = String(c.charge_name ?? "").trim();
  const accountCode = String(c.account_code ?? "").trim();
  const accountName = String(c.account_name ?? "").trim();
  const isGstRow = isGstChargeRow(chargeName);
  // Direct-account PRQ rows (no charge_id, account filled, SAC/qty/amt-unit)
  // are operational — keep CRN "Cost" so they are not treated as TDS ledger
  // rows downstream. Only genuine TDS rows get the blank CRN.
  const isTdsRow = isPrqTdsLedgerChargeRow(c);
  const rawDrCr =
    c.Dr_Cr ?? c.Dr_cr ?? c.dr_cr ?? c.cn_r ?? c.cr_dr ?? c.Cr_Dr;
  const roe =
    parseRoeForPayload(
      c.roe as string | number | null | undefined,
    ) ?? null;
  const amount =
    c.amount != null && c.amount !== ""
      ? parseFloat(String(c.amount)) || null
      : null;
  const apiLocal =
    c.local_amount != null && c.local_amount !== ""
      ? parseFloat(String(c.local_amount)) || null
      : c.amount_in_local != null && c.amount_in_local !== ""
        ? parseFloat(String(c.amount_in_local)) || null
        : null;

  return {
    CRN: isGstRow ? "Neutral" : isTdsRow ? "" : "Cost",
    account_id:
      c.account_id != null && c.account_id !== ""
        ? Number(c.account_id)
        : null,
    account_code: accountCode,
    account_name: accountName,
    subledger_code: String(c.subledger_code ?? ""),
    narration: String(c.narration ?? ""),
    shipment_no: String(c.job_no ?? c.job_id ?? c.shipment_no ?? ""),
    charge_id:
      c.charge_id != null && c.charge_id !== ""
        ? Number(c.charge_id)
        : null,
    charge_name: chargeName,
    charge_code: String(c.charge_code ?? "").trim() || undefined,
    is_tax: c.is_tax === true,
    is_gst_breakup: isGstRow,
    currency_id: c.currency_id != null ? Number(c.currency_id) : null,
    roe,
    amount,
    amount_in_local: isGstRow
      ? apiLocal
      : apiLocal ?? computeChargeLocalAmount(amount, roe),
    tax_code: String(c.sac_code ?? c.tax_code ?? ""),
    igst_rate: parseOptionalNumber(
      c.igst_rate as string | number | null | undefined,
    ),
    igst: toGstAmount(c.igst as string | number | null | undefined),
    cgst_rate: parseOptionalNumber(
      c.cgst_rate as string | number | null | undefined,
    ),
    cgst: toGstAmount(c.cgst as string | number | null | undefined),
    sgst_rate: parseOptionalNumber(
      c.sgst_rate as string | number | null | undefined,
    ),
    sgst: toGstAmount(c.sgst as string | number | null | undefined),
    // Preserve Dr/Cr exactly as returned by the payment request.
    Dr_Cr: normalizeDrCr(rawDrCr),
  };
}

function parseDateOnly(s: string | null | undefined): Date | null {
  if (s == null || String(s).trim() === "") return null;
  const trimmed = String(s).trim();

  // Accept YYYY-MM-DD or DD-MM-YYYY (list endpoints are inconsistent across modules).
  const p = trimmed.split("-");
  if (p.length !== 3) return null;

  const a = String(p[0] ?? "").trim();
  const b = String(p[1] ?? "").trim();
  const c = String(p[2] ?? "").trim();

  // If it looks like ISO date-time (e.g. 2026-05-28T11:44:47Z), defer to normalizeDate.
  if (c.includes("T") || c.includes(":")) {
    return normalizeDate(trimmed);
  }

  let y: number;
  let m: number;
  let d: number;
  if (a.length === 4) {
    // YYYY-MM-DD
    y = parseInt(a, 10);
    m = parseInt(b, 10) - 1;
    d = parseInt(c, 10);
  } else {
    // DD-MM-YYYY
    d = parseInt(a, 10);
    m = parseInt(b, 10) - 1;
    y = parseInt(c, 10);
  }

  if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(y))
    return null;
  const date = new Date(y, m, d);
  return isNaN(date.getTime()) ? null : date;
}

type ApiCharge = {
  is_tax?: boolean;
  id?: number;
  account_id?: number;
  account_code?: string;
  gl_account_code?: string; // list API may return either
  account_name?: string;
  subledger_code?: string;
  sl_code?: string;
  CRN?: string;
  narration?: string;
  shipment_no?: string;
  job_no?: string;
  job_id?: string;
  charge_id?: number;
  charge_name?: string;
  charge_code?: string;
  currency_id?: number;
  roe?: number | string;
  amount?: number | string;
  amount_in_local?: number | string;
  tax_code?: string;
  Dr_Cr?: string;
  igst_rate?: number | string;
  igst?: number | string;
  cgst_rate?: number | string;
  cgst?: number | string;
  sgst_rate?: number | string;
  sgst?: number | string;
};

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

function clearCrjChargeRowAccountFields(
  index: number,
  setFieldValue: (path: string, value: unknown) => void,
) {
  setFieldValue(`charges_data.${index}.account_id`, null);
  setFieldValue(`charges_data.${index}.account_code`, "");
  setFieldValue(`charges_data.${index}.account_name`, "");
  setFieldValue(`charges_data.${index}.subledger_code`, "");
}

function applyCrjChargeAccountFieldsToRow(
  index: number,
  originalData: Record<string, unknown> | null | undefined,
  setFieldValue: (path: string, value: unknown) => void,
) {
  const accountFields = mapAccountFieldsFromChargeOriginal(originalData);
  setFieldValue(`charges_data.${index}.account_id`, accountFields.account_id);
  setFieldValue(
    `charges_data.${index}.account_code`,
    accountFields.account_code,
  );
  setFieldValue(
    `charges_data.${index}.account_name`,
    accountFields.account_name,
  );
  setFieldValue(
    `charges_data.${index}.subledger_code`,
    accountFields.subledger_code,
  );
}

/** Invoice row from list API (filter/supplier-invoice) — used for View/Edit from list. Same shape as list response item. */
type SupplierInvoiceListItem = Record<string, unknown> & {
  id?: number;
  charges?: ApiCharge[];
};

/** Unwrap supplier-invoice GET/filter payload (object or single-item `data` array). */
function resolveSupplierInvoiceApiRecord(
  raw: unknown,
): Record<string, unknown> | null {
  const rawData = (raw as { data?: unknown })?.data ?? raw;
  let record: unknown =
    rawData &&
    typeof rawData === "object" &&
    "data" in (rawData as Record<string, unknown>) &&
    (rawData as { data?: unknown }).data != null &&
    typeof (rawData as { data?: unknown }).data === "object"
      ? (rawData as { data?: unknown }).data
      : rawData && typeof rawData === "object"
        ? rawData
        : null;
  if (Array.isArray(record)) {
    record = record.length > 0 ? record[0] : null;
  }
  return record && typeof record === "object" && !Array.isArray(record)
    ? (record as Record<string, unknown>)
    : null;
}

/** API may return boolean, 0/1, or string flags for overseas (agent) CRJ. */
function parseIsAgentFromInvoiceRecord(record: unknown): boolean | undefined {
  if (record == null || typeof record !== "object") return undefined;
  const v = (record as Record<string, unknown>).is_agent;
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "true" || s === "1") return true;
    if (s === "false" || s === "0") return false;
  }
  return undefined;
}

/**
 * Daybook dropdown options carry Local/Overseas wording; the save payload only
 * sends day_book_id. Resolve the selected option label from id so is_agent can
 * be derived even when the form value and option list need a fallback lookup.
 */
function resolveSupplierInvoiceDaybookLabel(args: {
  dayBookId: unknown;
  options: { value: string; label: string }[];
  daybookRows: unknown;
  invoiceRecord?: unknown;
}): string {
  const id = String(args.dayBookId ?? "").trim();
  if (!id) return "";

  const fromOption = String(
    args.options.find((o) => String(o.value) === id)?.label ?? "",
  ).trim();
  if (fromOption) return fromOption;

  if (Array.isArray(args.daybookRows)) {
    const row = args.daybookRows.find((item) => {
      if (item == null || typeof item !== "object") return false;
      return String((item as { id?: unknown }).id ?? "") === id;
    }) as
      | { name?: unknown; daybook_name?: unknown; day_book_name?: unknown }
      | undefined;
    const fromRow = String(
      row?.name ?? row?.daybook_name ?? row?.day_book_name ?? "",
    ).trim();
    if (fromRow) return fromRow;
  }

  if (args.invoiceRecord != null && typeof args.invoiceRecord === "object") {
    const rec = args.invoiceRecord as Record<string, unknown>;
    if (String(rec.day_book_id ?? "").trim() === id) {
      return String(
        rec.daybook_name ?? rec.day_book_name ?? rec.day_book ?? "",
      ).trim();
    }
  }

  return "";
}

function isOverseasSupplierInvoiceDaybookLabel(label: unknown): boolean {
  return String(label ?? "")
    .trim()
    .toUpperCase()
    .includes("OVERSEAS");
}

/** Resolve vendor code from invoice/detail payloads (field names vary by API). */
function resolveAgentCodeFromInvoiceRecord(
  data: Record<string, unknown>,
): string {
  for (const key of [
    "agent_code",
    "customer_code",
    "party_code",
    "subledger_code",
  ] as const) {
    const value = String(data[key] ?? "").trim();
    if (value) return value;
  }
  return "";
}

/** Resolve vendor display label from invoice/detail payloads. */
function resolveAgentDisplayNameFromInvoiceRecord(
  data: Record<string, unknown>,
): string | null {
  const name = String(
    data.creditor_agent ?? data.agent_name ?? data.customer_name ?? "",
  ).trim();
  return name || null;
}

/**
 * The API does not return lines in a fixed order (an updated line can come
 * back last), so keep them in the order they were added.
 */
function sortApiChargesById(charges: ApiCharge[]): ApiCharge[] {
  return [...charges].sort(
    (a, b) => Number(a.id ?? Infinity) - Number(b.id ?? Infinity) || 0,
  );
}

function mapApiChargesToRows(charges: ApiCharge[]): ChargeRow[] {
  if (!Array.isArray(charges)) return [];
  return sortApiChargesById(charges).map((c) => {
    const chargeName =
      c.charge_name != null ? String(c.charge_name) : "";
    const chargeCode =
      c.charge_code != null ? String(c.charge_code) : "";
    const shipmentNo = String(
      c.shipment_no ?? c.job_no ?? c.job_id ?? "",
    ).trim();
    const accountCode = String(c.account_code ?? c.gl_account_code ?? "").trim();
    const accountName = c.account_name ?? "";
    const chargeId = c.charge_id ?? null;
    const crn = c.CRN ?? "";
    const isBreakup = isSupplierGstChargeRow({
      charge_id: chargeId,
      charge_name: chargeName,
      charge_code: chargeCode,
      CRN: crn,
      shipment_no: shipmentNo,
      account_code: accountCode,
      account_name: accountName,
    });
    const roe =
      typeof c.roe === "string" ? parseFloat(c.roe) || null : (c.roe ?? null);
    const amount =
      typeof c.amount === "string"
        ? parseFloat(c.amount) || null
        : (c.amount ?? null);
    const apiLocal = toLocalAmount(c.amount_in_local);
    // Prefer stored API local when present so reverse/view/posted mirror the
    // invoice exactly (amount × ROE can differ by FX rounding, e.g. 3591.86 vs
    // 3592.35). Fall back to amount × ROE only when API omitted local.
    const amount_in_local = isBreakup
      ? apiLocal
      : apiLocal != null
        ? apiLocal
        : computeChargeLocalAmount(amount, roe);
    return {
    id: c.id,
    account_id: c.account_id != null ? Number(c.account_id) : null,
    account_code: accountCode,
    account_name: accountName,
    subledger_code: String(c.subledger_code ?? c.sl_code ?? ""),
    CRN: crn,
    narration: c.narration ?? "",
    shipment_no: shipmentNo,
    charge_id: chargeId,
    charge_name: chargeName,
    charge_code: chargeCode || undefined,
    is_tax: c.is_tax === true,
    is_gst_breakup: isBreakup,
    currency_id: c.currency_id ?? null,
    roe,
    amount,
    amount_in_local,
    tax_code: c.tax_code ?? "",
    igst_rate: parseOptionalNumber(c.igst_rate),
    igst: toGstAmount(c.igst),
    cgst_rate: parseOptionalNumber(c.cgst_rate),
    cgst: toGstAmount(c.cgst),
    sgst_rate: parseOptionalNumber(c.sgst_rate),
    sgst: toGstAmount(c.sgst),
    Dr_Cr: (() => {
      const v = (c.Dr_Cr ?? "").toString().toUpperCase();
      return (v === "CR" || v === "DR" ? (v === "CR" ? "Cr" : "Dr") : "Dr") as
        "Dr" | "Cr";
    })(),
    };
  });
}

const inputStyles = {
  input: {
    fontSize: "13px",
    fontFamily: "Inter",
    height: "36px",
  },
  label: {
    fontSize: "13px",
    fontFamily: "Inter",
    marginBottom: "4px",
  },
};

const readOnlyFieldStyles = {
  input: {
    fontSize: "13px",
    fontFamily: "Inter",
    height: "36px",
    backgroundColor: "#f5f5f5",
    cursor: "default",
  },
  label: inputStyles.label,
};

/** ROE validation text below the input without affecting flex-end row alignment */
function FieldErrorBelow({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <Text
      size="xs"
      c="red"
      style={{
        position: "absolute",
        top: "100%",
        left: 0,
        right: 0,
        marginTop: 4,
        lineHeight: 1.2,
      }}
    >
      {error}
    </Text>
  );
}

// Reversal: non-editable via styling (only daybook and date editable) — same idea as ReceiptCreate
const reversalNonEditableStyles = {
  root: { opacity: 1, pointerEvents: "none" as const },
  input: {
    fontSize: "13px",
    fontFamily: "Inter",
    height: "36px",
    backgroundColor: "#f5f5f5",
    cursor: "default",
    opacity: 1,
    pointerEvents: "none" as const,
  },
  label: inputStyles.label,
};

type SupplierInvoiceCreateProps = {
  isReversal?: boolean;
  titleOverride?: string;
  backPath?: string;
};

export default function SupplierInvoiceCreate({
  isReversal = false,
  titleOverride,
  backPath = "/supplier-invoice",
}: SupplierInvoiceCreateProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: supplierInvoiceIdFromRoute } = useParams<{ id: string }>();
  const user = useAuthStore((state) => state.user);
  const dateFormat = useDateFormat();
  const canPostDocuments = useCanPostDocuments(
    isReversal
      ? MAKER_CHECKER_DOCUMENT.supplierInvoiceReversal
      : MAKER_CHECKER_DOCUMENT.supplierInvoice,
  );
  const { openViewAllocationDocs, viewAllocationDocsUi } =
    useViewAllocationDocs();
  const pathname = location.pathname;
  const isViewMode = pathname.includes("/view");
  const isEditMode = pathname.includes("/edit");
  const isReversalCreate = isReversal && pathname.includes("/reversal/create");
  const prefillFromJob = (location.state as any)
    ?.prefillSupplierInvoiceFromJob as
    SupplierInvoicePrefillFromJob | null | undefined;
  const financeReturnTo =
    (location.state as { returnTo?: string } | null)?.returnTo?.trim() ?? "";
  const supplierInvoiceResolvedBackPath =
    isReversalCreate && !financeReturnTo
      ? "/supplier-invoice"
      : financeReturnTo || (prefillFromJob ? undefined : backPath);
  const handleSupplierInvoiceBack = () => {
    navigateFinanceReturn(
      navigate,
      location.state,
      supplierInvoiceResolvedBackPath,
    );
  };
  /** Loaded via `/supplier-invoice/view|edit/:id` (e.g. opened from Payment allocation modal). */
  const [invoiceFromRouteFetch, setInvoiceFromRouteFetch] =
    useState<SupplierInvoiceListItem | null>(null);
  /** Reversal create waits for the source CRJ GET before the form is shown. */
  const [crjDetailsReady, setCrjDetailsReady] = useState(false);
  // Load from list: state is invoice row (Supplier Invoice list) — same pattern as ReceiptCreate
  const invoiceFromState =
    invoiceFromRouteFetch ??
    (location.state as SupplierInvoiceListItem | null | undefined);

  useEffect(() => {
    setAuditPatch(null);
    setActualInvAlreadySet(false);
  }, [location.key]);

  useEffect(() => {
    const idFromState = (location.state as { id?: number } | null | undefined)
      ?.id;
    const idFromRoute = supplierInvoiceIdFromRoute?.trim();
    const resolveSourceId = (): number => {
      if (isReversalCreate) {
        return idFromState != null ? Number(idFromState) : NaN;
      }
      if (!isViewMode && !isEditMode) return NaN;
      const idStr = idFromRoute;
      return idStr
        ? Number(idStr)
        : idFromState != null
          ? Number(idFromState)
          : NaN;
    };

    const idNum = resolveSourceId();
    if (!Number.isFinite(idNum) || idNum <= 0) {
      setInvoiceFromRouteFetch(null);
      if (isReversalCreate) setCrjDetailsReady(true);
      return;
    }

    // Reversal create: load source invoice for form fields (not attachments). Edit/view: load record.
    const shouldFetch = isReversalCreate || isViewMode || isEditMode;
    if (!shouldFetch) {
      setInvoiceFromRouteFetch(null);
      if (isReversalCreate) setCrjDetailsReady(true);
      return;
    }

    if (isReversalCreate) setCrjDetailsReady(false);

    const detailUrl =
      isReversal && !isReversalCreate
        ? `${URL.reverseSupplierInvoice}${idNum}/`
        : `${URL.supplierInvoice}${idNum}/`;

    let cancelled = false;
    (async () => {
      try {
        const res = await apiCallProtected.get(detailUrl, API_HEADER);
        const record = resolveSupplierInvoiceApiRecord(res);
        if (cancelled) return;
        if (record) {
          setInvoiceFromRouteFetch(record as SupplierInvoiceListItem);
        } else if (isReversalCreate || idFromRoute) {
          setInvoiceFromRouteFetch(null);
          if (isReversalCreate) setCrjDetailsReady(true);
          ToastNotification({
            type: "error",
            message: "Unable to load supplier invoice details.",
          });
        }
      } catch (e) {
        console.error("Failed to load supplier invoice by id", e);
        if (!cancelled && (idFromRoute || isReversalCreate)) {
          setInvoiceFromRouteFetch(null);
          if (isReversalCreate) setCrjDetailsReady(true);
          ToastNotification({
            type: "error",
            message: "Unable to load supplier invoice details.",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    supplierInvoiceIdFromRoute,
    isViewMode,
    isEditMode,
    isReversalCreate,
    isReversal,
    location.key,
    (location.state as { id?: number } | null | undefined)?.id,
  ]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveResponse, setSaveResponse] = useState<{
    id?: number;
    crj_number?: string;
    reverse_crj_number?: string;
    Inv_Crn_no?: string;
    status?: string;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pdfBlob, setPdfBlob] = useState<string | null>(null);
  const [auditPatch, setAuditPatch] = useState<Record<string, unknown> | null>(
    null,
  );
  const saveResponseRef = useRef<typeof saveResponse>(null);
  /** Reversal payloads: is_agent from source/reversal invoice, not reversal daybook. */
  const reversalIsAgentRef = useRef<boolean | null>(null);
  /** PRQ → CRJ create: send source payment-request id as `prq_id`. */
  const sourcePrqIdRef = useRef<number | null>(null);
  /** India branch + LOCAL CRJ daybook: State is required. Ref so validate sees the latest day book. */
  const requireIndianLocalCrjStateRef = useRef(false);
  /**
   * Vendor label may be set from source invoice (agent_name) while agent_code is empty.
   * Ref so validate accepts a displayed vendor on reverse/edit hydrate.
   */
  const agentDisplayNameRef = useRef<string | null>(null);
  /**
   * Once Inv/Crn No + Date exist on a posted invoice (from load or after one-time PATCH),
   * they cannot be inserted/changed again (fapiao-style one-shot fill).
   */
  const [actualInvAlreadySet, setActualInvAlreadySet] = useState(false);
  useEffect(() => {
    saveResponseRef.current = saveResponse;
  }, [saveResponse]);

  /** Keep ref in sync immediately so create→auto-TDS in the same click updates (not creates again). */
  const writeSaveResponse = (
    next: NonNullable<typeof saveResponse>,
  ) => {
    saveResponseRef.current = next;
    setSaveResponse(next);
  };

  const [calcLoading, setCalcLoading] = useState(false);
  const [calcLoadingText, setCalcLoadingText] = useState<string>("");
  /** India: same-row GST cols + GST ChargeMaster rows only after Calculate GST (or edit load). */
  const [gstApplied, setGstApplied] = useState(false);
  const editAmountCalcBaselineRef = useRef<string | null>(null);
  /** Overseas only: Charges | Tax tabs after save (Invoice pattern). */
  const [chargesTabActive, setChargesTabActive] = useState("charges");
  const [taxBreakup, setTaxBreakup] = useState<SupplierTaxBreakup | null>(null);
  const [taxBreakupLoading, setTaxBreakupLoading] = useState(false);

  const parseNum = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const [
    documentsModalOpened,
    { open: openDocumentsModal, close: closeDocumentsModal },
  ] = useDisclosure(false);
  const [fileErrors, setFileErrors] = useState<{ [key: number]: string }>({});
  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

  const downloadFile = (url: string, fileName: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.target = "_blank";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const fetchUrlAsFile = async (
    url: string,
    fileName: string,
  ): Promise<File | null> => {
    try {
      const token = useAuthStore.getState().accessToken;
      const response = await fetch(url, {
        method: "GET",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!response.ok) return null;
      const blob = await response.blob();
      const safeName = (fileName || "document").trim() || "document";
      return new File([blob], safeName, {
        type: blob.type || "application/octet-stream",
      });
    } catch {
      return null;
    }
  };

  const {
    defaultBranchCurrencyId,
    isLocalCurrency,
    syncRoeForCurrencyChange,
    onRoeValueChange,
    validateRoeField,
    validateRoeToast,
  } = useAccountsDocumentCurrencyRoe();

  const isIndiaUser = useMemo(() => {
    // Active working branch (is_default), not main_default — same as invoice/PRQ.
    // Otherwise a foreign branch still shows GST/TDS when the home branch is India.
    const activeBranch =
      user?.branches?.find((b) => b.is_default) ?? user?.branches?.[0];
    const branchCountryCode = String(
      (activeBranch as { country?: { country_code?: string } } | undefined)
        ?.country?.country_code ?? "",
    )
      .trim()
      .toUpperCase();
    const branchCurrencyCode = String(
      (
        activeBranch as
          | { currency?: { currency_code?: string } }
          | undefined
      )?.currency?.currency_code ?? "",
    )
      .trim()
      .toUpperCase();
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

  const isChinaUser = useMemo(() => {
    const branchCountryCode = getDefaultBranchCountryCode(user?.branches);
    if (branchCountryCode) {
      const bc = branchCountryCode.toUpperCase();
      if (bc === "CN" || bc.includes("CHINA")) return true;
    }
    const defaultBranch =
      user?.branches?.find((b) => b.is_default) ?? user?.branches?.[0];
    const branchCode = String(defaultBranch?.branch_code ?? "").toUpperCase();
    const branchName = String(defaultBranch?.branch_name ?? "").toUpperCase();
    if (branchCode === "CHN" || branchName.includes("CHINA")) return true;
    const countryCode = (user?.country?.country_code ?? "").toUpperCase();
    const countryName = (user?.country?.country_name ?? "").toUpperCase();
    return countryCode === "CN" || countryName === "CHINA";
  }, [
    user?.branches,
    user?.country?.country_code,
    user?.country?.country_name,
  ]);

  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const currencyAmountDecimalScale = getAmountDecimalScale(false);
  const localAmountDecimalScale = getAmountDecimalScale(isVietnamBranch);

  /** Spans must total 12 so CJV row stays full-width on one line. */
  const cjvColSpans = useMemo(() => {
    const padToTwelve = <T extends Record<string, number>>(cols: T): T => {
      const used = Object.values(cols).reduce((a, b) => a + b, 0);
      if (used < 12 && "narration" in cols) {
        (cols as Record<string, number>).narration += 12 - used;
      }
      return cols;
    };
    if (isIndiaUser) {
      if (isChinaUser) {
        return padToTwelve({
          dayBook: 1.25,
          date: 1.25,
          dueDate: 1.25,
          vendor: 2,
          state: 1.25,
          tds: 1.25,
          customerGst: 0.75,
          note: 1,
          narration: 0.75,
          fapiao: 1.25,
        });
      }
      return padToTwelve({
        dayBook: 1.25,
        date: 1.25,
        dueDate: 1.25,
        vendor: 2.25,
        state: 1.25,
        tds: 1.25,
        customerGst: 1,
        note: 1.25,
        narration: 1.25,
      });
    }
    if (isChinaUser) {
      return padToTwelve({
        dayBook: 1.5,
        date: 1.5,
        dueDate: 1.5,
        vendor: 2,
        note: 1.5,
        narration: 1.5,
        fapiao: 1.5,
      });
    }
    return padToTwelve({
      dayBook: 1.5,
      date: 1.5,
      dueDate: 1.5,
      vendor: 2.5,
      note: 2.5,
      narration: 2.5,
    });
  }, [isIndiaUser, isChinaUser]);

  const form = useForm<SupplierInvoiceFormValues>({
    initialValues: {
      cbp_number: "",
      cost_center: "",
      day_book_id: "",
      date: new Date(),
      due_date: new Date(),
      creditor_agent: "",
      agent_code: "",
      state_id: "",
      tds_section_code: "",
      note: "",
      narration: "",
      fapiao_no: "",
      customer_gst_no: "",
      location_gst_no: "",
      type: "INV",
      proforma_no: "",
      proforma_date: null,
      Inv_Crn_note: null,
      Inv_Crn_no: "",
      roe: null,
      currency_id: defaultBranchCurrencyId || "",
      taxable_amount: null,
      non_taxable_amount: null,
      cgst_amount: null,
      sgst_amount: null,
      igst_amount: null,
      Inv_crn_amount: null,
      approved_amount: null,
      difference_amount: null,
      status: "UNPOSTED",
      Dr_Cr: isReversal ? "Dr" : "Cr", // Header: Supplier="Cr", Reverse="Dr" (payload only)
      charges_data: [
        {
          account_id: null,
          account_code: "",
          account_name: "",
          subledger_code: "",
          CRN: "Cost",
          narration: "",
          shipment_no: "",
          charge_id: null,
          currency_id: defaultBranchCurrencyId
            ? Number(defaultBranchCurrencyId)
            : null,
          roe: defaultBranchCurrencyId ? 1 : null,
          amount: null,
          amount_in_local: null,
          tax_code: "",
          ...EMPTY_SAME_ROW_GST,
          Dr_Cr: isReversal ? "Cr" : "Dr", // Charges: Supplier default="Dr", Reverse default="Cr"
        },
      ],
      supporting_documents: [] as SupportingDocument[],
    },
    validate: {
      day_book_id: (v) => (!v ? "Day book is required" : null),
      date: (v) => (!v ? "Date is required" : null),
      due_date: (v, values) => {
        if (!v) return "Due date is required";
        const documentDate = normalizeDate(values.date);
        const dueDate = normalizeDate(v);
        if (
          documentDate &&
          dueDate &&
          new Date(
            dueDate.getFullYear(),
            dueDate.getMonth(),
            dueDate.getDate(),
          ).getTime() <
            new Date(
              documentDate.getFullYear(),
              documentDate.getMonth(),
              documentDate.getDate(),
            ).getTime()
        ) {
          return "Due date cannot be before Date";
        }
        return null;
      },
      currency_id: (v) => (!v ? "Currency is required" : null),
      agent_code: (v, values) => {
        const hasCode = !!String(v ?? "").trim();
        const hasName =
          !!String(agentDisplayNameRef.current ?? "").trim() ||
          !!String(values.creditor_agent ?? "").trim();
        return !hasCode && !hasName ? "Vendor/Supplier is required" : null;
      },
      state_id: (v) =>
        requireIndianLocalCrjStateRef.current && !String(v ?? "").trim()
          ? "State is required"
          : null,
      proforma_no: (v, values) => {
        if (values.proforma_date != null && !String(v ?? "").trim()) {
          return "Proforma No is required when Proforma Date is set";
        }
        return null;
      },
      proforma_date: (v, values) => {
        if (String(values.proforma_no ?? "").trim() && v == null) {
          return "Proforma Date is required when Proforma No is set";
        }
        return null;
      },
      Inv_Crn_no: (v, values) => {
        const hasProforma =
          Boolean(String(values.proforma_no ?? "").trim()) &&
          values.proforma_date != null;
        if (hasProforma) return null;
        return !String(v ?? "").trim() ? "Inv/Crn No is required" : null;
      },
      Inv_Crn_note: (v, values) => {
        const hasProforma =
          Boolean(String(values.proforma_no ?? "").trim()) &&
          values.proforma_date != null;
        if (hasProforma) return null;
        return !v ? "Inv/Crn Date is required" : null;
      },
    },
  });

  const getDrCrDefaultsByType = useCallback(
    (type: "INV" | "CRN") =>
      type === "CRN"
        ? ({ header: "Dr", charge: "Cr" } as const)
        : ({ header: "Cr", charge: "Dr" } as const),
    [],
  );

  const getReversalDrCrDefaultsByType = useCallback(
    (type: "INV" | "CRN") => {
      const created = getDrCrDefaultsByType(type);
      return { header: created.charge, charge: created.header } as const;
    },
    [getDrCrDefaultsByType],
  );

  const { data: currencyData = [], isLoading: isCurrencyLoading } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
  });

  const { data: stateData = [], isLoading: isStateLoading } = useQuery({
    queryKey: ["stateMaster"],
    queryFn: fetchStateMaster,
    staleTime: Infinity,
    enabled: isIndiaUser,
  });

  const { data: tdsSectionData = [], isLoading: isTdsSectionLoading } =
    useQuery({
      queryKey: ["tdsSectionMaster"],
      queryFn: fetchTdsSectionMaster,
      staleTime: Infinity,
      enabled: isIndiaUser,
    });

  const daybookDocumentType = isReversal ? "CRJREV" : "CRJ";
  const { data: daybookData = [], isLoading: isDaybookLoading } = useQuery({
    queryKey: ["daybook", daybookDocumentType],
    queryFn: () => fetchDaybookByType(daybookDocumentType),
    staleTime: Infinity,
  });

  const { isLoading: isChargeLoading } = useQuery({
    queryKey: ["chargeMaster"],
    queryFn: fetchChargeMaster,
    staleTime: Infinity,
  });

  const { data: sacCodeRecords = [] } = useQuery({
    queryKey: ["gstSacMasterFilter", "supplier-invoice"],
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
    enabled: isIndiaUser,
  });

  const sacCodeOptions = useMemo(
    () => (Array.isArray(sacCodeRecords) ? sacCodeRecords : []),
    [sacCodeRecords],
  );

  const sacCodeOptionsForForm = useMemo(() => {
    const byValue = new Map(
      sacCodeOptions.map((o) => [o.value, o] as const),
    );
    (form.values.charges_data ?? []).forEach((c) => {
      const v = String(c.tax_code ?? "").trim();
      if (v && !byValue.has(v)) {
        byValue.set(v, { value: v, label: v });
      }
    });
    return Array.from(byValue.values());
  }, [sacCodeOptions, form.values.charges_data]);

  const sacLabelByCode = useMemo(() => {
    const m = new Map<string, string>();
    sacCodeOptionsForForm.forEach((o) => m.set(o.value, o.label));
    return m;
  }, [sacCodeOptionsForForm]);

  const currencyOptions = useMemo(() => {
    const data = currencyData as {
      id?: number;
      currency_code?: string;
      code?: string;
    }[];
    if (!Array.isArray(data)) return [];
    return data
      .map((item) => ({
        value: String(item.id ?? ""),
        label:
          (item.currency_code ?? item.code ?? "").toString().trim() ||
          String(item.id ?? ""),
      }))
      .filter((o) => o.value);
  }, [currencyData]);

  const headerCurrencyCode = useMemo(
    () =>
      currencyOptions.find((o) => o.value === form.values.currency_id)?.label ??
      "",
    [currencyOptions, form.values.currency_id],
  );
  const isHeaderLocalCurrency = isLocalCurrency(
    headerCurrencyCode,
    form.values.currency_id,
  );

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

  const [partyAddresses, setPartyAddresses] = useState<PartyAddressLike[]>([]);

  const partyStateOptions = useMemo(
    () => collectPartyStateOptions(partyAddresses, stateOptions),
    [partyAddresses, stateOptions],
  );

  const effectiveStateOptions = useMemo(() => {
    const currentStateId = String(form.values.state_id ?? "").trim();
    let options: Array<{ value: string; label: string }>;

    if (partyStateOptions.length > 0) {
      options = [...partyStateOptions];
    } else {
      options = stateOptions.map((option) => ({
        value: option.value,
        label: option.label ?? option.value,
      }));
    }

    if (currentStateId && !options.some((option) => option.value === currentStateId)) {
      const masterLabel = stateOptions.find(
        (option) => option.value === currentStateId,
      )?.label;
      options = [
        { value: currentStateId, label: masterLabel ?? currentStateId },
        ...options,
      ];
    }

    // For reversal-create: ensure the selected state's *name* is visible even before master loads.
    const data = (invoiceFromState ?? {}) as Record<string, unknown>;
    const id = data.state_id != null ? String(data.state_id) : "";
    const name = data.state_name != null ? String(data.state_name) : "";
    if (isReversalCreate && id && name && !options.some((o) => o.value === id)) {
      options = [{ value: id, label: name }, ...options];
    }

    return options;
  }, [
    form.values.state_id,
    invoiceFromState,
    isReversalCreate,
    partyStateOptions,
    stateOptions,
  ]);

  const handlePartyStateChange = useCallback(
    (stateId: string | null) => {
      const nextStateId = stateId ?? "";
      form.setFieldValue("state_id", nextStateId);
      if (!nextStateId) {
        form.setFieldValue("customer_gst_no", "");
        return;
      }

      form.setFieldValue(
        "customer_gst_no",
        getPartyGstForStateId(partyAddresses, nextStateId, stateOptions),
      );
    },
    [form, partyAddresses, stateOptions],
  );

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

  const daybookOptions = useMemo(() => {
    const data = daybookData as { id?: number; name?: string }[];
    if (!Array.isArray(data)) return [];
    return data.map((item) => ({
      value: String(item.id ?? ""),
      label: item.name ?? "",
    }));
  }, [daybookData]);

  const selectedDaybookLabel = resolveSupplierInvoiceDaybookLabel({
    dayBookId: form.values.day_book_id,
    options: daybookOptions,
    daybookRows: daybookData,
    invoiceRecord: invoiceFromState,
  });
  const selectedDaybookLabelUpper = selectedDaybookLabel.toUpperCase();
  const isOverseasCrjDaybook =
    isOverseasSupplierInvoiceDaybookLabel(selectedDaybookLabel);
  const isLocalCrjDaybook =
    Boolean(String(form.values.day_book_id ?? "").trim()) &&
    selectedDaybookLabelUpper.includes("LOCAL");
  const isIndianLocalCrj = isIndiaUser && isLocalCrjDaybook;
  requireIndianLocalCrjStateRef.current = isIndianLocalCrj;
  const vendorApiEndpoint = isOverseasCrjDaybook
    ? URL.agent
    : URL.supplierByType;

  const resolveIsAgentForPayload = (dayBookId?: unknown): boolean => {
    if (isReversal) {
      const fromInvoice = parseIsAgentFromInvoiceRecord(invoiceFromState);
      if (fromInvoice !== undefined) return fromInvoice;
      if (reversalIsAgentRef.current != null) return reversalIsAgentRef.current;
    }
    // Payload sends day_book_id only; Local vs Overseas comes from the selected option.
    const label = resolveSupplierInvoiceDaybookLabel({
      dayBookId: dayBookId ?? form.values.day_book_id,
      options: daybookOptions,
      daybookRows: daybookData,
      invoiceRecord: invoiceFromState,
    });
    return isOverseasSupplierInvoiceDaybookLabel(label);
  };

  useEffect(() => {
    if (isIndianLocalCrj) return;
    if (form.errors.state_id) form.clearFieldError("state_id");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isIndianLocalCrj]);

  const isDaybookSelected = !!form.values.day_book_id;

  // chargeOptions no longer used; charge selection uses SearchableSelect + API endpoint.

  const { data: jobCreateData = [] } = useQuery({
    queryKey: ["jobCreate"],
    queryFn: fetchJobCreate,
    staleTime: 60_000,
  });

  const jobList = jobCreateData as {
    shipment_id?: string;
    service_id?: number;
  }[];
  const fallbackServiceIdFromState = useMemo(() => {
    const raw =
      (location.state as { job?: { service_id?: number } } | null)?.job
        ?.service_id ??
      (prefillFromJob as unknown as { service_id?: number } | null)
        ?.service_id ??
      null;
    const parsed = raw != null ? Number(raw) : null;
    return parsed != null && Number.isFinite(parsed) ? parsed : null;
  }, [location.state, prefillFromJob]);

  const getServiceIdByShipmentId = useCallback(
    (shipmentId: string | null | undefined): number | null => {
      if (!shipmentId || !Array.isArray(jobList)) return null;
      const item = findJobCreateDropdownRow(
        jobList as Array<Record<string, unknown>>,
        shipmentId,
      );
      return item?.service_id != null ? Number(item.service_id) : null;
    },
    [jobList],
  );

  // Cache service_id resolution for shipment/job numbers (search endpoint returns both job_id + shipment_id types)
  const shipmentServiceIdCacheRef = useRef<Record<string, number | null>>({});
  /** Keep last charge-master originalData per row so Shipment No can be selected after Charge. */
  const chargeOriginalByIndexRef = useRef<
    Record<number, Record<string, unknown> | null>
  >({});

  const getServiceIdByShipmentIdAsync = useCallback(
    async (shipmentId: string | null | undefined): Promise<number | null> => {
      const shipmentNo = String(shipmentId ?? "").trim();
      if (!shipmentNo) return null;

      // First: use the preloaded job list if it contains a match
      const direct = getServiceIdByShipmentId(shipmentNo);
      if (direct != null) return direct;

      // Same fallback style as InvoiceCreate: use navigation/job service_id when available.
      if (fallbackServiceIdFromState != null) return fallbackServiceIdFromState;

      // Next: use cache
      if (shipmentNo in shipmentServiceIdCacheRef.current) {
        return shipmentServiceIdCacheRef.current[shipmentNo] ?? null;
      }

      // Finally: search the job-create filter endpoint so we can resolve service_id
      try {
        const results = await commonSearchAPI({
          endpoint: URL.filterJobCreate,
          query: shipmentNo,
        });
        const arr = Array.isArray(results)
          ? (results as Array<Record<string, unknown>>)
          : [];
        const match = findJobCreateDropdownRow(arr, shipmentNo);
        const serviceIdRaw =
          (
            match as
              | {
                  service_id?: unknown;
                  serviceId?: unknown;
                  job?: { service_id?: unknown };
                }
              | undefined
          )?.service_id ??
          (match as { serviceId?: unknown } | undefined)?.serviceId ??
          (match as { job?: { service_id?: unknown } } | undefined)?.job
            ?.service_id ??
          null;
        const serviceId = serviceIdRaw != null ? Number(serviceIdRaw) : null;

        shipmentServiceIdCacheRef.current[shipmentNo] =
          serviceId != null && Number.isFinite(serviceId) ? serviceId : null;
        return shipmentServiceIdCacheRef.current[shipmentNo];
      } catch {
        shipmentServiceIdCacheRef.current[shipmentNo] = null;
        return null;
      }
    },
    [getServiceIdByShipmentId, fallbackServiceIdFromState],
  );

  const fetchSacForChargeRow = useCallback(
    (index: number, chargeId: number | null, shipmentNo: string) => {
      if (!isIndiaUser || chargeId == null || !shipmentNo) return;
      (async () => {
        const serviceId = await getServiceIdByShipmentIdAsync(shipmentNo);
        if (serviceId == null) return;
        const data = await fetchGetEffectiveSac([
          { charge_id: chargeId, service_id: serviceId },
        ]);
        const item = data.find(
          (x) => x.charge_id === chargeId && x.service_id === serviceId,
        );
        if (item?.sac_code != null && item.sac_code !== "") {
          form.setFieldValue(`charges_data.${index}.tax_code`, item.sac_code);
        }
      })();
    },
    [getServiceIdByShipmentIdAsync, form, isIndiaUser],
  );

  const [agentDisplayName, setAgentDisplayName] = useState<string | null>(null);
  useEffect(() => {
    agentDisplayNameRef.current = agentDisplayName;
  }, [agentDisplayName]);
  const [vendorAddress, setVendorAddress] = useState("");
  const [hasSez, setHasSez] = useState(false);
  const partyCreditDayRef = useRef<number | null>(null);
  /** Skip duplicate check-sez-status when vendor/address/date/shipment unchanged. */
  const lastSezFetchKeyRef = useRef("");
  /**
   * Apply due date from credit_day only when vendor is selected/changed
   * (or on create when vendor is first resolved). Manual due-date edits are kept
   * until document date or vendor changes again.
   */
  const pendingApplyDueDateFromCreditRef = useRef(!isEditMode && !isViewMode);
  const isVendorSelected =
    !!String(form.values.agent_code ?? "").trim() ||
    !!String(agentDisplayName ?? "").trim();

  /** Job→SI create: Agent INV/CRN GST header stays manual (not auto from charges). */
  const isJobPrefillCreate = Boolean(
    prefillFromJob &&
      !isEditMode &&
      !isViewMode &&
      !isReversal &&
      (prefillFromJob.source === "air-import-job" ||
        prefillFromJob.source === "service-job"),
  );

  /** Explicit Unregistered only; blank status keeps GST (backward compatible). */
  const vendorGstUnregistered = useMemo(
    () => isIndiaUser && isPartyGstUnregistered(partyAddresses),
    [isIndiaUser, partyAddresses],
  );

  /** India GST calc / charge cols / tax tab / post — off for SEZ and Unregistered. */
  const showGstTax = isIndiaUser && !hasSez && !vendorGstUnregistered;
  /**
   * Agent INV/CRN header GST fields: India (non-SEZ), including Unregistered
   * (fields rendered disabled). Hidden for Overseas CRJ daybook.
   */
  const showHeaderGst = isIndiaUser && !hasSez && !isOverseasCrjDaybook;
  /** Overseas VAT (hide for Vietnam SEZ, Invoice parity). */
  const applyVat = !isIndiaUser && !(isVietnamBranch && hasSez);
  /** Tax tab after save: India GST or overseas VAT. Overseas CRJ skips GST fetch only. */
  const showTaxTab = showGstTax || applyVat;

  /** Invoice parity: same-state → CGST+SGST columns; inter-state → IGST. */
  const indiaGstSameState = useMemo((): boolean | undefined => {
    if (!showHeaderGst) return undefined;
    const charges = form.values.charges_data ?? [];
    // After Calculate GST, ChargeMaster rows are authoritative (Local→Overseas
    // must not keep CGST/SGST columns from leftover same-row ops).
    const gstRows = charges.filter(
      (c) => isSupplierGstChargeRow(c) && !isSupplierVatBreakupRow(c),
    );
    if (gstRows.length > 0) {
      if (
        gstRows.some((c) => {
          const kind = resolveSupplierGstKind(c.charge_name);
          return kind === "CGST" || kind === "SGST";
        })
      ) {
        return true;
      }
      if (
        gstRows.some((c) => resolveSupplierGstKind(c.charge_name) === "IGST")
      ) {
        return false;
      }
    }
    const ops = charges.filter((c) => !isSupplierGstChargeRow(c));
    // Prefer amounts (correct for situation) over rates.
    if (ops.some((c) => (c.cgst ?? 0) > 0 || (c.sgst ?? 0) > 0)) return true;
    if (ops.some((c) => (c.igst ?? 0) > 0)) return false;
    if (ops.some((c) => (c.cgst_rate ?? 0) > 0 || (c.sgst_rate ?? 0) > 0)) {
      return true;
    }
    if (ops.some((c) => (c.igst_rate ?? 0) > 0)) return false;
    // Edit/view: header amounts when charge same-row GST not present yet.
    if ((form.values.cgst_amount ?? 0) > 0 || (form.values.sgst_amount ?? 0) > 0) {
      return true;
    }
    if ((form.values.igst_amount ?? 0) > 0) return false;
    return undefined;
  }, [
    showHeaderGst,
    form.values.charges_data,
    form.values.cgst_amount,
    form.values.sgst_amount,
    form.values.igst_amount,
  ]);

  /**
   * Only situation-relevant GST cols (never CGST+SGST and IGST together).
   * Unknown → CGST+SGST (job manual header entry / Unregistered disabled default).
   * Inter-state rates/amounts → IGST only.
   */
  const headerShowCgstSgst =
    showHeaderGst && indiaGstSameState !== false;
  const headerShowIgst = showHeaderGst && indiaGstSameState === false;

  /** Charge-table GST cols: only after Calculate GST (or edit/view with GST already applied).
   * Overseas CRJ: hide charge GST cols (India Agent / Overseas path). */
  const chargeShowCgstSgst =
    gstApplied &&
    showGstTax &&
    !isOverseasCrjDaybook &&
    indiaGstSameState !== false;
  const chargeShowIgst =
    gstApplied &&
    showGstTax &&
    !isOverseasCrjDaybook &&
    indiaGstSameState === false;

  /** Spans must total 12 so Agent INV/CRN Detail stays on one full-width row. */
  const agentColSpans = useMemo(() => {
    if (isIndiaUser) {
      const cols = {
        type: 0.65,
        proformaNo: 0.8,
        proformaDate: 1,
        invCrnNo: 0.8,
        invCrnDate: 1,
        currency: 0.75,
        roe: 0.6,
        taxable: 0.8,
        nonTaxable: 0.8,
        cgst: headerShowCgstSgst ? 0.8 : 0,
        sgst: headerShowCgstSgst ? 0.8 : 0,
        igst: headerShowIgst ? 0.8 : 0,
        vat: 0,
        invCrnAmount: 0.8,
        approved: 0.8,
        difference: 0.8,
      };
      const used = Object.values(cols).reduce((a, b) => a + b, 0);
      if (used < 12) cols.difference += 12 - used;
      return cols;
    }
    const cols = {
      type: 0.75,
      proformaNo: 0.9,
      proformaDate: 1.1,
      invCrnNo: 0.9,
      invCrnDate: 1.1,
      currency: 0.85,
      roe: 0.7,
      taxable: 0.9,
      nonTaxable: 0.9,
      vat: applyVat ? 0.9 : 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      invCrnAmount: 1,
      approved: 1,
      difference: 1,
    };
    const used = Object.values(cols).reduce((a, b) => a + b, 0);
    if (used < 12) cols.difference += 12 - used;
    return cols;
  }, [isIndiaUser, headerShowCgstSgst, headerShowIgst, applyVat]);

  /** Spans must total 12 so Charges header + rows stay on one full-width line.
   * India GST charge cols only after Calculate GST (gstApplied). */
  const chargeColSpans = useMemo(() => {
    if (isIndiaUser) {
      const cols = {
        shipment: 1.1,
        charge: 1.1,
        crn: 0.7,
        account: 0.9,
        subledger: 0.9,
        narration: 1.2,
        currency: 0.65,
        roe: 0.55,
        amount: 0.7,
        localAmount: 0.7,
        sac: 0.7,
        cgst: chargeShowCgstSgst ? 0.55 : 0,
        sgst: chargeShowCgstSgst ? 0.55 : 0,
        igst: chargeShowIgst ? 0.7 : 0,
        vatRate: 0,
        vatAmount: 0,
        drCr: 0.65,
        actions: 0.65,
      };
      const used = Object.values(cols).reduce((a, b) => a + b, 0);
      if (used < 12) cols.narration += 12 - used;
      return cols;
    }
    const cols = {
      shipment: applyVat ? 1.2 : 1.3,
      charge: applyVat ? 1.2 : 1.3,
      crn: applyVat ? 0.7 : 0.75,
      account: applyVat ? 0.95 : 1,
      subledger: applyVat ? 0.95 : 1,
      narration: applyVat ? 1.3 : 1.5,
      currency: applyVat ? 0.7 : 0.75,
      roe: applyVat ? 0.6 : 0.65,
      amount: applyVat ? 0.75 : 0.8,
      localAmount: applyVat ? 0.75 : 0.8,
      sac: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
      vatRate: applyVat ? 0.7 : 0,
      vatAmount: applyVat ? 0.8 : 0,
      drCr: applyVat ? 0.7 : 0.75,
      actions: applyVat ? 0.7 : 0.75,
    };
    const used = Object.values(cols).reduce((a, b) => a + b, 0);
    if (used < 12) cols.narration += 12 - used;
    return cols;
  }, [isIndiaUser, chargeShowCgstSgst, chargeShowIgst, applyVat]);

  const applyPartyAddressFields = useCallback(
    (
      addresses: PartyAddressLike[] | null | undefined,
      partyRecord?: unknown,
    ) => {
      const normalized = Array.isArray(addresses) ? addresses : [];
      setPartyAddresses(normalized);

      const primary = findPrimaryPartyAddress(normalized);
      setVendorAddress(
        String(
          (primary as { address?: string } | undefined)?.address ?? "",
        ).trim(),
      );

      if (!isIndiaUser) return;

      const stateCode = resolveStateCodeFromPartyAddress(primary, stateOptions);
      form.setFieldValue("state_id", stateCode);
      form.setFieldValue(
        "customer_gst_no",
        getPartyGstFromPrimaryAddress(normalized),
      );
      form.setFieldValue(
        "tds_section_code",
        resolvePartyTdsSectionCode(
          extractPartyTdsSectionsFromRecord(partyRecord),
          tdsSectionOptions,
        ),
      );
    },
    [form, isIndiaUser, stateOptions, tdsSectionOptions],
  );

  const fetchVendorPartyAddresses = useCallback(
    async (customerCode: string) => {
      const query = String(customerCode ?? "").trim();
      if (!query) return;

      try {
        const response = await getAPICall(
          `${vendorApiEndpoint}?search=${encodeURIComponent(query)}`,
          API_HEADER,
        );
        const first = Array.isArray(response)
          ? response[0]
          : Array.isArray((response as { data?: unknown[] })?.data)
            ? (response as { data: unknown[] }).data[0]
            : null;
        form.setFieldValue(
          "tds_section_code",
          resolvePartyTdsSectionCode(
            extractPartyTdsSectionsFromRecord(first),
            tdsSectionOptions,
          ),
        );
        const fetchedAddresses = extractPartyAddressesFromRecord(first);
        if (fetchedAddresses.length > 0) {
          applyPartyAddressFields(fetchedAddresses, first);
        }
      } catch {
        // State/GST can be set manually if fetch fails.
      }
    },
    [applyPartyAddressFields, form, tdsSectionOptions, vendorApiEndpoint],
  );

  useEffect(() => {
    if (!isIndiaUser || partyAddresses.length === 0 || stateOptions.length === 0) {
      return;
    }
    if (!isVendorSelected) return;

    const primary = findPrimaryPartyAddress(partyAddresses);
    const stateCode = resolveStateCodeFromPartyAddress(primary, stateOptions);
    if (!stateCode) return;

    const currentStateId = String(form.values.state_id ?? "").trim();
    if (!currentStateId) {
      form.setFieldValue("state_id", stateCode);
    }

    const stateForGst = currentStateId || stateCode;
    if (!String(form.values.customer_gst_no ?? "").trim()) {
      const gstForState = getPartyGstForStateId(
        partyAddresses,
        stateForGst,
        stateOptions,
      );
      if (gstForState) {
        form.setFieldValue("customer_gst_no", gstForState);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyAddresses, stateOptions, isIndiaUser, isVendorSelected]);

  // First shipment only (Invoice uses header shipment_no) — avoid re-hitting
  // check-sez-status on every charge amount/GST edit.
  const firstShipmentForSez =
    (form.values.charges_data ?? [])
      .map((c) => String(c.shipment_no ?? "").trim())
      .find((s) => s.length > 0) ?? "";

  // Vendor/Supplier + address + document date → credit_day for due date + SEZ.
  // Pass service_id (job/shipment) + active branch_id so CRM credit resolves correctly.
  useEffect(() => {
    if (isViewMode || isReversal) return;

    const customerCode = String(form.values.agent_code ?? "").trim();
    const addressLabel = String(vendorAddress ?? "").trim();
    if (!customerCode || !addressLabel) {
      partyCreditDayRef.current = null;
      lastSezFetchKeyRef.current = "";
      setHasSez(false);
      return;
    }

    const docDate = normalizeDate(form.values.date);
    const documentDateStr = docDate ? formatDDMMYYYY(docDate) : "";
    if (!documentDateStr) return;

    const { activeBranchId, activeCountryId } = (() => {
      const b =
        user?.branches?.find((br) => br.is_default === true) ??
        user?.branches?.[0];
      const id = b?.branch_id;
      const countryId = b?.country_id;
      return {
        activeBranchId:
          id != null && Number.isFinite(Number(id)) ? Number(id) : null,
        activeCountryId:
          countryId != null && Number.isFinite(Number(countryId))
            ? Number(countryId)
            : null,
      };
    })();

    let cancelled = false;
    void (async () => {
      let serviceIdForCredit = fallbackServiceIdFromState;
      if (serviceIdForCredit == null && firstShipmentForSez) {
        serviceIdForCredit =
          (await getServiceIdByShipmentIdAsync(firstShipmentForSez)) ?? null;
      }
      if (cancelled) return;

      const fetchKey = [
        customerCode,
        addressLabel,
        documentDateStr,
        String(serviceIdForCredit ?? ""),
        String(activeBranchId ?? ""),
        String(activeCountryId ?? ""),
      ].join("|");
      if (lastSezFetchKeyRef.current === fetchKey) return;

      const result = await fetchCheckSezStatus({
        customer_code: customerCode,
        address: addressLabel,
        document_date: documentDateStr,
        service_id: serviceIdForCredit,
        branch_id: activeBranchId,
        country_id: activeCountryId,
      });
      if (cancelled) return;
      lastSezFetchKeyRef.current = fetchKey;
      setHasSez(isIndiaUser ? Boolean(result.sez) : false);
      partyCreditDayRef.current = result.credit_day;
      if (
        pendingApplyDueDateFromCreditRef.current &&
        result.credit_day != null &&
        docDate
      ) {
        form.setFieldValue(
          "due_date",
          dueDateFromDocumentAndCredit(docDate, result.credit_day),
        );
        pendingApplyDueDateFromCreditRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.values.agent_code,
    form.values.date,
    firstShipmentForSez,
    vendorAddress,
    isViewMode,
    isReversal,
    isIndiaUser,
    user?.branches,
    fallbackServiceIdFromState,
    getServiceIdByShipmentIdAsync,
  ]);

  const isAirImportJobPrefillFlow =
    prefillFromJob?.source === "air-import-job" &&
    String(prefillFromJob?.job_id ?? "").trim() !== "";
  const isServiceJobPrefillFlow =
    prefillFromJob?.source === "service-job" &&
    String(prefillFromJob?.job_id ?? "").trim() !== "";
  const isJobChargesPrefillFlow =
    isAirImportJobPrefillFlow || isServiceJobPrefillFlow;
  const prefillJobId = String(prefillFromJob?.job_id ?? "").trim();

  const [prefillShipmentOptions, setPrefillShipmentOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);

  // Fetch / set a common shipment options list once for this flow using job_id,
  // so all Shipment No fields share the same options.
  useEffect(() => {
    if (!isJobChargesPrefillFlow || !prefillJobId) {
      setPrefillShipmentOptions([]);
      return;
    }

    // Accounts → Service Job: shipment no is the job id itself.
    if (isServiceJobPrefillFlow) {
      setPrefillShipmentOptions([{ value: prefillJobId, label: prefillJobId }]);
      return;
    }

    commonSearchAPI({ endpoint: URL.filterJobCreate, query: prefillJobId })
      .then((rows) => {
        const arr = Array.isArray(rows)
          ? (rows as Array<Record<string, unknown>>)
          : [];
        const opts = mapJobCreateDropdownOptions(arr);
        // Always include job_id so estimates rows remain selectable.
        if (prefillJobId && !opts.some((o) => o.value === prefillJobId)) {
          opts.unshift({ value: prefillJobId, label: prefillJobId });
        }
        // Ensure house shipment nos from prefill charges are available.
        const fromCharges = Array.from(
          new Set(
            (prefillFromJob?.charges ?? [])
              .map((c) => String(c.shipment_no ?? "").trim())
              .filter(Boolean),
          ),
        );
        for (const shipmentNo of fromCharges) {
          if (!opts.some((o) => o.value === shipmentNo)) {
            opts.push({ value: shipmentNo, label: shipmentNo });
          }
        }
        setPrefillShipmentOptions(opts);
      })
      .catch(() => {
        const fromCharges = Array.from(
          new Set(
            (prefillFromJob?.charges ?? [])
              .map((c) => String(c.shipment_no ?? "").trim())
              .filter(Boolean),
          ),
        );
        const fallback = fromCharges.length
          ? fromCharges.map((s) => ({ value: s, label: s }))
          : prefillJobId
            ? [{ value: prefillJobId, label: prefillJobId }]
            : [];
        setPrefillShipmentOptions(fallback);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isJobChargesPrefillFlow, isServiceJobPrefillFlow, prefillJobId]);

  // When charges are prefilled from a job and vendor is manually selected,
  // auto-fetch SAC codes once shipment_no + charge_id exist.
  // Do not re-fetch after the user clears SAC (attempt is tracked per shipment+charge).
  const sacAutoFillAttemptedRef = useRef<Set<string>>(new Set());
  const prefillSacKey = form.values.charges_data
    .map((c) => `${c.shipment_no}|${c.charge_id}`)
    .join(",");
  useEffect(() => {
    if (!isIndiaUser) return;
    if (!prefillFromJob) return;
    if (
      prefillFromJob.source !== "air-import-job" &&
      prefillFromJob.source !== "service-job"
    ) {
      return;
    }
    if (!String(form.values.agent_code ?? "").trim()) return; // only after manual vendor select
    if (isViewMode || isEditMode || isReversal) return;

    (form.values.charges_data ?? []).forEach((row, idx) => {
      const shipmentNo = String(row.shipment_no ?? "").trim();
      const chargeId = row.charge_id != null ? Number(row.charge_id) : null;
      const hasSac = String(row.tax_code ?? "").trim() !== "";
      if (!shipmentNo || chargeId == null || hasSac) return;
      const attemptKey = `${shipmentNo}|${chargeId}`;
      if (sacAutoFillAttemptedRef.current.has(attemptKey)) return;
      sacAutoFillAttemptedRef.current.add(attemptKey);
      fetchSacForChargeRow(idx, chargeId, shipmentNo);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillSacKey, prefillFromJob, form.values.agent_code, isIndiaUser]);

  useEffect(() => {
    const effectiveCurrency =
      form.values.currency_id || defaultBranchCurrencyId || "";
    if (!effectiveCurrency) return;
    if (!form.values.currency_id) {
      form.setFieldValue("currency_id", defaultBranchCurrencyId);
    }
    // Don't overwrite charges_data in view/edit — they were loaded from list state
    // Don't touch reversal rows programmatically — amounts must mirror source so difference_amount stays 0
    if (isViewMode || isEditMode || isReversal) return;
    // Set local currency + ROE on charge rows
    const charges = form.values.charges_data;
    const next = charges.map((c) => {
      const resolvedId =
        c.currency_id ?? (effectiveCurrency ? Number(effectiveCurrency) : null);
      const currencyIdStr =
        resolvedId != null ? String(resolvedId) : effectiveCurrency;
      const code =
        currencyOptions.find((o) => o.value === currencyIdStr)?.label ?? "";
      const patch: Partial<ChargeRow> = {};
      if (c.currency_id == null && resolvedId != null) {
        patch.currency_id = resolvedId;
      }
      if (isLocalCurrency(code, currencyIdStr) && c.roe !== 1) {
        patch.roe = 1;
      }
      return Object.keys(patch).length > 0 ? { ...c, ...patch } : c;
    });
    if (
      next.some(
        (c, i) =>
          c.currency_id !== charges[i]?.currency_id ||
          c.roe !== charges[i]?.roe,
      )
    ) {
      form.setFieldValue("charges_data", next);
    }
    // Sync header ROE when currency is set (create flow)
    if (!isViewMode && !isEditMode && !isReversal) {
      const currCode =
        currencyOptions.find((o) => o.value === effectiveCurrency)?.label ?? "";
      if (currCode && form.values.roe == null) {
        syncRoeForCurrencyChange(
          currCode,
          (roe) => form.setFieldValue("roe", roe),
          effectiveCurrency,
        );
      }
    }
  }, [
    defaultBranchCurrencyId,
    form.values.currency_id,
    isViewMode,
    isEditMode,
    isReversal,
    currencyOptions,
    syncRoeForCurrencyChange,
    isLocalCurrency,
  ]);

  // Auto-calc amount_in_local = ROE * Amount, and overseas VAT = local × rate / 100.
  // India same-row GST is applied only via Calculate GST (not live).
  // Include amount_in_local in the key so a later write that resets local to 0
  // re-triggers sync instead of sticking.
  const chargesAmountRoeKey = form.values.charges_data
    .map(
      (c) =>
        `${c.amount}-${c.roe}-${c.amount_in_local}-${String(c.tax_code ?? "").trim()}-${c.igst_rate}-${c.cgst_rate}-${c.sgst_rate}`,
    )
    .join(",");
  useEffect(() => {
    if (isReversal) return;
    // Posted: do not rewrite charge locals/VAT from rates (keep API figures).
    const statusUpper = String(
      saveResponse?.status ?? form.values.status ?? "",
    )
      .trim()
      .toUpperCase();
    if (statusUpper === "POSTED") return;
    const charges = form.values.charges_data;
    let changed = false;
    const next = charges.map((c) => {
      // Appended VAT/GST tax rows keep their breakup amounts as-is.
      if (shouldPreserveChargeLocalAmount(c)) {
        return c;
      }
      const local = hasStoredChargeLocalAmount(c.amount_in_local)
        ? c.amount_in_local
        : computeChargeLocalAmount(c.amount, c.roe);
      if (!isIndiaUser) {
        const vat = applyVat
          ? calcChargeVatAmount(local, c.igst_rate)
          : null;
        if (local !== (c.amount_in_local ?? null) || vat !== (c.igst ?? null)) {
          changed = true;
        }
        return { ...c, amount_in_local: local, igst: vat };
      }
      // India Unregistered / SEZ: keep local only — no same-row GST.
      if (!showGstTax) {
        if (
          local !== (c.amount_in_local ?? null) ||
          c.igst_rate != null ||
          c.cgst_rate != null ||
          c.sgst_rate != null ||
          c.igst != null ||
          c.cgst != null ||
          c.sgst != null
        ) {
          changed = true;
        }
        return { ...c, amount_in_local: local, ...EMPTY_SAME_ROW_GST };
      }
      // India: keep stored local. Clear same-row GST when SAC removed; otherwise
      // keep values set by Calculate GST (do not live-recompute from rates).
      const sac = String(c.tax_code ?? "").trim();
      if (!sac) {
        if (
          local !== (c.amount_in_local ?? null) ||
          c.igst_rate != null ||
          c.cgst_rate != null ||
          c.sgst_rate != null ||
          c.igst != null ||
          c.cgst != null ||
          c.sgst != null
        ) {
          changed = true;
        }
        return { ...c, amount_in_local: local, ...EMPTY_SAME_ROW_GST };
      }
      if (local !== (c.amount_in_local ?? null)) {
        changed = true;
        return { ...c, amount_in_local: local };
      }
      return c;
    });
    if (changed) form.setFieldValue("charges_data", next);
  }, [chargesAmountRoeKey, isReversal, isIndiaUser, showGstTax, applyVat]);

  // India same-row GST rates are fetched only inside Calculate GST (not on state/SAC change).

  // Tax tab: fetch GST (India) or VAT (overseas) breakup after save (Invoice pattern).
  // India Overseas CRJ: keep Tax tab, do not hit GST breakup API.
  useEffect(() => {
    if (
      chargesTabActive !== "tax" ||
      !saveResponse?.id ||
      !showTaxTab
    ) {
      return;
    }
    if (isIndiaUser && isOverseasCrjDaybook) {
      setTaxBreakup(null);
      setTaxBreakupLoading(false);
      return;
    }
    let cancelled = false;
    setTaxBreakupLoading(true);
    setTaxBreakup(null);
    const idPayload = isReversal
      ? { reverse_supplier_invoice_id: saveResponse.id as number }
      : { supplier_invoice_id: saveResponse.id as number };
    fetchSupplierTaxBreakup(idPayload, { vat: applyVat })
      .then((data) => {
        if (!cancelled) setTaxBreakup(data);
      })
      .catch(() => {
        if (!cancelled) setTaxBreakup(null);
      })
      .finally(() => {
        if (!cancelled) setTaxBreakupLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    chargesTabActive,
    saveResponse?.id,
    showTaxTab,
    isReversal,
    applyVat,
    isIndiaUser,
    isOverseasCrjDaybook,
  ]);

  useEffect(() => {
    if (!isEditMode) {
      editAmountCalcBaselineRef.current = null;
      return;
    }
    editAmountCalcBaselineRef.current = null;
  }, [invoiceFromState?.id, supplierInvoiceIdFromRoute, isEditMode]);

  const shouldSkipAmountAutoCalc = useCallback(() => {
    if (isReversal || isViewMode) return true;
    // Posted docs: keep API/persisted amounts — do not recompute (VAT row remap
    // would otherwise double-count charge igst into approved_amount).
    const statusUpper = String(
      saveResponse?.status ?? form.values.status ?? "",
    )
      .trim()
      .toUpperCase();
    if (statusUpper === "POSTED") return true;
    if (!isEditMode) return false;
    const baseline = editAmountCalcBaselineRef.current;
    if (!baseline) return true;
    return (
      buildAmountCalcBaseline({
        taxable_amount: form.values.taxable_amount,
        non_taxable_amount: form.values.non_taxable_amount,
        cgst_amount: form.values.cgst_amount,
        sgst_amount: form.values.sgst_amount,
        igst_amount: form.values.igst_amount,
        roe: form.values.roe,
        charges_data: form.values.charges_data,
      }) === baseline
    );
  }, [
    form.values.taxable_amount,
    form.values.non_taxable_amount,
    form.values.cgst_amount,
    form.values.sgst_amount,
    form.values.igst_amount,
    form.values.roe,
    form.values.charges_data,
    form.values.status,
    saveResponse?.status,
    isEditMode,
    isReversal,
    isViewMode,
  ]);

  // Header VAT Amount is manual — do not auto-sum from charge rows.

  // Clear GST values when fields are hidden or disabled (Unregistered / SEZ /
  // same-state swap). Charge same-row GST clears with Unregistered/SEZ only.
  useEffect(() => {
    if (!isIndiaUser) return;
    if (shouldSkipAmountAutoCalc()) return;

    // Disabled / fully off (Unregistered, SEZ): clear all header + charge GST.
    if (!showGstTax) {
      if (gstApplied) setGstApplied(false);
      if (
        form.values.cgst_amount != null ||
        form.values.sgst_amount != null ||
        form.values.igst_amount != null
      ) {
        form.setFieldValue("cgst_amount", null);
        form.setFieldValue("sgst_amount", null);
        form.setFieldValue("igst_amount", null);
      }
      const charges = form.values.charges_data ?? [];
      let changed = false;
      const next = charges.map((c) => {
        if (isSupplierGstChargeRow(c) || shouldPreserveChargeLocalAmount(c)) {
          return c;
        }
        if (
          c.igst != null ||
          c.cgst != null ||
          c.sgst != null ||
          c.igst_rate != null ||
          c.cgst_rate != null ||
          c.sgst_rate != null
        ) {
          changed = true;
          return { ...c, ...EMPTY_SAME_ROW_GST };
        }
        return c;
      });
      if (changed) form.setFieldValue("charges_data", next);
      return;
    }

    // Header: clear GST amounts for columns that are not currently shown.
    if (!headerShowCgstSgst) {
      if (form.values.cgst_amount != null) form.setFieldValue("cgst_amount", null);
      if (form.values.sgst_amount != null) form.setFieldValue("sgst_amount", null);
    }
    if (!headerShowIgst) {
      if (form.values.igst_amount != null) form.setFieldValue("igst_amount", null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    showGstTax,
    headerShowCgstSgst,
    headerShowIgst,
    isIndiaUser,
    shouldSkipAmountAutoCalc,
  ]);

  // Overseas CRJ: clear same-row GST + remove India GST ChargeMaster rows;
  // hide charge/header GST cols; null header GST amounts.
  useEffect(() => {
    if (!isIndiaUser || !isOverseasCrjDaybook) return;
    if (shouldSkipAmountAutoCalc()) return;
    if (gstApplied) setGstApplied(false);
    if (taxBreakup != null) setTaxBreakup(null);
    if (
      form.values.cgst_amount != null ||
      form.values.sgst_amount != null ||
      form.values.igst_amount != null
    ) {
      form.setFieldValue("cgst_amount", null);
      form.setFieldValue("sgst_amount", null);
      form.setFieldValue("igst_amount", null);
    }
    let changed = false;
    const next = (form.values.charges_data ?? [])
      .filter((c) => {
        if (isSupplierVatBreakupRow(c)) return true;
        if (isSupplierGstChargeRow(c)) {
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
          return { ...c, ...EMPTY_SAME_ROW_GST };
        }
        return c;
      });
    if (changed) form.setFieldValue("charges_data", next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOverseasCrjDaybook, isIndiaUser, shouldSkipAmountAutoCalc]);

  // Header Taxable / Non Taxable / GST are manual — do not auto-fill from charges.

  // Inv/Crn Amount = (taxable + non-taxable) × Agent INV/CRN ROE + GST/VAT (GST/VAT are not ROE-converted)
  const invCrnCalcKey = [
    form.values.taxable_amount,
    form.values.non_taxable_amount,
    form.values.cgst_amount,
    form.values.sgst_amount,
    form.values.igst_amount,
    form.values.roe,
  ].join("|");
  useEffect(() => {
    if (shouldSkipAmountAutoCalc()) return;
    const roe = parseNum(form.values.roe) ?? 1;
    const gstOrVat = showGstTax
      ? (parseNum(form.values.cgst_amount) ?? 0) +
        (parseNum(form.values.sgst_amount) ?? 0) +
        (parseNum(form.values.igst_amount) ?? 0)
      : applyVat
        ? (parseNum(form.values.igst_amount) ?? 0)
        : 0;
    const nextInv = computeInvCrnAmountFromHeader(
      parseNum(form.values.taxable_amount) ?? 0,
      parseNum(form.values.non_taxable_amount) ?? 0,
      roe,
      gstOrVat,
    );
    if (nextInv !== (form.values.Inv_crn_amount ?? null)) {
      form.setFieldValue("Inv_crn_amount", nextInv);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invCrnCalcKey, showGstTax, applyVat, shouldSkipAmountAutoCalc]);

  // Auto-calc Approved Amount = |sum(Dr) − sum(Cr)| of charge local amounts.
  // Always use the grid line locals so Approved matches the charges total
  // (e.g. 85,328.46), even on unposted edit where the API header still has 85,328.47.
  // India: do not add GST columns — Calculate GST appends SAC-wise ChargeMaster
  // rows whose local amounts already carry tax (adding columns would double-count).
  // Overseas: include same-row VAT (igst) until VAT ChargeMaster rows are appended.
  // Difference Amount = Inv/Crn Amount − Approved Amount.
  const chargesNetKey = form.values.charges_data
    .map(
      (c) =>
        `${c.amount_in_local}-${c.igst}-${c.cgst}-${c.sgst}-${c.Dr_Cr}-${c.is_gst_breakup ? 1 : 0}-${c.charge_name ?? ""}-${c.charge_code ?? ""}`,
    )
    .join(",");
  useEffect(() => {
    if (isReversal) return;
    const statusUpper = String(
      saveResponse?.status ?? form.values.status ?? "",
    )
      .trim()
      .toUpperCase();
    if (statusUpper === "POSTED") return;
    const charges = form.values.charges_data ?? [];
    const nextApproved = computeApprovedAmountFromCharges(charges, {
      isIndiaUser,
    });
    if (nextApproved !== (form.values.approved_amount ?? null)) {
      form.setFieldValue("approved_amount", nextApproved);
    }

    const inv = parseNum(form.values.Inv_crn_amount) ?? 0;
    const approved = nextApproved ?? 0;
    const diff = clampLocalAmount(round2(inv - approved));
    if (diff !== (form.values.difference_amount ?? null)) {
      form.setFieldValue("difference_amount", diff);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    chargesNetKey,
    form.values.Inv_crn_amount,
    form.values.approved_amount,
    form.values.difference_amount,
    form.values.status,
    saveResponse?.status,
    isIndiaUser,
    isReversal,
  ]);

  // Charges footer totals — same layout as invoice / payment request.
  // INV local total is Dr − Cr (charge rows are Dr, so the total is positive).
  // CRN inverts that to Cr − Dr (charge rows are Cr) so the same positive
  // format is kept. Reversal flips the direction again.
  // India GST column totals use calculated rows when present, otherwise
  // header CGST/SGST/IGST.
  // Overseas VAT Total: charge.igst before post; after VAT ChargeMaster rows
  // exist, use those rows only (never both — same exclusivity as approved_amount).
  const chargesSectionTotals = useMemo(() => {
    const isCrnType = form.values.type === "CRN";
    const netDirection: "drMinusCr" | "crMinusDr" =
      isReversal === isCrnType ? "drMinusCr" : "crMinusDr";
    const charges = form.values.charges_data ?? [];
    const hasVatBreakupRows = charges.some((row) =>
      isSupplierVatBreakupRow(row),
    );
    let local = 0;
    let igst = 0;
    let cgst = 0;
    let sgst = 0;
    let vat = 0;
    let hasGstRows = false;
    let hasChargeVat = false;
    let breakupLocal = 0;
    let breakupIgst = 0;
    let breakupCgst = 0;
    let breakupSgst = 0;

    for (const row of charges) {
      const signed = signedByDrCr(
        truncateLocalAmountToTwoDecimals(parseNum(row.amount_in_local) ?? 0) ??
          0,
        row.Dr_Cr,
        netDirection,
      );

      const gstKind = resolveSupplierGstKind(row.charge_name);
      if (gstKind || (isSupplierGstChargeRow(row) && !isSupplierVatBreakupRow(row))) {
        hasGstRows = true;
        breakupLocal += signed;
        if (gstKind === "IGST") breakupIgst += signed;
        else if (gstKind === "CGST") breakupCgst += signed;
        else if (gstKind === "SGST") breakupSgst += signed;
        continue;
      }

      local += signed;

      // VAT ChargeMaster rows (appended on post): count local amount as VAT total.
      if (isSupplierVatBreakupRow(row)) {
        hasChargeVat = true;
        vat += signed;
        continue;
      }

      // Pre-post overseas: VAT lives on charge.igst. Skip once VAT rows exist.
      if (hasVatBreakupRows) continue;
      const vatAmount = parseNum(row.igst);
      if (vatAmount != null) {
        hasChargeVat = true;
        vat += signedByDrCr(vatAmount, row.Dr_Cr, netDirection);
      }
    }

    // Same-row GST on ops (live unposted / native CRJ before Post).
    let sameIgst = 0;
    let sameCgst = 0;
    let sameSgst = 0;
    let hasSameRowGst = false;
    if (showGstTax) {
      for (const row of charges) {
        if (isSupplierGstChargeRow(row) || isSupplierVatBreakupRow(row)) {
          continue;
        }
        const iAmt = parseNum(row.igst) ?? 0;
        const cAmt = parseNum(row.cgst) ?? 0;
        const sAmt = parseNum(row.sgst) ?? 0;
        if (iAmt || cAmt || sAmt) hasSameRowGst = true;
        sameIgst += signedByDrCr(iAmt, row.Dr_Cr, netDirection);
        sameCgst += signedByDrCr(cAmt, row.Dr_Cr, netDirection);
        sameSgst += signedByDrCr(sAmt, row.Dr_Cr, netDirection);
      }
    }

    if (showGstTax && hasSameRowGst) {
      // Prefer same-row so charge edits update footer (PRQ→CRJ parity with native).
      igst = sameIgst;
      cgst = sameCgst;
      sgst = sameSgst;
      local += igst + cgst + sgst;
    } else if (showGstTax && hasGstRows) {
      igst = breakupIgst;
      cgst = breakupCgst;
      sgst = breakupSgst;
      local += breakupLocal;
    } else if (showGstTax) {
      igst = parseNum(form.values.igst_amount) ?? 0;
      cgst = parseNum(form.values.cgst_amount) ?? 0;
      sgst = parseNum(form.values.sgst_amount) ?? 0;
      // INV reversal copies positive header GST; flip the sign so it follows
      // the reversed charge direction. CRN already uses the inverted net, so
      // its header GST stays positive like INV.
      if (isReversal && !isCrnType) {
        igst = -igst;
        cgst = -cgst;
        sgst = -sgst;
      }
      local += igst + cgst + sgst;
    }

    const vatTotal = applyVat
      ? hasChargeVat
        ? vat
        : (parseNum(form.values.igst_amount) ?? 0)
      : 0;

    return {
      local_total: clampLocalAmount(local) ?? 0,
      igst_total: clampGstAmount(showGstTax ? igst : 0) ?? 0,
      cgst_total: clampGstAmount(showGstTax ? cgst : 0) ?? 0,
      sgst_total: clampGstAmount(showGstTax ? sgst : 0) ?? 0,
      vat_total: clampLocalAmount(vatTotal) ?? 0,
    };
  }, [
    form.values.charges_data,
    form.values.igst_amount,
    form.values.cgst_amount,
    form.values.sgst_amount,
    form.values.type,
    showGstTax,
    applyVat,
    isReversal,
  ]);

  /** India totals strip, from the Charge Master tax flag. TDS rows are left out. */
  const chargeTaxTotals = useMemo(() => {
    const netDirection =
      isReversal === (form.values.type === "CRN") ? "drMinusCr" : "crMinusDr";
    return buildChargeTaxTotals(
      (form.values.charges_data ?? [])
        .filter((row) => row.is_tax === true || !isSupplierTdsChargeRow(row))
        .map((row) => ({
          charge_id: row.charge_id,
          charge_code: row.charge_code,
          charge_name: row.charge_name,
          is_tax: row.is_tax,
          amount: signedByDrCr(
            truncateLocalAmountToTwoDecimals(
              parseNum(row.amount_in_local) ?? 0,
            ) ?? 0,
            row.Dr_Cr,
            netDirection,
          ),
        })),
    );
  }, [form.values.charges_data, form.values.type, isReversal]);

  // Map list page row data (location.state) to form for view/edit and reversal create (same flow as ReceiptCreate)
  useEffect(() => {
    const runForViewEdit = isViewMode || isEditMode;
    const runForReversalCreate =
      isReversalCreate && invoiceFromState?.id != null;
    if (!runForViewEdit && !runForReversalCreate) return;
    if (!invoiceFromState || invoiceFromState.id == null) return;
    const data = invoiceFromState as Record<string, unknown>;
    if (isReversal) {
      const agentFlag = parseIsAgentFromInvoiceRecord(data);
      if (agentFlag !== undefined) {
        reversalIsAgentRef.current = agentFlag;
      }
    }
    // Sorted here too: reversal create below matches these lines by position.
    const chargesArray = sortApiChargesById(
      Array.isArray(data.charges)
        ? (data.charges as ApiCharge[])
        : Array.isArray(data.charges_data)
          ? (data.charges_data as ApiCharge[])
          : [],
    );
    let mappedCharges =
      chargesArray.length > 0 ? mapApiChargesToRows(chargesArray) : [];
    // Dr/Cr handling:
    // - View/Edit: keep Dr/Cr as returned by API (including GST/TDS-generated rows).
    // - Reversal Create: invert charge row Dr/Cr relative to source invoice.
    const sourceType = ((data.type as "INV" | "CRN" | undefined) ?? "INV") as
      | "INV"
      | "CRN";
    const sourceHeaderRaw =
      (data as { Dr_Cr?: unknown; Dr_cr?: unknown; dr_cr?: unknown }).Dr_Cr ??
      (data as { Dr_cr?: unknown }).Dr_cr ??
      (data as { dr_cr?: unknown }).dr_cr;
    const headerDrCr = runForReversalCreate
      ? String(sourceHeaderRaw ?? "").trim() !== ""
        ? invertNormalizedDrCr(normalizeDrCr(sourceHeaderRaw))
        : getReversalDrCrDefaultsByType(sourceType).header
      : String(data.Dr_Cr ?? "").trim() !== ""
        ? normalizeDrCr(data.Dr_Cr)
        : isReversal
          ? getReversalDrCrDefaultsByType(sourceType).header
          : getDrCrDefaultsByType(sourceType).header;
    if (runForReversalCreate) {
      mappedCharges = mappedCharges.map((c, i) => {
        const src = chargesArray[i] as ApiCharge & {
          Dr_cr?: string;
          dr_cr?: string;
        };
        const raw = src?.Dr_Cr ?? src?.Dr_cr ?? src?.dr_cr;
        return {
          ...c,
          Dr_Cr:
            raw == null || String(raw).trim() === ""
              ? getReversalDrCrDefaultsByType(sourceType).charge
              : invertNormalizedDrCr(normalizeDrCr(raw)),
        };
      });
    }
    // Reversal create: daybook empty so user selects; date and due_date auto-set to today
    const daybookId = runForReversalCreate
      ? ""
      : data.day_book_id != null
        ? String(data.day_book_id)
        : "";

    // Reversal create: Credit Journal Voucher date and Agent INV/CRN Detail due_date auto-set to today
    // List API date formats may vary (DD-MM-YYYY vs YYYY-MM-DD); use parseDateOnly first.
    const dateValue = runForReversalCreate
      ? new Date()
      : (parseDateOnly((data.date as string) ?? undefined) ??
        normalizeDate((data.date as string) ?? null));
    const dueDateValue = runForReversalCreate
      ? new Date()
      : (parseDateOnly((data.due_date as string) ?? undefined) ??
        normalizeDate((data.due_date as string) ?? null));

    // Reversal create: do not set saveResponse so daybook and date stay editable; saveResponse set after POST
    if (!runForReversalCreate) {
      writeSaveResponse({
        id: data.id != null ? Number(data.id) : undefined,
        crj_number: data.crj_number != null ? String(data.crj_number) : "",
        reverse_crj_number:
          data.reverse_crj_number != null
            ? String(data.reverse_crj_number)
            : "",
        Inv_Crn_no: data.Inv_Crn_no != null ? String(data.Inv_Crn_no) : "",
        status: data.status != null ? String(data.status) : "UNPOSTED",
      });
    }
    const resolvedAgentName = resolveAgentDisplayNameFromInvoiceRecord(data);
    const resolvedAgentCode = resolveAgentCodeFromInvoiceRecord(data);
    setAgentDisplayName(resolvedAgentName);
    agentDisplayNameRef.current = resolvedAgentName;
    // Reversal create: do not copy source attachments — user uploads manually if needed
    const mappedSupportingDocuments = runForReversalCreate
      ? []
      : mapApiDocumentsToSupportingDocuments(
          (data.documents ??
            data.supporting_documents ??
            (invoiceFromState as { documents?: unknown })?.documents ??
            (invoiceFromState as { supporting_documents?: unknown })
              ?.supporting_documents) as Array<Record<string, any>> | undefined,
        );
    form.setValues({
      cbp_number: (data.cbp_number ?? "") as string,
      cost_center: (data.cost_center ?? "") as string,
      day_book_id: daybookId,
      date: dateValue,
      due_date: dueDateValue,
      creditor_agent: (resolvedAgentName ??
        (data.creditor_agent ?? "")) as string,
      agent_code: resolvedAgentCode,
      state_id: data.state_id != null ? String(data.state_id) : "",
      tds_section_code: (data.tds_section_code ?? "") as string,
      note: (data.note ?? "") as string,
      narration: (data.narration ?? "") as string,
      fapiao_no: (data.fapiao_no ?? "") as string,
      customer_gst_no: (data.customer_gst_no ?? "") as string,
      location_gst_no: (data.location_gst_no ?? "") as string,
      type: ((data.type as "INV" | "CRN" | undefined) ?? "INV") as
        "INV" | "CRN",
      proforma_no: (data.proforma_no ?? "") as string,
      proforma_date:
        parseDateOnly((data.proforma_date as string) ?? undefined) ??
        normalizeDate((data.proforma_date as string) ?? null),
      Inv_Crn_note:
        parseDateOnly((data.Inv_Crn_note as string) ?? undefined) ??
        normalizeDate((data.Inv_Crn_note as string) ?? null),
      Inv_Crn_no: (data.Inv_Crn_no ?? "") as string,
      roe:
        data.roe != null && data.roe !== ""
          ? parseRoeForPayload(data.roe)
          : null,
      currency_id: data.currency_id != null ? String(data.currency_id) : "",
      taxable_amount:
        data.taxable_amount != null
          ? parseFloat(String(data.taxable_amount))
          : null,
      non_taxable_amount:
        data.non_taxable_amount != null
          ? parseFloat(String(data.non_taxable_amount))
          : null,
      cgst_amount:
        data.cgst_amount != null ? parseFloat(String(data.cgst_amount)) : null,
      sgst_amount:
        data.sgst_amount != null ? parseFloat(String(data.sgst_amount)) : null,
      igst_amount:
        data.igst_amount != null ? parseFloat(String(data.igst_amount)) : null,
      Inv_crn_amount: (() => {
        const statusUpper = String(data.status ?? "UNPOSTED")
          .trim()
          .toUpperCase();
        if (isReversal || statusUpper === "POSTED") {
          return toLocalAmount(data.Inv_crn_amount);
        }
        const taxable =
          data.taxable_amount != null
            ? parseFloat(String(data.taxable_amount)) || 0
            : 0;
        const nonTaxable =
          data.non_taxable_amount != null
            ? parseFloat(String(data.non_taxable_amount)) || 0
            : 0;
        const roe =
          data.roe != null && data.roe !== ""
            ? (parseRoeForPayload(data.roe) ?? 1)
            : 1;
        return computeInvCrnAmountFromHeader(
          taxable,
          nonTaxable,
          Number(roe) || 1,
          headerGstOrVatAmount(
            data.cgst_amount,
            data.sgst_amount,
            data.igst_amount,
          ),
        );
      })(),
      approved_amount: (() => {
        const statusUpper = String(data.status ?? "UNPOSTED")
          .trim()
          .toUpperCase();
        if (isReversal || statusUpper === "POSTED") {
          return toLocalAmount(data.approved_amount);
        }
        return computeApprovedAmountFromCharges(mappedCharges, { isIndiaUser });
      })(),
      difference_amount: (() => {
        const statusUpper = String(data.status ?? "UNPOSTED")
          .trim()
          .toUpperCase();
        if (isReversal || statusUpper === "POSTED") {
          return toLocalAmount(data.difference_amount);
        }
        const taxable =
          data.taxable_amount != null
            ? parseFloat(String(data.taxable_amount)) || 0
            : 0;
        const nonTaxable =
          data.non_taxable_amount != null
            ? parseFloat(String(data.non_taxable_amount)) || 0
            : 0;
        const roe =
          data.roe != null && data.roe !== ""
            ? (parseRoeForPayload(data.roe) ?? 1)
            : 1;
        const inv = computeInvCrnAmountFromHeader(
          taxable,
          nonTaxable,
          Number(roe) || 1,
          headerGstOrVatAmount(
            data.cgst_amount,
            data.sgst_amount,
            data.igst_amount,
          ),
        );
        const approved = computeApprovedAmountFromCharges(mappedCharges, {
          isIndiaUser,
        });
        return clampLocalAmount(round2(inv - approved));
      })(),
      status: (runForReversalCreate
        ? "UNPOSTED"
        : (data.status ?? "UNPOSTED")) as string,
      Dr_Cr: headerDrCr,
      charges_data: mappedCharges,
      supporting_documents: mappedSupportingDocuments,
    });
    // Force charges to apply (same as ReceiptCreate: setFieldValue after setValues so list array is always shown)
    form.setFieldValue("charges_data", mappedCharges);
    form.setFieldValue("supporting_documents", mappedSupportingDocuments);
    // Edit/view/reversal load: show charge GST cols when GST already present.
    setGstApplied(chargesHaveManualGstApplied(mappedCharges));
    const reversalSourceId = Number(
      (location.state as { id?: number } | null | undefined)?.id,
    );
    const fetchedCrjId = Number(
      (invoiceFromRouteFetch as { id?: number } | null | undefined)?.id,
    );
    if (
      runForReversalCreate &&
      invoiceFromRouteFetch &&
      Number.isFinite(reversalSourceId) &&
      fetchedCrjId === reversalSourceId
    ) {
      setCrjDetailsReady(true);
    }
    const loadedInvNo = String(data.Inv_Crn_no ?? "").trim();
    const loadedInvDate =
      parseDateOnly((data.Inv_Crn_note as string) ?? undefined) ??
      normalizeDate((data.Inv_Crn_note as string) ?? null);
    setActualInvAlreadySet(Boolean(loadedInvNo && loadedInvDate));
    if (isEditMode) {
      editAmountCalcBaselineRef.current = buildAmountCalcBaseline({
        taxable_amount:
          data.taxable_amount != null
            ? parseFloat(String(data.taxable_amount))
            : null,
        non_taxable_amount:
          data.non_taxable_amount != null
            ? parseFloat(String(data.non_taxable_amount))
            : null,
        cgst_amount:
          data.cgst_amount != null
            ? parseFloat(String(data.cgst_amount))
            : null,
        sgst_amount:
          data.sgst_amount != null
            ? parseFloat(String(data.sgst_amount))
            : null,
        igst_amount:
          data.igst_amount != null
            ? parseFloat(String(data.igst_amount))
            : null,
        roe:
          data.roe != null && data.roe !== ""
            ? parseFloat(String(data.roe))
            : null,
        charges_data: mappedCharges,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    invoiceFromState?.id,
    invoiceFromRouteFetch,
    isViewMode,
    isEditMode,
    isReversalCreate,
    isReversal,
    location.key,
  ]);

  // Auto-select daybook when coming from Payment Request → Create Supplier Invoice
  useEffect(() => {
    const prData = (location.state as { paymentRequestData?: Record<string, unknown> })
      ?.paymentRequestData;
    if (!prData || isViewMode || isEditMode || isReversal) return;
    if (!daybookOptions.length) return;
    if (form.values.day_book_id) return;

    const targetLabel = resolveDaybookLabelFromPaidToType(prData.paid_to_type);
    const daybook = daybookOptions.find(
      (o) => o.label.trim().toUpperCase() === targetLabel,
    );
    if (daybook) {
      form.setFieldValue("day_book_id", daybook.value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daybookOptions]);

  // Pre-fill from Payment Request when navigating from PaymentRequestApproval (Create Supplier Invoice)
  useEffect(() => {
    const prData = (location.state as any)?.paymentRequestData as
      Record<string, any> | null | undefined;
    if (!prData || isViewMode || isEditMode || isReversal) return;

    const prqIdNum = Number(prData.id);
    sourcePrqIdRef.current =
      Number.isFinite(prqIdNum) && prqIdNum > 0 ? prqIdNum : null;

    const prDate = parseDateOnly(String(prData.date ?? "")) ?? null;
    const amountNum =
      prData.amount != null && prData.amount !== ""
        ? parseFloat(String(prData.amount)) || null
        : null;
    const localAmountNum =
      prData.local_amount != null && prData.local_amount !== ""
        ? parseFloat(String(prData.local_amount)) || null
        : null;

    const charges = Array.isArray(prData.charges) ? prData.charges : [];
    // Taxable / non-taxable come from PRQ local amounts (GST rows still feed CGST/SGST/IGST).
    const agentInvSplit = splitPrqChargesForSupplierInvoiceAgentInv(
      charges,
      localAmountNum ?? amountNum,
    );
    const mappedCharges: ChargeRow[] = agentInvSplit.charges.map((c) =>
      mapPaymentRequestChargeToSupplierRow(c),
    );

    // Header fields
    const actualInvNo = String(
      prData.actual_inv_no ?? prData.actual_invoice_no ?? "",
    ).trim();
    const actualInvDate =
      parseDateOnly(
        String(prData.actual_inv_date ?? prData.actual_invoice_date ?? ""),
      ) ?? null;
    const proformaNo = String(
      prData.proforma_inv_no ??
        prData.proforma_invoice_no ??
        prData.proforma_no ??
        "",
    ).trim();
    const proformaDate =
      parseDateOnly(
        String(
          prData.proforma_inv_date ??
            prData.proforma_invoice_date ??
            prData.proforma_date ??
            "",
        ),
      ) ?? null;
    form.setFieldValue("proforma_no", proformaNo);
    if (proformaDate) {
      form.setFieldValue("proforma_date", proformaDate);
    }
    form.setFieldValue("Inv_Crn_no", actualInvNo);
    if (actualInvDate) {
      form.setFieldValue("Inv_Crn_note", actualInvDate);
    }
    setActualInvAlreadySet(Boolean(actualInvNo && actualInvDate));
    form.setFieldValue("creditor_agent", String(prData.paid_to ?? ""));
    form.setFieldValue("agent_code", String(prData.paid_to ?? ""));
    form.setFieldValue("customer_gst_no", String(prData.customer_gst_no ?? ""));
    form.setFieldValue("location_gst_no", String(prData.location_gst_no ?? ""));
    form.setFieldValue(
      "tds_section_code",
      String(prData.tds_section_code ?? ""),
    );

    // State
    if (prData.state_id != null) {
      form.setFieldValue("state_id", String(prData.state_id));
    }

    // Currency (header)
    if (prData.currency_id != null) {
      form.setFieldValue("currency_id", String(prData.currency_id));
    }

    // Date / due date
    if (prDate) {
      form.setFieldValue("date", prDate);
      form.setFieldValue("due_date", prDate);
    }

    // Invoice amount — prefer the PRQ local split (taxable/non-taxable + GST).
    const localInvoiceAmount =
      (agentInvSplit.taxable_amount ?? 0) +
      (agentInvSplit.non_taxable_amount ?? 0) +
      (agentInvSplit.cgst_amount ?? 0) +
      (agentInvSplit.sgst_amount ?? 0) +
      (agentInvSplit.igst_amount ?? 0);
    const hasLocalInvoiceAmount =
      agentInvSplit.taxable_amount != null ||
      agentInvSplit.non_taxable_amount != null ||
      agentInvSplit.cgst_amount != null ||
      agentInvSplit.sgst_amount != null ||
      agentInvSplit.igst_amount != null;
    const invoiceAmount = hasLocalInvoiceAmount
      ? localInvoiceAmount
      : amountNum;
    if (invoiceAmount != null) {
      form.setFieldValue("Inv_crn_amount", invoiceAmount);
      form.setFieldValue("approved_amount", invoiceAmount);
    }

    if (agentInvSplit.taxable_amount != null) {
      form.setFieldValue("taxable_amount", agentInvSplit.taxable_amount);
    }
    if (agentInvSplit.non_taxable_amount != null) {
      form.setFieldValue(
        "non_taxable_amount",
        agentInvSplit.non_taxable_amount,
      );
    }
    if (agentInvSplit.cgst_amount != null) {
      form.setFieldValue("cgst_amount", agentInvSplit.cgst_amount);
    }
    if (agentInvSplit.sgst_amount != null) {
      form.setFieldValue("sgst_amount", agentInvSplit.sgst_amount);
    }
    if (agentInvSplit.igst_amount != null) {
      form.setFieldValue("igst_amount", agentInvSplit.igst_amount);
    }

    setAgentDisplayName(String(prData.paid_to ?? "") || null);
    if (mappedCharges.length > 0) {
      form.setFieldValue("charges_data", mappedCharges);
      // Show same-row GST cols + treat PRQ GST ChargeMaster rows as applied.
      setGstApplied(chargesHaveManualGstApplied(mappedCharges));
    }

    // Carry payment-request supporting documents for preview + re-upload on create
    const prDocsRaw = (prData.documents ??
      prData.supporting_documents) as
      | Array<Record<string, any>>
      | undefined;
    const mappedPrDocs = mapApiDocumentsToSupportingDocuments(prDocsRaw).map(
      (doc) => ({
        ...doc,
        // PR document PKs must not be treated as supplier-invoice document ids
        document_id: undefined,
      }),
    );
    if (mappedPrDocs.length > 0) {
      form.setFieldValue("supporting_documents", mappedPrDocs);

      void (async () => {
        const withFiles = await Promise.all(
          mappedPrDocs.map(async (doc) => {
            if (!doc.document_url || doc.file) return doc;
            const fileName =
              doc.original_document_name || doc.name || "document";
            const file = await fetchUrlAsFile(doc.document_url, fileName);
            return file ? { ...doc, file } : doc;
          }),
        );
        form.setFieldValue("supporting_documents", withFiles);
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pre-fill from Air Import Job / Service Job → Create Supplier Invoice
  const applyPrefillChargesForSupplier = useCallback(
    (
      supplierCodeRaw: string | null | undefined,
      supplierNameRaw?: string | null | undefined,
    ) => {
      if (!prefillFromJob) return;
      if (isViewMode || isEditMode || isReversal) return;
      if (
        prefillFromJob.source !== "air-import-job" &&
        prefillFromJob.source !== "service-job"
      ) {
        return;
      }

      const supplierCode = String(supplierCodeRaw ?? "").trim();
      const supplierName = String(supplierNameRaw ?? "").trim();
      if (!supplierCode && !supplierName) return;

      const rows = Array.isArray(prefillFromJob.charges)
        ? prefillFromJob.charges
        : [];

      const normalizeSupplierKey = (v: string) =>
        v.toUpperCase().replace(/[^A-Z0-9]/g, ""); // remove spaces, dots, etc.

      const codeKey = normalizeSupplierKey(supplierCode);
      const nameKey = normalizeSupplierKey(supplierName);
      const filtered = rows.filter((c) => {
        const rowCode = normalizeSupplierKey(
          String(c.supplier_code ?? "").trim(),
        );
        const rowName = normalizeSupplierKey(
          String(c.supplier_name ?? "").trim(),
        );
        if (codeKey && rowCode && rowCode === codeKey) return true;
        if (nameKey && rowName && rowName === nameKey) return true;
        return false;
      });

      const mappedCharges: ChargeRow[] = filtered
        .map((c) => {
          // Service Job / estimates: shipment_no = job_id.
          // House rows: shipment_no = that house's shipment_id only.
          // If caller didn't send shipment_no for some row, fall back to job_id.
          const shipmentNo =
            String(c.shipment_no ?? "").trim() ||
            String(prefillFromJob.job_id ?? "").trim();
          const chargeId = c.charge_id != null ? Number(c.charge_id) : null;
          if (!shipmentNo || chargeId == null) return null;

          const currencyIdNum =
            c.currency_id != null && c.currency_id !== ""
              ? Number(c.currency_id)
              : null;
          const roeNum =
            c.roe != null && c.roe !== ""
              ? parseFloat(String(c.roe)) || null
              : null;
          const amountNum =
            c.amount != null && c.amount !== ""
              ? parseFloat(String(c.amount)) || null
              : null;

          return {
            account_code: "",
            account_name: "",
            subledger_code: "",
            CRN: "Cost",
            narration: "",
            shipment_no: shipmentNo,
            charge_id: chargeId,
            charge_name: String(c.charge_name ?? ""),
            currency_id: Number.isFinite(currencyIdNum as number)
              ? (currencyIdNum as number)
              : null,
            roe: roeNum,
            amount: amountNum,
            amount_in_local: computeChargeLocalAmount(amountNum, roeNum),
            tax_code: "",
            ...EMPTY_SAME_ROW_GST,
            Dr_Cr: getDrCrDefaultsByType(form.values.type).charge,
          };
        })
        .filter(Boolean) as ChargeRow[];

      // Always replace charges from the navigated prefill set (house-level
      // navigations only include that house's charges in prefillFromJob.charges).
      if (mappedCharges.length > 0) {
        form.setFieldValue("charges_data", mappedCharges);
      } else {
        form.setFieldValue("charges_data", [
          {
            account_code: "",
            account_name: "",
            subledger_code: "",
            CRN: "Cost",
            narration: "",
            shipment_no: "",
            charge_id: null,
            charge_name: "",
            currency_id: defaultBranchCurrencyId
              ? Number(defaultBranchCurrencyId)
              : null,
            roe: defaultBranchCurrencyId ? 1 : null,
            amount: null,
            amount_in_local: null,
            tax_code: "",
            ...EMPTY_SAME_ROW_GST,
            Dr_Cr: getDrCrDefaultsByType(form.values.type).charge,
          },
        ]);
      }
    },
    [
      prefillFromJob,
      isViewMode,
      isEditMode,
      isReversal,
      form,
      getDrCrDefaultsByType,
      defaultBranchCurrencyId,
    ],
  );

  useEffect(() => {
    if (!prefillFromJob) return;
    if (isViewMode || isEditMode || isReversal) return;
    if (
      prefillFromJob.source !== "air-import-job" &&
      prefillFromJob.source !== "service-job"
    ) {
      return;
    }
    // Intentionally do NOT set vendor or charges on navigation.
    // Charges are populated only when the user manually selects Vendor/Supplier.
  }, [prefillFromJob, isViewMode, isEditMode, isReversal]);

  const buildPayload = (
    values: SupplierInvoiceFormValues,
    statusOverride?: string,
  ) => {
    const savedId = saveResponseRef.current?.id ?? saveResponse?.id;
    const isCreate = savedId == null;
    const chargesPayload = values.charges_data.map((c) => {
      const taxCode = String(c.tax_code ?? "").trim();
      // Reverse must mirror source invoice locals/GST — never recompute from
      // amount × ROE (FX rounding can drift, e.g. 3591.86 → 3592.35).
      // Last-line defense for normal create/edit: never submit a stale zero
      // local when amount × ROE is non-zero.
      const syncedLocal =
        isReversal ||
        shouldPreserveChargeLocalAmount(c) ||
        hasStoredChargeLocalAmount(c.amount_in_local)
          ? c.amount_in_local
          : computeChargeLocalAmount(c.amount, c.roe);
      const isBreakup = shouldPreserveChargeLocalAmount(c);
      // India: always send same-row GST on partial update. Empty SAC or Overseas
      // CRJ on ops rows must send null (DecimalFields) so the backend clears stale
      // values — omitting fields leaves old CGST/SGST/IGST in DB.
      const clearIndiaSameRowGst =
        isIndiaUser &&
        !isBreakup &&
        (taxCode === "" || isOverseasCrjDaybook);
      const includeIndiaSameRowGst = isIndiaUser;
      const includeOverseasVat = !isIndiaUser;
      const base = {
        account_code: c.account_code || "",
        account_name: c.account_name || "",
        subledger_code: c.subledger_code || "",
        CRN: c.CRN || "",
        narration: c.narration || "",
        shipment_no: c.shipment_no || "",
        charge_id: c.charge_id ?? null,
        currency_id: c.currency_id ?? null,
        roe: formatRoeForAccountsPayload(c.roe),
        amount: formatAmountToTwoDecimals(c.amount ?? 0),
        amount_in_local: formatLocalAmount(
          truncateLocalAmountToTwoDecimals(syncedLocal ?? 0) ?? 0,
        ),
        // String FK write field: "" clears SAC; backend maps blank → null.
        tax_code: taxCode,
        Dr_Cr: c.Dr_Cr,
        ...(includeOverseasVat || includeIndiaSameRowGst
          ? {
              igst_rate: clearIndiaSameRowGst
                ? null
                : formatAmountToTwoDecimals(c.igst_rate ?? 0),
              // India GST: half-to-even 2 dp; overseas VAT: local amount rounding.
              igst: clearIndiaSameRowGst
                ? null
                : includeIndiaSameRowGst
                  ? formatGstAmountToTwoDecimals(c.igst ?? 0)
                  : formatLocalAmount(c.igst ?? 0),
            }
          : {}),
        ...(includeIndiaSameRowGst
          ? {
              cgst_rate: clearIndiaSameRowGst
                ? null
                : formatAmountToTwoDecimals(c.cgst_rate ?? 0),
              cgst: clearIndiaSameRowGst
                ? null
                : formatGstAmountToTwoDecimals(c.cgst ?? 0),
              sgst_rate: clearIndiaSameRowGst
                ? null
                : formatAmountToTwoDecimals(c.sgst_rate ?? 0),
              sgst: clearIndiaSameRowGst
                ? null
                : formatGstAmountToTwoDecimals(c.sgst ?? 0),
            }
          : {}),
      };
      // Create: do not include id in charges; Update: include id when charge exists
      if (!isCreate && c.id != null) return { ...base, id: c.id };
      return base;
    });
    return {
      ...(savedId != null ? { id: savedId } : {}),
      day_book_id: values.day_book_id ? Number(values.day_book_id) : null,
      // Overseas / Overseas CRJ option → true; Local CRJ → false.
      is_agent: resolveIsAgentForPayload(values.day_book_id),
      date: values.date ? formatDDMMYYYY(new Date(values.date)) : "",
      agent_name: agentDisplayName ?? "",
      state_id: values.state_id ? Number(values.state_id) : null,
      tds_section_code: values.tds_section_code || "",
      note: values.note || "",
      narration: values.narration || "",
      fapiao_no: values.fapiao_no || null,
      customer_gst_no: values.customer_gst_no || "",
      location_gst_no: values.location_gst_no || "",
      type: values.type ?? "INV",
      proforma_no: values.proforma_no || null,
      proforma_date: values.proforma_date
        ? formatDDMMYYYY(new Date(values.proforma_date))
        : null,
      Inv_Crn_note: values.Inv_Crn_note
        ? formatDDMMYYYY(new Date(values.Inv_Crn_note))
        : null,
      Inv_Crn_no: values.Inv_Crn_no?.trim() || null,
      roe: parseRoeForPayload(values.roe) ?? null,
      currency_id: values.currency_id ? Number(values.currency_id) : null,
      taxable_amount: formatAmountToTwoDecimals(values.taxable_amount ?? 0),
      non_taxable_amount: formatAmountToTwoDecimals(
        values.non_taxable_amount ?? 0,
      ),
      // New payload key only — does not affect Inv_crn_amount / approved / UI.
      // currency_amount = taxable + non-taxable (ROE is not applied), 2 decimal places.
      currency_amount: formatAmountToTwoDecimals(
        (values.taxable_amount ?? 0) + (values.non_taxable_amount ?? 0),
      ),
      // DecimalFields: Overseas CRJ / cleared header GST → null (not 0).
      cgst_amount:
        isOverseasCrjDaybook || values.cgst_amount == null
          ? null
          : formatGstAmountToTwoDecimals(values.cgst_amount),
      sgst_amount:
        isOverseasCrjDaybook || values.sgst_amount == null
          ? null
          : formatGstAmountToTwoDecimals(values.sgst_amount),
      igst_amount:
        isOverseasCrjDaybook || values.igst_amount == null
          ? null
          : isIndiaUser
            ? formatGstAmountToTwoDecimals(values.igst_amount)
            : formatAmountToTwoDecimals(values.igst_amount),
      Inv_crn_amount: formatLocalAmount(values.Inv_crn_amount ?? 0),
      approved_amount: formatLocalAmount(
        isReversal ||
          String(values.status ?? "")
            .trim()
            .toUpperCase() === "POSTED"
          ? (values.approved_amount ?? 0)
          : computeApprovedAmountFromCharges(values.charges_data ?? [], {
              isIndiaUser,
            }),
      ),
      difference_amount: formatLocalAmount(
        isReversal ||
          String(values.status ?? "")
            .trim()
            .toUpperCase() === "POSTED"
          ? (values.difference_amount ?? 0)
          : (clampLocalAmount(
              round2(
                (values.Inv_crn_amount ?? 0) -
                  computeApprovedAmountFromCharges(values.charges_data ?? [], {
                    isIndiaUser,
                  }),
              ),
            ) ?? 0),
      ),
      due_date: values.due_date
        ? formatDDMMYYYY(new Date(values.due_date))
        : "",
      status:
        statusOverride ??
        (isCreate && isReversal ? "UNPOSTED" : (values.status ?? "UNPOSTED")),
      Dr_Cr: values.Dr_Cr,
      charges_data: chargesPayload,
      ...buildSupplierInvoiceDocumentIdsPayload(values, isCreate),
      ...(isCreate && sourcePrqIdRef.current != null
        ? { prq_id: sourcePrqIdRef.current }
        : {}),
    };
  };

  const FORM_DATA_HEADERS = {
    ...API_HEADER,
    headers: {
      ...(API_HEADER as any).headers,
      "Content-Type": "multipart/form-data",
    },
  };

  const mapApiDocumentsToSupportingDocuments = (
    docs: Array<Record<string, any>> | undefined,
  ): SupportingDocument[] => {
    if (!Array.isArray(docs) || docs.length === 0) return [];
    return docs.map((doc) => {
      const downloadUrl =
        doc.document_url ??
        doc.document_download_url ??
        doc.url ??
        (typeof doc.document === "string" ? doc.document : "") ??
        "";
      // Document row PK only — never object_id / content_type / invoice id
      const rawId = doc.id ?? doc.document_id ?? doc.pk;
      const documentId =
        rawId != null && Number.isFinite(Number(rawId))
          ? Number(rawId)
          : undefined;
      return {
        name: (doc.document_name ?? doc.file_name ?? doc.name ?? "").toString(),
        file: null,
        document_url: downloadUrl,
        document_id: documentId,
        original_document_name:
          doc.original_document_name ??
          doc.document_name ??
          doc.file_name ??
          "",
      };
    });
  };

  /**
   * Edit: send PKs of existing docs still on the form (not deleted).
   * New uploads go in FormData only — without document_id.
   * Create (including reversal create) omits document_ids.
   */
  const buildSupplierInvoiceDocumentIdsPayload = (
    values: SupplierInvoiceFormValues,
    isCreate: boolean,
  ): { document_ids: number[] } | Record<string, never> => {
    if (isCreate) return {};

    const remainingDocumentIds = values.supporting_documents
      .map((d) => d.document_id)
      .filter((id): id is number => id != null && Number.isFinite(Number(id)))
      .map((id) => Number(id));

    return { document_ids: remainingDocumentIds };
  };

  const buildSupplierInvoiceFormData = (
    payload: Record<string, unknown>,
    formKey: "supplier_invoice" | "reverse_supplier_invoice",
    supportingDocuments: SupportingDocument[] = form.values
      .supporting_documents,
  ): FormData => {
    const fd = new FormData();
    fd.append(formKey, JSON.stringify(payload));

    // New documents only — create without document_id
    let fileIndex = 0;
    supportingDocuments.forEach((doc) => {
      if (!doc.file) return;

      fd.append(`document_names[${fileIndex}]`, (doc.name ?? "").toString());
      fd.append(`document[${fileIndex}]`, doc.file);
      fileIndex++;
    });

    return fd;
  };

  const applyReverseInvoiceResponseToForm = (
    data: Record<string, unknown> & {
      charges_data?: ApiCharge[];
      charges?: ApiCharge[];
    },
  ) => {
    const charges = Array.isArray(data.charges_data)
      ? data.charges_data
      : Array.isArray(data.charges)
        ? data.charges
        : [];
    const mappedCharges = mapApiChargesToRows(charges as ApiCharge[]);
    form.setValues({
      cbp_number: (data.cbp_number ?? "") as string,
      cost_center: (data.cost_center ?? "") as string,
      day_book_id: data.day_book_id != null ? String(data.day_book_id) : "",
      date:
        parseDateOnly(data.date as string) ??
        normalizeDate(data.date as string) ??
        form.values.date,
      due_date:
        parseDateOnly(data.due_date as string) ??
        normalizeDate(data.due_date as string) ??
        form.values.due_date,
      creditor_agent: (resolveAgentDisplayNameFromInvoiceRecord(data) ??
        (data.creditor_agent ?? "")) as string,
      agent_code: resolveAgentCodeFromInvoiceRecord(data),
      state_id: data.state_id != null ? String(data.state_id) : "",
      tds_section_code: (data.tds_section_code ?? "") as string,
      note: (data.note ?? "") as string,
      narration: (data.narration ?? "") as string,
      fapiao_no: (data.fapiao_no ?? "") as string,
      customer_gst_no: (data.customer_gst_no ?? "") as string,
      location_gst_no: (data.location_gst_no ?? "") as string,
      proforma_no: (data.proforma_no ?? "") as string,
      proforma_date:
        parseDateOnly((data.proforma_date as string) ?? undefined) ??
        normalizeDate((data.proforma_date as string) ?? null),
      Inv_Crn_note:
        parseDateOnly((data.Inv_Crn_note as string) ?? undefined) ??
        normalizeDate((data.Inv_Crn_note as string) ?? null),
      Inv_Crn_no: (data.Inv_Crn_no ?? "") as string,
      currency_id: data.currency_id != null ? String(data.currency_id) : "",
      taxable_amount:
        data.taxable_amount != null
          ? parseFloat(String(data.taxable_amount))
          : null,
      non_taxable_amount:
        data.non_taxable_amount != null
          ? parseFloat(String(data.non_taxable_amount))
          : null,
      cgst_amount:
        data.cgst_amount != null ? parseFloat(String(data.cgst_amount)) : null,
      sgst_amount:
        data.sgst_amount != null ? parseFloat(String(data.sgst_amount)) : null,
      igst_amount:
        data.igst_amount != null ? parseFloat(String(data.igst_amount)) : null,
      Inv_crn_amount: (() => {
        const statusUpper = String(data.status ?? "UNPOSTED")
          .trim()
          .toUpperCase();
        if (isReversal || statusUpper === "POSTED") {
          return toLocalAmount(data.Inv_crn_amount);
        }
        const taxable =
          data.taxable_amount != null
            ? parseFloat(String(data.taxable_amount)) || 0
            : 0;
        const nonTaxable =
          data.non_taxable_amount != null
            ? parseFloat(String(data.non_taxable_amount)) || 0
            : 0;
        const roe =
          data.roe != null && data.roe !== ""
            ? (parseRoeForPayload(data.roe) ?? 1)
            : 1;
        return computeInvCrnAmountFromHeader(
          taxable,
          nonTaxable,
          Number(roe) || 1,
          headerGstOrVatAmount(
            data.cgst_amount,
            data.sgst_amount,
            data.igst_amount,
          ),
        );
      })(),
      approved_amount: (() => {
        const statusUpper = String(data.status ?? "UNPOSTED")
          .trim()
          .toUpperCase();
        if (isReversal || statusUpper === "POSTED") {
          return toLocalAmount(data.approved_amount);
        }
        return computeApprovedAmountFromCharges(mappedCharges, { isIndiaUser });
      })(),
      difference_amount: (() => {
        const statusUpper = String(data.status ?? "UNPOSTED")
          .trim()
          .toUpperCase();
        if (isReversal || statusUpper === "POSTED") {
          return toLocalAmount(data.difference_amount);
        }
        const taxable =
          data.taxable_amount != null
            ? parseFloat(String(data.taxable_amount)) || 0
            : 0;
        const nonTaxable =
          data.non_taxable_amount != null
            ? parseFloat(String(data.non_taxable_amount)) || 0
            : 0;
        const roe =
          data.roe != null && data.roe !== ""
            ? (parseRoeForPayload(data.roe) ?? 1)
            : 1;
        const inv = computeInvCrnAmountFromHeader(
          taxable,
          nonTaxable,
          Number(roe) || 1,
          headerGstOrVatAmount(
            data.cgst_amount,
            data.sgst_amount,
            data.igst_amount,
          ),
        );
        const approved = computeApprovedAmountFromCharges(mappedCharges, {
          isIndiaUser,
        });
        return clampLocalAmount(round2(inv - approved));
      })(),
      status: (data.status ?? "UNPOSTED") as string,
      Dr_Cr:
        String(data.Dr_Cr ?? "").trim() !== ""
          ? normalizeDrCr(data.Dr_Cr)
          : getReversalDrCrDefaultsByType(
              ((data.type as "INV" | "CRN" | undefined) ??
                form.values.type ??
                "INV") as "INV" | "CRN",
            ).header,
      charges_data: mappedCharges,
    });
    form.setFieldValue("charges_data", mappedCharges);
    if (Array.isArray((data as { documents?: unknown }).documents)) {
      form.setFieldValue(
        "supporting_documents",
        mapApiDocumentsToSupportingDocuments(
          (data as { documents: Array<Record<string, any>> }).documents,
        ),
      );
    }
    const resolvedAgentName = resolveAgentDisplayNameFromInvoiceRecord(data);
    setAgentDisplayName(resolvedAgentName);
    agentDisplayNameRef.current = resolvedAgentName;
  };

  /** Net same-row / breakup GST on charges for header↔charges validation. */
  const sumChargesGstTotals = useCallback(
    (charges: ChargeRow[], type: SupplierInvoiceFormValues["type"]) => {
      const netDirection: "drMinusCr" | "crMinusDr" =
        isReversal === (type === "CRN") ? "drMinusCr" : "crMinusDr";
      let sameCgst = 0;
      let sameSgst = 0;
      let sameIgst = 0;
      let rowCgst = 0;
      let rowSgst = 0;
      let rowIgst = 0;
      let hasGstBreakupRows = false;
      let hasSameRowGst = false;
      for (const row of charges) {
        if (isSupplierVatBreakupRow(row)) continue;
        if (isSupplierGstChargeRow(row)) {
          hasGstBreakupRows = true;
          const kind = resolveSupplierGstKind(row.charge_name);
          const amt = signedByDrCr(
            parseNum(row.amount_in_local) ?? 0,
            row.Dr_Cr,
            netDirection,
          );
          if (kind === "CGST") rowCgst += amt;
          else if (kind === "SGST") rowSgst += amt;
          else if (kind === "IGST") rowIgst += amt;
          continue;
        }
        const c = parseNum(row.cgst) ?? 0;
        const s = parseNum(row.sgst) ?? 0;
        const i = parseNum(row.igst) ?? 0;
        if (c || s || i) hasSameRowGst = true;
        sameCgst += signedByDrCr(c, row.Dr_Cr, netDirection);
        sameSgst += signedByDrCr(s, row.Dr_Cr, netDirection);
        sameIgst += signedByDrCr(i, row.Dr_Cr, netDirection);
      }
      // Prefer same-row when present (matches unposted live header sync).
      if (hasSameRowGst) {
        return {
          cgst: roundGstMoneyHalfToEven(sameCgst),
          sgst: roundGstMoneyHalfToEven(sameSgst),
          igst: roundGstMoneyHalfToEven(sameIgst),
        };
      }
      if (hasGstBreakupRows) {
        return {
          cgst: roundGstMoneyHalfToEven(rowCgst),
          sgst: roundGstMoneyHalfToEven(rowSgst),
          igst: roundGstMoneyHalfToEven(rowIgst),
        };
      }
      return {
        cgst: roundGstMoneyHalfToEven(sameCgst),
        sgst: roundGstMoneyHalfToEven(sameSgst),
        igst: roundGstMoneyHalfToEven(sameIgst),
      };
    },
    [isReversal],
  );

  /** Strict: header CGST/SGST/IGST must equal charge-level GST overall. */
  const validateHeaderGstMatchesCharges = useCallback(
    (values: SupplierInvoiceFormValues): boolean => {
      if (!showGstTax) return true;
      const totals = sumChargesGstTotals(
        values.charges_data ?? [],
        values.type,
      );
      const headerCgst = roundGstMoneyHalfToEven(
        parseNum(values.cgst_amount) ?? 0,
      );
      const headerSgst = roundGstMoneyHalfToEven(
        parseNum(values.sgst_amount) ?? 0,
      );
      const headerIgst = roundGstMoneyHalfToEven(
        parseNum(values.igst_amount) ?? 0,
      );
      if (
        headerCgst !== totals.cgst ||
        headerSgst !== totals.sgst ||
        headerIgst !== totals.igst
      ) {
        ToastNotification({
          type: "error",
          message: `Header GST must match charges GST. Header CGST/SGST/IGST: ${formatMoneyAmountForUi(headerCgst)} / ${formatMoneyAmountForUi(headerSgst)} / ${formatMoneyAmountForUi(headerIgst)}. Charges: ${formatMoneyAmountForUi(totals.cgst)} / ${formatMoneyAmountForUi(totals.sgst)} / ${formatMoneyAmountForUi(totals.igst)}.`,
        });
        return false;
      }
      return true;
    },
    [showGstTax, sumChargesGstTotals],
  );

  const handleSubmit = async (
    values: SupplierInvoiceFormValues,
  ): Promise<number | null> => {
    setIsSubmitting(true);
    try {
      // Header↔charges GST match is enforced only on Post (not create/update/save).
      // Charge selected without Shipment No → infield error.
      // GST breakup rows appended by Calculate GST are charges and do not need a shipment.
      const missingShipmentAt = (values.charges_data ?? []).findIndex(
        (c) =>
          c.charge_id != null &&
          !isSupplierGstChargeRow(c) &&
          String(c.shipment_no ?? "").trim() === "",
      );
      if (missingShipmentAt >= 0) {
        form.setFieldError(
          `charges_data.${missingShipmentAt}.shipment_no`,
          "Shipment No is required",
        );
        ToastNotification({
          type: "error",
          message:
            "Please select Shipment No for charge rows before saving.",
        });
        return null;
      }

      // If shipment is selected, charge becomes mandatory (TDS rows won't have shipment_no)
      const missingChargeAt = (values.charges_data ?? []).findIndex(
        (c) => String(c.shipment_no ?? "").trim() !== "" && c.charge_id == null,
      );
      if (missingChargeAt >= 0) {
        form.setFieldError(
          `charges_data.${missingChargeAt}.charge_id`,
          "Charge is required",
        );
        ToastNotification({
          type: "error",
          message: "Please select charge for the shipment row before saving.",
        });
        return null;
      }

      const hasAtLeastOneCharge = (values.charges_data ?? []).some(
        (c) => c.amount != null && c.amount !== 0,
      );
      if (!hasAtLeastOneCharge) {
        ToastNotification({
          type: "error",
          message: "Please enter at least one charge before saving.",
        });
        return null;
      }

      // Mandatory on supplier invoice create/edit only; reverse remains optional.
      if (
        !isReversal &&
        !hasUploadedSupportingDocument(values.supporting_documents)
      ) {
        ToastNotification({
          type: "error",
          message:
            "Please attach at least one supporting document before saving.",
        });
        return null;
      }

      const headerRoeToastError = validateRoeToast(
        headerCurrencyCode,
        values.roe,
        values.currency_id,
      );
      if (headerRoeToastError) {
        form.setFieldError(
          "roe",
          validateRoeField(
            headerCurrencyCode,
            values.roe,
            values.currency_id,
          ) ?? headerRoeToastError,
        );
        ToastNotification({ type: "error", message: headerRoeToastError });
        return null;
      }

      for (let i = 0; i < (values.charges_data ?? []).length; i++) {
        const charge = values.charges_data[i];
        const chargeCode =
          currencyOptions.find(
            (o) => o.value === String(charge.currency_id ?? ""),
          )?.label ?? "";
        const chargeRoeToastError = validateRoeToast(
          chargeCode,
          charge.roe,
          charge.currency_id != null ? String(charge.currency_id) : null,
        );
        if (chargeRoeToastError) {
          form.setFieldError(
            `charges_data.${i}.roe`,
            validateRoeField(
              chargeCode,
              charge.roe,
              charge.currency_id != null ? String(charge.currency_id) : null,
            ) ?? chargeRoeToastError,
          );
          ToastNotification({ type: "error", message: chargeRoeToastError });
          return null;
        }
      }

      // Sync locals from amount × ROE before persist (closes stale-zero loophole).
      // Reversal: keep mirrored source amounts — do not sync or re-enrich GST.
      const syncedCharges = isReversal
        ? (values.charges_data ?? [])
        : (values.charges_data ?? []).map(withSyncedChargeLocalAmount);
      let valuesToSave: SupplierInvoiceFormValues = {
        ...values,
        charges_data: syncedCharges,
      };
      if (syncedCharges !== values.charges_data) {
        form.setFieldValue("charges_data", syncedCharges);
      }

      // India same-row GST is set only by Calculate GST — do not enrich on Save.

      const payload = buildPayload(valuesToSave);
      const savedId = saveResponseRef.current?.id ?? saveResponse?.id;
      const isEdit = savedId != null;
      // Reversal create: include source invoice's crj_number (required by API)
      if (isReversal && !isEdit && invoiceFromState) {
        const sourceCrj = (invoiceFromState as Record<string, unknown>)
          .crj_number;
        if (sourceCrj != null && sourceCrj !== "")
          (payload as Record<string, unknown>).crj_number = String(sourceCrj);
      }
      const reversalUrl = isReversal
        ? URL.reverseSupplierInvoice
        : URL.supplierInvoice;
      // For multipart, we call apiCallProtected directly (no helper appending payload.id/).
      const reversalEditUrl =
        isReversal && savedId != null
          ? URL.reverseSupplierInvoice
          : null;

      if (isEdit) {
        const baseUrl = reversalEditUrl ?? URL.supplierInvoice;
        const id = (payload as any).id ?? savedId;
        const fd = buildSupplierInvoiceFormData(
          payload,
          isReversal ? "reverse_supplier_invoice" : "supplier_invoice",
          values.supporting_documents,
        );

        const raw = (await apiCallProtected.put(
          `${baseUrl}${id}/`,
          fd,
          FORM_DATA_HEADERS,
        )) as any;

        const data = raw?.data?.data ?? raw?.data ?? raw;
        if (data) {
          if (isReversal) {
            const agentFromResponse = parseIsAgentFromInvoiceRecord(data);
            if (agentFromResponse !== undefined) {
              reversalIsAgentRef.current = agentFromResponse;
            }
          }
          const dataWithReverse = data as { reverse_crj_number?: string };
          const prevSaved = saveResponseRef.current ?? saveResponse;
          writeSaveResponse({
            id: data.id ?? prevSaved?.id,
            crj_number: data.crj_number ?? prevSaved?.crj_number ?? "",
            reverse_crj_number:
              dataWithReverse.reverse_crj_number ??
              prevSaved?.reverse_crj_number ??
              "",
            Inv_Crn_no: data.Inv_Crn_no ?? prevSaved?.Inv_Crn_no ?? "",
            status:
              data.status != null
                ? String(data.status)
                : (prevSaved?.status ?? "UNPOSTED"),
          });
          setAuditPatch((prev) => appendEditPageAuditPatch(prev, data));
          if (isReversal) {
            applyReverseInvoiceResponseToForm(
              data as Record<string, unknown> & {
                charges_data?: ApiCharge[];
                charges?: ApiCharge[];
              },
            );
          } else if (Array.isArray(data.charges)) {
            form.setFieldValue(
              "charges_data",
              mapApiChargesToRows(data.charges),
            );
          }
          if (data.fapiao_no != null) {
            form.setFieldValue("fapiao_no", String(data.fapiao_no));
          }
          if (data.proforma_no != null) {
            form.setFieldValue("proforma_no", String(data.proforma_no));
          }
          if (data.proforma_date != null) {
            form.setFieldValue(
              "proforma_date",
              parseDateOnly(String(data.proforma_date)) ??
                normalizeDate(String(data.proforma_date)),
            );
          }
          if (data.Inv_Crn_no != null || data.Inv_Crn_note != null) {
            const invNo = String(
              data.Inv_Crn_no ?? form.values.Inv_Crn_no ?? "",
            ).trim();
            const invDate =
              data.Inv_Crn_note != null
                ? (parseDateOnly(String(data.Inv_Crn_note)) ??
                  normalizeDate(String(data.Inv_Crn_note)))
                : form.values.Inv_Crn_note;
            if (data.Inv_Crn_no != null) {
              form.setFieldValue("Inv_Crn_no", String(data.Inv_Crn_no));
            }
            if (data.Inv_Crn_note != null) {
              form.setFieldValue("Inv_Crn_note", invDate);
            }
            if (invNo && invDate) {
              setActualInvAlreadySet(true);
            }
          }

          // Refresh supporting docs so downloads work in edit/view
          form.setFieldValue(
            "supporting_documents",
            mapApiDocumentsToSupportingDocuments((data as any).documents),
          );
          ToastNotification({
            message: isReversal
              ? "Supplier invoice reverse updated successfully"
              : "Supplier invoice updated successfully",
            type: "success",
          });
          return data.id != null
            ? Number(data.id)
            : id != null
              ? Number(id)
              : null;
        }
      } else {
        // Reversal create: only send manually attached new files (no source-doc copy)
        const docsForSubmit =
          isReversal && !isEdit
            ? values.supporting_documents.filter((d) => d.file != null)
            : values.supporting_documents;
        const fd = buildSupplierInvoiceFormData(
          payload,
          isReversal ? "reverse_supplier_invoice" : "supplier_invoice",
          docsForSubmit,
        );
        const raw = (await apiCallProtected.post(
          reversalUrl,
          fd,
          FORM_DATA_HEADERS,
        )) as any;

        const data = raw?.data?.data ?? raw?.data ?? raw;
        if (data) {
          if (isReversal) {
            const agentFromResponse = parseIsAgentFromInvoiceRecord(data);
            if (agentFromResponse !== undefined) {
              reversalIsAgentRef.current = agentFromResponse;
            }
          }
          const dataWithReverse = data as { reverse_crj_number?: string };
          writeSaveResponse({
            id: data.id,
            crj_number: data.crj_number ?? "",
            reverse_crj_number: dataWithReverse.reverse_crj_number ?? "",
            Inv_Crn_no: data.Inv_Crn_no ?? "",
            status: data.status != null ? String(data.status) : "UNPOSTED",
          });
          if (isReversal) {
            applyReverseInvoiceResponseToForm(
              data as Record<string, unknown> & {
                charges_data?: ApiCharge[];
                charges?: ApiCharge[];
              },
            );
          } else if (Array.isArray(data.charges)) {
            form.setFieldValue(
              "charges_data",
              mapApiChargesToRows(data.charges),
            );
          }
          if (data.fapiao_no != null) {
            form.setFieldValue("fapiao_no", String(data.fapiao_no));
          }
          if (data.proforma_no != null) {
            form.setFieldValue("proforma_no", String(data.proforma_no));
          }
          if (data.proforma_date != null) {
            form.setFieldValue(
              "proforma_date",
              parseDateOnly(String(data.proforma_date)) ??
                normalizeDate(String(data.proforma_date)),
            );
          }
          if (data.Inv_Crn_no != null) {
            form.setFieldValue("Inv_Crn_no", String(data.Inv_Crn_no));
          }
          if (data.Inv_Crn_note != null) {
            form.setFieldValue(
              "Inv_Crn_note",
              parseDateOnly(String(data.Inv_Crn_note)) ??
                normalizeDate(String(data.Inv_Crn_note)),
            );
          }
          const createdInvNo = String(
            data.Inv_Crn_no ?? values.Inv_Crn_no ?? "",
          ).trim();
          const createdInvDate =
            data.Inv_Crn_note != null
              ? (parseDateOnly(String(data.Inv_Crn_note)) ??
                normalizeDate(String(data.Inv_Crn_note)))
              : values.Inv_Crn_note;
          setActualInvAlreadySet(Boolean(createdInvNo && createdInvDate));

          form.setFieldValue(
            "supporting_documents",
            mapApiDocumentsToSupportingDocuments((data as any).documents),
          );
          ToastNotification({
            message: isReversal
              ? "Supplier invoice reverse created successfully"
              : "Supplier invoice created successfully",
            type: "success",
          });
          return data.id != null ? Number(data.id) : null;
        }
      }
    } catch (error: unknown) {
      const hadSavedId =
        (saveResponseRef.current?.id ?? saveResponse?.id) != null;
      console.error(
        hadSavedId ? "Error updating" : "Error creating",
        "supplier invoice:",
        error,
      );
      ToastNotification({
        message: getServerErrorMessage(
          error,
          hadSavedId
            ? "Failed to update supplier invoice"
            : "Failed to create supplier invoice",
        ),
        type: "error",
      });
      return null;
    } finally {
      setIsSubmitting(false);
    }
    return null;
  };

  /** Shared TDS apply — user-triggered only (never auto with GST). */
  const applyTdsCalculation = async (
    supplierInvoiceId: number,
    chargesBase?: ChargeRow[],
    valuesOverride?: Partial<SupplierInvoiceFormValues>,
  ): Promise<void> => {
    try {
      const res = await postAPICall(
        URL.tdsCalculation,
        isReversal
          ? {
              reverse_supplier_invoice_id: supplierInvoiceId,
            }
          : { supplier_invoice_id: supplierInvoiceId },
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

      const existing = chargesBase ?? form.values.charges_data;
      const tdsChargeRows: ChargeRow[] = rows
        .map((r): ChargeRow | null => {
          const amount = parseNum(r.amount);
          const currencyId = parseNum(r.currency_id);
          const roe = parseNum(r.roe);
          if (amount == null) return null;
          const accountName = String(r.account_name ?? "");
          return {
            account_code: String(r.account_code ?? ""),
            account_name: accountName,
            subledger_code: String(r.subledger_code ?? ""),
            // Do not set CRN from TDS response
            CRN: "",
            narration: String(r.narration ?? ""),
            shipment_no: "",
            charge_id: null,
            charge_name: String(r.charge_name ?? ""),
            currency_id: currencyId != null ? Number(currencyId) : null,
            roe: parseRoeForPayload(roe),
            amount: Number(amount),
            amount_in_local: computeChargeLocalAmount(
              Number(amount),
              parseRoeForPayload(roe),
            ),
            tax_code: "",
            ...EMPTY_SAME_ROW_GST,
            Dr_Cr: normalizeDrCr(
              (r.Dr_cr as unknown) ??
                (r.Dr_Cr as unknown) ??
                (r.dr_cr as unknown) ??
                (r.cr_dr as unknown),
            ),
          };
        })
        .filter((x): x is ChargeRow => x !== null);

      // Replace TDS rows (never append duplicates on recalculation).
      const withoutTds = existing.filter((c) => !isSupplierTdsChargeRow(c));
      const mergedCharges = [...withoutTds, ...tdsChargeRows];
      form.setFieldValue("charges_data", mergedCharges);
      await handleSubmit({
        ...form.values,
        ...valuesOverride,
        charges_data: mergedCharges,
      });
    } catch (e: unknown) {
      ToastNotification({
        type: "error",
        message: getServerErrorMessage(e, "TDS calculation failed."),
      });
    }
  };


  /** India: same-row GST + CGST/SGST/IGST ChargeMaster rows — user-triggered only. */
  const handleCalculateGst = async () => {
    if (!showGstTax || isReversal || isReadOnly || isOverseasCrjDaybook) return;
    const statusUpper = String(
      saveResponse?.status ?? form.values.status ?? "",
    )
      .trim()
      .toUpperCase();
    if (statusUpper === "POSTED") return;

    const hasCharge = (form.values.charges_data ?? []).some(
      (c) => c.amount != null && c.amount !== 0,
    );
    if (!hasCharge) {
      ToastNotification({
        type: "error",
        message: "Please enter at least one charge before calculating GST.",
      });
      return;
    }

    const v = form.validate();
    if (v.hasErrors) return;

    setCalcLoading(true);
    try {
      // Snapshot before save — API remap can restore stale same-row GST when SAC
      // was cleared (empty SAC omits GST fields in payload). Enrich from this.
      const chargesSnapshot = [...(form.values.charges_data ?? [])];
      setCalcLoadingText(
        saveResponse?.id
          ? "Saving supplier invoice..."
          : "Creating supplier invoice first",
      );
      // Always save first so breakup API reads current DB charges.
      const supplierInvoiceId = await handleSubmit(form.values);
      if (!supplierInvoiceId) return;

      setCalcLoadingText("Calculating GST...");
      const stateId = form.values.state_id
        ? Number(form.values.state_id)
        : null;
      const withoutGstRows = chargesSnapshot.filter(
        (row) =>
          isSupplierVatBreakupRow(row) || !isSupplierGstChargeRow(row),
      );
      const enriched = await enrichChargesWithSameRowGst(
        withoutGstRows,
        stateId,
        { hasSez },
      );

      const breakupData = await fetchSupplierTaxBreakup({
        supplier_invoice_id: Number(supplierInvoiceId),
      });
      setTaxBreakup(breakupData);

      const isCrnType = form.values.type === "CRN";
      const taxRowDrCr: "Dr" | "Cr" = isCrnType ? "Cr" : "Dr";
      const defaultTaxShipmentNo =
        enriched
          .map((c) => String(c.shipment_no ?? "").trim())
          .find((s) => s.length > 0) ?? "";

      const gstRows: ChargeRow[] = (breakupData?.sac_wise_totals ?? [])
        .filter((t) => {
          const rate = Number(t.rate ?? 0);
          const amount = Math.abs(
            Number(t.total_amount ?? t.amount_in_local ?? 0),
          );
          // Skip zero amount or zero/missing rate — no tax without a rate.
          if (amount === 0 || rate <= 0) return false;
          return true;
        })
        .map((t): ChargeRow | null => {
          const chargeId = Number(t.charge_id);
          if (!Number.isFinite(chargeId)) return null;
          const amount = parseNum(t.total_amount ?? t.amount_in_local);
          const currencyId = parseNum(t.currency_id);
          const roe = parseNum(t.roe);
          return {
            account_code: String(t.account_code ?? ""),
            account_name: String(t.account_name ?? ""),
            subledger_code: String(t.subledger_code ?? ""),
            CRN: "Neutral",
            narration: String(t.narration ?? ""),
            shipment_no: String(t.shipment_no ?? defaultTaxShipmentNo),
            charge_id: chargeId,
            charge_name: String(t.charge_name ?? ""),
            is_tax: t.is_tax === true,
            is_gst_breakup: true,
            currency_id: currencyId != null ? Number(currencyId) : null,
            roe: parseRoeForPayload(roe),
            amount: amount != null ? clampGstAmount(Number(amount)) : null,
            amount_in_local:
              amount != null ? clampGstAmount(Number(amount)) : null,
            tax_code: "",
            ...EMPTY_SAME_ROW_GST,
            Dr_Cr: normalizeDrCr(t.Dr_Cr ?? taxRowDrCr),
          };
        })
        .filter((x): x is ChargeRow => x !== null);

      // When breakup is IGST-only (e.g. Local→Overseas / Overseas CRJ), write
      // same-row IGST on ops (charge IGST column) and clear leftover CGST/SGST.
      const gstKinds = new Set(
        gstRows
          .map((r) => resolveSupplierGstKind(r.charge_name))
          .filter((k): k is ChargeGstKind => k != null),
      );
      const breakupIsIgstOnly =
        gstKinds.has("IGST") && !gstKinds.has("CGST") && !gstKinds.has("SGST");
      // SAC → IGST % from breakup only (never borrow another SAC's rate).
      const igstRateBySac = new Map<string, number>();
      for (const t of breakupData?.sac_wise_totals ?? []) {
        const kind = resolveSupplierGstKind(t.charge_name);
        if (kind !== "IGST") continue;
        const rate = Number(t.rate ?? 0);
        if (rate <= 0) continue;
        const sac = String(t.sac_code ?? "").trim();
        if (sac && !igstRateBySac.has(sac)) igstRateBySac.set(sac, rate);
      }
      const opsForMerge = breakupIsIgstOnly
        ? enriched.map((row) => {
            if (
              isSupplierGstChargeRow(row) ||
              isSupplierVatBreakupRow(row) ||
              isSupplierTdsChargeRow(row)
            ) {
              return row;
            }
            const sac = String(row.tax_code ?? "").trim();
            if (!sac) {
              return { ...row, ...EMPTY_SAME_ROW_GST };
            }
            const local =
              clampAmount(
                row.amount_in_local ??
                  computeChargeLocalAmount(row.amount, row.roe) ??
                  0,
              ) ?? 0;
            // Prefer existing IGST rate; else Local CGST+SGST rates; else this SAC only.
            let igstRate = Number(row.igst_rate) || 0;
            if (igstRate <= 0) {
              igstRate =
                (Number(row.cgst_rate) || 0) + (Number(row.sgst_rate) || 0);
            }
            if (igstRate <= 0) {
              igstRate = igstRateBySac.get(sac) ?? 0;
            }
            // No positive rate for this SAC → clear GST (do not tax).
            if (igstRate <= 0) {
              return { ...row, ...EMPTY_SAME_ROW_GST };
            }
            return {
              ...row,
              ...computeSameRowGstAmounts(local, {
                igst: igstRate,
                cgst: 0,
                sgst: 0,
                same_state: false,
              }),
            };
          })
        : enriched;

      const mergedCharges = [...opsForMerge, ...gstRows];
      form.setFieldValue("charges_data", mergedCharges);
      // Header Taxable / Non Taxable / GST stay manual — do not overwrite from breakup.
      setGstApplied(true);

      ToastNotification({
        type: "success",
        message: "GST calculated successfully.",
      });
    } catch (e: unknown) {
      ToastNotification({
        type: "error",
        message: getServerErrorMessage(
          e,
          e instanceof Error ? e.message : "Failed to calculate GST breakup",
        ),
      });
    } finally {
      setCalcLoading(false);
    }
  };

  const handlePost = async () => {
    if (saveResponse?.id == null) return;
    setIsSubmitting(true);
    try {
      const statusUpper = String(
        saveResponse?.status ?? form.values.status ?? "",
      )
        .trim()
        .toUpperCase();
      const approvedForPost =
        isReversal || statusUpper === "POSTED"
          ? (parseNum(form.values.approved_amount) ?? 0)
          : computeApprovedAmountFromCharges(form.values.charges_data ?? [], {
              isIndiaUser,
            });
      const invForPost = parseNum(form.values.Inv_crn_amount) ?? 0;
      const diff = round2(invForPost - approvedForPost);
      if (diff !== 0) {
        ToastNotification({
          type: "error",
          message: `Difference Amount must be ${formatMoneyAmountForUi(0)} to post. Current: ${formatMoneyAmountForUi(diff)}.`,
        });
        return;
      }

      if (!isReversal && !validateHeaderGstMatchesCharges(form.values)) {
        return;
      }

      // Overseas: append VAT ChargeMaster rows on post (Invoice pattern).
      // India: leave charges as-is (Calculate GST already appended GST rows).
      let valuesForPost = form.values;
      const idPayload = isReversal
        ? { reverse_supplier_invoice_id: saveResponse.id as number }
        : { supplier_invoice_id: saveResponse.id as number };
      const existingCharges = form.values.charges_data ?? [];
      const isCrnType = form.values.type === "CRN";
      const taxRowDrCr: "Dr" | "Cr" = isReversal
        ? isCrnType
          ? "Dr"
          : "Cr"
        : isCrnType
          ? "Cr"
          : "Dr";
      const defaultTaxShipmentNo =
        existingCharges
          .map((c) => String(c.shipment_no ?? "").trim())
          .find((s) => s.length > 0) ?? "";

      if (applyVat) {
        const alreadyHasVatRows = existingCharges.some((row) =>
          isSupplierVatBreakupRow(row),
        );
        if (!alreadyHasVatRows) {
          let breakupData = taxBreakup;
          if (!breakupData?.percentage_wise_totals?.length) {
            breakupData = await fetchSupplierTaxBreakup(idPayload, {
              vat: true,
            });
            setTaxBreakup(breakupData);
          }
          const vatRows: ChargeRow[] = (breakupData?.percentage_wise_totals ?? [])
            .filter((row) => Number(row.tax_rate ?? row.rate ?? 0) > 0)
            .map((row) => {
              const taxableTotal =
                clampLocalAmount(row.taxable_total ?? 0) ?? 0;
              const chargeId =
                row.vat_charge_id != null &&
                Number.isFinite(Number(row.vat_charge_id))
                  ? Number(row.vat_charge_id)
                  : null;
              const currencyId =
                row.currency_id != null &&
                Number.isFinite(Number(row.currency_id))
                  ? Number(row.currency_id)
                  : form.values.currency_id
                    ? Number(form.values.currency_id)
                    : null;
              return {
                account_code: String(row.account_code ?? ""),
                account_name: String(row.account_name ?? ""),
                subledger_code: String(row.subledger_code ?? ""),
                CRN: "Neutral",
                narration: String(row.narration ?? ""),
                shipment_no: defaultTaxShipmentNo,
                charge_id: chargeId,
                charge_name:
                  row.vat_charge_name ?? row.rate_name ?? "VALUE ADDED TAX",
                charge_code: row.vat_charge_code ?? "VAT",
                is_tax: row.is_tax === true,
                is_gst_breakup: true,
                currency_id: currencyId,
                roe: 1,
                amount: taxableTotal,
                amount_in_local: taxableTotal,
                tax_code: "",
                ...EMPTY_SAME_ROW_GST,
                Dr_Cr: normalizeDrCr(row.Dr_Cr ?? taxRowDrCr),
              };
            })
            .filter((row) => row.charge_id != null);

          const dedupedVatRows = vatRows.filter(
            (nr) =>
              !existingCharges.some(
                (er) =>
                  Number(er.charge_id) === Number(nr.charge_id) &&
                  String(er.account_code ?? "") ===
                    String(nr.account_code ?? "") &&
                  Number(er.amount ?? 0) === Number(nr.amount ?? 0) &&
                  er.Dr_Cr === nr.Dr_Cr,
              ),
          );

          if (dedupedVatRows.length > 0) {
            const mergedCharges = [...existingCharges, ...dedupedVatRows];
            valuesForPost = {
              ...form.values,
              charges_data: mergedCharges,
            };
            form.setFieldValue("charges_data", mergedCharges);
          }
        }
      }
      const payload = buildPayload(valuesForPost, "POSTED");
      const postUrl = isReversal
        ? URL.reverseSupplierInvoice
        : URL.supplierInvoice;

      const fd = buildSupplierInvoiceFormData(
        payload,
        isReversal ? "reverse_supplier_invoice" : "supplier_invoice",
        valuesForPost.supporting_documents,
      );

      const raw = (await apiCallProtected.put(
        `${postUrl}${saveResponse.id}/`,
        fd,
        FORM_DATA_HEADERS,
      )) as any;

      const data = raw?.data?.data ?? raw?.data ?? raw;
      if (data) {
        if (isReversal) {
          const agentFromResponse = parseIsAgentFromInvoiceRecord(data);
          if (agentFromResponse !== undefined) {
            reversalIsAgentRef.current = agentFromResponse;
          }
        }
        const statusStr =
          (data as { status?: unknown }).status != null
            ? String((data as { status?: unknown }).status)
            : "POSTED";
        setSaveResponse((prev) => {
          const next = prev ? { ...prev, status: statusStr } : null;
          saveResponseRef.current = next;
          return next;
        });
        setAuditPatch((prev) => appendEditPageAuditPatch(prev, data));
        form.setFieldValue("status", "POSTED");
        // Trust API header amounts after post (avoids UI double-counting VAT).
        const postedApproved = toLocalAmount(
          (data as { approved_amount?: unknown }).approved_amount as
            | number
            | string
            | null
            | undefined,
        );
        const postedDifference = toLocalAmount(
          (data as { difference_amount?: unknown }).difference_amount as
            | number
            | string
            | null
            | undefined,
        );
        const postedIgst = toLocalAmount(
          (data as { igst_amount?: unknown }).igst_amount as
            | number
            | string
            | null
            | undefined,
        );
        if (postedApproved != null) {
          form.setFieldValue("approved_amount", postedApproved);
        }
        if (postedDifference != null) {
          form.setFieldValue("difference_amount", postedDifference);
        }
        if (postedIgst != null) {
          form.setFieldValue("igst_amount", postedIgst);
        }
        if (Array.isArray((data as { charges?: ApiCharge[] }).charges)) {
          form.setFieldValue(
            "charges_data",
            mapApiChargesToRows((data as { charges: ApiCharge[] }).charges),
          );
        }

        form.setFieldValue(
          "supporting_documents",
          mapApiDocumentsToSupportingDocuments((data as any).documents),
        );
        if ((data as { fapiao_no?: string | null }).fapiao_no != null) {
          form.setFieldValue(
            "fapiao_no",
            String((data as { fapiao_no?: string | null }).fapiao_no),
          );
        }
        if ((data as { proforma_no?: string | null }).proforma_no != null) {
          form.setFieldValue(
            "proforma_no",
            String((data as { proforma_no?: string | null }).proforma_no),
          );
        }
        if ((data as { proforma_date?: string | null }).proforma_date != null) {
          form.setFieldValue(
            "proforma_date",
            parseDateOnly(
              String((data as { proforma_date?: string | null }).proforma_date),
            ) ??
              normalizeDate(
                String(
                  (data as { proforma_date?: string | null }).proforma_date,
                ),
              ),
          );
        }
        const postedInvNo = String(
          (data as { Inv_Crn_no?: string | null }).Inv_Crn_no ??
            form.values.Inv_Crn_no ??
            "",
        ).trim();
        const postedInvDateRaw = (data as { Inv_Crn_note?: string | null })
          .Inv_Crn_note;
        const postedInvDate =
          postedInvDateRaw != null
            ? (parseDateOnly(String(postedInvDateRaw)) ??
              normalizeDate(String(postedInvDateRaw)))
            : form.values.Inv_Crn_note;
        if ((data as { Inv_Crn_no?: string | null }).Inv_Crn_no != null) {
          form.setFieldValue(
            "Inv_Crn_no",
            String((data as { Inv_Crn_no?: string | null }).Inv_Crn_no),
          );
        }
        if (postedInvDateRaw != null) {
          form.setFieldValue("Inv_Crn_note", postedInvDate);
        }
        setActualInvAlreadySet(Boolean(postedInvNo && postedInvDate));
        ToastNotification({
          message: "Supplier invoice posted successfully",
          type: "success",
        });
      }
    } catch (error: unknown) {
      console.error("Error posting supplier invoice:", error);
      ToastNotification({
        message: getServerErrorMessage(
          error,
          "Failed to post supplier invoice",
        ),
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSupplierInvoicePdfPreview = async () => {
    const pdfId =
      saveResponse?.id ??
      (supplierInvoiceIdFromRoute
        ? Number(supplierInvoiceIdFromRoute)
        : undefined);
    if (!pdfId) return;
    setPreviewOpen(true);
    setPdfBlob(null);
    try {
      const token = useAuthStore.getState().accessToken;
      const response = await fetch(
        `${URL.base}${URL.supplierInvoice}${pdfId}/pdf/`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      setPdfBlob(window.URL.createObjectURL(blob));
    } catch (error) {
      console.error("Error fetching supplier invoice PDF:", error);
      ToastNotification({
        type: "error",
        message: "Failed to load PDF preview",
      });
      setPreviewOpen(false);
    }
  };

  const handleClosePreview = () => {
    setPreviewOpen(false);
    if (pdfBlob) {
      window.URL.revokeObjectURL(pdfBlob);
    }
    setPdfBlob(null);
  };

  const handleDownloadPDF = () => {
    if (!pdfBlob) return;
    const docNo =
      saveResponse?.crj_number ??
      saveResponse?.Inv_Crn_no ??
      saveResponse?.id ??
      "draft";
    const link = document.createElement("a");
    link.href = pdfBlob;
    link.download = `Supplier-Invoice-${docNo}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const statusUpper = String(saveResponse?.status ?? "").toUpperCase();
  const isInvoicePosted = saveResponse != null && statusUpper === "POSTED";
  const isReadOnly = isViewMode || isInvoicePosted;
  // Reversal create/edit: only daybook and date editable; rest non-editable. Once posted, full read-only.
  const reversalFormDisabled = isReversal;
  /** Posted invoice with an id — same page after Post, or edit route (not view/reversal). */
  const hasPostedInvoiceId =
    isInvoicePosted &&
    !isViewMode &&
    !isReversal &&
    saveResponse?.id != null &&
    saveResponse.id > 0;
  // Posted: allow attaching new supporting docs via PATCH (edit route or create page after post)
  const canAttachDocumentsAfterPost = hasPostedInvoiceId;
  // China: fapiao_no remains editable after POSTED; Update saves via PATCH
  const canEditChinaFapiaoAfterPost = isChinaUser && hasPostedInvoiceId;
  const hasProformaSet =
    Boolean(String(form.values.proforma_no ?? "").trim()) &&
    form.values.proforma_date != null;
  /**
   * Posted + proforma set + actual Inv/Crn not yet saved: allow one-time insert
   * of Inv/Crn No + Date via the same PATCH Update path as China fapiao.
   * Available immediately after Post (create page) and on edit — not view-only.
   */
  const canEditActualInvAfterPost =
    hasPostedInvoiceId && hasProformaSet && !actualInvAlreadySet;
  const canUpdatePostedInvoice =
    canAttachDocumentsAfterPost ||
    canEditActualInvAfterPost ||
    canEditChinaFapiaoAfterPost;
  const canManageSupportingDocuments =
    !isReadOnly || canAttachDocumentsAfterPost;
  const fapiaoFieldDisabled = canEditChinaFapiaoAfterPost
    ? false
    : isReadOnly || reversalFormDisabled || !isVendorSelected;
  const actualInvFieldDisabled = canEditActualInvAfterPost
    ? false
    : isReadOnly || reversalFormDisabled || !isVendorSelected;
  const effectiveInputStyles = isReadOnly
    ? readOnlyFieldStyles
    : isReversal
      ? reversalNonEditableStyles
      : inputStyles;
  const fapiaoFieldStyles = canEditChinaFapiaoAfterPost
    ? inputStyles
    : effectiveInputStyles;
  const actualInvFieldStyles = canEditActualInvAfterPost
    ? inputStyles
    : effectiveInputStyles;

  /**
   * PATCH for posted invoices: China fapiao_no, one-time actual Inv/Crn (when
   * proforma is set), + new supporting documents (all branches).
   * New files only — document_ids are not sent.
   */
  const handlePostedInvoiceUpdate = async () => {
    if (!saveResponse?.id) {
      ToastNotification({
        message: "Save the supplier invoice first before updating.",
        type: "error",
      });
      return;
    }

    const newDocs = form.values.supporting_documents.filter(
      (d) => d.document_id == null,
    );
    const hasNewFiles = newDocs.some((d) => d.file != null);

    if (hasNewFiles) {
      const incompleteNewDoc = newDocs.some(
        (d) =>
          (Boolean(d.file) && !(d.name ?? "").trim()) ||
          (Boolean((d.name ?? "").trim()) && !d.file),
      );
      if (incompleteNewDoc) {
        ToastNotification({
          message: "Each new document must have both a name and a file.",
          type: "error",
        });
        return;
      }

      const oversized = form.values.supporting_documents.some(
        (doc) => doc.file != null && doc.file.size > MAX_FILE_SIZE,
      );
      if (oversized) {
        ToastNotification({
          message: "One or more files exceed the 10MB limit.",
          type: "error",
        });
        return;
      }
    }

    const actualInvNoTrim = String(form.values.Inv_Crn_no ?? "").trim();
    const actualInvDate = form.values.Inv_Crn_note;
    const isFillingActualInv =
      canEditActualInvAfterPost &&
      (Boolean(actualInvNoTrim) || actualInvDate != null);

    if (isFillingActualInv) {
      if (!actualInvNoTrim || actualInvDate == null) {
        ToastNotification({
          message:
            "Both Inv/Crn No and Inv/Crn Date are required when inserting actual invoice details.",
          type: "error",
        });
        return;
      }
    }

    if (
      !canEditChinaFapiaoAfterPost &&
      !isFillingActualInv &&
      !hasNewFiles
    ) {
      ToastNotification({
        message: canEditActualInvAfterPost
          ? "Enter Inv/Crn No and Date, or attach at least one new document before updating."
          : "Attach at least one new document before updating.",
        type: "error",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const supplierInvoiceId = saveResponse.id;
      const patchBody: Record<string, unknown> = {
        id: supplierInvoiceId,
      };
      if (canEditChinaFapiaoAfterPost) {
        patchBody.fapiao_no = form.values.fapiao_no?.trim() || null;
      }
      if (isFillingActualInv) {
        patchBody.Inv_Crn_no = actualInvNoTrim;
        patchBody.Inv_Crn_note = formatDDMMYYYY(new Date(actualInvDate!));
      }

      const fd = new FormData();
      fd.append("supplier_invoice", JSON.stringify(patchBody));

      // Posted flow: upload new docs only (no document_ids)
      let fileIndex = 0;
      form.values.supporting_documents.forEach((doc) => {
        if (!doc.file) return;
        fd.append(`document_names[${fileIndex}]`, (doc.name ?? "").toString());
        fd.append(`document[${fileIndex}]`, doc.file);
        fileIndex++;
      });

      const raw = (await apiCallProtected.patch(
        `${URL.supplierInvoice}${supplierInvoiceId}/`,
        fd,
        FORM_DATA_HEADERS,
      )) as any;

      const data = raw?.data?.data ?? raw?.data ?? raw;
      if (data) {
        setAuditPatch((prev) => appendEditPageAuditPatch(prev, data));
        if (data.fapiao_no != null) {
          form.setFieldValue("fapiao_no", String(data.fapiao_no));
        }
        if (data.proforma_no != null) {
          form.setFieldValue("proforma_no", String(data.proforma_no));
        }
        if (data.proforma_date != null) {
          form.setFieldValue(
            "proforma_date",
            parseDateOnly(String(data.proforma_date)) ??
              normalizeDate(String(data.proforma_date)),
          );
        }
        if (data.Inv_Crn_no != null) {
          form.setFieldValue("Inv_Crn_no", String(data.Inv_Crn_no));
        }
        if (data.Inv_Crn_note != null) {
          form.setFieldValue(
            "Inv_Crn_note",
            parseDateOnly(String(data.Inv_Crn_note)) ??
              normalizeDate(String(data.Inv_Crn_note)),
          );
        }
        if (isFillingActualInv || (data.Inv_Crn_no && data.Inv_Crn_note)) {
          setActualInvAlreadySet(true);
        }
        if (Array.isArray((data as { documents?: unknown }).documents)) {
          form.setFieldValue(
            "supporting_documents",
            mapApiDocumentsToSupportingDocuments(
              (data as { documents: Array<Record<string, any>> }).documents,
            ),
          );
        }
      } else if (isFillingActualInv) {
        setActualInvAlreadySet(true);
      }

      ToastNotification({
        message: "Supplier invoice updated successfully",
        type: "success",
      });
    } catch (error: unknown) {
      console.error("Error updating posted supplier invoice:", error);
      ToastNotification({
        message: getServerErrorMessage(
          error,
          "Failed to update supplier invoice",
        ),
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };
  // Daybook and date: editable in reversal create/edit when !isReadOnly; read-only when posted or view
  const daybookAndDateStyles = isReadOnly ? readOnlyFieldStyles : inputStyles;
  const daybookDateDisabled = isReadOnly;
  const reversalSourceId = Number(
    (location.state as { id?: number } | null | undefined)?.id,
  );
  const showCrjLoader =
    isReversalCreate &&
    Number.isFinite(reversalSourceId) &&
    reversalSourceId > 0 &&
    !crjDetailsReady;

  const showAuditInfo =
    isViewMode ||
    isEditMode ||
    pathname.includes("/reversal/edit") ||
    pathname.includes("/reversal/view");
  const invoiceAuditSource = mergeEditPageAuditSources(
    invoiceFromState,
    saveResponse,
    auditPatch,
  );

  const addChargeRow = () => {
    const currencyIdStr =
      form.values.currency_id || defaultBranchCurrencyId || "";
    const currCode =
      currencyOptions.find((o) => o.value === currencyIdStr)?.label ?? "";
    const newIndex = form.values.charges_data.length;
    form.insertListItem("charges_data", {
      account_id: null,
      account_code: "",
      account_name: "",
      subledger_code: "",
      CRN: "Cost",
      narration: "",
      shipment_no: "",
      charge_id: null,
      charge_name: "",
      currency_id:
        defaultBranchCurrencyId != null
          ? Number(defaultBranchCurrencyId)
          : currencyIdStr
            ? Number(currencyIdStr)
            : null,
      roe: currCode && isLocalCurrency(currCode, currencyIdStr) ? 1 : null,
      amount: null,
      amount_in_local: null,
      tax_code: "",
      ...EMPTY_SAME_ROW_GST,
      Dr_Cr: isReversal
        ? getReversalDrCrDefaultsByType(form.values.type).charge
        : getDrCrDefaultsByType(form.values.type).charge,
    });
    if (currCode) {
      syncRoeForCurrencyChange(
        currCode,
        (roe) => {
          form.setFieldValue(`charges_data.${newIndex}.roe`, roe);
        },
        currencyIdStr,
      );
    }
  };

  return (
    <Box p={"sm"} w="100%" style={{ position: "relative" }}>
      {viewAllocationDocsUi}
      {(isSubmitting || calcLoading || showCrjLoader) && (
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
              {showCrjLoader
                ? "Loading supplier invoice..."
                : calcLoading
                  ? calcLoadingText
                  : "Saving supplier invoice..."}
            </Text>
          </Stack>
        </Box>
      )}
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap">
          <EditPageHeadingRow
            visible={showAuditInfo && Boolean(invoiceAuditSource)}
            auditSource={invoiceAuditSource}
            animateKey={(invoiceAuditSource as { id?: number })?.id}
          >
            <Text size="xl" fw={600} c="#105476">
              {pathname.includes("/reversal/create") && saveResponse?.id == null
                ? "Create Supplier Invoice Reverse"
                : pathname.includes("/reversal/create") &&
                    saveResponse?.id != null
                  ? "Edit Supplier Invoice Reverse"
                  : pathname.includes("/reversal/edit")
                    ? "Edit Supplier Invoice Reverse"
                    : pathname.includes("/reversal/view")
                      ? "View Supplier Invoice Reverse"
                      : (titleOverride ??
                        (pathname.includes("/supplier-invoice/credit-note")
                          ? isViewMode
                            ? "View Credit Note Cost"
                            : "Edit Credit Note Cost"
                          : isEditMode
                            ? "Edit Supplier Invoice"
                            : isViewMode
                              ? "View Supplier Invoice"
                              : "Create Supplier Invoice"))}
            </Text>
          </EditPageHeadingRow>
          <Group gap="md" wrap="nowrap">
            {saveResponse && (
              <Group gap="sm" wrap="nowrap">
                <Group gap="xs" wrap="nowrap">
                  <Text size="sm" fw={500} c="dimmed">
                    CRJ Number:
                  </Text>
                  <Badge
                    size="sm"
                    variant="light"
                    color="#105476"
                    styles={{ root: { textTransform: "none" } }}
                  >
                    {isReversal
                      ? (saveResponse.reverse_crj_number ??
                        saveResponse.crj_number ??
                        saveResponse.Inv_Crn_no ??
                        "—")
                      : (saveResponse.crj_number ??
                        saveResponse.Inv_Crn_no ??
                        "—")}
                  </Badge>
                </Group>
                <Group gap="xs" wrap="nowrap">
                  <Text size="sm" fw={500} c="dimmed">
                    Status:
                  </Text>
                  <Badge
                    size="sm"
                    variant="light"
                    color={
                      String(saveResponse.status ?? "").toUpperCase() ===
                      "UNPOSTED"
                        ? "gray"
                        : "green"
                    }
                    styles={{ root: { textTransform: "none" } }}
                  >
                    {String(saveResponse.status ?? "").toUpperCase() || "—"}
                  </Badge>
                </Group>
              </Group>
            )}
            {saveResponse?.id != null && (
              <Menu shadow="md" width={220}>
                <Menu.Target>
                  <ActionIcon variant="light" color="#105476" size="lg">
                    <IconDotsVertical size={18} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {!isReversal && (
                    <Menu.Item
                      leftSection={<IconEye size={14} />}
                      onClick={handleSupplierInvoicePdfPreview}
                    >
                      {statusUpper === "POSTED"
                        ? "Supplier Invoice PDF"
                        : "Draft Supplier Invoice PDF"}
                    </Menu.Item>
                  )}
                  <Menu.Item
                    leftSection={<IconListDetails size={14} />}
                    onClick={() =>
                      void openViewAllocationDocs(
                        String(
                          isReversal
                            ? (saveResponse.reverse_crj_number ??
                                saveResponse.crj_number ??
                                saveResponse.Inv_Crn_no ??
                                "")
                            : (saveResponse.crj_number ??
                                saveResponse.Inv_Crn_no ??
                                ""),
                        ),
                      )
                    }
                  >
                    View Allocation Docs
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            )}
            <Button
              variant="outline"
              color="#105476"
              leftSection={<IconArrowLeft size={16} />}
              onClick={() => handleSupplierInvoiceBack()}
            >
              Back
            </Button>
          </Group>
        </Group>

        <Box
          component="form"
          onSubmit={
            isReadOnly
              ? (e: React.FormEvent) => e.preventDefault()
              : form.onSubmit((values) =>
                  handleSubmit(values as SupplierInvoiceFormValues),
                )
          }
        >
          {/* Segment: Credit Journal Voucher — CBP Number through Location GST No */}
          <Text size="sm" fw={600} c="#105476" mb="xs">
            Credit Journal Voucher
          </Text>
          <Grid mb="md" columns={12} gutter="xs" w="100%">
            {/* <Grid.Col span={1}>
              <TextInput
                label="CBP Number"
                placeholder="CBP Number"
                value={form.values.cbp_number}
                onChange={(e) =>
                  form.setFieldValue("cbp_number", e.target.value)
                }
                styles={effectiveInputStyles}
                disabled={isReadOnly || reversalFormDisabled}
              />
            </Grid.Col>
            <Grid.Col span={1}>
              <TextInput
                label="Cost Center"
                placeholder="Cost Center"
                value={form.values.cost_center}
                onChange={(e) =>
                  form.setFieldValue("cost_center", e.target.value)
                }
                styles={effectiveInputStyles}
                disabled={isReadOnly || reversalFormDisabled}
              />
            </Grid.Col> */}
            <Grid.Col span={cjvColSpans.dayBook}>
              <Dropdown
                label="Day Book"
                placeholder={
                  isDaybookLoading ? "Loading..." : "Select day book"
                }
                data={daybookOptions}
                value={form.values.day_book_id || null}
                onChange={(v) => {
                  form.setFieldValue("day_book_id", v ?? "");
                  // In reversal-create, vendor/state may be prefilled from source invoice and
                  // the fields are disabled; clearing them here blocks creation.
                  if (!isReversalCreate) {
                    form.setFieldValue("agent_code", "");
                    form.setFieldValue("creditor_agent", "");
                    setAgentDisplayName(null);
                    agentDisplayNameRef.current = null;
                    setVendorAddress("");
                    setPartyAddresses([]);
                    partyCreditDayRef.current = null;
                    lastSezFetchKeyRef.current = "";
                    setHasSez(false);
                    if (isIndiaUser) {
                      form.setFieldValue("state_id", "");
                      form.setFieldValue("customer_gst_no", "");
                    }
                  }
                }}
                searchable
                withAsterisk
                error={form.errors.day_book_id}
                disabled={isDaybookLoading || daybookDateDisabled}
                styles={daybookAndDateStyles}
              />
            </Grid.Col>
            <Grid.Col span={cjvColSpans.date}>
              <SingleDateInput
                label="Date"
                placeholder="Select date"
                value={normalizeDate(form.values.date)}
                onChange={(d) => {
                  form.setFieldValue("date", d);
                  if (!d || isViewMode) return;
                  const creditDay = partyCreditDayRef.current;
                  if (creditDay != null) {
                    form.setFieldValue(
                      "due_date",
                      dueDateFromDocumentAndCredit(d, creditDay),
                    );
                    return;
                  }
                  const currentDue = normalizeDate(form.values.due_date);
                  if (
                    !currentDue ||
                    new Date(
                      currentDue.getFullYear(),
                      currentDue.getMonth(),
                      currentDue.getDate(),
                    ).getTime() <
                      new Date(
                        d.getFullYear(),
                        d.getMonth(),
                        d.getDate(),
                      ).getTime()
                  ) {
                    form.setFieldValue("due_date", d);
                  }
                }}
                withAsterisk
                error={form.errors.date ? String(form.errors.date) : undefined}
                disabled={daybookDateDisabled || !isVendorSelected}
              />
            </Grid.Col>
            <Grid.Col span={cjvColSpans.dueDate}>
              <SingleDateInput
                label="Due Date"
                placeholder="Select due date"
                value={normalizeDate(form.values.due_date)}
                onChange={(d) => {
                  if (!d) {
                    form.setFieldValue("due_date", d);
                    return;
                  }
                  const docDate = normalizeDate(form.values.date);
                  if (
                    docDate &&
                    new Date(
                      d.getFullYear(),
                      d.getMonth(),
                      d.getDate(),
                    ).getTime() <
                      new Date(
                        docDate.getFullYear(),
                        docDate.getMonth(),
                        docDate.getDate(),
                      ).getTime()
                  ) {
                    form.setFieldValue("due_date", docDate);
                    return;
                  }
                  form.setFieldValue("due_date", d);
                }}
                withAsterisk
                minDate={normalizeDate(form.values.date) ?? undefined}
                error={
                  form.errors.due_date
                    ? String(form.errors.due_date)
                    : undefined
                }
                disabled={isReadOnly || reversalFormDisabled}
              />
            </Grid.Col>
            <Grid.Col span={cjvColSpans.vendor}>
              <SearchableSelect
                label="Vendor/Supplier"
                disabled={
                  isReadOnly || reversalFormDisabled || !isDaybookSelected
                }
                placeholder="Type supplier name"
                apiEndpoint={vendorApiEndpoint}
                searchFields={["customer_name", "customer_code"]}
                displayFormat={(item: Record<string, unknown>) => ({
                  value: String(item.customer_code ?? item.id ?? ""),
                  label: String(item.customer_name ?? item.customer_code ?? ""),
                })}
                value={form.values.agent_code || null}
                displayValue={agentDisplayName ?? undefined}
                returnOriginalData
                withAsterisk
                error={
                  form.errors.agent_code
                    ? String(form.errors.agent_code)
                    : undefined
                }
                onChange={(value, selectedData, originalData) => {
                  form.setFieldValue("agent_code", value ?? "");
                  const nextLabel = selectedData?.label ?? null;
                  setAgentDisplayName(nextLabel);
                  agentDisplayNameRef.current = nextLabel;
                  form.setFieldValue("creditor_agent", nextLabel ?? "");

                  const isCleared =
                    value == null ||
                    (typeof value === "string" && value.trim() === "");
                  if (isCleared) {
                    setVendorAddress("");
                    setPartyAddresses([]);
                    partyCreditDayRef.current = null;
                    lastSezFetchKeyRef.current = "";
                    setHasSez(false);
                    form.setFieldValue("creditor_agent", "");
                    if (isIndiaUser) {
                      form.setFieldValue("state_id", "");
                      form.setFieldValue("customer_gst_no", "");
                      form.setFieldValue("tds_section_code", "");
                    }
                  } else {
                    pendingApplyDueDateFromCreditRef.current = true;
                    form.setFieldValue(
                      "tds_section_code",
                      resolvePartyTdsSectionCode(
                        extractPartyTdsSectionsFromRecord(originalData),
                        tdsSectionOptions,
                      ),
                    );
                    const addresses = extractPartyAddressesFromRecord(originalData);
                    if (addresses.length > 0) {
                      applyPartyAddressFields(addresses, originalData);
                    } else {
                      void fetchVendorPartyAddresses(String(value ?? ""));
                    }
                  }

                  // If navigated from Air Import Job → Create Supplier Invoice:
                  // Populate charges only after vendor selection, filtered by matching supplier_code.
                  applyPrefillChargesForSupplier(
                    value,
                    selectedData?.label ?? null,
                  );
                }}
                dropdownZIndex={1000}
                styles={effectiveInputStyles}
              />
            </Grid.Col>
            {isIndiaUser && (
              <Grid.Col span={cjvColSpans.state}>
                <Dropdown
                  label="State"
                  placeholder={isStateLoading ? "Loading..." : "Select state"}
                  data={effectiveStateOptions}
                  value={form.values.state_id || null}
                  onChange={handlePartyStateChange}
                  searchable
                  withAsterisk={isIndianLocalCrj}
                  error={form.errors.state_id}
                  disabled={
                    isStateLoading ||
                    isReadOnly ||
                    reversalFormDisabled ||
                    !isVendorSelected
                  }
                  styles={effectiveInputStyles}
                />
              </Grid.Col>
            )}
            {isIndiaUser && (
              <Grid.Col span={cjvColSpans.tds}>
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
                    isReadOnly ||
                    reversalFormDisabled ||
                    !isVendorSelected
                  }
                  styles={effectiveInputStyles}
                />
              </Grid.Col>
            )}
            {isIndiaUser && (
              <Grid.Col span={cjvColSpans.customerGst}>
                <TextInput
                  label="Customer GST No"
                  placeholder="Customer GST No"
                  value={form.values.customer_gst_no}
                  onChange={(e) =>
                    form.setFieldValue("customer_gst_no", e.target.value)
                  }
                  styles={effectiveInputStyles}
                  disabled={
                    isReadOnly || reversalFormDisabled || !isVendorSelected
                  }
                />
              </Grid.Col>
            )}
            <Grid.Col span={cjvColSpans.note}>
              <Textarea
                label="Note"
                placeholder="Note"
                value={form.values.note}
                onChange={(e) => form.setFieldValue("note", e.target.value)}
                rows={2}
                styles={effectiveInputStyles}
                disabled={
                  isReadOnly || reversalFormDisabled || !isVendorSelected
                }
              />
            </Grid.Col>
            <Grid.Col span={cjvColSpans.narration}>
              <Textarea
                label="Narration"
                placeholder="Narration"
                value={form.values.narration}
                onChange={(e) =>
                  form.setFieldValue("narration", e.target.value)
                }
                rows={2}
                styles={effectiveInputStyles}
                disabled={
                  isReadOnly || reversalFormDisabled || !isVendorSelected
                }
              />
            </Grid.Col>
            {isChinaUser && (
              <Grid.Col
                span={"fapiao" in cjvColSpans ? cjvColSpans.fapiao : 1.5}
              >
                <TextInput
                  label="Fapiao No"
                  placeholder="Fapiao No"
                  value={form.values.fapiao_no}
                  onChange={(e) =>
                    form.setFieldValue("fapiao_no", e.target.value)
                  }
                  styles={fapiaoFieldStyles}
                  disabled={fapiaoFieldDisabled}
                />
              </Grid.Col>
            )}
          </Grid>

          {/* Segment: Agent INV/CRN Detail — Due Date, Currency, Inv/Crn Note through Difference Amount */}
          <Text size="sm" fw={600} c="#105476" mb="xs">
            Agent INV/CRN Detail
          </Text>
          <Grid
            mb="md"
            columns={12}
            gutter="xs"
            w="100%"
            align="flex-end"
            pb={form.errors.roe ? 20 : 0}
          >
            <Grid.Col span={agentColSpans.type}>
              <Dropdown
                label="Type"
                placeholder="Type"
                data={[
                  { value: "INV", label: "INV" },
                  { value: "CRN", label: "CRN" },
                ]}
                value={form.values.type}
                onChange={(v) => {
                  const nextType = v === "CRN" ? "CRN" : "INV";
                  // Only reset Dr/Cr defaults when the user actually changes Type.
                  // Spurious onChange (e.g. after vendor prefill enables this field)
                  // must not overwrite PRQ-mapped charge Dr/Cr values.
                  if (nextType === form.values.type) return;
                  const defaults = getDrCrDefaultsByType(nextType);
                  form.setFieldValue("type", nextType);
                  form.setFieldValue("Dr_Cr", defaults.header);
                  form.values.charges_data.forEach((_, idx) => {
                    form.setFieldValue(
                      `charges_data.${idx}.Dr_Cr`,
                      defaults.charge,
                    );
                  });
                }}
                disabled={
                  isReadOnly || reversalFormDisabled || !isVendorSelected
                }
                styles={effectiveInputStyles}
              />
            </Grid.Col>
            <Grid.Col span={agentColSpans.proformaNo}>
              <TextInput
                label="Proforma No"
                placeholder="Proforma No"
                value={form.values.proforma_no}
                onChange={(e) => {
                  const next = e.target.value;
                  form.setFieldValue("proforma_no", next);
                  if (String(next).trim() && form.values.proforma_date != null) {
                    form.clearFieldError("Inv_Crn_no");
                    form.clearFieldError("Inv_Crn_note");
                  }
                  if (form.values.proforma_date != null && String(next).trim()) {
                    form.clearFieldError("proforma_no");
                    form.clearFieldError("proforma_date");
                  }
                }}
                error={form.errors.proforma_no}
                styles={effectiveInputStyles}
                disabled={
                  isReadOnly || reversalFormDisabled || !isVendorSelected
                }
              />
            </Grid.Col>
            <Grid.Col span={agentColSpans.proformaDate}>
              <Tooltip
                label={
                  form.values.proforma_date
                    ? formatDateForUi(form.values.proforma_date, dateFormat, "")
                    : ""
                }
                disabled={!form.values.proforma_date}
                withArrow
                openDelay={300}
              >
                <Box>
                  <SingleDateInput
                    label="Proforma Date"
                    placeholder="Select Proforma Date"
                    value={normalizeDate(form.values.proforma_date)}
                    onChange={(d) => {
                      form.setFieldValue("proforma_date", d);
                      if (d && String(form.values.proforma_no ?? "").trim()) {
                        form.clearFieldError("Inv_Crn_no");
                        form.clearFieldError("Inv_Crn_note");
                        form.clearFieldError("proforma_no");
                        form.clearFieldError("proforma_date");
                      }
                    }}
                    error={
                      form.errors.proforma_date
                        ? String(form.errors.proforma_date)
                        : undefined
                    }
                    title={
                      form.values.proforma_date
                        ? formatDateForUi(
                            form.values.proforma_date,
                            dateFormat,
                            "",
                          )
                        : undefined
                    }
                    styles={{
                      ...effectiveInputStyles,
                      input: {
                        ...effectiveInputStyles.input,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      },
                    }}
                    disabled={
                      isReadOnly || reversalFormDisabled || !isVendorSelected
                    }
                  />
                </Box>
              </Tooltip>
            </Grid.Col>
            <Grid.Col span={agentColSpans.invCrnNo}>
              <TextInput
                label="Inv/Crn No"
                placeholder="Inv/Crn No"
                withAsterisk={!hasProformaSet}
                value={form.values.Inv_Crn_no}
                onChange={(e) =>
                  form.setFieldValue("Inv_Crn_no", e.target.value)
                }
                error={form.errors.Inv_Crn_no}
                styles={actualInvFieldStyles}
                disabled={actualInvFieldDisabled}
              />
            </Grid.Col>
            <Grid.Col span={agentColSpans.invCrnDate}>
              <Tooltip
                label={
                  form.values.Inv_Crn_note
                    ? formatDateForUi(form.values.Inv_Crn_note, dateFormat, "")
                    : ""
                }
                disabled={!form.values.Inv_Crn_note}
                withArrow
                openDelay={300}
              >
                <Box>
                  <SingleDateInput
                    label="Inv/Crn Date"
                    placeholder="Select Inv/Crn Date"
                    withAsterisk={!hasProformaSet}
                    value={normalizeDate(form.values.Inv_Crn_note)}
                    onChange={(d) => {
                      form.setFieldValue("Inv_Crn_note", d);
                      if (d) form.clearFieldError("Inv_Crn_note");
                    }}
                    error={
                      form.errors.Inv_Crn_note
                        ? String(form.errors.Inv_Crn_note)
                        : undefined
                    }
                    title={
                      form.values.Inv_Crn_note
                        ? formatDateForUi(
                            form.values.Inv_Crn_note,
                            dateFormat,
                            "",
                          )
                        : undefined
                    }
                    styles={{
                      ...actualInvFieldStyles,
                      input: {
                        ...actualInvFieldStyles.input,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      },
                    }}
                    disabled={actualInvFieldDisabled}
                  />
                </Box>
              </Tooltip>
            </Grid.Col>
            <Grid.Col span={agentColSpans.currency}>
              <Dropdown
                label="Currency"
                placeholder={
                  isCurrencyLoading ? "Loading..." : "Select currency"
                }
                data={currencyOptions}
                value={form.values.currency_id || null}
                onChange={(v) => {
                  form.setFieldValue("currency_id", v ?? "");
                  const code =
                    currencyOptions.find((o) => o.value === v)?.label ?? "";
                  form.clearFieldError("roe");
                  if (code) {
                    syncRoeForCurrencyChange(
                      code,
                      (roe) => form.setFieldValue("roe", roe),
                      v ?? "",
                      (_roe, fieldError) => {
                        if (fieldError) {
                          form.setFieldError("roe", fieldError);
                        } else {
                          form.clearFieldError("roe");
                        }
                      },
                    );
                  }
                }}
                searchable
                withAsterisk
                error={form.errors.currency_id}
                disabled={
                  isCurrencyLoading ||
                  isReadOnly ||
                  reversalFormDisabled ||
                  !isVendorSelected
                }
                styles={effectiveInputStyles}
              />
            </Grid.Col>
            <Grid.Col span={agentColSpans.roe}>
              <Box style={{ position: "relative" }}>
                <NumberInput
                  label="ROE"
                  placeholder="0"
                  value={form.values.roe ?? undefined}
                  onChange={(v) =>
                    onRoeValueChange(
                      headerCurrencyCode,
                      typeof v === "number" ? v : null,
                      (roe) => form.setFieldValue("roe", roe),
                      form.setFieldError,
                      form.clearFieldError,
                      "roe",
                      form.values.currency_id,
                    )
                  }
                  min={0}
                  decimalScale={ROE_DECIMAL_PLACES}
                  hideControls
                  error={form.errors.roe ? String(form.errors.roe) : undefined}
                  disabled={
                    isReadOnly ||
                    reversalFormDisabled ||
                    !isVendorSelected ||
                    isHeaderLocalCurrency
                  }
                  styles={effectiveInputStyles}
                />
                <FieldErrorBelow error={form.errors.roe} />
              </Box>
            </Grid.Col>
            <Grid.Col span={agentColSpans.taxable}>
              <NumberInput
                label="Taxable Amount"
                disabled={isReadOnly || reversalFormDisabled}
                placeholder="0"
                value={form.values.taxable_amount ?? undefined}
                onChange={(v) =>
                  form.setFieldValue(
                    "taxable_amount",
                    typeof v === "number" ? clampAmount(v) : null,
                  )
                }
                min={0}
                decimalScale={currencyAmountDecimalScale}
                hideControls
                styles={effectiveInputStyles}
              />
            </Grid.Col>
            <Grid.Col span={agentColSpans.nonTaxable}>
              <NumberInput
                label="Non Taxable Amount"
                disabled={isReadOnly || reversalFormDisabled}
                placeholder="0"
                value={form.values.non_taxable_amount ?? undefined}
                onChange={(v) =>
                  form.setFieldValue(
                    "non_taxable_amount",
                    typeof v === "number" ? clampAmount(v) : null,
                  )
                }
                min={0}
                decimalScale={currencyAmountDecimalScale}
                hideControls
                styles={effectiveInputStyles}
              />
            </Grid.Col>
            {applyVat && (
              <Grid.Col span={agentColSpans.vat}>
                <NumberInput
                  label="VAT Amount"
                  placeholder="0"
                  value={form.values.igst_amount ?? undefined}
                  onChange={(v) =>
                    form.setFieldValue(
                      "igst_amount",
                      typeof v === "number" ? clampLocalAmount(v) : null,
                    )
                  }
                  min={0}
                  decimalScale={localAmountDecimalScale}
                  hideControls
                  styles={effectiveInputStyles}
                  disabled={isReadOnly || reversalFormDisabled}
                />
              </Grid.Col>
            )}
            {headerShowCgstSgst && (
              <Grid.Col span={agentColSpans.cgst}>
                <NumberInput
                  label="CGST Amount"
                  disabled={
                    isReadOnly ||
                    reversalFormDisabled ||
                    vendorGstUnregistered
                  }
                  placeholder="0"
                  value={form.values.cgst_amount ?? undefined}
                  onChange={(v) =>
                    form.setFieldValue(
                      "cgst_amount",
                      typeof v === "number" ? clampGstAmount(v) : null,
                    )
                  }
                  min={0}
                  decimalScale={currencyAmountDecimalScale}
                  fixedDecimalScale
                  hideControls
                  styles={effectiveInputStyles}
                />
              </Grid.Col>
            )}
            {headerShowCgstSgst && (
              <Grid.Col span={agentColSpans.sgst}>
                <NumberInput
                  label="SGST Amount"
                  disabled={
                    isReadOnly ||
                    reversalFormDisabled ||
                    vendorGstUnregistered
                  }
                  placeholder="0"
                  value={form.values.sgst_amount ?? undefined}
                  onChange={(v) =>
                    form.setFieldValue(
                      "sgst_amount",
                      typeof v === "number" ? clampGstAmount(v) : null,
                    )
                  }
                  min={0}
                  decimalScale={currencyAmountDecimalScale}
                  fixedDecimalScale
                  hideControls
                  styles={effectiveInputStyles}
                />
              </Grid.Col>
            )}
            {headerShowIgst && (
              <Grid.Col span={agentColSpans.igst}>
                <NumberInput
                  label="IGST Amount"
                  placeholder="0"
                  value={form.values.igst_amount ?? undefined}
                  onChange={(v) =>
                    form.setFieldValue(
                      "igst_amount",
                      typeof v === "number" ? clampGstAmount(v) : null,
                    )
                  }
                  min={0}
                  decimalScale={currencyAmountDecimalScale}
                  fixedDecimalScale
                  hideControls
                  styles={effectiveInputStyles}
                  disabled={
                    isReadOnly ||
                    reversalFormDisabled ||
                    vendorGstUnregistered
                  }
                />
              </Grid.Col>
            )}

            <Grid.Col span={agentColSpans.invCrnAmount}>
              <NumberInput
                label="Inv/Crn Amount"
                disabled
                placeholder="0"
                value={form.values.Inv_crn_amount ?? undefined}
                onChange={() => {}}
                min={0}
                decimalScale={localAmountDecimalScale}
                {...getAmountNumberInputFormatProps()}
                hideControls
                styles={effectiveInputStyles}
              />
            </Grid.Col>
            <Grid.Col span={agentColSpans.approved}>
              <NumberInput
                label="Approved Amount"
                disabled
                placeholder="0"
                value={
                  isReversal || isInvoicePosted
                    ? (form.values.approved_amount ?? undefined)
                    : computeApprovedAmountFromCharges(
                        form.values.charges_data ?? [],
                        { isIndiaUser },
                      )
                }
                onChange={() => {}}
                min={0}
                decimalScale={localAmountDecimalScale}
                {...getAmountNumberInputFormatProps()}
                hideControls
                styles={effectiveInputStyles}
              />
            </Grid.Col>
            <Grid.Col span={agentColSpans.difference}>
              <NumberInput
                label="Difference Amount"
                disabled
                placeholder="0"
                value={
                  isReversal || isInvoicePosted
                    ? (form.values.difference_amount ?? undefined)
                    : (clampLocalAmount(
                        round2(
                          (parseNum(form.values.Inv_crn_amount) ?? 0) -
                            computeApprovedAmountFromCharges(
                              form.values.charges_data ?? [],
                              { isIndiaUser },
                            ),
                        ),
                      ) ?? undefined)
                }
                onChange={() => {}}
                decimalScale={localAmountDecimalScale}
                {...getAmountNumberInputFormatProps()}
                hideControls
                styles={effectiveInputStyles}
              />
            </Grid.Col>
          </Grid>

          {/* Charges Section — span 12, grid form like InvoiceCreate.
              Overseas: Charges | Tax tabs after save (Invoice pattern). */}
          <Grid mt={"sm"} columns={12} gutter="xs" w="100%">
            <Grid.Col span={12}>
              <Tabs
                variant="default"
                color={"#105476"}
                value={chargesTabActive}
                onChange={(v) => setChargesTabActive(v ?? "charges")}
                defaultValue="charges"
              >
                {saveResponse && showTaxTab && (
                  <Tabs.List>
                    <Tabs.Tab value="charges">Charges</Tabs.Tab>
                    <Tabs.Tab value="tax">Tax</Tabs.Tab>
                  </Tabs.List>
                )}

                <Tabs.Panel value="charges">
              <Group justify="space-between" align="center" mt={saveResponse && showTaxTab ? "sm" : undefined}>
                <Text size="sm" fw={600} c="#105476">
                  Charges
                </Text>
                <Group gap="xs">
                  {showGstTax && !isReversal && (
                      <Button
                        type="button"
                        size="sm"
                        variant="light"
                        color="#105476"
                        disabled={
                          isReadOnly ||
                          reversalFormDisabled ||
                          !isVendorSelected ||
                          isOverseasCrjDaybook ||
                          String(
                            saveResponse?.status ?? form.values.status ?? "",
                          )
                            .trim()
                            .toUpperCase() === "POSTED"
                        }
                        onClick={() => void handleCalculateGst()}
                      >
                        Calculate GST
                      </Button>
                    )}
                  {isIndiaUser &&
                    String(form.values.tds_section_code ?? "").trim() !==
                      "" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="light"
                        color="#105476"
                        disabled={
                          isReadOnly ||
                          reversalFormDisabled ||
                          !isVendorSelected ||
                          isOverseasCrjDaybook
                        }
                        onClick={async () => {
                          if (isOverseasCrjDaybook) return;
                          if (!saveResponse?.id) {
                            const hasCharge = form.values.charges_data.some(
                              (c) => c.amount != null && c.amount !== 0,
                            );
                            if (!hasCharge) {
                              ToastNotification({
                                type: "error",
                                message:
                                  "Please enter at least one charge before calculating TDS.",
                              });
                              return;
                            }
                          }

                          let supplierInvoiceId = saveResponse?.id ?? null;
                          if (!supplierInvoiceId) {
                            const v = form.validate();
                            if (v.hasErrors) return;
                            setCalcLoading(true);
                            setCalcLoadingText(
                              isReversal
                                ? "Creating reverse supplier invoice first"
                                : "Creating supplier invoice first",
                            );
                            supplierInvoiceId = await handleSubmit(form.values);
                            if (!supplierInvoiceId) {
                              setCalcLoading(false);
                              return;
                            }
                          }

                          try {
                            setCalcLoading(true);
                            setCalcLoadingText("Calculating TDS...");
                            await applyTdsCalculation(
                              Number(supplierInvoiceId),
                            );
                          } finally {
                            setCalcLoading(false);
                          }
                        }}
                      >
                        Calculate TDS
                      </Button>
                    )}
                </Group>
              </Group>

              <Box mb="sm" mt="sm">
                <Grid
                  w="100%"
                  columns={12}
                  gutter="xs"
                  py="sm"
                  style={{
                    position: "sticky",
                    top: 45,
                    // zIndex: 100,
                    backgroundColor: "white",
                    fontWeight: 600,
                    color: "#105476",
                  }}
                >
                  <Grid.Col
                    span={chargeColSpans.shipment}
                    style={{ fontSize: "13px" }}
                  >
                    Shipment No
                  </Grid.Col>
                  <Grid.Col
                    span={chargeColSpans.charge}
                    style={{ fontSize: "13px" }}
                  >
                    Charge
                  </Grid.Col>
                  <Grid.Col
                    span={chargeColSpans.crn}
                    style={{ fontSize: "13px" }}
                  >
                    CRN
                  </Grid.Col>
                  <Grid.Col
                    span={chargeColSpans.account}
                    style={{ fontSize: "13px" }}
                  >
                    Account
                  </Grid.Col>
                  <Grid.Col
                    span={chargeColSpans.subledger}
                    style={{ fontSize: "13px" }}
                  >
                    Subledger
                  </Grid.Col>
                  <Grid.Col
                    span={chargeColSpans.narration}
                    style={{ fontSize: "13px" }}
                  >
                    Narration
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
                    span={chargeColSpans.amount}
                    style={{ fontSize: "13px" }}
                  >
                    Amount
                  </Grid.Col>
                  <Grid.Col
                    span={chargeColSpans.localAmount}
                    style={{ fontSize: "13px" }}
                  >
                    Local Amount
                  </Grid.Col>
                  {isIndiaUser && (
                    <Grid.Col
                      span={chargeColSpans.sac}
                      style={{ fontSize: "13px" }}
                    >
                      SAC Code
                    </Grid.Col>
                  )}
                  {chargeShowCgstSgst && (
                    <Grid.Col
                      span={chargeColSpans.cgst}
                      style={{ fontSize: "13px" }}
                    >
                      CGST
                    </Grid.Col>
                  )}
                  {chargeShowCgstSgst && (
                    <Grid.Col
                      span={chargeColSpans.sgst}
                      style={{ fontSize: "13px" }}
                    >
                      SGST
                    </Grid.Col>
                  )}
                  {chargeShowIgst && (
                    <Grid.Col
                      span={chargeColSpans.igst}
                      style={{ fontSize: "13px" }}
                    >
                      IGST
                    </Grid.Col>
                  )}
                  {applyVat && (
                    <Grid.Col
                      span={chargeColSpans.vatRate}
                      style={{ fontSize: "13px" }}
                    >
                      VAT Rate
                    </Grid.Col>
                  )}
                  {applyVat && (
                    <Grid.Col
                      span={chargeColSpans.vatAmount}
                      style={{ fontSize: "13px" }}
                    >
                      VAT Amount
                    </Grid.Col>
                  )}
                  <Grid.Col
                    span={chargeColSpans.drCr}
                    style={{ fontSize: "13px" }}
                  >
                    Dr/Cr
                  </Grid.Col>
                  <Grid.Col
                    span={chargeColSpans.actions}
                    style={{ fontSize: "13px" }}
                  >
                    Actions
                  </Grid.Col>
                </Grid>

                {form.values.charges_data.map((row, index) => (
                  <Grid
                    key={index}
                    w="100%"
                    columns={12}
                    gutter="xs"
                    mt={index !== 0 ? "xs" : 0}
                  >
                    <Grid.Col span={chargeColSpans.shipment}>
                      {isJobChargesPrefillFlow ? (
                        <Dropdown
                          placeholder="Select shipment no"
                          data={prefillShipmentOptions}
                          value={row.shipment_no || null}
                          error={
                            form.errors[`charges_data.${index}.shipment_no`]
                              ? String(
                                  form.errors[
                                    `charges_data.${index}.shipment_no`
                                  ],
                                )
                              : undefined
                          }
                          onChange={(v) => {
                            const shipmentNo = String(v ?? "").trim();
                            form.setFieldValue(
                              `charges_data.${index}.shipment_no`,
                              shipmentNo,
                            );
                            if (shipmentNo) {
                              form.clearFieldError(
                                `charges_data.${index}.shipment_no`,
                              );
                              if (row.charge_id != null) {
                                applyCrjChargeAccountFieldsToRow(
                                  index,
                                  chargeOriginalByIndexRef.current[index],
                                  form.setFieldValue,
                                );
                              }
                            } else if (
                              row.charge_id != null &&
                              !isSupplierGstChargeRow(row)
                            ) {
                              clearCrjChargeRowAccountFields(
                                index,
                                form.setFieldValue,
                              );
                              form.setFieldError(
                                `charges_data.${index}.shipment_no`,
                                "Shipment No is required",
                              );
                            }
                            fetchSacForChargeRow(
                              index,
                              row.charge_id,
                              shipmentNo,
                            );
                          }}
                          searchable
                          disabled={
                            isReadOnly ||
                            reversalFormDisabled ||
                            row.account_id != null ||
                            String(row.account_code ?? "").trim() !== "" ||
                            String(row.account_name ?? "").trim() !== ""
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
                          placeholder="Search by shipment no"
                          apiEndpoint={URL.filterJobCreate}
                          value={row.shipment_no || null}
                          displayValue={row.shipment_no || undefined}
                          dropdownZIndex={1100}
                          minSearchLength={1}
                          searchFields={["shipment_id", "job_id", "type"]}
                          displayFormat={jobCreateDropdownDisplayFormat}
                          error={
                            form.errors[`charges_data.${index}.shipment_no`]
                              ? String(
                                  form.errors[
                                    `charges_data.${index}.shipment_no`
                                  ],
                                )
                              : undefined
                          }
                          disabled={
                            isReadOnly ||
                            reversalFormDisabled ||
                            row.account_id != null ||
                            String(row.account_code ?? "").trim() !== "" ||
                            String(row.account_name ?? "").trim() !== ""
                          }
                          onChange={(v) => {
                            const shipmentNo = String(v ?? "").trim();
                            form.setFieldValue(
                              `charges_data.${index}.shipment_no`,
                              shipmentNo,
                            );
                            if (shipmentNo) {
                              form.clearFieldError(
                                `charges_data.${index}.shipment_no`,
                              );
                              if (row.charge_id != null) {
                                applyCrjChargeAccountFieldsToRow(
                                  index,
                                  chargeOriginalByIndexRef.current[index],
                                  form.setFieldValue,
                                );
                              }
                            } else if (
                              row.charge_id != null &&
                              !isSupplierGstChargeRow(row)
                            ) {
                              clearCrjChargeRowAccountFields(
                                index,
                                form.setFieldValue,
                              );
                              form.setFieldError(
                                `charges_data.${index}.shipment_no`,
                                "Shipment No is required",
                              );
                            }
                            fetchSacForChargeRow(
                              index,
                              row.charge_id,
                              shipmentNo,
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
                      )}
                    </Grid.Col>
                    <Grid.Col span={chargeColSpans.charge}>
                      <SearchableSelect
                        placeholder="Charge"
                        apiEndpoint={URL.chargeMaster}
                        value={
                          row.charge_id != null ? String(row.charge_id) : null
                        }
                        displayValue={row.charge_name || undefined}
                        dropdownZIndex={1100}
                        minSearchLength={1}
                        searchFields={["charge_code", "charge_name", "id"]}
                        displayFormat={(item: Record<string, unknown>) => {
                          const id = String(item.id ?? "").trim();
                          const name = String(item.charge_name ?? "").trim();
                          return {
                            value: id,
                            label: name,
                          };
                        }}
                        returnOriginalData
                        error={
                          form.errors[`charges_data.${index}.charge_id`]
                            ? String(
                                form.errors[`charges_data.${index}.charge_id`],
                              )
                            : undefined
                        }
                        onChange={(v, selectedData, originalData) => {
                          const chargeId =
                            v && Number.isFinite(Number(v)) ? Number(v) : null;
                          form.setFieldValue(
                            `charges_data.${index}.charge_id`,
                            chargeId,
                          );
                          const nextName =
                            selectedData?.label ??
                            (originalData?.charge_name != null
                              ? String(originalData.charge_name)
                              : "");
                          form.setFieldValue(
                            `charges_data.${index}.charge_name`,
                            chargeId ? nextName : "",
                          );
                          form.setFieldValue(
                            `charges_data.${index}.charge_code`,
                            chargeId != null && originalData?.charge_code != null
                              ? String(originalData.charge_code)
                              : undefined,
                          );
                          form.setFieldValue(
                            `charges_data.${index}.is_tax`,
                            chargeId != null && originalData?.tax === true,
                          );
                          const shipmentNo = String(
                            row.shipment_no ?? "",
                          ).trim();
                          if (chargeId == null) {
                            chargeOriginalByIndexRef.current[index] = null;
                            clearCrjChargeRowAccountFields(
                              index,
                              form.setFieldValue,
                            );
                            form.clearFieldError(
                              `charges_data.${index}.shipment_no`,
                            );
                            form.setFieldValue(
                              `charges_data.${index}.tax_code`,
                              "",
                            );
                          } else {
                            chargeOriginalByIndexRef.current[index] =
                              (originalData as Record<string, unknown> | null) ??
                              null;
                            const gstCharge =
                              isGstChargeRow(nextName) ||
                              resolveSupplierGstKind(nextName) != null;
                            form.setFieldValue(
                              `charges_data.${index}.is_gst_breakup`,
                              gstCharge,
                            );
                            if (!shipmentNo && !gstCharge) {
                              clearCrjChargeRowAccountFields(
                                index,
                                form.setFieldValue,
                              );
                              form.setFieldError(
                                `charges_data.${index}.shipment_no`,
                                "Shipment No is required",
                              );
                            } else {
                              applyCrjChargeAccountFieldsToRow(
                                index,
                                originalData as
                                  | Record<string, unknown>
                                  | null
                                  | undefined,
                                form.setFieldValue,
                              );
                              form.clearFieldError(
                                `charges_data.${index}.shipment_no`,
                              );
                              if (shipmentNo) {
                                fetchSacForChargeRow(
                                  index,
                                  chargeId,
                                  shipmentNo,
                                );
                              }
                            }
                          }
                          if (chargeId != null) {
                            form.clearFieldError(
                              `charges_data.${index}.charge_id`,
                            );
                          }
                        }}
                        disabled={
                          isChargeLoading ||
                          isReadOnly ||
                          reversalFormDisabled ||
                          row.account_id != null ||
                          String(row.account_code ?? "").trim() !== "" ||
                          String(row.account_name ?? "").trim() !== ""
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
                    <Grid.Col span={chargeColSpans.crn}>
                      <Dropdown
                        placeholder=""
                        data={CRN_OPTIONS}
                        value={row.CRN || null}
                        onChange={(v) =>
                          form.setFieldValue(
                            `charges_data.${index}.CRN`,
                            v ?? "",
                          )
                        }
                        disabled={isReadOnly || reversalFormDisabled}
                        styles={{
                          input: {
                            fontSize: "13px",
                            fontFamily: "Inter",
                            height: "36px",
                          },
                        }}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeColSpans.account}>
                      <SearchableSelect
                        placeholder="Search by account name"
                        apiEndpoint={URL.chartOfAccounts}
                        value={
                          row.account_id != null ? String(row.account_id) : null
                        }
                        dropdownZIndex={1100}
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
                          const gl = String(item.gl_account_code ?? "").trim();
                          const name = String(item.account_name ?? "").trim();
                          return {
                            value: id,
                            label: [name, gl, glName]
                              .filter(Boolean)
                              .join(" - "),
                          };
                        }}
                        displayValue={
                          row.account_name
                            ? `${row.account_name}${
                                row.account_code ? ` - ${row.account_code}` : ""
                              }`
                            : row.account_code || undefined
                        }
                        returnOriginalData
                        onChange={(value, _selectedData, originalData) => {
                          if (!value || !originalData) {
                            form.setFieldValue(
                              `charges_data.${index}.account_id`,
                              null,
                            );
                            form.setFieldValue(
                              `charges_data.${index}.account_code`,
                              "",
                            );
                            form.setFieldValue(
                              `charges_data.${index}.subledger_code`,
                              "",
                            );
                            form.setFieldValue(
                              `charges_data.${index}.account_name`,
                              "",
                            );
                            return;
                          }
                          form.setFieldValue(
                            `charges_data.${index}.account_id`,
                            Number.isFinite(Number(value))
                              ? Number(value)
                              : null,
                          );
                          form.setFieldValue(
                            `charges_data.${index}.account_code`,
                            originalData.gl_account_code !== undefined &&
                              originalData.gl_account_code !== null
                              ? String(originalData.gl_account_code)
                              : "",
                          );
                          form.setFieldValue(
                            `charges_data.${index}.subledger_code`,
                            originalData.sl_code !== undefined &&
                              originalData.sl_code !== null
                              ? String(originalData.sl_code)
                              : "",
                          );
                          form.setFieldValue(
                            `charges_data.${index}.account_name`,
                            [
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
                              .join(" - "),
                          );
                        }}
                        disabled={
                          isReadOnly ||
                          reversalFormDisabled ||
                          row.charge_id != null ||
                          String(row.shipment_no ?? "").trim() !== ""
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
                    <Grid.Col span={chargeColSpans.subledger}>
                      <TextInput
                        placeholder="Subledger"
                        value={row.subledger_code}
                        readOnly
                        disabled={
                          isReadOnly ||
                          reversalFormDisabled ||
                          row.charge_id != null ||
                          String(row.shipment_no ?? "").trim() !== ""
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
                    <Grid.Col span={chargeColSpans.narration}>
                      <TextInput
                        placeholder="Narration"
                        value={row.narration}
                        onChange={(e) =>
                          form.setFieldValue(
                            `charges_data.${index}.narration`,
                            e.target.value,
                          )
                        }
                        disabled={isReadOnly || reversalFormDisabled}
                        styles={{
                          input: {
                            fontSize: "13px",
                            fontFamily: "Inter",
                            height: "36px",
                          },
                        }}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeColSpans.currency}>
                      <Dropdown
                        placeholder="Currency"
                        data={currencyOptions}
                        value={
                          row.currency_id != null
                            ? String(row.currency_id)
                            : null
                        }
                        onChange={(v) => {
                          const id = v ? Number(v) : null;
                          form.setFieldValue(
                            `charges_data.${index}.currency_id`,
                            id,
                          );
                          const code =
                            currencyOptions.find((o) => o.value === v)?.label ??
                            "";
                          if (code) {
                            form.clearFieldError(`charges_data.${index}.roe`);
                            syncRoeForCurrencyChange(
                              code,
                              (roe) => {
                                form.setFieldValue(
                                  `charges_data.${index}.roe`,
                                  roe,
                                );
                              },
                              v ?? "",
                              (_roe, fieldError) => {
                                if (fieldError) {
                                  form.setFieldError(
                                    `charges_data.${index}.roe`,
                                    fieldError,
                                  );
                                } else {
                                  form.clearFieldError(
                                    `charges_data.${index}.roe`,
                                  );
                                }
                              },
                            );
                          }
                        }}
                        searchable
                        clearable
                        disabled={
                          isCurrencyLoading ||
                          isReadOnly ||
                          reversalFormDisabled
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
                    <Grid.Col span={chargeColSpans.roe}>
                      <Box style={{ position: "relative" }}>
                        <NumberInput
                          placeholder="ROE"
                          value={row.roe ?? undefined}
                          onChange={(v) => {
                            const chargeCode =
                              currencyOptions.find(
                                (o) =>
                                  o.value === String(row.currency_id ?? ""),
                              )?.label ?? "";
                            onRoeValueChange(
                              chargeCode,
                              typeof v === "number" ? v : null,
                              (roe) => {
                                form.setFieldValue(
                                  `charges_data.${index}.roe`,
                                  roe,
                                );
                                if (!shouldPreserveChargeLocalAmount(row)) {
                                  form.setFieldValue(
                                    `charges_data.${index}.amount_in_local`,
                                    computeChargeLocalAmount(row.amount, roe),
                                  );
                                }
                              },
                              form.setFieldError,
                              form.clearFieldError,
                              `charges_data.${index}.roe`,
                              row.currency_id != null
                                ? String(row.currency_id)
                                : null,
                            );
                          }}
                          min={0}
                          decimalScale={ROE_DECIMAL_PLACES}
                          hideControls
                          error={
                            form.errors[`charges_data.${index}.roe`]
                              ? String(form.errors[`charges_data.${index}.roe`])
                              : undefined
                          }
                          disabled={
                            isReadOnly ||
                            reversalFormDisabled ||
                            isLocalCurrency(
                              currencyOptions.find(
                                (o) =>
                                  o.value === String(row.currency_id ?? ""),
                              )?.label ?? "",
                              row.currency_id != null
                                ? String(row.currency_id)
                                : null,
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
                        <FieldErrorBelow
                          error={
                            form.errors[`charges_data.${index}.roe`] as
                              string | undefined
                          }
                        />
                      </Box>
                    </Grid.Col>
                    <Grid.Col span={chargeColSpans.amount}>
                      <NumberInput
                        placeholder="0"
                        value={row.amount ?? undefined}
                        onChange={(v) => {
                          const amount =
                            typeof v === "number" ? clampAmount(v) : null;
                          form.setFieldValue(
                            `charges_data.${index}.amount`,
                            amount,
                          );
                          if (!shouldPreserveChargeLocalAmount(row)) {
                            form.setFieldValue(
                              `charges_data.${index}.amount_in_local`,
                              computeChargeLocalAmount(amount, row.roe),
                            );
                          }
                        }}
                        min={0}
                        decimalScale={currencyAmountDecimalScale}
                        hideControls
                        disabled={isReadOnly || reversalFormDisabled}
                        styles={{
                          input: {
                            fontSize: "13px",
                            fontFamily: "Inter",
                            height: "36px",
                          },
                        }}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeColSpans.localAmount}>
                      <NumberInput
                        placeholder="0"
                        value={row.amount_in_local ?? undefined}
                        readOnly
                        min={0}
                        decimalScale={localAmountDecimalScale}
                        {...getAmountNumberInputFormatProps()}
                        hideControls
                        styles={readOnlyFieldStyles}
                      />
                    </Grid.Col>
                    {isIndiaUser && (
                      <Grid.Col span={chargeColSpans.sac}>
                        {(() => {
                          const sacVal = String(row.tax_code ?? "").trim();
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
                                      `charges_data.${index}.tax_code`,
                                      nextSac,
                                    );
                                    // Clearing SAC must wipe same-row CGST/SGST/IGST immediately.
                                    if (
                                      !nextSac &&
                                      !shouldPreserveChargeLocalAmount(row)
                                    ) {
                                      form.setFieldValue(
                                        `charges_data.${index}.igst_rate`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges_data.${index}.igst`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges_data.${index}.cgst_rate`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges_data.${index}.cgst`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges_data.${index}.sgst_rate`,
                                        null,
                                      );
                                      form.setFieldValue(
                                        `charges_data.${index}.sgst`,
                                        null,
                                      );
                                    }
                                  }}
                                  disabled={
                                    isReadOnly || reversalFormDisabled
                                  }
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
                    )}
                    {chargeShowCgstSgst && (
                      <Grid.Col span={chargeColSpans.cgst}>
                        <NumberInput
                          placeholder="0"
                          value={
                            isSupplierGstChargeRow(row)
                              ? undefined
                              : (row.cgst ?? undefined)
                          }
                          readOnly
                          disabled={vendorGstUnregistered}
                          min={0}
                          decimalScale={currencyAmountDecimalScale}
                          fixedDecimalScale
                          hideControls
                          styles={readOnlyFieldStyles}
                        />
                      </Grid.Col>
                    )}
                    {chargeShowCgstSgst && (
                      <Grid.Col span={chargeColSpans.sgst}>
                        <NumberInput
                          placeholder="0"
                          value={
                            isSupplierGstChargeRow(row)
                              ? undefined
                              : (row.sgst ?? undefined)
                          }
                          readOnly
                          disabled={vendorGstUnregistered}
                          min={0}
                          decimalScale={currencyAmountDecimalScale}
                          fixedDecimalScale
                          hideControls
                          styles={readOnlyFieldStyles}
                        />
                      </Grid.Col>
                    )}
                    {chargeShowIgst && (
                      <Grid.Col span={chargeColSpans.igst}>
                        <NumberInput
                          placeholder="0"
                          value={
                            isSupplierGstChargeRow(row)
                              ? undefined
                              : (row.igst ?? undefined)
                          }
                          readOnly
                          disabled={vendorGstUnregistered}
                          min={0}
                          decimalScale={currencyAmountDecimalScale}
                          fixedDecimalScale
                          hideControls
                          styles={readOnlyFieldStyles}
                        />
                      </Grid.Col>
                    )}
                    {applyVat && (
                      <Grid.Col span={chargeColSpans.vatRate}>
                        <NumberInput
                          placeholder="0"
                          value={row.igst_rate ?? undefined}
                          onChange={(v) =>
                            form.setFieldValue(
                              `charges_data.${index}.igst_rate`,
                              typeof v === "number"
                                ? Math.min(100, Math.max(0, v))
                                : null,
                            )
                          }
                          min={0}
                          max={100}
                          decimalScale={2}
                          hideControls
                          disabled={isReadOnly || reversalFormDisabled}
                          styles={{
                            input: {
                              fontSize: "13px",
                              fontFamily: "Inter",
                              height: "36px",
                            },
                          }}
                        />
                      </Grid.Col>
                    )}
                    {applyVat && (
                      <Grid.Col span={chargeColSpans.vatAmount}>
                        <NumberInput
                          placeholder="0"
                          value={row.igst ?? undefined}
                          readOnly
                          min={0}
                          decimalScale={localAmountDecimalScale}
                          hideControls
                          styles={readOnlyFieldStyles}
                        />
                      </Grid.Col>
                    )}
                    <Grid.Col span={chargeColSpans.drCr}>
                      <Dropdown
                        data={[
                          { value: "Dr", label: "Dr" },
                          { value: "Cr", label: "Cr" },
                        ]}
                        value={row.Dr_Cr}
                        onChange={(v) => {
                          if (reversalFormDisabled) return;
                          if (v !== "Dr" && v !== "Cr") return;
                          form.setFieldValue(
                            `charges_data.${index}.Dr_Cr`,
                            v,
                          );
                        }}
                        disabled={isReadOnly || reversalFormDisabled}
                        styles={effectiveInputStyles}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeColSpans.actions}>
                      <Group gap="xs">
                        {!isReadOnly &&
                          !reversalFormDisabled &&
                          form.values.charges_data.length > 1 && (
                            <Button
                              type="button"
                              variant="light"
                              color="red"
                              size="sm"
                              px={12}
                              onClick={() => {
                                form.removeListItem("charges_data", index);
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
                              }}
                            >
                              <IconTrash size={16} />
                            </Button>
                          )}
                        {!isReadOnly &&
                          form.values.charges_data.length - 1 === index && (
                            <Button
                              type="button"
                              radius="sm"
                              px={12}
                              size="sm"
                              variant="light"
                              color="#105476"
                              onClick={addChargeRow}
                              disabled={reversalFormDisabled}
                            >
                              <IconPlus size={16} />
                            </Button>
                          )}
                      </Group>
                    </Grid.Col>
                  </Grid>
                ))}

                {form.values.charges_data.length > 0 && (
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
                        <>
                          <Grid.Col span={applyVat ? 6 : 12}>
                            <Box>
                              <Text size="sm" fw={500} c="dimmed" mb={4}>
                                Local Amount Total
                              </Text>
                              <Text size="lg" fw={600} c="#105476">
                                {formatMoneyAmountForUi(
                                  chargesSectionTotals.local_total,
                                )}
                              </Text>
                            </Box>
                          </Grid.Col>
                          {applyVat && (
                            <Grid.Col span={6}>
                              <Box>
                                <Text size="sm" fw={500} c="dimmed" mb={4}>
                                  VAT Total
                                </Text>
                                <Text size="lg" fw={600} c="#105476">
                                  {formatMoneyAmountForUi(
                                    chargesSectionTotals.vat_total,
                                  )}
                                </Text>
                              </Box>
                            </Grid.Col>
                          )}
                        </>
                      )}
                    </Grid>
                  </Box>
                )}
              </Box>
                </Tabs.Panel>

                {saveResponse && showTaxTab && (
                  <Tabs.Panel value="tax">
                    {taxBreakupLoading && (
                      <Stack align="center" py="xl">
                        <Loader size="md" color="#105476" />
                        <Text size="sm" c="dimmed">
                          {showGstTax
                            ? "Loading GST breakup..."
                            : "Loading VAT breakup..."}
                        </Text>
                      </Stack>
                    )}
                    {!taxBreakupLoading &&
                      !taxBreakup &&
                      chargesTabActive === "tax" &&
                      saveResponse?.id && (
                        <Text size="sm" c="dimmed" py="md">
                          {showGstTax
                            ? "No GST breakup data."
                            : "No VAT breakup data."}
                        </Text>
                      )}
                    {!taxBreakupLoading && taxBreakup && showGstTax && (
                      <ScrollArea mt="md">
                        <Table
                          withTableBorder
                          withColumnBorders
                          striped
                          highlightOnHover
                          style={{ minWidth: 520 }}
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
                            {(taxBreakup.sac_wise_totals ?? []).map(
                              (row, idx) => (
                                <Table.Tr key={idx}>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.sac_code ?? "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.charge_name ?? "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.rate != null
                                      ? `${row.rate}%`
                                      : row.rate_name ?? "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.total_amount != null ||
                                    row.amount_in_local != null
                                      ? formatCurrencyAmountForUi(
                                          Number(
                                            row.total_amount ??
                                              row.amount_in_local,
                                          ),
                                        )
                                      : "—"}
                                  </Table.Td>
                                </Table.Tr>
                              ),
                            )}
                          </Table.Tbody>
                          <Table.Tfoot>
                            <Table.Tr>
                              <Table.Td colSpan={3} />
                              <Table.Td
                                style={{
                                  fontSize: "13px",
                                  fontWeight: 600,
                                  color: "#105476",
                                }}
                              >
                                Total: {taxBreakup.total ?? "0.00"}
                              </Table.Td>
                            </Table.Tr>
                          </Table.Tfoot>
                        </Table>
                      </ScrollArea>
                    )}
                    {!taxBreakupLoading && taxBreakup && applyVat && (
                      <ScrollArea mt="md">
                        <Table
                          withTableBorder
                          withColumnBorders
                          striped
                          highlightOnHover
                          style={{ minWidth: 520 }}
                        >
                          <Table.Thead>
                            <Table.Tr>
                              <Table.Th
                                style={{ fontSize: "12px", fontWeight: 600 }}
                              >
                                Tax Name
                              </Table.Th>
                              <Table.Th
                                style={{ fontSize: "12px", fontWeight: 600 }}
                              >
                                Rate
                              </Table.Th>
                              <Table.Th
                                style={{ fontSize: "12px", fontWeight: 600 }}
                              >
                                Tax Amount
                              </Table.Th>
                            </Table.Tr>
                          </Table.Thead>
                          <Table.Tbody>
                            {(taxBreakup.percentage_wise_totals ?? []).map(
                              (row, idx) => (
                                <Table.Tr key={idx}>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.rate_name ?? "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {(() => {
                                      const rateVal = row.rate ?? row.tax_rate;
                                      const rateType = row.rate_type ?? "";
                                      if (rateVal == null || rateVal === "")
                                        return "—";
                                      const typeStr = String(rateType).trim();
                                      if (typeStr === "%" || typeStr === "％")
                                        return `${rateVal}%`;
                                      if (typeStr !== "")
                                        return `${rateVal}${typeStr}`;
                                      return String(rateVal);
                                    })()}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.taxable_total != null
                                      ? formatMoneyAmountForUi(
                                          Number(row.taxable_total),
                                        )
                                      : "—"}
                                  </Table.Td>
                                </Table.Tr>
                              ),
                            )}
                          </Table.Tbody>
                          <Table.Tfoot>
                            <Table.Tr>
                              <Table.Td colSpan={2} />
                              <Table.Td
                                style={{
                                  fontSize: "13px",
                                  fontWeight: 600,
                                  color: "#105476",
                                }}
                              >
                                Total:{" "}
                                {taxBreakup.total ??
                                  taxBreakup.vat_total ??
                                  "0.00"}
                              </Table.Td>
                            </Table.Tr>
                          </Table.Tfoot>
                        </Table>
                      </ScrollArea>
                    )}
                  </Tabs.Panel>
                )}
              </Tabs>
            </Grid.Col>
          </Grid>

          {/* Supporting Documents Modal */}
          <Modal
            opened={documentsModalOpened}
            onClose={closeDocumentsModal}
            title={
              canManageSupportingDocuments
                ? "Attach Supporting Documents"
                : "Supporting Documents"
            }
            size="xl"
            centered
            style={{ fontFamily: "Inter" }}
            styles={{ title: { fontWeight: 600, color: "#105476" } }}
          >
            <Stack gap="xs">
              {form.values.supporting_documents.map((doc, index) => {
                // Posted: existing docs are view-only; only brand-new rows are editable
                const isExistingDoc = doc.document_id != null;
                const canEditDocRow =
                  !isReadOnly ||
                  (canAttachDocumentsAfterPost && !isExistingDoc);

                return (
                  <Grid
                    key={index}
                    columns={12}
                    gutter="sm"
                    align="flex-end"
                    pb={form.errors[`charges_data.${index}.roe`] ? 18 : 0}
                  >
                    <Grid.Col span={5.5}>
                      <TextInput
                        label="Document Name"
                        placeholder="Enter document name"
                        value={doc.name}
                        disabled={!canEditDocRow}
                        onChange={(e) => {
                          if (!canEditDocRow) return;
                          const updatedDocs = [
                            ...form.values.supporting_documents,
                          ];
                          updatedDocs[index] = {
                            ...updatedDocs[index],
                            name: e.target.value,
                          };
                          form.setFieldValue(
                            "supporting_documents",
                            updatedDocs,
                          );
                        }}
                      />
                    </Grid.Col>
                    <Grid.Col span={5.5}>
                      <Box>
                        <Text size="sm" fw={500} mb={4}>
                          File
                        </Text>
                        <Dropzone
                          disabled={!canEditDocRow}
                          onDrop={(files: File[]) => {
                            if (!canEditDocRow) return;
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
                            const updatedDocs = [
                              ...form.values.supporting_documents,
                            ];
                            updatedDocs[index] = {
                              ...updatedDocs[index],
                              file,
                              document_url: undefined,
                            };
                            form.setFieldValue(
                              "supporting_documents",
                              updatedDocs,
                            );
                          }}
                          onReject={(files: any[]) => {
                            if (!canEditDocRow) return;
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
                              cursor: canEditDocRow ? "pointer" : "default",
                            }}
                          >
                            <Group gap="xs" style={{ flex: 1, minWidth: 0 }}>
                              {doc.document_url ? (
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
                                      if (!doc.document_url) return;
                                      downloadFile(
                                        doc.document_url,
                                        doc.original_document_name ||
                                          doc.name ||
                                          doc.file?.name ||
                                          "document",
                                      );
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.opacity = "0.8";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.opacity = "1";
                                    }}
                                  >
                                    {doc.original_document_name ||
                                      doc.name ||
                                      doc.file?.name ||
                                      "Preview / Download"}
                                  </Text>
                                </>
                              ) : doc.file ? (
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
                            {canEditDocRow &&
                              (doc.file || doc.document_url) && (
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
                                    const updatedDocs = [
                                      ...form.values.supporting_documents,
                                    ];
                                    updatedDocs[index] = {
                                      ...updatedDocs[index],
                                      file: null,
                                      document_url: undefined,
                                      document_id: undefined,
                                    };
                                    form.setFieldValue(
                                      "supporting_documents",
                                      updatedDocs,
                                    );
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
                    {canEditDocRow && (
                      <Grid.Col span={1}>
                        <Button
                          variant="light"
                          color="red"
                          onClick={() => {
                            if (fileErrors[index]) {
                              const newErrors = { ...fileErrors };
                              delete newErrors[index];
                              setFileErrors(newErrors);
                            }
                            if (form.values.supporting_documents.length === 1) {
                              form.setFieldValue("supporting_documents", [
                                { name: "", file: null },
                              ]);
                            } else {
                              const updatedDocs =
                                form.values.supporting_documents.filter(
                                  (_, i) => i !== index,
                                );
                              form.setFieldValue(
                                "supporting_documents",
                                updatedDocs,
                              );
                              const newErrors: { [key: number]: string } = {};
                              Object.keys(fileErrors).forEach((key) => {
                                const keyNum = parseInt(key);
                                if (keyNum < index) {
                                  newErrors[keyNum] = fileErrors[keyNum];
                                } else if (keyNum > index) {
                                  newErrors[keyNum - 1] = fileErrors[keyNum];
                                }
                              });
                              setFileErrors(newErrors);
                            }
                          }}
                        >
                          <IconTrash size={16} />
                        </Button>
                      </Grid.Col>
                    )}
                    <Grid.Col span={1} offset={11}>
                      {canManageSupportingDocuments &&
                        index ===
                          form.values.supporting_documents.length - 1 && (
                          <Button
                            variant="light"
                            color="#105476"
                            onClick={() => {
                              form.setFieldValue("supporting_documents", [
                                ...form.values.supporting_documents,
                                { name: "", file: null },
                              ]);
                            }}
                          >
                            <IconPlus size={16} />
                          </Button>
                        )}
                    </Grid.Col>
                  </Grid>
                );
              })}

              {canManageSupportingDocuments &&
                form.values.supporting_documents.length === 0 && (
                  <Button
                    variant="light"
                    color="#105476"
                    leftSection={<IconPlus size={16} />}
                    onClick={() => {
                      form.setFieldValue("supporting_documents", [
                        { name: "", file: null },
                      ]);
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

          <Group justify="flex-end" mt="lg" gap="sm">
            <Button
              variant="outline"
              size="sm"
              styles={{
                root: {
                  borderColor: "#105476",
                  color: "#666",
                  fontSize: "13px",
                  fontFamily: "Inter",
                },
              }}
              onClick={() => {
                if (
                  canManageSupportingDocuments &&
                  form.values.supporting_documents.length === 0
                ) {
                  form.setFieldValue("supporting_documents", [
                    { name: "", file: null },
                  ]);
                }
                const newErrors: { [key: number]: string } = {};
                form.values.supporting_documents.forEach((doc, idx) => {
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
              {canManageSupportingDocuments
                ? "Attach supporting document"
                : "View supporting document(s)"}
            </Button>

            {!isReadOnly && (
              <>
                <Button
                  type="submit"
                  color="#105476"
                  rightSection={<IconChevronRight size={16} />}
                  loading={isSubmitting}
                >
                  {saveResponse?.id != null
                    ? isReversal
                      ? "Update"
                      : "Update Supplier Invoice"
                    : isReversal
                      ? "Create Supplier Invoice Reverse"
                      : "Save Supplier Invoice"}
                </Button>
                {saveResponse?.id != null &&
                  canPostDocuments &&
                  statusUpper === "UNPOSTED" && (
                    <Button
                      type="button"
                      color="black"
                      loading={isSubmitting}
                      onClick={handlePost}
                    >
                      Post
                    </Button>
                  )}
              </>
            )}
            {canUpdatePostedInvoice && (
              <Button
                type="button"
                color="#105476"
                rightSection={<IconChevronRight size={16} />}
                loading={isSubmitting}
                onClick={handlePostedInvoiceUpdate}
              >
                Update Supplier Invoice
              </Button>
            )}
          </Group>
        </Box>
      </Stack>

      <Modal
        opened={previewOpen}
        onClose={handleClosePreview}
        title="PDF Preview"
        centered
        size="95%"
        overlayProps={{
          backgroundOpacity: 0.55,
          blur: 3,
        }}
        styles={{
          content: {
            minHeight: "90vh",
            maxWidth: "1200px",
          },
          body: {
            padding: 0,
            height: "100%",
          },
        }}
      >
        <Stack h="82vh">
          {pdfBlob ? (
            <>
              <iframe
                src={pdfBlob}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title="PDF Preview"
              />
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  onClick={handleClosePreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  onClick={handleDownloadPDF}
                  leftSection={<IconDownload size={16} />}
                  color="#105476"
                >
                  Download PDF
                </Button>
              </Group>
            </>
          ) : (
            <Center h="100%">
              <Stack align="center">
                <Loader size="lg" color="#105476" />
                <Text c="dimmed">Generating PDF preview...</Text>
              </Stack>
            </Center>
          )}
        </Stack>
      </Modal>
    </Box>
  );
}

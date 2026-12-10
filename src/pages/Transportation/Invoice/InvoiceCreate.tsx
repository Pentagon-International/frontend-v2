import {
  Badge,
  Box,
  Button,
  Checkbox,
  Grid,
  Group,
  Text,
  Stack,
  Loader,
  ScrollArea,
  Tabs,
  Table,
  Menu,
  ActionIcon,
  Modal,
  Center,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconPlus,
  IconTrash,
  IconDotsVertical,
  IconEye,
  IconDownload,
  IconListDetails,
  IconX,
} from "@tabler/icons-react";
import {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
  type CSSProperties,
} from "react";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { URL } from "../../../api/serverUrls";
import {
  SearchableSelect,
  Dropdown,
  ToastNotification,
  SingleDateInput,
} from "../../../components";
import { getAPICall } from "../../../service/getApiCall";
import { API_HEADER } from "../../../store/storeKeys";
import { navigateFinanceReturn } from "../../accounts/invoices/financeDocumentNavigation";
import { postAPICall } from "../../../service/postApiCall";
import { putAPICall } from "../../../service/putApiCall";
import { commonSearchAPI } from "../../../service/searchApi";
import { apiCallProtected } from "../../../api/axios";
import useAuthStore from "../../../store/authStore";
import EditPageHeadingRow from "../../../components/EditPageHeadingRow";
import { mergeEditPageAuditSources } from "../../../utils/editPageAuditInfo";
import {
  dedupedRequest,
  stableRequestKey,
} from "../../../utils/dedupedRequest";
import {
  isCustomerMasterCode,
  pickCustomerMasterCodeFromRecords,
  resolveCustomerMasterCode,
} from "../../../utils/customerSelection";
import type { HouseInvoiceBillToParty } from "../../../utils/houseInvoiceBillTo";
import {
  MAKER_CHECKER_DOCUMENT,
  useCanPostDocuments,
} from "../../../hooks/useCanPostDocuments";
import { useViewAllocationDocs } from "../../../hooks/useViewAllocationDocs";
import FormNumberInput from "../../../components/FormNumberInput";
import FormTextInput from "../../../components/FormTextInput";
import FormTextArea from "../../../components/FormTextArea";
import { parseNoOfUnitForPayload } from "../../../utils/houseCargoChargeableWeight";
import {
  findJobUnitOptionByCode,
  resolveAutoUnitForNewCharge,
} from "../../../utils/chargeCalculationTypeUnit";
import {
  acceptForeignExchangeRate,
  formatExchangeSellRate,
  ROE_DECIMAL_PLACES,
  ROE_REQUIRED_FIELD,
  roundRoeForPayload,
} from "../../../utils/exchangeRateRoe";
import {
  parseInvoiceMutationResponse,
  readIrnNoFromInvoiceData,
  type InvoiceMutationResponse,
} from "../../../utils/parseInvoiceMutationResponse";
import {
  getApiResponseMessage,
  getServerErrorMessage,
  isApiRequiresConfirmationResponse,
} from "../../../utils/apiErrorMessage";
import {
  isIndianOutstandingBranch,
  isIndianUserCountry,
  isVietnameseUserCountry,
} from "../../../utils/userNumberFormat";
import {
  bindMoneyWholeNumberMode,
  clampMoneyAmount,
  clampMoneyAmountBound,
  formatMoneyAmountForUi,
  getAmountDecimalScale,
  isMoneyWholeNumberMode,
  isVietnamBranchFromUser,
} from "../../../utils/nonDecimalMoneyAmount";
import {
  getHousingChargeArray,
  resolveAgentInvoiceCollectCharges,
} from "../../../utils/collectAgentInvoiceCharges";
import { findJobCreateDropdownRow } from "../../../utils/jobCreateDropdown";

// Fetch functions

type GstRatesBySacResponse = {
  igst?: number | string | null;
  cgst?: number | string | null;
  sgst?: number | string | null;
  IGST?: number | string | null;
  CGST?: number | string | null;
  SGST?: number | string | null;
  igst_percent?: number | string | null;
  cgst_percent?: number | string | null;
  sgst_percent?: number | string | null;
  vat_percent?: number | string | null;
  vat?: boolean;
  same_state?: boolean;
};

type GstRates = {
  igst: number | null;
  cgst: number | null;
  sgst: number | null;
  same_state: boolean;
};

type VatRates = {
  vat_percent: number | null;
};

const GST_RATES_CACHE_TTL_MS = 5 * 60 * 1000;
const PARTY_LOOKUP_CACHE_TTL_MS = 30 * 1000;

const cachedSearch = (endpoint: string, query: string) =>
  dedupedRequest(
    `party-search:${endpoint}:${query}`,
    () => commonSearchAPI({ endpoint, query }),
    PARTY_LOOKUP_CACHE_TTL_MS,
  );

const fetchGstRatesByStateSac = async (
  payload:
    | { state_id: number; sac_code: string }
    | { sac_code: string; agent: true }
    | { vat: true; charge_id: number; service_id: number },
) => {
  return dedupedRequest(
    stableRequestKey("gst-rates-by-state-sac", payload),
    () => postAPICall("invoice/gst-rates-by-state-sac/", payload, API_HEADER),
    GST_RATES_CACHE_TTL_MS,
  );
};

const parseVatRatesPayload = (res: unknown): VatRates | null => {
  const resObj = res as {
    data?: { data?: GstRatesBySacResponse; [k: string]: unknown };
    [k: string]: unknown;
  };
  const payload = resObj?.data?.data ?? resObj?.data ?? res;
  const data = payload as GstRatesBySacResponse | null | undefined;
  const vatRaw = data?.vat_percent;
  if (vatRaw == null || vatRaw === "") return { vat_percent: null };
  const parsed = Number(vatRaw);
  return { vat_percent: Number.isFinite(parsed) ? parsed : null };
};

/** Normalize API same_state (boolean or string "true"/"false") to a real boolean. */
function normalizeGstSameState(
  rawSame: boolean | string | null | undefined,
  rates?: { igst: number | null; cgst: number | null; sgst: number | null },
): boolean {
  if (rawSame === true || rawSame === "true" || rawSame === "True") return true;
  if (rawSame === false || rawSame === "false" || rawSame === "False")
    return false;
  if (rawSame != null) return Boolean(rawSame);
  // Infer when flag missing (InvoiceReverse parity).
  if (rates) {
    if ((rates.cgst ?? 0) > 0 || (rates.sgst ?? 0) > 0) return true;
    if ((rates.igst ?? 0) > 0) return false;
  }
  return false;
}

const parseGstRatesPayload = (res: unknown): GstRates | null => {
  const resObj = res as {
    data?: { data?: GstRatesBySacResponse; [k: string]: unknown };
    [k: string]: unknown;
  };
  const payload = resObj?.data?.data ?? resObj?.data ?? res;
  const data = payload as GstRatesBySacResponse | null | undefined;
  if (!data || typeof data !== "object") return null;
  const igstRaw = data?.igst_percent;
  const cgstRaw = data?.cgst_percent;
  const sgstRaw = data?.sgst_percent;
  const igst = igstRaw == null || igstRaw === "" ? null : Number(igstRaw);
  const cgst = cgstRaw == null || cgstRaw === "" ? null : Number(cgstRaw);
  const sgst = sgstRaw == null || sgstRaw === "" ? null : Number(sgstRaw);
  return {
    igst: Number.isFinite(igst as number) ? igst : null,
    cgst: Number.isFinite(cgst as number) ? cgst : null,
    sgst: Number.isFinite(sgst as number) ? sgst : null,
    same_state: normalizeGstSameState(
      data?.same_state as boolean | string | undefined,
      { igst, cgst, sgst },
    ),
  };
};

/** Build GST rates from charge payload/response fields (edit/view already has rates). */
function gstRatesFromCharge(charge: {
  igst_rate?: number | null;
  cgst_rate?: number | null;
  sgst_rate?: number | null;
  is_tax_row?: boolean;
}): GstRates | null {
  if (charge.is_tax_row === true) return null;
  const igst =
    charge.igst_rate == null || !Number.isFinite(Number(charge.igst_rate))
      ? null
      : Number(charge.igst_rate);
  const cgst =
    charge.cgst_rate == null || !Number.isFinite(Number(charge.cgst_rate))
      ? null
      : Number(charge.cgst_rate);
  const sgst =
    charge.sgst_rate == null || !Number.isFinite(Number(charge.sgst_rate))
      ? null
      : Number(charge.sgst_rate);
  if (igst == null && cgst == null && sgst == null) return null;
  let same_state = false;
  if ((cgst ?? 0) > 0 || (sgst ?? 0) > 0) same_state = true;
  else if ((igst ?? 0) > 0) same_state = false;
  return { igst, cgst, sgst, same_state };
}

function resolveGstRateForChargeDisplay(
  fetched: GstRates | null | undefined,
  charge: {
    igst_rate?: number | null;
    cgst_rate?: number | null;
    sgst_rate?: number | null;
    is_tax_row?: boolean;
  },
  key: "igst" | "cgst" | "sgst",
): number | null {
  const fromFetched = fetched?.[key];
  if (fromFetched != null && Number.isFinite(Number(fromFetched))) {
    return Number(fromFetched);
  }
  const fromCharge = gstRatesFromCharge(charge)?.[key];
  if (fromCharge != null && Number.isFinite(Number(fromCharge))) {
    return Number(fromCharge);
  }
  return null;
}

function clampAmount(value: number | null | undefined): number | null {
  return clampMoneyAmountBound(value);
}

function isVndCurrency(code: string | null | undefined): boolean {
  return (code ?? "").trim().toUpperCase() === "VND";
}

function isUsdCurrency(code: string | null | undefined): boolean {
  return (code ?? "").trim().toUpperCase() === "USD";
}

/** VAT amount rounding follows billing currency: VND → whole numbers; foreign → 2 dp. */
function clampVatAmount(
  value: number | null | undefined,
  billingCurrency: string | null | undefined,
): number | null {
  return clampMoneyAmount(value, isVndCurrency(billingCurrency));
}

function getVatAmountDecimalScale(
  billingCurrency: string | null | undefined,
): 0 | 2 {
  return getAmountDecimalScale(isVndCurrency(billingCurrency));
}

function resolveVatTaxBase(
  charge: {
    currency?: string | null;
    amount?: number | null;
    amount_in_local?: number | null;
    header_amount?: number | null;
  },
  billingCurrency?: string | null | undefined,
): number | null | undefined {
  if (isVndCurrency(billingCurrency)) {
    const base =
      charge.header_amount ?? charge.amount_in_local ?? charge.amount ?? null;
    if (base == null) return null;
    return clampLocalAmount(base);
  }

  if (isUsdCurrency(charge.currency)) {
    return (
      charge.header_amount ?? charge.amount ?? charge.amount_in_local ?? null
    );
  }

  if (isMoneyWholeNumberMode() && isVndCurrency(charge.currency)) {
    const base =
      charge.amount_in_local ?? charge.header_amount ?? charge.amount ?? null;
    if (base == null) return null;
    return clampLocalAmount(base);
  }

  return (
    charge.amount_in_local ?? charge.header_amount ?? charge.amount ?? null
  );
}

/** Per-unit / currency amount: VND (Vietnam) → whole numbers; else 2 dp (e.g. USD). */
function clampCurrencyAmount(
  value: number | null | undefined,
  currency?: string | null,
): number | null {
  return clampMoneyAmount(
    value,
    Boolean(currency) && isMoneyWholeNumberMode() && isVndCurrency(currency),
  );
}

/** Input decimal scale for charge currency amount / per-unit. */
function getCurrencyAmountDecimalScale(currency?: string | null): 0 | 2 {
  return getAmountDecimalScale(
    Boolean(currency) && isMoneyWholeNumberMode() && isVndCurrency(currency),
  );
}

/** Local amount: whole numbers for Vietnam branches. */
function clampLocalAmount(value: number | null | undefined): number | null {
  return clampMoneyAmountBound(value);
}

/** Billing/header amount: whole numbers only when Vietnam + billing currency is VND. */
function clampHeaderAmount(
  value: number | null | undefined,
  billingCurrency: string | null | undefined,
): number | null {
  return clampMoneyAmount(
    value,
    isMoneyWholeNumberMode() && isVndCurrency(billingCurrency),
  );
}

const calcTaxAmountFromRate = (
  base: number | null | undefined,
  rate: number | null | undefined,
  billingCurrency?: string | null,
): number => {
  if (base == null || rate == null || rate <= 0) return 0;
  const raw = base * (rate / 100);
  if (billingCurrency != null && billingCurrency !== "") {
    return clampVatAmount(raw, billingCurrency) ?? 0;
  }
  return clampAmount(raw) ?? 0;
};

const resolveVatTaxRate = (
  _breakup: InvoiceTaxBreakup | null,
  _chargeId: number | null | undefined,
  chargeTaxRate: number | string | null | undefined,
): number => {
  // Per-row only: empty/null or 0 means no VAT for that charge.
  // Never inherit another row's rate via shared charge_id.
  if (chargeTaxRate == null || chargeTaxRate === "") return 0;
  const parsed = Number(chargeTaxRate);
  return Number.isFinite(parsed) ? parsed : 0;
};

function computeChargeVatAmount(
  charge: {
    currency?: string | null;
    amount?: number | null;
    amount_in_local?: number | null;
    header_amount?: number | null;
    tax_rate?: number | string | null;
    charge_id?: number | null;
    is_tax_row?: boolean;
  },
  billingCurrency?: string | null | undefined,
): number {
  if (charge.is_tax_row === true) return 0;
  const rate = resolveVatTaxRate(null, charge.charge_id, charge.tax_rate);
  const taxBase = resolveVatTaxBase(charge, billingCurrency);
  if (rate <= 0 || taxBase == null || taxBase <= 0) return 0;
  return calcTaxAmountFromRate(taxBase, rate, billingCurrency);
}

/** Live VAT total from each charge's own rate × local/header amount. */
const calcVatTotalFromCharges = (
  charges: Array<{
    dr_cr?: string | null;
    Dr_Cr?: string | null;
    currency?: string | null;
    amount?: number | null;
    amount_in_local?: number | null;
    header_amount?: number | null;
    tax_rate?: number | string | null;
    is_tax_row?: boolean;
    charge_id?: number | null;
  }>,
  billingCurrency?: string | null,
  netDirection: TotalsNetDirection = "crMinusDr",
): number => {
  let cr = 0;
  let dr = 0;
  for (const charge of charges) {
    if (charge.is_tax_row === true) continue;
    const rate = resolveVatTaxRate(null, charge.charge_id, charge.tax_rate);
    const taxBase = resolveVatTaxBase(charge, billingCurrency);
    const amount = calcTaxAmountFromRate(taxBase, rate, billingCurrency);
    if (resolveChargeDrCr(charge) === "Dr") dr += amount;
    else cr += amount;
  }
  return (
    clampVatAmount(netDrCrAmount(cr, dr, netDirection), billingCurrency) ?? 0
  );
};

const fetchCurrencyMaster = async () => {
  try {
    const response = await getAPICall(`${URL.currencyMaster}`, API_HEADER);
    return response;
  } catch (error) {
    console.error("Error fetching currency master:", error);
    return [];
  }
};

const ROE_CANNOT_BE_ONE_FIELD = "ROE can't be 1";
const ROE_CANNOT_BE_ONE_TOAST =
  "ROE cannot be 1 when currency differs from local currency";

const validateRoeForCurrency = (
  currencyCode: string | null | undefined,
  roe: number | null | undefined,
  branchCurrency: string | null | undefined,
  forField = false,
  options?: {
    currencyId?: string | null;
    branchCurrencyId?: string | null;
  },
): string | null => {
  if (roe === null || roe === undefined) return "ROE is required";

  const roeNum = Number(roe);
  if (!Number.isFinite(roeNum)) return "ROE is required";

  const branchCurrencyId = options?.branchCurrencyId ?? "";
  const base = branchCurrency?.trim().toUpperCase() ?? "";
  const code = currencyCode?.trim().toUpperCase() ?? "";
  const currencyId = options?.currencyId ?? "";
  const hasBranchCurrency = Boolean(base || branchCurrencyId);
  const hasChargeCurrency = Boolean(code || currencyId);
  if (!hasBranchCurrency || !hasChargeCurrency) return null;

  const isBase = isChargeBranchCurrency(
    code,
    currencyId,
    branchCurrency ?? "",
    branchCurrencyId,
  );

  if (isBase && roeNum !== 1) {
    return "ROE must be 1 when currency matches branch currency";
  }
  if (!isBase && roeNum === 1) {
    return forField ? ROE_CANNOT_BE_ONE_FIELD : ROE_CANNOT_BE_ONE_TOAST;
  }
  return null;
};

const isChargeBranchCurrency = (
  currencyCode: string,
  currencyId: string,
  branchCurrency: string,
  branchCurrencyId: string,
): boolean => {
  const base = branchCurrency?.trim().toUpperCase() ?? "";
  const code = currencyCode?.trim().toUpperCase() ?? "";
  if (base && code && code === base) return true;
  if (
    branchCurrencyId &&
    currencyId &&
    String(currencyId) === String(branchCurrencyId)
  ) {
    return true;
  }
  return false;
};

const lookupInvoiceCurrencyCodeById = (
  currencyId: string,
  currencyData: { id?: number; code?: string; currency_code?: string }[],
): string => {
  if (!currencyId) return "";
  const row = currencyData.find((c) => String(c.id) === currencyId);
  return (row?.code || row?.currency_code || "")
    .toString()
    .trim()
    .toUpperCase();
};

const resolveChargeCurrencyCode = (
  charge: { currency?: string; currency_id?: string },
  currencyData: { id?: number; code?: string; currency_code?: string }[],
): string => {
  const currencyId = charge.currency_id
    ? String(charge.currency_id).trim()
    : "";
  const fromField = charge.currency?.trim().toUpperCase() ?? "";
  // Numeric "currency" values are currency ids (e.g. API `currency: 68`), not codes.
  if (fromField && /^\d+$/.test(fromField)) {
    const fromNumeric =
      lookupInvoiceCurrencyCodeById(fromField, currencyData) ||
      lookupInvoiceCurrencyCodeById(currencyId, currencyData);
    if (fromNumeric) return fromNumeric;
  }
  if (fromField && currencyId && fromField === currencyId.toUpperCase()) {
    const fromId = lookupInvoiceCurrencyCodeById(currencyId, currencyData);
    if (fromId) return fromId;
  }
  if (fromField && !/^\d+$/.test(fromField)) return fromField;
  if (currencyId) {
    return lookupInvoiceCurrencyCodeById(currencyId, currencyData);
  }
  return "";
};

const fetchExchangeRateMaster = async (
  countryCode: string,
  currencyCode: string,
): Promise<number | null> => {
  const response = await getAPICall(
    `${URL.exchangeRateMaster}?country_code=${encodeURIComponent(countryCode)}&currency_code=${encodeURIComponent(currencyCode)}`,
    API_HEADER,
  );
  const res = response as {
    data?:
      | { sell_rate?: string | number; data?: { sell_rate?: string | number } }
      | { sell_rate?: string | number };
    sell_rate?: string | number;
  };
  const body = (res?.data ?? res) as {
    sell_rate?: string | number;
    data?: { sell_rate?: string | number };
  };
  const sellRate = body?.data?.sell_rate ?? body?.sell_rate;
  if (sellRate == null || sellRate === "") return null;
  return formatExchangeSellRate(sellRate);
};

const fetchStateMaster = async () => {
  try {
    const response = await getAPICall(`${URL.state}`, API_HEADER);
    return (response as any)?.data || response || [];
  } catch (error) {
    console.error("Error fetching state master:", error);
    return [];
  }
};

// Daybook: POST with { filters: { document_type } }, response.data has id and name
const fetchDaybook = async (documentType: "INV" | "CRN" = "INV") => {
  try {
    const payload = { filters: { document_type: documentType } };
    const response = await postAPICall(URL.daybook, payload, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? [];
  } catch (error) {
    console.error("Error fetching daybook:", error);
    return [];
  }
};

// Fetch charge master
const fetchChargeMaster = async () => {
  try {
    const payload = {
      filters: {},
    };
    const response = await postAPICall(
      URL.chargeMasterFilter,
      payload,
      API_HEADER,
    );
    return (response as any)?.data || [];
  } catch (error) {
    console.error("Error fetching charge master:", error);
    return [];
  }
};

// Fetch unit master

// Fetch effective SAC (tax code) for charge + service: POST body { items: [{ charge_id, service_id }], agent?: true }
const fetchGetEffectiveSac = async (
  items: { charge_id: number; service_id: number }[],
  options?: { agent?: boolean },
) => {
  try {
    const body: {
      items: { charge_id: number; service_id: number }[];
      agent?: boolean;
    } = { items };
    if (options?.agent) body.agent = true;
    const response = await postAPICall(
      URL.gstChargeMappingGetEffectiveSac,
      body,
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

const parseNumericServiceId = (raw: unknown): number | null => {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
};

const serviceIdFromJobCreateRow = (
  match: Record<string, unknown> | undefined,
): number | null => {
  if (!match) return null;
  return parseNumericServiceId(
    match.service_id ??
      match.serviceId ??
      (match.job as { service_id?: unknown } | undefined)?.service_id,
  );
};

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

/** check-sez-status for Bill To + address.
 * Returns party credit_day / credit_amount for due-date auto-fill (all invoice flows).
 * `sez` is applied for India/Vietnam customer invoices only (tax not applicable).
 * India may pass document_date for SEZ validity; Vietnam and other flows omit it.
 */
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
    if (
      payload.service_id != null &&
      Number.isFinite(Number(payload.service_id))
    ) {
      body.service_id = Number(payload.service_id);
    }
    if (
      payload.branch_id != null &&
      Number.isFinite(Number(payload.branch_id))
    ) {
      body.branch_id = Number(payload.branch_id);
    }
    if (
      payload.country_id != null &&
      Number.isFinite(Number(payload.country_id))
    ) {
      body.country_id = Number(payload.country_id);
    }
    const response = await dedupedRequest(
      stableRequestKey("check-sez-status", body),
      () => postAPICall(URL.checkSezStatus, body, API_HEADER),
      PARTY_LOOKUP_CACHE_TTL_MS,
    );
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

/** YYYY-MM-DD for check-sez-status (not invoice DD-MM-YYYY). */
function formatDateYYYYMMDD(date: Date | null | undefined): string {
  if (date == null) return "";
  const d = date instanceof Date ? date : parseInvoiceDate(date);
  if (!d) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${year}-${month}-${day}`;
}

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

type InvoiceTaxBreakup = {
  vat?: boolean;
  charges?: Array<{
    charge_id?: number;
    charge_name?: string;
    sac_code?: string;
    rate_name?: string;
    rate?: number;
    rate_type?: string;
    amount?: number;
    tax_rate?: number;
    taxable_total?: number;
    amount_in_local?: number;
    vat_charge_id?: number;
    vat_charge_code?: string;
    Dr_Cr?: string;
  }>;
  sac_wise_totals?: Array<{
    sac_code?: string;
    charge_name?: string;
    total_amount?: number;
    charge_names?: string[];
    charge_count?: number;
    charge_id?: number;
    rate?: number;
    rate_type?: string;
    Dr_Cr?: string;
  }>;
  percentage_wise_totals?: Array<{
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
    total_amount?: number;
    amount_in_local?: number;
    source_charge_names?: string[];
    source_charge_count?: number;
    Dr_Cr?: string;
  }>;
  cgst_total?: string;
  sgst_total?: string;
  igst_total?: string;
  vat_total?: string;
  total?: string;
  Dr_Cr?: string;
  cgst_Dr_Cr?: string;
  sgst_Dr_Cr?: string;
  igst_Dr_Cr?: string;
};

// Fetch GST/VAT breakup: POST { invoice_id, vat?: true }
const fetchInvoiceCalculateGstBreakup = async (payload: {
  invoice_id: number;
  vat?: boolean;
}) => {
  try {
    const response = await postAPICall(
      URL.invoiceCalculateGstBreakup,
      payload,
      API_HEADER,
    );
    const raw = response as {
      data?: InvoiceTaxBreakup;
      [k: string]: unknown;
    };
    return (raw?.data ?? response) as InvoiceTaxBreakup;
  } catch (error) {
    console.error("Error fetching calculate-gst-breakup:", error);
    throw error;
  }
};

type ChargeItem = {
  id?: number | null; // primary key from API when editing existing charge
  charge_id: number | null; // id from charge master (value when selecting charge)
  charge_code?: string; // e.g. ISC / IGST (from API)
  charge_master_name?: string; // charge master label for dropdown display only
  charge_name: string; // editable display label sent as charge_name in payload
  shipment_id?: string; // per-charge shipment id (when from job level, from corresponding HAWB)
  shipper_id?: string; // per-charge shipper id/code (from corresponding HAWB)
  unit_code: string;
  unit_id?: string; // from house / dropdown value when using id
  no_of_unit: number | null;
  currency: string;
  currency_id?: string; // from house / dropdown value when using id
  billing_currency?: string | null;
  roe: number | null;
  amount_per_unit: number | null;
  amount: number | null; // Internal naming: currency_amount (amount in currency)
  header_amount: number | null;
  amount_in_local: number | null; // Auto-calculated as: amount * roe
  tax_code: string; // sac_code from get-effective-sac / payload
  dr_cr: "Cr" | "Dr"; // Dr/Cr for charge row, default "Cr"
  is_tax_row?: boolean; // appended tax row during POST; don't fetch/calc GST for this row
  igst_rate?: number | null;
  cgst_rate?: number | null;
  sgst_rate?: number | null;
  /** Saved GST amounts from API (local/INR). Edit/view display uses these as-is. */
  igst?: number | null;
  cgst?: number | null;
  sgst?: number | null;
  tax_rate?: number | null;
  tax_amount?: number | null;
};

type InvoiceFormData = {
  bill_to: string;
  address: string;
  state: string;
  gstn: string;
  shipment_no: string;
  daybook_id: string; // stored as string for dropdown, sent as number in payload
  document_date: Date | null;
  due_date: Date | null;
  currency: string;
  roe: number | null;
  narration: string;
  irn_no: string;
  fapiao_no: string;
  charges: ChargeItem[];
};

function resolveMasterChargeIdForPayload(
  chargeId: number | null | undefined,
): number | null {
  if (chargeId == null) return null;
  const parsed = Number(chargeId);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveSelectedMasterChargeId(value: string | null): number | null {
  if (!value || String(value).startsWith("temp_")) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveMasterChargeNameFromSelection(
  selectedData?: { label?: string } | null,
  originalData?: Record<string, unknown> | null,
): string {
  if (selectedData?.label) return selectedData.label;
  if (originalData?.charge_name != null) {
    return String(originalData.charge_name);
  }
  return "";
}

// Invoice API payloads: document/due dates always sent as DD-MM-YYYY.
/** YYYY-MM-DD for invoice create/update API payloads (local calendar day) */
function formatDateDDMMYYYY(date: Date | null | undefined): string {
  if (date == null) return "";
  const d = date instanceof Date ? date : parseInvoiceDate(date);
  if (!d) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${year}-${month}-${day}`;
}

/** Parse document/due date from API or form (DD-MM-YYYY or YYYY-MM-DD) to local Date. */
function parseInvoiceDate(
  value: Date | string | null | undefined,
): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const p = trimmed.split("-");
  if (p.length === 3) {
    const a = String(p[0] ?? "").trim();
    const b = String(p[1] ?? "").trim();
    const c = String(p[2] ?? "").trim();
    if (c.includes("T") || c.includes(":")) {
      const d = new Date(trimmed);
      return isNaN(d.getTime()) ? null : d;
    }
    let y: number;
    let m: number;
    let d: number;
    if (a.length === 4) {
      y = parseInt(a, 10);
      m = parseInt(b, 10) - 1;
      d = parseInt(c, 10);
    } else {
      d = parseInt(a, 10);
      m = parseInt(b, 10) - 1;
      y = parseInt(c, 10);
    }
    if (Number.isFinite(d) && Number.isFinite(m) && Number.isFinite(y)) {
      const date = new Date(y, m, d);
      if (!isNaN(date.getTime())) return date;
    }
  }

  const slash = trimmed.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (slash) {
    const day = Number(slash[1]);
    const month = Number(slash[2]);
    const year = Number(slash[3]);
    const date = new Date(year, month - 1, day);
    return isNaN(date.getTime()) ? null : date;
  }

  const native = new Date(trimmed);
  return isNaN(native.getTime()) ? null : native;
}

/** Prefer first non-empty string from nested party/job records (ocean housings vary by field names). */
function pickFirstTrimmedCode(
  records: Array<Record<string, unknown> | null | undefined>,
  keys: string[],
): string {
  for (const rec of records) {
    if (!rec) continue;
    for (const key of keys) {
      const raw = rec[key];
      if (raw == null || raw === "") continue;
      const s = String(raw).trim();
      if (s !== "") return s;
    }
  }
  return "";
}

type DrCrChargeLike = {
  dr_cr?: string | null;
  Dr_Cr?: string | null;
  amount?: number | null;
  header_amount?: number | null;
  amount_in_header?: number | null;
  amount_in_local?: number | null;
  is_tax_row?: boolean;
  charge_code?: string | null;
  charge_name?: string | null;
};

/** Invoice nets Cr − Dr. Credit note (and invoice reversal) nets Dr − Cr. */
type TotalsNetDirection = "crMinusDr" | "drMinusCr";

function netDrCrAmount(
  cr: number,
  dr: number,
  netDirection: TotalsNetDirection = "crMinusDr",
): number {
  return netDirection === "drMinusCr" ? dr - cr : cr - dr;
}

function resolveChargeDrCr(
  charge: Pick<DrCrChargeLike, "dr_cr" | "Dr_Cr">,
  fallback: "Dr" | "Cr" = "Cr",
): "Cr" | "Dr" {
  const raw = charge.dr_cr ?? charge.Dr_Cr;
  if (raw == null || String(raw).trim() === "") return fallback;
  return String(raw).trim().toLowerCase() === "dr" ? "Dr" : "Cr";
}

function isInvoiceTaxChargeRow(charge: {
  is_tax_row?: boolean;
  charge_code?: string | null;
  charge_name?: string | null;
}): boolean {
  if (charge.is_tax_row === true) return true;
  const code = String(charge.charge_code ?? "")
    .trim()
    .toUpperCase();
  const name = String(charge.charge_name ?? "")
    .trim()
    .toUpperCase();
  return (
    code === "IGST" ||
    code === "CGST" ||
    code === "SGST" ||
    code === "VAT" ||
    name === "IGST" ||
    name === "CGST" ||
    name === "SGST" ||
    name === "VAT"
  );
}

function resolveChargeHeaderAmount(charge: DrCrChargeLike): number {
  const val = charge.header_amount ?? charge.amount_in_header ?? 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function resolveChargeCurrencyAmount(charge: DrCrChargeLike): number {
  const n = Number(charge.amount ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function resolveChargeLocalAmount(charge: DrCrChargeLike): number {
  const n = Number(charge.amount_in_local ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Net totals: invoice is Cr − Dr; credit note is Dr − Cr (invoice reversal). */
function calcChargeTotalsByDrCr(
  charges: DrCrChargeLike[],
  options?: {
    includeTaxRows?: boolean;
    billingCurrency?: string | null;
    netDirection?: TotalsNetDirection;
  },
): {
  crAmountTotal: number;
  drAmountTotal: number;
  crHeaderTotal: number;
  drHeaderTotal: number;
  crLocalTotal: number;
  drLocalTotal: number;
  amount_total: number;
  header_total: number;
  local_total: number;
  total: number;
} {
  const includeTaxRows = options?.includeTaxRows ?? false;
  const billingCurrency = options?.billingCurrency;
  const netDirection = options?.netDirection ?? "crMinusDr";
  let crAmount = 0;
  let drAmount = 0;
  let crHeader = 0;
  let drHeader = 0;
  let crLocal = 0;
  let drLocal = 0;

  for (const charge of charges) {
    if (!includeTaxRows && charge.is_tax_row === true) continue;

    const amountAmt = resolveChargeCurrencyAmount(charge);
    const headerAmt = resolveChargeHeaderAmount(charge);
    const localAmt = resolveChargeLocalAmount(charge);
    if (resolveChargeDrCr(charge) === "Dr") {
      drAmount += amountAmt;
      drHeader += headerAmt;
      drLocal += localAmt;
    } else {
      crAmount += amountAmt;
      crHeader += headerAmt;
      crLocal += localAmt;
    }
  }

  const invertNet = options?.invertNet === true;
  const crAmountTotal = clampCurrencyAmount(crAmount) ?? 0;
  const drAmountTotal = clampCurrencyAmount(drAmount) ?? 0;
  const crHeaderTotal = clampHeaderAmount(crHeader, billingCurrency) ?? 0;
  const drHeaderTotal = clampHeaderAmount(drHeader, billingCurrency) ?? 0;
  const crLocalTotal = clampLocalAmount(crLocal) ?? 0;
  const drLocalTotal = clampLocalAmount(drLocal) ?? 0;
  const amount_total =
    clampCurrencyAmount(netDrCrAmount(crAmount, drAmount, netDirection)) ?? 0;
  const header_total =
    clampHeaderAmount(
      netDrCrAmount(crHeader, drHeader, netDirection),
      billingCurrency,
    ) ?? 0;
  const local_total =
    clampLocalAmount(netDrCrAmount(crLocal, drLocal, netDirection)) ?? 0;

  return {
    crAmountTotal,
    drAmountTotal,
    crHeaderTotal,
    drHeaderTotal,
    crLocalTotal,
    drLocalTotal,
    amount_total,
    header_total,
    local_total,
    total: amount_total,
  };
}

/** Taxable local base for GST display/totals (prefer amount_in_local, else amount × roe). */
function resolveChargeLocalAmountForGst(charge: {
  amount_in_local?: number | null;
  amount?: number | null;
  roe?: number | null;
}): number | null {
  const local = charge.amount_in_local;
  if (local != null && Number.isFinite(Number(local))) {
    return Number(local);
  }
  const amount = charge.amount;
  const roe = charge.roe;
  if (amount != null && roe != null && Number(amount) > 0 && Number(roe) > 0) {
    return clampAmount(Number(amount) * Number(roe));
  }
  return null;
}

/** Parse saved GST amount fields from API (igst/cgst/sgst). */
function parseSavedGstAmount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : parseFloat(String(value));
  if (!Number.isFinite(n)) return null;
  return clampAmount(n);
}

/**
 * GST column amount for a charge row.
 * - Create / new rows: always INR from local amount × rate (billing currency irrelevant).
 * - Edit/view/posted: show saved API igst/cgst/sgst as-is (no recalculation).
 */
function resolveGstAmountForChargeDisplay(
  charge: {
    id?: number | null;
    is_tax_row?: boolean;
    charge_code?: string | null;
    amount_in_local?: number | null;
    amount?: number | null;
    roe?: number | null;
    igst_rate?: number | null;
    cgst_rate?: number | null;
    sgst_rate?: number | null;
    igst?: number | null;
    cgst?: number | null;
    sgst?: number | null;
  },
  fetchedRates: GstRates | null | undefined,
  key: "igst" | "cgst" | "sgst",
  preferSaved: boolean,
): number | null {
  const code = String(charge.charge_code ?? "")
    .trim()
    .toUpperCase();
  if (
    charge.is_tax_row === true ||
    code === "IGST" ||
    code === "CGST" ||
    code === "SGST" ||
    code === "VAT"
  ) {
    return null;
  }

  if (preferSaved && charge.id != null) {
    return parseSavedGstAmount(charge[key]);
  }

  const rate = resolveGstRateForChargeDisplay(fetchedRates, charge, key);
  if (rate == null) return null;
  const localAmount = resolveChargeLocalAmountForGst(charge);
  if (localAmount == null) return null;
  return clampAmount((localAmount * rate) / 100);
}

function formatGstAmountForChargeCell(amount: number | null): string {
  return amount != null ? String(amount) : "";
}

/** Net GST totals: invoice is Cr − Dr; credit note is Dr − Cr. */
function calcGstTotalsByDrCr(
  charges: Array<{
    id?: number | null;
    dr_cr?: string | null;
    Dr_Cr?: string | null;
    amount_in_local?: number | null;
    amount?: number | null;
    roe?: number | null;
    is_tax_row?: boolean;
    igst?: number | null;
    cgst?: number | null;
    sgst?: number | null;
  }>,
  gstRatesByChargeIndex: Record<
    number,
    { igst: number | null; cgst: number | null; sgst: number | null } | null
  >,
  netDirection: TotalsNetDirection = "crMinusDr",
  preferSavedAmounts = false,
): { igst_total: number; cgst_total: number; sgst_total: number } {
  let crIgst = 0;
  let drIgst = 0;
  let crCgst = 0;
  let drCgst = 0;
  let crSgst = 0;
  let drSgst = 0;

  charges.forEach((charge, idx) => {
    if (charge.is_tax_row === true) return;

    const isDr = resolveChargeDrCr(charge) === "Dr";
    const addAmount = (
      amount: number,
      addCr: (n: number) => void,
      addDr: (n: number) => void,
    ) => {
      if (isDr) addDr(amount);
      else addCr(amount);
    };

    if (preferSavedAmounts && charge.id != null) {
      const applySaved = (
        raw: number | null | undefined,
        addCr: (n: number) => void,
        addDr: (n: number) => void,
      ) => {
        const amount = parseSavedGstAmount(raw);
        if (amount == null) return;
        addAmount(amount, addCr, addDr);
      };
      applySaved(charge.igst, (n) => {
        crIgst += n;
      }, (n) => {
        drIgst += n;
      });
      applySaved(charge.cgst, (n) => {
        crCgst += n;
      }, (n) => {
        drCgst += n;
      });
      applySaved(charge.sgst, (n) => {
        crSgst += n;
      }, (n) => {
        drSgst += n;
      });
      return;
    }

    const localAmount = resolveChargeLocalAmountForGst(charge);
    if (localAmount == null) return;
    const rates = gstRatesByChargeIndex[idx];
    if (!rates) return;

    const applyTax = (
      rate: number | null | undefined,
      addCr: (n: number) => void,
      addDr: (n: number) => void,
    ) => {
      if (rate == null) return;
      const amount = clampAmount((localAmount * rate) / 100) ?? 0;
      addAmount(amount, addCr, addDr);
    };

    applyTax(
      rates.igst,
      (n) => {
        crIgst += n;
      },
      (n) => {
        drIgst += n;
      },
    );
    applyTax(
      rates.cgst,
      (n) => {
        crCgst += n;
      },
      (n) => {
        drCgst += n;
      },
    );
    applyTax(
      rates.sgst,
      (n) => {
        crSgst += n;
      },
      (n) => {
        drSgst += n;
      },
    );
  });

  return {
    igst_total: clampAmount(netDrCrAmount(crIgst, drIgst, netDirection)) ?? 0,
    cgst_total: clampAmount(netDrCrAmount(crCgst, drCgst, netDirection)) ?? 0,
    sgst_total: clampAmount(netDrCrAmount(crSgst, drSgst, netDirection)) ?? 0,
  };
}

/** GST totals from IGST/CGST/SGST charge rows already on the document. */
function calcGstTotalsFromTaxChargeRows(
  charges: Array<{
    dr_cr?: string | null;
    Dr_Cr?: string | null;
    amount_in_local?: number | null;
    is_tax_row?: boolean;
    charge_code?: string | null;
    charge_name?: string | null;
  }>,
  netDirection: TotalsNetDirection = "crMinusDr",
): { igst_total: number; cgst_total: number; sgst_total: number } {
  let igst = 0;
  let cgst = 0;
  let sgst = 0;
  for (const charge of charges) {
    const code = String(charge.charge_code ?? "")
      .trim()
      .toUpperCase();
    const name = String(charge.charge_name ?? "")
      .trim()
      .toUpperCase();
    const key = code || name;
    if (key !== "IGST" && key !== "CGST" && key !== "SGST") continue;
    const amount = resolveChargeLocalAmount(charge);
    const isDr = resolveChargeDrCr(charge) === "Dr";
    const signed =
      netDirection === "drMinusCr"
        ? isDr
          ? amount
          : -amount
        : isDr
          ? -amount
          : amount;
    if (key === "IGST") igst += signed;
    else if (key === "CGST") cgst += signed;
    else sgst += signed;
  }
  return {
    igst_total: clampAmount(igst) ?? 0,
    cgst_total: clampAmount(cgst) ?? 0,
    sgst_total: clampAmount(sgst) ?? 0,
  };
}

/** Empty amount-per-unit is treated as 0 for charge amount calculations. */
function resolveAmountPerUnitForCalc(
  amountPerUnit: number | null | undefined,
): number {
  if (amountPerUnit == null || !Number.isFinite(Number(amountPerUnit)))
    return 0;
  return Number(amountPerUnit);
}

/** Empty no-of-unit is treated as 0 for charge amount calculations. */
function resolveNoOfUnitForCalc(
  noOfUnit: number | null | undefined,
): number {
  if (noOfUnit == null || !Number.isFinite(Number(noOfUnit))) return 0;
  return Number(noOfUnit);
}

/**
 * Currency / local / billing amounts from units × amount-per-unit.
 * Empty amount-per-unit or no-of-unit → 0 (no fallback to previous values).
 */
function calcChargeAmountsFromUnits(
  charge: Pick<
    ChargeItem,
    "currency" | "roe" | "amount_per_unit" | "no_of_unit"
  >,
  billingCurrency: string | null | undefined,
  billingRoe: number | null | undefined,
  overrides?: {
    amount_per_unit?: number | null;
    no_of_unit?: number | null;
    roe?: number | null;
  },
): {
  amount: number;
  amount_in_local: number;
  header_amount: number;
} {
  const amountPerUnit = resolveAmountPerUnitForCalc(
    overrides && "amount_per_unit" in overrides
      ? overrides.amount_per_unit
      : charge.amount_per_unit,
  );
  const noOfUnit = resolveNoOfUnitForCalc(
    overrides && "no_of_unit" in overrides
      ? overrides.no_of_unit
      : charge.no_of_unit,
  );
  const amount =
    clampCurrencyAmount(noOfUnit * amountPerUnit, charge.currency) ?? 0;
  const roe =
    overrides && "roe" in overrides ? overrides.roe : charge.roe;
  const amount_in_local =
    roe != null && roe > 0 ? (clampLocalAmount(amount * roe) ?? 0) : 0;
  const header_amount =
    calcChargeHeaderAmount(
      { amount, amount_in_local, currency: charge.currency },
      billingCurrency,
      billingRoe,
    ) ?? 0;
  return { amount, amount_in_local, header_amount };
}

/** Amount in billing currency: same charge/billing currency → currency amount; else local ÷ billing ROE. */
function calcChargeHeaderAmount(
  charge: Pick<ChargeItem, "amount" | "amount_in_local" | "currency">,
  billingCurrency: string | null | undefined,
  billingRoe: number | null | undefined,
): number | null {
  const billCurr = (billingCurrency ?? "").trim().toUpperCase();
  const chargeCurr = (charge.currency ?? "").trim().toUpperCase();
  if (!billCurr || !chargeCurr) return null;

  if (billCurr === chargeCurr) {
    const currencyAmount = charge.amount;
    if (currencyAmount == null) return null;
    return clampHeaderAmount(currencyAmount, billingCurrency);
  }

  const local = charge.amount_in_local;
  if (local == null) return null;
  if (billingRoe != null && billingRoe > 0) {
    return clampHeaderAmount(local / billingRoe, billingCurrency);
  }
  return clampHeaderAmount(local, billingCurrency);
}

/** Tax row from calculate-gst-breakup: local = total_amount; header = local ÷ billing ROE; currency amount = local (roe 1). */
function calcTaxRowAmountsFromBreakupTotal(
  totalAmount: number,
  billingRoe: number,
  billingCurrency?: string | null,
): {
  amountInLocal: number;
  amountInHeader: number;
  currencyAmount: number;
} {
  const amountInLocal = clampLocalAmount(totalAmount) ?? 0;
  const roe = billingRoe > 0 ? billingRoe : 1;
  const amountInHeader =
    clampHeaderAmount(amountInLocal / roe, billingCurrency) ?? amountInLocal;
  return {
    amountInLocal,
    amountInHeader,
    currencyAmount:
      clampCurrencyAmount(
        amountInLocal,
        isMoneyWholeNumberMode() ? "VND" : undefined,
      ) ?? amountInLocal,
  };
}

function resolveCurrencyIdByCode(
  currencyDataArr: {
    id?: number;
    code?: string;
    currency_code?: string;
  }[],
  currencyCode: string,
  fallbackCurrencyId: number | null,
): number | null {
  const code = currencyCode.trim().toUpperCase();
  if (!code) return fallbackCurrencyId;
  const item = currencyDataArr?.find(
    (c) =>
      (c.code || c.currency_code || "").toString().trim().toUpperCase() ===
      code,
  );
  return item?.id != null ? Number(item.id) : fallbackCurrencyId;
}

/** Map job/house party to master state_id for invoice State dropdown.
 * Only the selected Bill To party's own state_id — no cross-party fallbacks.
 * Prefer addresses_data.state_id from conditional-list after Bill To resolve.
 */
function resolvePartyStateIdFromHousing(
  isAgent: boolean,
  billToParty: HouseInvoiceBillToParty,
  firstHawb: Record<string, unknown>,
  jobHouse0?: Record<string, unknown>,
  jobRoot?: Record<string, unknown> | null,
): number | null {
  const stateKeysByParty: Record<HouseInvoiceBillToParty, string[]> = {
    billing_customer: ["billing_customer_state_id"],
    notify: ["notify1_customer_state_id", "notify_customer1_state_id"],
    consignee: ["consignee_state_id"],
    forwarder: ["forwarder_state_id"],
    shipper: ["shipper_state_id"],
  };
  const keys = isAgent
    ? ["agent_state_id"]
    : (stateKeysByParty[billToParty] ?? []);
  const sources = [firstHawb, jobHouse0, jobRoot];
  let raw: unknown = null;
  for (const key of keys) {
    for (const src of sources) {
      if (src?.[key] != null && String(src[key]).trim() !== "") {
        raw = src[key];
        break;
      }
    }
    if (raw != null) break;
  }
  if (
    raw === null ||
    raw === undefined ||
    String(raw).trim() === "" ||
    !Number.isFinite(Number(raw))
  )
    return null;
  return Number(raw);
}

function firstNonEmptyString(...values: unknown[]): string {
  for (const value of values) {
    const s = String(value ?? "").trim();
    if (s) return s;
  }
  return "";
}

type BillToAddressRow = {
  id: number;
  address: string;
  state_id?: number;
  address_type?: string | null;
  gst_id?: string | null;
  pan_no?: string | null;
  gst_registration_status?: string | null;
};

function normalizeAddressText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function readAddressesDataFromParty(
  party: Record<string, unknown> | null | undefined,
): BillToAddressRow[] {
  if (!party || !Array.isArray(party.addresses_data)) return [];
  return (party.addresses_data as BillToAddressRow[]).filter(
    (addr) =>
      addr != null &&
      addr.id != null &&
      String(addr.address ?? "").trim() !== "",
  );
}

/**
 * Build Address dropdown options from party master addresses_data.
 * - clear: user picked Bill To in search → force explicit address selection
 * - preserve: job/house prefill → keep matching address (by id or text) when possible
 */
function resolveBillToAddressSelection(
  addressesData: BillToAddressRow[],
  mode: "clear" | "preserve",
  currentAddress?: string | null,
): string {
  if (mode === "clear") return "";
  const current = String(currentAddress ?? "").trim();
  if (current) {
    const byId = addressesData.find((a) => String(a.id) === current);
    if (byId) return String(byId.id);
    const normalized = normalizeAddressText(current);
    const byLabel = addressesData.find(
      (a) => normalizeAddressText(String(a.address ?? "")) === normalized,
    );
    if (byLabel) return String(byLabel.id);
  }
  if (addressesData.length === 1) return String(addressesData[0].id);
  const primary = addressesData.find(
    (a) => String(a.address_type || "").toUpperCase() === "PRIMARY",
  );
  return primary ? String(primary.id) : "";
}

function isAgentTypeToken(value: unknown): boolean {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return false;
  if (normalized === "agent") return true;
  return normalized.split(/[,/|]/).some((part) => part.trim() === "agent");
}

/** True when a customer-master search row includes the Agent party type. */
function customerRecordIsAgent(
  record?: Record<string, unknown> | null,
): boolean {
  if (!record) return false;
  if (record.is_agent === true) return true;

  const nestedTypeLists: unknown[] = [record.customer_types, record.types];
  if (Array.isArray(record.customer_type)) {
    nestedTypeLists.push(record.customer_type);
  }
  for (const raw of nestedTypeLists) {
    if (!Array.isArray(raw)) continue;
    for (const item of raw) {
      if (isAgentTypeToken(item)) return true;
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        if (
          isAgentTypeToken(rec.customer_type_name) ||
          isAgentTypeToken(rec.customer_type_code) ||
          isAgentTypeToken(rec.name) ||
          isAgentTypeToken(rec.code)
        ) {
          return true;
        }
      }
    }
  }

  if (record.customer_type && typeof record.customer_type === "object") {
    const rec = record.customer_type as Record<string, unknown>;
    if (
      isAgentTypeToken(rec.customer_type_name) ||
      isAgentTypeToken(rec.customer_type_code) ||
      isAgentTypeToken(rec.name) ||
      isAgentTypeToken(rec.code)
    ) {
      return true;
    }
  }

  return (
    isAgentTypeToken(record.customer_type_name) ||
    isAgentTypeToken(record.customer_type_code) ||
    isAgentTypeToken(record.customer_type)
  );
}

function isUnitedStatesCountry(
  countryCode?: string | null,
  countryName?: string | null,
): boolean {
  const code = (countryCode ?? "").trim().toUpperCase();
  const name = (countryName ?? "").trim().toUpperCase();
  return (
    code === "US" || name.includes("UNITED STATES") || name.includes("USA")
  );
}

/** US branch (user or default branch country): no GST/VAT tab, no tax rows on post. Agent invoice: same skip only for US. */
function isUnitedStatesBranchUser(
  user?: {
    country?: { country_code?: string; country_name?: string };
    branches?: Array<{
      is_default?: boolean;
      country?: { country_code?: string; country_name?: string };
    }>;
  } | null,
): boolean {
  if (!user) return false;
  if (
    isUnitedStatesCountry(
      user.country?.country_code,
      user.country?.country_name,
    )
  ) {
    return true;
  }
  const defaultBranch = user.branches?.find((b) => b.is_default === true);
  return isUnitedStatesCountry(
    defaultBranch?.country?.country_code,
    defaultBranch?.country?.country_name,
  );
}

/** Prefer route :id, then list-row invoice_id, then record id (house / filter lists). */
function resolveInvoiceRecordId(
  data: Record<string, unknown> | null | undefined,
  urlId?: string,
): number | undefined {
  const candidates = [urlId, data?.invoice_id, data?.id];
  for (const c of candidates) {
    if (c == null || c === "") continue;
    const n = typeof c === "number" ? c : Number(String(c).trim());
    if (Number.isFinite(n) && n > 0) return n;
  }
  return undefined;
}

function getInvoiceDataFromLocationState(
  state: unknown,
): InvoiceDataFromApi | undefined {
  if (!state || typeof state !== "object") return undefined;
  const s = state as Record<string, unknown>;
  if (s.invoiceData && typeof s.invoiceData === "object") {
    return s.invoiceData as InvoiceDataFromApi;
  }
  if (
    s.id != null &&
    (s.document_no != null || s.bill_to != null || Array.isArray(s.charges))
  ) {
    return s as InvoiceDataFromApi;
  }
  return undefined;
}

// Invoice data shape from filter/invoice API (for edit/view form fill)
type InvoiceDataFromApi = {
  id?: number;
  customer_id?: number;
  bill_to?: string;
  bill_to_name?: string;
  address?: string;
  gstn?: string;
  shipment_no?: string;
  document_no?: string;
  document_date?: string;
  due_date?: string;
  roe?: string | number;
  narration?: string;
  irn_no?: string;
  fapiao_no?: string;
  state_id?: number;
  currency_id?: number;
  currency_code?: string;
  day_book_id?: number;
  day_book_name?: string;
  daybook_id?: number;
  daybook_name?: string;
  status?: string;
  is_agent?: boolean;
  has_sez?: boolean;
  charges?: Array<{
    id?: number;
    charge_id?: number;
    charge_name?: string;
    shipment_id?: string;
    shipper_id?: string;
    unit_id?: string;
    unit_code?: string;
    no_of_unit?: string | number;
    currency_code?: string;
    roe?: string | number;
    amount_per_unit?: string | number;
    amount?: string | number;
    amount_in_local?: string | number;
    amount_in_header?: string | number | null;
    tax_code?: string;
  }>;
};

type InvoiceCreateProps = {
  documentType?: "INV" | "CRN";
  baseDrCr?: "Dr" | "Cr";
  chargeDefaultDrCr?: "Dr" | "Cr";
  documentLabel?: string;
};

const INVOICE_HEADER_DR_CR = "Dr" as const;
const INVOICE_CHARGE_DEFAULT_DR_CR = "Cr" as const;

function InvoiceCreate({
  documentType = "INV",
  baseDrCr = INVOICE_HEADER_DR_CR,
  chargeDefaultDrCr = INVOICE_CHARGE_DEFAULT_DR_CR,
  documentLabel = "Invoice",
}: InvoiceCreateProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const handleInvoiceBack = () => {
    navigateFinanceReturn(navigate, location.state);
  };
  const { id: invoiceId } = useParams<{ id: string }>();
  const user = useAuthStore((state) => state.user);
  const canPostDocuments = useCanPostDocuments(
    documentType === "CRN"
      ? MAKER_CHECKER_DOCUMENT.invoiceReversalAndCreditNote
      : MAKER_CHECKER_DOCUMENT.invoice,
  );
  const { openViewAllocationDocs, viewAllocationDocsUi } =
    useViewAllocationDocs();
  const isViewMode = location.pathname.includes("/view/");
  const isEditMode = location.pathname.includes("/edit/");
  const isEditOrViewMode = Boolean(
    invoiceId &&
    (location.pathname.includes("/edit/") ||
      location.pathname.includes("/view/")),
  );

  // Default branch currency (active branch: is_default === true) for Billing Currency
  const defaultBranch = user?.branches?.find(
    (b: { is_default?: boolean }) => b.is_default === true,
  ) as
    | {
        branch_code?: string;
        branch_name?: string;
        currency?: { currency_id?: number; currency_code?: string };
        country?: { country_code?: string };
      }
    | undefined;
  const defaultBranchCurrency = defaultBranch?.currency?.currency_code ?? "";
  const defaultBranchCurrencyId =
    defaultBranch?.currency?.currency_id != null
      ? String(defaultBranch.currency.currency_id)
      : "";
  const activeBranchCountryCode = defaultBranch?.country?.country_code ?? "";

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [duplicateConfirmOpened, setDuplicateConfirmOpened] = useState(false);
  const [duplicateConfirmMessage, setDuplicateConfirmMessage] = useState("");
  const [pendingCreatePayload, setPendingCreatePayload] = useState<Record<
    string,
    unknown
  > | null>(null);
  const pendingCreateSilentSuccessRef = useRef(false);
  const [invoiceDataFromApi, setInvoiceDataFromApi] =
    useState<InvoiceDataFromApi | null>(null);
  const [saveResponse, setSaveResponse] = useState<{
    id?: number;
    customer_id?: number;
    document_no?: string;
    status?: string;
  } | null>(null);
  const [billToDisplayName, setBillToDisplayName] = useState<string | null>(
    null,
  );
  const [chargesTabActive, setChargesTabActive] = useState<string>("charges");
  const [gstBreakup, setGstBreakup] = useState<InvoiceTaxBreakup | null>(null);
  const [gstBreakupLoading, setGstBreakupLoading] = useState(false);

  const [gstRatesByChargeIndex, setGstRatesByChargeIndex] = useState<
    Record<number, GstRates | null>
  >({});
  const [gstRatesLoadingByIndex, setGstRatesLoadingByIndex] = useState<
    Record<number, boolean>
  >({});
  const gstRatesCacheRef = useRef<Map<string, GstRates>>(new Map());
  const lastGstRatesFetchKeyRef = useRef<string>("");
  /** Saved invoice state + SAC per charge id; unchanged rows reuse stored GST rates. */
  const savedChargeGstRef = useRef<{
    stateId: string;
    sacByChargeId: Map<number, string>;
  } | null>(null);
  const roeCacheRef = useRef<Map<string, number>>(new Map());
  const pendingRoeFetchesRef = useRef<Map<string, Promise<number | null>>>(
    new Map(),
  );
  const billingCurrencyRef = useRef("");
  const billingRoeRef = useRef<number | null>(null);
  const chargeCurrencyRequestRef = useRef<Record<number, string>>({});

  const [vatRatesByChargeIndex, setVatRatesByChargeIndex] = useState<
    Record<number, VatRates | null>
  >({});
  const [vatRatesLoadingByIndex, setVatRatesLoadingByIndex] = useState<
    Record<number, boolean>
  >({});
  const vatRatesCacheRef = useRef<Map<number, VatRates>>(new Map());
  const lastVatRatesFetchKeyRef = useRef<string>("");
  const chargesPrefilledFromJobRef = useRef(false);
  const chargeUnitsByIndexRef = useRef<Record<number, string>>({});

  const [isPosting, setIsPosting] = useState(false);
  const [invoiceIsPosted, setInvoiceIsPosted] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pdfBlob, setPdfBlob] = useState<string | null>(null);
  const [addressOptions, setAddressOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [hasSez, setHasSez] = useState(false);
  /** Explicit Unregistered on selected bill-to address; blank keeps GST. */
  const [billToGstUnregistered, setBillToGstUnregistered] = useState(false);
  const partyCreditDayRef = useRef<number | null>(null);
  /**
   * Apply due date from credit_day only when party is selected/changed
   * (or on create when party is first resolved). Manual due-date edits are kept
   * until document date or party changes again.
   */
  const pendingApplyDueDateFromCreditRef = useRef(!isEditMode && !isViewMode);
  const billToAddressesRef = useRef<BillToAddressRow[]>([]);
  /** Tracks customer/agent code whose addresses_data we already applied (search or fetch). */
  const billToAddressesLoadedForRef = useRef<string>("");
  const [chargeErrors, setChargeErrors] = useState<
    Record<number, Record<string, string>>
  >({});

  const isReadOnly = isViewMode || invoiceIsPosted;
  const invoiceDataFromState =
    (location.state?.invoiceData as Record<string, unknown> | undefined) ?? {};
  const inferredCreditFromData =
    String(invoiceDataFromState?.document_type ?? "").toUpperCase() === "CRN" ||
    String(
      (invoiceDataFromApi as Record<string, unknown> | null)?.document_type ??
        "",
    ).toUpperCase() === "CRN" ||
    String(
      invoiceDataFromState?.Dr_Cr ?? invoiceDataFromState?.dr_cr ?? "",
    ).toLowerCase() === "cr" ||
    String(
      (invoiceDataFromApi as Record<string, unknown> | null)?.Dr_Cr ??
        (invoiceDataFromApi as Record<string, unknown> | null)?.dr_cr ??
        "",
    ).toLowerCase() === "cr";
  const isCreditNoteFlow =
    documentType === "CRN" ||
    location.pathname.includes("credit-note") ||
    inferredCreditFromData;
  const resolvedDocumentLabel = isCreditNoteFlow
    ? "Credit Note"
    : documentLabel;
  const pdfDocumentLabel = resolvedDocumentLabel;
  const pageTitle = isViewMode
    ? `View ${resolvedDocumentLabel}`
    : isEditMode
      ? `Edit ${resolvedDocumentLabel}`
      : `Create ${resolvedDocumentLabel}`;

  const invoiceAuditSource = useMemo(
    () =>
      mergeEditPageAuditSources(
        invoiceDataFromApi as Record<string, unknown> | null,
        getInvoiceDataFromLocationState(location.state) as Record<
          string,
          unknown
        > | null,
        saveResponse as Record<string, unknown> | null,
      ),
    [invoiceDataFromApi, location.state, saveResponse],
  );

  // Ref for validate (state required only for India GST invoice) — kept in sync
  const isAgentInvoiceRef = useRef(false);
  const isGstInvoiceRef = useRef(false);
  const isVatInvoiceRef = useRef(false);
  const isUsInvoiceRef = useRef(false);
  const creditNoteAgentHydratedRef = useRef(false);
  /** Credit note: Agent checkbox after Bill To is user-selected (not house shipper/consignee prefill). */
  const [creditNoteShowAgentCheckbox, setCreditNoteShowAgentCheckbox] =
    useState(false);
  const [creditNoteIsAgentChecked, setCreditNoteIsAgentChecked] =
    useState(true);
  const [creditNoteBillToUserTouched, setCreditNoteBillToUserTouched] =
    useState(false);

  // Agent invoice (non-India): hide SAC/IGST/CGST/SGST; VAT still applies except US.
  // India agent invoice: show SAC + GST tax like customer invoice (rates via agent:true APIs).
  // Credit note: after the user re-selects an agent party, follow the Agent checkbox.
  const isAgentInvoice = useMemo(() => {
    if (isCreditNoteFlow) {
      if (creditNoteShowAgentCheckbox) return creditNoteIsAgentChecked;
      if (creditNoteBillToUserTouched) return false;
    }
    if ((location.state as { is_agent?: boolean } | null)?.is_agent === true)
      return true;
    const fromApi = (invoiceDataFromApi as { is_agent?: boolean } | null)
      ?.is_agent;
    if (fromApi === true) return true;
    const fromState = (
      location.state?.invoiceData as { is_agent?: boolean } | undefined
    )?.is_agent;
    return fromState === true;
  }, [
    isCreditNoteFlow,
    creditNoteShowAgentCheckbox,
    creditNoteIsAgentChecked,
    creditNoteBillToUserTouched,
    location.state?.is_agent,
    location.state?.invoiceData,
    invoiceDataFromApi,
  ]);

  const fetchUnitMaster = async () => {
    try {
      const payload = {
        filters: { service_type: location.state?.serviceType },
      };
      const response = await postAPICall(
        URL.unitMasterFilter,
        payload,
        API_HEADER,
      );
      return (response as any)?.data || [];
    } catch (error) {
      console.error("Error fetching unit master:", error);
      return [];
    }
  };

  useEffect(() => {
    isAgentInvoiceRef.current = isAgentInvoice;
  }, [isAgentInvoice]);

  useEffect(() => {
    creditNoteAgentHydratedRef.current = false;
    setCreditNoteShowAgentCheckbox(false);
    setCreditNoteIsAgentChecked(true);
    setCreditNoteBillToUserTouched(false);
  }, [location.key]);

  useEffect(() => {
    if (
      !isCreditNoteFlow ||
      !isEditOrViewMode ||
      creditNoteAgentHydratedRef.current
    )
      return;
    if (
      invoiceId &&
      invoiceDataFromApi?.id != null &&
      String(invoiceDataFromApi.id) !== String(invoiceId)
    ) {
      return;
    }
    const fromApi =
      (invoiceDataFromApi as { is_agent?: boolean } | null)?.is_agent === true;
    const fromState =
      (location.state?.invoiceData as { is_agent?: boolean } | undefined)
        ?.is_agent === true;
    if (!fromApi && !fromState) return;
    creditNoteAgentHydratedRef.current = true;
    setCreditNoteShowAgentCheckbox(true);
    setCreditNoteIsAgentChecked(true);
  }, [
    isCreditNoteFlow,
    isEditOrViewMode,
    invoiceId,
    invoiceDataFromApi,
    location.state?.invoiceData,
  ]);

  // When opened from job level: show "Job id" instead of "Shipment No"
  // When opened from house level: show "Shipment No" (including house-level agent invoice)
  const isFromAirExportJob = useMemo(
    () =>
      (location.state as { fromJobLevel?: boolean } | null)?.fromJobLevel ===
      true,
    [location.state],
  );

  const isFromHouseLevel = useMemo(
    () =>
      (location.state as { fromHouseLevel?: boolean } | null)
        ?.fromHouseLevel === true,
    [location.state],
  );

  // Show "Shipment id" column in charges tab for job-level agent invoice or house-level agent invoice
  const showShipmentIdInCharges = useMemo(() => {
    if (isFromHouseLevel && isAgentInvoice) return true;
    if (!isFromAirExportJob) return false;
    if (isAgentInvoice) return true;
    return (
      location.pathname.includes("/air/export-job") ||
      location.pathname.includes("/air/import-job") ||
      location.pathname.includes("/SeaExport/export-job") ||
      location.pathname.includes("/SeaExport/import-job")
    );
  }, [isFromAirExportJob, isFromHouseLevel, isAgentInvoice, location.pathname]);

  // House customer invoice: Bill To party from navigation (billing → notify/forwarder → consignee/shipper).
  const invoiceBillToParty = useMemo((): HouseInvoiceBillToParty => {
    const isAgentFlow =
      (location.state as { is_agent?: boolean } | null)?.is_agent === true;
    if (isAgentFlow) return "shipper";
    const bt = (
      location.state as { billToFrom?: HouseInvoiceBillToParty } | null
    )?.billToFrom;
    if (
      bt === "billing_customer" ||
      bt === "notify" ||
      bt === "consignee" ||
      bt === "forwarder" ||
      bt === "shipper"
    ) {
      return bt;
    }
    // Import routes default to consignee when billToFrom is omitted.
    if (
      location.pathname.includes("/SeaExport/import-job/invoice") ||
      location.pathname.includes("/air/import-job/invoice") ||
      location.pathname.includes("/inland/import-job/invoice")
    ) {
      return "consignee";
    }
    return "shipper";
  }, [location.pathname, location.state?.is_agent, location.state?.billToFrom]);

  // Active branch local currency (ROE = 1 when billing/charge currency matches)
  const userLocalCurrency = defaultBranchCurrency;

  const isChinaUser = useMemo(() => {
    const branchCountry = (activeBranchCountryCode ?? "").toUpperCase();
    if (branchCountry === "CN") return true;
    const branchCode = (defaultBranch?.branch_code ?? "").toUpperCase();
    const branchName = (defaultBranch?.branch_name ?? "").toUpperCase();
    if (branchCode === "CHN" || branchName.includes("CHINA")) return true;
    const countryCode = (user?.country?.country_code ?? "").toUpperCase();
    const countryName = (user?.country?.country_name ?? "").toUpperCase();
    return countryCode === "CN" || countryName === "CHINA";
  }, [
    activeBranchCountryCode,
    defaultBranch?.branch_code,
    defaultBranch?.branch_name,
    user?.country?.country_code,
    user?.country?.country_name,
  ]);

  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const localAmountDecimalScale = getAmountDecimalScale(isVietnamBranch);

  const isKenyaUser = useMemo(() => {
    const countryCode = (user?.country?.country_code ?? "").toUpperCase();
    const countryName = (user?.country?.country_name ?? "").toUpperCase();
    return countryCode === "KE" || countryName.includes("KENYA");
  }, [user?.country?.country_code, user?.country?.country_name]);

  const isIndiaUser = useMemo(() => {
    const branchCountryCode = (activeBranchCountryCode ?? "").toUpperCase();
    const branchCurrencyCode = (defaultBranchCurrency ?? "").toUpperCase();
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
    activeBranchCountryCode,
    defaultBranchCurrency,
    user?.country?.country_code,
    user?.country?.country_name,
  ]);

  // Vietnam SEZ/VAT: gate on default branch country from login (localStorage user)
  const isVietnamUser = useMemo(() => {
    const branchCountryCode = (activeBranchCountryCode ?? "").toUpperCase();
    if (branchCountryCode) {
      return isVietnameseUserCountry(branchCountryCode);
    }
    return (
      isVietnameseUserCountry(user?.country?.country_code) ||
      String(user?.country?.country_name ?? "")
        .toLowerCase()
        .includes("vietnam")
    );
  }, [
    activeBranchCountryCode,
    user?.country?.country_code,
    user?.country?.country_name,
  ]);

  // Foreign branches (non-India, non-US): VAT integration (no State/GSTN/SAC; tax_rate + tax_amount per charge).
  // Agent invoice: VAT applies for these branches too; only US agent invoices skip VAT.
  const isUsInvoiceUser = useMemo(() => isUnitedStatesBranchUser(user), [user]);

  const isVatInvoiceUser = useMemo(
    () => !isIndiaUser && !isUsInvoiceUser,
    [isIndiaUser, isUsInvoiceUser],
  );

  // India GST: State/GSTN/SAC, IGST/CGST/SGST. Foreign branches use VAT (isVatInvoiceUser).
  const isGstInvoiceUser = useMemo(
    () =>
      isIndiaUser && !isAgentInvoice && !isVatInvoiceUser && !isUsInvoiceUser,
    [isIndiaUser, isAgentInvoice, isVatInvoiceUser, isUsInvoiceUser],
  );

  // SEZ / GST-Unregistered: SAC may still apply; GST columns/totals/tax tab are hidden
  const applyGst =
    isGstInvoiceUser && !hasSez && !billToGstUnregistered;
  // India agent invoice: same tax UI as customer; SAC/GST rates use agent:true payloads.
  const isIndiaAgentInvoice = isIndiaUser && isAgentInvoice;
  const applyAgentGstRates =
    isIndiaAgentInvoice && !hasSez && !billToGstUnregistered;
  const needsEffectiveSac = isGstInvoiceUser || isIndiaAgentInvoice;
  const showSacColumn = needsEffectiveSac;
  const showGstTax = applyGst || applyAgentGstRates;
  // Vietnam SEZ: hide VAT columns / tax tab / tax calc (other VAT countries unchanged)
  const applyVat = isVatInvoiceUser && !(isVietnamUser && hasSez);

  useEffect(() => {
    isGstInvoiceRef.current = isGstInvoiceUser;
  }, [isGstInvoiceUser]);

  useEffect(() => {
    isVatInvoiceRef.current = isVatInvoiceUser;
  }, [isVatInvoiceUser]);

  useEffect(() => {
    isUsInvoiceRef.current = isUsInvoiceUser;
  }, [isUsInvoiceUser]);

  const showTaxTab = showGstTax || applyVat;

  const isInvoicePosted =
    invoiceIsPosted ||
    String(saveResponse?.status ?? "").toUpperCase() === "POSTED";

  // China: fapiao_no remains editable after POSTED (view/edit); Update saves via PATCH
  const canEditChinaFapiaoAfterPost = useMemo(
    () =>
      isChinaUser &&
      isInvoicePosted &&
      saveResponse?.id != null &&
      saveResponse.id > 0,
    [isChinaUser, isInvoicePosted, saveResponse?.id],
  );
  const fapiaoFieldEditable =
    canEditChinaFapiaoAfterPost ||
    (isChinaUser && !isViewMode && !isInvoicePosted);
  const fapiaoReadOnly = !fapiaoFieldEditable;
  const canSubmitInvoiceForm = !isReadOnly;
  const isFormVisuallyLocked = isReadOnly && !canEditChinaFapiaoAfterPost;

  const form = useForm<InvoiceFormData>({
    initialValues: {
      bill_to: "",
      address: "",
      state: "",
      gstn: "",
      shipment_no: "",
      daybook_id: "",
      document_date: new Date(), // Set to today's date by default
      due_date: new Date(), // Today's date by default; independent of document date
      currency: defaultBranchCurrency, // Default: active branch currency from login
      roe: null,
      narration: "",
      irn_no: "",
      fapiao_no: "",
      charges: [],
    },
    validate: {
      bill_to: (value) => (!value ? "Bill To is required" : null),
      address: (value) => (!value ? "Address is required" : null),
      state: (value) =>
        !isGstInvoiceRef.current ? null : !value ? "State is required" : null,
      shipment_no: (value) => (!value ? "Shipment No is required" : null),
      daybook_id: (value) => (!value ? "Daybook is required" : null),
      document_date: (value) => (!value ? "Document Date is required" : null),
      due_date: (value, values) => {
        if (!value) return "Due Date is required";
        const documentDate = parseInvoiceDate(values.document_date);
        const dueDate = parseInvoiceDate(value);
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
          return "Due Date cannot be before Document Date";
        }
        return null;
      },
      currency: (value) => (!value ? "Currency is required" : null),
      roe: (value, values) =>
        validateRoeForCurrency(
          values.currency,
          value,
          defaultBranchCurrency,
          true,
          { branchCurrencyId: defaultBranchCurrencyId },
        ),
    },
  });

  const isBillingVnd = isVndCurrency(form.values.currency);
  const headerAmountDecimalScale = getAmountDecimalScale(
    isVietnamBranch && isBillingVnd,
  );

  useEffect(() => {
    billingCurrencyRef.current = form.values.currency;
    billingRoeRef.current = form.values.roe;
  }, [form.values.currency, form.values.roe]);

  // SEZ: India (needs document_date) / Vietnam (no document_date); non-agent only.
  // Credit: all countries/branches when Bill To + address present (same API).
  // Applies due date only when pendingApplyDueDateFromCreditRef.
  // Credit resolves via CRM using service_id (job/shipment) + active branch_id when available.
  const sezDocumentDateKey = formatDateYYYYMMDD(form.values.document_date);
  const sezJobServiceId = parseNumericServiceId(
    (location.state as { job?: { service_id?: number } } | null)?.job
      ?.service_id ?? null,
  );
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
  useEffect(() => {
    const customerCode = String(form.values.bill_to ?? "").trim();
    const addressRaw = String(form.values.address ?? "").trim();
    const addressLabel =
      addressOptions.find((opt) => opt.value === addressRaw)?.label?.trim() ||
      addressRaw;

    if (!customerCode || !addressLabel) {
      setHasSez(false);
      partyCreditDayRef.current = null;
      return;
    }

    const shouldApplySez = !isAgentInvoice && (isIndiaUser || isVietnamUser);
    if (!shouldApplySez) {
      setHasSez(false);
    }

    const applyCreditDueDateIfPending = (creditDay: number | null) => {
      partyCreditDayRef.current = creditDay;
      if (
        !pendingApplyDueDateFromCreditRef.current ||
        creditDay == null ||
        isViewMode
      ) {
        return;
      }
      const docDate = parseInvoiceDate(form.values.document_date);
      if (!docDate) return;
      form.setFieldValue(
        "due_date",
        dueDateFromDocumentAndCredit(docDate, creditDay),
      );
      pendingApplyDueDateFromCreditRef.current = false;
    };

    // Same SEZ tax rules as before: India/Vietnam customer only (not agent).
    const shouldApplySezTax = (isIndiaUser || isVietnamUser) && !isAgentInvoice;

    let cancelled = false;
    void (async () => {
      let serviceIdForCredit = sezJobServiceId;
      const headerNo = String(form.values.shipment_no ?? "").trim();
      if (serviceIdForCredit == null && headerNo) {
        try {
          const results = await cachedSearch(URL.filterJobCreate, headerNo);
          const arr = Array.isArray(results)
            ? (results as Array<Record<string, unknown>>)
            : [];
          serviceIdForCredit = serviceIdFromJobCreateRow(
            findJobCreateDropdownRow(arr, headerNo),
          );
        } catch {
          // keep null → resolver falls back to Common CRM credit
        }
      }

      // India SEZ is date-gated; omit document_date when missing so credit still resolves.
      const indiaDocumentDate =
        shouldApplySez && isIndiaUser ? sezDocumentDateKey : "";

      const result = await fetchCheckSezStatus({
        customer_code: customerCode,
        address: addressLabel,
        ...(indiaDocumentDate ? { document_date: indiaDocumentDate } : {}),
        service_id: serviceIdForCredit,
        branch_id: activeBranchId,
        country_id: activeCountryId,
      });
      if (cancelled) return;

      if (shouldApplySez && !(isIndiaUser && !indiaDocumentDate)) {
        setHasSez(result.sez);
      } else {
        setHasSez(false);
      }
      applyCreditDueDateIfPending(result.credit_day);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isIndiaUser,
    isVietnamUser,
    isAgentInvoice,
    isViewMode,
    form.values.bill_to,
    form.values.address,
    sezDocumentDateKey,
    form.values.shipment_no,
    addressOptions,
    activeBranchId,
    activeCountryId,
    sezJobServiceId,
  ]);

  // Clear GST rates when Bill To becomes SEZ (SAC codes remain)
  useEffect(() => {
    if (!hasSez) return;
    setGstRatesByChargeIndex({});
    setGstRatesLoadingByIndex({});
    lastGstRatesFetchKeyRef.current = "";
  }, [hasSez]);

  // Vietnam SEZ: zero VAT rates on charge rows (tax not applicable)
  useEffect(() => {
    if (!(isVietnamUser && hasSez)) return;
    form.values.charges.forEach((charge, idx) => {
      if (charge.is_tax_row === true) return;
      if (charge.tax_rate != null && Number(charge.tax_rate) !== 0) {
        form.setFieldValue(`charges.${idx}.tax_rate`, 0);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVietnamUser, hasSez, form.values.charges.length]);

  const isBaseCurrency = useCallback(
    (currency: string | null | undefined): boolean => {
      const base = defaultBranchCurrency?.trim().toUpperCase() ?? "";
      const code = currency?.trim().toUpperCase() ?? "";
      return base !== "" && code !== "" && code === base;
    },
    [defaultBranchCurrency],
  );

  const isBillingBaseCurrency = isBaseCurrency(form.values.currency);

  const ensureRoeForCurrency = useCallback(
    async (currency: string): Promise<number | null> => {
      const currencyUpper = currency?.trim().toUpperCase();
      if (!currencyUpper) return null;

      const branchCurrencyUpper =
        defaultBranchCurrency?.trim().toUpperCase() ?? "";
      if (branchCurrencyUpper && currencyUpper === branchCurrencyUpper) {
        roeCacheRef.current.set(currencyUpper, 1);
        return 1;
      }

      const cached = roeCacheRef.current.get(currencyUpper);
      if (cached !== undefined && cached !== 1) return cached;

      const billingCurrencyUpper = billingCurrencyRef.current
        ?.trim()
        .toUpperCase();
      const headerRoe = billingRoeRef.current;
      const isForeignToBranch =
        branchCurrencyUpper !== "" && currencyUpper !== branchCurrencyUpper;
      if (
        billingCurrencyUpper &&
        currencyUpper === billingCurrencyUpper &&
        headerRoe != null &&
        headerRoe > 0 &&
        !(isForeignToBranch && headerRoe === 1)
      ) {
        roeCacheRef.current.set(currencyUpper, headerRoe);
        return headerRoe;
      }

      if (!activeBranchCountryCode) return null;

      const pending = pendingRoeFetchesRef.current.get(currencyUpper);
      if (pending) return pending;

      const fetchPromise = (async (): Promise<number | null> => {
        try {
          const rate = acceptForeignExchangeRate(
            await fetchExchangeRateMaster(
              activeBranchCountryCode,
              currencyUpper,
            ),
          );
          if (rate != null) {
            roeCacheRef.current.set(currencyUpper, rate);
          }
          return rate;
        } catch (error) {
          console.error("Error fetching exchange rate:", error);
          return null;
        } finally {
          pendingRoeFetchesRef.current.delete(currencyUpper);
        }
      })();

      pendingRoeFetchesRef.current.set(currencyUpper, fetchPromise);
      return fetchPromise;
    },
    [activeBranchCountryCode, defaultBranchCurrency],
  );

  // Fetch currency data
  const { data: currencyData = [], isLoading: isCurrencyLoading } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
  });

  const isChargeBaseCurrency = useCallback(
    (charge: { currency?: string; currency_id?: string }): boolean => {
      const code = resolveChargeCurrencyCode(
        charge,
        (currencyData as {
          id?: number;
          code?: string;
          currency_code?: string;
        }[]) ?? [],
      );
      return (
        isBaseCurrency(code) ||
        isChargeBranchCurrency(
          code,
          charge.currency_id ?? "",
          defaultBranchCurrency,
          defaultBranchCurrencyId,
        )
      );
    },
    [
      currencyData,
      isBaseCurrency,
      defaultBranchCurrency,
      defaultBranchCurrencyId,
    ],
  );

  /** Foreign billing currency: charge rows in the same currency follow header ROE (read-only). */
  const isChargeLockedToBillingRoe = useCallback(
    (charge: { currency?: string; currency_id?: string }): boolean => {
      if (isBillingBaseCurrency) return false;
      const billingUpper = form.values.currency?.trim().toUpperCase() ?? "";
      if (!billingUpper) return false;
      const code = resolveChargeCurrencyCode(
        charge,
        (currencyData as {
          id?: number;
          code?: string;
          currency_code?: string;
        }[]) ?? [],
      );
      const chargeCode = (code || charge.currency || "").trim().toUpperCase();
      return chargeCode !== "" && chargeCode === billingUpper;
    },
    [isBillingBaseCurrency, form.values.currency, currencyData],
  );

  // Fetch state data
  const { data: stateData = [], isLoading: isStateLoading } = useQuery({
    queryKey: ["stateMaster"],
    queryFn: fetchStateMaster,
    staleTime: Infinity,
  });

  // Fetch daybook data (filtered by document_type)
  const { data: daybookData = [], isLoading: isDaybookLoading } = useQuery({
    queryKey: ["daybook", documentType],
    queryFn: () => fetchDaybook(documentType),
    staleTime: Infinity,
  });

  // Fetch charge master data
  const { data: chargeData = [], isLoading: isChargeLoading } = useQuery({
    queryKey: ["chargeMaster"],
    queryFn: fetchChargeMaster,
    staleTime: Infinity,
  });

  // Fetch unit master data
  const { data: unitData = [], isLoading: isUnitLoading } = useQuery({
    queryKey: ["unitMaster", location.state?.serviceType ?? ""],
    queryFn: fetchUnitMaster,
    staleTime: Infinity,
  });

  // Format currency options: value = id (for house unit_id/currency_id) or code
  const currencyOptions = useMemo(() => {
    const data = currencyData as any[];
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => {
      const code = item.currency_code ?? item.code ?? "";
      const id = item.id != null ? String(item.id) : "";
      return { value: id || code, label: `${code || id}` };
    });
  }, [currencyData]);

  // Billing currency options: value = code so form.values.currency (code) matches dropdown
  const billingCurrencyOptions = useMemo(() => {
    const data = currencyData as any[];
    if (!Array.isArray(data)) return [];
    return data
      .map((item: any) => {
        const code = (item.currency_code ?? item.code ?? "").toString().trim();
        return { value: code, label: code ? code.toUpperCase() : "" };
      })
      .filter((o: { value: string }) => o.value !== "");
  }, [currencyData]);

  // Format state options
  const stateOptions = useMemo(() => {
    const data = stateData as any[];
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => ({
      value: String(item.id || ""),
      label: item.state_name || item.name || "",
    }));
  }, [stateData]);

  // State from housing: apply only after state master is loaded and options exist (avoids Select clearing value before data arrives).
  useEffect(() => {
    if (isStateLoading) return;

    const stateRows = Array.isArray(stateData) ? (stateData as any[]) : [];
    if (stateRows.length === 0) return;

    const hawbDetails =
      location.state?.hawbDetails || location.state?.housingDetails || [];
    const job = location.state?.job as
      { housing_details?: Array<Record<string, unknown>> } | undefined;
    const jobHousingArr = Array.isArray(job?.housing_details)
      ? (job?.housing_details as Array<Record<string, unknown>>)
      : [];
    const firstHawb =
      Array.isArray(hawbDetails) && hawbDetails.length > 0
        ? hawbDetails[0]
        : jobHousingArr[0];
    const jobHouse0 = jobHousingArr.length > 0 ? jobHousingArr[0] : undefined;
    const isAgent =
      (location.state as { is_agent?: boolean } | null)?.is_agent === true;

    if (!firstHawb || !isGstInvoiceUser) return;

    // State for customer invoices comes from conditional-list addresses_data only
    // (no house shipper/consignee/billing fallbacks). Agent still uses agent_state_id.
    if (!isAgent) return;

    const stateIdNum = resolvePartyStateIdFromHousing(
      isAgent,
      invoiceBillToParty,
      firstHawb as Record<string, unknown>,
      jobHouse0,
      (job ?? null) as Record<string, unknown> | null,
    );
    if (stateIdNum == null) return;

    const desired = String(stateIdNum);
    if (desired === form.values.state) return;

    queueMicrotask(() => {
      form.setFieldValue("state", desired);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isStateLoading,
    stateData,
    isGstInvoiceUser,
    location.key,
    location.state?.is_agent,
    invoiceBillToParty,
    location.state?.hawbDetails,
    location.state?.housingDetails,
    location.state?.job,
  ]);

  // Format daybook options: id = value, name = label (value is daybook_id)
  const daybookOptions = useMemo(() => {
    const invoiceData = (invoiceDataFromApi ??
      getInvoiceDataFromLocationState(location.state)) as
      InvoiceDataFromApi | undefined;
    const savedDaybookId =
      invoiceData?.day_book_id != null
        ? String(invoiceData.day_book_id)
        : invoiceData?.daybook_id != null
          ? String(invoiceData.daybook_id)
          : "";
    const savedDaybookName =
      invoiceData?.day_book_name ?? invoiceData?.daybook_name ?? "";

    const data = daybookData as Array<{
      id?: number | string;
      name?: string;
      daybook_id?: number | string;
      daybook_name?: string;
    }>;
    if (!Array.isArray(data)) return [];
    const options = data.map((item) => ({
      value: String(item.id ?? item.daybook_id ?? ""),
      label: item.name ?? item.daybook_name ?? "",
    }));
    if (
      isEditOrViewMode &&
      savedDaybookId &&
      !options.some((opt) => opt.value === savedDaybookId)
    ) {
      options.push({
        value: savedDaybookId,
        label: savedDaybookName || savedDaybookId,
      });
    }
    return options;
  }, [daybookData, invoiceDataFromApi, isEditOrViewMode, location.state]);

  // service_id from job (e.g. when navigating from air import list / house) for get-effective-sac
  const jobServiceId =
    (location.state as { job?: { service_id?: number } })?.job?.service_id ??
    null;

  // Agent invoice (incl. global-search edit): resolve service_id from header
  // shipment no / job id via filter/job-create. Fall back to location.state.job.
  const shipmentServiceIdCacheRef = useRef<Record<string, number | null>>({});
  const getServiceIdForSac = useCallback(
    async (
      shipmentOrJobNo: string | null | undefined,
    ): Promise<number | null> => {
      const key = String(shipmentOrJobNo ?? "").trim();
      if (key) {
        if (key in shipmentServiceIdCacheRef.current) {
          const cached = shipmentServiceIdCacheRef.current[key];
          if (cached != null) return cached;
        } else {
          try {
            const results = await commonSearchAPI({
              endpoint: URL.filterJobCreate,
              query: key,
            });
            const arr = Array.isArray(results)
              ? (results as Array<Record<string, unknown>>)
              : [];
            const serviceId = serviceIdFromJobCreateRow(
              findJobCreateDropdownRow(arr, key),
            );
            shipmentServiceIdCacheRef.current[key] = serviceId;
            if (serviceId != null) return serviceId;
          } catch {
            shipmentServiceIdCacheRef.current[key] = null;
          }
        }
      }
      return parseNumericServiceId(jobServiceId);
    },
    [jobServiceId],
  );

  const applyGstRatesForChargeIndex = useCallback(
    (index: number, sacCode: string) => {
      const sac = String(sacCode ?? "").trim();
      if (!sac || !showGstTax) return;

      void (async () => {
        const cacheKey = applyAgentGstRates
          ? `agent:${sac}`
          : `${form.values.state ? Number(form.values.state) : ""}:${sac}`;

        const cached = gstRatesCacheRef.current.get(cacheKey);
        if (cached) {
          setGstRatesByChargeIndex((prev) => ({ ...prev, [index]: cached }));
          return;
        }

        try {
          const stateId = form.values.state ? Number(form.values.state) : null;
          if (
            !applyAgentGstRates &&
            (stateId == null || Number.isNaN(stateId))
          ) {
            return;
          }
          const res = await fetchGstRatesByStateSac(
            applyAgentGstRates
              ? { sac_code: sac, agent: true }
              : { state_id: stateId as number, sac_code: sac },
          );
          const rates = parseGstRatesPayload(res);
          if (rates) {
            gstRatesCacheRef.current.set(cacheKey, rates);
            setGstRatesByChargeIndex((prev) => ({ ...prev, [index]: rates }));
          } else {
            setGstRatesByChargeIndex((prev) => ({ ...prev, [index]: null }));
          }
        } catch {
          setGstRatesByChargeIndex((prev) => ({ ...prev, [index]: null }));
        }
      })();
    },
    [applyAgentGstRates, showGstTax, form.values.state],
  );

  // Format charge options (legacy charge master, kept if used elsewhere)
  const chargeOptions = useMemo(() => {
    const data = chargeData as any[];
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => ({
      value: String(item.charge_code || item.id || ""),
      label: item.charge_name || item.name || "",
    }));
  }, [chargeData]);

  // Format unit options: value = id (for house unit_id) or unit_code
  const unitOptions = useMemo(() => {
    const data = unitData as any[];
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => {
      const id = item.id != null ? String(item.id) : "";
      const unitCode = item.unit_code ?? item.code ?? "";
      return {
        value: id || unitCode,
        label: item.unit_name || item.name || unitCode || "",
        unit_code: String(unitCode || ""),
      };
    });
  }, [unitData]);

  // Agent invoice: force billing currency to USD on every navigation when is_agent is in state
  // location.key changes on each navigation so effect runs when returning to invoice after back + create again
  useEffect(() => {
    if (isEditOrViewMode) return;
    const isAgent =
      (location.state as { is_agent?: boolean } | null)?.is_agent === true;
    if (!isAgent) return;
    form.setFieldValue("currency", "USD");
    void ensureRoeForCurrency("USD").then((roe) => {
      const usable = acceptForeignExchangeRate(roe);
      if (usable != null) {
        form.setFieldValue("roe", usable);
        form.clearFieldError("roe");
        return;
      }
      form.setFieldValue("roe", null);
      form.setFieldError("roe", ROE_REQUIRED_FIELD);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state?.is_agent, location.key]);

  // Set Billing Currency from user's default branch when user is available and currency is still empty (skip for agent invoice - use USD)
  useEffect(() => {
    const isAgent =
      (location.state as { is_agent?: boolean } | null)?.is_agent === true;
    if (isAgent || !defaultBranchCurrency || form.values.currency) return;
    form.setFieldValue("currency", defaultBranchCurrency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultBranchCurrency]);

  const isReverseInvoiceNavigation = Boolean(
    (
      location.state as {
        invoiceData?: { reverse_invoice_id?: number | string };
      } | null
    )?.invoiceData?.reverse_invoice_id,
  );

  // Credit note uses invoice-reversal totals (Dr − Cr). Credit-note reversal
  // (header Dr after inversion) uses invoice totals (Cr − Dr).
  const sourceHeaderDrCr = String(
    (invoiceDataFromApi as Record<string, unknown> | null)?.Dr_Cr ??
      (invoiceDataFromApi as Record<string, unknown> | null)?.dr_cr ??
      invoiceDataFromState?.Dr_Cr ??
      invoiceDataFromState?.dr_cr ??
      "",
  )
    .trim()
    .toLowerCase();
  const isCreditNoteReversalDocument =
    isReverseInvoiceNavigation && sourceHeaderDrCr === "dr";
  const totalsNetDirection: TotalsNetDirection =
    isCreditNoteFlow && !isCreditNoteReversalDocument
      ? "drMinusCr"
      : "crMinusDr";
  const taxRowDrCr: "Dr" | "Cr" =
    isCreditNoteFlow && !isCreditNoteReversalDocument ? "Dr" : "Cr";

  const skipInvoiceDetailFetch = Boolean(
    (location.state as { skipInvoiceDetailFetch?: boolean } | null)
      ?.skipInvoiceDetailFetch,
  );

  // When billing currency is the branch base currency, ROE must always be 1.
  // Posted/view documents keep the ROE stored on the invoice.
  useEffect(() => {
    if (isReadOnly) return;
    const billingCurrency = form.values.currency?.trim().toUpperCase();
    if (!billingCurrency || !userLocalCurrency) return;
    if (billingCurrency === userLocalCurrency.toUpperCase()) {
      roeCacheRef.current.set(billingCurrency, 1);
      if (form.values.roe !== 1) {
        form.setFieldValue("roe", 1);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.currency, form.values.roe, userLocalCurrency]);

  const chargeCurrenciesKey = form.values.charges
    .map((c) => `${c.currency ?? ""}|${c.currency_id ?? ""}`)
    .join("|");

  // When a charge currency is the branch base currency, ROE must always be 1.
  // When billing is foreign, matching charge rows use the header ROE (read-only).
  // Posted/view documents keep each charge ROE returned by the invoice API.
  useEffect(() => {
    if (isReadOnly) return;
    if (!defaultBranchCurrency) return;
    const billingUpper = form.values.currency?.trim().toUpperCase() ?? "";
    const foreignHeaderRoe = !isBillingBaseCurrency
      ? acceptForeignExchangeRate(form.values.roe)
      : null;
    let changed = false;
    const updated = form.values.charges.map((charge) => {
      if (isChargeBaseCurrency(charge) && charge.roe !== 1) {
        changed = true;
        const code = resolveChargeCurrencyCode(
          charge,
          (currencyData as {
            id?: number;
            code?: string;
            currency_code?: string;
          }[]) ?? [],
        );
        if (code) roeCacheRef.current.set(code, 1);
        return { ...charge, roe: 1 };
      }
      if (
        foreignHeaderRoe != null &&
        isChargeLockedToBillingRoe(charge) &&
        charge.roe !== foreignHeaderRoe
      ) {
        changed = true;
        if (billingUpper) {
          roeCacheRef.current.set(billingUpper, foreignHeaderRoe);
        }
        return { ...charge, roe: foreignHeaderRoe };
      }
      return charge;
    });
    if (changed) form.setFieldValue("charges", updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    chargeCurrenciesKey,
    defaultBranchCurrency,
    defaultBranchCurrencyId,
    currencyData,
    form.values.currency,
    form.values.roe,
    isBillingBaseCurrency,
  ]);

  // When Bill To is cleared, clear address only. Do not clear state here: it runs before
  // house→invoice prefill and would wipe shipper/consignee state before bill_to is set.
  // Clearing state on user action is handled in handleBillToChange.
  useEffect(() => {
    const billTo = form.values.bill_to;
    if (!billTo || (typeof billTo === "string" && billTo.trim() === "")) {
      if (form.values.address) form.setFieldValue("address", "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.bill_to]);

  useEffect(() => {
    chargesPrefilledFromJobRef.current = false;
    chargeUnitsByIndexRef.current = {};
    billToAddressesLoadedForRef.current = "";
    billToAddressesRef.current = [];
    setAddressOptions([]);
    gstRatesCacheRef.current.clear();
    lastGstRatesFetchKeyRef.current = "";
    savedChargeGstRef.current = null;
    setGstRatesByChargeIndex({});
    setGstRatesLoadingByIndex({});
  }, [location.key]);

  /** Apply party master addresses_data to Address dropdown + GST/state. */
  const applyBillToAddressesFromParty = useCallback(
    (
      partyCode: string,
      addressesData: BillToAddressRow[],
      mode: "clear" | "preserve",
      currentAddress?: string | null,
    ) => {
      billToAddressesRef.current = addressesData;
      billToAddressesLoadedForRef.current = partyCode;
      const nextAddressOptions = addressesData.map((addr) => ({
        value: String(addr.id),
        label: addr.address,
      }));
      setAddressOptions(nextAddressOptions);

      const selectedAddressId = resolveBillToAddressSelection(
        addressesData,
        mode,
        currentAddress,
      );
      form.setFieldValue("address", selectedAddressId);

      const primaryAddress = addressesData.find(
        (a) => String(a.address_type || "").toUpperCase() === "PRIMARY",
      );
      const selectedAddress =
        addressesData.find((a) => String(a.id) === selectedAddressId) ??
        primaryAddress ??
        addressesData.find((a) => a.state_id != null || a.gst_id != null);

      setBillToGstUnregistered(
        String(selectedAddress?.gst_registration_status ?? "")
          .trim()
          .toLowerCase() === "unregistered",
      );

      if (isGstInvoiceUser || isKenyaUser) {
        if (isGstInvoiceUser) {
          const addrForState =
            selectedAddress?.state_id != null
              ? selectedAddress
              : primaryAddress || addressesData.find((a) => a.state_id != null);
          if (addrForState?.state_id != null) {
            form.setFieldValue("state", String(addrForState.state_id));
          }
        }

        const addrForGst =
          selectedAddress?.gst_id != null
            ? selectedAddress
            : primaryAddress ||
              addressesData.find((a) => a.gst_id != null || a.pan_no != null);
        const gstOrPan =
          addrForGst?.gst_id != null && String(addrForGst.gst_id).trim() !== ""
            ? String(addrForGst.gst_id)
            : addrForGst?.pan_no != null &&
                String(addrForGst.pan_no).trim() !== ""
              ? String(addrForGst.pan_no)
              : "";
        if (gstOrPan) {
          form.setFieldValue("gstn", gstOrPan);
        }
      }
    },
    [form, isGstInvoiceUser, isKenyaUser],
  );
  const applyBillToAddressesFromPartyRef = useRef(
    applyBillToAddressesFromParty,
  );
  applyBillToAddressesFromPartyRef.current = applyBillToAddressesFromParty;

  // When Bill To is set from job/house invoice navigation (no SearchableSelect
  // originalData), fetch via conditional-list and apply addresses_data state/GSTN.
  // Always search by customer_code (never bare numeric PK / id).
  useEffect(() => {
    const billTo = String(form.values.bill_to ?? "").trim();
    if (!billTo) return;
    if (!isCustomerMasterCode(billTo)) return;
    if (billToAddressesLoadedForRef.current === billTo) return;

    // Same endpoint as Bill To SearchableSelect (clear + search again).
    const endpoint = isAgentInvoice ? URL.agent : URL.allCustomers;
    let cancelled = false;

    void (async () => {
      try {
        const results = await cachedSearch(endpoint, billTo);
        if (cancelled) return;
        if (!Array.isArray(results) || results.length === 0) return;

        const matched =
          (results as Record<string, unknown>[]).find(
            (row) => String(row.customer_code ?? "").trim() === billTo,
          ) ?? null;
        if (!matched) return;

        const addressesData = readAddressesDataFromParty(matched);
        if (addressesData.length === 0) return;
        if (cancelled) return;
        if (String(form.values.bill_to ?? "").trim() !== billTo) return;

        applyBillToAddressesFromPartyRef.current(
          billTo,
          addressesData,
          "preserve",
          form.values.address,
        );
      } catch (error) {
        console.error("Error loading Bill To addresses:", error);
      }
    })();

    return () => {
      cancelled = true;
    };
    // form.values.address intentionally omitted: preserve snapshot at fetch start via closure + re-check bill_to
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.bill_to, isAgentInvoice, isCreditNoteFlow, location.key]);

  // Populate form from house (HAWB) state: shipper/Bill To/address and house charges → invoice charges
  useEffect(() => {
    // After POST, we rehydrate charges from API response. Avoid re-applying the initial
    // navigation (house) charges, which would overwrite the response values.
    // Edit/view must not apply house defaults either: a late ROE fetch would
    // replace the saved invoice rate (for example 98.0306) with 1.
    if (isEditOrViewMode || invoiceIsPosted || isPosting) return;
    if (chargesPrefilledFromJobRef.current) return;
    const hawbDetails =
      location.state?.hawbDetails || location.state?.housingDetails || [];
    const isAgent =
      (location.state as { is_agent?: boolean } | null)?.is_agent === true;
    const job = (
      location.state as {
        job?: Record<string, unknown>;
      } | null
    )?.job;
    const jobHousingArr = Array.isArray(
      (job as { housing_details?: unknown[] } | undefined)?.housing_details,
    )
      ? ((job as { housing_details: Array<Record<string, unknown>> })
          .housing_details ?? [])
      : [];
    const jobHouse0 = jobHousingArr.length > 0 ? jobHousingArr[0] : undefined;

    if (Array.isArray(hawbDetails) && hawbDetails.length > 0) {
      // Get the first HAWB detail
      const firstHawb = hawbDetails[0];

      if (firstHawb) {
        const firstHawbRec = firstHawb as Record<string, unknown>;

        if (isAgent && job) {
          // Agent invoice: default billing currency USD, Bill To = origin/destination agent
          form.setFieldValue("currency", "USD");
          void ensureRoeForCurrency("USD").then((roe) => {
            const usable = acceptForeignExchangeRate(roe);
            form.setFieldValue("roe", usable);
            if (usable == null) {
              form.setFieldError("roe", ROE_REQUIRED_FIELD);
            } else {
              form.clearFieldError("roe");
            }
          });
          const agentCode = pickCustomerMasterCodeFromRecords(
            [
              (job ?? null) as Record<string, unknown> | null,
              firstHawbRec,
              jobHouse0,
            ],
            [
              "agent_code",
              "origin_agent",
              "destination_agent",
              "destination_agent_code",
              "agent_customer_code",
            ],
          );
          const agentNamePick = pickFirstTrimmedCode(
            [
              (job ?? null) as Record<string, unknown> | null,
              firstHawbRec,
              jobHouse0,
            ],
            [
              "agent_name",
              "origin_agent_name",
              "destination_agent_name",
              "agent_display_name",
            ],
          );
          // Set display name before code so ocean export job invoice (Bill To agent) avoids a transient code-only Bill To hint.
          if (agentNamePick) setBillToDisplayName(agentNamePick);
          if (agentCode) {
            billToAddressesLoadedForRef.current = "";
            setAddressOptions([]);
            form.setFieldValue("bill_to", agentCode);
          }
          const agentAddressRaw =
            firstHawbRec?.origin_agent_address ??
            firstHawbRec?.agent_address ??
            jobHouse0?.agent_address ??
            jobHouse0?.origin_agent_address;
          if (
            typeof agentAddressRaw === "string" &&
            agentAddressRaw.trim() !== ""
          ) {
            form.setFieldValue("address", agentAddressRaw);
          }
        } else {
          // Customer invoice: by default Bill To = shipper, but allow ocean import to use consignee when requested
          if (defaultBranchCurrency) {
            form.setFieldValue("currency", defaultBranchCurrency);
            void ensureRoeForCurrency(defaultBranchCurrency).then((roe) => {
              if (roe !== null && roe !== undefined) {
                form.setFieldValue("roe", roe);
              }
            });
          }

          const partyRecords = [
            firstHawbRec,
            jobHouse0,
            (job ?? null) as Record<string, unknown> | null,
          ];

          const applyCustomerBillTo = (opts: {
            address?: unknown;
            codeKeys: string[];
            name?: unknown;
            nameLookupQuery?: string;
          }) => {
            // House supplies Bill To code/name + address text only.
            // State / GSTN / PAN come from conditional-list addresses_data (no house fallbacks).
            const addr = opts.address;
            if (typeof addr === "string" && addr.trim() !== "") {
              form.setFieldValue("address", addr);
            }

            const code = pickCustomerMasterCodeFromRecords(
              partyRecords,
              opts.codeKeys,
            );

            if (opts.name) {
              setBillToDisplayName(String(opts.name));
            }

            // Do not carry house GST/state — wait for conditional-list addresses_data.
            if (isGstInvoiceUser) form.setFieldValue("state", "");
            if (isGstInvoiceUser || isKenyaUser) form.setFieldValue("gstn", "");

            const applyMatchedParty = (matched: Record<string, unknown>) => {
              const lookedUp = resolveCustomerMasterCode(
                matched?.customer_code,
              );
              if (!lookedUp) return;
              billToAddressesLoadedForRef.current = "";
              setAddressOptions([]);
              form.setFieldValue("bill_to", lookedUp);
              const lookedUpName = String(
                matched?.customer_name ?? opts.name ?? "",
              ).trim();
              if (lookedUpName) setBillToDisplayName(lookedUpName);
              const addressesData = readAddressesDataFromParty(matched);
              if (addressesData.length > 0) {
                applyBillToAddressesFromParty(
                  lookedUp,
                  addressesData,
                  "preserve",
                  typeof addr === "string" ? addr : form.values.address,
                );
              }
            };

            if (code) {
              billToAddressesLoadedForRef.current = "";
              setAddressOptions([]);
              form.setFieldValue("bill_to", code);
              // Address list + state/GSTN loaded by Bill To conditional-list effect.
            } else if (opts.nameLookupQuery) {
              const query = opts.nameLookupQuery.trim();
              if (query) {
                void (async () => {
                  try {
                    const results = await cachedSearch(
                      URL.allCustomers,
                      query,
                    );
                    if (!Array.isArray(results) || results.length === 0) return;
                    const normalized = query.toLowerCase();
                    const matched =
                      (results as Record<string, unknown>[]).find(
                        (row) =>
                          String(row.customer_name ?? "")
                            .trim()
                            .toLowerCase() === normalized,
                      ) ?? (results[0] as Record<string, unknown>);
                    if (
                      String(form.values.bill_to ?? "").trim() !== "" &&
                      isCustomerMasterCode(form.values.bill_to)
                    ) {
                      return;
                    }
                    applyMatchedParty(matched);
                  } catch (err) {
                    console.error(
                      "Error resolving Bill To customer code from party name:",
                      err,
                    );
                  }
                })();
              }
            }
          };

          if (invoiceBillToParty === "billing_customer") {
            const name = firstNonEmptyString(
              firstHawbRec.billing_customer_name,
              jobHouse0?.billing_customer_name,
            );
            applyCustomerBillTo({
              address: firstNonEmptyString(
                firstHawbRec.billing_customer_address,
                jobHouse0?.billing_customer_address,
              ),
              codeKeys: ["billing_customer_code", "customer_code"],
              name,
              nameLookupQuery: name,
            });
          } else if (invoiceBillToParty === "notify") {
            const name = firstNonEmptyString(
              firstHawbRec.notify1_customer_name,
              firstHawbRec.notify_customer1_name,
              firstHawbRec.notify_customer_name,
              firstHawbRec.notify_customer,
              jobHouse0?.notify1_customer_name,
              jobHouse0?.notify_customer1_name,
            );
            applyCustomerBillTo({
              address: firstNonEmptyString(
                firstHawbRec.notify1_customer_address,
                firstHawbRec.notify_customer1_address,
                firstHawbRec.notify_customer_address,
                jobHouse0?.notify1_customer_address,
                jobHouse0?.notify_customer1_address,
              ),
              codeKeys: [
                "notify1_customer_code",
                "notify_customer1_code",
                "notify_customer_code",
                "customer_code",
              ],
              name,
              nameLookupQuery: name,
            });
          } else if (invoiceBillToParty === "consignee") {
            applyCustomerBillTo({
              address: firstHawbRec.consignee_address,
              codeKeys: ["consignee_code", "customer_code"],
              name: (firstHawb as { consignee_name?: string }).consignee_name,
              nameLookupQuery: (firstHawb as { consignee_name?: string })
                .consignee_name,
            });
          } else if (invoiceBillToParty === "forwarder") {
            const name = firstNonEmptyString(
              firstHawbRec.forwarder_name,
              jobHouse0?.forwarder_name,
            );
            applyCustomerBillTo({
              address: firstNonEmptyString(
                firstHawbRec.forwarder_address,
                jobHouse0?.forwarder_address,
              ),
              codeKeys: ["forwarder_code", "customer_code"],
              name,
              nameLookupQuery: name,
            });
          } else {
            // Default / shipper
            applyCustomerBillTo({
              address: firstHawb.shipper_address,
              codeKeys: ["shipper_code", "customer_code"],
              name: firstHawb.shipper_name,
              nameLookupQuery: firstHawb.shipper_name
                ? String(firstHawb.shipper_name)
                : undefined,
            });
          }
        }

        // Party state — applied in the effect once state dropdown master has loaded.

        // Set shipment_no: when from Air Export Job use job.id, else use firstHawb.shipment_id
        if (isFromAirExportJob) {
          form.setFieldValue(
            "shipment_no",
            String((job as { job_id: number }).job_id),
          );
        } else if (firstHawb.shipment_id) {
          form.setFieldValue("shipment_no", String(firstHawb.shipment_id));
        }
        const newChargeShipmentId =
          String(
            isFromAirExportJob
              ? ((job as { job_id?: unknown })?.job_id ?? "")
              : (firstHawb.shipment_id ?? ""),
          ).trim() || undefined;

        // Map house charges → invoice lines.
        // Agent master: Collect from every house. Agent house: only that house.
        // Customer: form `charges`, else mbl_charges / mawb_charges from job API.
        const chargesSource: unknown[] = (() => {
          if (documentType === "CRN") return [];
          if (isAgent) {
            return resolveAgentInvoiceCollectCharges({
              fromHouseLevel: isFromHouseLevel,
              navHouses: hawbDetails as Array<Record<string, unknown>>,
              jobHouses: jobHousingArr,
            });
          }
          return getHousingChargeArray(
            firstHawb as unknown as Record<string, unknown>,
          );
        })();

        if (chargesSource.length > 0) {
          // Wait for currency master so house currency ids (e.g. 68) resolve to codes (USD)
          // and house ROE/currency are not wiped before lookup data exists.
          if (isCurrencyLoading || !Array.isArray(currencyData) || currencyData.length === 0) {
            return;
          }
          void (async () => {
            // Agent: header billing currency defaults to USD (see agent useEffect); each charge keeps its own currency from the job.
            const billingCurrency = isAgent
              ? "USD"
              : defaultBranchCurrency || form.values.currency || "";
            const headerCode = billingCurrency.trim().toUpperCase();
            const headerRoe = billingCurrency
              ? await ensureRoeForCurrency(billingCurrency)
              : null;
            const currencyRows = (
              Array.isArray(currencyData) ? currencyData : []
            ) as {
              id?: number;
              code?: string;
              currency_code?: string;
            }[];

            const mappedCharges = await Promise.all(
              (chargesSource as any[]).map(async (charge: any) => {
                const unitDetails = charge.unit_details as
                  { unit_code?: string; unit_id?: number } | undefined;
                const unitCode = String(
                  charge.unit_code ??
                    charge.unit_input ??
                    unitDetails?.unit_code ??
                    "",
                ).trim();
                const currencyDetails = charge.currency_details as
                  { currency_id?: number; currency_code?: string } | undefined;
                const rawCurrencyId =
                  charge.currency_id ??
                  currencyDetails?.currency_id ??
                  (typeof charge.currency === "number"
                    ? charge.currency
                    : /^\d+$/.test(String(charge.currency ?? "").trim())
                      ? charge.currency
                      : null);
                // House section values first: currency_details / non-numeric code / id lookup.
                let currency = String(
                  currencyDetails?.currency_code ??
                    charge.currency_code ??
                    (typeof charge.currency === "string" &&
                    !/^\d+$/.test(charge.currency)
                      ? charge.currency
                      : "") ??
                    "",
                )
                  .trim()
                  .toUpperCase();
                if (
                  (!currency || /^\d+$/.test(currency)) &&
                  rawCurrencyId != null
                ) {
                  currency = lookupInvoiceCurrencyCodeById(
                    String(rawCurrencyId),
                    currencyRows,
                  );
                }
                const unit_id =
                  charge.unit_id != null && String(charge.unit_id).trim() !== ""
                    ? String(charge.unit_id)
                    : charge.unit != null && String(charge.unit).trim() !== ""
                      ? String(charge.unit)
                      : unitDetails?.unit_id != null
                        ? String(unitDetails.unit_id)
                        : "";
                const currency_id =
                  rawCurrencyId != null && String(rawCurrencyId).trim() !== ""
                    ? String(rawCurrencyId)
                    : "";

                const noOfUnit = parseNoOfUnitForPayload(charge.no_of_unit);
                const amountPerUnit =
                  charge.amount_per_unit != null
                    ? typeof charge.amount_per_unit === "number"
                      ? charge.amount_per_unit
                      : parseFloat(charge.amount_per_unit)
                    : null;
                const branchBase =
                  defaultBranchCurrency?.trim().toUpperCase() ?? "";
                const chargeIsBranchCurrency = isChargeBranchCurrency(
                  currency,
                  currency_id,
                  defaultBranchCurrency,
                  defaultBranchCurrencyId,
                );
                if (!currency && chargeIsBranchCurrency && branchBase) {
                  currency = branchBase;
                }

                // Prefer exact ROE from house; only fetch when house ROE is missing.
                const houseRoe =
                  charge.roe != null && String(charge.roe).trim() !== ""
                    ? typeof charge.roe === "number"
                      ? charge.roe
                      : parseFloat(String(charge.roe))
                    : null;
                const houseRoeValid =
                  houseRoe != null &&
                  Number.isFinite(houseRoe) &&
                  houseRoe > 0
                    ? houseRoe
                    : null;

                const roeVal = await (async (): Promise<number | null> => {
                  if (chargeIsBranchCurrency) return 1;
                  if (houseRoeValid != null) return houseRoeValid;
                  if (!currency) return null;
                  if (currency === headerCode) {
                    const usableHeader = acceptForeignExchangeRate(headerRoe);
                    if (usableHeader != null) return usableHeader;
                  }
                  return acceptForeignExchangeRate(
                    await ensureRoeForCurrency(currency),
                  );
                })();

                let amount: number | null =
                  charge.amount != null
                    ? typeof charge.amount === "number"
                      ? charge.amount
                      : parseFloat(String(charge.amount))
                    : null;
                let amountInLocal: number | null =
                  charge.amount_in_local != null
                    ? typeof charge.amount_in_local === "number"
                      ? charge.amount_in_local
                      : parseFloat(String(charge.amount_in_local))
                    : charge.sell_local_amount != null
                      ? typeof charge.sell_local_amount === "number"
                        ? charge.sell_local_amount
                        : parseFloat(String(charge.sell_local_amount))
                      : null;
                let headerAmt: number | null =
                  (charge.amount_in_header ?? charge.header_amount) != null
                    ? typeof (
                        charge.amount_in_header ?? charge.header_amount
                      ) === "number"
                      ? (charge.amount_in_header ?? charge.header_amount)
                      : parseFloat(
                          String(
                            charge.amount_in_header ?? charge.header_amount,
                          ),
                        )
                    : null;

                if (
                  noOfUnit != null &&
                  noOfUnit > 0 &&
                  amountPerUnit != null &&
                  amountPerUnit > 0
                ) {
                  const calcAmount = clampCurrencyAmount(
                    noOfUnit * amountPerUnit,
                    currency,
                  );
                  if (calcAmount != null) amount = calcAmount;
                  if (
                    amount != null &&
                    amount > 0 &&
                    roeVal != null &&
                    roeVal > 0
                  ) {
                    const calcLocal = clampLocalAmount(amount * roeVal);
                    if (calcLocal != null) amountInLocal = calcLocal;
                  }
                }
                {
                  const billCurr =
                    billingCurrency || (form.values.currency ?? "").trim();
                  const fromHeader = calcChargeHeaderAmount(
                    {
                      amount,
                      amount_in_local: amountInLocal,
                      currency,
                    },
                    billCurr,
                    headerRoe,
                  );
                  if (fromHeader != null) headerAmt = fromHeader;
                }

                // Prefer charge master id from house; do not fall back to mbl/mawb row id.
                const masterChargeId =
                  charge.charge_id != null &&
                  String(charge.charge_id).trim() !== ""
                    ? Number(charge.charge_id)
                    : null;

                return {
                  charge_id:
                    masterChargeId != null && Number.isFinite(masterChargeId)
                      ? masterChargeId
                      : null,
                  charge_name: charge.charge_name
                    ? String(charge.charge_name)
                    : "",
                  charge_master_name: charge.charge_name
                    ? String(charge.charge_name)
                    : "",
                  shipment_id:
                    charge.shipment_id != null &&
                    String(charge.shipment_id).trim() !== ""
                      ? String(charge.shipment_id)
                      : charge.shipment_no != null &&
                          String(charge.shipment_no).trim() !== ""
                        ? String(charge.shipment_no)
                        : firstHawb.shipment_id
                          ? String(firstHawb.shipment_id)
                          : null,
                  shipper_id:
                    charge.shipper_id != null
                      ? String(charge.shipper_id)
                      : charge.shipper_code != null
                        ? String(charge.shipper_code)
                        : (firstHawb as { shipper_code?: string }).shipper_code
                          ? String(
                              (firstHawb as { shipper_code: string })
                                .shipper_code,
                            )
                          : "",
                  unit_code: unitCode,
                  unit_id,
                  no_of_unit: noOfUnit,
                  currency,
                  currency_id,
                  roe: roeVal,
                  amount_per_unit: clampCurrencyAmount(
                    Number.isFinite(amountPerUnit as number)
                      ? (amountPerUnit as number)
                      : null,
                    currency,
                  ),
                  amount: clampCurrencyAmount(
                    Number.isFinite(amount as number)
                      ? (amount as number)
                      : null,
                    currency,
                  ),
                  header_amount: clampHeaderAmount(
                    Number.isFinite(headerAmt as number)
                      ? (headerAmt as number)
                      : null,
                    billingCurrency || form.values.currency,
                  ),
                  amount_in_local: clampLocalAmount(
                    Number.isFinite(amountInLocal as number)
                      ? (amountInLocal as number)
                      : null,
                  ),
                  tax_code: charge.tax_code ? String(charge.tax_code) : "",
                  dr_cr:
                    (charge as any).dr_cr === "Dr" ? "Dr" : chargeDefaultDrCr,
                };
              }),
            );
            form.setFieldValue("charges", mappedCharges);
            chargesPrefilledFromJobRef.current = true;
            mappedCharges.forEach((c, idx) => {
              chargeUnitsByIndexRef.current[idx] =
                `${c.amount_per_unit ?? ""}|${c.no_of_unit ?? ""}`;
            });

            const jobServiceIdForSac =
              (location.state as { job?: { service_id?: number } })?.job
                ?.service_id ?? null;
            if (
              needsEffectiveSac &&
              jobServiceIdForSac &&
              mappedCharges.some((c: ChargeItem) => c.charge_id != null)
            ) {
              const chargesWithIds = mappedCharges
                .map((c, idx) => ({ charge: c, originalIdx: idx }))
                .filter(({ charge }) => charge.charge_id != null);

              const items = chargesWithIds.map(({ charge }) => ({
                charge_id: charge.charge_id!,
                service_id: jobServiceIdForSac,
              }));

              fetchGetEffectiveSac(
                items,
                isAgent ? { agent: true } : undefined,
              ).then((data) => {
                data.forEach((item, responseIdx) => {
                  const originalIdx = chargesWithIds[responseIdx]?.originalIdx;
                  if (
                    originalIdx !== undefined &&
                    item.sac_code != null &&
                    item.sac_code !== ""
                  ) {
                    form.setFieldValue(
                      `charges.${originalIdx}.tax_code`,
                      item.sac_code,
                    );
                    if (showGstTax) {
                      applyGstRatesForChargeIndex(originalIdx, item.sac_code);
                    }
                  }
                });
              });
            }

            if (
              applyVat &&
              jobServiceIdForSac &&
              mappedCharges.some((c: ChargeItem) => c.charge_id != null)
            ) {
              const chargesWithIds = mappedCharges
                .map((c, idx) => ({ charge: c, originalIdx: idx }))
                .filter(({ charge }) => charge.charge_id != null);

              Promise.all(
                chargesWithIds.map(({ charge }) =>
                  fetchGstRatesByStateSac({
                    vat: true,
                    charge_id: charge.charge_id!,
                    service_id: jobServiceIdForSac,
                  })
                    .then((res) => ({ rates: parseVatRatesPayload(res) }))
                    // One charge 404 must not block VAT % on mapped charges.
                    .catch(() => ({ rates: null as VatRates | null })),
                ),
              ).then((results) => {
                const rateByIdx = new Map<number, number>();
                results.forEach(({ rates }, responseIdx) => {
                  const originalIdx = chargesWithIds[responseIdx]?.originalIdx;
                  if (originalIdx !== undefined && rates?.vat_percent != null) {
                    rateByIdx.set(originalIdx, rates.vat_percent);
                  }
                });
                if (rateByIdx.size === 0) return;

                // Prefer live form charges; fall back to mappedCharges if form
                // has not committed prefill yet (avoids replacing with []).
                const currentCharges =
                  form.values.charges.length === mappedCharges.length
                    ? form.values.charges
                    : mappedCharges;

                form.setFieldValue(
                  "charges",
                  currentCharges.map((c, idx) => {
                    const rate = rateByIdx.get(idx);
                    return rate != null ? { ...c, tax_rate: rate } : c;
                  }),
                );
              });
            }
          })();
        } else {
          void (async () => {
            const branchCurrency = isAgent
              ? ""
              : defaultBranchCurrency || form.values.currency || "";
            const branchRoe =
              !isAgent && branchCurrency
                ? await ensureRoeForCurrency(branchCurrency)
                : null;
            form.setFieldValue("charges", [
              {
                charge_id: null,
                charge_name: "",
                charge_master_name: "",
                shipment_id: newChargeShipmentId,
                unit_code: "",
                unit_id: "",
                no_of_unit: null,
                currency: branchCurrency,
                currency_id: isAgent ? "" : defaultBranchCurrencyId || "",
                billing_currency: null,
                roe: branchRoe,
                amount_per_unit: null,
                amount: null,
                header_amount: null,
                amount_in_local: null,
                tax_code: "",
                dr_cr: chargeDefaultDrCr,
              },
            ]);
          })();
        }
      }
    } else {
      if (isFromAirExportJob && job && (job as { id?: number }).id != null) {
        form.setFieldValue("shipment_no", String((job as { id: number }).id));
      }
      const newChargeShipmentId =
        String(
          isFromAirExportJob && job && (job as { id?: number }).id != null
            ? (job as { id: number }).id
            : (form.values.shipment_no ?? ""),
        ).trim() || undefined;
      form.setFieldValue("charges", [
        {
          charge_id: null,
          charge_name: "",
          charge_master_name: "",
          shipment_id: newChargeShipmentId,
          unit_code: "",
          no_of_unit: null,
          currency: "",
          billing_currency: null,
          roe: null,
          amount_per_unit: null,
          amount: null,
          header_amount: null,
          amount_in_local: null,
          tax_code: "",
          dr_cr: chargeDefaultDrCr,
        },
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    location.key,
    location.state?.is_agent,
    invoiceBillToParty,
    location.state?.job,
    location.state?.hawbDetails,
    location.state?.housingDetails,
    isFromAirExportJob,
    isFromHouseLevel,
    isCurrencyLoading,
    currencyData,
  ]);

  // When opening invoice view screen from Accounts table (route has :id), fetch latest invoice details
  const { data: invoiceViewFetchRes, isFetching: invoiceViewFetchLoading } =
    useQuery({
      queryKey: [
        "invoice-view",
        invoiceId,
        isReverseInvoiceNavigation ? "reverse_invoice_id" : "invoice_id",
        location.key,
      ],
      enabled: Boolean(
        isEditOrViewMode &&
        invoiceId &&
        location.key &&
        !skipInvoiceDetailFetch,
      ),
      queryFn: async () => getAPICall(`${URL.invoice}${invoiceId}`, API_HEADER),
      staleTime: 5 * 60 * 1000,
      refetchOnMount: true,
      refetchOnReconnect: true,
    });

  useEffect(() => {
    if (!isEditOrViewMode || !invoiceId) return;
    const payload = invoiceViewFetchRes as any;
    const raw = payload?.data?.data ?? payload?.data ?? payload;
    const data = Array.isArray(raw) ? raw[0] : raw;
    if (data && typeof data === "object" && !Array.isArray(data)) {
      setInvoiceDataFromApi(data as InvoiceDataFromApi);
    } else {
      setInvoiceDataFromApi(null);
    }
  }, [invoiceId, isEditOrViewMode, invoiceViewFetchRes]);

  // Seed document header + PDF action as soon as edit/view opens (house list, unposted list, URL :id)
  useEffect(() => {
    if (!isEditOrViewMode) return;
    const partial =
      invoiceDataFromApi ?? getInvoiceDataFromLocationState(location.state);
    const resolvedId = resolveInvoiceRecordId(
      partial as Record<string, unknown> | undefined,
      invoiceId,
    );
    if (!resolvedId) return;
    setSaveResponse((prev) => ({
      id: resolvedId,
      customer_id:
        prev?.customer_id ??
        (partial as InvoiceDataFromApi | undefined)?.customer_id,
      document_no:
        prev?.document_no ??
        String((partial as InvoiceDataFromApi | undefined)?.document_no ?? ""),
      status:
        prev?.status ??
        String(
          (partial as InvoiceDataFromApi | undefined)?.status ?? "UNPOSTED",
        ),
    }));
  }, [
    isEditOrViewMode,
    invoiceId,
    invoiceDataFromApi,
    location.state,
    location.key,
  ]);

  // Populate form from invoice data when navigating from Accounts (edit/view)
  useEffect(() => {
    const invoiceData = (invoiceDataFromApi ??
      getInvoiceDataFromLocationState(location.state)) as
      InvoiceDataFromApi | undefined;
    if (!invoiceData || !isEditOrViewMode) return;

    const documentDate = parseInvoiceDate(invoiceData.document_date ?? null);
    const dueDate =
      parseInvoiceDate(invoiceData.due_date ?? null) ?? documentDate;

    setBillToDisplayName(invoiceData.bill_to_name ?? null);
    // Set saveResponse so Update Invoice is shown and PUT is used when editing
    const resolvedId = resolveInvoiceRecordId(
      invoiceData as Record<string, unknown>,
      invoiceId,
    );
    setSaveResponse({
      id: resolvedId,
      customer_id: invoiceData.customer_id,
      document_no: invoiceData.document_no ?? "",
      status: invoiceData.status ?? "UNPOSTED",
    });
    const statusUpper = (invoiceData.status ?? "").toUpperCase();
    setInvoiceIsPosted(statusUpper === "POSTED");
    setHasSez(Boolean(invoiceData.has_sez));
    form.setValues({
      bill_to: invoiceData.bill_to ?? "",
      address: invoiceData.address ?? "",
      state: invoiceData.state_id != null ? String(invoiceData.state_id) : "",
      gstn: invoiceData.gstn ?? "",
      shipment_no: invoiceData.shipment_no ?? "",
      daybook_id:
        invoiceData.day_book_id != null
          ? String(invoiceData.day_book_id)
          : invoiceData.daybook_id != null
            ? String(invoiceData.daybook_id)
            : "",
      document_date: documentDate,
      due_date: dueDate,
      currency: invoiceData.currency_code ?? "",
      roe:
        invoiceData.roe != null
          ? typeof invoiceData.roe === "string"
            ? parseFloat(invoiceData.roe)
            : invoiceData.roe
          : null,
      narration: invoiceData.narration ?? "",
      irn_no: readIrnNoFromInvoiceData(invoiceData) ?? "",
      fapiao_no: invoiceData.fapiao_no ?? "",
      charges:
        invoiceData.charges && invoiceData.charges.length > 0
          ? invoiceData.charges.map((c: any) => {
              const chargeCodeUpper = String(c.charge_code ?? "")
                .trim()
                .toUpperCase();
              const isTaxRow =
                c.is_tax_row === true ||
                chargeCodeUpper === "IGST" ||
                chargeCodeUpper === "CGST" ||
                chargeCodeUpper === "SGST" ||
                chargeCodeUpper === "VAT";

              const parseNullableNumber = (v: unknown): number | null => {
                if (v == null || v === "") return null;
                const n = typeof v === "number" ? v : parseFloat(String(v));
                return Number.isFinite(n) ? n : null;
              };

              return {
                id: c.id != null ? Number(c.id) : null,
                charge_id: c.charge_id != null ? Number(c.charge_id) : null,
                charge_code: c.charge_code ?? "",
                charge_name: c.charge_name ?? "",
                charge_master_name: c.charge_name ?? "",
                shipment_id: c.shipment_id
                  ? String(c.shipment_id)
                  : c.shipment_no
                    ? String(c.shipment_no)
                    : "",
                shipper_id: c.shipper_id ?? "",
                unit_id:
                  c.unit_id != null && String(c.unit_id).trim() !== ""
                    ? String(c.unit_id)
                    : (() => {
                        const unitCode = String(c.unit_code ?? "").trim();
                        if (!unitCode) return "";
                        const opt = unitOptions.find(
                          (o) =>
                            String(o.value).trim().toUpperCase() ===
                              unitCode.toUpperCase() ||
                            String(o.label).trim().toUpperCase() ===
                              unitCode.toUpperCase(),
                        );
                        return opt?.value ?? "";
                      })(),
                unit_code: c.unit_code ?? "",
                no_of_unit: parseNoOfUnitForPayload(c.no_of_unit),
                currency_id:
                  c.currency_id != null && String(c.currency_id).trim() !== ""
                    ? String(c.currency_id)
                    : (() => {
                        const code = String(c.currency_code ?? "").trim();
                        if (!code) return "";
                        const opt = currencyOptions.find(
                          (o) =>
                            String(o.label).trim().toUpperCase() ===
                              code.toUpperCase() ||
                            String(o.value).trim().toUpperCase() ===
                              code.toUpperCase(),
                        );
                        return opt?.value ?? "";
                      })(),
                currency: c.currency_code ?? "",
                roe:
                  c.roe != null
                    ? typeof c.roe === "string"
                      ? parseFloat(c.roe)
                      : c.roe
                    : null,
                amount_per_unit:
                  c.amount_per_unit != null
                    ? clampCurrencyAmount(
                        typeof c.amount_per_unit === "string"
                          ? parseFloat(c.amount_per_unit)
                          : c.amount_per_unit,
                        c.currency_code,
                      )
                    : null,
                amount:
                  c.amount != null
                    ? clampCurrencyAmount(
                        typeof c.amount === "string"
                          ? parseFloat(c.amount)
                          : c.amount,
                        c.currency_code,
                      )
                    : null,
                header_amount:
                  c.amount_in_header != null
                    ? clampHeaderAmount(
                        typeof c.amount_in_header === "string"
                          ? parseFloat(c.amount_in_header)
                          : c.amount_in_header,
                        invoiceData.currency_code,
                      )
                    : null,
                amount_in_local:
                  c.amount_in_local != null
                    ? clampLocalAmount(
                        typeof c.amount_in_local === "string"
                          ? parseFloat(c.amount_in_local)
                          : c.amount_in_local,
                      )
                    : null,
                tax_code: c.tax_code ?? "",
                dr_cr:
                  (c as any).dr_cr === "Dr" || (c as any).Dr_Cr === "Dr"
                    ? "Dr"
                    : chargeDefaultDrCr,
                is_tax_row: isTaxRow,
                igst_rate: parseNullableNumber(c.igst_rate),
                cgst_rate: parseNullableNumber(c.cgst_rate),
                sgst_rate: parseNullableNumber(c.sgst_rate),
                igst: isTaxRow ? null : parseSavedGstAmount(c.igst),
                cgst: isTaxRow ? null : parseSavedGstAmount(c.cgst),
                sgst: isTaxRow ? null : parseSavedGstAmount(c.sgst),
                tax_rate: isTaxRow
                  ? null
                  : parseNullableNumber((c as { tax_rate?: unknown }).tax_rate),
                tax_amount: isTaxRow
                  ? null
                  : clampLocalAmount(
                      parseNullableNumber(
                        (c as { tax_amount?: unknown }).tax_amount,
                      ),
                    ),
              };
            })
          : form.values.charges.length > 0
            ? form.values.charges
            : [
                {
                  charge_id: null,
                  charge_name: "",
                  charge_master_name: "",
                  shipment_id:
                    String(invoiceData.shipment_no ?? "").trim() || undefined,
                  unit_code: "",
                  unit_id: "",
                  no_of_unit: null,
                  currency: "",
                  currency_id: "",
                  roe: null,
                  amount_per_unit: null,
                  amount: null,
                  header_amount: null,
                  amount_in_local: null,
                  tax_code: "",
                  dr_cr: chargeDefaultDrCr,
                },
              ],
    });
    const sacByChargeId = new Map<number, string>();
    (Array.isArray(invoiceData.charges) ? invoiceData.charges : []).forEach(
      (c: {
        id?: number | string | null;
        tax_code?: string | null;
        is_tax_row?: boolean;
      }) => {
        const sac = String(c.tax_code ?? "").trim();
        if (c.id == null || !sac || c.is_tax_row === true) return;
        sacByChargeId.set(Number(c.id), sac);
      },
    );
    savedChargeGstRef.current = {
      stateId: invoiceData.state_id != null ? String(invoiceData.state_id) : "",
      sacByChargeId,
    };
    const parsedHeaderRoe =
      invoiceData.roe != null
        ? typeof invoiceData.roe === "string"
          ? parseFloat(invoiceData.roe)
          : invoiceData.roe
        : null;
    const headerCurrencyCode = String(invoiceData.currency_code ?? "")
      .trim()
      .toUpperCase();
    if (
      headerCurrencyCode &&
      parsedHeaderRoe != null &&
      Number.isFinite(parsedHeaderRoe)
    ) {
      roeCacheRef.current.set(headerCurrencyCode, parsedHeaderRoe);
    }
    if (invoiceData.charges && Array.isArray(invoiceData.charges)) {
      invoiceData.charges.forEach(
        (c: { currency_code?: string; roe?: string | number }) => {
          const code = String(c.currency_code ?? "")
            .trim()
            .toUpperCase();
          const roe =
            c.roe != null
              ? typeof c.roe === "string"
                ? parseFloat(c.roe)
                : c.roe
              : null;
          if (code && roe != null && Number.isFinite(roe)) {
            roeCacheRef.current.set(code, roe);
          }
        },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceDataFromApi, isEditOrViewMode, location.state, location.key]);

  // Fetch GST rates by State + SAC (customer) or sac_code + agent:true (India agent)
  useEffect(() => {
    if (!showGstTax) {
      setGstRatesLoadingByIndex({});
      return;
    }

    const stateId = form.values.state ? Number(form.values.state) : null;
    if (
      !applyAgentGstRates &&
      applyGst &&
      (!stateId || Number.isNaN(stateId))
    ) {
      // Customer GST still requires Bill To state
      setGstRatesLoadingByIndex({});
      return;
    }

    const charges = form.values.charges || [];
    const sacs = charges
      .map((c, idx) => ({
        idx,
        sac: String(c.tax_code || "").trim(),
        isTaxRow: c.is_tax_row === true,
        charge: c,
      }))
      // For appended tax rows, we still want to *display* SAC code but must NOT fetch GST rates.
      .filter((x) => x.sac !== "" && !x.isTaxRow);

    if (sacs.length === 0) {
      setGstRatesLoadingByIndex({});
      setGstRatesByChargeIndex({});
      return;
    }

    const cacheKeyFor = (sac: string) =>
      applyAgentGstRates ? `agent:${sac}` : `${stateId}:${sac}`;

    const savedGst = savedChargeGstRef.current;
    const savedRatesFor = (charge: ChargeItem, sac: string) => {
      if (!savedGst || charge.id == null) return null;
      if (savedGst.sacByChargeId.get(Number(charge.id)) !== sac) return null;
      if (!applyAgentGstRates && savedGst.stateId !== String(stateId)) {
        return null;
      }
      return gstRatesFromCharge(charge);
    };

    // Seed from charge response / cache so IGST/CGST columns can show after a
    // cancelled in-flight apply (house→invoice race with state/SAC/ROE updates).
    setGstRatesByChargeIndex((prev) => {
      let changed = false;
      const next = { ...prev };
      sacs.forEach(({ idx, sac, charge }) => {
        if (next[idx] != null) return;
        const fromCharge = gstRatesFromCharge(charge);
        if (fromCharge) {
          next[idx] = fromCharge;
          changed = true;
          return;
        }
        const cached = gstRatesCacheRef.current.get(cacheKeyFor(sac));
        if (cached) {
          next[idx] = cached;
          changed = true;
        }
      });
      return changed ? next : prev;
    });

    // Rate lookup key must NOT include localAmount — amount auto-calc would
    // retrigger forever and leave loaders stuck after cancelled fetches.
    const fetchKey = JSON.stringify({
      agent: applyAgentGstRates,
      stateId: applyAgentGstRates ? null : stateId,
      sacs: sacs.map((s) => s.sac),
    });

    const needsNetworkFetch = sacs.some(({ idx, sac, charge }) => {
      if (gstRatesByChargeIndex[idx] != null) return false;
      if (gstRatesCacheRef.current.has(cacheKeyFor(sac))) return false;
      if (gstRatesFromCharge(charge) != null) return false;
      return true;
    });

    // Same key + rates available (state or cache): rehydrate state from cache and skip network.
    // Do NOT skip when state is empty after a cancelled apply — that hid IGST columns.
    if (fetchKey === lastGstRatesFetchKeyRef.current && !needsNetworkFetch) {
      setGstRatesByChargeIndex((prev) => {
        let changed = false;
        const next = { ...prev };
        sacs.forEach(({ idx, sac, charge }) => {
          if (next[idx] != null) return;
          const cached = gstRatesCacheRef.current.get(cacheKeyFor(sac));
          if (cached) {
            next[idx] = cached;
            changed = true;
            return;
          }
          const fromCharge = gstRatesFromCharge(charge);
          if (fromCharge) {
            next[idx] = fromCharge;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
      setGstRatesLoadingByIndex((prev) => {
        if (!Object.values(prev).some(Boolean)) return prev;
        const next = { ...prev };
        sacs.forEach(({ idx }) => {
          next[idx] = false;
        });
        return next;
      });
      return;
    }

    let cancelled = false;

    // Loading only when we must wait on network AND charge has no rates yet.
    const indicesToFetch: number[] = [];
    sacs.forEach(({ idx, sac, charge }) => {
      const hasCache = gstRatesCacheRef.current.has(cacheKeyFor(sac));
      if (hasCache) return;
      if (gstRatesFromCharge(charge) == null) {
        indicesToFetch.push(idx);
      }
    });

    if (indicesToFetch.length > 0) {
      setGstRatesLoadingByIndex((prev) => {
        const next = { ...prev };
        indicesToFetch.forEach((idx) => {
          next[idx] = true;
        });
        return next;
      });
    } else {
      setGstRatesLoadingByIndex({});
    }

    Promise.all(
      sacs.map(async ({ idx, sac, charge }) => {
        const saved = savedRatesFor(charge, sac);
        if (saved) return { idx, rates: saved, fromCache: true };
        const cacheKey = cacheKeyFor(sac);
        const cached = gstRatesCacheRef.current.get(cacheKey);
        if (cached) return { idx, rates: cached, fromCache: true };

        try {
          const res = await fetchGstRatesByStateSac(
            applyAgentGstRates
              ? { sac_code: sac, agent: true }
              : { state_id: stateId as number, sac_code: sac },
          );
          const rates = parseGstRatesPayload(res);
          if (rates) gstRatesCacheRef.current.set(cacheKey, rates);
          return { idx, rates, fromCache: false };
        } catch {
          return { idx, rates: null, fromCache: false };
        }
      }),
    ).then((results) => {
      if (cancelled) return;
      setGstRatesByChargeIndex(() => {
        const next: Record<number, GstRates | null> = {};
        charges.forEach((c, idx) => {
          if (c.is_tax_row === true || !String(c.tax_code ?? "").trim()) {
            next[idx] = null;
            return;
          }
          // Keep charge-seeded rates if network returned null.
          const fromResult = results.find((r) => r.idx === idx)?.rates;
          next[idx] = fromResult ?? gstRatesFromCharge(c);
        });
        return next;
      });
      // Mark key only after rates land in React state (avoids skip-after-cancel).
      lastGstRatesFetchKeyRef.current = fetchKey;
      // Always clear loading for resolved indices (including cache hits).
      setGstRatesLoadingByIndex((prev) => {
        const next = { ...prev };
        results.forEach(({ idx }) => {
          next[idx] = false;
        });
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.values.state,
    form.values.charges,
    showGstTax,
    applyGst,
    applyAgentGstRates,
  ]);

  // When charges lack SAC, fetch effective SAC for India GST / India agent invoices (incl. SEZ)
  useEffect(() => {
    if (!needsEffectiveSac) return;

    const chargesWithIds = form.values.charges
      .map((c, originalIdx) => ({ charge: c, originalIdx }))
      .filter(
        ({ charge }) =>
          charge.is_tax_row !== true &&
          charge.charge_id != null &&
          !String(charge.tax_code ?? "").trim(),
      );
    if (!chargesWithIds.length) return;

    void (async () => {
      let serviceId = parseNumericServiceId(
        (location.state as { job?: { service_id?: number } } | null)?.job
          ?.service_id ?? null,
      );
      if (serviceId == null && isIndiaAgentInvoice) {
        const headerNo = String(form.values.shipment_no ?? "").trim();
        serviceId = await getServiceIdForSac(headerNo);
      }
      if (serviceId == null) return;

      const data = await fetchGetEffectiveSac(
        chargesWithIds.map(({ charge }) => ({
          charge_id: charge.charge_id!,
          service_id: serviceId,
        })),
        isIndiaAgentInvoice ? { agent: true } : undefined,
      );
      data.forEach((item, responseIdx) => {
        const originalIdx = chargesWithIds[responseIdx]?.originalIdx;
        if (
          originalIdx !== undefined &&
          item.sac_code != null &&
          item.sac_code !== ""
        ) {
          form.setFieldValue(`charges.${originalIdx}.tax_code`, item.sac_code);
          if (showGstTax) {
            applyGstRatesForChargeIndex(originalIdx, item.sac_code);
          }
        }
      });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    needsEffectiveSac,
    isIndiaAgentInvoice,
    hasSez,
    form.values.shipment_no,
    showGstTax,
  ]);

  // Ensure appended tax rows never carry GST rates (avoid stale cached rates causing display/calculation).
  useEffect(() => {
    const taxRowIndices = (form.values.charges || [])
      .map((c, idx) => (c.is_tax_row === true ? idx : -1))
      .filter((idx) => idx >= 0);

    if (taxRowIndices.length === 0) return;

    setGstRatesByChargeIndex((prev) => {
      const next = { ...prev };
      taxRowIndices.forEach((idx) => {
        next[idx] = null;
      });
      return next;
    });

    setGstRatesLoadingByIndex((prev) => {
      const next = { ...prev };
      taxRowIndices.forEach((idx) => {
        next[idx] = false;
      });
      return next;
    });

    setVatRatesByChargeIndex((prev) => {
      const next = { ...prev };
      taxRowIndices.forEach((idx) => {
        next[idx] = null;
      });
      return next;
    });

    setVatRatesLoadingByIndex((prev) => {
      const next = { ...prev };
      taxRowIndices.forEach((idx) => {
        next[idx] = false;
      });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.charges]);

  // Auto-calculate currency/local/billing amounts when no_of_unit or amount_per_unit changes.
  // Empty amount-per-unit / no-of-unit are treated as 0 (no fallback to previous amounts).
  // View/posted invoices display the amounts returned by the API.
  useEffect(() => {
    if (isReadOnly) return;
    const billingCurrency = (form.values.currency ?? "").trim().toUpperCase();
    const topRoe =
      form.values.roe != null && form.values.roe > 0
        ? Number(form.values.roe)
        : null;

    const updatedCharges = form.values.charges.map((charge, index) => {
      if (charge.is_tax_row === true) return charge;

      const unitsKey = `${charge.amount_per_unit ?? ""}|${charge.no_of_unit ?? ""}`;
      const prevUnitsKey = chargeUnitsByIndexRef.current[index];
      if (prevUnitsKey === unitsKey) return charge;
      chargeUnitsByIndexRef.current[index] = unitsKey;

      const derived = calcChargeAmountsFromUnits(
        charge,
        billingCurrency,
        topRoe,
      );
      if (
        derived.amount !== charge.amount ||
        derived.amount_in_local !== charge.amount_in_local ||
        derived.header_amount !== charge.header_amount
      ) {
        return {
          ...charge,
          ...derived,
        };
      }

      return charge;
    });

    const hasChanges = updatedCharges.some(
      (charge, index) =>
        charge.amount !== form.values.charges[index]?.amount ||
        charge.amount_in_local !==
          form.values.charges[index]?.amount_in_local ||
        charge.header_amount !== form.values.charges[index]?.header_amount,
    );

    if (hasChanges) {
      form.setFieldValue("charges", updatedCharges);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.charges]);

  // Auto-calculate amount_in_local (Local Amount) as: amount (currency_amount) * charge.roe
  const chargeAmounts = form.values.charges.map((c) => c.amount).join(",");
  const chargeRoesForLocal = form.values.charges.map((c) => c.roe).join(",");

  useEffect(() => {
    if (isReadOnly) return;
    const billingCurrency = (form.values.currency ?? "").trim().toUpperCase();
    const topRoe =
      form.values.roe != null && form.values.roe > 0
        ? Number(form.values.roe)
        : null;

    const updatedCharges = form.values.charges.map((charge) => {
      if (charge.amount == null) return charge;

      const clamped =
        charge.roe != null && charge.roe > 0
          ? (clampLocalAmount(charge.amount * charge.roe) ?? 0)
          : 0;
      if (clamped === charge.amount_in_local) return charge;

      const newHeaderAmount =
        calcChargeHeaderAmount(
          { ...charge, amount_in_local: clamped },
          billingCurrency,
          topRoe,
        ) ?? 0;
      return {
        ...charge,
        amount_in_local: clamped,
        header_amount: newHeaderAmount,
      };
    });

    const hasChanges = updatedCharges.some(
      (charge, index) =>
        charge.amount_in_local !==
          form.values.charges[index]?.amount_in_local ||
        charge.header_amount !== form.values.charges[index]?.header_amount,
    );

    if (hasChanges) {
      form.setFieldValue("charges", updatedCharges);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargeAmounts, chargeRoesForLocal]);

  // Auto-calculate header_amount (billing currency column only):
  // - Same charge/billing currency → currency amount
  // - Different → local amount ÷ invoice-level ROE
  const headerBillingCurrency = form.values.currency;
  const headerRoe = form.values.roe;
  const chargeLocalAmounts = form.values.charges
    .map((c) => c.amount_in_local)
    .join(",");
  const chargeCurrencyAmounts = form.values.charges
    .map((c) => c.amount)
    .join(",");
  const chargeCurrenciesForHeader = form.values.charges
    .map((c) => c.currency)
    .join(",");

  useEffect(() => {
    if (isReadOnly) return;
    const updatedCharges = form.values.charges.map((charge) => {
      if (!headerBillingCurrency || !charge.currency) return charge;

      const clampedHeader = calcChargeHeaderAmount(
        charge,
        headerBillingCurrency,
        headerRoe,
      );
      if (
        clampedHeader !== null &&
        clampedHeader !== charge.header_amount
      ) {
        return {
          ...charge,
          header_amount: clampedHeader,
        };
      }

      return charge;
    });

    const hasChanges = updatedCharges.some(
      (charge, index) =>
        charge.header_amount !== form.values.charges[index]?.header_amount,
    );

    if (hasChanges) {
      form.setFieldValue("charges", updatedCharges);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    headerBillingCurrency,
    headerRoe,
    chargeLocalAmounts,
    chargeCurrencyAmounts,
    chargeCurrenciesForHeader,
  ]);

  // When Tax tab is active and we have invoice_id and customer_id from save response, fetch GST breakup
  useEffect(() => {
    // if (
    //   chargesTabActive !== "tax" ||
    //   !saveResponse?.id ||
    //   saveResponse?.customer_id == null
    // )
    if (chargesTabActive !== "tax" || !saveResponse?.id || !showTaxTab) {
      return;
    }
    let cancelled = false;
    setGstBreakupLoading(true);
    setGstBreakup(null);
    fetchInvoiceCalculateGstBreakup({
      invoice_id: saveResponse.id,
      ...(applyVat ? { vat: true } : {}),
    })
      .then((data) => {
        if (!cancelled) setGstBreakup(data);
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
  }, [chargesTabActive, saveResponse?.id, showTaxTab, applyVat]);

  // Bill To change: (1) When cleared → clear state and address. (2) When customer selected from search → set Bill To + State from customer response (addresses_data.state_id). (3) When from house page → shipper/state set on load (mount effect).
  const handleBillToChange = (
    value: string | null,
    selectedData?: { value: string; label: string } | null,
    originalData?: Record<string, unknown> | null,
  ) => {
    form.setFieldValue("bill_to", value ?? "");
    setBillToDisplayName(selectedData?.label ?? null);

    // When Bill To is removed/cleared, clear state, address and GSTN and stop
    const isCleared =
      value == null || (typeof value === "string" && value.trim() === "");
    if (isCleared) {
      if (isCreditNoteFlow) {
        setCreditNoteBillToUserTouched(true);
        setCreditNoteShowAgentCheckbox(false);
        setCreditNoteIsAgentChecked(true);
      }
      setAddressOptions([]);
      billToAddressesRef.current = [];
      billToAddressesLoadedForRef.current = "";
      setBillToGstUnregistered(false);
      form.setFieldValue("address", "");
      setHasSez(false);
      partyCreditDayRef.current = null;
      if (isGstInvoiceUser || isKenyaUser) {
        if (isGstInvoiceUser) form.setFieldValue("state", "");
        form.setFieldValue("gstn", "");
      }
      return;
    }

    if (isCreditNoteFlow) {
      setCreditNoteBillToUserTouched(true);
      const isAgentParty = customerRecordIsAgent(originalData);
      setCreditNoteShowAgentCheckbox(isAgentParty);
      setCreditNoteIsAgentChecked(true);
    }

    // Party selected/changed → apply due date from credit_day once SEZ responds
    pendingApplyDueDateFromCreditRef.current = true;

    // Customer/agent selected from search: populate address options from addresses_data
    const addressesData = readAddressesDataFromParty(originalData);
    if (addressesData.length > 0) {
      applyBillToAddressesFromParty(
        String(value).trim(),
        addressesData,
        "clear",
      );
    } else {
      setAddressOptions([]);
      billToAddressesRef.current = [];
      billToAddressesLoadedForRef.current = "";
      setBillToGstUnregistered(false);
      form.setFieldValue("address", "");
      // Clear house/stale state/GSTN; Bill To effect will refill from conditional-list.
      if (isGstInvoiceUser) form.setFieldValue("state", "");
      if (isGstInvoiceUser || isKenyaUser) form.setFieldValue("gstn", "");
    }
  };

  const handleChinaPostedFapiaoUpdate = async () => {
    if (!saveResponse?.id) {
      ToastNotification({
        message: "Save the invoice first before updating fapiao number.",
        type: "error",
      });
      return;
    }
    setIsSubmitting(true);
    try {
      const invoiceId = saveResponse.id;
      const rawResponse = await apiCallProtected.patch(
        `${URL.invoice}${invoiceId}/`,
        {
          id: invoiceId,
          fapiao_no: form.values.fapiao_no?.trim() || null,
        },
        API_HEADER,
      );
      const parsed = parseInvoiceMutationResponse(
        rawResponse,
        "Failed to update fapiao number",
        "Fapiao number updated successfully",
      );
      if (!parsed.success) {
        ToastNotification({
          message: parsed.message,
          type: "error",
        });
        return;
      }
      if (parsed.data.fapiao_no != null) {
        form.setFieldValue("fapiao_no", String(parsed.data.fapiao_no));
      }
      ToastNotification({
        message: parsed.message,
        type: "success",
      });
    } catch (error: unknown) {
      console.error("Error updating fapiao number:", error);
      ToastNotification({
        message:
          (error as { message?: string })?.message ||
          "Failed to update fapiao number",
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle form submission. Returns true when create/update succeeds.
  const handleSubmit = async (
    values: InvoiceFormData,
    options?: { silentSuccess?: boolean },
  ): Promise<boolean> => {
    console.log("values---", values);

    setIsSubmitting(true);
    let createPayloadForConfirm: Record<string, unknown> | null = null;
    try {
      const headerRoeToastError = validateRoeForCurrency(
        values.currency,
        values.roe,
        defaultBranchCurrency,
        false,
        { branchCurrencyId: defaultBranchCurrencyId },
      );
      if (headerRoeToastError) {
        const headerRoeFieldError = validateRoeForCurrency(
          values.currency,
          values.roe,
          defaultBranchCurrency,
          true,
          { branchCurrencyId: defaultBranchCurrencyId },
        );
        form.setFieldError("roe", headerRoeFieldError ?? headerRoeToastError);
        setIsSubmitting(false);
        return false;
      }

      const currencyRows =
        (currencyData as {
          id?: number;
          code?: string;
          currency_code?: string;
        }[]) ?? [];
      const nextChargeErrors: Record<number, Record<string, string>> = {};
      let chargeRoeErrorMessage: string | null = null;

      const missingMasterCharge = values.charges.some((charge, index) => {
        if (charge.is_tax_row === true) return false;
        if (charge.charge_id != null) return false;
        nextChargeErrors[index] = {
          ...(nextChargeErrors[index] ?? {}),
          charge_id: "Select a charge from charge master",
        };
        return true;
      });
      if (missingMasterCharge) {
        setChargeErrors((prev) => ({ ...prev, ...nextChargeErrors }));
        ToastNotification({
          message:
            "Each charge must be selected from charge master before saving.",
          type: "error",
        });
        setIsSubmitting(false);
        return false;
      }

      values.charges.forEach((charge, index) => {
        const chargeCurrencyCode = resolveChargeCurrencyCode(
          charge,
          currencyRows,
        );
        const roeToastError = validateRoeForCurrency(
          chargeCurrencyCode,
          charge.roe,
          defaultBranchCurrency,
          false,
          {
            currencyId: charge.currency_id,
            branchCurrencyId: defaultBranchCurrencyId,
          },
        );
        if (roeToastError) {
          const roeFieldError = validateRoeForCurrency(
            chargeCurrencyCode,
            charge.roe,
            defaultBranchCurrency,
            true,
            {
              currencyId: charge.currency_id,
              branchCurrencyId: defaultBranchCurrencyId,
            },
          );
          nextChargeErrors[index] = {
            ...(nextChargeErrors[index] ?? {}),
            roe: roeFieldError ?? roeToastError,
          };
          if (!chargeRoeErrorMessage) chargeRoeErrorMessage = roeToastError;
        }
      });

      if (chargeRoeErrorMessage) {
        setChargeErrors((prev) => ({ ...prev, ...nextChargeErrors }));
        ToastNotification({
          message: chargeRoeErrorMessage,
          type: "error",
        });
        setIsSubmitting(false);
        return false;
      }

      // Validate charges
      // const invalidCharges = values.charges.some((charge) => {
      //   const hasMissingRequired =
      //     !charge.charge_name ||
      //     !charge.currency ||
      //     charge.roe === null ||
      //     charge.amount === null ||
      //     charge.amount_in_local === null ||
      //     !charge.tax_code;

      //   return hasMissingRequired;
      // });

      // if (invalidCharges) {
      //   ToastNotification({
      //     message: "Please fill all required fields in charges section",
      //     type: "error",
      //   });
      //   setIsSubmitting(false);
      //   return;
      // }

      const stateId = values.state ? Number(values.state) : null;
      const headerCurSave = (values.currency ?? "")
        .toString()
        .trim()
        .toUpperCase();
      const currencyItem = (currencyData as any[])?.find(
        (c: any) =>
          (c.code || c.currency_code || "").toString().trim().toUpperCase() ===
          headerCurSave,
      );
      const currencyId =
        currencyItem?.id != null ? Number(currencyItem.id) : null;

      if (isGstInvoiceUser && (!stateId || stateId <= 0)) {
        ToastNotification({
          message: "Please select a valid State",
          type: "error",
        });
        setIsSubmitting(false);
        return false;
      }
      if (currencyId == null || currencyId <= 0) {
        ToastNotification({
          message: "Please select a valid Billing Currency",
          type: "error",
        });
        setIsSubmitting(false);
        return false;
      }

      // Invoice: Cr − Dr. Credit note: Dr − Cr (same as invoice reversal).
      const { total, header_total, local_total } = calcChargeTotalsByDrCr(
        values.charges.filter((c) => c.is_tax_row !== true),
        { billingCurrency: values.currency, netDirection: totalsNetDirection },
      );

      const isVatSave = isVatInvoiceUser;

      // VAT (China/Kenya): tax_rate + tax_amount. India GST / India agent GST: igst/cgst/sgst.
      const gstRatesForCharges: (GstRates | null)[] =
        !applyGst && !applyAgentGstRates
          ? values.charges.map(() => null)
          : await Promise.all(
              values.charges.map(async (charge, idx) => {
                const cached = gstRatesByChargeIndex[idx];
                if (cached) return cached;
                const sacCode = (charge.tax_code ?? "").trim();
                if (!sacCode) return null;
                try {
                  if (applyAgentGstRates) {
                    const res = await fetchGstRatesByStateSac({
                      sac_code: sacCode,
                      agent: true,
                    });
                    return parseGstRatesPayload(res);
                  }
                  if (stateId == null || stateId <= 0) return null;
                  const res = await fetchGstRatesByStateSac({
                    state_id: stateId,
                    sac_code: sacCode,
                  });
                  return parseGstRatesPayload(res);
                } catch {
                  return null;
                }
              }),
            );

      const chargesPayload = values.charges
        .filter((c) => c.is_tax_row !== true)
        .map((charge, idx) => {
          const sourceIdx = form.values.charges.indexOf(charge);
          const rateIdx = sourceIdx >= 0 ? sourceIdx : idx;
          const currencyDataArr = currencyData as {
            id?: number;
            code?: string;
            currency_code?: string;
          }[];
          const chargeCurrencyItem = charge.currency_id
            ? currencyDataArr?.find(
                (c) => String(c.id) === String(charge.currency_id).trim(),
              )
            : currencyDataArr?.find(
                (c) =>
                  (c.code || c.currency_code || "")
                    .toString()
                    .trim()
                    .toUpperCase() ===
                  (charge.currency ?? "").toString().trim().toUpperCase(),
              );
          let chargeCurrencyId =
            chargeCurrencyItem?.id != null
              ? Number(chargeCurrencyItem.id)
              : null;
          const unitDataArr = unitData as {
            id?: number;
            unit_code?: string;
            code?: string;
          }[];
          const unitItem = charge.unit_id
            ? unitDataArr?.find((u) => String(u.id) === charge.unit_id)
            : unitDataArr?.find(
                (u) =>
                  String(u.unit_code || u.code || u.id) === charge.unit_code,
              );
          const unitId = unitItem?.id != null ? Number(unitItem.id) : null;
          const headerAmount =
            clampHeaderAmount(charge.header_amount ?? 0, values.currency) ?? 0;

          if (isVatSave) {
            const taxRate = applyVat
              ? resolveVatTaxRate(gstBreakup, charge.charge_id, charge.tax_rate)
              : 0;
            const taxAmount = applyVat
              ? computeChargeVatAmount(charge, values.currency)
              : 0;
            return {
              ...(charge.id != null && charge.id > 0 ? { id: charge.id } : {}),
              shipment_no:
                charge.shipment_id != null &&
                String(charge.shipment_id).trim() !== ""
                  ? String(charge.shipment_id)
                  : null,
              ...(charge.shipper_id ? { shipper_id: charge.shipper_id } : {}),
              charge_id: resolveMasterChargeIdForPayload(charge.charge_id),
              charge_name: charge.charge_name ?? "",
              unit_id: unitId,
              no_of_unit: charge.no_of_unit ?? 0,
              currency_id: chargeCurrencyId,
              roe: roundRoeForPayload(charge.roe) ?? 0,
              amount_per_unit:
                clampCurrencyAmount(
                  charge.amount_per_unit ?? 0,
                  charge.currency,
                ) ?? 0,
              amount:
                clampCurrencyAmount(charge.amount ?? 0, charge.currency) ?? 0,
              amount_in_local:
                clampLocalAmount(charge.amount_in_local ?? 0) ?? 0,
              amount_in_header: headerAmount,
              Dr_Cr: charge.dr_cr ?? chargeDefaultDrCr,
              tax_rate: taxRate,
              tax_amount: taxAmount,
            };
          }

          const rates = gstRatesForCharges[rateIdx];
          const igstRate = hasSez ? 0 : (rates?.igst ?? 0);
          const cgstRate = hasSez ? 0 : (rates?.cgst ?? 0);
          const sgstRate = hasSez ? 0 : (rates?.sgst ?? 0);
          const sameState = rates?.same_state ?? false;
          // GST amounts always follow the local amount, matching the rate fields.
          const localAmount = resolveChargeLocalAmountForGst(charge) ?? 0;
          const igstAmt =
            hasSez || sameState || igstRate <= 0
              ? 0
              : clampAmount((localAmount * Number(igstRate)) / 100);
          const cgstAmt =
            hasSez || !sameState || cgstRate <= 0
              ? 0
              : clampAmount((localAmount * Number(cgstRate)) / 100);
          const sgstAmt =
            hasSez || !sameState || sgstRate <= 0
              ? 0
              : clampAmount((localAmount * Number(sgstRate)) / 100);
          return {
            ...(charge.id != null && charge.id > 0 ? { id: charge.id } : {}),
            shipment_no:
              charge.shipment_id != null &&
              String(charge.shipment_id).trim() !== ""
                ? String(charge.shipment_id)
                : null,
            // : values.shipment_no,
            ...(charge.shipper_id ? { shipper_id: charge.shipper_id } : {}),
            charge_id: resolveMasterChargeIdForPayload(charge.charge_id),
            charge_name: charge.charge_name ?? "",
            unit_id: unitId,
            no_of_unit: charge.no_of_unit ?? 0,
            currency_id: chargeCurrencyId,
            roe: roundRoeForPayload(charge.roe) ?? 0,
            amount_per_unit:
              clampCurrencyAmount(
                charge.amount_per_unit ?? 0,
                charge.currency,
              ) ?? 0,
            amount:
              clampCurrencyAmount(charge.amount ?? 0, charge.currency) ?? 0,
            amount_in_local: clampLocalAmount(charge.amount_in_local ?? 0) ?? 0,
            amount_in_header: headerAmount,
            tax_code: charge.tax_code ?? "",
            Dr_Cr: charge.dr_cr ?? chargeDefaultDrCr,
            igst_rate: igstRate,
            cgst_rate: cgstRate,
            sgst_rate: sgstRate,
            igst: igstAmt,
            cgst: cgstAmt,
            sgst: sgstAmt,
          };
        });

      const isUpdate = saveResponse?.id != null && saveResponse.id > 0;
      const isAgent = isAgentInvoice;
      const job = (
        location.state as { job?: { job_id?: number; id?: number } } | null
      )?.job;
      const jobId =
        job && (job.job_id != null || job.id != null)
          ? (job.job_id ?? job.id)
          : undefined;
      const addressLabelForPayload =
        addressOptions.find((opt) => opt.value === values.address)?.label ??
        values.address;

      const payload = {
        ...(isUpdate ? { id: saveResponse.id } : {}),
        ...(jobId != null ? { job_id: jobId } : {}),
        bill_to: values.bill_to,
        address: addressLabelForPayload,
        state_id:
          isAgent || isUsInvoiceUser
            ? stateId != null && stateId > 0
              ? stateId
              : null
            : isVatSave
              ? null
              : stateId,
        gstn: isChinaUser ? null : values.gstn || null,
        shipment_no: values.shipment_no,
        daybook_id: values.daybook_id ? Number(values.daybook_id) : null,
        document_date: formatDateDDMMYYYY(values.document_date) || null,
        due_date: formatDateDDMMYYYY(values.due_date) || null,
        currency_id: currencyId,
        roe: roundRoeForPayload(values.roe),
        narration: values.narration || null,
        irn_no: isIndiaUser ? values.irn_no || null : null,
        fapiao_no: values.fapiao_no || null,
        ...(isUpdate ? { status: "UNPOSTED" } : {}),
        total,
        header_total,
        local_total,
        Dr_Cr: baseDrCr,
        is_agent: isAgent,
        has_sez: (isIndiaUser || isVietnamUser) && !isAgent ? hasSez : false,
        charges: chargesPayload,
      };
      console.log("payload---", payload);

      if (isUpdate) {
        const rawResponse = await putAPICall(URL.invoice, payload, API_HEADER);
        const parsed = parseInvoiceMutationResponse(
          rawResponse,
          "Failed to update invoice",
          "Invoice updated successfully",
        );
        if (!parsed.success) {
          ToastNotification({
            message: parsed.message,
            type: "error",
          });
          return false;
        }
        const response = parsed.data;
        setSaveResponse((prev) => ({
          ...prev,
          id: response.id ?? prev?.id,
          customer_id: response.customer_id ?? prev?.customer_id,
          document_no: response.document_no ?? prev?.document_no ?? "",
          status: response.status ?? prev?.status ?? "UNPOSTED",
        }));
        // Merge returned charge ids + saved GST amounts into form
        if (response.charges && Array.isArray(response.charges)) {
          const updatedCharges = form.values.charges.map((c, i) => {
            const chargeRes = response.charges?.[i] as
              | {
                  id?: number | null;
                  igst?: unknown;
                  cgst?: unknown;
                  sgst?: unknown;
                }
              | undefined;
            const id = chargeRes?.id;
            return {
              ...c,
              id: id != null ? Number(id) : c.id,
              igst:
                chargeRes != null
                  ? parseSavedGstAmount(chargeRes.igst)
                  : c.igst,
              cgst:
                chargeRes != null
                  ? parseSavedGstAmount(chargeRes.cgst)
                  : c.cgst,
              sgst:
                chargeRes != null
                  ? parseSavedGstAmount(chargeRes.sgst)
                  : c.sgst,
            };
          });
          form.setFieldValue("charges", updatedCharges);
        }
        if (response.fapiao_no != null) {
          form.setFieldValue("fapiao_no", String(response.fapiao_no));
        }
        const irnNo = readIrnNoFromInvoiceData(response);
        if (irnNo != null) {
          form.setFieldValue("irn_no", irnNo);
        }
        if (!options?.silentSuccess) {
          ToastNotification({
            message: parsed.message,
            type: "success",
          });
        }
        return true;
      } else {
        createPayloadForConfirm = payload as Record<string, unknown>;
        const rawResponse = await postAPICall(URL.invoice, payload, API_HEADER);
        const parsed = parseInvoiceMutationResponse(
          rawResponse,
          "Failed to create invoice",
          `${documentLabel} created successfully`,
        );
        if (!parsed.success) {
          if (isApiRequiresConfirmationResponse(rawResponse)) {
            pendingCreateSilentSuccessRef.current = Boolean(
              options?.silentSuccess,
            );
            setPendingCreatePayload(createPayloadForConfirm);
            setDuplicateConfirmMessage(
              getApiResponseMessage(
                rawResponse,
                parsed.message || "Failed to create invoice",
              ),
            );
            setDuplicateConfirmOpened(true);
            return false;
          }
          ToastNotification({
            message: parsed.message,
            type: "error",
          });
          return false;
        }
        applyCreatedInvoiceResponse(parsed.data, parsed.message, options);
        return true;
      }
    } catch (error: any) {
      console.error("Error creating invoice:", error);
      if (
        createPayloadForConfirm &&
        isApiRequiresConfirmationResponse(error)
      ) {
        pendingCreateSilentSuccessRef.current = Boolean(options?.silentSuccess);
        setPendingCreatePayload(createPayloadForConfirm);
        setDuplicateConfirmMessage(
          getApiResponseMessage(
            error,
            getServerErrorMessage(error, "Failed to create invoice"),
          ),
        );
        setDuplicateConfirmOpened(true);
        return false;
      }
      ToastNotification({
        message: getServerErrorMessage(error, "Failed to create invoice"),
        type: "error",
      });
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const applyCreatedInvoiceResponse = (
    response: InvoiceMutationResponse,
    successMessage: string,
    options?: { silentSuccess?: boolean },
  ) => {
    setSaveResponse({
      id: response.id,
      customer_id: response.customer_id,
      document_no: response.document_no ?? "",
      status: response.status ?? "UNPOSTED",
    });
    if (response.charges && Array.isArray(response.charges)) {
      const updatedCharges = form.values.charges.map((c, i) => {
        const chargeRes = response.charges?.[i] as
          | {
              id?: number | null;
              igst?: unknown;
              cgst?: unknown;
              sgst?: unknown;
            }
          | undefined;
        const id = chargeRes?.id;
        return {
          ...c,
          id: id != null ? Number(id) : c.id,
          igst:
            chargeRes != null ? parseSavedGstAmount(chargeRes.igst) : c.igst,
          cgst:
            chargeRes != null ? parseSavedGstAmount(chargeRes.cgst) : c.cgst,
          sgst:
            chargeRes != null ? parseSavedGstAmount(chargeRes.sgst) : c.sgst,
        };
      });
      form.setFieldValue("charges", updatedCharges);
    }
    const createdIrnNo = readIrnNoFromInvoiceData(response);
    if (createdIrnNo != null) {
      form.setFieldValue("irn_no", createdIrnNo);
    }
    if (response.fapiao_no != null) {
      form.setFieldValue("fapiao_no", String(response.fapiao_no));
    }
    if (!options?.silentSuccess) {
      ToastNotification({
        message: successMessage,
        type: "success",
      });
    }
  };

  const closeDuplicateConfirmModal = () => {
    setDuplicateConfirmOpened(false);
    setDuplicateConfirmMessage("");
    setPendingCreatePayload(null);
    pendingCreateSilentSuccessRef.current = false;
  };

  const handleConfirmDuplicateInvoice = async () => {
    if (!pendingCreatePayload) {
      closeDuplicateConfirmModal();
      return;
    }

    const confirmPayload = {
      ...pendingCreatePayload,
      status: "UNPOSTED",
      requires_confirmation: true,
    };

    setIsSubmitting(true);
    try {
      const rawResponse = await postAPICall(
        URL.invoice,
        confirmPayload,
        API_HEADER,
      );
      const parsed = parseInvoiceMutationResponse(
        rawResponse,
        "Failed to create invoice",
        `${documentLabel} created successfully`,
      );
      if (!parsed.success) {
        ToastNotification({
          message: parsed.message,
          type: "error",
        });
        return;
      }
      applyCreatedInvoiceResponse(parsed.data, parsed.message, {
        silentSuccess: pendingCreateSilentSuccessRef.current,
      });
      closeDuplicateConfirmModal();
    } catch (error: unknown) {
      console.error("Error confirming duplicate invoice:", error);
      ToastNotification({
        message: getServerErrorMessage(error, "Failed to create invoice"),
        type: "error",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePostInvoice = async () => {
    // if (!saveResponse?.id || saveResponse?.customer_id == null) {
    if (!saveResponse?.id) {
      ToastNotification({
        message: "Save the invoice first and ensure customer_id is available.",
        type: "error",
      });
      return;
    }
    setIsPosting(true);
    try {
      // Persist latest form to DB before GST breakup / post (avoids stale tax rows).
      const synced = await handleSubmit(form.values, { silentSuccess: true });
      if (!synced) {
        return;
      }

      const values = form.values;
      const invoiceId = saveResponse.id as number;
      const stateId = values.state ? Number(values.state) : null;
      const headerCur = (values.currency ?? "").toString().trim().toUpperCase();
      const currencyItem = (
        currencyData as { id?: number; code?: string; currency_code?: string }[]
      )?.find(
        (c) =>
          (c.code || c.currency_code || "").toString().trim().toUpperCase() ===
          headerCur,
      );
      const currencyId =
        currencyItem?.id != null ? Number(currencyItem.id) : null;
      const isAgentPost = isAgentInvoice;
      const isVatPost = isVatInvoiceUser;
      const isUsPost = isUsInvoiceUser;
      const stateValid = stateId != null && stateId > 0;
      const needsStateForPost = isGstInvoiceUser;
      if (
        (needsStateForPost && !stateValid) ||
        currencyId == null ||
        currencyId <= 0
      ) {
        ToastNotification({
          message: needsStateForPost
            ? "Please ensure State and Currency are valid."
            : "Please ensure Currency is valid.",
          type: "error",
        });
        return;
      }

      let sacWiseTotals: Array<{
        sac_code?: string;
        charge_name?: string;
        charge_id?: number;
        total_amount?: number;
        rate?: number;
        Dr_Cr?: string;
      }> = [];
      let percentageWiseTotals: NonNullable<
        InvoiceTaxBreakup["percentage_wise_totals"]
      > = [];
      let vatBreakupData: InvoiceTaxBreakup | null = null;
      // Always refetch breakup after sync so tax rows match the latest saved charges.
      if (applyVat) {
        vatBreakupData = await fetchInvoiceCalculateGstBreakup({
          invoice_id: invoiceId,
          vat: true,
        });
        percentageWiseTotals = vatBreakupData?.percentage_wise_totals ?? [];
      } else if (isVatPost) {
        percentageWiseTotals = [];
      } else if (showGstTax) {
        const breakupData = await fetchInvoiceCalculateGstBreakup({
          invoice_id: invoiceId,
        });
        sacWiseTotals = breakupData?.sac_wise_totals ?? [];
      }

      const topRoe =
        values.roe != null && values.roe > 0 ? Number(values.roe) : 1;
      const currencyDataArr = currencyData as {
        id?: number;
        code?: string;
        currency_code?: string;
      }[];
      const localCurrencyCode = (
        defaultBranchCurrency ||
        userLocalCurrency ||
        ""
      )
        .trim()
        .toUpperCase();
      const taxRowCurrencyId = resolveCurrencyIdByCode(
        currencyDataArr,
        localCurrencyCode,
        currencyId,
      );
      const unitDataArr = unitData as {
        id?: number;
        unit_code?: string;
        code?: string;
      }[];

      const gstRatesForPostCharges: (GstRates | null)[] =
        !applyGst && !applyAgentGstRates
          ? values.charges.map(() => null)
          : await Promise.all(
              values.charges.map(async (charge, idx) => {
                if (charge.is_tax_row === true) return null;
                const cached = gstRatesByChargeIndex[idx];
                if (cached) return cached;
                const sacCode = (charge.tax_code ?? "").trim();
                if (!sacCode) return null;
                try {
                  if (applyAgentGstRates) {
                    const res = await fetchGstRatesByStateSac({
                      sac_code: sacCode,
                      agent: true,
                    });
                    return parseGstRatesPayload(res);
                  }
                  if (stateId == null || stateId <= 0) return null;
                  const res = await fetchGstRatesByStateSac({
                    state_id: stateId,
                    sac_code: sacCode,
                  });
                  return parseGstRatesPayload(res);
                } catch {
                  return null;
                }
              }),
            );

      const chargesPayload = values.charges
        .filter((c) => c.is_tax_row !== true)
        .map((charge, idx) => {
          const sourceIdx = form.values.charges.indexOf(charge);
          const rateIdx = sourceIdx >= 0 ? sourceIdx : idx;
          const chargeCurrencyItem = charge.currency_id
            ? currencyDataArr?.find(
                (c) => String(c.id) === String(charge.currency_id).trim(),
              )
            : currencyDataArr?.find(
                (c) =>
                  (c.code || c.currency_code || "")
                    .toString()
                    .trim()
                    .toUpperCase() ===
                  (charge.currency ?? "").toString().trim().toUpperCase(),
              );
          let chargeCurrencyId =
            chargeCurrencyItem?.id != null
              ? Number(chargeCurrencyItem.id)
              : null;
          const unitItem = charge.unit_id
            ? unitDataArr?.find((u) => String(u.id) === charge.unit_id)
            : unitDataArr?.find(
                (u) =>
                  String(u.unit_code || u.code || u.id) === charge.unit_code,
              );
          const unitId = unitItem?.id != null ? Number(unitItem.id) : null;
          const headerAmount =
            clampHeaderAmount(charge.header_amount ?? 0, values.currency) ?? 0;

          if (isVatPost) {
            const taxRate = applyVat
              ? resolveVatTaxRate(
                  vatBreakupData,
                  charge.charge_id,
                  charge.tax_rate,
                )
              : 0;
            const taxAmount = applyVat
              ? computeChargeVatAmount(charge, values.currency)
              : 0;
            return {
              ...(charge.id != null && charge.id > 0 ? { id: charge.id } : {}),
              shipment_no:
                charge.shipment_id != null &&
                String(charge.shipment_id).trim() !== ""
                  ? String(charge.shipment_id)
                  : null,
              ...(charge.shipper_id ? { shipper_id: charge.shipper_id } : {}),
              charge_id: resolveMasterChargeIdForPayload(charge.charge_id),
              charge_name: charge.charge_name ?? "",
              unit_id: unitId,
              no_of_unit: charge.no_of_unit ?? 0,
              currency_id: chargeCurrencyId,
              roe: roundRoeForPayload(charge.roe) ?? 0,
              amount_per_unit:
                clampCurrencyAmount(
                  charge.amount_per_unit ?? 0,
                  charge.currency,
                ) ?? 0,
              amount:
                clampCurrencyAmount(charge.amount ?? 0, charge.currency) ?? 0,
              amount_in_local:
                clampLocalAmount(charge.amount_in_local ?? 0) ?? 0,
              amount_in_header: headerAmount,
              Dr_Cr: charge.dr_cr ?? chargeDefaultDrCr,
              tax_rate: taxRate,
              tax_amount: taxAmount,
            };
          }

          const rates = gstRatesForPostCharges[rateIdx];
          const igstRate = hasSez ? 0 : (rates?.igst ?? 0);
          const cgstRate = hasSez ? 0 : (rates?.cgst ?? 0);
          const sgstRate = hasSez ? 0 : (rates?.sgst ?? 0);
          const sameState = rates?.same_state ?? false;
          // GST amounts always follow the local amount, matching the rate fields.
          const localAmount = resolveChargeLocalAmountForGst(charge) ?? 0;
          const igstAmt =
            hasSez || sameState || igstRate <= 0
              ? 0
              : clampAmount((localAmount * Number(igstRate)) / 100);
          const cgstAmt =
            hasSez || !sameState || cgstRate <= 0
              ? 0
              : clampAmount((localAmount * Number(cgstRate)) / 100);
          const sgstAmt =
            hasSez || !sameState || sgstRate <= 0
              ? 0
              : clampAmount((localAmount * Number(sgstRate)) / 100);
          return {
            ...(charge.id != null && charge.id > 0 ? { id: charge.id } : {}),
            shipment_no:
              charge.shipment_id != null &&
              String(charge.shipment_id).trim() !== ""
                ? String(charge.shipment_id)
                : null,
            // : values.shipment_no,
            ...(charge.shipper_id ? { shipper_id: charge.shipper_id } : {}),
            charge_id: resolveMasterChargeIdForPayload(charge.charge_id),
            charge_name: charge.charge_name ?? "",
            unit_id: unitId,
            no_of_unit: charge.no_of_unit ?? 0,
            currency_id: chargeCurrencyId,
            roe: roundRoeForPayload(charge.roe) ?? 0,
            amount_per_unit:
              clampCurrencyAmount(
                charge.amount_per_unit ?? 0,
                charge.currency,
              ) ?? 0,
            amount:
              clampCurrencyAmount(charge.amount ?? 0, charge.currency) ?? 0,
            amount_in_local: clampLocalAmount(charge.amount_in_local ?? 0) ?? 0,
            amount_in_header: headerAmount,
            tax_code: charge.tax_code ?? "",
            Dr_Cr: charge.dr_cr ?? chargeDefaultDrCr,
            igst_rate: igstRate,
            cgst_rate: cgstRate,
            sgst_rate: sgstRate,
            igst: igstAmt,
            cgst: cgstAmt,
            sgst: sgstAmt,
          };
        });
      const taxCharges = applyVat
        ? percentageWiseTotals
            .filter((row) => Number(row.tax_rate ?? row.rate ?? 0) > 0)
            .map((row) => {
              const taxableTotal =
                clampLocalAmount(row.taxable_total ?? 0) ?? 0;
              const { amountInLocal, amountInHeader, currencyAmount } =
                calcTaxRowAmountsFromBreakupTotal(
                  taxableTotal,
                  topRoe,
                  values.currency,
                );
              return {
                shipment_no: values.shipment_no,
                charge_id: resolveMasterChargeIdForPayload(row.vat_charge_id),
                charge_name:
                  row.vat_charge_name ?? row.rate_name ?? "VALUE ADDED TAX",
                unit_id: null,
                no_of_unit: 0,
                currency_id: taxRowCurrencyId,
                roe: 1,
                amount_per_unit: 0,
                amount: currencyAmount,
                amount_in_local: amountInLocal,
                amount_in_header: amountInHeader,
                Dr_Cr: taxRowDrCr,
              };
            })
        : isUsPost || hasSez || isVatPost
          ? []
          : sacWiseTotals
              .filter((row) => {
                const name = String(row.charge_name ?? "")
                  .trim()
                  .toUpperCase();
                const rate = Number(row.rate ?? 0);
                if (
                  (name === "IGST" || name === "CGST" || name === "SGST") &&
                  rate <= 0
                )
                  return false;
                return true;
              })
              .map((row) => {
                const totalAmount =
                  clampLocalAmount(row.total_amount ?? 0) ?? 0;
                const { amountInLocal, amountInHeader, currencyAmount } =
                  calcTaxRowAmountsFromBreakupTotal(
                    totalAmount,
                    topRoe,
                    values.currency,
                  );
                return {
                  shipment_no: values.shipment_no,
                  charge_id: resolveMasterChargeIdForPayload(row.charge_id),
                  charge_name: row.charge_name ?? "",
                  unit_id: null,
                  no_of_unit: 0,
                  currency_id: taxRowCurrencyId,
                  roe: 1,
                  amount_per_unit: 0,
                  amount: currencyAmount,
                  amount_in_local: amountInLocal,
                  amount_in_header: amountInHeader,
                  tax_code: row.sac_code ?? "",
                  is_tax_row: true,
                  igst_rate: null,
                  cgst_rate: null,
                  sgst_rate: null,
                  igst: null,
                  cgst: null,
                  sgst: null,
                  // Invoice tax rows Cr; credit note tax rows Dr (invoice-reversal parity)
                  Dr_Cr: taxRowDrCr,
                };
              });

      const appendTaxRows = showGstTax || applyVat;
      const allChargesPayload = appendTaxRows
        ? [...chargesPayload, ...taxCharges]
        : chargesPayload;

      // Recompute net totals from final charges payload (base charges + appended tax rows)
      const { total, header_total, local_total } = calcChargeTotalsByDrCr(
        allChargesPayload,
        {
          includeTaxRows: true,
          billingCurrency: values.currency,
          netDirection: totalsNetDirection,
        },
      );
      const jobForPost = (
        location.state as { job?: { job_id?: number; id?: number } } | null
      )?.job;
      const jobIdForPost =
        jobForPost && (jobForPost.job_id != null || jobForPost.id != null)
          ? (jobForPost.job_id ?? jobForPost.id)
          : undefined;
      const addressLabelForPayload =
        addressOptions.find((opt) => opt.value === values.address)?.label ??
        values.address;
      const payload = {
        id: saveResponse.id,
        ...(jobIdForPost != null ? { job_id: jobIdForPost } : {}),
        bill_to: values.bill_to,
        address: addressLabelForPayload,
        state_id:
          isAgentPost || isUsPost
            ? stateId != null && stateId > 0
              ? stateId
              : null
            : isVatPost
              ? null
              : stateId,
        gstn: isChinaUser ? null : values.gstn || null,
        shipment_no: values.shipment_no,
        daybook_id: values.daybook_id ? Number(values.daybook_id) : null,
        document_date: formatDateDDMMYYYY(values.document_date) || null,
        due_date: formatDateDDMMYYYY(values.due_date) || null,
        currency_id: currencyId,
        roe: roundRoeForPayload(values.roe),
        narration: values.narration || null,
        irn_no: isIndiaUser ? values.irn_no || null : null,
        fapiao_no: values.fapiao_no || null,
        status: "POSTED",
        total,
        header_total,
        local_total,
        Dr_Cr: baseDrCr,
        is_agent: isAgentPost,
        has_sez:
          (isIndiaUser || isVietnamUser) && !isAgentPost ? hasSez : false,
        charges: allChargesPayload,
        taxes: [],
      };
      const rawResponse = await putAPICall(URL.invoice, payload, API_HEADER);
      const parsed = parseInvoiceMutationResponse(
        rawResponse,
        "Failed to post invoice",
        "Invoice posted successfully",
      );
      if (!parsed.success) {
        ToastNotification({
          message: parsed.message,
          type: "error",
        });
        return;
      }
      const response = parsed.data;
      setSaveResponse({
        id: response.id,
        customer_id: response.customer_id,
        document_no: response.document_no ?? "",
        status: response.status ?? "POSTED",
      });
      setInvoiceIsPosted(true);
      const postedIrnNo = readIrnNoFromInvoiceData(response);
      if (postedIrnNo != null) {
        form.setFieldValue("irn_no", postedIrnNo);
      }
      if (response.fapiao_no != null) {
        form.setFieldValue("fapiao_no", String(response.fapiao_no));
      }
      // After POST, display charges exactly as returned by API.
      if (response.charges && Array.isArray(response.charges)) {
        const mappedCharges: ChargeItem[] = response.charges.map((c) => {
          const noOfUnit = parseNoOfUnitForPayload(c.no_of_unit);
          const roe =
            c.roe != null
              ? typeof c.roe === "string"
                ? parseFloat(c.roe)
                : c.roe
              : null;
          const amountPerUnit =
            c.amount_per_unit != null
              ? typeof c.amount_per_unit === "string"
                ? parseFloat(c.amount_per_unit)
                : c.amount_per_unit
              : null;
          const amount =
            c.amount != null
              ? typeof c.amount === "string"
                ? parseFloat(c.amount)
                : c.amount
              : null;
          const amountInLocal =
            c.amount_in_local != null
              ? typeof c.amount_in_local === "string"
                ? parseFloat(c.amount_in_local)
                : c.amount_in_local
              : null;
          const headerAmount =
            c.amount_in_header != null
              ? typeof c.amount_in_header === "string"
                ? parseFloat(c.amount_in_header)
                : c.amount_in_header
              : null;

          const chargeCodeUpper = String(
            (c as { charge_code?: string | null }).charge_code ?? "",
          )
            .trim()
            .toUpperCase();
          const isTaxRow =
            (c as { is_tax_row?: boolean | null }).is_tax_row === true ||
            chargeCodeUpper === "IGST" ||
            chargeCodeUpper === "CGST" ||
            chargeCodeUpper === "SGST" ||
            chargeCodeUpper === "VAT" ||
            (!isVatInvoiceUser &&
              (c.unit_id == null || String(c.unit_id).trim() === "") &&
              (noOfUnit == null || noOfUnit === 0) &&
              (amountPerUnit == null || amountPerUnit === 0) &&
              ((c as any).igst_rate == null ||
                (c as any).cgst_rate == null ||
                (c as any).sgst_rate == null));

          return {
            id: c.id ?? undefined,
            charge_id: c.charge_id ?? null,
            charge_code: (c as { charge_code?: string }).charge_code ?? "",
            charge_name: c.charge_name ?? "",
            charge_master_name: c.charge_name ?? "",
            shipment_id: (c as { shipment_id?: string }).shipment_id
              ? String((c as { shipment_id: string }).shipment_id)
              : (c as { shipment_no?: string }).shipment_no
                ? String((c as { shipment_no: string }).shipment_no)
                : "",
            shipper_id: (c as { shipper_id?: string }).shipper_id ?? "",
            unit_code: c.unit_code ?? "",
            unit_id: c.unit_id != null ? String(c.unit_id) : undefined,
            no_of_unit: Number.isFinite(noOfUnit) ? noOfUnit : null,
            currency: c.currency_code ?? "",
            currency_id:
              c.currency_id != null ? String(c.currency_id) : undefined,
            roe: Number.isFinite(roe) ? roe : null,
            amount_per_unit: clampCurrencyAmount(
              Number.isFinite(amountPerUnit) ? amountPerUnit : null,
              c.currency_code,
            ),
            amount: clampCurrencyAmount(
              Number.isFinite(amount) ? amount : null,
              c.currency_code,
            ),
            header_amount: clampHeaderAmount(
              Number.isFinite(headerAmount) ? headerAmount : null,
              values.currency,
            ),
            amount_in_local: clampLocalAmount(
              Number.isFinite(amountInLocal) ? amountInLocal : null,
            ),
            tax_code: c.tax_code ?? (c.tax_id != null ? String(c.tax_id) : ""),
            dr_cr: resolveChargeDrCr(
              { Dr_Cr: (c as { Dr_Cr?: string }).Dr_Cr },
              chargeDefaultDrCr,
            ),
            is_tax_row: isTaxRow,
            igst_rate: (() => {
              const raw = (c as any).igst_rate;
              if (raw == null || raw === "") return null;
              const parsed =
                typeof raw === "number" ? raw : parseFloat(String(raw));
              return Number.isFinite(parsed) ? parsed : null;
            })(),
            cgst_rate: (() => {
              const raw = (c as any).cgst_rate;
              if (raw == null || raw === "") return null;
              const parsed =
                typeof raw === "number" ? raw : parseFloat(String(raw));
              return Number.isFinite(parsed) ? parsed : null;
            })(),
            sgst_rate: (() => {
              const raw = (c as any).sgst_rate;
              if (raw == null || raw === "") return null;
              const parsed =
                typeof raw === "number" ? raw : parseFloat(String(raw));
              return Number.isFinite(parsed) ? parsed : null;
            })(),
            igst: isTaxRow ? null : parseSavedGstAmount((c as any).igst),
            cgst: isTaxRow ? null : parseSavedGstAmount((c as any).cgst),
            sgst: isTaxRow ? null : parseSavedGstAmount((c as any).sgst),
            tax_rate: isTaxRow
              ? null
              : (() => {
                  const raw = (c as any).tax_rate;
                  if (raw == null || raw === "") return null;
                  const parsed =
                    typeof raw === "number" ? raw : parseFloat(String(raw));
                  return Number.isFinite(parsed) ? parsed : null;
                })(),
            tax_amount: isTaxRow
              ? null
              : (() => {
                  const raw = (c as any).tax_amount;
                  if (raw == null || raw === "") return null;
                  const parsed =
                    typeof raw === "number" ? raw : parseFloat(String(raw));
                  return clampLocalAmount(
                    Number.isFinite(parsed) ? parsed : null,
                  );
                })(),
          };
        });

        form.setFieldValue("charges", mappedCharges);
        setVatRatesByChargeIndex((prev) => {
          const next = { ...prev };
          mappedCharges.forEach((charge, idx) => {
            if (charge.is_tax_row === true) next[idx] = null;
          });
          return next;
        });
      } else if (isVatPost && taxCharges.length > 0) {
        const baseCharges = form.values.charges.filter(
          (c) => c.is_tax_row !== true,
        );
        const vatTaxRows: ChargeItem[] = percentageWiseTotals
          .filter((row) => Number(row.tax_rate ?? row.rate ?? 0) > 0)
          .map((row) => {
            const taxableTotal = clampLocalAmount(row.taxable_total ?? 0) ?? 0;
            const { amountInLocal, amountInHeader, currencyAmount } =
              calcTaxRowAmountsFromBreakupTotal(
                taxableTotal,
                topRoe,
                values.currency,
              );
            return {
              charge_id: resolveMasterChargeIdForPayload(row.vat_charge_id),
              charge_code: row.vat_charge_code ?? "VAT",
              charge_name:
                row.vat_charge_name ?? row.rate_name ?? "VALUE ADDED TAX",
              unit_code: "",
              no_of_unit: 0,
              currency: localCurrencyCode || form.values.currency || "",
              currency_id:
                taxRowCurrencyId != null ? String(taxRowCurrencyId) : "",
              roe: 1,
              amount_per_unit: 0,
              amount: currencyAmount,
              header_amount: amountInHeader,
              amount_in_local: amountInLocal,
              tax_code: "",
              dr_cr: chargeDefaultDrCr,
              is_tax_row: true,
              tax_rate: null,
              tax_amount: null,
            };
          });
        form.setFieldValue("charges", [...baseCharges, ...vatTaxRows]);
        setVatRatesByChargeIndex((prev) => {
          const next = { ...prev };
          [...baseCharges, ...vatTaxRows].forEach((charge, idx) => {
            if (charge.is_tax_row === true) next[idx] = null;
          });
          return next;
        });
      }
      ToastNotification({
        message: parsed.message,
        type: "success",
      });
    } catch (error: unknown) {
      console.error("Error posting invoice:", error);
      ToastNotification({
        message: getServerErrorMessage(error, "Failed to post invoice"),
        type: "error",
      });
    } finally {
      setIsPosting(false);
    }
  };

  const handleDraftInvoicePreview = async () => {
    const pdfInvoiceId =
      saveResponse?.id ??
      resolveInvoiceRecordId(
        (invoiceDataFromApi ??
          getInvoiceDataFromLocationState(location.state)) as
          Record<string, unknown> | undefined,
        invoiceId,
      );
    if (!pdfInvoiceId) return;
    setPreviewOpen(true);
    setPdfBlob(null);
    try {
      const token = useAuthStore.getState().accessToken;
      const response = await fetch(
        `${URL.base}${URL.invoice}${pdfInvoiceId}/pdf/`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const pdfUrl = window.URL.createObjectURL(blob);
      setPdfBlob(pdfUrl);
    } catch (error) {
      console.error("Error fetching invoice PDF:", error);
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
    if (pdfBlob) {
      const link = document.createElement("a");
      link.href = pdfBlob;
      link.download = `Invoice-${saveResponse?.document_no || saveResponse?.id || "draft"}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const headerSameState = (() => {
    const fromFetchedRates = Object.values(gstRatesByChargeIndex).find(
      (rates) => rates != null && rates.same_state !== undefined,
    )?.same_state;
    if (fromFetchedRates !== undefined) {
      // Coerce in case a stale path stored string "true"/"false".
      return normalizeGstSameState(fromFetchedRates as boolean | string);
    }

    // Fallback for cases where rates haven't been fetched yet (or were skipped for tax rows):
    // infer intra/inter state from non-tax rows' returned rates (from POST response mapping).
    const nonTax = (form.values.charges || []).filter(
      (c) => c.is_tax_row !== true,
    );
    if (nonTax.some((c) => (c.cgst_rate ?? 0) > 0 || (c.sgst_rate ?? 0) > 0))
      return true;
    if (nonTax.some((c) => (c.igst_rate ?? 0) > 0)) return false;
    return undefined;
  })();

  /** India agent invoice: IGST-only (inter-state); avoid undefined hiding GST columns. */
  const effectiveHeaderSameState = applyAgentGstRates ? false : headerSameState;

  const chargeSectionTotals = useMemo(
    () =>
      calcChargeTotalsByDrCr(form.values.charges, {
        includeTaxRows: true,
        billingCurrency: form.values.currency,
        netDirection: totalsNetDirection,
      }),
    [form.values.charges, form.values.currency, totalsNetDirection],
  );

  const vatSectionTotal = useMemo(
    () =>
      calcVatTotalFromCharges(
        form.values.charges,
        form.values.currency,
        totalsNetDirection,
      ),
    [form.values.charges, form.values.currency, totalsNetDirection],
  );

  const vatTotalWholeNumbersOnly = useMemo(
    () => isVndCurrency(form.values.currency),
    [form.values.currency],
  );

  /** Edit/view/posted: show saved GST amounts; create: calc INR from local amount. */
  const preferSavedGstAmounts = isEditOrViewMode || invoiceIsPosted;

  const gstSectionTotals = useMemo(() => {
    if (totalsNetDirection === "drMinusCr") {
      const hasTaxRows = form.values.charges.some((c) => {
        if (!isInvoiceTaxChargeRow(c)) return false;
        const code = String(c.charge_code ?? "")
          .trim()
          .toUpperCase();
        const name = String(c.charge_name ?? "")
          .trim()
          .toUpperCase();
        const key = code || name;
        return key === "IGST" || key === "CGST" || key === "SGST";
      });
      if (hasTaxRows) {
        return calcGstTotalsFromTaxChargeRows(
          form.values.charges,
          totalsNetDirection,
        );
      }
    }
    return calcGstTotalsByDrCr(
      form.values.charges,
      gstRatesByChargeIndex,
      totalsNetDirection,
      preferSavedGstAmounts,
    );
  }, [
    form.values.charges,
    gstRatesByChargeIndex,
    totalsNetDirection,
    preferSavedGstAmounts,
  ]);

  // Distribute Mantine grid spans (12 cols); VAT rate/amount match no-of-unit width
  const chargeGridCols = useMemo(() => {
    const cols = {
      shipment: showShipmentIdInCharges ? 1 : 0,
      charge: showShipmentIdInCharges
        ? applyVat
          ? 0.85
          : 1.35
        : applyVat
          ? 0.7
          : 1.65,
      unit: 0.85,
      currency: 0.85,
      roe: 0.85,
      noOfUnit: 0.65,
      amountPerUnit: 0.95,
      currencyAmount: 0.95,
      headerAmount: 0.95,
      localAmount: 0.85,
      sac: showSacColumn ? 0.75 : 0,
      drCr: applyVat ? 0.7 : 0.55,
      vatRate: applyVat ? 0.9 : 0,
      vatAmount: applyVat ? 0.9 : 0,
      cgst: showGstTax && effectiveHeaderSameState === true ? 0.55 : 0,
      sgst: showGstTax && effectiveHeaderSameState === true ? 0.55 : 0,
      igst: showGstTax && effectiveHeaderSameState === false ? 0.55 : 0,
      actions: !isReadOnly ? 0.7 : 0,
    };
    let used = Object.values(cols).reduce((a, b) => a + b, 0);
    if (used < 12) {
      return { ...cols, charge: cols.charge + (12 - used) };
    }
    if (used > 12) {
      // Keep Actions on the same row: shrink flexible amount columns first.
      let overflow = used - 12;
      const shrinkCharge = Math.min(overflow, Math.max(0, cols.charge - 0.8));
      cols.charge -= shrinkCharge;
      overflow -= shrinkCharge;
      if (overflow > 0) {
        const shrinkLocal = Math.min(
          overflow,
          Math.max(0, cols.localAmount - 0.55),
        );
        cols.localAmount -= shrinkLocal;
        overflow -= shrinkLocal;
      }
      if (overflow > 0) {
        const shrinkHeader = Math.min(
          overflow,
          Math.max(0, cols.headerAmount - 0.55),
        );
        cols.headerAmount -= shrinkHeader;
        overflow -= shrinkHeader;
      }
      if (overflow > 0) {
        const shrinkPerUnit = Math.min(
          overflow,
          Math.max(0, cols.amountPerUnit - 0.55),
        );
        cols.amountPerUnit -= shrinkPerUnit;
      }
    }
    return cols;
  }, [
    showShipmentIdInCharges,
    showSacColumn,
    showGstTax,
    applyVat,
    effectiveHeaderSameState,
    isReadOnly,
  ]);

  const chargeHeaderCellStyle: CSSProperties = {
    fontSize: "13px",
    fontWeight: 600,
    color: "#105476",
    paddingLeft: 4,
    paddingRight: 4,
    paddingBottom: 6,
    minHeight: 36,
    display: "flex",
    alignItems: "flex-end",
    lineHeight: 1.2,
  };
  const chargesDropdownZIndex = 200;

  return (
    <Box p="md" style={{ position: "relative" }}>
      {viewAllocationDocsUi}
      {/* Full-page loader overlay when saving or posting */}
      {(isSubmitting || isPosting || invoiceViewFetchLoading) && (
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
              {invoiceViewFetchLoading
                ? `Loading ${resolvedDocumentLabel.toLowerCase()}...`
                : isPosting
                  ? `Posting ${resolvedDocumentLabel.toLowerCase()}...`
                  : `Saving ${resolvedDocumentLabel.toLowerCase()}...`}
            </Text>
          </Stack>
        </Box>
      )}
      <Stack gap="md">
        {/* Header: Title | document_no & status (after save) | Back */}
        <Group justify="space-between" mb="xs" wrap="nowrap">
          <EditPageHeadingRow
            visible={isEditOrViewMode && Boolean(invoiceAuditSource)}
            auditSource={invoiceAuditSource}
            animateKey={
              (invoiceAuditSource as { id?: number })?.id ?? invoiceId
            }
          >
            <Text size="xl" fw={600} c="#105476">
              {pageTitle}
            </Text>
          </EditPageHeadingRow>
          <Group gap="md" wrap="nowrap">
            {saveResponse && (
              <Group gap="sm" wrap="nowrap">
                <Group gap="xs" wrap="nowrap">
                  <Text size="sm" fw={500} c="dimmed">
                    {saveResponse.status?.toUpperCase() === "POSTED"
                      ? `${resolvedDocumentLabel} Number`
                      : `Draft ${resolvedDocumentLabel} Number`}
                  </Text>
                  <Badge
                    size="sm"
                    variant="light"
                    color="#105476"
                    styles={{ root: { textTransform: "none" } }}
                  >
                    {saveResponse.document_no || "—"}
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
                      saveResponse.status?.toUpperCase() === "UNPOSTED"
                        ? "gray"
                        : saveResponse.status?.toUpperCase() === "POSTED"
                          ? "green"
                          : "#105476"
                    }
                    styles={{ root: { textTransform: "none" } }}
                  >
                    {saveResponse.status?.toUpperCase() || "—"}
                  </Badge>
                </Group>
              </Group>
            )}
            {saveResponse && (
              <Menu shadow="md" width={200}>
                <Menu.Target>
                  <ActionIcon variant="light" color="#105476" size="lg">
                    <IconDotsVertical size={18} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item
                    leftSection={<IconEye size={14} />}
                    onClick={handleDraftInvoicePreview}
                  >
                    {saveResponse?.status?.toUpperCase() === "POSTED"
                      ? pdfDocumentLabel
                      : `Draft ${pdfDocumentLabel}`}
                  </Menu.Item>
                  <Menu.Item
                    leftSection={<IconListDetails size={14} />}
                    disabled={!String(saveResponse?.document_no ?? "").trim()}
                    onClick={() =>
                      void openViewAllocationDocs(
                        String(saveResponse?.document_no ?? ""),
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
              onClick={() => handleInvoiceBack()}
            >
              Back
            </Button>
          </Group>
        </Group>

        {/* Form - when invoice is POSTED, apply disabled styling to entire form */}
        <Box
          component="form"
          onSubmit={
            canSubmitInvoiceForm
              ? form.onSubmit(handleSubmit)
              : (e) => e.preventDefault()
          }
          style={
            isFormVisuallyLocked
              ? {
                  opacity: 0.92,
                  backgroundColor: "#f5f5f5",
                  borderRadius: 8,
                  padding: 16,
                }
              : undefined
          }
        >
          <Grid>
            {/* Row 1: 4 fields - Bill To (span 4 = 2 fields), State, GSTN, Shipment No */}
            {/* Bill To - spans 2 fields (span=4); shrinks when credit-note Agent checkbox is shown */}
            <Grid.Col span={creditNoteShowAgentCheckbox ? 3 : 4}>
              <SearchableSelect
                key={`invoice-bill-to-${form.values.bill_to}:${billToDisplayName ?? "_"}`}
                label="Bill To"
                placeholder={
                  isAgentInvoice ? "Type agent name" : "Type customer name"
                }
                apiEndpoint={
                  isCreditNoteFlow
                    ? URL.customer
                    : isAgentInvoice
                      ? URL.agent
                      : URL.allCustomers
                }
                minSearchLength={isCreditNoteFlow ? 1 : undefined}
                searchFields={
                  isCreditNoteFlow
                    ? ["customer_code", "customer_name", "name"]
                    : ["customer_name", "customer_code"]
                }
                displayFormat={(item: Record<string, unknown>) =>
                  isCreditNoteFlow
                    ? {
                        value: String(item.customer_code ?? item.id ?? ""),
                        label: String(
                          item.customer_name ?? item.name ?? "",
                        ).trim(),
                      }
                    : {
                        value: String(item.customer_code),
                        label: String(item.customer_name),
                      }
                }
                value={form.values.bill_to}
                displayValue={billToDisplayName || undefined}
                onChange={handleBillToChange}
                returnOriginalData={true}
                withAsterisk
                dropdownZIndex={1000}
                // disabled={isReadOnly}
                readOnly={isReadOnly}
                error={
                  form.errors.bill_to ? String(form.errors.bill_to) : undefined
                }
              />
            </Grid.Col>
            {creditNoteShowAgentCheckbox && (
              <Grid.Col
                span={1}
                style={{ display: "flex", alignItems: "flex-end" }}
              >
                <Checkbox
                  label="Agent"
                  color="#105476"
                  checked={creditNoteIsAgentChecked}
                  onChange={(event) =>
                    setCreditNoteIsAgentChecked(event.currentTarget.checked)
                  }
                  disabled={isReadOnly}
                  styles={{
                    root: {
                      height: 36,
                      display: "flex",
                      alignItems: "center",
                    },
                    body: { alignItems: "center" },
                    label: {
                      fontSize: 13,
                      fontFamily: "Inter",
                      paddingLeft: 8,
                    },
                  }}
                />
              </Grid.Col>
            )}

            {isGstInvoiceUser && (
              <>
                <Grid.Col span={2}>
                  <Dropdown
                    label="State"
                    placeholder={
                      isStateLoading ? "Loading states" : "Select state"
                    }
                    data={stateOptions}
                    value={form.values.state ? form.values.state : null}
                    onChange={(value) =>
                      form.setFieldValue("state", value ?? "")
                    }
                    searchable
                    withAsterisk
                    error={form.errors.state || undefined}
                    readOnly={isStateLoading || isReadOnly}
                  />
                </Grid.Col>

                <Grid.Col span={2}>
                  <FormTextInput
                    format="capital"
                    label="GSTN"
                    placeholder="Enter GSTN"
                    value={form.values.gstn}
                    onChange={(e) => form.setFieldValue("gstn", e.target.value)}
                    error={form.errors.gstn}
                    readOnly={isReadOnly}
                  />
                </Grid.Col>
              </>
            )}

            {isKenyaUser && (
              <Grid.Col span={2}>
                <FormTextInput
                  format="capital"
                  label="PIN number"
                  placeholder="Enter PIN number"
                  value={form.values.gstn}
                  onChange={(e) => form.setFieldValue("gstn", e.target.value)}
                  error={form.errors.gstn}
                  readOnly={isReadOnly}
                />
              </Grid.Col>
            )}

            {/* Shipment No / Job id - Job id when from Air Export Job */}
            <Grid.Col span={2}>
              <FormTextInput
                format="capital"
                label={isFromAirExportJob ? "Job id" : "Shipment No"}
                placeholder={
                  isFromAirExportJob ? "Job id" : "Enter shipment number"
                }
                readOnly={isReadOnly}
                // disabled={isReadOnly}
                value={form.values.shipment_no}
                onChange={(e) =>
                  form.setFieldValue("shipment_no", e.target.value)
                }
                withAsterisk
                error={form.errors.shipment_no}
              />
            </Grid.Col>

            {/* Row 2: 5 fields - Daybook, Document Date, Due Date, Currency, ROE, IRN No */}
            {/* Daybook */}
            <Grid.Col span={2}>
              <Dropdown
                label="Daybook"
                placeholder="Select daybook"
                data={daybookOptions}
                value={form.values.daybook_id ? form.values.daybook_id : null}
                onChange={(value) =>
                  form.setFieldValue("daybook_id", value ?? "")
                }
                searchable
                withAsterisk
                error={form.errors.daybook_id}
                readOnly={isDaybookLoading || isReadOnly}
                // disabled={isDaybookLoading || isReadOnly}
              />
            </Grid.Col>
            {/* Document Date */}
            <Grid.Col span={2}>
              <SingleDateInput
                label="Document Date"
                placeholder="Select document date"
                value={parseInvoiceDate(form.values.document_date)}
                onChange={(date) => {
                  form.setFieldValue("document_date", date);
                  if (!date || isViewMode) return;
                  const creditDay = partyCreditDayRef.current;
                  if (creditDay != null) {
                    // Doc date change → recompute due date from party credit days
                    form.setFieldValue(
                      "due_date",
                      dueDateFromDocumentAndCredit(date, creditDay),
                    );
                    return;
                  }
                  const currentDue = parseInvoiceDate(form.values.due_date);
                  if (
                    currentDue &&
                    new Date(
                      currentDue.getFullYear(),
                      currentDue.getMonth(),
                      currentDue.getDate(),
                    ).getTime() <
                      new Date(
                        date.getFullYear(),
                        date.getMonth(),
                        date.getDate(),
                      ).getTime()
                  ) {
                    form.setFieldValue("due_date", date);
                  }
                }}
                withAsterisk
                readOnly={isReadOnly}
                error={
                  form.errors.document_date
                    ? typeof form.errors.document_date === "string"
                      ? form.errors.document_date
                      : String(form.errors.document_date)
                    : undefined
                }
              />
            </Grid.Col>

            {/* Due Date - cannot be before Document Date */}
            <Grid.Col span={2}>
              <SingleDateInput
                label="Due Date"
                placeholder="Select due date"
                value={parseInvoiceDate(form.values.due_date)}
                onChange={(date) => {
                  if (!date) {
                    form.setFieldValue("due_date", date);
                    return;
                  }
                  const docDate = parseInvoiceDate(form.values.document_date);
                  if (
                    docDate &&
                    new Date(
                      date.getFullYear(),
                      date.getMonth(),
                      date.getDate(),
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
                  form.setFieldValue("due_date", date);
                }}
                withAsterisk
                readOnly={isReadOnly}
                minDate={
                  parseInvoiceDate(form.values.document_date) ?? undefined
                }
                error={
                  form.errors.due_date
                    ? typeof form.errors.due_date === "string"
                      ? form.errors.due_date
                      : String(form.errors.due_date)
                    : undefined
                }
              />
            </Grid.Col>

            {/* Currency - key forces re-mount so label stays in sync when set programmatically (e.g. agent invoice USD) */}
            <Grid.Col span={2}>
              <Dropdown
                key={`billing-currency-${form.values.currency}-${location.key}`}
                label="Billing Currency"
                placeholder="Select currency"
                data={billingCurrencyOptions}
                value={form.values.currency}
                onChange={(value) => {
                  if (isReadOnly) return;
                  const newCurrency = value || "";
                  const billingUpper = newCurrency.trim().toUpperCase();
                  const currencyRows =
                    (currencyData as {
                      id?: number;
                      code?: string;
                      currency_code?: string;
                    }[]) ?? [];

                  const recalcChargesForBilling = (
                    headerRoe: number | null | undefined,
                  ) => {
                    const foreignHeaderRoe =
                      acceptForeignExchangeRate(headerRoe);
                    const roeForCalc = isBaseCurrency(newCurrency)
                      ? 1
                      : foreignHeaderRoe;

                    return form.values.charges.map((charge) => {
                      const chargeCode =
                        resolveChargeCurrencyCode(charge, currencyRows) ||
                        charge.currency ||
                        "";
                      const chargeMatchesBilling =
                        chargeCode.trim().toUpperCase() === billingUpper;
                      const nextRoe = chargeMatchesBilling
                        ? isBaseCurrency(newCurrency)
                          ? 1
                          : foreignHeaderRoe
                        : isChargeBaseCurrency(charge)
                          ? 1
                          : charge.roe;
                      let amountInLocal = charge.amount_in_local;
                      if (
                        charge.amount != null &&
                        charge.amount > 0 &&
                        nextRoe != null &&
                        nextRoe > 0
                      ) {
                        amountInLocal = clampLocalAmount(
                          charge.amount * nextRoe,
                        );
                      }
                      const next = {
                        ...charge,
                        currency: chargeCode || charge.currency,
                        roe: nextRoe,
                        amount_in_local: amountInLocal,
                      };
                      const newHeader = calcChargeHeaderAmount(
                        {
                          amount: next.amount,
                          amount_in_local: next.amount_in_local,
                          currency: chargeCode || next.currency,
                        },
                        newCurrency,
                        roeForCalc,
                      );
                      if (newHeader != null) {
                        return { ...next, header_amount: newHeader };
                      }
                      return next;
                    });
                  };

                  if (isBaseCurrency(newCurrency)) {
                    roeCacheRef.current.set(billingUpper, 1);
                    billingCurrencyRef.current = newCurrency;
                    billingRoeRef.current = 1;
                    form.setValues({
                      ...form.values,
                      currency: newCurrency,
                      roe: 1,
                      charges: recalcChargesForBilling(1),
                    });
                    form.clearFieldError("roe");
                    setChargeErrors((prev) => {
                      const next = { ...prev };
                      let changed = false;
                      form.values.charges.forEach((charge, index) => {
                        if (
                          String(charge.currency ?? "")
                            .trim()
                            .toUpperCase() !== billingUpper
                        ) {
                          return;
                        }
                        if (!next[index]?.roe) return;
                        const row = { ...next[index] };
                        delete row.roe;
                        if (Object.keys(row).length === 0) delete next[index];
                        else next[index] = row;
                        changed = true;
                      });
                      return changed ? next : prev;
                    });
                    return;
                  }

                  // Foreign billing currency: never keep a previous ROE of 1.
                  billingCurrencyRef.current = newCurrency;
                  billingRoeRef.current = null;
                  form.setFieldValue("currency", newCurrency);
                  form.setFieldValue("roe", null);
                  form.clearFieldError("roe");
                  void ensureRoeForCurrency(newCurrency).then((roe) => {
                    if (
                      billingCurrencyRef.current?.trim().toUpperCase() !==
                      billingUpper
                    ) {
                      return;
                    }
                    const roeForCalc = acceptForeignExchangeRate(roe);
                    billingRoeRef.current = roeForCalc;
                    form.setFieldValue("roe", roeForCalc);
                    if (roeForCalc == null) {
                      form.setFieldError("roe", ROE_REQUIRED_FIELD);
                    } else {
                      form.clearFieldError("roe");
                    }
                    const nextCharges = recalcChargesForBilling(roeForCalc);
                    form.setFieldValue("charges", nextCharges);
                    if (roeForCalc == null) {
                      setChargeErrors((prev) => {
                        const next = { ...prev };
                        nextCharges.forEach((charge, index) => {
                          if (
                            String(charge.currency ?? "")
                              .trim()
                              .toUpperCase() !== billingUpper
                          ) {
                            return;
                          }
                          next[index] = {
                            ...(next[index] ?? {}),
                            roe: ROE_REQUIRED_FIELD,
                          };
                        });
                        return next;
                      });
                    }
                  });
                }}
                searchable
                withAsterisk
                error={
                  form.errors.currency
                    ? String(form.errors.currency)
                    : undefined
                }
                // disabled={isCurrencyLoading || isReadOnly}
                readOnly={isCurrencyLoading || isReadOnly}
              />
            </Grid.Col>

            {/* ROE */}
            <Grid.Col span={2}>
              <FormNumberInput
                label="ROE"
                placeholder="Enter rate of exchange"
                value={form.values.roe ?? undefined}
                decimalScale={ROE_DECIMAL_PLACES}
                hideControls
                onChange={(value) => {
                  if (isBillingBaseCurrency) {
                    form.setFieldValue("roe", 1);
                    form.clearFieldError("roe");
                    return;
                  }
                  const numValue =
                    typeof value === "number"
                      ? value
                      : typeof value === "string"
                        ? parseFloat(value) || null
                        : null;
                  form.setFieldValue("roe", numValue);
                  const billingCode = form.values.currency
                    ?.trim()
                    .toUpperCase();
                  if (
                    billingCode &&
                    numValue != null &&
                    Number.isFinite(numValue) &&
                    numValue !== 1
                  ) {
                    roeCacheRef.current.set(billingCode, numValue);
                  } else if (billingCode && numValue === 1) {
                    roeCacheRef.current.delete(billingCode);
                  }
                  const headerRoeError = validateRoeForCurrency(
                    form.values.currency,
                    numValue,
                    defaultBranchCurrency,
                    true,
                    { branchCurrencyId: defaultBranchCurrencyId },
                  );
                  if (headerRoeError) {
                    form.setFieldError("roe", headerRoeError);
                  } else {
                    form.clearFieldError("roe");
                  }
                  // Sync matching foreign-currency charge ROE to header ROE; recalc local + billing amounts
                  const currencyRows =
                    (currencyData as {
                      id?: number;
                      code?: string;
                      currency_code?: string;
                    }[]) ?? [];
                  const billingUpper =
                    form.values.currency?.trim().toUpperCase() ?? "";
                  const foreignHeaderRoe = acceptForeignExchangeRate(numValue);
                  const updatedCharges = form.values.charges.map((charge) => {
                    const chargeCode =
                      resolveChargeCurrencyCode(charge, currencyRows) ||
                      charge.currency ||
                      "";
                    const chargeMatchesBilling =
                      billingUpper !== "" &&
                      chargeCode.trim().toUpperCase() === billingUpper;
                    let nextRoe = charge.roe;
                    if (isChargeBaseCurrency(charge)) {
                      nextRoe = 1;
                    } else if (chargeMatchesBilling) {
                      nextRoe = foreignHeaderRoe;
                    }
                    let amountInLocal = charge.amount_in_local;
                    if (
                      charge.amount != null &&
                      charge.amount > 0 &&
                      nextRoe != null &&
                      nextRoe > 0
                    ) {
                      amountInLocal = clampLocalAmount(charge.amount * nextRoe);
                    }
                    const next = {
                      ...charge,
                      roe: nextRoe,
                      amount_in_local: amountInLocal,
                    };
                    const newHeader = calcChargeHeaderAmount(
                      next,
                      form.values.currency,
                      numValue,
                    );
                    if (newHeader != null) {
                      return { ...next, header_amount: newHeader };
                    }
                    return next;
                  });
                  form.setFieldValue("charges", updatedCharges);
                }}
                withAsterisk
                // disabled={isReadOnly}
                readOnly={isReadOnly || isBillingBaseCurrency}
                error={form.errors.roe ? String(form.errors.roe) : undefined}
                min={0}
                step={0.0001}
              />
            </Grid.Col>

            {isIndiaUser && (
              <Grid.Col span={2}>
                <FormTextInput
                  label="IRN No"
                  placeholder="IRN No"
                  format="capital"
                  value={form.values.irn_no}
                  readOnly
                />
              </Grid.Col>
            )}

            {isChinaUser && (
              <Grid.Col span={2}>
                <FormTextInput
                  label="Fapiao No"
                  placeholder="Enter fapiao number"
                  format="capital"
                  value={form.values.fapiao_no}
                  onChange={(e) =>
                    form.setFieldValue("fapiao_no", e.target.value)
                  }
                  readOnly={fapiaoReadOnly}
                />
              </Grid.Col>
            )}

            {/* Address - moved to end */}
            <Grid.Col span={6}>
              {addressOptions.length > 0 ? (
                <Dropdown
                  label="Address"
                  placeholder="Select address"
                  data={addressOptions}
                  value={form.values.address}
                  dropdownZIndex={1000}
                  onChange={(value) => {
                    form.setFieldValue("address", value || "");
                    if (!value) return;
                    const selected = billToAddressesRef.current.find(
                      (a) => String(a.id) === String(value),
                    );
                    if (!selected) return;
                    setBillToGstUnregistered(
                      String(selected.gst_registration_status ?? "")
                        .trim()
                        .toLowerCase() === "unregistered",
                    );
                    if (isGstInvoiceUser && selected.state_id != null) {
                      form.setFieldValue("state", String(selected.state_id));
                    }
                    if (isGstInvoiceUser || isKenyaUser) {
                      const gstOrPan =
                        selected.gst_id != null &&
                        String(selected.gst_id).trim() !== ""
                          ? String(selected.gst_id)
                          : selected.pan_no != null &&
                              String(selected.pan_no).trim() !== ""
                            ? String(selected.pan_no)
                            : "";
                      if (gstOrPan) form.setFieldValue("gstn", gstOrPan);
                    }
                  }}
                  searchable
                  withAsterisk
                  // disabled={isReadOnly}
                  readOnly={isReadOnly}
                  error={
                    form.errors.address
                      ? String(form.errors.address)
                      : undefined
                  }
                />
              ) : (
                <FormTextInput
                  label="Address"
                  placeholder="Enter address"
                  value={form.values.address}
                  onChange={(e) =>
                    form.setFieldValue("address", e.target.value)
                  }
                  withAsterisk
                  // disabled={isReadOnly}
                  readOnly={isReadOnly}
                  error={
                    form.errors.address
                      ? String(form.errors.address)
                      : undefined
                  }
                />
              )}
            </Grid.Col>

            {/* Narration - moved to end */}
            <Grid.Col span={6}>
              <FormTextArea
                label="Narration"
                placeholder="Enter narration"
                value={form.values.narration}
                onChange={(e) =>
                  form.setFieldValue("narration", e.target.value)
                }
                error={form.errors.narration}
                // disabled={isReadOnly}
                readOnly={isReadOnly}
                rows={2}
              />
            </Grid.Col>
          </Grid>

          {/* Charges Section: show Tabs (Charges / Tax) only when document_no and status are displayed (after save) */}
          <Box mt="md">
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
                {/* Dynamic Charges Rows */}
                {/* <Box mb="sm" mt="md"> */}
                <Grid
                  w="100%"
                  gutter="xs"
                  py="sm"
                  style={{
                    position: "sticky",
                    top: 45,
                    zIndex: 2,
                    backgroundColor: "white",
                  }}
                >
                  {showShipmentIdInCharges && (
                    <Grid.Col
                      span={chargeGridCols.shipment}
                      style={chargeHeaderCellStyle}
                    >
                      Shipment id
                    </Grid.Col>
                  )}
                  <Grid.Col
                    span={chargeGridCols.charge}
                    style={chargeHeaderCellStyle}
                  >
                    Charge
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.unit}
                    style={chargeHeaderCellStyle}
                  >
                    Unit
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.currency}
                    style={chargeHeaderCellStyle}
                  >
                    Currency
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.roe}
                    style={chargeHeaderCellStyle}
                  >
                    ROE
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.noOfUnit}
                    style={chargeHeaderCellStyle}
                  >
                    No of Unit
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.amountPerUnit}
                    style={chargeHeaderCellStyle}
                  >
                    Amount per Unit
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.currencyAmount}
                    style={chargeHeaderCellStyle}
                  >
                    Currency Amount
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.headerAmount}
                    style={chargeHeaderCellStyle}
                  >
                    Amount in{" "}
                    {form.values.currency
                      ? form.values.currency.toUpperCase()
                      : "()"}
                  </Grid.Col>
                  <Grid.Col
                    span={chargeGridCols.localAmount}
                    style={chargeHeaderCellStyle}
                  >
                    Local Amount
                  </Grid.Col>
                  {showSacColumn && (
                    <Grid.Col
                      span={chargeGridCols.sac}
                      style={chargeHeaderCellStyle}
                    >
                      SAC Code
                    </Grid.Col>
                  )}
                  <Grid.Col
                    span={chargeGridCols.drCr}
                    style={chargeHeaderCellStyle}
                  >
                    Dr/Cr
                  </Grid.Col>
                  {applyVat && (
                    <Grid.Col
                      span={chargeGridCols.vatRate}
                      style={chargeHeaderCellStyle}
                    >
                      VAT Rate %
                    </Grid.Col>
                  )}
                  {applyVat && (
                    <Grid.Col
                      span={chargeGridCols.vatAmount}
                      style={chargeHeaderCellStyle}
                    >
                      VAT Amount
                    </Grid.Col>
                  )}
                  {showGstTax && effectiveHeaderSameState === true && (
                    <Grid.Col
                      span={chargeGridCols.cgst}
                      style={chargeHeaderCellStyle}
                    >
                      CGST
                    </Grid.Col>
                  )}
                  {showGstTax && effectiveHeaderSameState === true && (
                    <Grid.Col
                      span={chargeGridCols.sgst}
                      style={chargeHeaderCellStyle}
                    >
                      SGST
                    </Grid.Col>
                  )}
                  {showGstTax && effectiveHeaderSameState === false && (
                    <Grid.Col
                      span={chargeGridCols.igst}
                      style={chargeHeaderCellStyle}
                    >
                      IGST
                    </Grid.Col>
                  )}
                  {!isReadOnly && (
                    <Grid.Col
                      span={chargeGridCols.actions}
                      style={chargeHeaderCellStyle}
                    >
                      Actions
                    </Grid.Col>
                  )}
                </Grid>

                {form.values.charges.map((charge, index) => (
                  <Grid
                    key={index}
                    w="100%"
                    gutter="xs"
                    mt={index !== 0 ? "sm" : 0}
                  >
                    {showShipmentIdInCharges && (
                      <Grid.Col span={chargeGridCols.shipment}>
                        <FormTextInput
                          format="capital"
                          value={charge.shipment_id ?? ""}
                          readOnly={!isAgentInvoice || isReadOnly}
                          placeholder={
                            isAgentInvoice && !isReadOnly
                              ? "Shipment id"
                              : undefined
                          }
                          onChange={(e) => {
                            form.setFieldValue(
                              `charges.${index}.shipment_id`,
                              e.currentTarget.value,
                            );
                          }}
                          styles={{
                            input: {
                              backgroundColor:
                                !isAgentInvoice || isReadOnly
                                  ? "var(--mantine-color-gray-0)"
                                  : undefined,
                            },
                          }}
                        />
                      </Grid.Col>
                    )}
                    <Grid.Col span={chargeGridCols.charge}>
                      <SearchableSelect
                        placeholder={
                          charge.charge_id != null
                            ? "Type charge name"
                            : "Search charge master"
                        }
                        apiEndpoint={URL.chargeMaster}
                        searchFields={["charge_name", "charge_code"]}
                        displayFormat={(item: Record<string, unknown>) => {
                          const name = String(item.charge_name ?? "");
                          const code = String(item.charge_code ?? "").trim();
                          return {
                            value: String(item.id ?? ""),
                            label: code ? `${name} (${code})` : name,
                          };
                        }}
                        value={
                          charge.charge_id != null
                            ? String(charge.charge_id)
                            : null
                        }
                        displayValue={
                          charge.charge_id != null
                            ? charge.charge_name || undefined
                            : undefined
                        }
                        returnOriginalData
                        preserveLinkedValueOnClear={charge.charge_id != null}
                        hideValueInDisplay
                        linkedLabelEditWithoutSearch={charge.charge_id != null}
                        onSearchTextChange={(text) => {
                          if (charge.charge_id == null) return;
                          form.setFieldValue(
                            `charges.${index}.charge_name`,
                            text,
                          );
                          if (chargeErrors[index]?.charge_id) {
                            const newErrors = { ...chargeErrors };
                            if (newErrors[index]) {
                              delete newErrors[index].charge_id;
                              if (Object.keys(newErrors[index]).length === 0) {
                                delete newErrors[index];
                              }
                            }
                            setChargeErrors(newErrors);
                          }
                        }}
                        onChange={(value, selectedData, originalData) => {
                          const chargeId = resolveSelectedMasterChargeId(value);
                          if (chargeId == null) return;

                          const masterName =
                            resolveMasterChargeNameFromSelection(
                              selectedData,
                              originalData,
                            );
                          form.setFieldValue(
                            `charges.${index}.charge_id`,
                            chargeId,
                          );
                          form.setFieldValue(
                            `charges.${index}.charge_name`,
                            masterName,
                          );
                          if (originalData?.charge_code != null) {
                            form.setFieldValue(
                              `charges.${index}.charge_code`,
                              String(originalData.charge_code),
                            );
                          }
                          form.setFieldValue(`charges.${index}.tax_code`, "");
                          if (applyVat) {
                            form.setFieldValue(
                              `charges.${index}.tax_rate`,
                              null,
                            );
                          }
                          if (chargeErrors[index]?.charge_id) {
                            const newErrors = { ...chargeErrors };
                            if (newErrors[index]) {
                              delete newErrors[index].charge_id;
                              if (Object.keys(newErrors[index]).length === 0) {
                                delete newErrors[index];
                              }
                            }
                            setChargeErrors(newErrors);
                          }

                          const defaultUnitCode = resolveAutoUnitForNewCharge({
                            calculationType: (
                              originalData as {
                                calculation_type?: string;
                              } | null
                            )?.calculation_type,
                            service: location.state?.serviceType,
                            currentUnitId: charge.unit_id,
                            currentUnitCode: charge.unit_code,
                          });
                          if (defaultUnitCode) {
                            const unitOpt = findJobUnitOptionByCode(
                              defaultUnitCode,
                              unitOptions,
                            );
                            if (unitOpt) {
                              form.setFieldValue(
                                `charges.${index}.unit_id`,
                                unitOpt.value,
                              );
                              form.setFieldValue(
                                `charges.${index}.unit_code`,
                                unitOpt.unit_code ||
                                  String(unitOpt.label || unitOpt.value),
                              );
                            }
                          }

                          if (chargeId != null && needsEffectiveSac) {
                            if (isAgentInvoice) {
                              const headerShipmentNo = String(
                                form.values.shipment_no ?? "",
                              ).trim();
                              void (async () => {
                                const serviceId =
                                  await getServiceIdForSac(headerShipmentNo);
                                if (serviceId == null) return;
                                const data = await fetchGetEffectiveSac(
                                  [
                                    {
                                      charge_id: chargeId,
                                      service_id: serviceId,
                                    },
                                  ],
                                  isIndiaAgentInvoice
                                    ? { agent: true }
                                    : undefined,
                                );
                                const item = data[0];
                                if (
                                  item?.sac_code != null &&
                                  item.sac_code !== ""
                                ) {
                                  form.setFieldValue(
                                    `charges.${index}.tax_code`,
                                    item.sac_code,
                                  );
                                  applyGstRatesForChargeIndex(
                                    index,
                                    item.sac_code,
                                  );
                                }
                              })();
                            } else if (jobServiceId != null) {
                              fetchGetEffectiveSac(
                                [
                                  {
                                    charge_id: chargeId,
                                    service_id: jobServiceId,
                                  },
                                ],
                                isIndiaAgentInvoice
                                  ? { agent: true }
                                  : undefined,
                              ).then((data) => {
                                const item = data[0];
                                if (
                                  item?.sac_code != null &&
                                  item.sac_code !== ""
                                ) {
                                  form.setFieldValue(
                                    `charges.${index}.tax_code`,
                                    item.sac_code,
                                  );
                                  applyGstRatesForChargeIndex(
                                    index,
                                    item.sac_code,
                                  );
                                }
                              });
                            }
                          }
                          if (
                            chargeId != null &&
                            jobServiceId != null &&
                            applyVat
                          ) {
                            fetchGstRatesByStateSac({
                              vat: true,
                              charge_id: chargeId,
                              service_id: jobServiceId,
                            })
                              .then((res) => {
                                const rates = parseVatRatesPayload(res);
                                if (rates?.vat_percent != null) {
                                  form.setFieldValue(
                                    `charges.${index}.tax_rate`,
                                    rates.vat_percent,
                                  );
                                }
                              })
                              .catch(() => {
                                /* ignore fetch errors on charge select */
                              });
                          }
                        }}
                        withAsterisk
                        // disabled={isReadOnly}
                        readOnly={isReadOnly}
                        error={chargeErrors[index]?.charge_id}
                        minSearchLength={2}
                        dropdownZIndex={chargesDropdownZIndex}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.unit}>
                      <Dropdown
                        placeholder="Select Unit"
                        searchable
                        data={unitOptions}
                        dropdownZIndex={chargesDropdownZIndex}
                        value={charge.unit_id || charge.unit_code || null}
                        // disabled={isReadOnly}
                        readOnly={isReadOnly}
                        onChange={(value) => {
                          const v = value ?? "";
                          form.setFieldValue(`charges.${index}.unit_id`, v);
                          const opt = unitOptions.find((o) => o.value === v);
                          form.setFieldValue(
                            `charges.${index}.unit_code`,
                            opt ? String(opt.label || opt.value) : v,
                          );
                        }}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.currency}>
                      <Dropdown
                        placeholder="Select Currency"
                        withAsterisk
                        searchable
                        data={currencyOptions}
                        dropdownZIndex={chargesDropdownZIndex}
                        value={charge.currency_id || charge.currency || null}
                        readOnly={isReadOnly}
                        // disabled={isReadOnly}
                        onChange={(value) => {
                          const v = value ?? "";
                          form.setFieldValue(`charges.${index}.currency_id`, v);
                          const opt = currencyOptions.find(
                            (o) => o.value === v,
                          );
                          const code = opt ? (opt.label ?? opt.value) : v;
                          form.setFieldValue(`charges.${index}.currency`, code);
                          const currentCharge = form.values.charges[index];
                          const clampedAmount = clampCurrencyAmount(
                            currentCharge.amount,
                            code,
                          );
                          const clampedPerUnit = clampCurrencyAmount(
                            currentCharge.amount_per_unit,
                            code,
                          );
                          if (clampedAmount !== currentCharge.amount) {
                            form.setFieldValue(
                              `charges.${index}.amount`,
                              clampedAmount,
                            );
                          }
                          if (
                            clampedPerUnit !== currentCharge.amount_per_unit
                          ) {
                            form.setFieldValue(
                              `charges.${index}.amount_per_unit`,
                              clampedPerUnit,
                            );
                          }
                          const requestedCurrency = code.trim().toUpperCase();
                          chargeCurrencyRequestRef.current[index] =
                            requestedCurrency;
                          if (isBaseCurrency(code)) {
                            form.setFieldValue(`charges.${index}.roe`, 1);
                            roeCacheRef.current.set(requestedCurrency, 1);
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
                            const amt = clampedAmount ?? currentCharge.amount;
                            if (amt != null) {
                              const local = clampLocalAmount(amt * 1) ?? 0;
                              form.setFieldValue(
                                `charges.${index}.amount_in_local`,
                                local,
                              );
                              const headerAmt =
                                calcChargeHeaderAmount(
                                  {
                                    ...currentCharge,
                                    amount: amt,
                                    amount_in_local: local,
                                    currency: code,
                                  },
                                  form.values.currency,
                                  form.values.roe,
                                ) ?? 0;
                              form.setFieldValue(
                                `charges.${index}.header_amount`,
                                headerAmt,
                              );
                            }
                          } else {
                            form.setFieldValue(`charges.${index}.roe`, null);
                            void ensureRoeForCurrency(code).then((newRoe) => {
                              if (
                                chargeCurrencyRequestRef.current[index] !==
                                requestedCurrency
                              ) {
                                return;
                              }
                              const usable = acceptForeignExchangeRate(newRoe);
                              form.setFieldValue(
                                `charges.${index}.roe`,
                                usable,
                              );
                              if (usable == null) {
                                setChargeErrors((prev) => ({
                                  ...prev,
                                  [index]: {
                                    ...(prev[index] ?? {}),
                                    roe: ROE_REQUIRED_FIELD,
                                  },
                                }));
                              } else if (chargeErrors[index]?.roe) {
                                setChargeErrors((prev) => {
                                  if (!prev[index]?.roe) return prev;
                                  const next = { ...prev };
                                  if (next[index]) {
                                    delete next[index].roe;
                                    if (Object.keys(next[index]).length === 0) {
                                      delete next[index];
                                    }
                                  }
                                  return next;
                                });
                              }
                              const latestCharge = form.values.charges[index];
                              const amt =
                                clampCurrencyAmount(
                                  latestCharge.amount,
                                  code,
                                ) ?? latestCharge.amount;
                              if (amt != null && usable != null) {
                                const local =
                                  usable > 0
                                    ? (clampLocalAmount(amt * usable) ?? 0)
                                    : 0;
                                form.setFieldValue(
                                  `charges.${index}.amount_in_local`,
                                  local,
                                );
                                const headerAmt =
                                  calcChargeHeaderAmount(
                                    {
                                      ...latestCharge,
                                      amount: amt,
                                      amount_in_local: local,
                                      currency: code,
                                    },
                                    form.values.currency,
                                    form.values.roe,
                                  ) ?? 0;
                                form.setFieldValue(
                                  `charges.${index}.header_amount`,
                                  headerAmt,
                                );
                              }
                            });
                          }
                          // Clear error when field is updated
                          if (chargeErrors[index]?.currency) {
                            const newErrors = { ...chargeErrors };
                            if (newErrors[index]) {
                              delete newErrors[index].currency;
                              if (Object.keys(newErrors[index]).length === 0) {
                                delete newErrors[index];
                              }
                            }
                            setChargeErrors(newErrors);
                          }
                        }}
                        error={chargeErrors[index]?.currency}
                      />

                      {/* <Group
                           gap={4}
                           align="center"
                           wrap="nowrap"
                           style={{
                            width: "100%",
                            flexDirection: "row",
                            flexWrap: "nowrap",
                            alignItems: "center",
                           }}
                         >
            
                         <Button
                              mt={4}
                              size="xs"
                              variant="light"
                              color="#105476"
                              disabled={isReadOnly}
                              onClick={async () => {
                              const stateId = form.values.state ? Number(form.values.state) : null;
                              const sacCode = charge.tax_code?.trim();
                              
                              if (!stateId || !sacCode) {
                                ToastNotification({
                                  message: "Please ensure State and SAC Code are filled",
                                  type: "error",
                                });
                                return;
                              }

                              try {
                                const res = (await fetchGstRatesByStateSac({
                                  state_id: stateId,
                                  sac_code: sacCode,
                                })) as any;
                                const payload = res?.data?.data ?? res?.data ?? res;
                                const data = payload as GstRatesBySacResponse | null | undefined;

                                const igstRaw = data?.igst_percent;
                                const cgstRaw = data?.cgst_percent;
                                const sgstRaw = data?.sgst_percent;
                                const sameState = data?.same_state ?? false;

                                const rates: GstRates = {
                                  igst: igstRaw == null || igstRaw === "" ? null : Number(igstRaw),
                                  cgst: cgstRaw == null || cgstRaw === "" ? null : Number(cgstRaw),
                                  sgst: sgstRaw == null || sgstRaw === "" ? null : Number(sgstRaw),
                                  same_state: sameState,
                                };

                                // Cache the result
                                const cacheKey = `${stateId}:${sacCode}`;
                                gstRatesCacheRef.current.set(cacheKey, rates);

                                // Update the rates for this index
                                setGstRatesByChargeIndex((prev) => ({
                                  ...prev,
                                  [index]: rates,
                                }));

                                ToastNotification({
                                  message: "GST rates fetched successfully",
                                  type: "success",
                                });
                              } catch (error) {
                                console.error("Error fetching GST rates:", error);
                                ToastNotification({
                                  message: "Failed to fetch GST rates",
                                  type: "error",
                                });
                                setGstRatesByChargeIndex((prev) => ({
                                  ...prev,
                                  [index]: null,
                                }));
                              }
                            }}
                            styles={{
                              root: {
                                height: "28px",
                                minHeight: "28px",
                                padding: "0 6px",
                                flexShrink: 0,
                              },
                            }}
                          >
                            GST Rates
                          </Button>
                         </Group> */}
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.roe}>
                      <FormNumberInput
                        placeholder="ROE"
                        min={0}
                        hideControls
                        decimalScale={ROE_DECIMAL_PLACES}
                        withAsterisk
                        // disabled={isReadOnly}
                        readOnly={
                          isReadOnly ||
                          isChargeBaseCurrency(charge) ||
                          isChargeLockedToBillingRoe(charge)
                        }
                        value={charge.roe || undefined}
                        onChange={(value) => {
                          if (isChargeBaseCurrency(charge)) {
                            form.setFieldValue(`charges.${index}.roe`, 1);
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
                            return;
                          }
                          if (isChargeLockedToBillingRoe(charge)) {
                            const lockedRoe = acceptForeignExchangeRate(
                              form.values.roe,
                            );
                            form.setFieldValue(
                              `charges.${index}.roe`,
                              lockedRoe,
                            );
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
                            return;
                          }
                          const roe = value as number | null;
                          const currentCharge = form.values.charges[index];
                          const derived = calcChargeAmountsFromUnits(
                            currentCharge,
                            form.values.currency,
                            form.values.roe,
                            { roe },
                          );

                          const updatedCharges = form.values.charges.map(
                            (c, i) =>
                              i !== index
                                ? c
                                : {
                                    ...c,
                                    roe,
                                    ...derived,
                                  },
                          );
                          form.setFieldValue("charges", updatedCharges);

                          const currencyRows =
                            (currencyData as {
                              id?: number;
                              code?: string;
                              currency_code?: string;
                            }[]) ?? [];
                          const roeError = validateRoeForCurrency(
                            resolveChargeCurrencyCode(
                              {
                                currency: currentCharge.currency,
                                currency_id: currentCharge.currency_id,
                              },
                              currencyRows,
                            ),
                            roe,
                            defaultBranchCurrency,
                            true,
                            {
                              currencyId: currentCharge.currency_id,
                              branchCurrencyId: defaultBranchCurrencyId,
                            },
                          );
                          if (roeError) {
                            setChargeErrors((prev) => ({
                              ...prev,
                              [index]: {
                                ...(prev[index] ?? {}),
                                roe: roeError,
                              },
                            }));
                          } else {
                            setChargeErrors((prev) => {
                              if (!prev[index]?.roe) return prev;
                              const newErrors = { ...prev };
                              if (newErrors[index]) {
                                delete newErrors[index].roe;
                                if (Object.keys(newErrors[index]).length === 0)
                                  delete newErrors[index];
                              }
                              return newErrors;
                            });
                          }
                        }}
                        error={chargeErrors[index]?.roe}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.noOfUnit}>
                      <FormNumberInput
                        placeholder="No of Unit"
                        min={0}
                        hideControls
                        decimalScale={3}
                        // disabled={isReadOnly}
                        readOnly={isReadOnly}
                        value={charge.no_of_unit ?? undefined}
                        onChange={(value) => {
                          const noOfUnit = parseNoOfUnitForPayload(
                            value as number | null,
                          );
                          const currentCharge = form.values.charges[index];
                          const derived = calcChargeAmountsFromUnits(
                            currentCharge,
                            form.values.currency,
                            form.values.roe,
                            { no_of_unit: noOfUnit },
                          );

                          const updatedCharges = form.values.charges.map(
                            (c, i) =>
                              i !== index
                                ? c
                                : {
                                    ...c,
                                    no_of_unit: noOfUnit,
                                    ...derived,
                                  },
                          );
                          form.setFieldValue("charges", updatedCharges);

                          if (chargeErrors[index]?.amount) {
                            const newErrors = { ...chargeErrors };
                            if (newErrors[index]) {
                              delete newErrors[index].amount;
                              if (Object.keys(newErrors[index]).length === 0)
                                delete newErrors[index];
                            }
                            setChargeErrors(newErrors);
                          }
                        }}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.amountPerUnit}>
                      <FormNumberInput
                        placeholder="Per Unit"
                        min={0}
                        hideControls
                        decimalScale={getCurrencyAmountDecimalScale(
                          charge.currency,
                        )}
                        // disabled={isReadOnly}
                        readOnly={isReadOnly}
                        value={charge.amount_per_unit ?? undefined}
                        onChange={(value) => {
                          const currentCharge = form.values.charges[index];
                          const amountPerUnit = clampCurrencyAmount(
                            value as number | null,
                            currentCharge.currency,
                          );
                          const derived = calcChargeAmountsFromUnits(
                            currentCharge,
                            form.values.currency,
                            form.values.roe,
                            { amount_per_unit: amountPerUnit },
                          );

                          const updatedCharges = form.values.charges.map(
                            (c, i) =>
                              i !== index
                                ? c
                                : {
                                    ...c,
                                    amount_per_unit: amountPerUnit,
                                    ...derived,
                                  },
                          );
                          form.setFieldValue("charges", updatedCharges);

                          if (chargeErrors[index]?.amount) {
                            const newErrors = { ...chargeErrors };
                            if (newErrors[index]) {
                              delete newErrors[index].amount;
                              if (Object.keys(newErrors[index]).length === 0)
                                delete newErrors[index];
                            }
                            setChargeErrors(newErrors);
                          }
                        }}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.currencyAmount}>
                      <FormNumberInput
                        placeholder="Currency Amount"
                        min={0}
                        hideControls
                        decimalScale={getCurrencyAmountDecimalScale(
                          charge.currency,
                        )}
                        withAsterisk
                        readOnly
                        value={charge.amount ?? undefined}
                        error={chargeErrors[index]?.amount}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.headerAmount}>
                      <FormNumberInput
                        placeholder={`Amount in ${form.values.currency ? form.values.currency.toUpperCase() : "(billing currency)"}`}
                        min={0}
                        hideControls
                        groupThousands
                        decimalScale={headerAmountDecimalScale}
                        readOnly
                        value={charge.header_amount ?? undefined}
                      />
                    </Grid.Col>
                    <Grid.Col span={chargeGridCols.localAmount}>
                      <FormNumberInput
                        placeholder="Local Amount"
                        min={0}
                        hideControls
                        groupThousands
                        decimalScale={localAmountDecimalScale}
                        withAsterisk
                        readOnly
                        value={charge.amount_in_local ?? undefined}
                      />
                    </Grid.Col>
                    {showSacColumn && (
                      <Grid.Col span={chargeGridCols.sac}>
                        <FormTextInput
                          placeholder="SAC Code"
                          withAsterisk
                          readOnly={isReadOnly}
                          value={charge.tax_code}
                          rightSection={
                            showGstTax &&
                            gstRatesLoadingByIndex[index] &&
                            (!charge.tax_code ||
                              charge.tax_code.trim() === "") ? (
                              <Loader size="xs" color="#105476" />
                            ) : null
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
                    )}
                    <Grid.Col span={chargeGridCols.drCr}>
                      <Dropdown
                        placeholder="Dr/Cr"
                        dropdownZIndex={chargesDropdownZIndex}
                        data={[
                          { value: "Cr", label: "Cr" },
                          { value: "Dr", label: "Dr" },
                        ]}
                        value={charge.dr_cr ?? chargeDefaultDrCr}
                        // disabled={isReadOnly}
                        readOnly={isReadOnly}
                        onChange={(value) =>
                          form.setFieldValue(
                            `charges.${index}.dr_cr`,
                            (value === "Dr" ? "Dr" : "Cr") as "Cr" | "Dr",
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
                    </Grid.Col>
                    {applyVat && (
                      <Grid.Col span={chargeGridCols.vatRate}>
                        <FormNumberInput
                          placeholder="VAT %"
                          min={0}
                          max={100}
                          hideControls
                          readOnly={isReadOnly || charge.is_tax_row === true}
                          value={(() => {
                            if (charge.is_tax_row === true) return undefined;
                            // Empty stays empty; only this row's rate (incl. 0).
                            if (charge.tax_rate == null) return undefined;
                            const rate = Number(charge.tax_rate);
                            return Number.isFinite(rate) ? rate : undefined;
                          })()}
                          onChange={(value) => {
                            // Cleared field → null (no VAT); do not coerce to 0
                            // and do not inherit another charge's rate.
                            if (
                              value === "" ||
                              value === null ||
                              value === undefined
                            ) {
                              const cleared = form.values.charges.map((c, i) =>
                                i !== index ? c : { ...c, tax_rate: null },
                              );
                              form.setFieldValue("charges", cleared);
                              return;
                            }
                            const parsed = clampMoneyAmount(
                              value as number | null,
                              false,
                            );
                            const updated = form.values.charges.map((c, i) =>
                              i !== index ? c : { ...c, tax_rate: parsed },
                            );
                            form.setFieldValue("charges", updated);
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
                    )}
                    {applyVat && (
                      <Grid.Col span={chargeGridCols.vatAmount}>
                        <FormNumberInput
                          key={`vat-amt-${index}-${form.values.currency ?? ""}-${String(charge.tax_rate ?? "")}-${charge.header_amount ?? ""}-${charge.amount_in_local ?? ""}-${charge.amount ?? ""}`}
                          placeholder="VAT Amount"
                          min={0}
                          hideControls
                          decimalScale={getVatAmountDecimalScale(
                            form.values.currency,
                          )}
                          readOnly
                          value={(() => {
                            const amount = computeChargeVatAmount(
                              charge,
                              form.values.currency,
                            );
                            return amount > 0 ? amount : undefined;
                          })()}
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
                    {showGstTax && effectiveHeaderSameState === true && (
                      <Grid.Col span={chargeGridCols.cgst}>
                        <FormTextInput
                          placeholder="CGST"
                          value={formatGstAmountForChargeCell(
                            resolveGstAmountForChargeDisplay(
                              charge,
                              gstRatesByChargeIndex[index],
                              "cgst",
                              preferSavedGstAmounts,
                            ),
                          )}
                          readOnly
                          rightSection={(() => {
                            if (preferSavedGstAmounts && charge.id != null)
                              return null;
                            const display = formatGstAmountForChargeCell(
                              resolveGstAmountForChargeDisplay(
                                charge,
                                gstRatesByChargeIndex[index],
                                "cgst",
                                false,
                              ),
                            );
                            return gstRatesLoadingByIndex[index] &&
                              display === "" &&
                              gstRatesFromCharge(charge) == null ? (
                              <Loader size="xs" color="#105476" />
                            ) : null;
                          })()}
                          styles={{
                            root: { flex: "0 0 88px" },
                            input: {
                              fontSize: "11px",
                              fontFamily: "Inter",
                              height: "28px",
                            },
                          }}
                        />
                      </Grid.Col>
                    )}
                    {showGstTax && effectiveHeaderSameState === true && (
                      <Grid.Col span={chargeGridCols.sgst}>
                        <FormTextInput
                          placeholder="SGST"
                          value={formatGstAmountForChargeCell(
                            resolveGstAmountForChargeDisplay(
                              charge,
                              gstRatesByChargeIndex[index],
                              "sgst",
                              preferSavedGstAmounts,
                            ),
                          )}
                          readOnly
                          rightSection={(() => {
                            if (preferSavedGstAmounts && charge.id != null)
                              return null;
                            const display = formatGstAmountForChargeCell(
                              resolveGstAmountForChargeDisplay(
                                charge,
                                gstRatesByChargeIndex[index],
                                "sgst",
                                false,
                              ),
                            );
                            return gstRatesLoadingByIndex[index] &&
                              display === "" &&
                              gstRatesFromCharge(charge) == null ? (
                              <Loader size="xs" color="#105476" />
                            ) : null;
                          })()}
                          styles={{
                            root: { flex: "0 0 88px" },
                            input: {
                              fontSize: "11px",
                              fontFamily: "Inter",
                              height: "28px",
                            },
                          }}
                        />
                      </Grid.Col>
                    )}
                    {showGstTax && effectiveHeaderSameState === false && (
                      <Grid.Col span={chargeGridCols.igst}>
                        <FormTextInput
                          placeholder="IGST"
                          value={formatGstAmountForChargeCell(
                            resolveGstAmountForChargeDisplay(
                              charge,
                              gstRatesByChargeIndex[index],
                              "igst",
                              preferSavedGstAmounts,
                            ),
                          )}
                          readOnly
                          rightSection={(() => {
                            if (preferSavedGstAmounts && charge.id != null)
                              return null;
                            const display = formatGstAmountForChargeCell(
                              resolveGstAmountForChargeDisplay(
                                charge,
                                gstRatesByChargeIndex[index],
                                "igst",
                                false,
                              ),
                            );
                            return gstRatesLoadingByIndex[index] &&
                              display === "" &&
                              gstRatesFromCharge(charge) == null ? (
                              <Loader size="xs" color="#105476" />
                            ) : null;
                          })()}
                          styles={{
                            root: { flex: "0 0 88px" },
                            input: {
                              fontSize: "11px",
                              fontFamily: "Inter",
                              height: "28px",
                            },
                          }}
                        />
                      </Grid.Col>
                    )}
                    <Grid.Col span={chargeGridCols.actions}>
                      {!isReadOnly && (
                        <Group gap="xs" wrap="nowrap">
                          {form.values.charges.length > 1 && (
                            <Button
                              variant="light"
                              color="red"
                              size="sm"
                              px={12}
                              onClick={() => {
                                setGstRatesByChargeIndex((prev) => {
                                  const next: Record<number, GstRates | null> =
                                    {};
                                  Object.entries(prev).forEach(
                                    ([key, value]) => {
                                      const idx = Number(key);
                                      if (Number.isNaN(idx) || idx === index)
                                        return;
                                      next[idx > index ? idx - 1 : idx] = value;
                                    },
                                  );
                                  return next;
                                });
                                setGstRatesLoadingByIndex((prev) => {
                                  const next: Record<number, boolean> = {};
                                  Object.entries(prev).forEach(
                                    ([key, value]) => {
                                      const idx = Number(key);
                                      if (Number.isNaN(idx) || idx === index)
                                        return;
                                      next[idx > index ? idx - 1 : idx] = value;
                                    },
                                  );
                                  return next;
                                });
                                setVatRatesByChargeIndex((prev) => {
                                  const next: Record<number, VatRates | null> =
                                    {};
                                  Object.entries(prev).forEach(
                                    ([key, value]) => {
                                      const idx = Number(key);
                                      if (Number.isNaN(idx) || idx === index)
                                        return;
                                      next[idx > index ? idx - 1 : idx] = value;
                                    },
                                  );
                                  return next;
                                });
                                setVatRatesLoadingByIndex((prev) => {
                                  const next: Record<number, boolean> = {};
                                  Object.entries(prev).forEach(
                                    ([key, value]) => {
                                      const idx = Number(key);
                                      if (Number.isNaN(idx) || idx === index)
                                        return;
                                      next[idx > index ? idx - 1 : idx] = value;
                                    },
                                  );
                                  return next;
                                });
                                const nextUnits: Record<number, string> = {};
                                Object.entries(
                                  chargeUnitsByIndexRef.current,
                                ).forEach(([key, value]) => {
                                  const idx = Number(key);
                                  if (Number.isNaN(idx) || idx === index)
                                    return;
                                  nextUnits[idx > index ? idx - 1 : idx] =
                                    value;
                                });
                                chargeUnitsByIndexRef.current = nextUnits;
                                lastVatRatesFetchKeyRef.current = "";
                                form.removeListItem("charges", index);
                              }}
                            >
                              <IconTrash size={16} />
                            </Button>
                          )}
                          {form.values.charges.length - 1 === index && (
                            <Button
                              radius="sm"
                              px={12}
                              size="sm"
                              variant="light"
                              color="#105476"
                              onClick={() => {
                                // New charge currency = local currency (active branch) from store, not billing currency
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
                                const newIndex = form.values.charges.length;
                                chargeUnitsByIndexRef.current[newIndex] = "|";
                                const defaultShipmentId =
                                  String(
                                    form.values.shipment_no ?? "",
                                  ).trim() || undefined;
                                void ensureRoeForCurrency(
                                  newChargeCurrency,
                                ).then((roe) => {
                                  form.insertListItem("charges", {
                                    charge_id: null,
                                    charge_name: "",
                                    charge_master_name: "",
                                    shipment_id: defaultShipmentId,
                                    shipper_id: "",
                                    unit_code: "",
                                    unit_id: "",
                                    no_of_unit: null,
                                    currency: newChargeCurrency,
                                    currency_id: newChargeCurrencyId,
                                    billing_currency: null,
                                    roe: isBaseCurrency(newChargeCurrency)
                                      ? 1
                                      : roe,
                                    amount_per_unit: null,
                                    amount: null,
                                    header_amount: null,
                                    amount_in_local: null,
                                    tax_code: "",
                                    dr_cr: chargeDefaultDrCr,
                                  });
                                });
                              }}
                            >
                              <IconPlus size={16} />
                            </Button>
                          )}
                        </Group>
                      )}
                    </Grid.Col>
                  </Grid>
                ))}
                {/* </Box> */}

                {/* Totals — net local total; GST/VAT tax totals when applicable */}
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
                      <Grid.Col span={applyVat ? 6 : showGstTax ? 3 : 6}>
                        <Box>
                          <Text size="sm" fw={500} c="dimmed" mb={4}>
                            Local Amount Total
                          </Text>
                          <Text size="lg" fw={600} c="#105476">
                            {formatMoneyAmountForUi(
                              chargeSectionTotals.local_total,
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
                                vatSectionTotal,
                                vatTotalWholeNumbersOnly,
                              )}
                            </Text>
                          </Box>
                        </Grid.Col>
                      )}
                      {showGstTax && (
                        <>
                          <Grid.Col span={3}>
                            <Box>
                              <Text size="sm" fw={500} c="dimmed" mb={4}>
                                IGST Total
                              </Text>
                              <Text size="lg" fw={600} c="#105476">
                                {formatMoneyAmountForUi(
                                  gstSectionTotals.igst_total,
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
                                  gstSectionTotals.cgst_total,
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
                                  gstSectionTotals.sgst_total,
                                )}
                              </Text>
                            </Box>
                          </Grid.Col>
                        </>
                      )}
                    </Grid>
                  </Box>
                )}
              </Tabs.Panel>

              {saveResponse && showTaxTab && (
                <Tabs.Panel value="tax">
                  {gstBreakupLoading && (
                    <Stack align="center" py="xl">
                      <Loader size="md" color="#105476" />
                      <Text size="sm" c="dimmed">
                        {isVatInvoiceUser
                          ? "Loading VAT breakup..."
                          : "Loading GST breakup..."}
                      </Text>
                    </Stack>
                  )}
                  {!gstBreakupLoading &&
                    !gstBreakup &&
                    chargesTabActive === "tax" &&
                    saveResponse?.id && (
                      <Text size="sm" c="dimmed" py="md">
                        {isVatInvoiceUser
                          ? "No VAT breakup data."
                          : "No GST breakup data."}
                      </Text>
                    )}
                  {!gstBreakupLoading && gstBreakup && applyVat && (
                    <>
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
                            {(gstBreakup.percentage_wise_totals ?? []).map(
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
                                Total: {gstBreakup.total ?? "0.00"}
                              </Table.Td>
                            </Table.Tr>
                          </Table.Tfoot>
                        </Table>
                      </ScrollArea>
                    </>
                  )}
                  {!gstBreakupLoading && gstBreakup && showGstTax && (
                    <>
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
                                    {row.charge_name ?? "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.rate != null && row.rate_type != null
                                      ? `${row.rate}${row.rate_type}`
                                      : "—"}
                                  </Table.Td>
                                  <Table.Td style={{ fontSize: "13px" }}>
                                    {row.total_amount != null
                                      ? Number(row.total_amount)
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
                                {gstBreakup.total ?? "0.00"}
                              </Table.Td>
                            </Table.Tr>
                          </Table.Tfoot>
                        </Table>
                      </ScrollArea>
                    </>
                  )}
                  {chargesTabActive === "tax" &&
                    saveResponse &&
                    !saveResponse.id && (
                      <Text size="sm" c="dimmed" py="md">
                        Save the invoice to load tax breakup.
                      </Text>
                    )}
                </Tabs.Panel>
              )}
            </Tabs>
          </Box>

          {/* Action Buttons */}
          <Group justify="flex-end" mt="xl">
            <Button
              variant="outline"
              color="#105476"
              onClick={() => handleInvoiceBack()}
            >
              Cancel
            </Button>
            {!isReadOnly && (
              <>
                <Button
                  type="submit"
                  color="#105476"
                  rightSection={<IconChevronRight size={16} />}
                  loading={isSubmitting}
                >
                  {saveResponse?.id
                    ? `Update ${resolvedDocumentLabel}`
                    : `Save ${resolvedDocumentLabel}`}
                </Button>
                {saveResponse &&
                  canPostDocuments &&
                  saveResponse.status?.toUpperCase() === "UNPOSTED" &&
                  !invoiceIsPosted && (
                    <Button
                      type="button"
                      color="black"
                      variant="filled"
                      loading={isPosting}
                      onClick={handlePostInvoice}
                    >
                      {`Post ${resolvedDocumentLabel}`}
                    </Button>
                  )}
              </>
            )}
            {canEditChinaFapiaoAfterPost && (
              <Button
                type="button"
                color="#105476"
                rightSection={<IconChevronRight size={16} />}
                loading={isSubmitting}
                onClick={handleChinaPostedFapiaoUpdate}
              >
                {`Update ${resolvedDocumentLabel}`}
              </Button>
            )}
          </Group>
        </Box>
      </Stack>

      {/* Duplicate invoice confirmation modal — body text is API `message` */}
      <Modal
        opened={duplicateConfirmOpened}
        onClose={closeDuplicateConfirmModal}
        title={
          <Group gap="sm" wrap="nowrap">
            <IconAlertTriangle size={20} color="#c2410c" />
            <Text fw={600} size="md" c="#0f172a">
              Confirmation
            </Text>
          </Group>
        }
        size="md"
        centered
        radius="md"
        padding="lg"
      >
        <Stack gap="lg">
          <Text size="sm" c="#0f172a" lh={1.6} style={{ whiteSpace: "pre-wrap" }}>
            {duplicateConfirmMessage}
          </Text>

          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={closeDuplicateConfirmModal}>
              No
            </Button>
            <Button
              color="#105476"
              leftSection={<IconCheck size={16} />}
              onClick={() => void handleConfirmDuplicateInvoice()}
              loading={isSubmitting}
            >
              Yes
            </Button>
          </Group>
        </Stack>
      </Modal>

      {/* PDF Preview Modal */}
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

export default InvoiceCreate;

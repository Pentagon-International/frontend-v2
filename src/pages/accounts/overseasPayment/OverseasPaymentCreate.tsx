import {
  Badge,
  Box,
  Button,
  Card,
  Grid,
  Group,
  Loader,
  Menu,
  ActionIcon,
  Modal,
  NumberInput,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import {
  IconArrowLeft,
  IconChevronRight,
  IconPlus,
  IconTrash,
  IconFileInvoice,
  IconUpload,
  IconDownload,
  IconX,
  IconDotsVertical,
  IconListDetails,
} from "@tabler/icons-react";
import { useMemo, useState, useEffect, useRef, useCallback } from "react";
import { useDisclosure } from "@mantine/hooks";
import { Dropzone } from "@mantine/dropzone";
import { useNavigate, useLocation } from "react-router-dom";
import EditPageHeadingRow from "../../../components/EditPageHeadingRow";
import {
  mergeEditPageAuditSources,
  appendEditPageAuditPatch,
} from "../../../utils/editPageAuditInfo";
import { getServerErrorMessage } from "../../../utils/apiErrorMessage";
import { allowSupplierInvoicePaymentPost } from "../../../utils/supplierInvoicePayReceiptCheck";
import {
  clickableAdjustmentDocumentNoStyles,
  useGlobalSearchDocumentNavigation,
} from "../../../hooks/useGlobalSearchDocumentNavigation";
import { useViewAllocationDocs } from "../../../hooks/useViewAllocationDocs";
import OutstandingDocumentsSelectModal from "../../../components/OutstandingDocumentsSelectModal";
import { navigateFinanceReturn } from "../invoices/financeDocumentNavigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { URL } from "../../../api/serverUrls";
import {
  Dropdown,
  SearchableSelect,
  SingleDateInput,
  ToastNotification,
} from "../../../components";
import { getAPICall } from "../../../service/getApiCall";
import { API_HEADER } from "../../../store/storeKeys";
import { postAPICall } from "../../../service/postApiCall";
import { commonSearchAPI } from "../../../service/searchApi";
import { apiCallProtected } from "../../../api/axios";
import useAuthStore from "../../../store/authStore";
import useDateFormat from "../../../hooks/useDateFormat";
import dayjs from "dayjs";
import {
  MAKER_CHECKER_DOCUMENT,
  useCanPostDocuments,
} from "../../../hooks/useCanPostDocuments";
import { useAccountsDocumentCurrencyRoe } from "../../../hooks/useAccountsDocumentCurrencyRoe";
import {
  parseRoeForPayload,
  ROE_DECIMAL_PLACES,
  ROE_MAX_VALUE,
} from "../../../utils/exchangeRateRoe";
import {
  bindMoneyWholeNumberMode,
  clampCurrencyMoneyAmountBound,
  clampMoneyAmountBound,
  formatMoneyAmountBound,
  formatMoneyAmountForUi,
  getAmountDecimalScale,
  isVietnamBranchFromUser,
  roundLocalMoneyToDecimals,
} from "../../../utils/nonDecimalMoneyAmount";
import { getAmountNumberInputFormatProps } from "../../../utils/amountDisplayFormat";

const PAYMENT_TYPE_OPTIONS = [
  { value: "CHEQUE", label: "CHEQUE" },
  { value: "ONLINE", label: "ONLINE" },
  { value: "CASH", label: "CASH" },
  { value: "NEFT", label: "NEFT" },
  { value: "TT", label: "TT" },
];

const DR_CR_OPTIONS = [
  { value: "Cr", label: "Cr" },
  { value: "Dr", label: "Dr" },
];

const fetchCurrencyMaster = async () => {
  try {
    const response = await getAPICall(`${URL.currencyMaster}`, API_HEADER);
    return response;
  } catch (error) {
    console.error("Error fetching currency master:", error);
    return [];
  }
};

// Header daybook: document_type PMT for Payment
const fetchDaybookPMT = async () => {
  try {
    const payload = { filters: { document_type: "PMT" } };
    const response = await postAPICall(URL.daybook, payload, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? [];
  } catch (error) {
    console.error("Error fetching daybook (PMT):", error);
    return [];
  }
};

// Adjustments/allocations section daybook: document_type CRJ for Payment
const fetchDaybookCRJ = async () => {
  try {
    const payload = { filters: { document_type: "CRJ" } };
    const response = await postAPICall(URL.daybook, payload, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? [];
  } catch (error) {
    console.error("Error fetching daybook (CRJ):", error);
    return [];
  }
};

// Payment reversal header daybook: document_type PMTREV
const fetchDaybookPMTREV = async () => {
  try {
    const payload = { filters: { document_type: "PMTREV" } };
    const response = await postAPICall(URL.daybook, payload, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? [];
  } catch (error) {
    console.error("Error fetching daybook (PMTREV):", error);
    return [];
  }
};

const AMOUNT_MAX = 9999999999999.99;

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

function toLocalAmount(
  value: number | string | null | undefined,
): number | null {
  const rounded = roundLocalMoneyToDecimals(value);
  return rounded == null || !Number.isFinite(rounded) ? null : rounded;
}

function formatChartOfAccountsLabel(
  glName: string | null | undefined,
  glAccountCode: string | null | undefined,
  accountName: string | null | undefined,
): string {
  const a = String(glName ?? "").trim();
  const b = String(glAccountCode ?? "").trim();
  const c = String(accountName ?? "").trim();
  return [c, b, a].filter(Boolean).join(" - ");
}

type DetailRow = {
  id?: number | null;
  subledger_id?: string | null;
  /** GL account code (used for allocations filter) */
  account_code?: string;
  customer_code: string;
  customer_display: string;
  narration: string;
  currency: string;
  roe: number | null;
  amount: number | null;
  local_amount: number | null;
  dr_cr: "Cr" | "Dr";
};

type AdjustmentRow = {
  id?: number | null;
  invoice_id?: number | null;
  location: string;
  type: string;
  /** GL account code from the allocated document; sent on allocation payload. */
  account_code: string;
  subledger: string;
  subledger_display: string;
  daybook_id: string;
  document_no: string;
  doc_date: Date | null;
  currency: string;
  roe: number | null;
  adj_curr_amount: number | null;
  adj_local_amount: number | null;
  /** Outstanding allocation serial; sent back on the payment allocation payload. */
  obj_sno?: string | null;
  /** Outstanding allocation side; used for party/header net (Cr − Dr). */
  dr_cr?: "Cr" | "Dr" | null;
};

type InvoiceCombinedItem = {
  id?: number;
  doc_id?: number | string;
  document_no?: string;
  inv_crn_no?: string | null;
  document_date?: string;
  due_date?: string;
  total?: number | string;
  document_amount?: number | string;
  daybook_id?: number | string;
  day_book_id?: number | string;
  daybook_name?: string;
  day_book_type?: string;
  day_book_document_type?: string;
  currency_id?: number | string;
  currency_code?: string;
  account_code?: string;
  roe?: number | string;
  amount?: number | string;
  amount_in_local?: number | string;
  obj_sno?: string | number | null;
  dr_cr?: string | null;
  [key: string]: unknown;
};

function normalizeAllocationDrCr(
  value: unknown,
): "Cr" | "Dr" | null {
  const v = String(value ?? "")
    .trim()
    .toUpperCase();
  if (v === "CR" || v === "CREDIT" || v === "C") return "Cr";
  if (v === "DR" || v === "DEBIT" || v === "D") return "Dr";
  return null;
}

/** Use only dr_cr received from outstanding / saved allocation APIs (no type inference). */
function resolveAllocationDrCr(a: {
  dr_cr?: "Cr" | "Dr" | null;
}): "Cr" | "Dr" | null {
  return normalizeAllocationDrCr(a.dr_cr);
}

/** Payment allocation net = Cr − Dr. Missing dr_cr counts as Cr. */
function paymentAllocationNetSign(
  drCr: "Cr" | "Dr" | null | undefined,
): 1 | -1 {
  return drCr === "Dr" ? -1 : 1;
}

function sumPaymentAllocationNetCurr(adjustments: AdjustmentRow[]): number {
  const sum = adjustments.reduce((s, a) => {
    const amt = clampAmount(a.adj_curr_amount) ?? 0;
    return s + paymentAllocationNetSign(resolveAllocationDrCr(a)) * amt;
  }, 0);
  return clampAmount(sum) ?? 0;
}

function normalizeObjSno(value: unknown): string {
  return String(value ?? "").trim();
}

function allocationDocumentKey(documentNo: unknown, objSno: unknown): string {
  return `${String(documentNo ?? "").trim()}|${normalizeObjSno(objSno)}`;
}

function getMatchingAllocationsForParty(
  row: DetailRow,
  adjustments: AdjustmentRow[],
): AdjustmentRow[] {
  const partyCode = (row.customer_code ?? "").toString().trim();
  const partyDisplay = (row.customer_display ?? "").toString().trim();
  return adjustments.filter((a) => {
    const matchesParty =
      (partyCode && (a.subledger ?? "").toString().trim() === partyCode) ||
      (partyDisplay &&
        (a.subledger_display ?? "").toString().trim() === partyDisplay);
    if (!matchesParty) return false;
    const hasDocument = (a.document_no ?? "").toString().trim() !== "";
    const hasLocal =
      a.adj_local_amount != null &&
      Number.isFinite(a.adj_local_amount) &&
      a.adj_local_amount !== 0;
    const hasCurr =
      a.adj_curr_amount != null &&
      Number.isFinite(a.adj_curr_amount) &&
      a.adj_curr_amount !== 0;
    return hasDocument || hasLocal || hasCurr;
  });
}

/** Party amount from allocation Dr/Cr (Cr − Dr of adj curr); local = amount × party ROE. */
function computeSyncedOverseasDetailRow(
  row: DetailRow,
  adjustments: AdjustmentRow[],
): DetailRow {
  const matching = getMatchingAllocationsForParty(row, adjustments);
  if (matching.length === 0) return row;
  const amount = clampAmount(sumPaymentAllocationNetCurr(matching));
  const roeVal =
    row.roe != null && Number.isFinite(row.roe) && row.roe !== 0 ? row.roe : 1;
  const local =
    amount != null && Number.isFinite(amount)
      ? clampLocalAmount(amount * roeVal)
      : row.local_amount;
  return {
    ...row,
    amount,
    local_amount: local,
  };
}

function parseAllocationDocumentRoe(roe: unknown): number | null {
  if (roe == null || roe === "") return null;
  if (typeof roe === "number") return Number.isFinite(roe) ? roe : null;
  const n = parseFloat(String(roe));
  return Number.isFinite(n) ? n : null;
}

function seedAllocationRoeMap(
  map: Map<string, number>,
  items: InvoiceCombinedItem[],
) {
  for (const inv of items) {
    const docNo = (inv.document_no ?? "").toString().trim();
    const roe = parseAllocationDocumentRoe(inv.roe);
    if (docNo && roe != null) map.set(docNo, roe);
  }
}

function resolveAdjustmentDocumentRoe(
  adjustment: AdjustmentRow,
  roeByDocument: Map<string, number>,
): number | null {
  const fromRow = parseAllocationDocumentRoe(adjustment.roe);
  if (fromRow != null) return fromRow;
  const docNo = (adjustment.document_no ?? "").toString().trim();
  if (!docNo) return null;
  const fromMap = roeByDocument.get(docNo);
  return fromMap != null && Number.isFinite(fromMap) ? fromMap : null;
}

function calcAdjLocalFromCurr(
  curr: number | null,
  documentRoe: number | null,
): number | null {
  if (curr == null || !Number.isFinite(curr)) return null;
  if (documentRoe == null || !Number.isFinite(documentRoe)) return null;
  return clampAmount(curr * documentRoe);
}

function resolveSupplierInvoiceId(inv: InvoiceCombinedItem): number | null {
  const docIdRaw = inv.doc_id;
  if (docIdRaw != null) {
    const docId = Number(docIdRaw);
    if (Number.isFinite(docId) && docId > 0) return docId;
  }
  if (inv.id != null) {
    const id = Number(inv.id);
    if (Number.isFinite(id) && id > 0) return id;
  }
  return null;
}

const fetchOutstandingAllocations = async (payload: {
  account_code: string;
  subledger_code: string;
}): Promise<InvoiceCombinedItem[]> => {
  const response = await postAPICall(
    URL.outstandingAllocations,
    payload,
    API_HEADER,
  );
  const res = response as
    { data?: InvoiceCombinedItem[] } | InvoiceCombinedItem[];
  const data = Array.isArray(res) ? res : res?.data;
  return Array.isArray(data) ? data : [];
};

type PaymentListItem = {
  id?: number;
  payment_no?: string;
  reverse_payment_no?: string;
  status?: string;
  date?: string;
  day_book_id?: number;
  day_book_name?: string;
  day_book_code?: string;
  type?: string;
  currency_code?: string;
  currency_id?: number;
  roe?: string | number;
  amount?: string | number;
  local_amount?: string | number;
  narration?: string;
  note?: string;
  account_code?: string;
  received_from?: string;
  bank?: string;
  branch?: string;
  cheque_no?: string;
  cheque_date?: string | null;
  chq_clrd_date?: string | null;
  utr_no?: string | null;
  dr_cr?: string;
  parties?: Array<{
    id?: number;
    subledger_id?: number;
    subledger_code?: string;
    subledger_name?: string;
    account_code?: string;
    gl_account_code?: string;
    narration?: string;
    currency_code?: string;
    currency_id?: number;
    roe?: string | number;
    amount?: string | number;
    local_amount?: string | number;
    dr_cr?: string;
  }>;
  allocations?: Array<{
    id?: number;
    invoice_id?: number;
    supplier_invoice_id?: number;
    invoice_roe?: string | number;
    subledger_id?: number;
    account_code?: string;
    subledger_code?: string;
    subledger_name?: string;
    location?: string;
    type?: string;
    type_name?: string;
    type_id?: number;
    day_book_id?: number;
    day_book_name?: string;
    day_book_code?: string;
    document_no?: string;
    document_date?: string;
    obj_sno?: string | number | null;
    dr_cr?: string | null;
    adj_curr_amount?: string | number;
    adj_local_amount?: string | number;
    currency_code?: string;
    currency_id?: number;
    roe?: string | number;
  }>;
  [key: string]: unknown;
};

type SupportingDocument = {
  name: string;
  file: File | null;
  document_url?: string;
  document_id?: number;
  original_document_name?: string;
};

type PaymentFormValues = {
  daybook_id: string;
  type: string;
  date: Date | null;
  currency: string;
  roe: number | null;
  amount: number | null;
  local_amount: number | null;
  narration: string;
  bank: string;
  branch: string;
  cheque_no: string;
  cheque_date: Date | null;
  chq_clrd_date: Date | null;
  utr_no: string;
  details: DetailRow[];
  adjustments: AdjustmentRow[];
  supporting_documents: SupportingDocument[];
};

function flipDrCr(side: "Dr" | "Cr"): "Dr" | "Cr" {
  return side === "Dr" ? "Cr" : "Dr";
}

function mapPaymentPartyDrCr(
  raw: string | null | undefined,
  flipForReversalSource: boolean,
): "Cr" | "Dr" {
  const side =
    String(raw ?? "")
      .trim()
      .toLowerCase() === "dr"
      ? "Dr"
      : "Cr";
  if (!flipForReversalSource) return side;
  return flipDrCr(side);
}

/** Payment header nets Dr − Cr; reversal nets Cr − Dr so the header amount matches the source payment. */
function paymentPartyHeaderNetSign(
  drCr: "Cr" | "Dr",
  isReversal: boolean,
): 1 | -1 {
  const isDr = drCr === "Dr";
  if (isReversal) return isDr ? -1 : 1;
  return isDr ? 1 : -1;
}

const OVERSEAS_DEFAULT_CURRENCY = "USD";

const getDefaultDetailRow = (
  currency: string = OVERSEAS_DEFAULT_CURRENCY,
  isReversalFlow = false,
): DetailRow => ({
  subledger_id: null,
  account_code: "",
  customer_code: "",
  customer_display: "",
  narration: "",
  currency,
  roe: 1,
  amount: null,
  local_amount: null,
  dr_cr: isReversalFlow ? "Cr" : "Dr",
});

const getDefaultAdjustmentRow = (
  currency: string = OVERSEAS_DEFAULT_CURRENCY,
): AdjustmentRow => ({
  location: "",
  type: "",
  account_code: "",
  subledger: "",
  subledger_display: "",
  daybook_id: "",
  document_no: "",
  doc_date: null,
  currency,
  roe: null,
  adj_curr_amount: null,
  adj_local_amount: null,
  invoice_id: null,
  obj_sno: null,
  dr_cr: null,
});

function normalizeDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === undefined) return null;
  if (value instanceof Date) return value;
  const d = new Date(value as string);
  return isNaN(d.getTime()) ? null : d;
}

/** YYYY-MM-DD for overseas payment API payloads (local calendar day) */
function formatDateDDMMYYYY(date: Date | null | undefined): string {
  if (date == null) return "";
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const y = d.getFullYear();
  return `${y}-${m}-${day}`;
}

const fieldStyles = {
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
  label: fieldStyles.label,
};

const reversalNonEditableStyles = {
  root: {
    opacity: 1,
    pointerEvents: "none" as const,
  },
  input: {
    fontSize: "13px",
    fontFamily: "Inter",
    height: "36px",
    backgroundColor: "#f5f5f5",
    cursor: "default",
    opacity: 1,
    pointerEvents: "none" as const,
  },
  label: fieldStyles.label,
};

/** Party row fields still missing. 0 counts as a missing amount. */
function getMissingPartyFields(row: DetailRow): {
  account: boolean;
  amount: boolean;
  localAmount: boolean;
} {
  return {
    account:
      !String(row.customer_code ?? "").trim() &&
      !String(row.account_code ?? "").trim(),
    amount: !row.amount,
    localAmount: !row.local_amount,
  };
}

/** Same field styles with a red border when a required party field is missing. */
function withRequiredBorder<T extends { input: object }>(
  styles: T,
  showError: boolean,
) {
  if (!showError) return styles;
  return {
    ...styles,
    input: { ...styles.input, borderColor: "var(--mantine-color-error)" },
  };
}

function parseDocumentDate(value: string | null | undefined): Date | null {
  if (value == null || String(value).trim() === "") return null;
  const s = String(value).trim();
  const parts = s.split("-");
  if (parts.length === 3) {
    const [a, b, c] = parts;
    const day = parseInt(a, 10);
    const month = parseInt(b, 10) - 1;
    const year = parseInt(c, 10);
    if (
      c.length === 4 &&
      !isNaN(day) &&
      !isNaN(month) &&
      !isNaN(year) &&
      month >= 0 &&
      month <= 11
    ) {
      const d = new Date(year, month, day);
      if (!isNaN(d.getTime())) return d;
    }
    if (a.length === 4) {
      const d = new Date(s);
      if (!isNaN(d.getTime())) return d;
    }
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function formatDocumentDateDisplay(
  value: string | null | undefined,
  dateFormat: string,
): string {
  const d = parseDocumentDate(value);
  return d ? dayjs(d).format(dateFormat) : "—";
}

function formatOutstandingDocumentAmountInLocal(
  amountInLocal: number | string | null | undefined,
): string {
  if (amountInLocal == null || amountInLocal === "") return "—";
  if (typeof amountInLocal === "number")
    return Number.isFinite(amountInLocal)
      ? formatMoneyAmountForUi(amountInLocal)
      : "—";
  const n = parseFloat(String(amountInLocal).trim());
  return Number.isFinite(n) ? formatMoneyAmountForUi(n) : String(amountInLocal);
}

/** First non-empty trimmed string — API often returns `payment_no: ""` where `??` would not fall back. */
function firstNonEmptyString(
  ...candidates: Array<string | number | null | undefined>
): string {
  for (const c of candidates) {
    if (c == null) continue;
    const s = String(c).trim();
    if (s !== "") return s;
  }
  return "";
}

type PaymentCreateProps = {
  titleOverride?: string;
  backPath?: string;
  isReversal?: boolean;
};

export default function OverseasPaymentCreate({
  titleOverride = "Create Overseas Payment",
  backPath = "/overseas-payment",
  isReversal: _isReversal = false,
}: PaymentCreateProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const handleBack = () => {
    navigateFinanceReturn(navigate, location.state, backPath);
  };
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const dateFormat = useDateFormat();
  const getDocumentNavigationOptions = useMemo(
    () => () => ({
      returnTo: location.pathname,
      returnToState: location.state,
    }),
    [location.pathname, location.state],
  );
  const { onDocumentNoClick, documentNavUi } =
    useGlobalSearchDocumentNavigation({
      getOptions: getDocumentNavigationOptions,
    });
  const { openViewAllocationDocs, viewAllocationDocsUi } =
    useViewAllocationDocs();
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const currencyAmountDecimalScale = getAmountDecimalScale(false);

  const localAmountDecimalScale = getAmountDecimalScale(isVietnamBranch);
  const canPostDocuments = useCanPostDocuments(
    _isReversal
      ? MAKER_CHECKER_DOCUMENT.paymentReversal
      : MAKER_CHECKER_DOCUMENT.payment,
  );
  const [loadedDetails, setLoadedDetails] = useState<DetailRow[] | null>(null);
  const sourcePaymentNoRef = useRef<string>("");
  const [reversePaymentSaveResponse, setReversePaymentSaveResponse] = useState<{
    id?: number;
    payment_no?: string;
    reverse_payment_no?: string;
    status?: string;
  } | null>(null);

  const {
    localCurrency,
    isLocalCurrency,
    syncRoeForCurrencyChange,
    onRoeValueChange,
    validateRoeField,
    validateRoeToast,
  } = useAccountsDocumentCurrencyRoe();
  const defaultBranch =
    user?.branches?.find((b) => b.is_default) || user?.branches?.[0];
  const [dropdownZIndex] = useState(300);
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

  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceModalDetailRowIndex, setInvoiceModalDetailRowIndex] = useState<
    number | null
  >(null);
  /** When set, allocations API is triggered (or served from cache) for this filter */
  const [invoiceModalAllocationFilter, setInvoiceModalAllocationFilter] =
    useState<{ account_code: string; subledger_code: string } | null>(null);
  const [invoiceList, setInvoiceList] = useState<InvoiceCombinedItem[]>([]);
  const allocationRoeByDocumentRef = useRef<Map<string, number>>(new Map());
  const [
    isOpeningSupplierInvoiceFromModal,
    setIsOpeningSupplierInvoiceFromModal,
  ] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  /** True after a UTR is stored. The value can be entered once, including on a posted payment. */
  const [utrLocked, setUtrLocked] = useState(false);
  const [saveResponse, setSaveResponse] = useState<{
    id?: number;
    payment_no?: string;
    document_no?: string;
    status?: string;
    jv_no?: string | null;
  } | null>(null);
  const [auditPatch, setAuditPatch] = useState<Record<string, unknown> | null>(
    null,
  );

  const branchCode =
    (defaultBranch as { branch_code?: string } | undefined)?.branch_code ?? "";

  const form = useForm<PaymentFormValues>({
    initialValues: {
      daybook_id: "",
      type: "NEFT",
      date: new Date(),
      currency: OVERSEAS_DEFAULT_CURRENCY,
      roe: 1,
      amount: null,
      local_amount: null,
      narration: "",
      bank: "",
      branch: "",
      cheque_no: "",
      cheque_date: null,
      chq_clrd_date: null,
      utr_no: "",
      details: [getDefaultDetailRow(OVERSEAS_DEFAULT_CURRENCY, _isReversal)],
      adjustments: [getDefaultAdjustmentRow(OVERSEAS_DEFAULT_CURRENCY)],
      supporting_documents: [] as SupportingDocument[],
    },
    validate: {
      daybook_id: (v) => (!v ? "Daybook is required" : null),
      type: (v) => (!v ? "Type is required" : null),
      date: (v) => (!v ? "Date is required" : null),
      currency: (v) => (!v ? "Currency is required" : null),
    },
  });

  const { data: currencyData = [] } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
  });

  const { data: daybookDataPMT = [] } = useQuery({
    queryKey: ["daybook", "PMT"],
    queryFn: fetchDaybookPMT,
    staleTime: Infinity,
  });

  const { data: daybookDataPMTREV = [] } = useQuery({
    queryKey: ["daybook", "PMTREV"],
    queryFn: fetchDaybookPMTREV,
    staleTime: Infinity,
    enabled: _isReversal,
  });

  const { data: daybookDataForAdjustments = [] } = useQuery({
    queryKey: ["daybook", "CRJ"],
    queryFn: fetchDaybookCRJ,
    staleTime: Infinity,
  });

  const {
    data: filterInvoiceData,
    isLoading: filterInvoiceLoading,
    isFetching: filterInvoiceFetching,
    isError: filterInvoiceError,
  } = useQuery({
    queryKey: [
      "outstandingAllocations",
      invoiceModalAllocationFilter?.account_code ?? "",
      invoiceModalAllocationFilter?.subledger_code ?? "",
    ],
    queryFn: () => fetchOutstandingAllocations(invoiceModalAllocationFilter!),
    enabled:
      invoiceModalOpen &&
      !!invoiceModalAllocationFilter?.account_code &&
      !!invoiceModalAllocationFilter?.subledger_code,
    staleTime: 5 * 60 * 1000,
  });

  const currencyOptions = useMemo(() => {
    const data = currencyData as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    if (!Array.isArray(data)) return [];
    return data
      .map((item) => {
        const code = (item.currency_code ?? item.code ?? "").toString().trim();
        return { value: code, label: code ? code.toUpperCase() : "" };
      })
      .filter((o) => o.value !== "");
  }, [currencyData]);

  const daybookOptions = useMemo(() => {
    const data = (_isReversal ? daybookDataPMTREV : daybookDataPMT) as {
      id?: number;
      name?: string;
    }[];
    if (!Array.isArray(data)) return [];
    return data.map((item) => ({
      value: String(item.id ?? ""),
      label: item.name ?? "",
    }));
  }, [_isReversal, daybookDataPMT, daybookDataPMTREV]);

  const daybookAdjustmentOptions = useMemo(() => {
    const data = daybookDataForAdjustments as { id?: number; name?: string }[];
    if (!Array.isArray(data)) return [];
    return data.map((item) => ({
      value: String(item.id ?? ""),
      label: item.name ?? "",
    }));
  }, [daybookDataForAdjustments]);

  const currencyIdByCode = useMemo(() => {
    const data = currencyData as {
      id?: number;
      currency_code?: string;
      code?: string;
    }[];
    if (!Array.isArray(data)) return {} as Record<string, number>;
    const map: Record<string, number> = {};
    data.forEach((item) => {
      const code = (item.currency_code ?? item.code ?? "")
        .toString()
        .trim()
        .toUpperCase();
      if (code && item.id != null) map[code] = Number(item.id);
    });
    return map;
  }, [currencyData]);

  useEffect(() => {
    if (form.values.currency) return;
    form.setFieldValue("currency", OVERSEAS_DEFAULT_CURRENCY);
  }, [localCurrency]);

  const paymentFromState = location.state as PaymentListItem | null | undefined;
  const loadedFromListState = paymentFromState?.id != null;
  const suppressAutoCalculationsRef = useRef(loadedFromListState);
  /** Skip exchange-rate ROE fetch when currency is applied from a selected document. */
  const skipNextCurrencyRoeSyncRef = useRef(false);
  /** When true, allocation → party/header amount sync is skipped (user edited amounts). */
  const userOverrodePartyAmountsRef = useRef(false);
  const enableAutoCalculations = () => {
    suppressAutoCalculationsRef.current = false;
  };
  const pathname = location.pathname;

  useEffect(() => {
    setAuditPatch(null);
  }, [location.key]);

  const isReversalEditOrView =
    _isReversal &&
    (pathname.includes("/reversal/edit") ||
      pathname.includes("/reversal/view"));
  const isReversalCreate = _isReversal && pathname.includes("/reversal/create");

  // Load from list: state is payment row (Payment Master or Reversal list) or source payment (reversal create from Payment Master)
  useEffect(() => {
    if (!paymentFromState || paymentFromState.id == null || !localCurrency) {
      if (!paymentFromState) setLoadedDetails(null);
      return;
    }
    const parseNum = (v: string | number | null | undefined): number | null => {
      if (v == null) return null;
      if (typeof v === "number") return Number.isFinite(v) ? v : null;
      const n = parseFloat(String(v));
      return Number.isFinite(n) ? n : null;
    };

    const dateVal = parseDocumentDate(paymentFromState.date);
    const chqClrdDateVal = parseDocumentDate(paymentFromState.chq_clrd_date);
    const chequeDateVal = parseDocumentDate(paymentFromState.cheque_date);
    const utrNo = String(paymentFromState.utr_no ?? "").trim();
    setUtrLocked(Boolean(utrNo));
    const roeVal = parseNum(paymentFromState.roe);
    const amountVal = parseNum(paymentFromState.amount);
    const localAmountVal = toLocalAmount(paymentFromState.local_amount);

    // Map list response parties: subledger_code, subledger_name (list) -> customer_code, customer_display (form)
    const parties = Array.isArray(paymentFromState.parties)
      ? paymentFromState.parties
      : [];
    const details: DetailRow[] =
      parties.length > 0
        ? parties.map((p) => {
            const pAny = p as {
              id?: number;
              subledger_id?: number | string;
              subledger_code?: string;
              subledger_name?: string;
              account_code?: string;
              gl_account_code?: string;
              subledger?: string;
              narration?: string;
              currency_code?: string;
              roe?: string | number;
              amount?: string | number;
              local_amount?: string | number;
              dr_cr?: string;
            };
            return {
              id: pAny.id ?? null,
              subledger_id:
                pAny.subledger_id != null ? String(pAny.subledger_id) : null,
              account_code: String(
                pAny.account_code ?? pAny.gl_account_code ?? "",
              ).trim(),
              customer_code: String(
                pAny.subledger_code ?? pAny.account_code ?? "",
              ).trim(),
              customer_display: String(
                pAny.subledger_name ?? pAny.subledger ?? "",
              ).trim(),
              narration: String(pAny.narration ?? "").trim(),
              currency: (pAny.currency_code ?? OVERSEAS_DEFAULT_CURRENCY)
                .toString()
                .trim(),
              roe: parseNum(pAny.roe) ?? 1,
              amount: parseNum(pAny.amount),
              local_amount: toLocalAmount(pAny.local_amount),
              dr_cr: mapPaymentPartyDrCr(pAny.dr_cr, isReversalCreate),
            };
          })
        : [getDefaultDetailRow(OVERSEAS_DEFAULT_CURRENCY, _isReversal)];

    // Map list response allocations: document_no, document_date, subledger_code, subledger_name, day_book_id, type, location, supplier_invoice_id, adj_curr_amount, adj_local_amount
    const allocations = paymentFromState.allocations;
    const adjustments: AdjustmentRow[] =
      Array.isArray(allocations) && allocations.length > 0
        ? allocations.map((a) => {
            const aAny = a as {
              id?: number;
              supplier_invoice_id?: number;
              invoice_id?: number;
              invoice_roe?: string | number;
              roe?: string | number;
              location?: string;
              type?: string;
              type_name?: string;
              account_code?: string;
              subledger_code?: string;
              subledger_name?: string;
              subledger?: string;
              day_book_id?: number;
              document_no?: string;
              document_date?: string;
              obj_sno?: string | number | null;
              currency_code?: string;
              adj_curr_amount?: string | number;
              adj_local_amount?: string | number;
              dr_cr?: string | null;
            };
            const roeFromApi = aAny.invoice_roe ?? aAny.roe;
            const sourceDrCr = normalizeAllocationDrCr(aAny.dr_cr);
            // Reversal create from payment: swap allocation Dr/Cr like party rows.
            const allocationDrCr =
              isReversalCreate && sourceDrCr
                ? flipDrCr(sourceDrCr)
                : sourceDrCr;
            return {
              id: aAny.id ?? null,
              invoice_id:
                aAny.supplier_invoice_id != null
                  ? Number(aAny.supplier_invoice_id)
                  : aAny.invoice_id != null
                    ? Number(aAny.invoice_id)
                    : null,
              location: String(aAny.location ?? "").trim(),
              type: String(aAny.type ?? aAny.type_name ?? "").trim(),
              account_code: String(aAny.account_code ?? "").trim(),
              subledger: String(
                aAny.subledger_code ?? aAny.subledger ?? "",
              ).trim(),
              subledger_display: String(
                aAny.subledger_name ?? aAny.subledger ?? "",
              ).trim(),
              daybook_id:
                aAny.day_book_id != null ? String(aAny.day_book_id) : "",
              document_no: String(aAny.document_no ?? "").trim(),
              obj_sno: normalizeObjSno(aAny.obj_sno) || null,
              doc_date: parseDocumentDate(aAny.document_date),
              currency: (aAny.currency_code ?? OVERSEAS_DEFAULT_CURRENCY)
                .toString()
                .trim(),
              roe: parseAllocationDocumentRoe(roeFromApi),
              adj_curr_amount: parseNum(aAny.adj_curr_amount),
              adj_local_amount: toLocalAmount(aAny.adj_local_amount),
              dr_cr: allocationDrCr,
            };
          })
        : [getDefaultAdjustmentRow(OVERSEAS_DEFAULT_CURRENCY)];

    // Edit/view/reversal: keep party and header amounts from the API response.
    // Allocation → party sync runs only when the user changes allocation rows.
    const detailsForForm = details;
    const headerAmounts = {
      amount: amountVal,
      local_amount: localAmountVal,
    };

    setLoadedDetails(detailsForForm);
    form.setValues({
      daybook_id: isReversalCreate
        ? ""
        : paymentFromState.day_book_id != null
          ? String(paymentFromState.day_book_id)
          : "",
      type: (paymentFromState.type ?? "NEFT").toString().trim(),
      date: dateVal ?? new Date(),
      currency: (paymentFromState.currency_code ?? OVERSEAS_DEFAULT_CURRENCY)
        .toString()
        .trim(),
      roe: roeVal ?? 1,
      amount: headerAmounts.amount,
      local_amount: headerAmounts.local_amount,
      narration: (paymentFromState.narration ?? "").toString(),
      bank: (paymentFromState.bank ?? "").toString(),
      branch: (paymentFromState.branch ?? "").toString(),
      cheque_no: (paymentFromState.cheque_no ?? "").toString(),
      cheque_date: chequeDateVal,
      chq_clrd_date: chqClrdDateVal,
      utr_no: utrNo,
      details: detailsForForm,
      adjustments,
    });
    if (detailsForForm.length > 0) form.setFieldValue("details", detailsForForm);

    const docNo = (
      paymentFromState.payment_no ??
      (paymentFromState as { document_no?: string }).document_no ??
      ""
    ).toString();

    if (_isReversal) {
      if (isReversalEditOrView) {
        setReversePaymentSaveResponse({
          id: Number(paymentFromState.id),
          payment_no: (paymentFromState.payment_no ?? "").toString(),
          reverse_payment_no: (
            paymentFromState.reverse_payment_no ?? ""
          ).toString(),
          status: (paymentFromState.status ?? "UNPOSTED").toString(),
        });
        sourcePaymentNoRef.current = (
          paymentFromState.payment_no ?? ""
        ).toString();
      } else {
        sourcePaymentNoRef.current = (
          paymentFromState.payment_no ?? ""
        ).toString();
      }
    } else {
      setSaveResponse({
        id: Number(paymentFromState.id),
        payment_no: docNo,
        document_no: docNo,
        status: (paymentFromState.status ?? "UNPOSTED").toString(),
        jv_no:
          paymentFromState.jv_no != null && String(paymentFromState.jv_no).trim()
            ? String(paymentFromState.jv_no).trim()
            : null,
      });
    }

    // Populate documents for edit/view only — reversal create starts empty (manual upload)
    if (!isReversalCreate) {
      const rawDocs = (paymentFromState as any)?.documents;
      if (Array.isArray(rawDocs) && rawDocs.length > 0) {
        form.setFieldValue(
          "supporting_documents",
          rawDocs.map((doc: any) => ({
            name: (
              doc.document_name ??
              doc.file_name ??
              doc.name ??
              ""
            ).toString(),
            file: null as File | null,
            document_url: doc.document_url ?? doc.url ?? "",
            document_id: doc.id ?? undefined,
            original_document_name: (
              doc.original_document_name ??
              doc.document_name ??
              doc.file_name ??
              ""
            ).toString(),
          })),
        );
      }
    } else {
      form.setFieldValue("supporting_documents", []);
    }
    suppressAutoCalculationsRef.current = true;
    // Re-run when state changes (e.g. navigating from list to edit/view with different row)
  }, [
    paymentFromState,
    localCurrency,
    _isReversal,
    isReversalEditOrView,
    isReversalCreate,
    location.key,
  ]);

  const partyAccountCodeBackfillKey = (form.values.details ?? [])
    .map((d) => `${d.customer_code}|${d.account_code ?? ""}`)
    .join(";");

  // Edit: backfill GL account code when list parties omit account_code (legacy saves).
  useEffect(() => {
    if (!loadedFromListState) return;

    const pending = (form.values.details ?? [])
      .map((d, idx) => ({ d, idx }))
      .filter(
        ({ d }) =>
          !(d.account_code ?? "").trim() && (d.customer_code ?? "").trim(),
      );
    if (pending.length === 0) return;

    let cancelled = false;
    void (async () => {
      for (const { d, idx } of pending) {
        if (cancelled) return;
        const subledgerCode = d.customer_code.trim();
        try {
          const results = (await commonSearchAPI({
            endpoint: URL.chartOfAccounts,
            query: subledgerCode,
          })) as Array<{ sl_code?: string; gl_account_code?: string }>;
          const match = results.find(
            (r) => String(r.sl_code ?? "").trim() === subledgerCode,
          );
          const glCode = String(match?.gl_account_code ?? "").trim();
          if (!cancelled && glCode) {
            form.setFieldValue(`details.${idx}.account_code`, glCode);
          }
        } catch {
          // ignore lookup failures
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadedFromListState, partyAccountCodeBackfillKey]);

  // Edit: backfill document ROE from outstanding allocations when list rows omit it.
  useEffect(() => {
    if (!loadedFromListState) return;

    const adjustments = form.values.adjustments ?? [];
    const needsLookup = adjustments.some(
      (a) =>
        (a.document_no ?? "").toString().trim() &&
        resolveAdjustmentDocumentRoe(a, allocationRoeByDocumentRef.current) ==
          null,
    );
    if (!needsLookup) return;

    const partyKeys = new Map<
      string,
      { account_code: string; subledger_code: string }
    >();
    for (const d of form.values.details ?? []) {
      const accountCode = (d.account_code ?? "").toString().trim();
      const subledgerCode = (d.customer_code ?? "").toString().trim();
      if (!accountCode || !subledgerCode) continue;
      partyKeys.set(`${accountCode}|${subledgerCode}`, {
        account_code: accountCode,
        subledger_code: subledgerCode,
      });
    }
    if (partyKeys.size === 0) return;

    let cancelled = false;
    void (async () => {
      for (const party of partyKeys.values()) {
        try {
          const list = await fetchOutstandingAllocations(party);
          if (cancelled) return;
          seedAllocationRoeMap(allocationRoeByDocumentRef.current, list);
        } catch {
          // ignore lookup failures
        }
      }
      if (cancelled) return;

      let changed = false;
      const updated = adjustments.map((a) => {
        const documentRoe = resolveAdjustmentDocumentRoe(
          a,
          allocationRoeByDocumentRef.current,
        );
        if (documentRoe == null || a.roe != null) return a;
        changed = true;
        return { ...a, roe: documentRoe };
      });
      if (changed) form.setFieldValue("adjustments", updated);
    })();

    return () => {
      cancelled = true;
    };
  }, [loadedFromListState, paymentFromState?.id, partyAccountCodeBackfillKey]);

  // Create only: auto-fetch ROE from exchange-rate master when currency is set.
  // Document selection applies document currency/ROE and skips this fetch once.
  // Party currencies stay independent (same as normal payment) — only header ROE is synced.
  useEffect(() => {
    const curr = form.values.currency?.trim();
    if (!curr || !localCurrency || loadedFromListState) return;
    if (skipNextCurrencyRoeSyncRef.current) {
      skipNextCurrencyRoeSyncRef.current = false;
      return;
    }
    syncRoeForCurrencyChange(curr, (roe) => form.setFieldValue("roe", roe));
  }, [
    form.values.currency,
    localCurrency,
    loadedFromListState,
    syncRoeForCurrencyChange,
  ]);

  // Payment: header local = Σ(Dr local) − Σ(Cr local); header amount = header local / header ROE.
  // Reversal keeps the source payment header as loaded — do not recompute.
  const partyNetSnapshot = form.values.details
    .map(
      (d) =>
        `${d.dr_cr}|${d.amount ?? ""}|${d.local_amount ?? ""}|${d.roe ?? ""}`,
    )
    .join(";");
  useEffect(() => {
    if (suppressAutoCalculationsRef.current) return;
    // Reversal keeps the reversed payment header; backend handles Dr/Cr.
    if (_isReversal) return;

    const details = form.values.details ?? [];
    const netLocal = details.reduce((s, d) => {
      const local =
        d.local_amount != null && Number.isFinite(d.local_amount)
          ? d.local_amount
          : 0;
      return s + paymentPartyHeaderNetSign(d.dr_cr, false) * local;
    }, 0);
    const headerLocal = clampLocalAmount(netLocal);
    const roeVal = form.values.roe;
    const headerAmount =
      headerLocal != null &&
      Number.isFinite(headerLocal) &&
      roeVal != null &&
      Number.isFinite(roeVal) &&
      roeVal !== 0
        ? clampAmount(headerLocal / roeVal)
        : null;

    if (form.values.local_amount !== headerLocal) {
      form.setFieldValue("local_amount", headerLocal);
    }
    if (form.values.amount !== headerAmount) {
      form.setFieldValue("amount", headerAmount);
    }
  }, [partyNetSnapshot, form.values.roe, _isReversal]);

  // Header: keep local_amount aligned with amount only when no party rows exist
  useEffect(() => {
    if (suppressAutoCalculationsRef.current) return;
    if (_isReversal) return;
    if ((form.values.details ?? []).length > 0) return;
    const amt = form.values.amount;
    const roeVal = form.values.roe;
    const local =
      amt != null &&
      Number.isFinite(amt) &&
      roeVal != null &&
      Number.isFinite(roeVal)
        ? clampLocalAmount(amt * roeVal)
        : null;
    if (form.values.local_amount !== local) {
      form.setFieldValue("local_amount", local);
    }
  }, [form.values.amount, form.values.roe]);

  const syncPartyDetailsFromAllocations = (
    adjustmentsToUse?: AdjustmentRow[],
    options?: { syncCurrency?: boolean; forceAmountSync?: boolean },
  ) => {
    // Reversal keeps the reversed payment amounts; do not recompute from allocations.
    if (_isReversal) return;
    const adjustments = adjustmentsToUse ?? form.values.adjustments ?? [];
    const syncCurrency = options?.syncCurrency === true;
    const shouldSyncAmounts =
      options?.forceAmountSync === true || !userOverrodePartyAmountsRef.current;
    let headerCurrency: string | null = null;
    form.values.details.forEach((row, idx) => {
      const partyCode = (row.customer_code ?? "").toString().trim();
      const partyDisplay = (row.customer_display ?? "").toString().trim();
      const matchingAllocations = adjustments.filter(
        (a) =>
          (partyCode && (a.subledger ?? "").toString().trim() === partyCode) ||
          (partyDisplay &&
            (a.subledger_display ?? "").toString().trim() === partyDisplay),
      );
      if (matchingAllocations.length === 0) return;
      const firstAlloc = matchingAllocations[0];
      const currencyFromAlloc = (firstAlloc.currency ?? "").toString().trim();
      if (syncCurrency) {
        if (
          currencyFromAlloc &&
          form.values.details[idx].currency !== currencyFromAlloc
        ) {
          form.setFieldValue(`details.${idx}.currency`, currencyFromAlloc);
        }
        if (headerCurrency == null && currencyFromAlloc) {
          headerCurrency = currencyFromAlloc;
        }
      }
      if (!shouldSyncAmounts) return;
      // Adj Curr Amount net (Cr − Dr) → party Amount; Local Amount = Amount * ROE (master).
      const currSum = sumPaymentAllocationNetCurr(matchingAllocations);
      const amount = clampAmount(currSum);
      const roeVal = row.roe != null && Number.isFinite(row.roe) ? row.roe : 1;
      const local =
        amount != null &&
        Number.isFinite(amount) &&
        roeVal != null &&
        Number.isFinite(roeVal)
          ? clampLocalAmount(amount * roeVal)
          : null;
      if (form.values.details[idx].amount !== amount) {
        form.setFieldValue(`details.${idx}.amount`, amount);
      }
      if (form.values.details[idx].local_amount !== local) {
        form.setFieldValue(`details.${idx}.local_amount`, local);
      }
    });
    if (
      syncCurrency &&
      headerCurrency &&
      form.values.currency !== headerCurrency
    ) {
      // Allow currency-change effect to fetch ROE from exchange-rate master.
      skipNextCurrencyRoeSyncRef.current = false;
      form.setFieldValue("currency", headerCurrency);
    }
  };

  const detailsSnapshotForLocal = form.values.details
    .map(
      (r) =>
        `${r.customer_code}|${r.customer_display}|${r.currency}|${r.amount}|${r.roe}`,
    )
    .join(";");
  useEffect(() => {
    if (suppressAutoCalculationsRef.current) return;
    // Reversal keeps the reversed party amounts; do not derive them from allocations.
    if (_isReversal) return;

    form.values.details.forEach((row, idx) => {
      const amt = row.amount;
      const roeVal = row.roe != null && Number.isFinite(row.roe) ? row.roe : 1;
      const local =
        amt != null && Number.isFinite(amt)
          ? clampLocalAmount(amt * roeVal)
          : null;
      if (form.values.details[idx].local_amount !== local) {
        form.setFieldValue(`details.${idx}.local_amount`, local);
      }
    });
  }, [detailsSnapshotForLocal, localCurrency, _isReversal]);

  const showChequeSection = form.values.type !== "CASH";

  const addDetailRow = () => {
    enableAutoCalculations();
    setLoadedDetails(null);
    form.insertListItem(
      "details",
      getDefaultDetailRow(OVERSEAS_DEFAULT_CURRENCY, _isReversal),
    );
  };

  const removeDetailRow = (idx: number) => {
    if (form.values.details.length <= 1) return;
    enableAutoCalculations();
    setLoadedDetails(null);
    form.removeListItem("details", idx);
  };

  const addAdjustmentRow = () => {
    enableAutoCalculations();
    form.insertListItem(
      "adjustments",
      getDefaultAdjustmentRow(OVERSEAS_DEFAULT_CURRENCY),
    );
  };

  const removeAdjustmentRow = (idx: number) => {
    if (form.values.adjustments.length <= 1) return;
    enableAutoCalculations();
    const prevAdjustments = form.values.adjustments;
    const nextAdjustments = prevAdjustments.filter((_, i) => i !== idx);
    const adjustmentsToSet =
      nextAdjustments.length > 0
        ? nextAdjustments
        : [getDefaultAdjustmentRow(OVERSEAS_DEFAULT_CURRENCY)];
    form.setFieldValue("adjustments", adjustmentsToSet);
    if (_isReversal) return;
    form.values.details.forEach((row, detailIdx) => {
      const before = getMatchingAllocationsForParty(row, prevAdjustments);
      const after = getMatchingAllocationsForParty(row, adjustmentsToSet);
      if (after.length > 0) {
        const synced = computeSyncedOverseasDetailRow(row, after);
        if (form.values.details[detailIdx].amount !== synced.amount) {
          form.setFieldValue(`details.${detailIdx}.amount`, synced.amount);
        }
        if (form.values.details[detailIdx].local_amount !== synced.local_amount) {
          form.setFieldValue(
            `details.${detailIdx}.local_amount`,
            synced.local_amount,
          );
        }
        return;
      }
      if (before.length > 0) {
        if (form.values.details[detailIdx].amount !== 0) {
          form.setFieldValue(`details.${detailIdx}.amount`, 0);
        }
        if (form.values.details[detailIdx].local_amount !== 0) {
          form.setFieldValue(`details.${detailIdx}.local_amount`, 0);
        }
      }
    });
  };

  const resolvePartyAccountCode = (row: DetailRow | undefined): string => {
    const direct = (row?.account_code ?? "").toString().trim();
    if (direct) return direct;

    const subledgerCode = (row?.customer_code ?? "").toString().trim();
    const parties = paymentFromState?.parties;
    if (subledgerCode && Array.isArray(parties)) {
      const match = parties.find(
        (p) => String(p.subledger_code ?? "").trim() === subledgerCode,
      );
      const fromParty = String(
        match?.account_code ?? match?.gl_account_code ?? "",
      ).trim();
      if (fromParty) return fromParty;
    }

    return String(paymentFromState?.account_code ?? "").trim();
  };

  const openInvoiceModal = (detailRowIndex: number) => {
    const row = form.values.details[detailRowIndex];
    const accountCode = resolvePartyAccountCode(row);
    const subledgerCode = (row?.customer_code ?? "").toString().trim();
    if (!accountCode || !subledgerCode) {
      ToastNotification({
        type: "warning",
        message: "Account name must include a GL account and subledger",
      });
      return;
    }
    if (!row?.account_code) {
      form.setFieldValue(`details.${detailRowIndex}.account_code`, accountCode);
    }
    setInvoiceModalDetailRowIndex(detailRowIndex);
    setInvoiceModalAllocationFilter({
      account_code: accountCode,
      subledger_code: subledgerCode,
    });
    setInvoiceModalOpen(true);
    setInvoiceList([]);
  };

  useEffect(() => {
    if (!invoiceModalOpen || !filterInvoiceData) return;
    const list = filterInvoiceData;
    seedAllocationRoeMap(allocationRoeByDocumentRef.current, list);
    setInvoiceList(list);
  }, [invoiceModalOpen, filterInvoiceData]);

  useEffect(() => {
    if (invoiceModalOpen && filterInvoiceError) {
      ToastNotification({
        type: "error",
        message: "Failed to load documents",
      });
      setInvoiceList([]);
    }
  }, [invoiceModalOpen, filterInvoiceError]);

  const getInitialSelectedInvoiceIndices = useCallback(
    (list: InvoiceCombinedItem[]) => {
      const existingDocKeys = new Set(
        form.values.adjustments
          .map((a) => allocationDocumentKey(a.document_no, a.obj_sno))
          .filter((key) => !key.startsWith("|")),
      );
      const alreadySelected = new Set<number>();
      existingDocKeys.forEach((key) => {
        const idx = list.findIndex(
          (inv) => allocationDocumentKey(inv.document_no, inv.obj_sno) === key,
        );
        if (idx >= 0) alreadySelected.add(idx);
      });
      return alreadySelected;
    },
    [form.values.adjustments],
  );

  const closeInvoiceModal = useCallback(() => {
    setInvoiceModalOpen(false);
    setInvoiceModalDetailRowIndex(null);
    setInvoiceModalAllocationFilter(null);
    setInvoiceList([]);
    setIsOpeningSupplierInvoiceFromModal(false);
  }, []);

  const openSupplierInvoiceFromAllocationRow = async (
    inv: InvoiceCombinedItem,
  ) => {
    const docType = String(
      inv.day_book_document_type ?? inv.day_book_type ?? "",
    )
      .trim()
      .toUpperCase();
    if (docType !== "CRJ") return;

    const docId = resolveSupplierInvoiceId(inv);
    if (docId == null) {
      ToastNotification({
        type: "warning",
        message: "Supplier invoice not found",
      });
      return;
    }

    const newTab = window.open("about:blank", "_blank");
    if (!newTab) {
      ToastNotification({
        type: "warning",
        message:
          "Popup blocked. Please allow popups to open the supplier invoice in a new tab.",
      });
      return;
    }

    try {
      setIsOpeningSupplierInvoiceFromModal(true);
      const res = await apiCallProtected.get(
        `${URL.supplierInvoice}${docId}/`,
        API_HEADER,
      );
      const rawData = (res as { data?: unknown })?.data ?? res;
      const record =
        rawData &&
        typeof rawData === "object" &&
        "data" in (rawData as Record<string, unknown>) &&
        (rawData as { data?: unknown }).data &&
        typeof (rawData as { data?: unknown }).data === "object"
          ? ((rawData as { data?: Record<string, unknown> }).data ?? null)
          : rawData && typeof rawData === "object"
            ? (rawData as Record<string, unknown>)
            : null;

      const statusUpper = record
        ? String(record.status ?? "")
            .trim()
            .toUpperCase()
        : "";
      const mode = statusUpper === "POSTED" ? "view" : "edit";

      setIsOpeningSupplierInvoiceFromModal(false);
      const supplierPath = `/supplier-invoice/${mode}/${docId}`;
      const supplierUrl = new window.URL(
        supplierPath,
        window.location.origin,
      ).toString();
      newTab.location.href = supplierUrl;
      try {
        newTab.opener = null;
      } catch {
        // ignore
      }
    } catch (e: unknown) {
      console.error("Failed to open supplier invoice", e);
      ToastNotification({
        type: "error",
        message: "Unable to open supplier invoice details.",
      });
      try {
        newTab.close();
      } catch {
        // ignore
      }
      setIsOpeningSupplierInvoiceFromModal(false);
    }
  };

  const handleSelectInvoice = (
    sorted: number[],
    selectedList: InvoiceCombinedItem[],
  ) => {
    if (invoiceModalDetailRowIndex == null) return;
    enableAutoCalculations();
    if (sorted.length === 0) {
      ToastNotification({
        type: "warning",
        message: "Please select at least one document",
      });
      return;
    }
    const detailRow = form.values.details[invoiceModalDetailRowIndex];
    const currentAdjustments = form.values.adjustments;
    const partyCode = (detailRow?.customer_code ?? "").toString().trim();
    const partyDisplay = (detailRow?.customer_display ?? "").toString().trim();
    const isSameParty = (a: AdjustmentRow) =>
      (partyCode && (a.subledger ?? "").toString().trim() === partyCode) ||
      (partyDisplay &&
        (a.subledger_display ?? "").toString().trim() === partyDisplay);
    const managedDocKeys = new Set(
      selectedList
        .map((inv) => allocationDocumentKey(inv.document_no, inv.obj_sno))
        .filter((key) => !key.startsWith("|")),
    );
    const isManagedRow = (a: AdjustmentRow) =>
      managedDocKeys.has(allocationDocumentKey(a.document_no, a.obj_sno));
    const newRows: AdjustmentRow[] = sorted.map((listIdx) => {
      const inv = selectedList[listIdx];
      const docDate =
        inv.document_date != null
          ? parseDocumentDate(inv.document_date as string)
          : null;
      const totalNum =
        inv.amount != null
          ? typeof inv.amount === "number"
            ? inv.amount
            : typeof inv.amount === "string"
              ? parseFloat(inv.amount) || null
              : null
          : typeof inv.total === "number"
            ? inv.total
            : typeof inv.total === "string"
              ? parseFloat(inv.total) || null
              : null;
      const localTotalNum =
        inv.amount_in_local != null
          ? typeof inv.amount_in_local === "number"
            ? inv.amount_in_local
            : typeof inv.amount_in_local === "string"
              ? parseFloat(inv.amount_in_local) || null
              : null
          : null;
      const invRoe = parseAllocationDocumentRoe(inv.roe);
      const daybookId = inv.day_book_id ?? inv.daybook_id;
      return {
        location: branchCode,
        type: ((inv.day_book_document_type as string) ??
          (inv.day_book_type as string) ??
          "") as string,
        account_code: String(
          inv.account_code ?? detailRow?.account_code ?? "",
        ).trim(),
        subledger: detailRow?.customer_code ?? "",
        subledger_display: detailRow?.customer_display ?? "",
        daybook_id: daybookId != null ? String(daybookId) : "",
        document_no: (inv.document_no ?? "").toString(),
        obj_sno: normalizeObjSno(inv.obj_sno) || null,
        doc_date: docDate,
        currency: (inv.currency_code ?? OVERSEAS_DEFAULT_CURRENCY)
          .toString()
          .trim(),
        roe: invRoe,
        adj_curr_amount: clampAmount(totalNum),
        adj_local_amount:
          localTotalNum != null
            ? toLocalAmount(localTotalNum)
            : totalNum != null && invRoe != null
              ? clampLocalAmount(totalNum * invRoe)
              : toLocalAmount(totalNum),
        invoice_id: resolveSupplierInvoiceId(inv),
        dr_cr: normalizeAllocationDrCr(inv.dr_cr),
      };
    });
    let withoutThisPartyManaged = currentAdjustments.filter(
      (a) => !(isSameParty(a) && isManagedRow(a)),
    );
    const isSingleEmptyRow =
      withoutThisPartyManaged.length === 1 &&
      !(withoutThisPartyManaged[0].document_no ?? "").toString().trim();
    if (isSingleEmptyRow && newRows.length > 0) {
      withoutThisPartyManaged = [];
    }
    const nextAdjustments: AdjustmentRow[] = [
      ...withoutThisPartyManaged,
      ...newRows,
    ];
    if (nextAdjustments.length === 0) {
      nextAdjustments.push(getDefaultAdjustmentRow(OVERSEAS_DEFAULT_CURRENCY));
    }
    seedAllocationRoeMap(
      allocationRoeByDocumentRef.current,
      sorted.map((listIdx) => selectedList[listIdx]),
    );
    form.setFieldValue("adjustments", nextAdjustments);
    const firstSelected = newRows[0];
    if (firstSelected) {
      const selectedCurrency =
        (firstSelected.currency ?? "").toString().trim() ||
        OVERSEAS_DEFAULT_CURRENCY;
      // Currency from document; ROE stays from exchange-rate master (fetched on currency change).
      skipNextCurrencyRoeSyncRef.current = false;
      if (invoiceModalDetailRowIndex != null) {
        form.setFieldValue(
          `details.${invoiceModalDetailRowIndex}.currency`,
          selectedCurrency,
        );
      }
      form.setFieldValue("currency", selectedCurrency);
    }
    // Document selection always re-applies Adj Curr → party/header amounts.
    userOverrodePartyAmountsRef.current = false;
    syncPartyDetailsFromAllocations(nextAdjustments, {
      syncCurrency: true,
      forceAmountSync: true,
    });
    closeInvoiceModal();
  };

  const buildPaymentPayload = (
    values: PaymentFormValues,
    options: { status?: string } = {},
  ) => {
    const rawAdjustments = values.adjustments ?? [];
    const nonEmptyAdjustments = rawAdjustments.filter((a) => {
      const hasAmounts =
        (a.adj_local_amount != null &&
          Number.isFinite(a.adj_local_amount) &&
          a.adj_local_amount !== 0) ||
        (a.adj_curr_amount != null &&
          Number.isFinite(a.adj_curr_amount) &&
          a.adj_curr_amount !== 0);
      const hasDocument = (a.document_no ?? "").trim() !== "";
      return hasAmounts || hasDocument;
    });

    const dayBookId = Number(values.daybook_id) || 0;
    const currencyId =
      currencyIdByCode[values.currency?.trim().toUpperCase()] ?? 0;
    const isEdit = saveResponse?.id != null && saveResponse.id > 0;
    const base: Record<string, unknown> = {
      ...(isEdit ? { id: saveResponse!.id } : {}),
      date: formatDateDDMMYYYY(values.date),
      day_book_id: dayBookId,
      type: (values.type ?? "NEFT").toString().toUpperCase(),
      currency_id: currencyId,
      roe: parseRoeForPayload(values.roe) ?? 0,
      amount: values.amount ?? 0,
      local_amount: clampLocalAmount(values.local_amount) ?? 0,
      narration: values.narration ?? "",
      bank: values.bank ?? "",
      branch: values.branch ?? "",
      cheque_no: values.cheque_no ?? "",
      cheque_date: formatDateDDMMYYYY(values.cheque_date),
      chq_clrd_date: formatDateDDMMYYYY(values.chq_clrd_date),
      utr_no: (values.utr_no ?? "").trim(),
      dr_cr: (paymentFromState?.dr_cr ?? "Cr").toString(),
      parties: (values.details ?? []).map((d) => ({
        ...(d.id != null && d.id > 0 ? { id: d.id } : {}),
        account_code: d.account_code ?? "",
        subledger_code: d.customer_code ?? "",
        narration: d.narration ?? "",
        currency_id: currencyIdByCode[d.currency?.trim().toUpperCase()] ?? 0,
        roe: parseRoeForPayload(d.roe) ?? 0,
        amount: d.amount ?? 0,
        local_amount: clampLocalAmount(d.local_amount) ?? 0,
        dr_cr: (d.dr_cr ?? "Dr").toString(),
      })),
      allocations: nonEmptyAdjustments.map((a) => ({
        ...(a.id != null && a.id > 0 ? { id: a.id } : {}),
        location: a.location ?? "",
        account_code: a.account_code ?? "",
        subledger_code: a.subledger ?? a.subledger_display ?? "",
        day_book_id: Number(a.daybook_id) || 0,
        type: a.type ?? "",
        document_no: a.document_no ?? "",
        obj_sno: a.obj_sno ?? "",
        document_date: formatDateDDMMYYYY(a.doc_date),
        currency_id: currencyIdByCode[a.currency?.trim().toUpperCase()] ?? 0,
        adj_curr_amount: a.adj_curr_amount ?? 0,
        adj_local_amount: clampLocalAmount(a.adj_local_amount) ?? 0,
        dr_cr: resolveAllocationDrCr(a) ?? "",
      })),
    };
    if (isEdit && options.status != null) {
      base.status = (options.status ?? "UNPOSTED").toString().toUpperCase();
    }
    return base;
  };

  /** Build payload for reverse-payment API. Header dr_cr = "Dr"; party lines default Cr. */
  const buildReversalPayload = (
    values: PaymentFormValues,
    options?: {
      reversalId?: number;
      paymentNo?: string;
      status?: string;
      detailsOverride?: DetailRow[];
    },
  ) => {
    const rawAdjustments = values.adjustments ?? [];
    const nonEmptyAdjustments = rawAdjustments.filter((a) => {
      const hasAmounts =
        (a.adj_local_amount != null &&
          Number.isFinite(a.adj_local_amount) &&
          a.adj_local_amount !== 0) ||
        (a.adj_curr_amount != null &&
          Number.isFinite(a.adj_curr_amount) &&
          a.adj_curr_amount !== 0);
      const hasDocument = (a.document_no ?? "").trim() !== "";
      return hasAmounts || hasDocument;
    });

    const dayBookId = Number(values.daybook_id) || 0;
    const currencyId =
      currencyIdByCode[values.currency?.trim().toUpperCase()] ?? 0;
    const paymentNo = firstNonEmptyString(
      options?.paymentNo,
      sourcePaymentNoRef.current,
    );
    const isUpdate = options?.reversalId != null && options.reversalId > 0;
    const details = options?.detailsOverride ?? values.details ?? [];
    const source = paymentFromState as
      Record<string, unknown> | null | undefined;
    const base: Record<string, unknown> = {
      payment_no: paymentNo,
      date: formatDateDDMMYYYY(values.date),
      day_book_id: dayBookId,
      type: (values.type ?? "NEFT").toString().toUpperCase(),
      currency_id: currencyId,
      roe: parseRoeForPayload(values.roe) ?? 0,
      account_code: (source?.account_code ?? "").toString(),
      received_from: (source?.received_from ?? "").toString(),
      amount: values.amount ?? 0,
      local_amount: clampLocalAmount(values.local_amount) ?? 0,
      narration: values.narration ?? "",
      note: (source?.note ?? "").toString(),
      bank: values.bank ?? "",
      branch: values.branch ?? "",
      cheque_no: values.cheque_no ?? "",
      cheque_date: formatDateDDMMYYYY(values.cheque_date),
      chq_clrd_date: formatDateDDMMYYYY(values.chq_clrd_date),
      utr_no: (values.utr_no ?? "").trim(),
      dr_cr: "Dr",
      parties: details.map((d) => ({
        account_code: d.account_code ?? "",
        subledger_code: d.customer_code ?? "",
        narration: d.narration ?? "",
        currency_id: currencyIdByCode[d.currency?.trim().toUpperCase()] ?? 0,
        roe: parseRoeForPayload(d.roe) ?? 0,
        amount: d.amount ?? 0,
        local_amount: clampLocalAmount(d.local_amount) ?? 0,
        dr_cr: (d.dr_cr ?? "Cr").toString(),
      })),
      allocations: nonEmptyAdjustments.map((a) => ({
        location: a.location ?? "",
        account_code: a.account_code ?? "",
        subledger_code: a.subledger ?? a.subledger_display ?? "",
        day_book_id: Number(a.daybook_id) || 0,
        type: a.type ?? "",
        document_no: a.document_no ?? "",
        obj_sno: a.obj_sno ?? "",
        document_date: formatDateDDMMYYYY(a.doc_date),
        currency_id: currencyIdByCode[a.currency?.trim().toUpperCase()] ?? 0,
        adj_curr_amount: a.adj_curr_amount ?? 0,
        adj_local_amount: clampLocalAmount(a.adj_local_amount) ?? 0,
        dr_cr: resolveAllocationDrCr(a) ?? "",
      })),
    };
    if (isUpdate && options?.reversalId != null) {
      base.id = options.reversalId;
    }
    if (options?.status != null) {
      base.status = options.status.toString().toUpperCase();
    }
    return base;
  };

  const FORM_DATA_HEADERS = {
    ...API_HEADER,
    headers: {
      ...API_HEADER.headers,
      "Content-Type": "multipart/form-data",
    },
  };

  /**
   * Builds multipart/form-data for `URL.reversePayment` (PUT/POST):
   * - reverse_payment: JSON payload
   * - document_names[i], document[i], document_id[i] (when available)
   */
  const buildReversalFormData = (payload: object): FormData => {
    const fd = new FormData();
    fd.append("reverse_payment", JSON.stringify(payload));

    let docIndex = 0;
    form.values.supporting_documents.forEach((doc) => {
      if (doc.file) {
        fd.append(`document_names[${docIndex}]`, (doc.name ?? "").toString());
        fd.append(`document[${docIndex}]`, doc.file);
        if (doc.document_id != null) {
          fd.append(`document_id[${docIndex}]`, String(doc.document_id));
        }
      } else if (doc.document_id != null) {
        fd.append(`document_id[${docIndex}]`, String(doc.document_id));
      }
      docIndex++;
    });

    return fd;
  };

  /**
   * Builds multipart/form-data for `URL.payment` (PUT/POST):
   * - payment: JSON payload
   * - document_names[i], document[i], document_id[i]
   */
  const buildPaymentFormData = (payload: object): FormData => {
    const fd = new FormData();
    fd.append("payment", JSON.stringify(payload));

    let fileIndex = 0;
    form.values.supporting_documents.forEach((doc) => {
      // Only send fields for newly uploaded files
      if (doc.file) {
        if (doc.name) fd.append(`document_names[${fileIndex}]`, doc.name);
        fd.append(`document[${fileIndex}]`, doc.file);
        if (doc.document_id != null) {
          fd.append(`document_id[${fileIndex}]`, String(doc.document_id));
        }
        fileIndex++;
      }
    });

    return fd;
  };

  /** Marks missing top amounts and party row fields; returns false when any is missing. */
  const validateRequiredAmounts = (values: PaymentFormValues): boolean => {
    let valid = true;
    const markMissing = (path: string) => {
      form.setFieldError(path, true);
      valid = false;
    };
    if (!values.amount) markMissing("amount");
    if (!values.local_amount) markMissing("local_amount");
    (values.details ?? []).forEach((row, idx) => {
      const missing = getMissingPartyFields(row);
      if (missing.account) markMissing(`details.${idx}.customer_code`);
      if (missing.amount) markMissing(`details.${idx}.amount`);
      if (missing.localAmount) markMissing(`details.${idx}.local_amount`);
    });
    return valid;
  };

  const handleSubmit = async (values: PaymentFormValues) => {
    // Posted documents: Cheque Cleared Date and UTR may be updated via PATCH.
    const postedStatus = String(saveResponse?.status ?? "").toUpperCase();
    if (
      !_isReversal &&
      pathname.includes("/edit") &&
      postedStatus === "POSTED" &&
      saveResponse?.id != null
    ) {
      const newDocs = values.supporting_documents.filter(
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
        const oversized = values.supporting_documents.some(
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

      setIsSubmitting(true);
      try {
        const id = saveResponse.id;
        if (hasNewFiles) {
          const fd = new FormData();
          fd.append(
            "payment",
            JSON.stringify({
              id,
              chq_clrd_date: formatDateDDMMYYYY(values.chq_clrd_date),
              utr_no: (values.utr_no ?? "").trim(),
            }),
          );
          let fileIndex = 0;
          values.supporting_documents.forEach((doc) => {
            if (!doc.file) return;
            fd.append(
              `document_names[${fileIndex}]`,
              (doc.name ?? "").toString(),
            );
            fd.append(`document[${fileIndex}]`, doc.file);
            fileIndex++;
          });
          const raw = (await apiCallProtected.patch(
            `${URL.payment}${id}/`,
            fd,
            FORM_DATA_HEADERS,
          )) as any;
          const res = raw?.data?.data ?? raw?.data ?? raw;
          if (Array.isArray(res?.documents)) {
            form.setFieldValue(
              "supporting_documents",
              res.documents.map((doc: any) => ({
                name: (
                  doc.document_name ??
                  doc.file_name ??
                  doc.name ??
                  ""
                ).toString(),
                file: null,
                document_url: doc.document_url ?? doc.url ?? "",
                document_id: doc.id ?? undefined,
                original_document_name:
                  doc.original_document_name ??
                  doc.document_name ??
                  doc.file_name ??
                  "",
              })),
            );
          }
          await queryClient.invalidateQueries({ queryKey: ["payment"] });
          if ((values.utr_no ?? "").trim()) setUtrLocked(true);
          ToastNotification({
            type: "success",
            message: "Payment updated successfully.",
          });
        } else {
          await apiCallProtected.patch(
            `${URL.payment}${id}/`,
            {
              id,
              chq_clrd_date: formatDateDDMMYYYY(values.chq_clrd_date),
              utr_no: (values.utr_no ?? "").trim(),
            },
            API_HEADER,
          );
          await queryClient.invalidateQueries({ queryKey: ["payment"] });
          if ((values.utr_no ?? "").trim()) setUtrLocked(true);
          ToastNotification({
            type: "success",
            message: "Payment updated successfully.",
          });
        }
      } catch (e: unknown) {
        console.error("Failed to update posted overseas payment", e);
        ToastNotification({
          type: "error",
          message: getServerErrorMessage(e, "Failed to update payment."),
        });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const headerRoeToastError = validateRoeToast(values.currency, values.roe);
    if (headerRoeToastError) {
      form.setFieldError(
        "roe",
        validateRoeField(values.currency, values.roe) ?? headerRoeToastError,
      );
      ToastNotification({ type: "error", message: headerRoeToastError });
      return;
    }
    for (let i = 0; i < (values.details ?? []).length; i++) {
      const detail = values.details[i];
      const detailRoeToastError = validateRoeToast(detail.currency, detail.roe);
      if (detailRoeToastError) {
        form.setFieldError(
          `details.${i}.roe`,
          validateRoeField(detail.currency, detail.roe) ?? detailRoeToastError,
        );
        ToastNotification({ type: "error", message: detailRoeToastError });
        return;
      }
    }

    if (!validateRequiredAmounts(values)) return;

    const hasAdjustments = (values.adjustments ?? []).some((a) => {
      const hasAmounts =
        (a.adj_local_amount != null &&
          Number.isFinite(a.adj_local_amount) &&
          a.adj_local_amount !== 0) ||
        (a.adj_curr_amount != null &&
          Number.isFinite(a.adj_curr_amount) &&
          a.adj_curr_amount !== 0);
      const hasDocument = (a.document_no ?? "").trim() !== "";
      return hasAmounts || hasDocument;
    });
    const partyAmountTotal =
      clampAmount(
        (values.details ?? []).reduce(
          (sum, d) => sum + (clampAmount(d.amount) ?? 0),
          0,
        ),
      ) ?? 0;
    const adjCurrTotal = sumPaymentAllocationNetCurr(values.adjustments ?? []);
    const difference = clampAmount(adjCurrTotal - partyAmountTotal) ?? 0;
    // Reversal skips this — the same payment is reversed and Dr/Cr is handled by the backend.
    if (!_isReversal && hasAdjustments && difference > 0) {
      ToastNotification({
        type: "error",
        message:
          `The total Amount of Payment cannot be less than the total Curr Amount of Invoice. ` +
          `Payment amount (${formatMoneyAmountForUi(partyAmountTotal)}) is less than ` +
          `invoice Curr Amount (${formatMoneyAmountForUi(adjCurrTotal)}) by ` +
          `${formatMoneyAmountForUi(difference)}.`,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      if (_isReversal) {
        const isReversalUpdate =
          reversePaymentSaveResponse?.id != null &&
          reversePaymentSaveResponse.id > 0;
        const detailsForPayload =
          loadedDetails &&
          loadedDetails.length === (values.details ?? []).length
            ? loadedDetails
            : (values.details ?? []);

        if (isReversalUpdate) {
          const payload = buildReversalPayload(values, {
            reversalId: reversePaymentSaveResponse.id,
            paymentNo: reversePaymentSaveResponse.payment_no ?? "",
            status: "UNPOSTED",
            detailsOverride: detailsForPayload,
          });
          payload.is_agent = true;
          const fd = buildReversalFormData(payload);
          const raw = (await apiCallProtected.put(
            `${URL.reversePayment}${reversePaymentSaveResponse.id}/`,
            fd,
            FORM_DATA_HEADERS,
          )) as any;
          const res = raw?.data?.data ?? raw?.data ?? raw;
          if (res?.id != null) {
            setReversePaymentSaveResponse((prev) => ({
              ...prev!,
              id: prev!.id,
              payment_no: firstNonEmptyString(
                sourcePaymentNoRef.current,
                res.payment_no,
                prev?.payment_no,
              ),
              reverse_payment_no: firstNonEmptyString(
                res.reverse_payment_no,
                prev?.reverse_payment_no,
              ),
              status: res.status != null ? String(res.status) : "UNPOSTED",
            }));
            setAuditPatch((prev) => appendEditPageAuditPatch(prev, res));

            if (Array.isArray(res.documents) && res.documents.length > 0) {
              form.setFieldValue(
                "supporting_documents",
                res.documents.map((doc: any) => ({
                  name: (doc.document_name ?? doc.file_name ?? "").toString(),
                  file: null,
                  document_url: doc.document_url ?? doc.url ?? "",
                  document_id: doc.id ?? undefined,
                  original_document_name:
                    doc.original_document_name ?? doc.document_name ?? "",
                })),
              );
            }
            await queryClient.invalidateQueries({ queryKey: ["payment"] });
            await queryClient.invalidateQueries({
              queryKey: ["payment-reversal"],
            });
            ToastNotification({
              type: "success",
              message: "Payment reversal updated successfully.",
            });
          }
        } else {
          const payload = buildReversalPayload(values, {
            detailsOverride: detailsForPayload,
          });
          payload.is_agent = true;
          const fd = buildReversalFormData(payload);
          const raw = (await apiCallProtected.post(
            URL.reversePayment,
            fd,
            FORM_DATA_HEADERS,
          )) as any;
          const data = raw?.data?.data ?? raw?.data ?? raw;
          if (data?.id != null) {
            setReversePaymentSaveResponse({
              id: Number(data.id),
              payment_no: firstNonEmptyString(
                sourcePaymentNoRef.current,
                data.payment_no,
              ),
              reverse_payment_no: firstNonEmptyString(data.reverse_payment_no),
              status: data.status != null ? String(data.status) : "UNPOSTED",
            });

            if (Array.isArray(data.documents) && data.documents.length > 0) {
              form.setFieldValue(
                "supporting_documents",
                data.documents.map((doc: any) => ({
                  name: (doc.document_name ?? doc.file_name ?? "").toString(),
                  file: null,
                  document_url: doc.document_url ?? doc.url ?? "",
                  document_id: doc.id ?? undefined,
                  original_document_name:
                    doc.original_document_name ?? doc.document_name ?? "",
                })),
              );
            }
            if (
              data.parties &&
              Array.isArray(data.parties) &&
              data.parties.length === form.values.details.length
            ) {
              const updatedDetails = form.values.details.map((d, i) => ({
                ...d,
                id: data.parties![i]?.id ?? d.id,
              }));
              form.setFieldValue("details", updatedDetails);
            }
            if (
              data.allocations &&
              Array.isArray(data.allocations) &&
              data.allocations.length === form.values.adjustments.length
            ) {
              const updatedAdjustments = form.values.adjustments.map(
                (a, i) => ({
                  ...a,
                  id: data.allocations![i]?.id ?? a.id,
                }),
              );
              form.setFieldValue("adjustments", updatedAdjustments);
            }
            await queryClient.invalidateQueries({ queryKey: ["payment"] });
            await queryClient.invalidateQueries({
              queryKey: ["payment-reversal"],
            });
            ToastNotification({
              type: "success",
              message: "Payment reversal created successfully.",
            });
          }
        }
        setIsSubmitting(false);
        return;
      }

      const isUpdate = saveResponse?.id != null && saveResponse.id > 0;
      const payload = isUpdate
        ? buildPaymentPayload(values, { status: "UNPOSTED" })
        : buildPaymentPayload(values);
      payload.is_agent = true;
      if (isUpdate) {
        const fd = buildPaymentFormData(payload);
        const recordIdNum = saveResponse?.id ?? Number(paymentFromState?.id);
        const raw = (await apiCallProtected.put(
          `${URL.payment}${recordIdNum}/`,
          fd,
          FORM_DATA_HEADERS,
        )) as any;
        const res = raw?.data?.data ?? raw?.data ?? raw;
        if (res?.id != null) {
          setSaveResponse({
            id: res.id ?? saveResponse.id,
            payment_no: res.payment_no ?? saveResponse.payment_no ?? "",
            document_no: saveResponse.document_no ?? "",
            status: res.status != null ? String(res.status) : "UNPOSTED",
            jv_no:
              res.jv_no != null && String(res.jv_no).trim()
                ? String(res.jv_no).trim()
                : saveResponse.jv_no ?? null,
          });
          setAuditPatch((prev) => appendEditPageAuditPatch(prev, res));
          if (Array.isArray(res.documents) && res.documents.length > 0) {
            form.setFieldValue(
              "supporting_documents",
              res.documents.map((doc: any) => ({
                name: (
                  doc.document_name ??
                  doc.file_name ??
                  doc.name ??
                  ""
                ).toString(),
                file: null,
                document_url: doc.document_url ?? doc.url ?? "",
                document_id: doc.id ?? undefined,
                original_document_name:
                  doc.original_document_name ?? doc.document_name ?? "",
              })),
            );
          }
          await queryClient.invalidateQueries({ queryKey: ["payment"] });
          if ((values.utr_no ?? "").trim()) setUtrLocked(true);
          ToastNotification({
            type: "success",
            message: "Payment updated successfully.",
          });
        }
      } else {
        const fd = buildPaymentFormData(payload);
        const raw = (await apiCallProtected.post(
          URL.payment,
          fd,
          FORM_DATA_HEADERS,
        )) as any;
        const data = raw?.data?.data ?? raw?.data ?? raw;
        if (data?.id != null) {
          setSaveResponse({
            id: data.id,
            payment_no: data.payment_no ?? "",
            document_no: data.payment_no ?? "",
            status: data.status != null ? String(data.status) : "UNPOSTED",
            jv_no:
              data.jv_no != null && String(data.jv_no).trim()
                ? String(data.jv_no).trim()
                : null,
          });
          if (
            data.parties &&
            Array.isArray(data.parties) &&
            data.parties.length === form.values.details.length
          ) {
            const updatedDetails = form.values.details.map((d, i) => ({
              ...d,
              id: data.parties![i]?.id ?? d.id,
            }));
            form.setFieldValue("details", updatedDetails);
          }
          if (
            data.allocations &&
            Array.isArray(data.allocations) &&
            data.allocations.length === form.values.adjustments.length
          ) {
            const updatedAdjustments = form.values.adjustments.map((a, i) => ({
              ...a,
              id: data.allocations![i]?.id ?? a.id,
            }));
            form.setFieldValue("adjustments", updatedAdjustments);
          }
          if (Array.isArray(data.documents) && data.documents.length > 0) {
            form.setFieldValue(
              "supporting_documents",
              data.documents.map((doc: any) => ({
                name: (
                  doc.document_name ??
                  doc.file_name ??
                  doc.name ??
                  ""
                ).toString(),
                file: null,
                document_url: doc.document_url ?? doc.url ?? "",
                document_id: doc.id ?? undefined,
                original_document_name:
                  doc.original_document_name ?? doc.document_name ?? "",
              })),
            );
          }
          await queryClient.invalidateQueries({ queryKey: ["payment"] });
          if ((values.utr_no ?? "").trim()) setUtrLocked(true);
          ToastNotification({
            type: "success",
            message: "Payment saved successfully.",
          });
        }
      }
    } catch (err) {
      console.error("Save/update payment error:", err);
      ToastNotification({
        type: "error",
        message: getServerErrorMessage(err, "Failed to save payment."),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePostPayment = async () => {
    if (_isReversal) {
      if (!reversePaymentSaveResponse?.id) {
        ToastNotification({
          type: "error",
          message: "Save the payment reversal first before posting.",
        });
        return;
      }
      if (!validateRequiredAmounts(form.values)) return;
      setIsPosting(true);
      try {
        const payload = buildReversalPayload(form.values, {
          reversalId: reversePaymentSaveResponse.id,
          paymentNo: reversePaymentSaveResponse.payment_no ?? "",
          status: "POSTED",
        });
        payload.is_agent = true;
        const fd = buildReversalFormData(payload);
        const raw = (await apiCallProtected.put(
          `${URL.reversePayment}${reversePaymentSaveResponse.id}/`,
          fd,
          FORM_DATA_HEADERS,
        )) as any;
        const res = raw?.data?.data ?? raw?.data ?? raw;
        if (res?.id != null) {
          setReversePaymentSaveResponse((prev) => ({
            ...prev!,
            id: prev!.id,
            payment_no: firstNonEmptyString(
              sourcePaymentNoRef.current,
              res.payment_no,
              prev?.payment_no,
            ),
            reverse_payment_no: firstNonEmptyString(
              res.reverse_payment_no,
              prev?.reverse_payment_no,
            ),
            status: res.status != null ? String(res.status) : "POSTED",
          }));

          if (Array.isArray(res.documents) && res.documents.length > 0) {
            form.setFieldValue(
              "supporting_documents",
              res.documents.map((doc: any) => ({
                name: (doc.document_name ?? doc.file_name ?? "").toString(),
                file: null,
                document_url: doc.document_url ?? doc.url ?? "",
                document_id: doc.id ?? undefined,
                original_document_name:
                  doc.original_document_name ?? doc.document_name ?? "",
              })),
            );
          }
          await queryClient.invalidateQueries({ queryKey: ["payment"] });
          await queryClient.invalidateQueries({
            queryKey: ["payment-reversal"],
          });
          ToastNotification({
            type: "success",
            message: "Payment reversal posted successfully.",
          });
        }
      } catch (err) {
        console.error("Post payment reversal error:", err);
        ToastNotification({
          type: "error",
          message: getServerErrorMessage(
            err,
            "Failed to post payment reversal.",
          ),
        });
      } finally {
        setIsPosting(false);
      }
      return;
    }

    if (!saveResponse?.id) {
      ToastNotification({
        type: "error",
        message: "Save the payment first before posting.",
      });
      return;
    }
    if (!validateRequiredAmounts(form.values)) return;
    const canPostReceipt = await allowSupplierInvoicePaymentPost({
      source: "payment",
      documentNos: (form.values.adjustments ?? []).map((row) => row.document_no),
    });
    if (!canPostReceipt) return;
    setIsPosting(true);
    try {
      const payload = buildPaymentPayload(form.values, { status: "POSTED" });
      payload.is_agent = true;
      const fd = buildPaymentFormData(payload);
      const raw = (await apiCallProtected.put(
        `${URL.payment}${saveResponse.id}/`,
        fd,
        FORM_DATA_HEADERS,
      )) as any;
      const res = raw?.data?.data ?? raw?.data ?? raw;
      if (res?.id != null) {
        setSaveResponse((prev) => ({
          ...prev,
          id: res.id ?? prev?.id,
          payment_no: res.payment_no ?? prev?.payment_no ?? "",
          document_no: prev?.document_no ?? "",
          status: res.status != null ? String(res.status) : "POSTED",
          jv_no:
            res.jv_no != null && String(res.jv_no).trim()
              ? String(res.jv_no).trim()
              : prev?.jv_no ?? null,
        }));
        setAuditPatch((prev) => appendEditPageAuditPatch(prev, res));

        if (Array.isArray(res.documents) && res.documents.length > 0) {
          form.setFieldValue(
            "supporting_documents",
            res.documents.map((doc: any) => ({
              name: (
                doc.document_name ??
                doc.file_name ??
                doc.name ??
                ""
              ).toString(),
              file: null,
              document_url: doc.document_url ?? doc.url ?? "",
              document_id: doc.id ?? undefined,
              original_document_name:
                doc.original_document_name ?? doc.document_name ?? "",
            })),
          );
        }

        await queryClient.invalidateQueries({ queryKey: ["payment"] });
        if ((form.values.utr_no ?? "").trim()) setUtrLocked(true);
        ToastNotification({
          type: "success",
          message: "Payment posted successfully.",
        });
      }
    } catch (err) {
      console.error("Post payment error:", err);
      ToastNotification({
        type: "error",
        message: getServerErrorMessage(err, "Failed to post payment."),
      });
    } finally {
      setIsPosting(false);
    }
  };

  const statusUpper = String(saveResponse?.status ?? "").toUpperCase();
  const reversalStatusUpper = String(
    reversePaymentSaveResponse?.status ?? "",
  ).toUpperCase();
  const foreignExchangeJvNo = String(saveResponse?.jv_no ?? "").trim();
  const showForeignExchangeGainLossButton = Boolean(foreignExchangeJvNo);
  const isViewRoute = pathname.includes("/view");
  const isReadOnly =
    isViewRoute ||
    (!_isReversal && statusUpper === "POSTED") ||
    (_isReversal && reversalStatusUpper === "POSTED");
  const isPostedDocumentAttachEdit =
    !_isReversal &&
    !isViewRoute &&
    pathname.includes("/edit") &&
    statusUpper === "POSTED";
  // Posted edit: Cheque Cleared Date and a blank UTR can still be updated (PATCH).
  const isPostedChequeClearanceEdit = isPostedDocumentAttachEdit;
  const canAttachDocumentsAfterPost =
    isPostedDocumentAttachEdit &&
    saveResponse?.id != null &&
    saveResponse.id > 0;
  const canManageSupportingDocuments =
    !isReadOnly || canAttachDocumentsAfterPost;
  const reversalFormDisabled = _isReversal;
  const inputStyles =
    isReadOnly || reversalFormDisabled ? readOnlyFieldStyles : fieldStyles;
  const headerDateDisabled = isReadOnly;
  const chequeClearanceDateDisabled =
    headerDateDisabled && !isPostedChequeClearanceEdit;
  const utrDisabled = utrLocked || chequeClearanceDateDisabled;
  const headerOtherDisabled = isReadOnly || reversalFormDisabled;
  const useNonEditableStyleOnly = isReadOnly || _isReversal;
  const headerFieldStyles = headerOtherDisabled
    ? useNonEditableStyleOnly
      ? reversalNonEditableStyles
      : readOnlyFieldStyles
    : fieldStyles;
  const partyFieldStyles = headerOtherDisabled
    ? useNonEditableStyleOnly
      ? reversalNonEditableStyles
      : readOnlyFieldStyles
    : fieldStyles;
  const adjustmentFieldStyles = reversalNonEditableStyles;
  const isHeaderDaybookEditable = _isReversal && !isReadOnly;
  const headerDaybookStyles = isHeaderDaybookEditable
    ? fieldStyles
    : useNonEditableStyleOnly
      ? reversalNonEditableStyles
      : inputStyles;

  //   const pageTitle = pathname.includes("/payment/reversal/view")
  //     ? "View Payment Reversal"
  //     : pathname.includes("/payment/reversal/edit")
  //       ? "Edit Payment Reversal"
  //       : pathname.includes("/payment/reversal/create")
  //         ? "Create Payment Reversal"
  //         : pathname.includes("/payment/view")
  //           ? "View Payment"
  //           : pathname.includes("/payment/edit")
  //             ? "Edit Payment"
  //             : pathname.includes("/payment/create")
  //               ? "Create Payment"
  //               : titleOverride;

  const showAuditInfo =
    pathname.includes("/edit") || pathname.includes("/view");
  const paymentAuditSource = mergeEditPageAuditSources(
    paymentFromState,
    _isReversal ? reversePaymentSaveResponse : saveResponse,
    auditPatch,
  );

  const pageTitle = pathname.includes("/payment/reversal/view")
    ? "View Payment Reversal"
    : pathname.includes("/payment/reversal/edit")
      ? "Edit Payment Reversal"
      : pathname.includes("/payment/reversal/create")
        ? "Create Payment Reversal"
        : pathname.includes("/overseas-payment/view")
          ? "View Overseas Payment"
          : pathname.includes("/overseas-payment/edit")
            ? "Edit Overseas Payment"
            : pathname.includes("/overseas-payment/create")
              ? "Create Overseas Payment"
              : titleOverride;

  const isCashPayment = form.values.type === "CASH";
  const utrField = (
    <Grid.Col span={2}>
      <TextInput
        label="UTR"
        placeholder="UTR"
        value={form.values.utr_no}
        onChange={(e) => form.setFieldValue("utr_no", e.currentTarget.value)}
        disabled={utrDisabled}
        styles={
          utrDisabled
            ? useNonEditableStyleOnly
              ? reversalNonEditableStyles
              : readOnlyFieldStyles
            : undefined
        }
      />
    </Grid.Col>
  );

  return (
    <Box p="md" style={{ position: "relative" }}>
      {documentNavUi}
      {viewAllocationDocsUi}
      {(isSubmitting || isPosting) && (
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
              {isPosting
                ? _isReversal
                  ? "Updating payment reversal..."
                  : "Updating payment..."
                : _isReversal
                  ? reversePaymentSaveResponse?.id
                    ? "Updating payment reversal..."
                    : "Saving payment reversal..."
                  : saveResponse?.id
                    ? "Updating payment..."
                    : "Saving payment..."}
            </Text>
          </Stack>
        </Box>
      )}
      <Stack gap="md">
        <Group justify="space-between" mb="xs" wrap="nowrap">
          <EditPageHeadingRow
            visible={showAuditInfo && Boolean(paymentAuditSource)}
            auditSource={paymentAuditSource}
            animateKey={(paymentAuditSource as { id?: number })?.id}
          >
            <Text size="xl" fw={600} c="#105476">
              {pageTitle}
            </Text>
          </EditPageHeadingRow>
          <Group gap="md" wrap="nowrap">
            {saveResponse && !_isReversal && (
              <Group gap="sm" wrap="nowrap">
                <Group gap="xs" wrap="nowrap">
                  <Text size="sm" fw={500} c="dimmed">
                    Payment No:
                  </Text>
                  <Badge
                    size="sm"
                    variant="light"
                    color="#105476"
                    styles={{ root: { textTransform: "none" } }}
                  >
                    {saveResponse.payment_no ||
                      saveResponse.document_no ||
                      (saveResponse.id != null
                        ? String(saveResponse.id)
                        : "") ||
                      "—"}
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
                      statusUpper === "UNPOSTED"
                        ? "gray"
                        : statusUpper === "POSTED"
                          ? "green"
                          : "#105476"
                    }
                    styles={{ root: { textTransform: "none" } }}
                  >
                    {statusUpper || "—"}
                  </Badge>
                </Group>
              </Group>
            )}
            {_isReversal &&
              (reversePaymentSaveResponse ||
                (isReversalEditOrView && paymentFromState)) && (
                <Group gap="sm" wrap="nowrap">
                  <Group gap="xs" wrap="nowrap">
                    <Text size="sm" fw={500} c="dimmed">
                      Reverse Payment No:
                    </Text>
                    <Badge
                      size="sm"
                      variant="light"
                      color="#105476"
                      styles={{ root: { textTransform: "none" } }}
                    >
                      {(reversePaymentSaveResponse?.reverse_payment_no ??
                        reversePaymentSaveResponse?.payment_no ??
                        (paymentFromState as { reverse_payment_no?: string })
                          ?.reverse_payment_no ??
                        (paymentFromState as { payment_no?: string })
                          ?.payment_no ??
                        (reversePaymentSaveResponse?.id != null
                          ? String(reversePaymentSaveResponse.id)
                          : paymentFromState?.id != null
                            ? String(paymentFromState.id)
                            : "")) ||
                        "—"}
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
                        reversalStatusUpper === "UNPOSTED"
                          ? "gray"
                          : reversalStatusUpper === "POSTED"
                            ? "green"
                            : "#105476"
                      }
                      styles={{ root: { textTransform: "none" } }}
                    >
                      {reversalStatusUpper || "—"}
                    </Badge>
                  </Group>
                </Group>
              )}
            {(saveResponse && !_isReversal) ||
            (_isReversal &&
              (reversePaymentSaveResponse ||
                (isReversalEditOrView && paymentFromState))) ? (
              <Menu withinPortal position="bottom-end" shadow="sm" radius="md">
                <Menu.Target>
                  <ActionIcon variant="light" color="#105476" size="lg">
                    <IconDotsVertical size={18} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item
                    leftSection={<IconListDetails size={16} />}
                    onClick={() =>
                      void openViewAllocationDocs(
                        _isReversal
                          ? String(
                              reversePaymentSaveResponse?.reverse_payment_no ??
                                reversePaymentSaveResponse?.payment_no ??
                                (
                                  paymentFromState as {
                                    reverse_payment_no?: string;
                                  }
                                )?.reverse_payment_no ??
                                (
                                  paymentFromState as { payment_no?: string }
                                )?.payment_no ??
                                "",
                            )
                          : String(
                              saveResponse?.payment_no ||
                                saveResponse?.document_no ||
                                "",
                            ),
                      )
                    }
                  >
                    View Allocation Docs
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            ) : null}
            <Button
              variant="outline"
              color="#105476"
              leftSection={<IconArrowLeft size={16} />}
              onClick={handleBack}
            >
              Back
            </Button>
          </Group>
        </Group>

        <Box
          component="form"
          onSubmit={
            isReadOnly && !isPostedChequeClearanceEdit
              ? (e) => e.preventDefault()
              : form.onSubmit(handleSubmit)
          }
        >
          <Grid>
            {/* Row 1: Daybook, Type, Date, Currency, ROE, Amount, Local Amount - same as Receipt */}
            <Grid.Col span={2}>
              <Dropdown
                label="Daybook"
                placeholder="Select daybook"
                data={daybookOptions}
                value={form.values.daybook_id || null}
                onChange={(v) => form.setFieldValue("daybook_id", v ?? "")}
                searchable
                withAsterisk
                error={form.errors.daybook_id}
                styles={headerDaybookStyles}
                disabled={
                  isHeaderDaybookEditable || useNonEditableStyleOnly
                    ? false
                    : isReadOnly
                }
              />
            </Grid.Col>
            <Grid.Col span={2}>
              <Dropdown
                label="Type"
                placeholder="Select type"
                data={PAYMENT_TYPE_OPTIONS}
                value={form.values.type}
                onChange={(v) => form.setFieldValue("type", v ?? "NEFT")}
                searchable
                withAsterisk
                error={form.errors.type}
                styles={headerFieldStyles}
                disabled={useNonEditableStyleOnly ? false : headerOtherDisabled}
              />
            </Grid.Col>
            <Grid.Col span={2}>
              <SingleDateInput
                label="Date"
                placeholder="Select date"
                value={normalizeDate(form.values.date)}
                onChange={(date) => form.setFieldValue("date", date)}
                withAsterisk
                error={form.errors.date as string | undefined}
                disabled={headerDateDisabled}
                styles={
                  headerDateDisabled
                    ? useNonEditableStyleOnly
                      ? reversalNonEditableStyles
                      : readOnlyFieldStyles
                    : undefined
                }
              />
            </Grid.Col>
            <Grid.Col span={1.5}>
              <Dropdown
                label="Currency"
                placeholder="Select currency"
                data={currencyOptions}
                value={form.values.currency}
                onChange={(v) => {
                  enableAutoCalculations();
                  skipNextCurrencyRoeSyncRef.current = false;
                  form.setFieldValue("currency", v ?? "");
                  form.clearFieldError("roe");
                  if (v) {
                    // Header currency/ROE only — do not overwrite party currencies.
                    syncRoeForCurrencyChange(v, (roe) =>
                      form.setFieldValue("roe", roe),
                    );
                  }
                }}
                searchable
                withAsterisk
                error={form.errors.currency}
                styles={headerFieldStyles}
                disabled={useNonEditableStyleOnly ? false : headerOtherDisabled}
              />
            </Grid.Col>
            <Grid.Col span={1.5}>
              <NumberInput
                label="ROE"
                placeholder="Rate of exchange"
                value={form.values.roe ?? undefined}
                onChange={(v) => {
                  enableAutoCalculations();
                  onRoeValueChange(
                    form.values.currency,
                    typeof v === "string"
                      ? Number.isFinite(parseFloat(v))
                        ? parseFloat(v)
                        : null
                      : (v as number | null),
                    (roe) => form.setFieldValue("roe", roe),
                    form.setFieldError,
                    form.clearFieldError,
                    "roe",
                  );
                }}
                min={0}
                decimalScale={ROE_DECIMAL_PLACES}
                max={ROE_MAX_VALUE}
                hideControls
                error={form.errors.roe}
                styles={headerFieldStyles}
                disabled={
                  useNonEditableStyleOnly
                    ? false
                    : headerOtherDisabled ||
                      isLocalCurrency(form.values.currency)
                }
              />
            </Grid.Col>
            <Grid.Col span={1.5}>
              <NumberInput
                label="Amount"
                placeholder="Amount"
                value={form.values.amount ?? undefined}
                onChange={(v) => {
                  enableAutoCalculations();
                  userOverrodePartyAmountsRef.current = true;
                  form.setFieldValue(
                    "amount",
                    clampAmount(typeof v === "string" ? parseFloat(v) : v) ??
                      null,
                  );
                }}
                min={0}
                decimalScale={currencyAmountDecimalScale}
                max={AMOUNT_MAX}
                hideControls
                withAsterisk
                error={
                  form.errors.amount && !form.values.amount
                    ? "Amount is required"
                    : undefined
                }
                styles={headerFieldStyles}
                disabled={useNonEditableStyleOnly ? false : headerOtherDisabled}
              />
            </Grid.Col>
            <Grid.Col span={1.5}>
              <NumberInput
                label="Local Amount"
                placeholder="Local amount"
                value={form.values.local_amount ?? undefined}
                readOnly
                min={0}
                decimalScale={localAmountDecimalScale}
                {...getAmountNumberInputFormatProps()}
                max={AMOUNT_MAX}
                hideControls
                withAsterisk
                error={
                  form.errors.local_amount && !form.values.local_amount
                    ? "Local Amount is required"
                    : undefined
                }
                styles={adjustmentFieldStyles}
              />
            </Grid.Col>

            {/* Cheque fields - shown for all types except CASH (also when editing posted clearance date) */}
            {(showChequeSection || isPostedChequeClearanceEdit) && (
              <>
                <Grid.Col span={2}>
                  <TextInput
                    label="Bank"
                    placeholder="Bank"
                    {...form.getInputProps("bank")}
                    styles={headerFieldStyles}
                    disabled={
                      useNonEditableStyleOnly ? false : headerOtherDisabled
                    }
                  />
                </Grid.Col>
                <Grid.Col span={2}>
                  <TextInput
                    label="Branch"
                    placeholder="Branch"
                    {...form.getInputProps("branch")}
                    styles={headerFieldStyles}
                    disabled={
                      useNonEditableStyleOnly ? false : headerOtherDisabled
                    }
                  />
                </Grid.Col>
                <Grid.Col span={2}>
                  <TextInput
                    label="Cheque No"
                    placeholder="Cheque No"
                    {...form.getInputProps("cheque_no")}
                    styles={headerFieldStyles}
                    disabled={
                      useNonEditableStyleOnly ? false : headerOtherDisabled
                    }
                  />
                </Grid.Col>
                <Grid.Col span={2}>
                  <SingleDateInput
                    label="Cheque Date"
                    placeholder="Select date"
                    value={normalizeDate(form.values.cheque_date)}
                    onChange={(date) => form.setFieldValue("cheque_date", date)}
                    disabled={headerDateDisabled}
                    styles={
                      headerDateDisabled
                        ? useNonEditableStyleOnly
                          ? reversalNonEditableStyles
                          : readOnlyFieldStyles
                        : undefined
                    }
                  />
                </Grid.Col>
                <Grid.Col span={2}>
                  <SingleDateInput
                    label="Cheque Cleared Date"
                    placeholder="Select date"
                    value={normalizeDate(form.values.chq_clrd_date)}
                    onChange={(date) =>
                      form.setFieldValue("chq_clrd_date", date)
                    }
                    disabled={chequeClearanceDateDisabled}
                    styles={
                      chequeClearanceDateDisabled
                        ? useNonEditableStyleOnly
                          ? reversalNonEditableStyles
                          : readOnlyFieldStyles
                        : undefined
                    }
                  />
                </Grid.Col>
                {!isCashPayment ? utrField : null}
              </>
            )}

            {isCashPayment ? utrField : null}
            <Grid.Col span={isCashPayment ? 10 : 12}>
              <Textarea
                label="Narration"
                placeholder="Narration"
                value={form.values.narration ?? ""}
                onChange={(e) =>
                  form.setFieldValue("narration", e.currentTarget.value)
                }
                rows={2}
                minRows={2}
                autosize={false}
                styles={headerFieldStyles}
                disabled={useNonEditableStyleOnly ? false : headerOtherDisabled}
              />
            </Grid.Col>

            {/* Party details section - card with border - same as Receipt */}
            <Grid.Col span={12}>
              <Card withBorder p="md" mt="md" radius="md">
                <Text size="sm" fw={600} c="#105476">
                  Party details
                </Text>
                <Box mt="xs">
                  <Grid
                    w="100%"
                    gutter="sm"
                    py="sm"
                    style={{
                      fontWeight: 600,
                      color: "#105476",
                      borderBottom: "1px solid #e9ecef",
                    }}
                  >
                    <Grid.Col span={3} style={{ fontSize: "13px" }}>
                      Account Name{" "}
                      <span style={{ color: "var(--mantine-color-error)" }}>*</span>
                    </Grid.Col>
                    <Grid.Col span={2.5} style={{ fontSize: "13px" }}>
                      Narration
                    </Grid.Col>
                    <Grid.Col span={1} style={{ fontSize: "13px" }}>
                      Currency
                    </Grid.Col>
                    <Grid.Col span={1} style={{ fontSize: "13px" }}>
                      ROE
                    </Grid.Col>
                    <Grid.Col span={1} style={{ fontSize: "13px" }}>
                      Amount{" "}
                      <span style={{ color: "var(--mantine-color-error)" }}>*</span>
                    </Grid.Col>
                    <Grid.Col span={1} style={{ fontSize: "13px" }}>
                      Local Amount{" "}
                      <span style={{ color: "var(--mantine-color-error)" }}>*</span>
                    </Grid.Col>
                    <Grid.Col span={1} style={{ fontSize: "13px" }}>
                      Dr/Cr
                    </Grid.Col>
                    <Grid.Col span={1.5} style={{ fontSize: "13px" }}>
                      Actions
                    </Grid.Col>
                  </Grid>

                  {form.values.details.map((_, idx) => {
                    const formRow = form.values.details[idx];
                    const loadedRow =
                      loadedDetails &&
                      loadedDetails.length === form.values.details.length
                        ? loadedDetails[idx]
                        : null;
                    const row = loadedRow ?? formRow;
                    const partyKey = `party-${idx}-${row?.subledger_id ?? row?.customer_code ?? idx}`;
                    return (
                      <Grid key={partyKey} w="100%" gutter="sm" mt="sm">
                        <Grid.Col span={3}>
                          <SearchableSelect
                            key={partyKey}
                            placeholder="Account Name"
                            apiEndpoint={URL.chartOfAccounts}
                            value={row?.customer_code || null}
                            displayValue={row?.customer_display || null}
                            disabled={
                              useNonEditableStyleOnly ? false : isReadOnly
                            }
                            onChange={(value, _selected, originalData) => {
                              setLoadedDetails(null);
                              const orig = originalData as {
                                id?: number;
                                gl_name?: string;
                                gl_account_code?: string;
                                sl_code?: string;
                                account_name?: string;
                              };
                              const glName = orig?.gl_name ?? "";
                              const name = orig?.account_name ?? "";
                              const subledgerCode = orig?.sl_code ?? "";
                              const glAccountCode = orig?.gl_account_code ?? "";
                              const sid =
                                orig?.id != null
                                  ? orig.id
                                  : typeof value === "string" &&
                                      /^\d+$/.test(value)
                                    ? Number(value)
                                    : null;
                              form.setFieldValue(
                                `details.${idx}.subledger_id`,
                                sid,
                              );
                              form.setFieldValue(
                                `details.${idx}.account_code`,
                                glAccountCode,
                              );
                              form.setFieldValue(
                                `details.${idx}.customer_code`,
                                subledgerCode || (value ?? ""),
                              );
                              form.setFieldValue(
                                `details.${idx}.customer_display`,
                                formatChartOfAccountsLabel(
                                  glName,
                                  glAccountCode,
                                  name,
                                ),
                              );
                              form.setFieldValue(
                                `details.${idx}.currency`,
                                OVERSEAS_DEFAULT_CURRENCY,
                              );
                              syncRoeForCurrencyChange(
                                OVERSEAS_DEFAULT_CURRENCY,
                                (roe) => {
                                  form.setFieldValue(`details.${idx}.roe`, roe);
                                },
                              );
                            }}
                            dropdownZIndex={dropdownZIndex}
                            displayFormat={(item) => {
                              const i = item as {
                                id?: number;
                                gl_name?: string;
                                gl_account_code?: string;
                                account_name?: string;
                              };
                              return {
                                value: String(i?.id ?? ""),
                                label: formatChartOfAccountsLabel(
                                  String(i?.gl_name ?? "").trim(),
                                  String(i?.gl_account_code ?? "").trim(),
                                  String(i?.account_name ?? "").trim(),
                                ),
                              };
                            }}
                            searchFields={[
                              "account_name",
                              "gl_name",
                              "gl_account_code",
                              "sl_code",
                            ]}
                            returnOriginalData
                            styles={withRequiredBorder(
                              partyFieldStyles,
                              Boolean(form.errors[`details.${idx}.customer_code`]) &&
                                getMissingPartyFields(formRow).account,
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={2.5}>
                          <TextInput
                            placeholder="Narration"
                            {...form.getInputProps(`details.${idx}.narration`)}
                            disabled={
                              useNonEditableStyleOnly ? false : isReadOnly
                            }
                            styles={partyFieldStyles}
                          />
                        </Grid.Col>
                        <Grid.Col span={1}>
                          {/* <TextInput
                            value={form.values.details[idx].currency}
                            readOnly
                            styles={partyFieldStyles}
                          /> */}
                          <Dropdown
                            // label="Currency"
                            placeholder="Select currency"
                            data={currencyOptions}
                            // value={form.values.currency}
                            value={form.values.details[idx].currency}
                            onChange={(v) => {
                              enableAutoCalculations();
                              skipNextCurrencyRoeSyncRef.current = false;
                              form.setFieldValue(
                                `details.${idx}.currency`,
                                v ?? "",
                              );
                              form.clearFieldError(`details.${idx}.roe`);
                              if (v) {
                                // Party currency/ROE only — keep header currency independent.
                                syncRoeForCurrencyChange(v, (roe) =>
                                  form.setFieldValue(`details.${idx}.roe`, roe),
                                );
                              }
                            }}
                            searchable
                            withAsterisk
                            error={form.errors[`details.${idx}.currency`]}
                            styles={partyFieldStyles}
                            disabled={
                              useNonEditableStyleOnly ? false : isReadOnly
                            }
                          />
                        </Grid.Col>
                        <Grid.Col span={1}>
                          <NumberInput
                            placeholder="ROE"
                            min={0}
                            hideControls
                            value={form.values.details[idx].roe ?? undefined}
                            onChange={(v) => {
                              enableAutoCalculations();
                              const detailCurrency =
                                form.values.details[idx]?.currency ?? "";
                              const newRoe =
                                typeof v === "string"
                                  ? Number.isFinite(parseFloat(v))
                                    ? parseFloat(v)
                                    : null
                                  : (v as number | null);
                              onRoeValueChange(
                                detailCurrency,
                                newRoe,
                                (roe) =>
                                  form.setFieldValue(`details.${idx}.roe`, roe),
                                form.setFieldError,
                                form.clearFieldError,
                                `details.${idx}.roe`,
                              );
                              const amt = form.values.details[idx]?.amount;
                              if (
                                amt != null &&
                                Number.isFinite(amt) &&
                                newRoe != null &&
                                Number.isFinite(newRoe)
                              ) {
                                form.setFieldValue(
                                  `details.${idx}.local_amount`,
                                  clampLocalAmount(amt * newRoe),
                                );
                              }
                            }}
                            decimalScale={ROE_DECIMAL_PLACES}
                            max={ROE_MAX_VALUE}
                            error={form.errors[`details.${idx}.roe`]}
                            styles={partyFieldStyles}
                            disabled={
                              useNonEditableStyleOnly
                                ? false
                                : isReadOnly ||
                                  isLocalCurrency(
                                    form.values.details[idx]?.currency,
                                  )
                            }
                          />
                        </Grid.Col>
                        <Grid.Col span={1}>
                          <NumberInput
                            placeholder="Amount"
                            min={0}
                            hideControls
                            value={form.values.details[idx].amount ?? undefined}
                            onChange={(v) => {
                              enableAutoCalculations();
                              userOverrodePartyAmountsRef.current = true;
                              const newAmount =
                                clampAmount(
                                  typeof v === "string" ? parseFloat(v) : v,
                                ) ?? null;
                              form.setFieldValue(
                                `details.${idx}.amount`,
                                newAmount,
                              );
                              const roeVal = form.values.details[idx]?.roe ?? 1;
                              // Recalc party local even when allocations are selected.
                              const local =
                                newAmount != null &&
                                Number.isFinite(newAmount) &&
                                roeVal != null &&
                                Number.isFinite(roeVal)
                                  ? clampLocalAmount(newAmount * roeVal)
                                  : null;
                              form.setFieldValue(
                                `details.${idx}.local_amount`,
                                local,
                              );
                            }}
                            decimalScale={currencyAmountDecimalScale}
                            max={AMOUNT_MAX}
                            styles={withRequiredBorder(
                              partyFieldStyles,
                              Boolean(form.errors[`details.${idx}.amount`]) &&
                                getMissingPartyFields(formRow).amount,
                            )}
                            disabled={
                              useNonEditableStyleOnly ? false : isReadOnly
                            }
                          />
                        </Grid.Col>
                        <Grid.Col span={1}>
                          <NumberInput
                            placeholder="Local Amount"
                            min={0}
                            hideControls
                            readOnly
                            value={
                              form.values.details[idx].local_amount ?? undefined
                            }
                            decimalScale={localAmountDecimalScale}
                {...getAmountNumberInputFormatProps()}
                            max={AMOUNT_MAX}
                            styles={withRequiredBorder(
                              adjustmentFieldStyles,
                              Boolean(form.errors[`details.${idx}.local_amount`]) &&
                                getMissingPartyFields(formRow).localAmount,
                            )}
                          />
                        </Grid.Col>
                        <Grid.Col span={1}>
                          <Dropdown
                            placeholder="Dr/Cr"
                            data={DR_CR_OPTIONS}
                            value={form.values.details[idx].dr_cr}
                            onChange={(v) =>
                              form.setFieldValue(
                                `details.${idx}.dr_cr`,
                                (v as "Cr" | "Dr") ??
                                  (_isReversal ? "Cr" : "Dr"),
                              )
                            }
                            styles={partyFieldStyles}
                            disabled={
                              useNonEditableStyleOnly ? false : isReadOnly
                            }
                          />
                        </Grid.Col>
                        <Grid.Col span={1.5}>
                          <Group gap={4} wrap="nowrap">
                            <Button
                              type="button"
                              variant="subtle"
                              size="sm"
                              onClick={addDetailRow}
                              title="Add row"
                              disabled={isReadOnly || _isReversal}
                            >
                              <IconPlus size={18} />
                            </Button>
                            <Button
                              type="button"
                              variant="subtle"
                              size="sm"
                              color="red"
                              onClick={() => removeDetailRow(idx)}
                              disabled={
                                isReadOnly || form.values.details.length <= 1
                              }
                              title="Remove row"
                            >
                              <IconTrash size={18} />
                            </Button>
                            <Button
                              type="button"
                              variant="subtle"
                              size="sm"
                              title="Get document details"
                              disabled={
                                isReadOnly ||
                                _isReversal ||
                                (invoiceModalDetailRowIndex === idx &&
                                  (filterInvoiceLoading ||
                                    filterInvoiceFetching)) ||
                                !resolvePartyAccountCode(
                                  form.values.details[idx],
                                ) ||
                                !form.values.details[idx].customer_code
                              }
                              onClick={() => openInvoiceModal(idx)}
                              leftSection={
                                invoiceModalDetailRowIndex === idx &&
                                (filterInvoiceLoading ||
                                  filterInvoiceFetching) ? (
                                  <Loader size="xs" color="#105476" />
                                ) : (
                                  <IconFileInvoice size={18} />
                                )
                              }
                            />
                          </Group>
                        </Grid.Col>
                      </Grid>
                    );
                  })}
                </Box>
              </Card>
            </Grid.Col>

            {/* Adjustment section - card with border - same as Receipt */}
            <Grid.Col span={12}>
              <Card withBorder p="md" mt="md" radius="md">
                <Text size="sm" fw={600} c="#105476">
                  Adjustments
                </Text>
                <Box mt="xs">
                  <Grid
                    w="100%"
                    gutter="sm"
                    py="sm"
                    style={{
                      fontWeight: 600,
                      color: "#105476",
                      borderBottom: "1px solid #e9ecef",
                    }}
                  >
                    <Grid.Col span={0.9} style={{ fontSize: "13px" }}>
                      Location
                    </Grid.Col>
                    <Grid.Col span={1.4} style={{ fontSize: "13px" }}>
                      Daybook
                    </Grid.Col>
                    <Grid.Col span={0.8} style={{ fontSize: "13px" }}>
                      Type
                    </Grid.Col>
                    <Grid.Col span={1.4} style={{ fontSize: "13px" }}>
                      Account Name
                    </Grid.Col>
                    <Grid.Col span={1.4} style={{ fontSize: "13px" }}>
                      Document no
                    </Grid.Col>
                    <Grid.Col span={1.3} style={{ fontSize: "13px" }}>
                      Document date
                    </Grid.Col>
                    <Grid.Col span={0.8} style={{ fontSize: "13px" }}>
                      Currency
                    </Grid.Col>
                    <Grid.Col span={0.9} style={{ fontSize: "13px" }}>
                      Adj Curr Amount
                    </Grid.Col>
                    <Grid.Col span={1} style={{ fontSize: "13px" }}>
                      Adj local amount
                    </Grid.Col>
                    <Grid.Col span={0.7} style={{ fontSize: "13px" }}>
                      Dr/Cr
                    </Grid.Col>
                    <Grid.Col span={1.4} style={{ fontSize: "13px" }}>
                      Actions
                    </Grid.Col>
                  </Grid>

                  {form.values.adjustments.map((_, idx) => (
                    <Grid key={idx} w="100%" gutter="sm" mt="sm">
                      <Grid.Col span={0.9}>
                        <TextInput
                          placeholder="Location"
                          readOnly
                          {...form.getInputProps(`adjustments.${idx}.location`)}
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={1.4}>
                        <Dropdown
                          placeholder="Daybook"
                          data={daybookAdjustmentOptions}
                          value={
                            form.values.adjustments[idx].daybook_id || null
                          }
                          disabled={false}
                          readOnly
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={0.8}>
                        <TextInput
                          placeholder="Type"
                          readOnly
                          {...form.getInputProps(`adjustments.${idx}.type`)}
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={1.4}>
                        <TextInput
                          placeholder="Account Name"
                          readOnly
                          value={
                            form.values.adjustments[idx].subledger_display ||
                            form.values.adjustments[idx].subledger
                          }
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={1.4}>
                        <TextInput
                          placeholder="Document no"
                          readOnly
                          value={form.values.adjustments[idx].document_no}
                          title={
                            form.values.adjustments[idx].document_no?.trim()
                              ? "Open document"
                              : undefined
                          }
                          onClick={() => {
                            const documentNo =
                              form.values.adjustments[idx].document_no?.trim() ??
                              "";
                            if (documentNo) void onDocumentNoClick(documentNo);
                          }}
                          styles={
                            form.values.adjustments[idx].document_no?.trim()
                              ? clickableAdjustmentDocumentNoStyles
                              : adjustmentFieldStyles
                          }
                        />
                      </Grid.Col>
                      <Grid.Col span={1.3}>
                        <SingleDateInput
                          placeholder="Document date"
                          value={normalizeDate(
                            form.values.adjustments[idx].doc_date,
                          )}
                          onChange={() => {}}
                          disabled
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={0.8}>
                        <Dropdown
                          placeholder="Currency"
                          data={currencyOptions}
                          value={form.values.adjustments[idx].currency || null}
                          disabled={false}
                          readOnly
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={0.9}>
                        <NumberInput
                          placeholder="Adj Curr Amount"
                          hideControls
                          value={
                            form.values.adjustments[idx].adj_curr_amount ??
                            undefined
                          }
                          onChange={(v) => {
                            enableAutoCalculations();
                            const newCurr =
                              clampAmount(
                                typeof v === "string" ? parseFloat(v) : v,
                              ) ?? null;
                            const adjustment = form.values.adjustments[idx];
                            const documentRoe = resolveAdjustmentDocumentRoe(
                              adjustment,
                              allocationRoeByDocumentRef.current,
                            );
                            if (
                              documentRoe != null &&
                              adjustment.roe !== documentRoe
                            ) {
                              form.setFieldValue(
                                `adjustments.${idx}.roe`,
                                documentRoe,
                              );
                            }
                            const newLocal = calcAdjLocalFromCurr(
                              newCurr,
                              documentRoe,
                            );
                            form.setFieldValue(
                              `adjustments.${idx}.adj_curr_amount`,
                              newCurr,
                            );
                            form.setFieldValue(
                              `adjustments.${idx}.adj_local_amount`,
                              newLocal,
                            );
                            const effectiveAdjustments =
                              form.values.adjustments.map((a, i) =>
                                i === idx
                                  ? {
                                      ...a,
                                      roe: documentRoe ?? a.roe,
                                      adj_curr_amount: newCurr,
                                      adj_local_amount: newLocal,
                                    }
                                  : a,
                              );
                            syncPartyDetailsFromAllocations(
                              effectiveAdjustments,
                            );
                          }}
                          decimalScale={currencyAmountDecimalScale}
                          styles={
                            isReadOnly || _isReversal
                              ? adjustmentFieldStyles
                              : fieldStyles
                          }
                          disabled={isReadOnly || _isReversal}
                        />
                      </Grid.Col>
                      <Grid.Col span={1}>
                        <NumberInput
                          placeholder="Adj local amount"
                          hideControls
                          readOnly
                          value={
                            form.values.adjustments[idx].adj_local_amount ??
                            undefined
                          }
                          decimalScale={localAmountDecimalScale}
                {...getAmountNumberInputFormatProps()}
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={0.7}>
                        <TextInput
                          placeholder="Dr/Cr"
                          readOnly
                          value={
                            resolveAllocationDrCr(
                              form.values.adjustments[idx],
                            ) ?? ""
                          }
                          styles={adjustmentFieldStyles}
                        />
                      </Grid.Col>
                      <Grid.Col span={1.4}>
                        <Group gap={4} wrap="nowrap">
                          <Button
                            type="button"
                            variant="subtle"
                            size="sm"
                            onClick={addAdjustmentRow}
                            title="Add row"
                            disabled={isReadOnly || _isReversal}
                          >
                            <IconPlus size={18} />
                          </Button>
                          <Button
                            type="button"
                            variant="subtle"
                            size="sm"
                            color="red"
                            onClick={() => removeAdjustmentRow(idx)}
                            disabled={
                              isReadOnly || form.values.adjustments.length <= 1
                            }
                            title="Remove row"
                          >
                            <IconTrash size={18} />
                          </Button>
                        </Group>
                      </Grid.Col>
                    </Grid>
                  ))}
                </Box>
              </Card>
            </Grid.Col>
          </Grid>

          <OutstandingDocumentsSelectModal<InvoiceCombinedItem>
            opened={invoiceModalOpen}
            onClose={closeInvoiceModal}
            loading={filterInvoiceLoading || filterInvoiceFetching}
            documents={invoiceList}
            includeInvCrn
            searchPlaceholder="Search document no / Inv/Crn No / amount"
            emptyListMessage="No documents found."
            size="lg"
            getInitialSelectedIndices={getInitialSelectedInvoiceIndices}
            onApply={handleSelectInvoice}
            overlay={
              isOpeningSupplierInvoiceFromModal ? (
                <Box
                  style={{
                    position: "absolute",
                    inset: 0,
                    backgroundColor: "rgba(255,255,255,0.75)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    zIndex: 10,
                  }}
                >
                  <Group gap="sm">
                    <Loader size="sm" color="#105476" />
                    <Text size="sm" c="#105476" fw={600}>
                      Opening supplier invoice…
                    </Text>
                  </Group>
                </Box>
              ) : null
            }
            tableHeader={
              <Table.Tr>
                <Table.Th style={{ width: 40 }}></Table.Th>
                <Table.Th>Document Number</Table.Th>
                <Table.Th>Inv/Crn No</Table.Th>
                <Table.Th>Document Doc Type</Table.Th>
                <Table.Th>Document Date</Table.Th>
                <Table.Th>Document Amount</Table.Th>
                <Table.Th>Outstanding Amount</Table.Th>
                <Table.Th>Dr/Cr</Table.Th>
                <Table.Th>Currency</Table.Th>
              </Table.Tr>
            }
            renderCells={(inv) => (
              <>
                <Table.Td>
                  {String(
                    inv.day_book_document_type ?? inv.day_book_type ?? "",
                  )
                    .trim()
                    .toUpperCase() === "CRJ" ? (
                    <Text
                      component="span"
                      style={{
                        color: "#105476",
                        textDecoration: "underline",
                        cursor: "pointer",
                      }}
                      onClick={() =>
                        void openSupplierInvoiceFromAllocationRow(inv)
                      }
                      title="Open supplier invoice"
                    >
                      {inv.document_no ?? "—"}
                    </Text>
                  ) : (
                    <Text component="span">{inv.document_no ?? "—"}</Text>
                  )}
                </Table.Td>
                <Table.Td>
                  {(inv.inv_crn_no ?? "").toString().trim() || "—"}
                </Table.Td>
                <Table.Td>
                  {(
                    (inv.day_book_document_type as string) ??
                    (inv.day_book_type as string) ??
                    "—"
                  ).toString()}
                </Table.Td>
                <Table.Td>
                  {formatDocumentDateDisplay(
                    inv.document_date as string,
                    dateFormat,
                  )}
                </Table.Td>
                <Table.Td>
                  {formatOutstandingDocumentAmountInLocal(inv.document_amount)}
                </Table.Td>
                <Table.Td>
                  {formatOutstandingDocumentAmountInLocal(inv.amount)}
                </Table.Td>
                <Table.Td>{normalizeAllocationDrCr(inv.dr_cr) ?? "—"}</Table.Td>
                <Table.Td>
                  {(inv.currency_code ?? "—").toString().trim() || "—"}
                </Table.Td>
              </>
            )}
          />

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
                const isExistingDoc = doc.document_id != null;
                const canEditDocRow =
                  !isReadOnly ||
                  (canAttachDocumentsAfterPost && !isExistingDoc);

                return (
                  <Grid key={index} columns={12} gutter="sm" align="flex-end">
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
                                    {doc.original_document_name ||
                                      "Download file"}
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
                    {canManageSupportingDocuments && (
                      <Grid.Col span={1} offset={11}>
                        {index ===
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
                    )}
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

          <Group justify="flex-end" mt="xl">
            {showForeignExchangeGainLossButton ? (
              <Button
                size="sm"
                variant="outline"
                color="#105476"
                onClick={() => void onDocumentNoClick(foreignExchangeJvNo)}
              >
                Foreign exchange gain/loss
              </Button>
            ) : null}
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
            <Button variant="outline" color="#105476" onClick={handleBack}>
              Cancel
            </Button>
            {(!isReadOnly ||
              isPostedChequeClearanceEdit ||
              isPostedDocumentAttachEdit) && (
              <>
                <Button
                  type="submit"
                  color="#105476"
                  loading={isSubmitting}
                  rightSection={
                    isSubmitting ? null : <IconChevronRight size={16} />
                  }
                >
                  {_isReversal
                    ? reversePaymentSaveResponse?.id
                      ? "Update Payment Reversal"
                      : "Save Payment Reversal"
                    : isPostedChequeClearanceEdit
                      ? "Update Payment"
                      : saveResponse?.id
                        ? "Update Payment"
                        : "Save Payment"}
                </Button>
                {!isPostedChequeClearanceEdit &&
                  (_isReversal
                  ? reversePaymentSaveResponse &&
                    canPostDocuments &&
                    reversalStatusUpper === "UNPOSTED" && (
                      <Button
                        type="button"
                        color="black"
                        variant="filled"
                        loading={isPosting}
                        onClick={handlePostPayment}
                      >
                        Post Payment Reversal
                      </Button>
                    )
                  : saveResponse &&
                    canPostDocuments &&
                    statusUpper === "UNPOSTED" && (
                      <Button
                        type="button"
                        color="black"
                        variant="filled"
                        loading={isPosting}
                        onClick={handlePostPayment}
                      >
                        Post Payment
                      </Button>
                    ))}
              </>
            )}
          </Group>
        </Box>
      </Stack>
    </Box>
  );
}

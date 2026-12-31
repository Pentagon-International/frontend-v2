import {
  Badge,
  Box,
  Button,
  Card,
  Center,
  Checkbox,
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
  IconChevronDown,
  IconFileSpreadsheet,
  IconFileTypePdf,
  IconPlus,
  IconTrash,
  IconFileInvoice,
  IconUpload,
  IconDownload,
  IconX,
  IconDotsVertical,
  IconListDetails,
} from "@tabler/icons-react";
import {
  memo,
  startTransition,
  useMemo,
  useState,
  useEffect,
  useRef,
  useCallback,
} from "react";
import { useDisclosure } from "@mantine/hooks";
import { Dropzone } from "@mantine/dropzone";
import { useNavigate, useLocation } from "react-router-dom";
import EditPageHeadingRow from "../../../components/EditPageHeadingRow";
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
import { apiCallProtected } from "../../../api/axios";
import useAuthStore from "../../../store/authStore";
import useDateFormat from "../../../hooks/useDateFormat";
import dayjs from "dayjs";
import {
  MAKER_CHECKER_DOCUMENT,
  useCanPostDocuments,
} from "../../../hooks/useCanPostDocuments";
import { useViewAllocationDocs } from "../../../hooks/useViewAllocationDocs";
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
import { navigateFinanceReturn } from "../invoices/financeDocumentNavigation";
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
import OutstandingDocumentsSelectModal from "../../../components/OutstandingDocumentsSelectModal";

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

// Header daybook: create payment flow (document_type PMT)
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
    const payload = { filters: { document_type: "" } };
    const response = await postAPICall(URL.daybook, payload, API_HEADER);
    return (response as { data?: unknown[] })?.data ?? [];
  } catch (error) {
    console.error("Error fetching daybook (CRJ):", error);
    return [];
  }
};

// Header daybook: create payment reversal flow only (document_type PMTREV)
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
  /** GL account code from chart-of-accounts (used for allocations modal filter) */
  account_code: string;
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

function normalizeAllocationDrCr(value: unknown): "Cr" | "Dr" | null {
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
  // Clamp each line and the total to 2dp so float noise never enters comparisons/sync.
  const sum = adjustments.reduce((s, a) => {
    const amt = clampAmount(a.adj_curr_amount) ?? 0;
    return s + paymentAllocationNetSign(resolveAllocationDrCr(a)) * amt;
  }, 0);
  return clampAmount(sum) ?? 0;
}

function adjustmentMatchesParty(
  a: AdjustmentRow,
  partyCode: string,
  partyDisplay: string,
): boolean {
  return (
    (partyCode !== "" &&
      (a.subledger ?? "").toString().trim() === partyCode) ||
    (partyDisplay !== "" &&
      (a.subledger_display ?? "").toString().trim() === partyDisplay)
  );
}

function isActiveAllocationRow(a: AdjustmentRow): boolean {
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
}

function getMatchingAllocationsForParty(
  row: DetailRow,
  adjustments: AdjustmentRow[],
): AdjustmentRow[] {
  const partyCode = (row.customer_code ?? "").toString().trim();
  const partyDisplay = (row.customer_display ?? "").toString().trim();
  return adjustments.filter(
    (a) =>
      adjustmentMatchesParty(a, partyCode, partyDisplay) &&
      isActiveAllocationRow(a),
  );
}

function findDetailIndexForAdjustment(
  details: DetailRow[],
  adjustment: AdjustmentRow,
): number {
  const partyCode = (adjustment.subledger ?? "").toString().trim();
  const partyDisplay = (adjustment.subledger_display ?? "").toString().trim();
  if (!partyCode && !partyDisplay) return -1;
  return details.findIndex((row) => {
    const code = (row.customer_code ?? "").toString().trim();
    const display = (row.customer_display ?? "").toString().trim();
    return (
      (partyCode !== "" && code === partyCode) ||
      (partyDisplay !== "" && display === partyDisplay)
    );
  });
}

function computePartyAmountLocalFromAllocations(
  row: DetailRow,
  allocationRows: AdjustmentRow[],
): { amount: number | null; local_amount: number | null } {
  if (allocationRows.length === 0) {
    return { amount: 0, local_amount: 0 };
  }
  const amount = clampAmount(sumPaymentAllocationNetCurr(allocationRows));
  const roeVal =
    row.roe != null && Number.isFinite(row.roe) && row.roe !== 0 ? row.roe : 1;
  const local =
    amount != null && Number.isFinite(amount)
      ? clampLocalAmount(amount * roeVal)
      : null;
  return { amount, local_amount: local };
}

function computePaymentHeaderFromDetails(
  details: DetailRow[],
  headerRoe: number | null | undefined,
): { amount: number | null; local_amount: number | null } {
  const netLocal = details.reduce((s, d) => {
    const local =
      d.local_amount != null && Number.isFinite(d.local_amount)
        ? d.local_amount
        : 0;
    return s + paymentPartyHeaderNetSign(d.dr_cr, false) * local;
  }, 0);
  const local_amount = clampLocalAmount(netLocal);
  const amount =
    local_amount != null &&
    Number.isFinite(local_amount) &&
    headerRoe != null &&
    Number.isFinite(headerRoe) &&
    headerRoe !== 0
      ? clampAmount(local_amount / headerRoe)
      : null;
  return { amount, local_amount };
}

function normalizeObjSno(value: unknown): string {
  return String(value ?? "").trim();
}

function allocationDocumentKey(documentNo: unknown, objSno: unknown): string {
  return `${String(documentNo ?? "").trim()}|${normalizeObjSno(objSno)}`;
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
    supplier_invoice_roe?: string | number;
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

/** Map API/stored party Dr/Cr. When prefilling reversal create from a source payment, flip Dr↔Cr. */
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

const getDefaultDetailRow = (
  localCurrency: string,
  isReversalFlow = false,
): DetailRow => ({
  subledger_id: null,
  account_code: "",
  customer_code: "",
  customer_display: "",
  narration: "",
  currency: localCurrency,
  roe: 1,
  amount: null,
  local_amount: null,
  dr_cr: isReversalFlow ? "Cr" : "Dr",
});

const getDefaultAdjustmentRow = (localCurrency: string): AdjustmentRow => ({
  location: "",
  type: "",
  account_code: "",
  subledger: "",
  subledger_display: "",
  daybook_id: "",
  document_no: "",
  doc_date: null,
  currency: localCurrency,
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

/** YYYY-MM-DD for payment API payloads (local calendar day) */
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

type PaymentAdjustmentRowViewProps = {
  idx: number;
  location: string;
  daybookId: string;
  type: string;
  subledgerLabel: string;
  documentNo: string;
  docDate: Date | null;
  currency: string;
  adjCurrAmount: number | null;
  adjLocalAmount: number | null;
  drCr: string;
  daybookOptions: { value: string; label: string }[];
  currencyOptions: { value: string; label: string }[];
  currencyAmountDecimalScale: number;
  localAmountDecimalScale: number;
  isReadOnly: boolean;
  isReversal: boolean;
  canRemove: boolean;
  adjustmentFieldStyles: typeof reversalNonEditableStyles;
  editableAmountStyles: typeof fieldStyles | typeof reversalNonEditableStyles;
  onAdjCurrChange: (idx: number, value: string | number) => void;
  onRemove: (idx: number) => void;
  onAdd: () => void;
  onDocumentNoClick: (documentNo: string) => void;
};

/** Memoized so editing one of ~100 rows does not rebuild every adjustment input. */
const PaymentAdjustmentRowView = memo(function PaymentAdjustmentRowView({
  idx,
  location,
  daybookId,
  type,
  subledgerLabel,
  documentNo,
  docDate,
  currency,
  adjCurrAmount,
  adjLocalAmount,
  drCr,
  daybookOptions,
  currencyOptions,
  currencyAmountDecimalScale,
  localAmountDecimalScale,
  isReadOnly,
  isReversal,
  canRemove,
  adjustmentFieldStyles,
  editableAmountStyles,
  onAdjCurrChange,
  onRemove,
  onAdd,
  onDocumentNoClick,
}: PaymentAdjustmentRowViewProps) {
  const docNoTrimmed = documentNo.trim();
  // Local draft while focused — avoids rewriting the full adjustments array per keystroke.
  const [draftCurr, setDraftCurr] = useState<number | null | undefined>(
    undefined,
  );
  const isEditingCurr = draftCurr !== undefined;

  return (
    <Grid w="100%" gutter="sm" mt="sm">
      <Grid.Col span={0.9}>
        <TextInput
          placeholder="Location"
          readOnly
          value={location}
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={1.4}>
        <Dropdown
          placeholder="Daybook"
          data={daybookOptions}
          value={daybookId || null}
          disabled={false}
          readOnly
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={0.8}>
        <TextInput
          placeholder="Type"
          readOnly
          value={type}
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={1.4}>
        <TextInput
          placeholder="Account Name"
          readOnly
          value={subledgerLabel}
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={1.4}>
        <TextInput
          placeholder="Document no"
          readOnly
          value={documentNo}
          title={docNoTrimmed ? "Open document" : undefined}
          onClick={() => {
            if (docNoTrimmed) onDocumentNoClick(docNoTrimmed);
          }}
          styles={
            docNoTrimmed
              ? clickableAdjustmentDocumentNoStyles
              : adjustmentFieldStyles
          }
        />
      </Grid.Col>
      <Grid.Col span={1.3}>
        <SingleDateInput
          placeholder="Document date"
          value={normalizeDate(docDate)}
          onChange={() => {}}
          disabled
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={0.8}>
        <Dropdown
          placeholder="Currency"
          data={currencyOptions}
          value={currency || null}
          disabled={false}
          readOnly
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={0.9}>
        <NumberInput
          placeholder="Adj Curr Amount"
          min={0}
          hideControls
          value={
            isEditingCurr ? (draftCurr ?? undefined) : (adjCurrAmount ?? undefined)
          }
          onFocus={() => setDraftCurr(adjCurrAmount)}
          onChange={(v) => {
            const next =
              clampAmount(typeof v === "string" ? parseFloat(v) : v) ?? null;
            setDraftCurr(next);
          }}
          onBlur={() => {
            if (draftCurr !== undefined) {
              onAdjCurrChange(idx, draftCurr ?? "");
            }
            setDraftCurr(undefined);
          }}
          decimalScale={currencyAmountDecimalScale}
          max={AMOUNT_MAX}
          styles={editableAmountStyles}
          disabled={isReadOnly || isReversal}
        />
      </Grid.Col>
      <Grid.Col span={1}>
        <NumberInput
          placeholder="Adj local amount"
          min={0}
          hideControls
          readOnly
          value={adjLocalAmount ?? undefined}
          decimalScale={localAmountDecimalScale}
          {...getAmountNumberInputFormatProps()}
          max={AMOUNT_MAX}
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={0.7}>
        <TextInput
          placeholder="Dr/Cr"
          readOnly
          value={drCr}
          styles={adjustmentFieldStyles}
        />
      </Grid.Col>
      <Grid.Col span={1.4}>
        <Group gap={4} wrap="nowrap">
          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={onAdd}
            title="Add row"
            disabled={isReadOnly || isReversal}
          >
            <IconPlus size={18} />
          </Button>
          <Button
            type="button"
            variant="subtle"
            size="sm"
            color="red"
            onClick={() => onRemove(idx)}
            disabled={isReadOnly || !canRemove}
            title="Remove row"
          >
            <IconTrash size={18} />
          </Button>
        </Group>
      </Grid.Col>
    </Grid>
  );
});

type PaymentCreateProps = {
  titleOverride?: string;
  backPath?: string;
  isReversal?: boolean;
};

export default function PaymentCreate({
  titleOverride = "Create Payment",
  backPath = "/payment",
  isReversal: _isReversal = false,
}: PaymentCreateProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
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
  const dateFormat = useDateFormat();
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
  } | null>(null);
  const [paymentPreviewOpen, setPaymentPreviewOpen] = useState(false);
  const [paymentPdfBlob, setPaymentPdfBlob] = useState<string | null>(null);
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
      currency: localCurrency,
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
      details: [getDefaultDetailRow(localCurrency, _isReversal)],
      adjustments: [getDefaultAdjustmentRow(localCurrency)],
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

  // Header daybook: PMT for create payment, PMTREV for create payment reverse (same as Receipt RPT + RPTREV)
  const { data: daybookDataPMT = [] } = useQuery({
    queryKey: ["daybook", "PMT"],
    queryFn: fetchDaybookPMT,
    staleTime: Infinity,
  });

  const { data: daybookDataPMTREV = [] } = useQuery({
    queryKey: ["daybook", "PMTREV"],
    queryFn: fetchDaybookPMTREV,
    staleTime: Infinity,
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
    if (!localCurrency || form.values.currency) return;
    form.setFieldValue("currency", localCurrency);
  }, [localCurrency]);

  const paymentFromState = location.state as PaymentListItem | null | undefined;
  const loadedFromListState = paymentFromState?.id != null;
  const pathname = location.pathname;

  useEffect(() => {
    setAuditPatch(null);
  }, [location.key]);

  const isReversalEditOrView =
    _isReversal &&
    (pathname.includes("/reversal/edit") ||
      pathname.includes("/reversal/view"));
  const isReversalCreate = _isReversal && pathname.includes("/reversal/create");

  const financeReturnTo =
    (location.state as { returnTo?: string } | null)?.returnTo?.trim() ?? "";
  const paymentResolvedBackPath =
    isReversalCreate && !financeReturnTo
      ? "/payment"
      : financeReturnTo || backPath;
  const handlePaymentBack = () => {
    navigateFinanceReturn(navigate, location.state, paymentResolvedBackPath);
  };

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
    const amountVal = clampAmount(parseNum(paymentFromState.amount));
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
              account_code: String(pAny.account_code ?? "").trim(),
              customer_code: String(
                pAny.subledger_code ?? pAny.account_code ?? "",
              ).trim(),
              customer_display: String(
                pAny.subledger_name ?? pAny.subledger ?? "",
              ).trim(),
              narration: String(pAny.narration ?? "").trim(),
              currency: (pAny.currency_code ?? localCurrency).toString().trim(),
              roe: parseNum(pAny.roe) ?? 1,
              amount: clampAmount(parseNum(pAny.amount)),
              local_amount: toLocalAmount(pAny.local_amount),
              dr_cr: mapPaymentPartyDrCr(pAny.dr_cr, isReversalCreate),
            };
          })
        : [getDefaultDetailRow(localCurrency, _isReversal)];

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
              supplier_invoice_roe?: string | number;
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
            const roeFromApi =
              aAny.supplier_invoice_roe ?? aAny.invoice_roe ?? aAny.roe;
            const typeVal = String(aAny.type ?? aAny.type_name ?? "").trim();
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
              type: typeVal,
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
              currency: (aAny.currency_code ?? localCurrency).toString().trim(),
              roe: parseAllocationDocumentRoe(roeFromApi),
              adj_curr_amount: clampAmount(parseNum(aAny.adj_curr_amount)),
              adj_local_amount: toLocalAmount(aAny.adj_local_amount),
              dr_cr: allocationDrCr,
            };
          })
        : [getDefaultAdjustmentRow(localCurrency)];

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
      currency: (paymentFromState.currency_code ?? localCurrency)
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
    if (detailsForForm.length > 0)
      form.setFieldValue("details", detailsForForm);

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
        // Original payment no for API `payment_no`; keep when save/post response omits it.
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
      });
    }

    // Populate supporting documents for edit/view only — reversal create starts empty
    if (!isReversalCreate) {
      const rawDocs = (paymentFromState as any)?.documents;
      if (Array.isArray(rawDocs) && rawDocs.length > 0) {
        const mapped = rawDocs.map((doc: any) => ({
          name: (doc.document_name ?? doc.file_name ?? "").toString(),
          file: null as File | null,
          document_url: doc.document_url ?? doc.document ?? "",
          document_id: doc.id ?? undefined,
          original_document_name: (
            doc.document_name ??
            doc.file_name ??
            ""
          ).toString(),
        }));
        form.setFieldValue("supporting_documents", mapped);
      }
    } else {
      form.setFieldValue("supporting_documents", []);
    }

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

  // Create only: auto-fetch ROE when currency is set. Edit/view/reversal-from-list use list row ROE;
  // exchange rate master is called only when the user changes currency (dropdown onChange).
  useEffect(() => {
    const curr = form.values.currency?.trim();
    if (!curr || !localCurrency || loadedFromListState) return;
    syncRoeForCurrencyChange(curr, (roe) => form.setFieldValue("roe", roe));
  }, [
    form.values.currency,
    localCurrency,
    loadedFromListState,
    syncRoeForCurrencyChange,
  ]);

  // Payment: header local = Σ(Dr local) − Σ(Cr local); header amount = header local / header ROE.
  // Reversal keeps the source payment header as loaded — do not recompute.
  const partyLocalAmountsSnapshot = form.values.details
    .map((d) => `${d.dr_cr}|${d.local_amount ?? ""}`)
    .join(";");
  const headerRoeKey = `${form.values.roe ?? ""}`;
  const prevPartyLocalRef = useRef(partyLocalAmountsSnapshot);
  const prevHeaderRoeRef = useRef(headerRoeKey);
  /** When adjustments batch-update header, skip the follow-up header effect. */
  const skipHeaderSyncFromPartyRef = useRef(false);

  useEffect(() => {
    const partyLocalChanged =
      prevPartyLocalRef.current !== partyLocalAmountsSnapshot;
    const headerRoeChanged = prevHeaderRoeRef.current !== headerRoeKey;

    if (skipHeaderSyncFromPartyRef.current) {
      skipHeaderSyncFromPartyRef.current = false;
      prevPartyLocalRef.current = partyLocalAmountsSnapshot;
      prevHeaderRoeRef.current = headerRoeKey;
      return;
    }

    // Reversal keeps the reversed payment header; backend handles Dr/Cr.
    if (_isReversal) {
      prevPartyLocalRef.current = partyLocalAmountsSnapshot;
      prevHeaderRoeRef.current = headerRoeKey;
      return;
    }

    const details = form.values.details ?? [];
    let headerLocal = form.values.local_amount;

    if (partyLocalChanged) {
      const netLocal = details.reduce((s, d) => {
        const local =
          d.local_amount != null && Number.isFinite(d.local_amount)
            ? d.local_amount
            : 0;
        return s + paymentPartyHeaderNetSign(d.dr_cr, false) * local;
      }, 0);
      headerLocal = clampLocalAmount(netLocal);
      if (form.values.local_amount !== headerLocal) {
        form.setFieldValue("local_amount", headerLocal);
      }
    }

    if (partyLocalChanged || headerRoeChanged) {
      const roeVal = form.values.roe;
      const headerAmount =
        headerLocal != null &&
        Number.isFinite(headerLocal) &&
        roeVal != null &&
        Number.isFinite(roeVal) &&
        roeVal !== 0
          ? clampAmount(headerLocal / roeVal)
          : null;
      if (form.values.amount !== headerAmount) {
        form.setFieldValue("amount", headerAmount);
      }
    }

    prevPartyLocalRef.current = partyLocalAmountsSnapshot;
    prevHeaderRoeRef.current = headerRoeKey;
  }, [partyLocalAmountsSnapshot, headerRoeKey, _isReversal]);

  /** Skip one amount→local recalculation after allocation sync (adj curr is the source). */
  const skipPartyLocalFromAmountRef = useRef(false);

  const getMatchingAllocations = (
    row: DetailRow,
    adjustments: AdjustmentRow[],
  ) => getMatchingAllocationsForParty(row, adjustments);

  /**
   * One setValues for adjustments + affected party + header.
   * Avoids N× setFieldValue re-renders when editing/deleting among many rows.
   */
  const commitAdjustmentsAndSyncParty = (
    nextAdjustments: AdjustmentRow[],
    affectedAdjustment: AdjustmentRow | null | undefined,
    options?: { clearPartyIfEmpty?: boolean; adjustmentsAlreadySet?: boolean },
  ) => {
    if (_isReversal) {
      if (!options?.adjustmentsAlreadySet) {
        form.setFieldValue("adjustments", nextAdjustments);
      }
      return;
    }

    const details = form.values.details ?? [];
    let nextDetails = details;
    const partyIdx =
      affectedAdjustment != null
        ? findDetailIndexForAdjustment(details, affectedAdjustment)
        : -1;

    if (partyIdx >= 0) {
      const row = details[partyIdx];
      const matching = getMatchingAllocations(row, nextAdjustments);
      if (matching.length > 0 || options?.clearPartyIfEmpty) {
        const synced = computePartyAmountLocalFromAllocations(row, matching);
        if (
          row.amount !== synced.amount ||
          row.local_amount !== synced.local_amount
        ) {
          nextDetails = details.map((d, i) =>
            i === partyIdx
              ? {
                  ...d,
                  amount: synced.amount,
                  local_amount: synced.local_amount,
                }
              : d,
          );
        }
      }
    }

    const header =
      nextDetails !== details
        ? computePaymentHeaderFromDetails(nextDetails, form.values.roe)
        : null;

    if (nextDetails !== details) {
      skipPartyLocalFromAmountRef.current = true;
    }
    if (header) {
      skipHeaderSyncFromPartyRef.current = true;
      if (options?.adjustmentsAlreadySet) {
        form.setValues({
          details: nextDetails,
          amount: header.amount,
          local_amount: header.local_amount,
        });
      } else {
        form.setValues({
          adjustments: nextAdjustments,
          details: nextDetails,
          amount: header.amount,
          local_amount: header.local_amount,
        });
      }
      prevPartyLocalRef.current = nextDetails
        .map((d) => `${d.dr_cr}|${d.local_amount ?? ""}`)
        .join(";");
      prevHeaderRoeRef.current = `${form.values.roe ?? ""}`;
    } else if (!options?.adjustmentsAlreadySet) {
      form.setFieldValue("adjustments", nextAdjustments);
    }
  };


  const applyAdjLocalToPartyDetail = (
    idx: number,
    row: DetailRow,
    allocationRows: AdjustmentRow[],
  ) => {
    if (allocationRows.length === 0) return;
    const synced = computePartyAmountLocalFromAllocations(row, allocationRows);
    skipPartyLocalFromAmountRef.current = true;
    if (form.values.details[idx].amount !== synced.amount) {
      form.setFieldValue(`details.${idx}.amount`, synced.amount);
    }
    if (form.values.details[idx].local_amount !== synced.local_amount) {
      form.setFieldValue(`details.${idx}.local_amount`, synced.local_amount);
    }
  };

  /** Sync party details from allocation totals: party amount = net adj curr (Cr − Dr); party local = amount × party ROE. */
  const syncPartyDetailsFromAllocations = (
    adjustmentsToUse?: AdjustmentRow[],
    options?: { detailIndex?: number; allocationsForDetail?: AdjustmentRow[] },
  ) => {
    // Reversal keeps the reversed payment amounts; do not recompute from allocations.
    if (_isReversal) return;
    const adjustments = adjustmentsToUse ?? form.values.adjustments ?? [];
    form.values.details.forEach((row, idx) => {
      const matchingAllocations = getMatchingAllocations(row, adjustments);
      if (matchingAllocations.length > 0) {
        applyAdjLocalToPartyDetail(idx, row, matchingAllocations);
        return;
      }
      if (
        options?.detailIndex === idx &&
        (options.allocationsForDetail?.length ?? 0) > 0
      ) {
        applyAdjLocalToPartyDetail(
          idx,
          row,
          options.allocationsForDetail ?? [],
        );
      }
    });
  };

  const detailsSnapshotForLocal = form.values.details
    .map(
      (r) =>
        `${r.customer_code}|${r.customer_display}|${r.currency}|${r.amount}|${r.roe}`,
    )
    .join(";");
  useEffect(() => {
    if (skipPartyLocalFromAmountRef.current) {
      skipPartyLocalFromAmountRef.current = false;
      return;
    }
    // Reversal keeps the reversed party amounts; do not derive them from allocations.
    if (_isReversal) return;
    form.values.details.forEach((row, idx) => {
      const roeVal =
        row.roe != null && Number.isFinite(row.roe) && row.roe !== 0
          ? row.roe
          : 1;
      const amt = row.amount;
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
    setLoadedDetails(null);
    form.insertListItem(
      "details",
      getDefaultDetailRow(localCurrency, _isReversal),
    );
  };

  const removeDetailRow = (idx: number) => {
    if (form.values.details.length <= 1) return;
    setLoadedDetails(null);
    form.removeListItem("details", idx);
  };

  const adjustmentsRef = useRef(form.values.adjustments);
  adjustmentsRef.current = form.values.adjustments;
  const commitAdjustmentsRef = useRef(commitAdjustmentsAndSyncParty);
  commitAdjustmentsRef.current = commitAdjustmentsAndSyncParty;

  const addAdjustmentRow = useCallback(() => {
    form.insertListItem("adjustments", getDefaultAdjustmentRow(localCurrency));
  }, [form, localCurrency]);

  const removeAdjustmentRow = useCallback(
    (idx: number) => {
      const current = adjustmentsRef.current;
      if (current.length <= 1) return;
      const removed = current[idx];
      const nextAdjustments = current.filter((_, i) => i !== idx);
      const adjustmentsToSet =
        nextAdjustments.length > 0
          ? nextAdjustments
          : [getDefaultAdjustmentRow(localCurrency)];
      startTransition(() => {
        commitAdjustmentsRef.current(adjustmentsToSet, removed, {
          clearPartyIfEmpty: true,
        });
      });
    },
    [localCurrency],
  );

  const handleAdjCurrAmountChange = useCallback(
    (idx: number, v: string | number) => {
      const newCurr =
        clampAmount(typeof v === "string" ? parseFloat(String(v)) : v) ?? null;
      const current = adjustmentsRef.current;
      const adjustment = current[idx];
      if (!adjustment) return;
      if (
        (clampAmount(adjustment.adj_curr_amount) ?? null) === newCurr &&
        adjustment.adj_local_amount != null
      ) {
        return;
      }
      const documentRoe = resolveAdjustmentDocumentRoe(
        adjustment,
        allocationRoeByDocumentRef.current,
      );
      const newLocal = calcAdjLocalFromCurr(newCurr, documentRoe);
      const effectiveAdjustments = current.map((a, i) =>
        i === idx
          ? {
              ...a,
              roe: documentRoe ?? a.roe,
              adj_curr_amount: newCurr,
              adj_local_amount: newLocal,
            }
          : a,
      );
      // Called on blur from the row draft — one batched commit is enough.
      startTransition(() => {
        commitAdjustmentsRef.current(
          effectiveAdjustments,
          effectiveAdjustments[idx] ?? adjustment,
        );
      });
    },
    [],
  );

  const handleAdjustmentDocumentNoClick = useCallback(
    (documentNo: string) => {
      void onDocumentNoClick(documentNo);
    },
    [onDocumentNoClick],
  );

  const openInvoiceModal = (detailRowIndex: number) => {
    const row = form.values.details[detailRowIndex];
    const accountCode = (row?.account_code ?? "").toString().trim();
    const subledgerCode = (row?.customer_code ?? "").toString().trim();
    if (!accountCode || !subledgerCode) return;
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

    const docIdRaw = inv.doc_id;
    const docId = docIdRaw != null ? Number(docIdRaw) : NaN;
    if (!Number.isFinite(docId) || docId <= 0) {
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
        currency: (inv.currency_code ?? localCurrency).toString().trim(),
        roe: invRoe,
        adj_curr_amount: clampAmount(totalNum),
        adj_local_amount:
          localTotalNum != null
            ? toLocalAmount(localTotalNum)
            : totalNum != null && invRoe != null
              ? clampLocalAmount(totalNum * invRoe)
              : toLocalAmount(totalNum),
        invoice_id: inv.id != null ? Number(inv.id) : null,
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
      nextAdjustments.push(getDefaultAdjustmentRow(localCurrency));
    }
    seedAllocationRoeMap(
      allocationRoeByDocumentRef.current,
      sorted.map((listIdx) => selectedList[listIdx]),
    );
    form.setFieldValue("adjustments", nextAdjustments);
    const partyAllocations = nextAdjustments.filter((a) => isSameParty(a));
    syncPartyDetailsFromAllocations(nextAdjustments, {
      detailIndex: invoiceModalDetailRowIndex,
      allocationsForDetail:
        partyAllocations.length > 0 ? partyAllocations : newRows,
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
      amount: clampAmount(values.amount) ?? 0,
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
        amount: clampAmount(d.amount) ?? 0,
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
        adj_curr_amount: clampAmount(a.adj_curr_amount) ?? 0,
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
      amount: clampAmount(values.amount) ?? 0,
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
        amount: clampAmount(d.amount) ?? 0,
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
        adj_curr_amount: clampAmount(a.adj_curr_amount) ?? 0,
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
   * Builds a multipart/form-data body for payment API calls.
   * Fields:
   *   payment           – JSON-stringified payload
   *   document_names[i] – display name for document i
   *   document[i]       – File object for document i
   *   document_id[i]    – server-side ID of an existing document (when replacing)
   */
  const buildPaymentFormData = (payload: object): FormData => {
    const fd = new FormData();
    fd.append("payment", JSON.stringify(payload));
    let fileIndex = 0;
    form.values.supporting_documents.forEach((doc) => {
      if (doc.file) {
        if (doc.name) fd.append(`document_names[${fileIndex}]`, doc.name);
        fd.append(`document[${fileIndex}]`, doc.file);
        if (doc.document_id != null)
          fd.append(`document_id[${fileIndex}]`, String(doc.document_id));
        fileIndex++;
      }
    });
    return fd;
  };

  /**
   * Builds a multipart/form-data body for reverse-payment API calls.
   * Fields:
   *   reverse_payment   – JSON-stringified payload
   *   document_names[i] – display name for document i
   *   document[i]       – File object for document i
   *   document_id[i]    – server-side ID of an existing document (when replacing)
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
        console.error("Failed to update posted payment", e);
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
    // Exact 2dp money totals (sums already clamp line + total).
    const partyAmountTotal =
      clampAmount(
        (values.details ?? []).reduce(
          (sum, d) => sum + (clampAmount(d.amount) ?? 0),
          0,
        ),
      ) ?? 0;
    const adjCurrTotal = sumPaymentAllocationNetCurr(values.adjustments ?? []);
    // Match currency Amount (not local): invoice ROE and payment ROE can differ.
    // Reversal skips this — the same payment is reversed and Dr/Cr is handled by the backend.
    const difference = clampAmount(adjCurrTotal - partyAmountTotal) ?? 0;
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
    // Important: allow saving "open payment" (no adjustments),
    // same as Receipt. So we DO NOT restrict party totals when allocations are empty.
    // Also, unlike the earlier logic, we don't block when partyAmountTotal > adjCurrTotal.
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
          payload.is_agent = false;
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
          payload.is_agent = false;
          const fd = buildReversalFormData(payload);
          const raw = (await apiCallProtected.post(
            URL.reversePayment,
            fd,
            FORM_DATA_HEADERS,
          )) as any;
          const data = (raw as any)?.data?.data ?? (raw as any)?.data ?? raw;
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
      payload.is_agent = false;
      if (isUpdate) {
        const fd = buildPaymentFormData(payload);
        const raw = (await apiCallProtected.put(
          `${URL.payment}${saveResponse!.id}/`,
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
          });
          setAuditPatch((prev) => appendEditPageAuditPatch(prev, res));
          // Refresh documents from response
          if (Array.isArray(res.documents) && res.documents.length > 0) {
            form.setFieldValue(
              "supporting_documents",
              res.documents.map((doc: any) => ({
                name: (doc.document_name ?? doc.file_name ?? "").toString(),
                file: null,
                document_url: doc.document_url ?? doc.document ?? "",
                document_id: doc.id ?? undefined,
                original_document_name: (
                  doc.document_name ??
                  doc.file_name ??
                  ""
                ).toString(),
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
          // Refresh documents from response
          if (Array.isArray(data.documents) && data.documents.length > 0) {
            form.setFieldValue(
              "supporting_documents",
              data.documents.map((doc: any) => ({
                name: (doc.document_name ?? doc.file_name ?? "").toString(),
                file: null,
                document_url: doc.document_url ?? doc.document ?? "",
                document_id: doc.id ?? undefined,
                original_document_name: (
                  doc.document_name ??
                  doc.file_name ??
                  ""
                ).toString(),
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
        payload.is_agent = false;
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
      payload.is_agent = false;
      const fd = buildPaymentFormData(payload);
      const raw = (await apiCallProtected.put(
        `${URL.payment}${saveResponse!.id}/`,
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
        }));
        setAuditPatch((prev) => appendEditPageAuditPatch(prev, res));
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

  const handlePaymentPreview = async () => {
    const paymentId = saveResponse?.id;
    if (!paymentId) {
      ToastNotification({
        type: "error",
        message: "Save the payment first before previewing.",
      });
      return;
    }
    setPaymentPreviewOpen(true);
    setPaymentPdfBlob(null);
    try {
      const token = useAuthStore.getState().accessToken;
      const response = await fetch(
        `${URL.base}${URL.payment}${paymentId}/pdf/`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      if (!(blob instanceof Blob) || blob.size === 0) {
        throw new Error("Empty PDF response");
      }
      setPaymentPdfBlob(window.URL.createObjectURL(blob));
    } catch (err) {
      console.error("Payment PDF preview error:", err);
      ToastNotification({
        type: "error",
        message: "Failed to load payment PDF preview.",
      });
      setPaymentPreviewOpen(false);
    }
  };

  const handleClosePaymentPreview = () => {
    setPaymentPreviewOpen(false);
    if (paymentPdfBlob) {
      window.URL.revokeObjectURL(paymentPdfBlob);
    }
    setPaymentPdfBlob(null);
  };

  const handleDownloadPaymentPdf = () => {
    if (!paymentPdfBlob) return;
    const link = document.createElement("a");
    link.href = paymentPdfBlob;
    link.download = `Payment-${saveResponse?.payment_no || saveResponse?.document_no || saveResponse?.id || "draft"}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);

  // Csv download: the backend /csv/ endpoint returns the payment laid out like
  // the PDF as an Excel workbook (.xlsx), same as the trial balance export.
  const handleDownloadPaymentCsv = async () => {
    const docId = saveResponse?.id;
    if (docId == null || docId === "") {
      ToastNotification({
        type: "error",
        message: "Save the payment first before downloading.",
      });
      return;
    }
    try {
      const token = useAuthStore.getState().accessToken;
      const response = await fetch(`${URL.base}${URL.payment}${docId}/csv/`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      if (!(blob instanceof Blob) || blob.size === 0) {
        throw new Error("Empty CSV response");
      }
      //const contentType = response.headers.get("Content-Type") || "";
      //const extension = contentType.includes("spreadsheetml") ? "xlsx" : "csv";
      const extension = "csv";
      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const docNo = saveResponse?.payment_no || saveResponse?.document_no || docId;
      const fileName =
        match?.[1] || `payment_${String(docNo).replace(/\//g, "_")}.${extension}`;
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error("Payment CSV download error:", err);
      ToastNotification({
        type: "error",
        message: "Failed to download payment CSV.",
      });
    }
  };

  const statusUpper = String(saveResponse?.status ?? "").toUpperCase();
  const reversalStatusUpper = String(
    reversePaymentSaveResponse?.status ?? "",
  ).toUpperCase();
  const isViewRoute = pathname.includes("/view");
  // Posted edit: Cheque Cleared Date and a blank UTR can still be updated (PATCH).
  const isPostedChequeClearanceEdit =
    !_isReversal &&
    !isViewRoute &&
    pathname.includes("/edit") &&
    statusUpper === "POSTED";
  const isReadOnly =
    isViewRoute ||
    (!_isReversal && statusUpper === "POSTED") ||
    (_isReversal && reversalStatusUpper === "POSTED");
  const canAttachDocumentsAfterPost =
    !_isReversal &&
    !isViewRoute &&
    pathname.includes("/edit") &&
    statusUpper === "POSTED" &&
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
  // Party details: same read-only styling rule as Receipt (isReadOnly || reversalFormDisabled)
  const partyFieldStyles =
    isReadOnly || reversalFormDisabled
      ? useNonEditableStyleOnly
        ? reversalNonEditableStyles
        : readOnlyFieldStyles
      : fieldStyles;
  const adjustmentFieldStyles = reversalNonEditableStyles;
  // On reversal page, header daybook and date are editable; all other fields disabled (same as Receipt).
  const isHeaderDaybookEditable = _isReversal && !isReadOnly;
  const headerDaybookStyles = isHeaderDaybookEditable
    ? fieldStyles
    : useNonEditableStyleOnly
      ? reversalNonEditableStyles
      : inputStyles;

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
        : pathname.includes("/payment/view")
          ? "View Payment"
          : pathname.includes("/payment/edit")
            ? "Edit Payment"
            : pathname.includes("/payment/create")
              ? "Create Payment"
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
              <Menu
                withinPortal
                position="bottom-end"
                shadow="sm"
                radius="md"
                onClose={() => setDownloadMenuOpen(false)}
              >
                <Menu.Target>
                  <ActionIcon variant="light" color="#105476" size="lg">
                    <IconDotsVertical size={18} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {saveResponse?.id && !_isReversal && (
                    <>
                      {/* Mantine 7 has no Menu.Sub, so the submenu opens inline under the item. */}
                      <Menu.Item
                        leftSection={<IconDownload size={16} />}
                        rightSection={
                          downloadMenuOpen ? (
                            <IconChevronDown size={14} />
                          ) : (
                            <IconChevronRight size={14} />
                          )
                        }
                        closeMenuOnClick={false}
                        onClick={() => setDownloadMenuOpen((open) => !open)}
                      >
                        Download Payment
                      </Menu.Item>
                      {downloadMenuOpen && (
                        <>
                          <Menu.Item
                            pl={36}
                            leftSection={<IconFileTypePdf size={16} />}
                            onClick={handlePaymentPreview}
                          >
                            Pdf
                          </Menu.Item>
                          <Menu.Item
                            pl={36}
                            leftSection={<IconFileSpreadsheet size={16} />}
                            onClick={() => void handleDownloadPaymentCsv()}
                          >
                            Csv
                          </Menu.Item>
                        </>
                      )}
                    </>
                  )}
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
                                (paymentFromState as { payment_no?: string })
                                  ?.payment_no ??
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
              onClick={() => handlePaymentBack()}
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
                  form.setFieldValue("currency", v ?? "");
                  form.clearFieldError("roe");
                  if (v) {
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
                onChange={(v) =>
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
                  )
                }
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
                onChange={(v) =>
                  form.setFieldValue(
                    "amount",
                    clampAmount(typeof v === "string" ? parseFloat(v) : v) ??
                      null,
                  )
                }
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
                                localCurrency,
                              );
                              form.setFieldValue(`details.${idx}.roe`, 1);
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
                              form.setFieldValue(
                                `details.${idx}.currency`,
                                v ?? "",
                              );
                              form.clearFieldError(`details.${idx}.roe`);
                              if (v) {
                                syncRoeForCurrencyChange(v, (roe) =>
                                  form.setFieldValue(`details.${idx}.roe`, roe),
                                );
                              }
                            }}
                            searchable
                            withAsterisk
                            error={form.errors.currency}
                            styles={headerFieldStyles}
                            disabled={
                              useNonEditableStyleOnly
                                ? false
                                : headerOtherDisabled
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
                              const newAmount =
                                clampAmount(
                                  typeof v === "string" ? parseFloat(v) : v,
                                ) ?? null;
                              // User Amount edit must recalc Local Amount even after allocation sync.
                              skipPartyLocalFromAmountRef.current = false;
                              form.setFieldValue(
                                `details.${idx}.amount`,
                                newAmount,
                              );
                              const roeVal = form.values.details[idx]?.roe ?? 1;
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
                                !form.values.details[idx].account_code ||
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

                  {form.values.adjustments.map((adjustment, idx) => (
                    <PaymentAdjustmentRowView
                      key={
                        allocationDocumentKey(
                          adjustment.document_no,
                          adjustment.obj_sno,
                        ) !== "|"
                          ? allocationDocumentKey(
                              adjustment.document_no,
                              adjustment.obj_sno,
                            )
                          : `adj-${idx}`
                      }
                      idx={idx}
                      location={adjustment.location ?? ""}
                      daybookId={adjustment.daybook_id ?? ""}
                      type={adjustment.type ?? ""}
                      subledgerLabel={
                        adjustment.subledger_display ||
                        adjustment.subledger ||
                        ""
                      }
                      documentNo={adjustment.document_no ?? ""}
                      docDate={adjustment.doc_date}
                      currency={adjustment.currency ?? ""}
                      adjCurrAmount={adjustment.adj_curr_amount}
                      adjLocalAmount={adjustment.adj_local_amount}
                      drCr={resolveAllocationDrCr(adjustment) ?? ""}
                      daybookOptions={daybookAdjustmentOptions}
                      currencyOptions={currencyOptions}
                      currencyAmountDecimalScale={currencyAmountDecimalScale}
                      localAmountDecimalScale={localAmountDecimalScale}
                      isReadOnly={isReadOnly}
                      isReversal={_isReversal}
                      canRemove={form.values.adjustments.length > 1}
                      adjustmentFieldStyles={adjustmentFieldStyles}
                      editableAmountStyles={
                        isReadOnly || _isReversal
                          ? adjustmentFieldStyles
                          : fieldStyles
                      }
                      onAdjCurrChange={handleAdjCurrAmountChange}
                      onRemove={removeAdjustmentRow}
                      onAdd={addAdjustmentRow}
                      onDocumentNoClick={handleAdjustmentDocumentNoClick}
                    />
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
            emptyListMessage="No documents found for this account."
            size="xl"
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
              </Table.Tr>
            }
            renderCells={(inv) => (
              <>
                <Table.Td>
                  {String(inv.day_book_document_type ?? inv.day_book_type ?? "")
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
                  {String(
                    inv.day_book_document_type ?? inv.day_book_type ?? "—",
                  )}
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
                              document_id: undefined,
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
            <Button
              variant="outline"
              color="#105476"
              onClick={() => handlePaymentBack()}
            >
              Cancel
            </Button>
            {(!isReadOnly || isPostedChequeClearanceEdit) && (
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

      <Modal
        opened={paymentPreviewOpen}
        onClose={handleClosePaymentPreview}
        title={`Payment - ${saveResponse?.payment_no || saveResponse?.document_no || saveResponse?.id || ""}`}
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
          {paymentPdfBlob ? (
            <>
              <iframe
                src={paymentPdfBlob}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title="Payment PDF Preview"
              />
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  onClick={handleClosePaymentPreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  onClick={handleDownloadPaymentPdf}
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
                <Text c="dimmed">Loading payment PDF preview...</Text>
              </Stack>
            </Center>
          )}
        </Stack>
      </Modal>
    </Box>
  );
}

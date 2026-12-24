import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ActionIcon,
  Box,
  Button,
  Badge,
  Card,
  Center,
  Flex,
  Grid,
  Group,
  Loader,
  Menu,
  Modal,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import {
  IconChevronDown,
  IconChevronRight,
  IconDotsVertical,
  IconDownload,
  IconFileSpreadsheet,
  IconFileTypePdf,
  IconSearch,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useNavigate, useLocation } from "react-router-dom";
import EditPageHeadingRow from "../../../components/EditPageHeadingRow";
import { mergeEditPageAuditSources, appendEditPageAuditPatch } from "../../../utils/editPageAuditInfo";
import { URL } from "../../../api/serverUrls";
import { apiCallProtected } from "../../../api/axios";
import { API_HEADER } from "../../../store/storeKeys";
import { postAPICall } from "../../../service/postApiCall";
import { putAPICall } from "../../../service/putApiCall";
import {
  SearchableSelect,
  SingleDateInput,
  ToastNotification,
} from "../../../components";
import FormTextInput from "../../../components/FormTextInput";
import OutstandingDocumentsSelectModal from "../../../components/OutstandingDocumentsSelectModal";
import { ROE_DECIMAL_PLACES } from "../../../utils/exchangeRateRoe";
import {
  bindMoneyWholeNumberMode,
  formatMoneyAmount,
  formatMoneyAmountBound,
  formatMoneyAmountForUi,
  isVietnamBranchFromUser,
} from "../../../utils/nonDecimalMoneyAmount";
import useAuthStore from "../../../store/authStore";
import useDateFormat from "../../../hooks/useDateFormat";
import { useCanPostDocuments } from "../../../hooks/useCanPostDocuments";
import {
  clickableAdjustmentDocumentNoStyles,
  useGlobalSearchDocumentNavigation,
} from "../../../hooks/useGlobalSearchDocumentNavigation";
import dayjs from "dayjs";
import {
  ALLOC_DOC_OPEN_QUERY,
  stashOpenedDocumentState,
} from "../../../utils/openAllocationDocumentTab";
import { getServerErrorMessage } from "../../../utils/apiErrorMessage";
import { allowSupplierInvoicePaymentPost } from "../../../utils/supplierInvoicePayReceiptCheck";
import {
  ALLOCATION_CREATE_DRAFT_STATE_KEY,
  clearDocumentAllocationCreateDraft,
  formatAllocationDraftDate,
  resolveDocumentAllocationDraftForPage,
  writeDocumentAllocationCreateDraft,
  type DocumentAllocationCreateDraft,
} from "../../../utils/documentAllocationCreateDraft";

type CoaItem = {
  id?: number;
  gl_account_code?: string;
  sl_code?: string;
  account_name?: string;
};

type DocumentAllocationRow = {
  id?: number;
  branch_code?: string | null;
  day_book_id?: number | null;
  day_book_code?: string | null;
  day_book_name?: string | null; // fallback for older response
  document_type?: string | null;
  day_book_document_type?: string | null; // fallback for older response
  day_book_type?: string | null;
  /** Primary key of the source document (invoice / supplier invoice). */
  doc_id?: number | string | null;
  document_no?: string | null;
  inv_crn_no?: string | null;
  document_date?: string | null;
  obj_sno?: string | number | null;
  account_code?: string | null;
  currency_id?: number | null;
  currency_code?: string | null;
  roe?: string | null;
  document_amount?: string | null;
  outstanding_amount?: string | null;
  outstanding_local_amount?: string | null;
  // fallbacks (older response)
  amount?: string | null;
  amount_in_local?: string | null;
  /** UI / save key. Outstanding fetch returns lowercase `dr_cr`. */
  Dr_Cr?: string | null;
  dr_cr?: string | null;
};

type DocumentAllocationResponse = {
  data?: DocumentAllocationRow[];
};

type AllocationDocumentsHeader = {
  id?: number;
  status?: string; // normalized from backend document_status
  account_code?: string;
  second_account_code?: string | null;
  second_account_name?: string | null;
  subledger_code?: string;
  allocation_date?: string;
  allocation_no?: string;
  jv_id?: number | null;
  jv_no?: string | null;
  allocation?: DocumentAllocationRow[];
};

type AllocationDocumentsApiResponse = {
  status?: boolean;
  message?: string;
  data?: {
    id?: number;
    document_status?: string;
    account_code?: string;
    second_account_code?: string | null;
    second_account_name?: string | null;
    subledger_code?: string;
    allocation_date?: string;
    allocation_no?: string;
    jv_id?: number | null;
    jv_no?: string | null;
    allocation?: DocumentAllocationRow[];
  };
};

/** Editable field styling (aligned with PipelineCreate SearchableSelect / TextInput) */
const fieldInputStyles = {
  input: {
    fontSize: "13px",
    fontFamily: "Inter",
    height: "36px",
  },
};

/** Read-only display fields (aligned with PipelineCreate profile readOnly TextInput) */
const readOnlyInputStyles = {
  input: {
    fontSize: "13px",
    fontFamily: "Inter",
    height: "36px",
    backgroundColor: "#f8f9fa",
    cursor: "not-allowed",
  },
};

const parseDecimal = (value: string): number | null => {
  const cleaned = value.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

const formatFixed = (value: number | null, decimals: number): string => {
  if (value === null || value === undefined || Number.isNaN(value)) return "";
  return value.toFixed(decimals);
};

const formatCurrencyAmountFromString = (
  value: string | null | undefined,
): string => {
  const n = parseDecimal(String(value ?? ""));
  return n == null ? "" : formatMoneyAmount(n, false);
};

const formatLocalAmountFromNumber = (value: number): string =>
  formatMoneyAmountBound(value);

const formatTwoDecimalsFromString = (
  value: string | null | undefined,
): string => formatCurrencyAmountFromString(value);

const isCreditSide = (drCr: string | null | undefined): boolean => {
  const v = String(drCr ?? "")
    .trim()
    .toUpperCase();
  return v === "CR" || v === "CREDIT" || v === "C";
};

const isDebitSide = (drCr: string | null | undefined): boolean => {
  const v = String(drCr ?? "")
    .trim()
    .toUpperCase();
  return v === "DR" || v === "DEBIT" || v === "D";
};

/**
 * Canonical Dr/Cr from either outstanding (`dr_cr`) or save/edit (`Dr_Cr`).
 * When both exist and disagree, prefer the non-empty value in that order only if
 * they normalize to the same side; otherwise prefer `dr_cr` (source-of-truth from
 * outstanding GET) unless it is empty.
 */
const resolveRowDrCr = (
  row: Pick<DocumentAllocationRow, "dr_cr" | "Dr_Cr"> | null | undefined,
): string => {
  const normalizeSide = (raw: unknown): string => {
    const v = String(raw ?? "").trim();
    if (!v) return "";
    const upper = v.toUpperCase();
    if (upper === "DR" || upper === "DEBIT" || upper === "D") return "Dr";
    if (upper === "CR" || upper === "CREDIT" || upper === "C") return "Cr";
    return v;
  };

  const fromLower = normalizeSide(row?.dr_cr);
  const fromUpper = normalizeSide(row?.Dr_Cr);
  if (fromLower && fromUpper && fromLower !== fromUpper) {
    // Conflicting fields — outstanding `dr_cr` wins for display/totals.
    return fromLower;
  }
  return fromLower || fromUpper;
};

const getRowLocalAmount = (row: DocumentAllocationRow): number =>
  parseDecimal(
    String(row.outstanding_local_amount ?? row.amount_in_local ?? ""),
  ) ?? 0;

const sumCreditDebitNet = (
  source: DocumentAllocationRow[],
  getAmount: (row: DocumentAllocationRow) => number,
) => {
  let credit = 0;
  let debit = 0;
  for (const row of source) {
    const amount = getAmount(row);
    const drCr = resolveRowDrCr(row);
    if (isCreditSide(drCr)) credit += amount;
    else if (isDebitSide(drCr)) debit += amount;
  }
  return {
    credit,
    debit,
    net: credit - debit,
  };
};

/** UI totals always use outstanding local amount. */
const computeAllocationTotals = (source: DocumentAllocationRow[]) =>
  sumCreditDebitNet(source, getRowLocalAmount);

const allocationRowsMissingDrCr = (
  source: DocumentAllocationRow[],
): DocumentAllocationRow[] =>
  source.filter((row) => {
    if (String(row.document_no ?? "").trim() === "") return false;
    const drCr = resolveRowDrCr(row);
    return !isCreditSide(drCr) && !isDebitSide(drCr);
  });

/** Toast text from API `message` (backend now flattens validation into message). */
const getAllocationApiErrorMessage = (
  error: unknown,
  fallback: string,
): string => getServerErrorMessage(error, fallback);

type AllocationTotals = ReturnType<typeof computeAllocationTotals>;

const MAIN_TOTALS_LEADING_SPANS = [
  0.9, 0.8, 0.7, 1.7, 1.2, 0.9, 0.7,
];
const MAIN_TOTALS_LABEL_SPAN = 1.2; // Document Amount (spacer)
const MAIN_TOTALS_OUTSTANDING_SPAN = 1.2; // Label before local totals
const MAIN_TOTALS_LOCAL_SPAN = 1.3; // Outstanding local amount

const AllocationTotalsSummary = ({
  totals,
  leadingSpans,
  labelSpan,
  outstandingSpan,
  localSpan,
}: {
  totals: AllocationTotals;
  leadingSpans: number[];
  labelSpan: number;
  outstandingSpan: number;
  localSpan: number;
}) => {
  const items: {
    label: string;
    value: number;
    colorBySign?: boolean;
  }[] = [
    { label: "Credit Total:", value: totals.credit },
    { label: "Debit Total:", value: totals.debit },
    { label: "Net Total:", value: totals.net, colorBySign: true },
  ];

  const valueBoxStyle = {
    height: "36px",
    display: "flex",
    alignItems: "center",
    // Match FormTextInput size="sm": 1px border + input horizontal padding
    paddingLeft: "calc(1px + 0.75rem * var(--mantine-scale, 1))",
    fontSize: "13px",
    fontFamily: "Inter",
  } as const;

  return (
    <Box mt="md">
      {items.map((item) => {
        const valueColor = item.colorBySign
          ? item.value > 0
            ? "#16a34a"
            : item.value < 0
              ? "#dc2626"
              : "#105476"
          : "#105476";

        return (
          <Grid key={item.label} w="100%" gutter="xs" align="center">
            {leadingSpans.map((span, leadIndex) => (
              <Grid.Col key={`lead-${leadIndex}`} span={span} />
            ))}
            <Grid.Col span={labelSpan} />
            <Grid.Col span={outstandingSpan}>
              <Box
                style={{
                  height: "36px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "flex-end",
                }}
              >
                <Text
                  size="xs"
                  fw={600}
                  c="dimmed"
                  ta="right"
                  style={{ fontFamily: "Inter" }}
                >
                  {item.label}
                </Text>
              </Box>
            </Grid.Col>
            <Grid.Col span={localSpan}>
              <Box style={valueBoxStyle}>
                <Text
                  size="sm"
                  fw={700}
                  c={valueColor}
                  style={{ fontFamily: "Inter" }}
                >
                  {formatMoneyAmountForUi(item.value)}
                </Text>
              </Box>
            </Grid.Col>
          </Grid>
        );
      })}
    </Box>
  );
};

const formatDateForApi = (date: Date | null): string => {
  if (!date) return "";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

type AllocationDocumentNavRow = {
  id: number;
  account_name?: string;
  account_code?: string;
  second_account_code?: string | null;
  second_account_name?: string | null;
  subledger_code?: string;
  allocation_no?: string;
  allocation_date?: string;
  document_status?: string;
  jv_id?: number | null;
  jv_no?: string | null;
  allocation?: DocumentAllocationRow[];
};

const parseAllocationDateString = (s: string | null | undefined): Date | null => {
  if (!s || typeof s !== "string") return null;
  const part = s.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(part)) return null;
  const [y, m, d] = part.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Format API document_date for UI using country-based dateFormat */
const formatDocumentDateDisplay = (
  value: string | null | undefined,
  dateFormat: string,
): string => {
  if (value == null || String(value).trim() === "") return "";
  const trimmed = String(value).trim();
  const iso = parseAllocationDateString(trimmed);
  if (iso) return dayjs(iso).format(dateFormat);
  const parts = trimmed.split("-");
  if (parts.length === 3 && parts[0].length !== 4) {
    const d = Number(parts[0]);
    const m = Number(parts[1]) - 1;
    const y = Number(parts[2]);
    const date = new Date(y, m, d);
    if (!Number.isNaN(date.getTime())) return dayjs(date).format(dateFormat);
  }
  const parsed = dayjs(trimmed);
  return parsed.isValid() ? parsed.format(dateFormat) : trimmed;
};

type FetchedDocumentOpenTarget = {
  endpoint: string;
  buildPath: (
    mode: string,
    docId: number,
    record: Record<string, unknown> | null,
  ) => string;
  missingMessage: string;
  errorMessage: string;
  openingLabel: string;
  /** Pages that load from location.state rather than a route id. */
  needsState?: boolean;
  stateFromRecord?: (record: Record<string, unknown>) => unknown;
};

const isAgentDocument = (record: Record<string, unknown> | null): boolean =>
  record?.is_agent === true ||
  String(record?.is_agent ?? "").trim().toLowerCase() === "true";

const isTradeNote = (record: Record<string, unknown> | null): boolean => {
  const type = String(record?.type ?? record?.note_type ?? "")
    .trim()
    .toLowerCase();
  return type === "trade";
};

/** Same new-tab open as Receipt select-document: fetch by doc_id, then view or edit. */
function resolveFetchedDocumentOpenTarget(
  row: DocumentAllocationRow,
): FetchedDocumentOpenTarget | null {
  const docType = String(
    row.day_book_document_type ?? row.document_type ?? row.day_book_type ?? "",
  )
    .trim()
    .toUpperCase();

  if (
    docType === "INV" ||
    docType === "INVOICE" ||
    docType === "CRN" ||
    docType === "CN" ||
    docType === "CDN"
  ) {
    return {
      endpoint: URL.invoice,
      buildPath: (mode, docId) => `/invoice/${mode}/${docId}`,
      missingMessage: "Invoice not found",
      errorMessage: "Unable to open invoice details.",
      openingLabel: docType === "INV" || docType === "INVOICE"
        ? "Opening invoice…"
        : "Opening credit note…",
    };
  }

  if (docType === "CRJ" || docType === "SI") {
    return {
      endpoint: URL.supplierInvoice,
      buildPath: (mode, docId) => `/supplier-invoice/${mode}/${docId}`,
      missingMessage: "Supplier invoice not found",
      errorMessage: "Unable to open supplier invoice details.",
      openingLabel: "Opening supplier invoice…",
    };
  }

  if (docType === "GLJ" || docType === "JV" || docType === "JOURNAL") {
    return {
      endpoint: URL.journalVoucher,
      buildPath: (mode, docId) => `/journal-voucher/${mode}/${docId}`,
      missingMessage: "Journal voucher not found",
      errorMessage: "Unable to open journal voucher details.",
      openingLabel: "Opening journal voucher…",
    };
  }

  if (docType === "RPT" || docType === "RCT" || docType === "RECEIPT") {
    return {
      endpoint: URL.receipt,
      buildPath: (mode, _docId, record) =>
        isAgentDocument(record)
          ? `/overseas-receipt/${mode}`
          : `/receipt/${mode}`,
      missingMessage: "Receipt not found",
      errorMessage: "Unable to open receipt details.",
      openingLabel: "Opening receipt…",
      needsState: true,
    };
  }

  if (docType === "RPTREV" || docType === "RCTREV") {
    return {
      endpoint: URL.reverseReceipt,
      buildPath: (mode) => `/receipt/reversal/${mode}`,
      missingMessage: "Receipt reversal not found",
      errorMessage: "Unable to open receipt reversal details.",
      openingLabel: "Opening receipt reversal…",
      needsState: true,
    };
  }

  if (docType === "PMT" || docType === "PAYMENT") {
    return {
      endpoint: URL.payment,
      buildPath: (mode, _docId, record) =>
        isAgentDocument(record)
          ? `/overseas-payment/${mode}`
          : `/payment/${mode}`,
      missingMessage: "Payment not found",
      errorMessage: "Unable to open payment details.",
      openingLabel: "Opening payment…",
      needsState: true,
    };
  }

  if (docType === "PMTREV") {
    return {
      endpoint: URL.reversePayment,
      buildPath: (mode) => `/payment/reversal/${mode}`,
      missingMessage: "Payment reversal not found",
      errorMessage: "Unable to open payment reversal details.",
      openingLabel: "Opening payment reversal…",
      needsState: true,
    };
  }

  if (
    docType === "DBN" ||
    docType === "DN" ||
    docType === "DEBIT" ||
    docType === "DCN"
  ) {
    return {
      endpoint: URL.debitCreditNote,
      buildPath: (mode, docId, record) =>
        isTradeNote(record)
          ? `/debit-credit-note-trade/${mode}/${docId}`
          : `/debit-credit-note-non-trade/${mode}/${docId}`,
      missingMessage: "Debit / credit note not found",
      errorMessage: "Unable to open debit / credit note details.",
      openingLabel: "Opening debit / credit note…",
      needsState: true,
      stateFromRecord: (record) => ({ data: record }),
    };
  }

  return null;
}

const normalizeAllocationLine = (r: DocumentAllocationRow): DocumentAllocationRow => {
  const outAmt = r.outstanding_amount ?? r.amount ?? "";
  const outLocal =
    r.outstanding_local_amount ?? r.amount_in_local ?? "";
  const drCr = resolveRowDrCr(r);
  return {
    ...r,
    outstanding_amount: outAmt,
    outstanding_local_amount: outLocal,
    amount: r.amount ?? outAmt,
    amount_in_local: r.amount_in_local ?? outLocal,
    // Keep both keys in sync so totals/payload/edit never disagree.
    Dr_Cr: drCr || undefined,
    dr_cr: drCr || undefined,
    account_code: r.account_code != null ? String(r.account_code) : r.account_code,
    obj_sno: r.obj_sno != null ? String(r.obj_sno) : r.obj_sno,
  };
};

const allocationLineIdentityKey = (row: DocumentAllocationRow): string =>
  `${String(row.document_no ?? "").trim()}|${String(row.obj_sno ?? "").trim()}`;

const normalizeAllocationAmountToken = (value: unknown): string => {
  const raw = String(value ?? "")
    .trim()
    .replace(/,/g, "");
  if (!raw) return "";
  const n = Number(raw);
  return Number.isFinite(n) ? String(n) : raw.toLowerCase();
};

/**
 * Match one source allocation line against an unused candidate list.
 * Prefer document_no + obj_sno; fall back to amount/ROE/DrCr when obj_sno is missing
 * on saved edit rows; finally first unused same document_no.
 */
const takeMatchingAllocationIndex = (
  source: DocumentAllocationRow,
  candidates: DocumentAllocationRow[],
  unusedIndexes: number[],
): number => {
  const docNo = String(source.document_no ?? "").trim();
  if (!docNo || unusedIndexes.length === 0) return -1;

  const objSno = String(source.obj_sno ?? "").trim();
  const amount = normalizeAllocationAmountToken(
    source.outstanding_amount ?? source.amount,
  );
  const roe = String(source.roe ?? "").trim();
  const drCr = resolveRowDrCr(source);

  let unusedPos = -1;
  if (objSno !== "") {
    unusedPos = unusedIndexes.findIndex((idx) => {
      const row = candidates[idx];
      return (
        String(row?.document_no ?? "").trim() === docNo &&
        String(row?.obj_sno ?? "").trim() === objSno
      );
    });
  }

  if (unusedPos < 0 && amount) {
    unusedPos = unusedIndexes.findIndex((idx) => {
      const row = candidates[idx];
      if (String(row?.document_no ?? "").trim() !== docNo) return false;
      const rowObjSno = String(row?.obj_sno ?? "").trim();
      if (objSno !== "" && rowObjSno !== "" && objSno !== rowObjSno) return false;
      const rowAmount = normalizeAllocationAmountToken(
        row?.outstanding_amount ?? row?.amount,
      );
      if (rowAmount !== amount) return false;
      const rowRoe = String(row?.roe ?? "").trim();
      if (roe && rowRoe && roe !== rowRoe) return false;
      const rowDrCr = resolveRowDrCr(row);
      if (drCr && rowDrCr && drCr !== rowDrCr) return false;
      return true;
    });
  }

  if (unusedPos < 0) {
    unusedPos = unusedIndexes.findIndex(
      (idx) => String(candidates[idx]?.document_no ?? "").trim() === docNo,
    );
  }

  if (unusedPos < 0) return -1;
  const [matchedIdx] = unusedIndexes.splice(unusedPos, 1);
  return matchedIdx ?? -1;
};

const fetchAllocationDocumentFromApi = async (
  row: AllocationDocumentNavRow,
): Promise<{
  id?: number;
  document_status?: string;
  account_code?: string;
  second_account_code?: string | null;
  second_account_name?: string | null;
  subledger_code?: string;
  account_name?: string;
  allocation_date?: string;
  allocation_no?: string;
  jv_id?: number | null;
  jv_no?: string | null;
  allocation?: DocumentAllocationRow[];
} | null> => {
  const tryPost = async (filters: Record<string, unknown>) => {
    const axiosRes = (await postAPICall(
      `${URL.outstandingAllocationDocumentsFilter}?index=0&limit=1`,
      { filters },
      API_HEADER,
    )) as {
      data?: {
        data?: Array<{
          id?: number;
          document_status?: string;
          account_code?: string;
          second_account_code?: string | null;
          second_account_name?: string | null;
          subledger_code?: string;
          account_name?: string;
          allocation_date?: string;
          allocation_no?: string;
          jv_id?: number | null;
          jv_no?: string | null;
          allocation?: DocumentAllocationRow[];
        }>;
      };
    };
    const body = axiosRes?.data;
    const rows = Array.isArray(body?.data)
      ? body.data
      : Array.isArray(body)
        ? body
        : [];
    const first = rows[0] ?? null;
    return first ?? null;
  };

  let doc = await tryPost({ id: row.id });
  if (
    !doc &&
    row.account_code &&
    row.subledger_code &&
    row.allocation_date
  ) {
    doc = await tryPost({
      account_code: row.account_code,
      subledger_code: row.subledger_code,
      allocation_date: row.allocation_date,
    });
  }
  return doc;
};

const fetchDocumentAllocation = async (payload: {
  account_code: string | string[];
  second_account_code?: string;
  subledger_code?: string;
  /** Optional filter; omitted when user leaves date empty */
  document_date?: string;
}): Promise<DocumentAllocationResponse> => {
  try {
    const response = await postAPICall(
      URL.outstandingAllocations,
      payload,
      API_HEADER,
    );
    return (response as DocumentAllocationResponse) ?? {};
  } catch (error) {
    console.error("Error fetching document allocation:", error);
    throw error;
  }
};

const createAllocationDocuments = async (
  payload: Record<string, unknown>,
): Promise<AllocationDocumentsHeader> => {
  try {
    const response = await postAPICall(
      URL.outstandingAllocationDocuments,
      payload,
      API_HEADER,
    );
    const res = (response as AllocationDocumentsApiResponse) ?? {};
    const doc = res.data ?? {};
    return {
      id: doc.id,
      status: doc.document_status,
      account_code: doc.account_code,
      second_account_code: doc.second_account_code ?? null,
      second_account_name: doc.second_account_name ?? null,
      subledger_code: doc.subledger_code,
      allocation_date: doc.allocation_date,
      allocation_no: doc.allocation_no,
      jv_id: doc.jv_id ?? null,
      jv_no: doc.jv_no ?? null,
      allocation: Array.isArray(doc.allocation) ? doc.allocation : [],
    };
  } catch (error) {
    console.error("Error saving allocation documents:", error);
    throw error;
  }
};

const putAllocationDocuments = async (
  payload: Record<string, unknown> & { id: number; document_status?: "POSTED" },
): Promise<AllocationDocumentsHeader> => {
  try {
    const response = await putAPICall(
      URL.outstandingAllocationDocuments,
      payload,
      API_HEADER,
    );
    const res = (response as AllocationDocumentsApiResponse) ?? {};
    const doc = res.data ?? {};
    return {
      id: doc.id,
      status: doc.document_status,
      account_code: doc.account_code,
      second_account_code: doc.second_account_code ?? null,
      second_account_name: doc.second_account_name ?? null,
      subledger_code: doc.subledger_code,
      allocation_date: doc.allocation_date,
      allocation_no: doc.allocation_no,
      jv_id: doc.jv_id ?? null,
      jv_no: doc.jv_no ?? null,
      allocation: Array.isArray(doc.allocation) ? doc.allocation : [],
    };
  } catch (error) {
    console.error("Error posting allocation documents:", error);
    throw error;
  }
};

export default function DocumentAllocation() {
  const navigate = useNavigate();
  const location = useLocation();
  const canPostDocuments = useCanPostDocuments();
  const user = useAuthStore((s) => s.user);
  const dateFormat = useDateFormat();
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const hydratedDocumentIdRef = useRef<number | null>(null);
  const [restoredDraft] = useState(() =>
    resolveDocumentAllocationDraftForPage(location.state),
  );
  const skipHydrationFromDraftRef = useRef(Boolean(restoredDraft));
  const [isViewMode, setIsViewMode] = useState(
    Boolean(restoredDraft?.isViewMode),
  );
  const [isHydrating, setIsHydrating] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<CoaItem | null>(
    restoredDraft?.selectedAccount
      ? (restoredDraft.selectedAccount as CoaItem)
      : null,
  );
  const [selectedSecondAccount, setSelectedSecondAccount] =
    useState<CoaItem | null>(
      restoredDraft?.selectedSecondAccount
        ? (restoredDraft.selectedSecondAccount as CoaItem)
        : null,
    );
  const [rows, setRows] = useState<DocumentAllocationRow[]>(
    (restoredDraft?.rows as DocumentAllocationRow[] | undefined) ?? [],
  );
  const [fetchedRows, setFetchedRows] = useState<DocumentAllocationRow[]>(
    (restoredDraft?.fetchedRows as DocumentAllocationRow[] | undefined) ?? [],
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [hasFetched, setHasFetched] = useState(
    Boolean(restoredDraft?.hasFetched) ||
      ((restoredDraft?.rows as DocumentAllocationRow[] | undefined)?.length ??
        0) > 0,
  );
  const [selectedDate, setSelectedDate] = useState<Date | null>(
    parseAllocationDateString(restoredDraft?.selectedDate ?? null),
  );
  const [savedHeader, setSavedHeader] =
    useState<AllocationDocumentsHeader | null>(
      restoredDraft?.savedHeader
        ? (restoredDraft.savedHeader as AllocationDocumentsHeader)
        : null,
    );
  const [isSaving, setIsSaving] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [isDownloadingSetoffPdf, setIsDownloadingSetoffPdf] = useState(false);
  const [auditPatch, setAuditPatch] = useState<Record<string, unknown> | null>(
    null,
  );
  const [isOpeningDocumentFromModal, setIsOpeningDocumentFromModal] =
    useState(false);
  const [openingDocumentLabel, setOpeningDocumentLabel] = useState(
    "Opening document…",
  );

  const buildAllocationCreateDraft =
    useCallback((): DocumentAllocationCreateDraft | null => {
      const hasContent =
        selectedAccount != null ||
        selectedSecondAccount != null ||
        rows.length > 0 ||
        fetchedRows.length > 0 ||
        savedHeader != null ||
        hasFetched;
      if (!hasContent) return null;
      return {
        selectedAccount: selectedAccount
          ? (selectedAccount as Record<string, unknown>)
          : null,
        selectedSecondAccount: selectedSecondAccount
          ? (selectedSecondAccount as Record<string, unknown>)
          : null,
        selectedDate: formatAllocationDraftDate(selectedDate),
        rows,
        fetchedRows,
        hasFetched,
        savedHeader: savedHeader
          ? (savedHeader as Record<string, unknown>)
          : null,
        isViewMode,
      };
    }, [
      fetchedRows,
      hasFetched,
      isViewMode,
      rows,
      savedHeader,
      selectedAccount,
      selectedDate,
      selectedSecondAccount,
    ]);

  const getDocumentNavigationOptions = useCallback(() => {
    const draft = buildAllocationCreateDraft();
    if (draft) writeDocumentAllocationCreateDraft(draft);
    const baseState =
      location.state && typeof location.state === "object"
        ? { ...(location.state as Record<string, unknown>) }
        : {};
    return {
      returnTo: `${location.pathname}${location.search}`,
      returnToState: draft
        ? {
            ...baseState,
            [ALLOCATION_CREATE_DRAFT_STATE_KEY]: draft,
          }
        : location.state,
    };
  }, [
    buildAllocationCreateDraft,
    location.pathname,
    location.search,
    location.state,
  ]);
  const { onDocumentNoClick, documentNavUi } =
    useGlobalSearchDocumentNavigation({
      getOptions: getDocumentNavigationOptions,
    });

  const selectedGlAccountCode = selectedAccount?.gl_account_code ?? "";
  const selectedSlCode = selectedAccount?.sl_code ?? "";
  const selectedSecondGlAccountCode =
    selectedSecondAccount?.gl_account_code ?? "";
  const isTwoAccount =
    Boolean(selectedGlAccountCode.trim()) &&
    Boolean(selectedSecondGlAccountCode.trim());

  const isLocked =
    String(savedHeader?.status ?? "").toUpperCase() === "POSTED" ||
    isViewMode;
  const hasSavedId = savedHeader?.id != null;
  const foreignExchangeJvNo = String(savedHeader?.jv_no ?? "").trim();
  const showForeignExchangeGainLossButton = Boolean(foreignExchangeJvNo);

  const allocationTotals = useMemo(
    () => computeAllocationTotals(rows),
    [rows],
  );
  const fetchedAllocationTotals = useMemo(
    () => computeAllocationTotals(fetchedRows),
    [fetchedRows],
  );

  const allocationAuditSource = useMemo(() => {
    const row = (
      location.state as { allocationDocument?: Record<string, unknown> } | null
    )?.allocationDocument;
    return mergeEditPageAuditSources(row, savedHeader, auditPatch);
  }, [location.state, savedHeader, auditPatch]);

  useEffect(() => {
    hydratedDocumentIdRef.current = null;
    setAuditPatch(null);
  }, [location.key]);

  useEffect(() => {
    const state = location.state as {
      allocationDocument?: AllocationDocumentNavRow;
      allocationMode?: "view" | "edit";
    } | null;

    const row = state?.allocationDocument;
    if (!row?.id) return;
    if (skipHydrationFromDraftRef.current) return;
    if (hydratedDocumentIdRef.current === row.id) return;
    hydratedDocumentIdRef.current = row.id;
    const mode = state?.allocationMode === "edit" ? "edit" : "view";

    setIsViewMode(mode === "view");
    setSelectedDate(parseAllocationDateString(row.allocation_date ?? null));

    (async () => {
      setIsHydrating(true);
      try {
        let doc: Awaited<ReturnType<typeof fetchAllocationDocumentFromApi>> =
          null;

        if (Array.isArray(row.allocation) && row.allocation.length > 0) {
          doc = {
            id: row.id,
            document_status: row.document_status,
            account_code: row.account_code,
            second_account_code: row.second_account_code,
            second_account_name: row.second_account_name,
            subledger_code: row.subledger_code,
            account_name: row.account_name,
            allocation_date: row.allocation_date,
            allocation_no: row.allocation_no,
            jv_id: row.jv_id,
            jv_no: row.jv_no,
            allocation: row.allocation,
          };
        } else {
          doc = await fetchAllocationDocumentFromApi(row);
        }

        if (!doc?.id) {
          ToastNotification({
            type: "error",
            message: "Could not load allocation document details.",
          });
          return;
        }

        // Prefer list/nav row values so view/edit shows what was listed
        // (account_name / subledger_code / allocation_date). Do not hit
        // chart-of-accounts here — COA is only used when the user clears
        // and re-searches the Account Name field.
        const resolvedAccountCode =
          (row.account_code ?? doc.account_code ?? "").trim();
        const resolvedSlCode =
          (row.subledger_code ?? doc.subledger_code ?? "").trim() || undefined;
        const resolvedAccountName =
          (row.account_name?.trim() || doc.account_name?.trim()) ?? "";
        const resolvedSecondAccountCode = (
          row.second_account_code ??
          doc.second_account_code ??
          ""
        )
          .toString()
          .trim();
        const resolvedSecondAccountName =
          (row.second_account_name?.trim() ||
            doc.second_account_name?.trim()) ??
          "";
        const resolvedAllocationDate =
          row.allocation_date ?? doc.allocation_date;

        setIsViewMode(mode === "view");

        setSavedHeader({
          id: doc.id,
          status: doc.document_status,
          account_code: resolvedAccountCode || undefined,
          second_account_code: resolvedSecondAccountCode || null,
          second_account_name: resolvedSecondAccountName || null,
          subledger_code: resolvedSlCode,
          allocation_date: resolvedAllocationDate,
          allocation_no: doc.allocation_no ?? row.allocation_no,
          jv_id: doc.jv_id ?? row.jv_id ?? null,
          jv_no: doc.jv_no ?? row.jv_no ?? null,
        });

        setSelectedAccount({
          gl_account_code: resolvedAccountCode || undefined,
          sl_code: resolvedSlCode,
          account_name: resolvedAccountName || undefined,
        });

        setSelectedSecondAccount(
          resolvedSecondAccountCode
            ? {
                gl_account_code: resolvedSecondAccountCode,
                sl_code: resolvedSlCode,
                account_name: resolvedSecondAccountName || undefined,
              }
            : null,
        );

        setSelectedDate(parseAllocationDateString(resolvedAllocationDate ?? null));

        const lines = Array.isArray(doc.allocation) ? doc.allocation : [];
        setRows(lines.map(normalizeAllocationLine));
        setHasFetched(lines.length > 0);
      } catch (e) {
        console.error(e);
        ToastNotification({
          type: "error",
          message: "Could not load allocation document details.",
        });
      } finally {
        setIsHydrating(false);
      }
    })();
  }, [location.state]);

  useEffect(() => {
    if (isHydrating) return;
    const draft = buildAllocationCreateDraft();
    if (!draft) return;
    writeDocumentAllocationCreateDraft(draft);
  }, [buildAllocationCreateDraft, isHydrating]);

  const handleOutstandingAmountChange = (
    rowIndex: number,
    nextAmountRaw: string,
  ) => {
    setRows((prev) => {
      const next = [...prev];
      const current = next[rowIndex] ?? {};

      const roe = parseDecimal(String(current.roe ?? "")) ?? 0;
      const amount = parseDecimal(nextAmountRaw) ?? 0;
      const local = roe * amount;

      next[rowIndex] = {
        ...current,
        outstanding_amount: nextAmountRaw,
        outstanding_local_amount: formatLocalAmountFromNumber(local),
        // keep older keys in sync (if backend still uses them)
        amount: nextAmountRaw,
        amount_in_local: formatLocalAmountFromNumber(local),
      };
      return next;
    });
  };

  const normalizeOutstandingAmountToTwoDecimals = (rowIndex: number) => {
    setRows((prev) => {
      const next = [...prev];
      const current = next[rowIndex];
      if (!current) return prev;

      const formatted = formatTwoDecimalsFromString(
        current.outstanding_amount ?? current.amount ?? "",
      );

      const roe = parseDecimal(String(current.roe ?? "")) ?? 0;
      const amount = parseDecimal(formatted) ?? 0;
      const local = roe * amount;

      next[rowIndex] = {
        ...current,
        outstanding_amount: formatted,
        outstanding_local_amount: formatLocalAmountFromNumber(local),
        amount: formatted,
        amount_in_local: formatLocalAmountFromNumber(local),
      };

      return next;
    });
  };

  /**
   * Outstanding source row ids differ from saved allocation line ids, so modal
   * pre-selection must key by document line identity (document_no + obj_sno).
   */
  const allocationListRowKey = useCallback((row: DocumentAllocationRow) => {
    return `doc:${allocationLineIdentityKey(row)}`;
  }, []);

  const getInitialSelectedAllocationIndices = useCallback(
    (list: DocumentAllocationRow[]) => {
      const alreadySelected = new Set<number>();
      const unusedIndexes = list.map((_, idx) => idx);
      for (const row of rows) {
        const matchedIdx = takeMatchingAllocationIndex(
          row,
          list,
          unusedIndexes,
        );
        if (matchedIdx >= 0) alreadySelected.add(matchedIdx);
      }
      return alreadySelected;
    },
    [rows],
  );

  const closeSelectAllocationsModal = useCallback(() => {
    setIsModalOpen(false);
    setIsOpeningDocumentFromModal(false);
  }, []);

  const handleApplySelectedAllocations = useCallback(
    (selectedIndices: number[], list: DocumentAllocationRow[]) => {
      const unusedExistingIndexes = rows.map((_, idx) => idx);
      const next = selectedIndices
        .map((idx) => list[idx])
        .filter(Boolean)
        .map((selected) => {
          const existingIdx = takeMatchingAllocationIndex(
            selected,
            rows,
            unusedExistingIndexes,
          );
          // Keep saved allocation line id + edited amounts on re-select.
          if (existingIdx >= 0) {
            const existing = rows[existingIdx];
            if (existing) return existing;
          }
          return normalizeAllocationLine(selected);
        });
      setRows(next);
      // Keep savedHeader so edit remains an update (not a new create).
      setIsModalOpen(false);
      setIsOpeningDocumentFromModal(false);
    },
    [rows],
  );

  const removeAllocationRow = (rowIndex: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== rowIndex));
  };

  const mergeAllocationResponseIntoRows = (
    currentRows: DocumentAllocationRow[],
    savedAllocations: DocumentAllocationRow[],
  ): DocumentAllocationRow[] => {
    if (!Array.isArray(savedAllocations) || savedAllocations.length === 0) {
      return currentRows;
    }

    // Multi-line journals share document_no; match each response row once by
    // document_no + obj_sno (same identity payment/receipt use).
    const unused = savedAllocations.map((_, idx) => idx);
    const takeMatch = (row: DocumentAllocationRow): DocumentAllocationRow | null => {
      const docNo = String(row.document_no ?? "").trim();
      if (!docNo) return null;
      const objSno = String(row.obj_sno ?? "").trim();

      let unusedPos = -1;
      if (objSno !== "") {
        unusedPos = unused.findIndex((savedIdx) => {
          const a = savedAllocations[savedIdx];
          return (
            String(a?.document_no ?? "").trim() === docNo &&
            String(a?.obj_sno ?? "").trim() === objSno
          );
        });
      }
      // Fallback for lines without obj_sno: first unused same document_no.
      if (unusedPos < 0) {
        unusedPos = unused.findIndex((savedIdx) => {
          const a = savedAllocations[savedIdx];
          if (String(a?.document_no ?? "").trim() !== docNo) return false;
          // Prefer response rows that also lack obj_sno when current row lacks it.
          if (objSno === "") {
            return String(a?.obj_sno ?? "").trim() === "";
          }
          return true;
        });
      }
      if (unusedPos < 0) return null;
      const [savedIdx] = unused.splice(unusedPos, 1);
      return savedAllocations[savedIdx] ?? null;
    };

    return currentRows.map((r) => {
      const match = takeMatch(r);
      if (!match) return r;

      // Prefer current row Dr/Cr (from outstanding) so a minimal save response
      // cannot flip sides via a stale conflicting field.
      const resolvedDrCr = resolveRowDrCr(r) || resolveRowDrCr(match);

      // Save response allocation rows are minimal; keep existing display fields and just refresh ids + amounts.
      return normalizeAllocationLine({
        ...r,
        id: match.id ?? r.id,
        day_book_id: match.day_book_id ?? r.day_book_id,
        currency_id: match.currency_id ?? r.currency_id,
        roe: match.roe ?? r.roe,
        account_code: match.account_code ?? r.account_code,
        obj_sno: match.obj_sno ?? r.obj_sno,
        Dr_Cr: resolvedDrCr || undefined,
        dr_cr: resolvedDrCr || undefined,
        // Keep UI outstanding locals; only take response amounts when present
        // without wiping the side already shown to the user.
        outstanding_amount:
          r.outstanding_amount ?? match.amount ?? r.amount,
        outstanding_local_amount:
          r.outstanding_local_amount ??
          match.amount_in_local ??
          r.amount_in_local,
        amount: r.amount ?? match.amount,
        amount_in_local: r.amount_in_local ?? match.amount_in_local,
      });
    });
  };

  const buildAllocationPayloadRows = (sourceRows: DocumentAllocationRow[]) => {
    return sourceRows
      .filter((r) => (r.document_no ?? "").trim() !== "")
      .map((r) => {
        const amountStr = r.outstanding_amount ?? r.amount ?? "";
        const amountNum = parseDecimal(String(amountStr)) ?? 0;
        const roeNum = parseDecimal(String(r.roe ?? "")) ?? 0;
        // Outstanding local is not always roe*amount (API can carry a true
        // outstanding local). Preserve it unless the user cleared it.
        const existingLocal = parseDecimal(
          String(r.outstanding_local_amount ?? r.amount_in_local ?? ""),
        );
        const localNum =
          existingLocal != null ? existingLocal : roeNum * amountNum;
        const drCr = resolveRowDrCr(r);

        const payloadRow: Record<string, unknown> = {
          day_book_id: r.day_book_id ?? null,
          document_no: r.document_no ?? "",
          document_date: r.document_date ?? "",
          currency_id: r.currency_id ?? null,
          roe: formatFixed(roeNum, ROE_DECIMAL_PLACES),
          amount: formatMoneyAmount(amountNum, false),
          amount_in_local: formatLocalAmountFromNumber(localNum),
          Dr_Cr: drCr,
        };

        const objSno = r.obj_sno != null ? String(r.obj_sno).trim() : "";
        if (objSno !== "") {
          payloadRow.obj_sno = objSno;
        }

        if (isTwoAccount) {
          const lineAccount =
            (r.account_code != null ? String(r.account_code).trim() : "") ||
            selectedGlAccountCode;
          payloadRow.account_code = lineAccount;
        }

        if (hasSavedId && r.id != null) {
          payloadRow.id = r.id;
        }

        return payloadRow;
      });
  };

  const handleSaveOrUpdate = async () => {
    if (!selectedGlAccountCode || !selectedSlCode) {
      ToastNotification({
        type: "error",
        message: "Please select an Account Name before saving.",
      });
      return;
    }
    if (
      selectedSecondGlAccountCode &&
      selectedSecondGlAccountCode === selectedGlAccountCode
    ) {
      ToastNotification({
        type: "error",
        message: "Primary and second Account Name must be different.",
      });
      return;
    }
    if (rows.length === 0) {
      ToastNotification({
        type: "error",
        message: "No allocation rows to save.",
      });
      return;
    }
    if (allocationRowsMissingDrCr(rows).length > 0) {
      ToastNotification({
        type: "error",
        message: "Dr/Cr is required for every allocation row.",
      });
      return;
    }

    const allocationDate =
      selectedDate != null
        ? formatDateForApi(selectedDate)
        : formatDateForApi(new Date());

    const payloadBase: Record<string, unknown> = {
      account_code: selectedGlAccountCode,
      second_account_code: isTwoAccount
        ? selectedSecondGlAccountCode
        : null,
      subledger_code: selectedSlCode,
      allocation_date: allocationDate,
      allocation: buildAllocationPayloadRows(rows),
    };

    setIsSaving(true);
    try {
      const res =
        hasSavedId && savedHeader?.id != null
          ? await putAllocationDocuments({
              ...(payloadBase as Record<string, unknown>),
              id: Number(savedHeader.id),
            })
          : await createAllocationDocuments(payloadBase);
      setSavedHeader(res ?? {});
      setAuditPatch((prev) => appendEditPageAuditPatch(prev, res));

      if (Array.isArray(res?.allocation)) {
        // Merge minimal save response rows into the current rows so UI doesn't "clear"
        setRows((prev) =>
          mergeAllocationResponseIntoRows(prev, res.allocation ?? []),
        );
      }

      ToastNotification({
        type: "success",
        message: hasSavedId ? "Allocation updated." : "Allocation saved.",
      });
    } catch (error) {
      ToastNotification({
        type: "error",
        message: getAllocationApiErrorMessage(
          error,
          hasSavedId
            ? "Failed to update allocation."
            : "Failed to save allocation.",
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePost = async () => {
    if (!hasSavedId || savedHeader?.id == null) {
      ToastNotification({
        type: "error",
        message: "Please save the document before posting.",
      });
      return;
    }

    if (allocationRowsMissingDrCr(rows).length > 0) {
      ToastNotification({
        type: "error",
        message: "Dr/Cr is required for every allocation row.",
      });
      return;
    }

    const canPostReceipt = await allowSupplierInvoicePaymentPost({
      source: "document_allocation",
      documentNos: rows.map((row) => row.document_no),
      lines: rows.map((row) => ({
        document_no: row.document_no,
        document_type: row.document_type,
        day_book_document_type: row.day_book_document_type,
        day_book_type: row.day_book_type,
      })),
    });
    if (!canPostReceipt) return;

    setIsPosting(true);
    try {
      const allocationDate =
        savedHeader?.allocation_date ||
        (selectedDate != null
          ? formatDateForApi(selectedDate)
          : formatDateForApi(new Date()));

      const res = await putAllocationDocuments({
        id: Number(savedHeader.id),
        document_status: "POSTED",
        account_code: selectedGlAccountCode,
        second_account_code: isTwoAccount
          ? selectedSecondGlAccountCode
          : null,
        subledger_code: selectedSlCode,
        allocation_date: allocationDate,
        allocation: buildAllocationPayloadRows(rows),
      });
      setSavedHeader(res ?? { ...savedHeader, status: "POSTED" });
      setAuditPatch((prev) => appendEditPageAuditPatch(prev, res));

      if (Array.isArray(res?.allocation)) {
        setRows((prev) =>
          mergeAllocationResponseIntoRows(prev, res.allocation ?? []),
        );
      }

      ToastNotification({
        type: "success",
        message: "Document posted.",
      });
    } catch (error) {
      ToastNotification({
        type: "error",
        message: getAllocationApiErrorMessage(
          error,
          "Failed to post document.",
        ),
      });
    } finally {
      setIsPosting(false);
    }
  };

  // Pdf: open the setoff PDF in a preview modal (same as receipt/payment),
  // with a Download button inside the preview.
  const [setoffPreviewOpen, setSetoffPreviewOpen] = useState(false);
  const [setoffPdfBlob, setSetoffPdfBlob] = useState<string | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);

  const setoffAllocationNo =
    savedHeader?.allocation_no ||
    (savedHeader?.id != null
      ? `ALC-${String(savedHeader.id).padStart(6, "0")}`
      : "");

  const handleSetoffPreview = async () => {
    const allocationId = savedHeader?.id;
    if (allocationId == null) {
      ToastNotification({
        type: "error",
        message: "Save the allocation first before previewing setoff details.",
      });
      return;
    }

    setSetoffPreviewOpen(true);
    setSetoffPdfBlob(null);
    setIsDownloadingSetoffPdf(true);
    try {
      const token = useAuthStore.getState().accessToken;
      const response = await fetch(
        `${URL.base}${URL.outstandingAllocationDocuments}${allocationId}/pdf/`,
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
      setSetoffPdfBlob(window.URL.createObjectURL(blob));
    } catch (error) {
      console.error("Setoff details PDF preview error:", error);
      ToastNotification({
        type: "error",
        message: getServerErrorMessage(
          error,
          "Failed to load setoff details PDF preview.",
        ),
      });
      setSetoffPreviewOpen(false);
    } finally {
      setIsDownloadingSetoffPdf(false);
    }
  };

  const handleCloseSetoffPreview = () => {
    setSetoffPreviewOpen(false);
    if (setoffPdfBlob) {
      window.URL.revokeObjectURL(setoffPdfBlob);
    }
    setSetoffPdfBlob(null);
  };

  const handleDownloadSetoffPdf = () => {
    if (!setoffPdfBlob) return;
    const link = document.createElement("a");
    link.href = setoffPdfBlob;
    link.download = `Setoff-Details-${setoffAllocationNo || "draft"}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Csv download: the backend /csv/ endpoint returns the allocation laid out like
  // the PDF as an Excel workbook (.xlsx), same as the trial balance export.
  const handleDownloadSetoffCsv = async () => {
    const docId = savedHeader?.id;
    if (docId == null) {
      ToastNotification({
        type: "error",
        message: "Save the allocation first before downloading.",
      });
      return;
    }
    try {
      const token = useAuthStore.getState().accessToken;
      const response = await fetch(`${URL.base}${URL.outstandingAllocationDocuments}${docId}/csv/`, {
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
      // const contentType = response.headers.get("Content-Type") || "";
      // const extension = contentType.includes("spreadsheetml") ? "xlsx" : "csv";
      const extension =  "csv";
      const disposition = response.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const docNo = setoffAllocationNo || docId;
      const fileName =
        match?.[1] || `setoff_${String(docNo).replace(/\//g, "_")}.${extension}`;
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(objectUrl);
    } catch (err) {
      console.error("Setoff details CSV download error:", err);
      ToastNotification({
        type: "error",
        message: "Failed to download allocation CSV.",
      });
    }
  };

  const handleGet = async () => {
    if (!selectedAccount || !selectedGlAccountCode) {
      ToastNotification({
        type: "error",
        message: "Please select an Account Name before fetching.",
      });
      return;
    }
    if (
      selectedSecondGlAccountCode &&
      selectedSecondGlAccountCode === selectedGlAccountCode
    ) {
      ToastNotification({
        type: "error",
        message: "Primary and second Account Name must be different.",
      });
      return;
    }
    const secondSl = String(selectedSecondAccount?.sl_code ?? "").trim();
    const primarySl = String(selectedSlCode ?? "").trim();
    if (
      isTwoAccount &&
      secondSl &&
      primarySl &&
      secondSl !== "0" &&
      primarySl !== "0" &&
      secondSl !== primarySl
    ) {
      ToastNotification({
        type: "error",
        message:
          "Both Account Names must share the same SL Code for two-account allocation.",
      });
      return;
    }

    setIsFetching(true);
    try {
      const slTrimmed = String(selectedSlCode ?? "").trim();
      const payload: {
        account_code: string | string[];
        second_account_code?: string;
        subledger_code?: string;
        document_date?: string;
      } = {
        account_code: isTwoAccount
          ? [selectedGlAccountCode, selectedSecondGlAccountCode]
          : selectedGlAccountCode,
        ...(selectedDate != null
          ? { document_date: formatDateForApi(selectedDate) }
          : {}),
      };
      if (isTwoAccount) {
        payload.second_account_code = selectedSecondGlAccountCode;
      }

      // When SL code is 0, don't send subledger_code at all
      if (slTrimmed !== "" && slTrimmed !== "0") {
        payload.subledger_code = slTrimmed;
      }

      const res = await fetchDocumentAllocation(payload);
      const list = (Array.isArray(res?.data) ? res.data : []).map(
        normalizeAllocationLine,
      );
      setHasFetched(true);

      // Keep current allocation lines that are no longer in outstanding (still
      // editable/unselectable on edit) so Get can add missed docs without
      // forcing a full re-select.
      const unusedOutstandingIndexes = list.map((_, idx) => idx);
      const missingFromOutstanding: DocumentAllocationRow[] = [];
      for (const row of rows) {
        const matchedIdx = takeMatchingAllocationIndex(
          row,
          list,
          unusedOutstandingIndexes,
        );
        if (matchedIdx < 0 && String(row.document_no ?? "").trim() !== "") {
          missingFromOutstanding.push(row);
        }
      }
      const modalList = [...missingFromOutstanding, ...list];

      if (modalList.length === 0) {
        if (!hasSavedId) {
          setRows([]);
          setSavedHeader(null);
        }
        setFetchedRows([]);
        ToastNotification({
          type: "info",
          message: "No documents found for the selected account.",
        });
        return;
      }
      setFetchedRows(modalList);
      setIsModalOpen(true);
    } catch {
      ToastNotification({
        type: "error",
        message: "Failed to fetch document allocation data.",
      });
    } finally {
      setIsFetching(false);
    }
  };

  const handleBack = () => {
    clearDocumentAllocationCreateDraft();
    const historyLength = window.history.length;
    if (historyLength > 1) {
      navigate(-1);
    } else {
      navigate("/accounts");
    }
  };

  const openFetchedDocumentInNewTab = async (row: DocumentAllocationRow) => {
    const target = resolveFetchedDocumentOpenTarget(row);
    if (!target) return;

    const docIdRaw = row.doc_id;
    const docId = docIdRaw != null ? Number(docIdRaw) : NaN;
    if (!Number.isFinite(docId) || docId <= 0) {
      ToastNotification({
        type: "warning",
        message: target.missingMessage,
      });
      return;
    }

    // Open the tab immediately (popup blockers allow this on user gesture).
    // Never navigate away from the Document Allocation page.
    const newTab = window.open("about:blank", "_blank");
    if (!newTab) {
      ToastNotification({
        type: "warning",
        message:
          "Popup blocked. Please allow popups to open the document in a new tab.",
      });
      return;
    }

    try {
      setOpeningDocumentLabel(target.openingLabel);
      setIsOpeningDocumentFromModal(true);
      const res = await apiCallProtected.get(
        `${target.endpoint}${docId}/`,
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
        ? String(record.status ?? record.document_status ?? "")
            .trim()
            .toUpperCase()
        : "";
      const mode = statusUpper === "POSTED" ? "view" : "edit";
      const recordObject =
        record && typeof record === "object"
          ? (record as Record<string, unknown>)
          : null;

      setIsOpeningDocumentFromModal(false);
      let path = target.buildPath(mode, docId, recordObject);
      if (target.needsState && recordObject) {
        const key = stashOpenedDocumentState(
          target.stateFromRecord
            ? target.stateFromRecord(recordObject)
            : recordObject,
        );
        const joiner = path.includes("?") ? "&" : "?";
        path = `${path}${joiner}${ALLOC_DOC_OPEN_QUERY}=${encodeURIComponent(key)}`;
      }
      const documentUrl = new window.URL(
        path,
        window.location.origin,
      ).toString();
      newTab.location.href = documentUrl;
      try {
        newTab.opener = null;
      } catch {
        // ignore
      }
    } catch (e: unknown) {
      console.error("Failed to open document", e);
      ToastNotification({
        type: "error",
        message: target.errorMessage,
      });
      try {
        newTab.close();
      } catch {
        // ignore
      }
      setIsOpeningDocumentFromModal(false);
    }
  };

  return (
    <Box
      style={{
        backgroundColor: "#F8F8F8",
        position: "relative",
        borderRadius: "8px",
        overflow: "hidden",
      }}
    >
      <OutstandingDocumentsSelectModal<DocumentAllocationRow>
        opened={isModalOpen}
        onClose={closeSelectAllocationsModal}
        title="Select Allocations"
        loading={false}
        documents={fetchedRows}
        includeInvCrn
        searchPlaceholder="Search document no / Inv/Crn No / amount"
        emptyListMessage="No documents found for the selected account."
        size="100%"
        getInitialSelectedIndices={getInitialSelectedAllocationIndices}
        onApply={handleApplySelectedAllocations}
        overlay={
          isOpeningDocumentFromModal ? (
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
                  {openingDocumentLabel}
                </Text>
              </Group>
            </Box>
          ) : null
        }
        footerPrefix={
          fetchedRows.length > 0 ? (
            <Group justify="flex-end" gap="xl" wrap="wrap">
              <Text size="sm" c="dimmed">
                Credit Total:{" "}
                <Text span fw={700} c="#105476">
                  {formatMoneyAmountForUi(fetchedAllocationTotals.credit)}
                </Text>
              </Text>
              <Text size="sm" c="dimmed">
                Debit Total:{" "}
                <Text span fw={700} c="#105476">
                  {formatMoneyAmountForUi(fetchedAllocationTotals.debit)}
                </Text>
              </Text>
              <Text size="sm" c="dimmed">
                Net Total:{" "}
                <Text
                  span
                  fw={700}
                  c={
                    fetchedAllocationTotals.net > 0
                      ? "#16a34a"
                      : fetchedAllocationTotals.net < 0
                        ? "#dc2626"
                        : "#105476"
                  }
                >
                  {formatMoneyAmountForUi(fetchedAllocationTotals.net)}
                </Text>
              </Text>
            </Group>
          ) : null
        }
        tableHeader={
          <Table.Tr>
            <Table.Th style={{ width: 40 }}></Table.Th>
            <Table.Th>Branch</Table.Th>
            <Table.Th>Daybook code</Table.Th>
            <Table.Th>Document Type</Table.Th>
            <Table.Th>Document Number</Table.Th>
            <Table.Th>Inv/Crn No</Table.Th>
            <Table.Th>Document Date</Table.Th>
            <Table.Th>Currency</Table.Th>
            <Table.Th>ROE</Table.Th>
            <Table.Th>Document Amount</Table.Th>
            <Table.Th>Outstanding amount</Table.Th>
            <Table.Th>Outstanding local amount</Table.Th>
            <Table.Th>Dr/Cr</Table.Th>
          </Table.Tr>
        }
        renderCells={(row) => {
          const daybookCode = row.day_book_code ?? row.day_book_name ?? "";
          const docType =
            row.document_type ?? row.day_book_document_type ?? "";
          const outstandingAmt = row.outstanding_amount ?? row.amount ?? "";
          const outstandingLocal =
            row.outstanding_local_amount ?? row.amount_in_local ?? "";
          const canOpenDocument =
            resolveFetchedDocumentOpenTarget(row) != null;
          return (
            <>
              <Table.Td>{row.branch_code ?? "—"}</Table.Td>
              <Table.Td>{daybookCode || "—"}</Table.Td>
              <Table.Td>{docType || "—"}</Table.Td>
              <Table.Td>
                {canOpenDocument ? (
                  <Text
                    component="span"
                    style={{
                      color: "#105476",
                      textDecoration: "underline",
                      cursor: "pointer",
                    }}
                    onClick={() => {
                      void openFetchedDocumentInNewTab(row);
                    }}
                    title="Open document in a new tab"
                  >
                    {row.document_no ?? "—"}
                  </Text>
                ) : (
                  <Text component="span">{row.document_no ?? "—"}</Text>
                )}
              </Table.Td>
              <Table.Td>
                {(row.inv_crn_no ?? "").toString().trim() || "—"}
              </Table.Td>
              <Table.Td>
                {formatDocumentDateDisplay(row.document_date, dateFormat)}
              </Table.Td>
              <Table.Td>{row.currency_code ?? "—"}</Table.Td>
              <Table.Td>{row.roe ?? "—"}</Table.Td>
              <Table.Td>
                {formatTwoDecimalsFromString(row.document_amount)}
              </Table.Td>
              <Table.Td>
                {formatTwoDecimalsFromString(outstandingAmt)}
              </Table.Td>
              <Table.Td>
                {formatTwoDecimalsFromString(outstandingLocal)}
              </Table.Td>
              <Table.Td>{resolveRowDrCr(row) || "—"}</Table.Td>
            </>
          );
        }}
      />

      {(isFetching || isHydrating) && (
        <Center
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "rgba(255, 255, 255, 0.65)",
            zIndex: 15,
          }}
        >
          <Loader color="#105476" size="lg" />
        </Center>
      )}

      <Box p="sm" mx="auto" style={{ backgroundColor: "#F8F8F8" }}>
        <Flex
          gap="md"
          align="flex-start"
          style={{ height: "calc(100vh - 112px)", width: "100%" }}
        >
          {/* Main content — PipelineCreate main column */}
          <Box
            style={{
              flex: 1,
              width: "100%",
              borderRadius: "8px",
              display: "flex",
              flexDirection: "column",
              height: "100%",
              overflow: "hidden",
              gap: "8px",
            }}
          >
            <Box
              style={{
                flex: 1,
                overflowY: "auto",
                borderRadius: "8px",
                backgroundColor: "#FFFFFF",
              }}
            >
              <Grid style={{ padding: "24px" }}>
                <Grid.Col span={12}>
                  <Group justify="space-between" align="center" wrap="nowrap">
                  <EditPageHeadingRow
                    visible={hasSavedId && Boolean(allocationAuditSource)}
                    auditSource={allocationAuditSource}
                    animateKey={(allocationAuditSource as { id?: number })?.id}
                  >
                    <Text
                      fw={600}
                      c="#105476"
                      size="sm"
                      style={{ fontFamily: "Inter" }}
                    >
                      Document Allocation
                    </Text>
                  </EditPageHeadingRow>

                    {hasSavedId ? (
                      <Group gap="sm" align="center" wrap="nowrap">
                        <Group gap={6} align="center" wrap="nowrap">
                          <Text size="sm" fw={500} c="dimmed">
                            Allocation No
                          </Text>
                          <Badge
                            size="sm"
                            variant="light"
                            color="#105476"
                            styles={{
                              root: {
                                textTransform: "none",
                                height: 26,
                                display: "inline-flex",
                                alignItems: "center",
                              },
                            }}
                          >
                            {savedHeader?.allocation_no ||
                              (savedHeader?.id != null
                                ? `ALC-${String(savedHeader.id).padStart(6, "0")}`
                                : "—")}
                          </Badge>
                        </Group>

                        <Group gap={6} align="center" wrap="nowrap">
                          <Text size="sm" fw={500} c="dimmed">
                            Status
                          </Text>
                          <Badge
                            size="sm"
                            variant="light"
                            color={
                              String(
                                savedHeader?.status ?? "",
                              ).toUpperCase() === "POSTED"
                                ? "green"
                                : "gray"
                            }
                            styles={{
                              root: {
                                textTransform: "none",
                                height: 26,
                                display: "inline-flex",
                                alignItems: "center",
                              },
                            }}
                          >
                            {String(savedHeader?.status ?? "").toUpperCase() ||
                              "—"}
                          </Badge>
                        </Group>

                        <Menu
                          withinPortal
                          position="bottom-end"
                          shadow="sm"
                          radius="md"
                          width={220}
                          onClose={() => setDownloadMenuOpen(false)}
                        >
                          <Menu.Target>
                            <ActionIcon
                              variant="light"
                              color="#105476"
                              size="lg"
                              aria-label="More options"
                              loading={isDownloadingSetoffPdf}
                            >
                              <IconDotsVertical size={18} />
                            </ActionIcon>
                          </Menu.Target>
                          <Menu.Dropdown>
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
                              Download Setoff Details
                            </Menu.Item>
                            {downloadMenuOpen && (
                              <>
                                <Menu.Item
                                  pl={36}
                                  leftSection={<IconFileTypePdf size={16} />}
                                  disabled={isDownloadingSetoffPdf}
                                  onClick={() => void handleSetoffPreview()}
                                >
                                  Pdf
                                </Menu.Item>
                                <Menu.Item
                                  pl={36}
                                  leftSection={<IconFileSpreadsheet size={16} />}
                                  onClick={() => void handleDownloadSetoffCsv()}
                                >
                                  Csv
                                </Menu.Item>
                              </>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      </Group>
                    ) : null}
                  </Group>
                </Grid.Col>

                <Grid.Col span={12}>
                  <Grid gutter="sm" align="flex-end">
                    <Grid.Col span={3.5}>
                      <SearchableSelect
                        label="Debtor Account Name"
                        placeholder="Search by account name"
                        apiEndpoint={`${URL.chartOfAccountsFilter}?index=0&limit=50`}
                        postBody={(query) => ({
                          filters: { account_name: query.trim() },
                        })}
                        value={
                          selectedAccount?.id != null
                            ? String(selectedAccount.id)
                            : null
                        }
                        dropdownZIndex={1100}
                        minSearchLength={1}
                        searchFields={["account_name"]}
                        disabled={isLocked}
                        readOnly={isLocked}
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
                        displayValue={selectedAccount?.account_name ?? ""}
                        returnOriginalData
                        onChange={(value, _selectedData, originalData) => {
                          if (!value || !originalData) {
                            setSelectedAccount(null);
                            return;
                          }

                          const nextGl = originalData.gl_account_code;
                          const nextSl = originalData.sl_code;
                          const nextName = originalData.account_name;

                          setSelectedAccount({
                            id:
                              originalData.id !== undefined &&
                              originalData.id !== null
                                ? Number(originalData.id)
                                : undefined,
                            gl_account_code:
                              nextGl !== undefined && nextGl !== null
                                ? String(nextGl)
                                : undefined,
                            sl_code:
                              nextSl !== undefined && nextSl !== null
                                ? String(nextSl)
                                : undefined,
                            account_name:
                              nextName !== undefined && nextName !== null
                                ? String(nextName)
                                : undefined,
                          });
                        }}
                        styles={{
                          input: fieldInputStyles.input,
                          label: {
                            fontSize: "13px",
                            fontFamily: "Inter",
                            marginBottom: "4px",
                          },
                        }}
                      />
                    </Grid.Col>

                    <Grid.Col span={3.5}>
                      <SearchableSelect
                        label="Creditor Account Name"
                        placeholder="Search by account name"
                        apiEndpoint={`${URL.chartOfAccountsFilter}?index=0&limit=50`}
                        postBody={(query) => ({
                          filters: { account_name: query.trim() },
                        })}
                        value={
                          selectedSecondAccount?.id != null
                            ? String(selectedSecondAccount.id)
                            : null
                        }
                        dropdownZIndex={1100}
                        minSearchLength={1}
                        searchFields={["account_name"]}
                        disabled={isLocked}
                        readOnly={isLocked}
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
                        displayValue={selectedSecondAccount?.account_name ?? ""}
                        returnOriginalData
                        onChange={(value, _selectedData, originalData) => {
                          if (!value || !originalData) {
                            setSelectedSecondAccount(null);
                            return;
                          }

                          const nextGl = originalData.gl_account_code;
                          const nextSl = originalData.sl_code;
                          const nextName = originalData.account_name;

                          setSelectedSecondAccount({
                            id:
                              originalData.id !== undefined &&
                              originalData.id !== null
                                ? Number(originalData.id)
                                : undefined,
                            gl_account_code:
                              nextGl !== undefined && nextGl !== null
                                ? String(nextGl)
                                : undefined,
                            sl_code:
                              nextSl !== undefined && nextSl !== null
                                ? String(nextSl)
                                : undefined,
                            account_name:
                              nextName !== undefined && nextName !== null
                                ? String(nextName)
                                : undefined,
                          });
                        }}
                        styles={{
                          input: fieldInputStyles.input,
                          label: {
                            fontSize: "13px",
                            fontFamily: "Inter",
                            marginBottom: "4px",
                          },
                        }}
                      />
                    </Grid.Col>

                    <Grid.Col span={2}>
                      <FormTextInput
                        label="SL Code"
                        placeholder="SL Code"
                        value={selectedSlCode}
                        readOnly
                        disabled={isLocked}
                        styles={{
                          input: readOnlyInputStyles.input,
                          label: {
                            fontSize: "13px",
                            fontFamily: "Inter",
                            marginBottom: "4px",
                          },
                        }}
                        format="normal"
                      />
                    </Grid.Col>

                    <Grid.Col span={2}>
                      <SingleDateInput
                        label="Date"
                        placeholder="Select date"
                        value={selectedDate}
                        onChange={setSelectedDate}
                        disabled={isLocked}
                      />
                    </Grid.Col>

                    <Grid.Col span={1}>
                      <Button
                        fullWidth
                        size="sm"
                        leftSection={<IconSearch size={16} />}
                        onClick={handleGet}
                        disabled={isFetching || isLocked || isHydrating}
                        style={{
                          backgroundColor: "#105476",
                          fontSize: "13px",
                          fontFamily: "Inter",
                        }}
                      >
                        Get
                      </Button>
                    </Grid.Col>
                  </Grid>
                </Grid.Col>

                {hasFetched && rows.length === 0 ? (
                  <Grid.Col span={12}>
                    <Text
                      size="sm"
                      c="dimmed"
                      style={{ fontFamily: "Inter, sans-serif" }}
                    >
                      No data found.
                    </Text>
                  </Grid.Col>
                ) : null}

                {rows.length > 0 ? (
                  <Grid.Col span={12}>
                    <Card withBorder p="md" mt="md" radius="md">
                      <Text size="sm" fw={600} c="#105476">
                        Allocations
                      </Text>

                      <Box mt="xs">
                        {/* Static header (matches InvoiceCreate Charges section style) */}
                        <Grid
                          w="100%"
                          gutter="xs"
                          py="sm"
                          mb="sm"
                          style={{
                            fontWeight: 600,
                            color: "#105476",
                          }}
                        >
                          <Grid.Col span={0.9} style={{ fontSize: "13px" }}>
                            Branch
                          </Grid.Col>
                          <Grid.Col span={0.8} style={{ fontSize: "13px" }}>
                            Daybook code
                          </Grid.Col>
                          <Grid.Col span={0.7} style={{ fontSize: "13px" }}>
                            Document Type
                          </Grid.Col>
                          <Grid.Col span={1.7} style={{ fontSize: "13px" }}>
                            Document Number
                          </Grid.Col>
                          <Grid.Col span={1.2} style={{ fontSize: "13px" }}>
                            Document Date
                          </Grid.Col>
                          <Grid.Col span={0.9} style={{ fontSize: "13px" }}>
                            Currency
                          </Grid.Col>
                          <Grid.Col span={0.7} style={{ fontSize: "13px" }}>
                            ROE
                          </Grid.Col>
                          <Grid.Col span={1.2} style={{ fontSize: "13px" }}>
                            Document Amount
                          </Grid.Col>
                          <Grid.Col span={1.2} style={{ fontSize: "13px" }}>
                            Outstanding amount
                          </Grid.Col>
                          <Grid.Col span={1.3} style={{ fontSize: "13px" }}>
                            Outstanding local amount
                          </Grid.Col>
                          <Grid.Col span={0.5} style={{ fontSize: "13px" }}>
                            Dr/Cr
                          </Grid.Col>
                          {!isLocked ? (
                            <Grid.Col
                              span={0.5}
                              style={{ fontSize: "13px", textAlign: "center" }}
                            >
                              Action
                            </Grid.Col>
                          ) : null}
                        </Grid>

                        {/* Dynamic rows */}
                        {rows.map((row, index) => (
                          <Grid
                            key={`${allocationListRowKey(row)}|${row.id ?? index}`}
                            w="100%"
                            gutter="xs"
                            mt={index !== 0 ? "sm" : 0}
                          >
                            {/**
                             * Backward-compatible fallbacks for older response:
                             * - day_book_name can stand in for day_book_code
                             * - day_book_document_type can stand in for document_type
                             * - amount/amount_in_local can stand in for outstanding fields
                             */}
                            {(() => {
                              const daybookCode =
                                row.day_book_code ?? row.day_book_name ?? "";
                              const docType =
                                row.document_type ??
                                row.day_book_document_type ??
                                "";
                              const outstandingAmt =
                                row.outstanding_amount ?? row.amount ?? "";
                              const outstandingLocal =
                                row.outstanding_local_amount ??
                                row.amount_in_local ??
                                "";

                              return (
                                <>
                                  <Grid.Col span={0.9}>
                                    <FormTextInput
                                      placeholder="Branch"
                                      value={row.branch_code ?? ""}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={0.8}>
                                    <FormTextInput
                                      placeholder="Daybook code"
                                      value={daybookCode}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={0.7}>
                                    <FormTextInput
                                      placeholder="Document Type"
                                      value={docType}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={1.7}>
                                    <FormTextInput
                                      placeholder="Document Number"
                                      value={row.document_no ?? ""}
                                      readOnly
                                      title={
                                        String(row.document_no ?? "").trim()
                                          ? "Open document"
                                          : undefined
                                      }
                                      onClick={() => {
                                        const documentNo = String(
                                          row.document_no ?? "",
                                        ).trim();
                                        if (documentNo) {
                                          void onDocumentNoClick(documentNo);
                                        }
                                      }}
                                      styles={
                                        String(row.document_no ?? "").trim()
                                          ? clickableAdjustmentDocumentNoStyles
                                          : {
                                              input: readOnlyInputStyles.input,
                                            }
                                      }
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={1.2}>
                                    <FormTextInput
                                      placeholder="Document Date"
                                      value={formatDocumentDateDisplay(
                                        row.document_date,
                                        dateFormat,
                                      )}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={0.9}>
                                    <FormTextInput
                                      placeholder="Currency"
                                      value={row.currency_code ?? ""}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={0.7}>
                                    <FormTextInput
                                      placeholder="ROE"
                                      value={row.roe ?? ""}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={1.2}>
                                    <FormTextInput
                                      placeholder="Document Amount"
                                      value={formatTwoDecimalsFromString(
                                        row.document_amount,
                                      )}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={1.2}>
                                    <FormTextInput
                                      placeholder="Outstanding amount"
                                      value={outstandingAmt}
                                      onChange={(e) =>
                                        handleOutstandingAmountChange(
                                          index,
                                          e.currentTarget.value,
                                        )
                                      }
                                      onBlur={() =>
                                        normalizeOutstandingAmountToTwoDecimals(
                                          index,
                                        )
                                      }
                                      readOnly={isLocked}
                                      styles={{
                                        input: isLocked
                                          ? readOnlyInputStyles.input
                                          : fieldInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={1.3}>
                                    <FormTextInput
                                      placeholder="Outstanding local amount"
                                      value={formatTwoDecimalsFromString(
                                        outstandingLocal,
                                      )}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={0.5}>
                                    <FormTextInput
                                      placeholder="Dr/Cr"
                                      value={resolveRowDrCr(row)}
                                      readOnly
                                      styles={{
                                        input: readOnlyInputStyles.input,
                                      }}
                                      format="normal"
                                    />
                                  </Grid.Col>
                                  {!isLocked ? (
                                    <Grid.Col span={0.5}>
                                      <Center h="100%">
                                        <Button
                                          variant="subtle"
                                          color="red"
                                          size="compact-xs"
                                          p={0}
                                          onClick={() =>
                                            removeAllocationRow(index)
                                          }
                                          aria-label="Delete allocation row"
                                        >
                                          <IconTrash size={16} />
                                        </Button>
                                      </Center>
                                    </Grid.Col>
                                  ) : null}
                                </>
                              );
                            })()}
                          </Grid>
                        ))}
                      <AllocationTotalsSummary
                        totals={allocationTotals}
                        leadingSpans={MAIN_TOTALS_LEADING_SPANS}
                        labelSpan={MAIN_TOTALS_LABEL_SPAN}
                        outstandingSpan={MAIN_TOTALS_OUTSTANDING_SPAN}
                        localSpan={MAIN_TOTALS_LOCAL_SPAN}
                      />
                      </Box>
                    </Card>
                  </Grid.Col>
                ) : null}
              </Grid>
            </Box>

            {/* Footer — PipelineCreate Cancel / Back pattern */}
            <Box
              style={{
                padding: "20px 32px",
                backgroundColor: "#ffffff",
                borderRadius: "8px",
              }}
            >
              <Group justify="space-between" align="center">
                <Button
                  variant="outline"
                  color="gray"
                  size="sm"
                  styles={{
                    root: {
                      borderColor: "#d0d0d0",
                      color: "#666",
                      fontSize: "13px",
                      fontFamily: "Inter",
                    },
                  }}
                  onClick={handleBack}
                >
                  Back
                </Button>

                {rows.length > 0 || showForeignExchangeGainLossButton ? (
                  <Group gap="sm">
                    {rows.length > 0 ? (
                      <>
                        {showForeignExchangeGainLossButton ? (
                          <Button
                            size="sm"
                            variant="outline"
                            color="#105476"
                            onClick={() =>
                              void onDocumentNoClick(foreignExchangeJvNo)
                            }
                          >
                            Foreign exchange gain/loss
                          </Button>
                        ) : null}

                        <Button
                          size="sm"
                          style={{ backgroundColor: "#105476" }}
                          onClick={handleSaveOrUpdate}
                          loading={isSaving}
                          disabled={isLocked || rows.length === 0}
                        >
                          {hasSavedId ? "Update" : "Save"}
                        </Button>

                        {hasSavedId && canPostDocuments ? (
                          <Button
                            size="sm"
                            color="black"
                            variant="filled"
                            onClick={handlePost}
                            loading={isPosting}
                            disabled={isLocked}
                          >
                            Post
                          </Button>
                        ) : null}
                      </>
                    ) : showForeignExchangeGainLossButton ? (
                      <Button
                        size="sm"
                        variant="outline"
                        color="#105476"
                        onClick={() =>
                          void onDocumentNoClick(foreignExchangeJvNo)
                        }
                      >
                        Foreign exchange gain/loss
                      </Button>
                    ) : null}
                  </Group>
                ) : null}
              </Group>
            </Box>
          </Box>
        </Flex>
      </Box>
      {documentNavUi}

      <Modal
        opened={setoffPreviewOpen}
        onClose={handleCloseSetoffPreview}
        title={`Setoff Details - ${setoffAllocationNo}`}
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
          {setoffPdfBlob ? (
            <>
              <iframe
                src={setoffPdfBlob}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title="Setoff Details PDF Preview"
              />
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  onClick={handleCloseSetoffPreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  onClick={handleDownloadSetoffPdf}
                  leftSection={<IconDownload size={16} />}
                  color="#105476"
                >
                  Download
                </Button>
              </Group>
            </>
          ) : (
            <Center h="100%">
              <Loader />
            </Center>
          )}
        </Stack>
      </Modal>
    </Box>
  );
}

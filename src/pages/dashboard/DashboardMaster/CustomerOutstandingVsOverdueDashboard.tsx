import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Drawer,
  Flex,
  Group,
  Loader,
  LoadingOverlay,
  MantineProvider,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { IconChevronLeft, IconChevronRight, IconSend, IconX } from "@tabler/icons-react";
import { useMediaQuery } from "@mantine/hooks";
import { useLocation, useNavigate, type NavigateFunction } from "react-router-dom";
import { ERPListToolbar } from "../../../components";
import useAuthStore from "../../../store/authStore";
import { useListFilterStore } from "../../../store/listFilterStore";
import { usePipelineReportCurrencyStore } from "../../../store/pipelineReportCurrencyStore";
import { DashboardChartSearch } from "../../../components/DashboardChartSearch";
import { useDashboardChartSearch } from "../../../hooks/useDashboardChartSearch";
import { URL } from "../../../api/serverUrls";
import { ToastNotification } from "../../../components";
import {
  getCustomerOutstandingDocuments,
  getCustomerOutstandingVsOverdueData,
  type CustomerOutstandingDocumentItem,
  type CustomerOutstandingDocumentsResponse,
  type CustomerOutstandingVsOverdueItem,
  type CustomerOutstandingVsOverdueResponse,
} from "../../../service/dashboard.service";
import { openFinanceDocument } from "../../accounts/invoices/financeDocumentNavigation";
import PipelineReportCurrencySelect from "../PipelineReport/PipelineReportCurrencySelect";
import { CustomerOutstandingSendEmailModal } from "./CustomerOutstandingSendEmailModal";
import {
  SERVICE_FILTER_OPTIONS,
  TRADE_FILTER_OPTIONS,
  FIT_CONTENT_SELECT_STYLE,
  activeBranchCodeOf,
  availableBranchesFromResponse,
  outstandingBranchFilterOptions,
  type BranchLike,
} from "./outstandingListFilterOptions";
import {
  nextOutstandingSort,
  outstandingSortMark,
  type OutstandingSortState,
} from "./outstandingListSort";
import {
  formatUserDecimal,
  formatUserInteger,
  getDefaultBranchCountryCode,
  getDefaultBranchCurrencyCode,
  resolveOutstandingDisplayCurrency,
} from "../../../utils/userNumberFormat";
import {
  formatOutstandingDays,
  getDashboardCurrencySymbol as getOutstandingAmountCurrencySymbol,
  outstandingCountLabel,
} from "./outstandingDashboardDisplay";
import { enquiryConversionColors } from "./EnquiryConversion/enquiryConversionTokens";
import {
  ERP_LIST_GEIST_ROOT_CLASS,
  erpListGeistMantineTheme,
  erpListGeistRootTypography,
} from "../../../components/ERPListPage/erpListGeistShell";

const ERP_FONT_SANS = "'Geist', sans-serif";

const PAGE_SIZE = 30;
const TABLE_SCROLL_MAX_HEIGHT = "min(68vh, 720px)";

/** Backend filter key for customers without a salesperson. */
const UNASSIGNED_SALESPERSON = "__UNASSIGNED__";
const salespersonDrawerTitle = (name: string) =>
  name === UNASSIGNED_SALESPERSON ? "Unassigned" : name;

type DrawerDetailMode =
  | { type: "salesperson"; salespersonName: string }
  | {
      type: "customer";
      customerCode: string;
      customerName: string;
      bucket?:
        | "unadjust"
        | "overdue"
        | "days_1_30"
        | "days_31_60"
        | "days_61_90"
        | "days_90_180"
        | "days_180_plus"
        | null;
      returnTo?: { type: "salesperson"; salespersonName: string };
    };

/** Summary header card → API payload key (sent as `true` when card is active). */
type BucketFilterKey =
  | "overdue"
  | "days_1_30"
  | "days_31_60"
  | "days_61_90"
  | "days_90_180"
  | "days_180_plus";

type DocsDrawerRestoreState = {
  customerCode: string;
  customerName: string;
  bucket?: BucketFilterKey | "unadjust" | null;
  returnTo?: { type: "salesperson"; salespersonName: string };
  drawerIndex?: number;
  drawerTitle?: string;
};

type RouteState = {
  company?: string | null;
  location?: string | null;
  branch_code?: string | null;
  trade?: string | null;
  service?: string | null;
  salesman?: string | null;
  customer_name?: string | null;
  risk?: string | null;
  listIndex?: number;
  aggregateBySalespersonList?: boolean;
  activeBucketFilter?: BucketFilterKey | null;
  sortBy?: string | null;
  sortDir?: "asc" | "desc" | null;
  /** Re-open customer documents drawer after returning from a document view. */
  restoreDocsDrawer?: DocsDrawerRestoreState | null;
};

const toNumber = (value: string | number | undefined | null): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toPercentNumber = (value: string | number | undefined | null): number => {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const match = value.match(/-?\d+(\.\d+)?/);
    if (!match) return 0;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

/** Top accent per aging bucket — matches ERP reference (green → amber → orange → deep orange → red). */
const BUCKET_TOP_COLORS = [
  "#153F72",
  "#22C55E",
  "#64748B",
  "#F59E0B",
  "#FB923C",
  "#EA580C",
  "#DC2626",
  "#991B1B",
] as const;

function summaryLabelToBucketFilterKey(label: string): BucketFilterKey | null {
  switch (label) {
    case "OVERDUE":
      return "overdue";
    case "1-30 DAYS":
      return "days_1_30";
    case "31-60 DAYS":
      return "days_31_60";
    case "61-90 DAYS":
      return "days_61_90";
    case "90-180 DAYS":
      return "days_90_180";
    case "180+ DAYS":
      return "days_180_plus";
    default:
      return null;
  }
}

function splitInvoicesByPct(openInvoices: number, pcts: number[]): number[] {
  if (openInvoices <= 0 || pcts.length === 0) return pcts.map(() => 0);
  const raw = pcts.map((p) => (openInvoices * p) / 100);
  const floored = raw.map((r) => Math.floor(r));
  const rem = openInvoices - floored.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac);
  const out = [...floored];
  for (let k = 0; k < rem; k++) {
    const o = order[k % order.length];
    if (o) out[o.i] += 1;
  }
  return out;
}

function statusTagStyle(tag: string): { bg: string; fg: string; fw: number } {
  const u = tag.toUpperCase();
  if (u === "STOP" || u === "BLOCK") return { bg: "#DC2626", fg: "#FFFFFF", fw: 600 };
  if (u === "HOLD") return { bg: "#FEE2E2", fg: "#B91C1C", fw: 600 };
  if (u === "WATCH") return { bg: "#FEF3C7", fg: "#B45309", fw: 600 };
  return { bg: "#EEF2F7", fg: "#475569", fw: 500 };
}

function riskPillStyle(risk: string | undefined): { bg: string; fg: string; border: string } {
  const n = String(risk || "LOW").toUpperCase();
  if (n === "HIGH") return { bg: "#FEE2E2", fg: "#DC2626", border: "1px solid #FECACA" };
  if (n === "MEDIUM") return { bg: "#FFEDD5", fg: "#C2410C", border: "1px solid #FDBA74" };
  return { bg: "#DCFCE7", fg: "#15803D", border: "1px solid #BBF7D0" };
}

function formatDaysCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null || value === "") return "—";
  return String(value);
}

function creditDaysOf(row: CustomerOutstandingVsOverdueItem): string | number | undefined {
  return row.credit_days ?? row.credit_day;
}

function formatAmountCell(
  value: string | number | undefined | null,
  countryCode?: string | null,
  currencyCode?: string | null,
  branchCountryCode?: string | null,
): string {
  if (value === undefined || value === null || value === "") return "—";
  if (toNumber(value) === 0) return "—";
  const prefix = getOutstandingAmountCurrencySymbol(
    currencyCode,
    branchCountryCode,
  );
  return `${prefix}${formatUserInteger(value, countryCode)}`;
}

const hdr = {
  paddingTop: 12,
  paddingBottom: 12,
};

/** Fixed layout: send icon; customer; numeric columns (widths sum to 100%). */
const col = {
  send: { width: "4%", minWidth: 44 } as const,
  customer: { width: "11%", minWidth: 120 } as const,
  outstanding: { width: "auto", minWidth: 88 } as const,
  netOutstanding: { width: "auto", minWidth: 96 } as const,
  overdue: { width: "auto", minWidth: 80 } as const,
  aging: { width: "auto", minWidth: 72 } as const,
  unadjust: { width: "auto", minWidth: 96 } as const,
  creditDays: { width: "auto", minWidth: 72 } as const,
  creditLimit: { width: "auto", minWidth: 88 } as const,
  risk: { width: "auto", minWidth: 56 } as const,
};

/** Pixel width used as `left` offset so Customer/Salesperson sticks beside Send on horizontal scroll. */
const STICKY_SEND_COL_WIDTH = 52;

const stickySendCol = (bg: string, zIndex: number) => ({
  position: "sticky" as const,
  left: 0,
  zIndex,
  background: bg,
  minWidth: STICKY_SEND_COL_WIDTH,
});

const stickyCustomerCol = (bg: string, zIndex: number) => ({
  position: "sticky" as const,
  left: STICKY_SEND_COL_WIDTH,
  zIndex,
  background: bg,
  boxShadow: "4px 0 8px -4px rgba(15, 23, 42, 0.12)",
});

/** Match `ConversionByRepCustomerwiseEnquiryList` "Enquiries & Quotations" table. */
const OSTD_LIST_INK = "#0f172a";
const OSTD_LIST_LINE = "#e2e8f0";
const OSTD_LIST_HEAD_BG = "#f8fafc";

const ostdListTd = (extra?: { verticalAlign?: "middle" | "top"; padding?: string }) => ({
  verticalAlign: "middle" as const,
  padding: "11px 12px",
  borderBottom: `1px solid ${OSTD_LIST_LINE}`,
  ...extra,
});

/** Matches enquiry modal primary line (`customer_name` / `enquiry_id`): `fz` 12, `fw` 600. */
const OSTD_ENQUIRY_COL_PRIMARY_TEXT = {
  fz: 12,
  fw: 600,
  c: OSTD_LIST_INK,
  lh: 1.35,
} as const;

/** Currency / aging amount cells — `fz` 12, semibold for INR readability (not the light enquiry count style). */
const OSTD_TABLE_VALUE_TEXT = {
  fz: 12,
  fw: 600,
  c: OSTD_LIST_INK,
  lh: 1.35,
} as const;

const ostdTableValueNumericStyle = {
  fontVariantNumeric: "tabular-nums" as const,
  textAlign: "center" as const,
};

/** Full-width amount/aging cell buttons — keep value centered inside the control. */
const OSTD_AMOUNT_BUTTON_STYLE = {
  cursor: "pointer",
  borderRadius: 4,
  width: "100%",
  textAlign: "center" as const,
};

const OSTD_DOCS_RETURN_TO = "/dashboard/customer-outstanding-vs-overdue";

function outstandingDocHasNavTarget(doc: CustomerOutstandingDocumentItem): boolean {
  const kind = (doc.kind || "").trim().toLowerCase();
  if (kind === "invoice") return !!(doc.invoice_id || doc.reverse_invoice_id);
  if (kind === "jv") return !!(doc.journal_voucher_id || doc.reverse_voucher_id);
  if (kind === "supplier_invoice") {
    return !!(doc.supplier_invoice_id || doc.reverse_supplier_invoice_id);
  }
  if (kind === "receipt") return !!doc.receipt_id;
  if (kind === "payment") return !!doc.payment_id;
  return false;
}

async function openOutstandingDocument(
  navigate: NavigateFunction,
  doc: CustomerOutstandingDocumentItem,
  returnToState?: RouteState
): Promise<void> {
  const kind = (doc.kind || "").trim().toLowerCase();
  const returnOpts = {
    returnTo: OSTD_DOCS_RETURN_TO,
    ...(returnToState ? { returnToState } : {}),
  };

  if (kind === "invoice") {
    if (doc.invoice_id) {
      navigate(`/invoice/view/${doc.invoice_id}`, {
        state: { actionType: "view", ...returnOpts },
      });
      return;
    }
    if (doc.reverse_invoice_id) {
      await openFinanceDocument(
        navigate,
        {
          id: doc.reverse_invoice_id,
          record_type: "reverse_invoice",
          api_endpoint: URL.invoiceFilter,
          filter_id_key: "id",
          document_no: doc.document_no,
        },
        "view",
        returnOpts
      );
      return;
    }
  }

  if (kind === "jv") {
    if (doc.journal_voucher_id) {
      navigate(`/journal-voucher/view/${doc.journal_voucher_id}`, {
        state: { actionType: "view", ...returnOpts },
      });
      return;
    }
    if (doc.reverse_voucher_id) {
      navigate(`/journal-voucher-reversal/view/${doc.reverse_voucher_id}`, {
        state: { actionType: "view", ...returnOpts },
      });
      return;
    }
  }

  if (kind === "supplier_invoice") {
    if (doc.supplier_invoice_id) {
      navigate(`/supplier-invoice/view/${doc.supplier_invoice_id}`, {
        state: { actionType: "view", ...returnOpts },
      });
      return;
    }
    if (doc.reverse_supplier_invoice_id) {
      await openFinanceDocument(
        navigate,
        {
          id: doc.reverse_supplier_invoice_id,
          record_type: "reverse_supplier_invoice",
          api_endpoint: URL.reverseSupplierInvoiceFilter,
          filter_id_key: "id",
          document_no: doc.document_no,
        },
        "view",
        returnOpts
      );
      return;
    }
  }

  if (kind === "receipt" && doc.receipt_id) {
    await openFinanceDocument(
      navigate,
      {
        id: doc.receipt_id,
        record_type: "receipt",
        api_endpoint: URL.receiptFilter,
        filter_id_key: "id",
        document_no: doc.document_no,
      },
      "view",
      returnOpts
    );
    return;
  }

  if (kind === "payment" && doc.payment_id) {
    await openFinanceDocument(
      navigate,
      {
        id: doc.payment_id,
        record_type: "payment",
        api_endpoint: URL.paymentFilter,
        filter_id_key: "id",
        document_no: doc.document_no,
      },
      "view",
      returnOpts
    );
    return;
  }

  ToastNotification({
    type: "warning",
    message: "Unable to open this document — missing document id.",
  });
}

export default function CustomerOutstandingVsOverdueDashboard() {
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useMediaQuery("(max-width: 48em)");
  const routeState = (location.state || {}) as RouteState;
  const user = useAuthStore((state) => state.user);
  const isAdmin = Boolean(user?.is_staff);
  const defaultBranchCode = activeBranchCodeOf(user?.branches);
  const userCountryCode = user?.country?.country_code;
  const branchCountryCode = getDefaultBranchCountryCode(user?.branches);
  const branchCurrencyCode = getDefaultBranchCurrencyCode(user?.branches);
  const amountCountryCode = branchCountryCode || userCountryCode;
  const formatCount = (value: string | number | undefined | null) =>
    formatUserInteger(value, userCountryCode);
  const formatPct = (value: string | number | undefined | null) =>
    formatUserDecimal(value, userCountryCode, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });

  const company =
    routeState.company?.trim() || user?.company?.company_name?.trim() || "PENTAGON INDIA";

  const initialChartSearch =
    useListFilterStore.getState().registry["dashboard:chart-search"]?.search?.trim() ||
    "";

  const [apiBranches, setApiBranches] = useState<BranchLike[]>([]);
  const [filters, setFilters] = useState({
    location: routeState.location?.trim() || "",
    branch_code:
      routeState.branch_code != null
        ? String(routeState.branch_code).trim().toUpperCase()
        : isAdmin
          ? ""
          : defaultBranchCode,
    trade: routeState.trade?.trim().toUpperCase() || "",
    service: routeState.service?.trim().toUpperCase() || "",
    salesman: routeState.salesman?.trim() || "",
    // Dashboard chart search uses `search` only — do not mirror it into `customer_name`.
    customer_name:
      initialChartSearch ? "" : routeState.customer_name?.trim() || "",
    risk: routeState.risk?.trim() || "",
  });

  /** Company-level list (no salesman / customer filter): show Customers vs Salespersons mode and send `salesperson` boolean. */
  const showAggregateViewToggle = useMemo(
    () => !filters.salesman?.trim() && !filters.customer_name?.trim(),
    [filters.salesman, filters.customer_name]
  );

  /** When true, main table is salesperson-wise (`salesperson: true`); when false, customer-wise (`salesperson: false`). */
  const [aggregateBySalespersonList, setAggregateBySalespersonList] = useState(
    () => routeState.aggregateBySalespersonList === true
  );

  const [index, setIndex] = useState(() => {
    const n = Number(routeState.listIndex);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  const [sort, setSort] = useState<OutstandingSortState>(() =>
    routeState.sortBy
      ? { key: String(routeState.sortBy), dir: routeState.sortDir === "asc" ? "asc" : "desc" }
      : null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<CustomerOutstandingVsOverdueResponse | null>(null);
  const displayCurrencyMode = usePipelineReportCurrencyStore((state) => state.mode);
  const resolveBranchCurrency = useCallback(
    (summaryCurrency?: string | null) =>
      displayCurrencyMode === "USD"
        ? "USD"
        : resolveOutstandingDisplayCurrency(
            summaryCurrency,
            branchCurrencyCode,
            branchCountryCode,
          ),
    [branchCurrencyCode, branchCountryCode, displayCurrencyMode],
  );
  const displayCurrencyCode = resolveBranchCurrency(response?.summary?.currency);
  const amountSymbol = getOutstandingAmountCurrencySymbol(
    displayCurrencyCode,
    branchCountryCode,
  );
  const formatAmount = useCallback(
    (value: string | number | undefined | null) => {
      const formatted = formatUserInteger(value, amountCountryCode);
      return `${amountSymbol}${formatted}`;
    },
    [amountCountryCode, amountSymbol],
  );
  /** When set, refetches with the matching bucket key set to `true` in the API payload. */
  const [activeBucketFilter, setActiveBucketFilter] = useState<BucketFilterKey | null>(
    () => routeState.activeBucketFilter ?? null
  );
  const [emailRow, setEmailRow] = useState<CustomerOutstandingVsOverdueItem | null>(null);
  const [emailIsSalesperson, setEmailIsSalesperson] = useState(false);

  const [drawerOpened, setDrawerOpened] = useState(false);
  const [drawerDetailMode, setDrawerDetailMode] = useState<DrawerDetailMode | null>(null);
  const [drawerIndex, setDrawerIndex] = useState(0);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerResponse, setDrawerResponse] = useState<CustomerOutstandingVsOverdueResponse | null>(null);
  const [drawerDocsResponse, setDrawerDocsResponse] =
    useState<CustomerOutstandingDocumentsResponse | null>(null);
  const [drawerTitle, setDrawerTitle] = useState("");
  const {
    input: searchInput,
    setInput: setSearchInput,
    committed: committedSearch,
    commit: commitSearch,
  } = useDashboardChartSearch();

  const requestSeq = useRef(0);
  const restoredDocsDrawerKeyRef = useRef<string | null>(null);

  /** Re-open the documents drawer when returning from invoice / JV / receipt / etc. */
  useEffect(() => {
    const st = (location.state || {}) as RouteState;
    const restore = st.restoreDocsDrawer;
    const code = (restore?.customerCode || "").trim();
    if (!code) return;
    if (restoredDocsDrawerKeyRef.current === location.key) return;
    restoredDocsDrawerKeyRef.current = location.key;

    const name = (restore?.customerName || code).trim();
    const title = (restore?.drawerTitle || "").trim() || name;
    const drawerIdx = Number(restore?.drawerIndex);
    setDrawerTitle(title);
    setDrawerError(null);
    setDrawerResponse(null);
    setDrawerDocsResponse(null);
    setDrawerDetailMode({
      type: "customer",
      customerCode: code,
      customerName: name,
      bucket: restore?.bucket ?? null,
      ...(restore?.returnTo ? { returnTo: restore.returnTo } : {}),
    });
    setDrawerIndex(Number.isFinite(drawerIdx) && drawerIdx >= 0 ? drawerIdx : 0);
    setDrawerOpened(true);

    const { restoreDocsDrawer: _omit, ...restState } = st;
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: restState,
    });
  }, [location.key, location.state, location.pathname, location.search, navigate]);

  const fetchData = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      setIsLoading(true);
      setError(null);
      const data = await getCustomerOutstandingVsOverdueData({
        company,
        index,
        limit: PAGE_SIZE,
        ...(showAggregateViewToggle && {
          salesperson: aggregateBySalespersonList,
        }),
        ...(filters.location && { location: filters.location }),
        ...(filters.branch_code && { branch_code: filters.branch_code }),
        ...(filters.trade && { trade: filters.trade }),
        ...(filters.service && { service: filters.service }),
        ...(filters.salesman && { salesman: filters.salesman }),
        ...(!committedSearch?.trim() &&
          filters.customer_name && { customer_name: filters.customer_name }),
        ...(filters.risk && { risk: filters.risk }),
        ...(committedSearch?.trim() && { search: committedSearch.trim() }),
        ...(activeBucketFilter && { [activeBucketFilter]: true }),
        ...(sort?.key && { sort_by: sort.key, sort_dir: sort.dir }),
      });
      if (seq !== requestSeq.current) return;
      const nextBranches = availableBranchesFromResponse(data);
      if (nextBranches.length) setApiBranches(nextBranches);
      setResponse(data);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      console.error("Error loading customer outstanding vs overdue dashboard:", err);
      setError("Unable to load Customer Outstanding vs Overdue dashboard.");
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }
  }, [
    company,
    aggregateBySalespersonList,
    showAggregateViewToggle,
    filters.customer_name,
    filters.location,
    filters.branch_code,
    filters.trade,
    filters.service,
    filters.risk,
    filters.salesman,
    index,
    committedSearch,
    activeBucketFilter,
    displayCurrencyMode,
    sort,
  ]);

  const closeDrawer = useCallback(() => {
    setDrawerOpened(false);
    setDrawerDetailMode(null);
    setDrawerIndex(0);
    setDrawerResponse(null);
    setDrawerDocsResponse(null);
    setDrawerError(null);
    setDrawerTitle("");
  }, []);

  const openDrawerForSalesperson = useCallback((row: CustomerOutstandingVsOverdueItem) => {
    const sp = (row.salesperson || "").trim() || UNASSIGNED_SALESPERSON;
    setDrawerTitle(salespersonDrawerTitle(sp));
    setDrawerError(null);
    setDrawerResponse(null);
    setDrawerDocsResponse(null);
    setDrawerDetailMode({ type: "salesperson", salespersonName: sp });
    setDrawerIndex(0);
    setDrawerOpened(true);
  }, []);

  const openDrawerForCustomerDocs = useCallback(
    (
      row: CustomerOutstandingVsOverdueItem,
      bucket?:
        | "unadjust"
        | "overdue"
        | "days_1_30"
        | "days_31_60"
        | "days_61_90"
        | "days_90_180"
        | "days_180_plus"
        | null,
      returnTo?: { type: "salesperson"; salespersonName: string }
    ) => {
      const code = (row.customer_code || "").trim();
      if (!code) return;
      const name = (row.customer_name || code).trim();
      const bucketLabel =
        bucket === "unadjust"
          ? "Unadjusted Credit"
          : bucket === "overdue"
          ? "Overdue"
          : bucket === "days_1_30"
            ? "1-30 days"
            : bucket === "days_31_60"
              ? "31-60 days"
              : bucket === "days_61_90"
                ? "61-90 days"
                : bucket === "days_90_180"
                  ? "90-180 days"
                  : bucket === "days_180_plus"
                    ? "180+ days"
                    : null;
      setDrawerTitle(bucketLabel ? `${name} · ${bucketLabel}` : name);
      setDrawerError(null);
      setDrawerResponse(null);
      setDrawerDocsResponse(null);
      setDrawerDetailMode({
        type: "customer",
        customerCode: code,
        customerName: name,
        bucket: bucket ?? null,
        ...(returnTo ? { returnTo } : {}),
      });
      setDrawerIndex(0);
      setDrawerOpened(true);
    },
    []
  );

  const handleDrawerBack = useCallback(() => {
    if (drawerDetailMode?.type === "customer" && drawerDetailMode.returnTo) {
      const sp = drawerDetailMode.returnTo.salespersonName;
      setDrawerTitle(salespersonDrawerTitle(sp));
      setDrawerError(null);
      setDrawerDocsResponse(null);
      setDrawerResponse(null);
      setDrawerDetailMode({ type: "salesperson", salespersonName: sp });
      setDrawerIndex(0);
      return;
    }
    closeDrawer();
  }, [closeDrawer, drawerDetailMode]);

  const applyDrawerDocBucketFilter = useCallback(
    (nextBucket: string | null) => {
      if (drawerDetailMode?.type !== "customer") return;
      const bucket = (nextBucket || "").trim() || null;
      const allowed = new Set([
        "unadjust",
        "days_1_30",
        "days_31_60",
        "days_61_90",
        "days_90_180",
        "days_180_plus",
      ]);
      const normalized =
        bucket && allowed.has(bucket)
          ? (bucket as
              | "unadjust"
              | "days_1_30"
              | "days_31_60"
              | "days_61_90"
              | "days_90_180"
              | "days_180_plus")
          : null;
      const name = drawerDetailMode.customerName;
      const bucketLabel =
        normalized === "unadjust"
          ? "Unadjusted Credit"
          : normalized === "days_1_30"
          ? "1-30 days"
          : normalized === "days_31_60"
            ? "31-60 days"
            : normalized === "days_61_90"
              ? "61-90 days"
              : normalized === "days_90_180"
                ? "90-180 days"
                : normalized === "days_180_plus"
                  ? "180+ days"
                  : null;
      setDrawerTitle(bucketLabel ? `${name} · ${bucketLabel}` : name);
      setDrawerDocsResponse(null);
      setDrawerDetailMode({
        ...drawerDetailMode,
        bucket: normalized,
      });
      setDrawerIndex(0);
    },
    [drawerDetailMode]
  );

  useEffect(() => {
    if (!drawerOpened || !drawerDetailMode) return;

    let cancelled = false;
    (async () => {
      setDrawerLoading(true);
      setDrawerError(null);
      try {
        if (drawerDetailMode.type === "salesperson") {
          const data = await getCustomerOutstandingVsOverdueData({
            company,
            index: drawerIndex,
            limit: PAGE_SIZE,
            salesperson: true,
            salesman: drawerDetailMode.salespersonName,
          });
          if (!cancelled) {
            setDrawerResponse(data);
            setDrawerDocsResponse(null);
          }
        } else {
          const data = await getCustomerOutstandingDocuments({
            company,
            customer_code: drawerDetailMode.customerCode,
            index: drawerIndex,
            limit: PAGE_SIZE,
            ...(filters.location?.trim() ? { location: filters.location.trim() } : {}),
            ...(filters.branch_code?.trim()
              ? { branch_code: filters.branch_code.trim() }
              : {}),
            ...(filters.trade?.trim() ? { trade: filters.trade.trim() } : {}),
            ...(filters.service?.trim() ? { service: filters.service.trim() } : {}),
            ...(drawerDetailMode.bucket ? { bucket: drawerDetailMode.bucket } : {}),
          });
          if (!cancelled) {
            setDrawerDocsResponse(data);
            setDrawerResponse(null);
          }
        }
      } catch (err) {
        console.error("Error loading outstanding detail drawer:", err);
        if (!cancelled) {
          setDrawerError("Unable to load detail.");
          setDrawerResponse(null);
          setDrawerDocsResponse(null);
        }
      } finally {
        if (!cancelled) setDrawerLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    drawerOpened,
    drawerDetailMode,
    drawerIndex,
    company,
    displayCurrencyMode,
    filters.location,
    filters.branch_code,
    filters.trade,
    filters.service,
  ]);

  useEffect(() => {
    if (isAdmin || !defaultBranchCode) return;
    setFilters((prev) =>
      prev.branch_code ? prev : { ...prev, branch_code: defaultBranchCode },
    );
  }, [defaultBranchCode, isAdmin]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const summary = response?.summary;
  const rows = useMemo(() => response?.data || [], [response]);
  const total = response?.total || 0;
  const currentPage = Math.floor(index / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const isCustomerDocDrawer = drawerDetailMode?.type === "customer";
  const drawerTotal = isCustomerDocDrawer
    ? drawerDocsResponse?.total ?? 0
    : drawerResponse?.total ?? 0;
  const drawerCurrentPage = Math.floor(drawerIndex / PAGE_SIZE) + 1;
  const drawerTotalPages = Math.max(1, Math.ceil(drawerTotal / PAGE_SIZE));
  const drawerHasContent = isCustomerDocDrawer
    ? !!drawerDocsResponse
    : !!drawerResponse;

  const branchOptions = useMemo(
    () =>
      outstandingBranchFilterOptions(
        apiBranches.length ? apiBranches : user?.branches,
        isAdmin,
      ),
    [apiBranches, isAdmin, user?.branches],
  );

  const customerOptions = useMemo(() => {
    const unique = Array.from(
      new Set(rows.map((r) => (r.customer_name || "").trim()).filter(Boolean))
    );
    return [{ value: "", label: "All customers" }, ...unique.map((v) => ({ value: v, label: v }))];
  }, [rows]);

  const bucketCards = useMemo(() => {
    if (!summary) return [];
    const totalOutstanding = Math.max(1, toNumber(summary.total_outstanding));
    const days1_30 = toNumber(summary.days_1_30);
    const days31_60 = toNumber(summary.days_31_60);
    const days61_90 = toNumber(summary.days_61_90);
    const days_90_180 = toNumber(summary.days_90_180);
    const days_180_plus = toNumber(summary.days_180_plus);
    const netOutstanding = toNumber(
      summary.total_net_outstanding ?? summary.net_outstanding ?? summary.total_outstanding,
    );
    const cards = [
      {
        label: "NET OUTSTANDING",
        amount: netOutstanding,
        pct: (netOutstanding / totalOutstanding) * 100,
      },
      {
        label: "OVERDUE",
        amount: toNumber(summary.total_overdue),
        pct: toPercentNumber(summary.total_overdue_percentage),
      },
      {
        label: "DSO DAYS",
        amount: toNumber(summary.dso_days),
        pct: toPercentNumber(summary.dso_days_percentage),
      },
      { label: "1-30 DAYS", amount: days1_30, pct: (days1_30 / totalOutstanding) * 100 },
      { label: "31-60 DAYS", amount: days31_60, pct: (days31_60 / totalOutstanding) * 100 },
      { label: "61-90 DAYS", amount: days61_90, pct: (days61_90 / totalOutstanding) * 100 },
      { label: "90-180 DAYS", amount: days_90_180, pct: (days_90_180 / totalOutstanding) * 100 },
      { label: "180+ DAYS", amount: days_180_plus, pct: (days_180_plus / totalOutstanding) * 100 },
    ];
    const openInv = toNumber(summary.open_invoices);
    const invoiceSplits = splitInvoicesByPct(
      openInv,
      cards.map((c) => c.pct)
    );
    return cards.map((c, i) => ({ ...c, invoiceCount: invoiceSplits[i] ?? 0 }));
  }, [summary]);

  const handleBucketCardClick = (label: string) => {
    const bucketKey = summaryLabelToBucketFilterKey(label);
    if (!bucketKey) return;
    setIndex(0);
    setActiveBucketFilter((prev) => (prev === bucketKey ? null : bucketKey));
  };

  const handleHeaderSort = (key: string) => {
    setSort((prev) => nextOutstandingSort(prev, key));
    setIndex(0);
  };

  const selectInputStyles = {
    input: {
      height: 30,
      minHeight: 30,
      fontSize: 11,
      borderColor: "#E2E8F0",
      color: "#4A607A",
      fontWeight: 500,
      background: "#FFFFFF",
      width: "auto",
      minWidth: "max-content",
      fieldSizing: "content",
    },
  } as const;

  return (
    <MantineProvider theme={erpListGeistMantineTheme}>
      <Box
        className={ERP_LIST_GEIST_ROOT_CLASS}
        bg="#F9FAFB"
        mx={{ base: -12, sm: -16, lg: -24 }}
        mih={520}
        style={{
          ...erpListGeistRootTypography,
          paddingBottom: 30,
        }}
      >
      <Stack gap={10}>
        <ERPListToolbar
          bleed={false}
          wrap={isMobile}
          leading={
            <Group gap={10} wrap="nowrap" style={{ minWidth: 0, paddingLeft: 10 }}>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label="Back"
                onClick={() => navigate(-1)}
              >
                <IconChevronLeft size={18} stroke={2} />
              </ActionIcon>
              <Box style={{ minWidth: 0 }}>
              <Text
                c="#111827"
                mb={4}
                style={{
                  fontSize: "clamp(14px, 5vw, 20px)",
                  lineHeight: 1.08,
                  fontFamily: ERP_FONT_SANS,
                  fontWeight: 550,
                }}
              >
                Customer Outstanding vs Overdue
              </Text>
              {showAggregateViewToggle ? (
                <Box mt={8} mb={4}>
                  <SegmentedControl
                    size="xs"
                    radius="md"
                    data={[
                      { label: "Customers", value: "customers" },
                      { label: "Salespersons", value: "salespersons" },
                    ]}
                    value={aggregateBySalespersonList ? "salespersons" : "customers"}
                    onChange={(v) => {
                      const next = v === "salespersons";
                      setAggregateBySalespersonList(next);
                      setIndex(0);
                      setResponse(null);
                      setActiveBucketFilter(null);
                      setIsLoading(true);
                    }}
                    styles={{
                      root: { maxWidth: 280 },
                      label: { fontWeight: 700, fontSize: 11 },
                    }}
                  />
                </Box>
              ) : null}
              <Text fz={11} fw={600} c="#8AA0B9" style={{ lineHeight: 1.4 }}>
                Net Outstanding{" "}
                {formatAmount(
                  summary?.total_net_outstanding ??
                    summary?.net_outstanding ??
                    summary?.total_outstanding,
                )}{" "}
                · {formatCount(summary?.open_invoices)} open invoices ·{" "}
                {outstandingCountLabel(
                  response?.total ?? summary?.customer_count ?? 0,
                  (response
                    ? response.salesperson === true
                    : aggregateBySalespersonList && showAggregateViewToggle)
                    ? "salesperson"
                    : "customer",
                  formatCount(response?.total ?? summary?.customer_count ?? 0),
                )}
              </Text>
              </Box>
            </Group>
          }
          actions={
            <Box style={{ width: isMobile ? "100%" : "max-content", minWidth: 0, paddingRight: 10 }}>
              <Group align="center" gap={8} wrap={isMobile ? "wrap" : "nowrap"} justify="flex-end" style={{ width: isMobile ? "100%" : "max-content" }}>
                <Button
                  size="xs"
                  radius={6}
                  variant="filled"
                  style={{
                    flex: isMobile ? "1 1 calc(50% - 4px)" : "0 0 auto",
                    width: isMobile ? undefined : "max-content",
                    minWidth: isMobile ? 0 : undefined,
                  }}
                  styles={{
                    root: {
                      backgroundColor: "#101C2E",
                      color: "#FFFFFF",
                      height: 30,
                      fontSize: 11,
                      border: "none",
                    },
                    label: { fontWeight: 700 },
                  }}
                >
                  As of {response?.as_of ? response.as_of : "-"}
                </Button>
                <PipelineReportCurrencySelect />
                <Select
                  size="xs"
                  radius={6}
                  data={customerOptions}
                  value={filters.customer_name}
                  onChange={(value) => setFilters((prev) => ({ ...prev, customer_name: value || "" }))}
                  style={
                    isMobile
                      ? { flex: "1 1 calc(50% - 4px)", minWidth: 0 }
                      : { width: 260, minWidth: 240, flex: "0 0 260px" }
                  }
                  styles={{
                    ...selectInputStyles,
                    input: { ...selectInputStyles.input, width: "100%", minWidth: 0 },
                  }}
                />
                <Select
                  size="xs"
                  radius={6}
                  data={[
                    { value: "", label: "Risk: All" },
                    { value: "HIGH", label: "Risk: HIGH" },
                    { value: "MEDIUM", label: "Risk: MEDIUM" },
                    { value: "LOW", label: "Risk: LOW" },
                  ]}
                  value={filters.risk}
                  onChange={(value) => setFilters((prev) => ({ ...prev, risk: value || "" }))}
                  style={isMobile ? { flex: "1 1 calc(50% - 4px)", minWidth: 0 } : FIT_CONTENT_SELECT_STYLE}
                  styles={selectInputStyles}
                />
                
                <Select
                  size="xs"
                  radius={6}
                  data={branchOptions}
                  value={filters.branch_code}
                  onChange={(value) =>
                    setFilters((prev) => ({
                      ...prev,
                      branch_code: value || "",
                      location: "",
                    }))
                  }
                  style={isMobile ? { flex: "1 1 calc(50% - 4px)", minWidth: 0 } : FIT_CONTENT_SELECT_STYLE}
                  styles={selectInputStyles}
                />
                <Select
                  size="xs"
                  radius={6}
                  data={TRADE_FILTER_OPTIONS}
                  value={filters.trade}
                  onChange={(value) => setFilters((prev) => ({ ...prev, trade: value || "" }))}
                  style={isMobile ? { flex: "1 1 calc(50% - 4px)", minWidth: 0 } : FIT_CONTENT_SELECT_STYLE}
                  styles={selectInputStyles}
                />
                <Select
                  size="xs"
                  radius={6}
                  data={SERVICE_FILTER_OPTIONS}
                  value={filters.service}
                  onChange={(value) => setFilters((prev) => ({ ...prev, service: value || "" }))}
                  style={isMobile ? { flex: "1 1 calc(50% - 4px)", minWidth: 0 } : FIT_CONTENT_SELECT_STYLE}
                  styles={selectInputStyles}
                />
                <Box
                  style={{
                    width: isMobile ? "100%" : "max-content",
                    minWidth: isMobile ? 0 : 200,
                    flex: isMobile ? "1 1 100%" : "0 0 auto",
                  }}
                >
                  <DashboardChartSearch
                    value={searchInput}
                    onChange={setSearchInput}
                    onCommit={(v) => {
                      commitSearch(v);
                      setIndex(0);
                    }}
                    onClear={() => {
                      commitSearch("");
                      setIndex(0);
                    }}
                    placeholder="Search customer / salesperson"
                  />
                </Box>
              </Group>
            </Box>
          }
        />

        <Box className="outstanding-kpi-container">
        <Box className="outstanding-kpi-list">
          {bucketCards.map((card, idx) => {
            const bucketKey = summaryLabelToBucketFilterKey(card.label);
            const isActive = bucketKey !== null && activeBucketFilter === bucketKey;
            const featured = card.label === "NET OUTSTANDING" || card.label === "180+ DAYS";
            return (
              <Box
                key={card.label}
                className={`outstanding-kpi-card${featured ? " outstanding-kpi-featured" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => handleBucketCardClick(card.label)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleBucketCardClick(card.label);
                  }
                }}
                style={{
                  borderRadius: 8,
                  border: isActive ? "1px solid #153F72" : "1px solid #E9ECEF",
                  background: "#FFFFFF",
                  padding: "7px 9px",
                  boxShadow: isActive
                    ? "inset 0 0 0 1px #153F72, 0 2px 8px rgba(21, 63, 114, 0.12)"
                    : "0 1px 2px rgba(16, 24, 40, 0.04)",
                  borderTop: `2px solid ${BUCKET_TOP_COLORS[idx] ?? "#94A3B8"}`,
                  cursor: "pointer",
                  outline: "none",
                }}
              >
                <Text
                  size="10px"
                  fw={600}
                  c={enquiryConversionColors.subHeading}
                  tt="uppercase"
                  lts={0.6}
                  component="div"
                >
                  {card.label}
                </Text>
                <Text
                  mt={6}
                  fw={700}
                  fz={{ base: 16, sm: 18 }}
                  c={enquiryConversionColors.heading}
                  lh={1.1}
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {card.label === "DSO DAYS"
                    ? formatOutstandingDays(summary?.dso_days ?? card.amount)
                    : formatAmount(card.amount)}
                </Text>
                <Text fz={11} fw={500} c={enquiryConversionColors.subHeading} mt={2} lh={1.3}>
                  {card.label === "DSO DAYS" ? "\u00a0" : `${formatPct(card.pct)}%`}
                </Text>
                {card.label === "180+ DAYS" && card.pct > 0 ? (
                  <Text size="10px" fw={600} c="#EF4444" mt={2}>
                    High risk
                  </Text>
                ) : null}
              </Box>
            );
          })}
        </Box>
        </Box>

        {error ? (
          <Alert color="red" title="Error">
            {error}
          </Alert>
        ) : null}

        <Box className="co-ostd-jakarta-values">
        <Box
          style={{
            background: "#FFFFFF",
            border: "1px solid #E9ECEF",
            borderRadius: 10,
            overflow: "hidden",
            boxShadow: "0 1px 2px rgba(16, 24, 40, 0.04)",
           marginLeft: 10,
           marginRight: 10,
          }}
        >
          <Box
            className="co-ec-table"
            style={{ overflow: "auto", maxHeight: TABLE_SCROLL_MAX_HEIGHT, scrollBehavior: "smooth" }}
          >
            <Table
              striped={false}
              withColumnBorders={false}
              withRowBorders={false}
              highlightOnHover
              highlightOnHoverColor={OSTD_LIST_HEAD_BG}
              verticalSpacing={11}
              horizontalSpacing={8}
              miw={isMobile ? 960 : 1100}
              style={{ tableLayout: "auto", width: "100%" }}
            >
              <Table.Thead style={{ position: "sticky", top: 0, zIndex: 2 }}>
                <Table.Tr>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.send,
                      ...stickySendCol(OSTD_LIST_HEAD_BG, 4),
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                    }}
                  >
                    SEND
                    <br />
                    EMAIL
                  </Table.Th>
                  <Table.Th
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.customer,
                      ...stickyCustomerCol(OSTD_LIST_HEAD_BG, 4),
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() =>
                      handleHeaderSort(aggregateBySalespersonList ? "salesperson" : "customer_name")
                    }
                  >
                    {aggregateBySalespersonList ? "Salesperson" : "Customer"}
                    {outstandingSortMark(
                      sort,
                      aggregateBySalespersonList ? "salesperson" : "customer_name",
                    )}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.creditDays,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("credit_days")}
                  >
                    Credit Days{outstandingSortMark(sort, "credit_days")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.creditLimit,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("credit_amount")}
                  >
                    Credit Limit{outstandingSortMark(sort, "credit_amount")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.outstanding,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("outstanding")}
                  >
                    Outstanding{outstandingSortMark(sort, "outstanding")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.unadjust,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("unadjust")}
                  >
                    Unadjusted Credit{outstandingSortMark(sort, "unadjust")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.netOutstanding,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("net_outstanding")}
                  >
                    Net Outstanding{outstandingSortMark(sort, "net_outstanding")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.overdue,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("overdue")}
                  >
                    Overdue{outstandingSortMark(sort, "overdue")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.aging,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("days_1_30")}
                  >
                    1-30{outstandingSortMark(sort, "days_1_30")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.aging,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("days_31_60")}
                  >
                    31-60{outstandingSortMark(sort, "days_31_60")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.aging,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("days_61_90")}
                  >
                    61-90{outstandingSortMark(sort, "days_61_90")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.aging,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("days_90_180")}
                  >
                    90-180{outstandingSortMark(sort, "days_90_180")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.aging,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("days_180_plus")}
                  >
                    180+{outstandingSortMark(sort, "days_180_plus")}
                  </Table.Th>
                  <Table.Th
                    ta="center"
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...col.risk,
                      background: OSTD_LIST_HEAD_BG,
                      padding: "10px 8px",
                      borderBottom: `1px solid ${OSTD_LIST_LINE}`,
                      cursor: "pointer",
                    }}
                    onClick={() => handleHeaderSort("risk")}
                  >
                    Risk{outstandingSortMark(sort, "risk")}
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {isLoading ? (
                  <Table.Tr>
                    <Table.Td colSpan={14}>
                      <Group justify="center" py="md">
                        <Loader size="sm" color="#153F72" />
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ) : rows.length === 0 ? (
                  <Table.Tr>
                    <Table.Td colSpan={14}>
                      <Text ta="center" py="sm" size="sm" c={enquiryConversionColors.subHeading}>
                        {activeBucketFilter
                          ? "No customers with an amount in this bucket on this page."
                          : "No records found"}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ) : (
                  rows.map((row: CustomerOutstandingVsOverdueItem) => {
                    const days61_90 = toNumber(row.days_61_90 ?? row.days_61_plus);
                    const riskUpper = String(row.risk || "LOW").toUpperCase();
                    const days90_180 = toNumber(row.days_90_180);
                    const days180_plus = toNumber(row.days_180_plus);
                    const highlight61_90 =
                      days61_90 > 0 && (riskUpper === "HIGH" || riskUpper === "MEDIUM");
                    const highlightAged =
                      (days90_180 > 0 || days180_plus > 0) &&
                      (riskUpper === "HIGH" || riskUpper === "MEDIUM");
                    const rp = riskPillStyle(row.risk);
                    const salespersonCustomerCount = toNumber(row.customer_count);
                    const salespersonCustomerLabel =
                      salespersonCustomerCount > 0
                        ? `${formatCount(salespersonCustomerCount)} customer${
                            salespersonCustomerCount === 1 ? "" : "s"
                          }`
                        : row.customer_name?.trim() || "—";
                    return (
                      <Table.Tr key={`${row.customer_code}-${row.sno}`}>
                        <Table.Td
                          ta="center"
                          style={{
                            ...ostdListTd(),
                            ...col.send,
                            ...stickySendCol("#fff", 1),
                            padding: "11px 8px",
                          }}
                        >
                          <Tooltip label="Send Email" position="top" withArrow>
                            <ActionIcon
                              variant="light"
                              color="#105476"
                              size="sm"
                              aria-label={`Send outstanding email for ${row.customer_name}`}
                              onClick={() => {
                                setEmailIsSalesperson(aggregateBySalespersonList);
                                setEmailRow(row);
                              }}
                            >
                              <IconSend size={16} />
                            </ActionIcon>
                          </Tooltip>
                        </Table.Td>
                        <Table.Td
                          style={{
                            ...ostdListTd({ verticalAlign: "top", padding: "11px 12px" }),
                            ...col.customer,
                            ...stickyCustomerCol("#fff", 1),
                          }}
                        >
                          {aggregateBySalespersonList ? (
                            <Group gap={6} align="flex-start" wrap="wrap">
                              <Stack gap={6} style={{ flex: "1 1 0", minWidth: 0, maxWidth: "100%" }}>
                                <UnstyledButton
                                  type="button"
                                  onClick={() => void openDrawerForSalesperson(row)}
                                  style={{
                                    textAlign: "left",
                                    width: "100%",
                                    cursor: "pointer",
                                    borderRadius: 6,
                                  }}
                                >
                                  <Text
                                    {...OSTD_ENQUIRY_COL_PRIMARY_TEXT}
                                  style={{ wordBreak: "break-word", minWidth: 0 }}
                                >
                                  {row.salesperson || "—"}
                                  </Text>
                                </UnstyledButton>
                                <UnstyledButton
                                  type="button"
                                  onClick={() => void openDrawerForSalesperson(row)}
                                  style={{
                                    textAlign: "left",
                                    width: "100%",
                                    cursor: "pointer",
                                    borderRadius: 4,
                                  }}
                                >
                                  <Text
                                    {...OSTD_ENQUIRY_COL_PRIMARY_TEXT}
                                    c="#105476"
                                    style={{ wordBreak: "break-word" }}
                                  >
                                    {salespersonCustomerLabel}
                                  </Text>
                                </UnstyledButton>
                              </Stack>
                              <Group gap={4} wrap="wrap">
                                {(row.status_tags || []).map((tag) => {
                                  const st = statusTagStyle(tag);
                                  return (
                                    <Box
                                      key={`${row.customer_code}-${tag}-sp`}
                                      style={{
                                        display: "inline-block",
                                        padding: "2px 8px",
                                        borderRadius: 4,
                                        background: st.bg,
                                        color: st.fg,
                                        fontSize: 10,
                                        fontWeight: st.fw,
                                        letterSpacing: "0.02em",
                                        textTransform: "uppercase",
                                      }}
                                    >
                                      {tag}
                                    </Box>
                                  );
                                })}
                              </Group>
                            </Group>
                          ) : (
                            <Group gap={6} align="flex-start" wrap="wrap">
                              <UnstyledButton
                                type="button"
                                onClick={() => openDrawerForCustomerDocs(row)}
                                style={{
                                  flex: "1 1 0",
                                  minWidth: 0,
                                  maxWidth: "100%",
                                  textAlign: "left",
                                  cursor: "pointer",
                                  borderRadius: 6,
                                }}
                              >
                                <Text
                                  {...OSTD_ENQUIRY_COL_PRIMARY_TEXT}
                                  c="#105476"
                                  style={{ wordBreak: "break-word", minWidth: 0 }}
                                >
                                  {row.customer_name}
                                </Text>
                              </UnstyledButton>
                              <Group gap={4} wrap="wrap">
                                {(row.status_tags || []).map((tag) => {
                                  const st = statusTagStyle(tag);
                                  return (
                                    <Box
                                      key={`${row.customer_code}-${tag}`}
                                      style={{
                                        display: "inline-block",
                                        padding: "2px 8px",
                                        borderRadius: 4,
                                        background: st.bg,
                                        color: st.fg,
                                        fontSize: 10,
                                        fontWeight: st.fw,
                                        letterSpacing: "0.02em",
                                        textTransform: "uppercase",
                                      }}
                                    >
                                      {tag}
                                    </Box>
                                  );
                                })}
                              </Group>
                            </Group>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.creditDays, whiteSpace: "nowrap" }}>
                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                            {formatDaysCell(creditDaysOf(row))}
                          </Text>
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.creditLimit, whiteSpace: "nowrap" }}>
                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                            {formatAmountCell(row.credit_amount, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                          </Text>
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.outstanding, whiteSpace: "nowrap" }}>
                          {aggregateBySalespersonList ? (
                            <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                              {formatAmount(row.outstanding)}
                            </Text>
                          ) : (
                            <UnstyledButton
                              type="button"
                              onClick={() => openDrawerForCustomerDocs(row)}
                              style={OSTD_AMOUNT_BUTTON_STYLE}
                            >
                              <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                {formatAmount(row.outstanding)}
                              </Text>
                            </UnstyledButton>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.unadjust, whiteSpace: "nowrap" }}>
                          {aggregateBySalespersonList ? (
                            <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                              {formatAmountCell(row.unadjust, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                            </Text>
                          ) : (
                            <UnstyledButton
                              type="button"
                              onClick={() => openDrawerForCustomerDocs(row, "unadjust")}
                              style={OSTD_AMOUNT_BUTTON_STYLE}
                            >
                              <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                {formatAmountCell(row.unadjust, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                              </Text>
                            </UnstyledButton>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.netOutstanding, whiteSpace: "nowrap" }}>
                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                            {formatAmount(row.net_outstanding)}
                          </Text>
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.overdue, whiteSpace: "nowrap" }}>
                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                            {formatAmountCell(row.overdue, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                          </Text>
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.aging, whiteSpace: "nowrap" }}>
                          {aggregateBySalespersonList ? (
                            <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                              {formatAmountCell(row.days_1_30, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                            </Text>
                          ) : (
                            <UnstyledButton
                              type="button"
                              onClick={() => openDrawerForCustomerDocs(row, "days_1_30")}
                              style={OSTD_AMOUNT_BUTTON_STYLE}
                            >
                              <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                {formatAmountCell(row.days_1_30, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                              </Text>
                            </UnstyledButton>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.aging, whiteSpace: "nowrap" }}>
                          {aggregateBySalespersonList ? (
                            <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                              {formatAmountCell(row.days_31_60, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                            </Text>
                          ) : (
                            <UnstyledButton
                              type="button"
                              onClick={() => openDrawerForCustomerDocs(row, "days_31_60")}
                              style={OSTD_AMOUNT_BUTTON_STYLE}
                            >
                              <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                {formatAmountCell(row.days_31_60, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                              </Text>
                            </UnstyledButton>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.aging, whiteSpace: "nowrap" }}>
                          {aggregateBySalespersonList ? (
                            <Text
                              {...OSTD_TABLE_VALUE_TEXT}
                              c={highlight61_90 ? "#EF4444" : OSTD_LIST_INK}
                              style={ostdTableValueNumericStyle}
                            >
                              {formatAmountCell(row.days_61_90 ?? row.days_61_plus, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                            </Text>
                          ) : (
                            <UnstyledButton
                              type="button"
                              onClick={() => openDrawerForCustomerDocs(row, "days_61_90")}
                              style={OSTD_AMOUNT_BUTTON_STYLE}
                            >
                              <Text
                                {...OSTD_TABLE_VALUE_TEXT}
                                c={highlight61_90 ? "#EF4444" : "#105476"}
                                style={ostdTableValueNumericStyle}
                              >
                                {formatAmountCell(row.days_61_90 ?? row.days_61_plus, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                              </Text>
                            </UnstyledButton>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.aging, whiteSpace: "nowrap" }}>
                          {aggregateBySalespersonList ? (
                            <Text
                              {...OSTD_TABLE_VALUE_TEXT}
                              c={highlightAged ? "#EF4444" : OSTD_LIST_INK}
                              style={ostdTableValueNumericStyle}
                            >
                              {formatAmountCell(row.days_90_180, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                            </Text>
                          ) : (
                            <UnstyledButton
                              type="button"
                              onClick={() => openDrawerForCustomerDocs(row, "days_90_180")}
                              style={OSTD_AMOUNT_BUTTON_STYLE}
                            >
                              <Text
                                {...OSTD_TABLE_VALUE_TEXT}
                                c={highlightAged ? "#EF4444" : "#105476"}
                                style={ostdTableValueNumericStyle}
                              >
                                {formatAmountCell(row.days_90_180, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                              </Text>
                            </UnstyledButton>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.aging, whiteSpace: "nowrap" }}>
                          {aggregateBySalespersonList ? (
                            <Text
                              {...OSTD_TABLE_VALUE_TEXT}
                              c={highlightAged ? "#EF4444" : OSTD_LIST_INK}
                              style={ostdTableValueNumericStyle}
                            >
                              {formatAmountCell(row.days_180_plus, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                            </Text>
                          ) : (
                            <UnstyledButton
                              type="button"
                              onClick={() => openDrawerForCustomerDocs(row, "days_180_plus")}
                              style={OSTD_AMOUNT_BUTTON_STYLE}
                            >
                              <Text
                                {...OSTD_TABLE_VALUE_TEXT}
                                c={highlightAged ? "#EF4444" : "#105476"}
                                style={ostdTableValueNumericStyle}
                              >
                                {formatAmountCell(row.days_180_plus, amountCountryCode, displayCurrencyCode, branchCountryCode)}
                              </Text>
                            </UnstyledButton>
                          )}
                        </Table.Td>
                        <Table.Td ta="center" style={{ ...ostdListTd(), ...col.risk, whiteSpace: "nowrap" }}>
                          <Box
                            style={{
                              display: "inline-block",
                              padding: "4px 10px",
                              borderRadius: 9999,
                              background: rp.bg,
                              color: rp.fg,
                              border: rp.border,
                              fontSize: 10,
                              fontWeight: 500,
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                            }}
                          >
                            {row.risk || "LOW"}
                          </Box>
                        </Table.Td>
                      </Table.Tr>
                    );
                  })
                )}
              </Table.Tbody>
            </Table>
          </Box>
        </Box>

        <Group
          justify="space-between"
          gap={8}
          style={{ padding: "10px 70px 0 16px" }}
        >
          <Text fz={11} fw={600} c={enquiryConversionColors.subHeading}>
            Showing {formatCount(Math.min(total, index + 1))}-
            {formatCount(Math.min(total, index + PAGE_SIZE))} of{" "}
            {formatCount(total)}
          </Text>
          <Group gap={6}>
            <Button
              size="compact-sm"
              variant="default"
              leftSection={<IconChevronLeft size={14} />}
              disabled={index <= 0 || isLoading}
              onClick={() => setIndex((prev) => Math.max(0, prev - PAGE_SIZE))}
            >
              Prev
            </Button>
            <Text fz={11} fw={500} c={enquiryConversionColors.heading} style={{ minWidth: 72, textAlign: "center" }}>
              Page {currentPage}/{totalPages}
            </Text>
            <Button
              size="compact-sm"
              variant="default"
              rightSection={<IconChevronRight size={14} />}
              disabled={index + PAGE_SIZE >= total || isLoading}
              onClick={() => setIndex((prev) => prev + PAGE_SIZE)}
            >
              Next
            </Button>
          </Group>
        </Group>
        </Box>
      </Stack>

      <Drawer
        opened={drawerOpened}
        onClose={closeDrawer}
        position="right"
        size="75%"
        padding={0}
        offset={8}
        radius="md"
        zIndex={400}
        withOverlay
        overlayProps={{ opacity: 0.35, blur: 2 }}
        styles={{
          header: { display: "none" },
          body: { padding: 0, height: "100%" },
          content: {
            borderLeft: "1px solid #E2E8F0",
            boxShadow: "-8px 0 24px rgba(15, 23, 42, 0.08)",
            background: "#F9FAFB",
            minWidth: "75%",
            width: "75%",
          },
        }}
      >
        <Box
          className="co-ostd-jakarta-values"
          style={{
            display: "flex",
            flexDirection: "column",
            height: "100vh",
            maxHeight: "100%",
          }}
        >
          <Box
            px={20}
            py={14}
            style={{
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
              background: "#FFFFFF",
              borderBottom: "1px solid #EEF2F7",
            }}
          >
            <Group gap={10} wrap="nowrap" align="center" style={{ minWidth: 0, flex: 1 }}>
              <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Back" onClick={handleDrawerBack}>
                <IconChevronLeft size={18} stroke={2} />
              </ActionIcon>
              <Text fw={600} fz={14} c="#0F172A" truncate style={{ minWidth: 0 }}>
                {drawerTitle}
              </Text>
            </Group>
            <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Close drawer" onClick={closeDrawer}>
              <IconX size={18} stroke={2} />
            </ActionIcon>
          </Box>

          <ScrollArea className="outstanding-drawer-scroll" type="scroll" scrollbarSize={8} style={{ flex: 1, minHeight: 0 }}>
            <Stack gap="md" p={20} pb={12}>
              {drawerLoading && !drawerHasContent ? (
                <Group justify="center" py="xl">
                  <Loader color="#101C2E" />
                </Group>
              ) : drawerError ? (
                <Alert color="red" title="Error">
                  {drawerError}
                </Alert>
              ) : isCustomerDocDrawer && drawerDocsResponse ? (
                <>
                  {(() => {
                    const cust = drawerDocsResponse.customer;
                    const docCurrency = resolveBranchCurrency(
                      drawerDocsResponse.summary?.currency
                    );
                    const bucketNote = drawerDocsResponse.bucket_label
                      ? ` · ${drawerDocsResponse.bucket_label} documents`
                      : "";
                    const filteredDocCount = drawerDocsResponse.total ?? 0;
                    const docBucketFilterValue =
                      drawerDetailMode?.type === "customer"
                        ? drawerDetailMode.bucket || ""
                        : "";
                    return (
                      <>
                        <Flex gap={10} style={{ width: "100%" }}>
                          <Box
                            px={12}
                            py={10}
                            style={{
                              width: "100%",
                              background: "#FFFFFF",
                              border: "1px solid #E2E8F0",
                              borderRadius: 8,
                              flex: 1.5,
                            }}
                          >
                            <Text fz={11} fw={600} c="#94A3B8" tt="uppercase" mb={4}>
                              Customer
                            </Text>
                            <Text fw={600} fz={14} c="#0F172A" lineClamp={2}>
                              {cust.customer_name}
                            </Text>
                            <Text fz={12} fw={500} c="#64748B" mt={2} lineClamp={1}>
                              {cust.customer_code}
                              {cust.salesperson ? ` · ${cust.salesperson}` : ""}
                              {cust.location ? ` · ${cust.location}` : ""}
                            </Text>
                            <Text fz={12} fw={500} c="#64748B" mt={4}>
                              Credit {formatDaysCell(cust.credit_days)} days · Limit{" "}
                              {formatAmountCell(
                                cust.credit_amount,
                                amountCountryCode,
                                docCurrency,
                                branchCountryCode
                              )}
                            </Text>
                          </Box>
                          <Stack gap={5} style={{ width: "100%", flex: 3 }}>
                            <Group
                              gap={5}
                              wrap="nowrap"
                              align="stretch"
                              style={{ width: "100%" }}
                            >
                              {[
                                { label: "Outstanding", value: cust.outstanding },
                                { label: "Unadjust", value: cust.unadjust },
                                { label: "Net", value: cust.net_outstanding },
                                { label: "Overdue", value: cust.overdue },
                              ].map((card) => (
                                <Box
                                  key={card.label}
                                  px={10}
                                  py={10}
                                  style={{
                                    flex: "1 1 0",
                                    minWidth: 0,
                                    background: "#FFFFFF",
                                    border: "1px solid #E2E8F0",
                                    borderRadius: 8,
                                  }}
                                >
                                  <Text fz={10} fw={600} c="#94A3B8" tt="uppercase">
                                    {card.label}
                                  </Text>
                                  <Text fz={13} fw={600} c="#0F172A" mt={6}>
                                    {formatAmountCell(
                                      card.value,
                                      amountCountryCode,
                                      docCurrency,
                                      branchCountryCode
                                    )}
                                  </Text>
                                </Box>
                              ))}
                            </Group>
                            <Group
                              gap={5}
                              wrap="nowrap"
                              align="stretch"
                              style={{ width: "100%" }}
                            >
                              {[
                                { label: "1-30", value: cust.days_1_30 },
                                { label: "31-60", value: cust.days_31_60 },
                                { label: "61-90", value: cust.days_61_90 },
                                { label: "90-180", value: cust.days_90_180 },
                                { label: "180+", value: cust.days_180_plus },
                              ].map((card) => (
                                <Box
                                  key={card.label}
                                  px={10}
                                  py={10}
                                  style={{
                                    flex: "1 1 0",
                                    minWidth: 0,
                                    background: "#FFFFFF",
                                    border: "1px solid #E2E8F0",
                                    borderRadius: 8,
                                  }}
                                >
                                  <Text fz={10} fw={600} c="#94A3B8" tt="uppercase">
                                    {card.label}
                                  </Text>
                                  <Text fz={13} fw={600} c="#0F172A" mt={6}>
                                    {formatAmountCell(
                                      card.value,
                                      amountCountryCode,
                                      docCurrency,
                                      branchCountryCode
                                    )}
                                  </Text>
                                </Box>
                              ))}
                            </Group>
                          </Stack>
                        </Flex>
                        <Text fz={13} fw={500} c="#64748B">
                          As of {drawerDocsResponse.as_of ?? "—"} ·{" "}
                          {formatCount(filteredDocCount)} open invoices
                          {bucketNote}
                        </Text>
                        <Box style={{ position: "relative" }}>
                          <LoadingOverlay
                            visible={drawerLoading}
                            overlayProps={{ opacity: 0.28 }}
                            loaderProps={{ size: "sm", color: "#101C2E" }}
                            zIndex={3}
                          />
                          <Box
                            style={{
                              background: enquiryConversionColors.panelBg,
                              border: `1px solid ${enquiryConversionColors.panelBorder}`,
                              borderRadius: enquiryConversionColors.radius,
                              boxShadow: enquiryConversionColors.shadow,
                              overflow: "hidden",
                            }}
                          >
                            <Box
                              className="co-ec-drawer-table"
                              style={{ overflow: "auto", maxHeight: TABLE_SCROLL_MAX_HEIGHT }}
                            >
                              <Table
                                striped={false}
                                highlightOnHover
                                verticalSpacing={10}
                                horizontalSpacing="md"
                                miw={1050}
                                style={{ tableLayout: "fixed", width: "100%" }}
                              >
                                <Table.Thead
                                  style={{
                                    position: "sticky",
                                    top: 0,
                                    zIndex: 2,
                                    background: "#F8FAFC",
                                  }}
                                >
                                  <Table.Tr
                                    style={{
                                      background: "#F8FAFC",
                                      borderBottom: "1px solid #E9ECEF",
                                    }}
                                  >
                                    {[
                                      "Document",
                                      "Date",
                                      "Age",
                                      "Type",
                                      "Branch",
                                      "Original Doc Amount",
                                      docBucketFilterValue === "unadjust" ? "Unadjusted Credit" : "Outstanding",
                                      "Overdue",
                                    ].map((h) => (
                                      <Table.Th
                                        key={h}
                                        ta={
                                          h === "Document" || h === "Type" || h === "Branch"
                                            ? "left"
                                            : "center"
                                        }
                                        fz={10}
                                        fw={500}
                                        c="#94A3B8"
                                        tt="uppercase"
                                        style={{
                                          ...hdr,
                                          verticalAlign: "middle",
                                          minWidth:
                                            h === "Original Doc Amount" ||
                                            h === "Outstanding" ||
                                            h === "Unadjusted Credit" ||
                                            h === "Overdue"
                                              ? 150
                                              : undefined,
                                        }}
                                      >
                                        {h}
                                      </Table.Th>
                                    ))}
                                    <Table.Th
                                      ta="left"
                                      fz={10}
                                      fw={500}
                                      c="#94A3B8"
                                      tt="uppercase"
                                      style={{ ...hdr, verticalAlign: "middle", minWidth: 120 }}
                                    >
                                      <Select
                                        size="xs"
                                        radius={4}
                                        aria-label="Filter by bucket"
                                        data={[
                                          { value: "", label: "Bucket: All" },
                                          { value: "days_1_30", label: "1-30 days" },
                                          { value: "days_31_60", label: "31-60 days" },
                                          { value: "days_61_90", label: "61-90 days" },
                                          { value: "days_90_180", label: "90-180 days" },
                                          { value: "days_180_plus", label: "180+ days" },
                                          ...(docBucketFilterValue === "unadjust"
                                            ? [{ value: "unadjust", label: "Unadjusted Credit" }]
                                            : []),
                                        ]}
                                        value={docBucketFilterValue}
                                        onChange={(value) =>
                                          applyDrawerDocBucketFilter(value || null)
                                        }
                                        allowDeselect={false}
                                        styles={{
                                          dropdown: {
                                            zIndex: 400,
                                          },
                                          input: {
                                            fontSize: 10,
                                            fontWeight: 600,
                                            textTransform: "uppercase",
                                            color: "#64748B",
                                            minHeight: 26,
                                            height: 26,
                                          },
                                        }}
                                      />
                                    </Table.Th>
                                  </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                  {(drawerDocsResponse.data || []).length === 0 ? (
                                    <Table.Tr>
                                      <Table.Td colSpan={9}>
                                        <Text ta="center" py="sm" fz={13} fw={500} c="#64748B">
                                          No documents found
                                        </Text>
                                      </Table.Td>
                                    </Table.Tr>
                                  ) : (
                                    (drawerDocsResponse.data || []).map((doc) => {
                                      const canOpenDoc = outstandingDocHasNavTarget(doc);
                                      return (
                                      <Table.Tr key={`doc-${doc.sno}-${doc.document_no}`}>
                                        <Table.Td>
                                          {canOpenDoc ? (
                                            <UnstyledButton
                                              type="button"
                                              onClick={() => {
                                                if (drawerDetailMode?.type !== "customer") return;
                                                const returnToState: RouteState = {
                                                  company,
                                                  location: filters.location || null,
                                                  branch_code: filters.branch_code,
                                                  trade: filters.trade || null,
                                                  service: filters.service || null,
                                                  salesman: filters.salesman || null,
                                                  customer_name: filters.customer_name || null,
                                                  risk: filters.risk || null,
                                                  listIndex: index,
                                                  aggregateBySalespersonList,
                                                  activeBucketFilter,
                                                  sortBy: sort?.key ?? null,
                                                  sortDir: sort?.dir ?? null,
                                                  restoreDocsDrawer: {
                                                    customerCode: drawerDetailMode.customerCode,
                                                    customerName: drawerDetailMode.customerName,
                                                    bucket: drawerDetailMode.bucket ?? null,
                                                    ...(drawerDetailMode.returnTo
                                                      ? { returnTo: drawerDetailMode.returnTo }
                                                      : {}),
                                                    drawerIndex,
                                                    drawerTitle,
                                                  },
                                                };
                                                void openOutstandingDocument(
                                                  navigate,
                                                  doc,
                                                  returnToState
                                                );
                                              }}
                                              style={{
                                                textAlign: "left",
                                                cursor: "pointer",
                                                borderRadius: 4,
                                              }}
                                            >
                                              <Text
                                                {...OSTD_ENQUIRY_COL_PRIMARY_TEXT}
                                                c="#105476"
                                                style={{ textDecoration: "underline" }}
                                              >
                                                {doc.document_no || "—"}
                                              </Text>
                                            </UnstyledButton>
                                          ) : (
                                            <Text {...OSTD_ENQUIRY_COL_PRIMARY_TEXT}>
                                              {doc.document_no || "—"}
                                            </Text>
                                          )}
                                        </Table.Td>
                                        <Table.Td ta="center">
                                          <Text {...OSTD_TABLE_VALUE_TEXT}>
                                            {doc.doc_date || "—"}
                                          </Text>
                                        </Table.Td>
                                        <Table.Td ta="center">
                                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                            {formatCount(doc.age_days)}
                                          </Text>
                                        </Table.Td>
                                        <Table.Td>
                                          <Text {...OSTD_TABLE_VALUE_TEXT} tt="capitalize">
                                            {(doc.kind || "—").replace(/_/g, " ")}
                                          </Text>
                                        </Table.Td>
                                        <Table.Td>
                                          <Text {...OSTD_TABLE_VALUE_TEXT}>
                                            {doc.location || doc.branch_code || "—"}
                                          </Text>
                                        </Table.Td>
                                        <Table.Td ta="center">
                                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                            {formatAmountCell(
                                              doc.original_doc_amount,
                                              amountCountryCode,
                                              docCurrency,
                                              branchCountryCode
                                            )}
                                          </Text>
                                        </Table.Td>
                                        <Table.Td ta="center">
                                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                            {formatAmountCell(
                                              doc.outstanding,
                                              amountCountryCode,
                                              docCurrency,
                                              branchCountryCode
                                            )}
                                          </Text>
                                        </Table.Td>
                                        <Table.Td ta="center">
                                          <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                            {formatAmountCell(
                                              doc.overdue,
                                              amountCountryCode,
                                              docCurrency,
                                              branchCountryCode
                                            )}
                                          </Text>
                                        </Table.Td>
                                        <Table.Td>
                                          <Text {...OSTD_TABLE_VALUE_TEXT}>
                                            {doc.bucket_label || "—"}
                                          </Text>
                                        </Table.Td>
                                      </Table.Tr>
                                      );
                                    })
                                  )}
                                </Table.Tbody>
                              </Table>
                            </Box>
                          </Box>
                        </Box>
                      </>
                    );
                  })()}
                </>
              ) : (
                <>
                  <Text fz={13} fw={500} c="#64748B">
                    As of {drawerResponse?.as_of ?? "—"} · Total AR{" "}
                    {formatAmount(drawerResponse?.summary?.total_outstanding)} ·{" "}
                    {formatCount(drawerResponse?.summary?.open_invoices)} open invoices
                  </Text>
                  <Box style={{ position: "relative" }}>
                    <LoadingOverlay
                      visible={drawerLoading && !!drawerResponse}
                      overlayProps={{ opacity: 0.28 }}
                      loaderProps={{ size: "sm", color: "#101C2E" }}
                      zIndex={3}
                    />
                    <Box
                      style={{
                        background: enquiryConversionColors.panelBg,
                        border: `1px solid ${enquiryConversionColors.panelBorder}`,
                        borderRadius: enquiryConversionColors.radius,
                        boxShadow: enquiryConversionColors.shadow,
                        overflow: "hidden",
                      }}
                    >
                      <Box
                        className="co-ec-drawer-table"
                        style={{ overflow: "auto", maxHeight: TABLE_SCROLL_MAX_HEIGHT }}
                      >
                      <Table
                        striped={false}
                        highlightOnHover
                        verticalSpacing={10}
                        horizontalSpacing="md"
                        miw={1400}
                        style={{ tableLayout: "fixed", width: "100%" }}
                      >
                        <Table.Thead style={{ position: "sticky", top: 0, zIndex: 2, background: "#F8FAFC" }}>
                          <Table.Tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E9ECEF" }}>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.send, verticalAlign: "middle", paddingInline: 4 }}
                            >
                              SEND
                              <br />
                              EMAIL
                            </Table.Th>
                            <Table.Th
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.customer, verticalAlign: "middle" }}
                            >
                              Customer
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.creditDays, verticalAlign: "middle" }}
                            >
                              Credit Days
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.creditLimit, verticalAlign: "middle" }}
                            >
                              Credit Limit
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.outstanding, verticalAlign: "middle" }}
                            >
                              Outstanding
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.unadjust, verticalAlign: "middle" }}
                            >
                              Unadjusted Credit
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.netOutstanding, verticalAlign: "middle" }}
                            >
                              Net Outstanding
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.overdue, verticalAlign: "middle" }}
                            >
                              Overdue
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.aging, verticalAlign: "middle" }}
                            >
                              1-30
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.aging, verticalAlign: "middle" }}
                            >
                              31-60
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.aging, verticalAlign: "middle" }}
                            >
                              61-90
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.aging, verticalAlign: "middle" }}
                            >
                              90-180
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.aging, verticalAlign: "middle" }}
                            >
                              180+
                            </Table.Th>
                            <Table.Th
                              ta="center"
                              fz={10}
                              fw={500}
                              c="#94A3B8"
                              tt="uppercase"
                              style={{ ...hdr, ...col.risk, verticalAlign: "middle" }}
                            >
                              Risk
                            </Table.Th>
                          </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                          {(drawerResponse?.data || []).length === 0 ? (
                            <Table.Tr>
                              <Table.Td colSpan={14}>
                                <Text ta="center" py="sm" fz={13} fw={500} c="#64748B">
                                  No records found
                                </Text>
                              </Table.Td>
                            </Table.Tr>
                          ) : (
                            (drawerResponse?.data || []).map((drow: CustomerOutstandingVsOverdueItem) => {
                              const days61_90d = toNumber(drow.days_61_90 ?? drow.days_61_plus);
                              const riskUpperd = String(drow.risk || "LOW").toUpperCase();
                              const days90_180d = toNumber(drow.days_90_180);
                              const days180_plusd = toNumber(drow.days_180_plus);
                              const highlight61_90d =
                                days61_90d > 0 && (riskUpperd === "HIGH" || riskUpperd === "MEDIUM");
                              const highlightAgedd =
                                (days90_180d > 0 || days180_plusd > 0) &&
                                (riskUpperd === "HIGH" || riskUpperd === "MEDIUM");
                              const rpd = riskPillStyle(drow.risk);
                              return (
                                <Table.Tr key={`drawer-${drow.sno}-${drow.customer_code}`}>
                                  <Table.Td ta="center" style={{ ...col.send, verticalAlign: "middle", paddingInline: 4 }}>
                                    <Tooltip label="Send Email" position="top" withArrow>
                                      <ActionIcon
                                        variant="light"
                                        color="#105476"
                                        size="sm"
                                        aria-label={`Send outstanding email for ${drow.customer_name}`}
                                        onClick={() => {
                                          setEmailIsSalesperson(false);
                                          setEmailRow(drow);
                                        }}
                                      >
                                        <IconSend size={16} />
                                      </ActionIcon>
                                    </Tooltip>
                                  </Table.Td>
                                  <Table.Td style={{ ...col.customer, verticalAlign: "top" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          null,
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={{
                                        textAlign: "left",
                                        width: "100%",
                                        cursor: "pointer",
                                        borderRadius: 6,
                                      }}
                                    >
                                      <Text
                                        {...OSTD_ENQUIRY_COL_PRIMARY_TEXT}
                                        c="#105476"
                                        lineClamp={2}
                                        style={{ wordBreak: "break-word" }}
                                      >
                                        {drow.customer_name}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.creditDays, whiteSpace: "nowrap" }}>
                                    <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                      {formatDaysCell(creditDaysOf(drow))}
                                    </Text>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.creditLimit, whiteSpace: "nowrap" }}>
                                    <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                      {formatAmountCell(drow.credit_amount, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                    </Text>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.outstanding, whiteSpace: "nowrap" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          null,
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={OSTD_AMOUNT_BUTTON_STYLE}
                                    >
                                      <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                        {formatAmount(drow.outstanding)}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.unadjust, whiteSpace: "nowrap" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          "unadjust",
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={OSTD_AMOUNT_BUTTON_STYLE}
                                    >
                                      <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                        {formatAmountCell(drow.unadjust, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.netOutstanding, whiteSpace: "nowrap" }}>
                                    <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                      {formatAmount(drow.net_outstanding)}
                                    </Text>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.overdue, whiteSpace: "nowrap" }}>
                                    <Text {...OSTD_TABLE_VALUE_TEXT} style={ostdTableValueNumericStyle}>
                                      {formatAmountCell(drow.overdue, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                    </Text>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.aging, whiteSpace: "nowrap" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          "days_1_30",
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={OSTD_AMOUNT_BUTTON_STYLE}
                                    >
                                      <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                        {formatAmountCell(drow.days_1_30, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.aging, whiteSpace: "nowrap" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          "days_31_60",
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={OSTD_AMOUNT_BUTTON_STYLE}
                                    >
                                      <Text {...OSTD_TABLE_VALUE_TEXT} c="#105476" style={ostdTableValueNumericStyle}>
                                        {formatAmountCell(drow.days_31_60, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.aging, whiteSpace: "nowrap" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          "days_61_90",
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={OSTD_AMOUNT_BUTTON_STYLE}
                                    >
                                      <Text
                                        {...OSTD_TABLE_VALUE_TEXT}
                                        c={highlight61_90d ? "#EF4444" : "#105476"}
                                        style={ostdTableValueNumericStyle}
                                      >
                                        {formatAmountCell(drow.days_61_90 ?? drow.days_61_plus, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.aging, whiteSpace: "nowrap" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          "days_90_180",
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={OSTD_AMOUNT_BUTTON_STYLE}
                                    >
                                      <Text
                                        {...OSTD_TABLE_VALUE_TEXT}
                                        c={highlightAgedd ? "#EF4444" : "#105476"}
                                        style={ostdTableValueNumericStyle}
                                      >
                                        {formatAmountCell(drow.days_90_180, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.aging, whiteSpace: "nowrap" }}>
                                    <UnstyledButton
                                      type="button"
                                      onClick={() =>
                                        openDrawerForCustomerDocs(
                                          drow,
                                          "days_180_plus",
                                          drawerDetailMode?.type === "salesperson"
                                            ? {
                                                type: "salesperson",
                                                salespersonName: drawerDetailMode.salespersonName,
                                              }
                                            : undefined
                                        )
                                      }
                                      style={OSTD_AMOUNT_BUTTON_STYLE}
                                    >
                                      <Text
                                        {...OSTD_TABLE_VALUE_TEXT}
                                        c={highlightAgedd ? "#EF4444" : "#105476"}
                                        style={ostdTableValueNumericStyle}
                                      >
                                        {formatAmountCell(drow.days_180_plus, amountCountryCode, resolveBranchCurrency(drawerResponse?.summary?.currency), branchCountryCode)}
                                      </Text>
                                    </UnstyledButton>
                                  </Table.Td>
                                  <Table.Td ta="center" style={{ ...col.risk, whiteSpace: "nowrap" }}>
                                    <Box
                                      style={{
                                        display: "inline-block",
                                        padding: "4px 10px",
                                        borderRadius: 9999,
                                        background: rpd.bg,
                                        color: rpd.fg,
                                        border: rpd.border,
                                        fontSize: 10,
                                        fontWeight: 500,
                                        textTransform: "uppercase",
                                        letterSpacing: "0.04em",
                                      }}
                                    >
                                      {drow.risk || "LOW"}
                                    </Box>
                                  </Table.Td>
                                </Table.Tr>
                              );
                            })
                          )}
                        </Table.Tbody>
                      </Table>
                    </Box>
                  </Box>
                  </Box>
                </>
              )}
            </Stack>
          </ScrollArea>
          {drawerHasContent && !drawerError && drawerDetailMode ? (
            <Box
              px={20}
              py={14}
              pr={88}
              style={{
                flexShrink: 0,
                borderTop: "1px solid #EEF2F7",
                background: "#FFFFFF",
              }}
            >
              <Group justify="space-between" wrap="wrap" gap="sm">
                <Text fz={12} fw={500} c="#64748B">
                  Showing {formatCount(Math.min(drawerTotal, drawerIndex + 1))}-
                  {formatCount(Math.min(drawerTotal, drawerIndex + PAGE_SIZE))} of{" "}
                  {formatCount(drawerTotal)}
                </Text>
                <Group gap={6}>
                  <Button
                    size="compact-sm"
                    variant="default"
                    leftSection={<IconChevronLeft size={14} />}
                    disabled={drawerIndex <= 0 || drawerLoading}
                    onClick={() => setDrawerIndex((prev) => Math.max(0, prev - PAGE_SIZE))}
                  >
                    Prev
                  </Button>
                  <Text fz={12} fw={500} c="#0F172A" style={{ minWidth: 72, textAlign: "center" }}>
                    Page {drawerCurrentPage}/{drawerTotalPages}
                  </Text>
                  <Button
                    size="compact-sm"
                    variant="default"
                    rightSection={<IconChevronRight size={14} />}
                    disabled={drawerIndex + PAGE_SIZE >= drawerTotal || drawerLoading}
                    onClick={() => setDrawerIndex((prev) => prev + PAGE_SIZE)}
                  >
                    Next
                  </Button>
                </Group>
              </Group>
            </Box>
          ) : null}
        </Box>
      </Drawer>

      <CustomerOutstandingSendEmailModal
        opened={!!emailRow}
        onClose={() => setEmailRow(null)}
        row={emailRow}
        companyName={company}
        asOf={response?.as_of}
        isSalesperson={emailIsSalesperson}
        currency={displayCurrencyCode}
        filters={{
          location: filters.location,
          branch_code: filters.branch_code,
          trade: filters.trade,
          service: filters.service,
        }}
      />
      </Box>
    </MantineProvider>
  );
}

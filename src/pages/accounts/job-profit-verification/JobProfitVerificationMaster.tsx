import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { MRT_PaginationState } from "mantine-react-table";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  Grid,
  Group,
  HoverCard,
  Loader,
  MantineProvider,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowRight,
  IconChartBar,
  IconCheck,
  IconCircleCheck,
  IconCircleX,
  IconDownload,
  IconFilter,
  IconRefresh,
  IconSearch,
  IconStack2,
  IconX,
} from "@tabler/icons-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDebouncedValue } from "@mantine/hooks";
import dayjs from "dayjs";
import { apiCallProtected } from "../../../api/axios";
import { URL } from "../../../api/serverUrls";
import { API_HEADER } from "../../../store/storeKeys";
import {
  Dropdown,
  ERPListColumnHeaderFilter,
  ERPListFilterActionsFooter,
  ERPListPaginationFooter,
  ERPListScreen,
  ERPListStatPill,
  SearchableSelect,
  SingleDateInput,
  ToastNotification,
  erpListFilterFieldCellStyle,
  erpListFilterUnifiedMantineStyles,
  DEFAULT_ERP_LIST_THEME,
  erpListGeistMantineTheme,
  ERP_LIST_GEIST_ROOT_CLASS,
  erpListGeistRootTypography,
  erpListGeistSelectClassNames,
  erpToolbarOutlineButtonStyles,
  erpToolbarPrimaryButtonStyles,
  erpListThStyle,
  erpListDataRowProps,
  erpListBookingMasterDateTd,
  ERP_LIST_GEIST_MONO_CLASS,
  ERP_LIST_FILTER_FIELD_COL_SPAN,
  erpListStickyActionThStyle,
  erpListStickyActionTdStyle,
} from "../../../components";
import FormTextInput from "../../../components/FormTextInput";
import { JobProfitStatusPill } from "../../../components/JobProfitStatusPill";
import { useListFilterStore } from "../../../store/listFilterStore";
import useAuthStore from "../../../store/authStore";
import {
  bindMoneyWholeNumberMode,
  formatMoneyAmountForUi,
  isVietnamBranchFromUser,
} from "../../../utils/nonDecimalMoneyAmount";
import useDateFormat from "../../../hooks/useDateFormat";
import { getFilterBranchMasterOptions } from "../../../service/dashboard.service";
import { getDefaultBranchCurrencyFromUser } from "../../../utils/exchangeRateRoe";
import {
  canManageJobProfitBrokerage,
  canShowSalespersonVerify,
  getProfitStatusLabel,
  isAccountsProfitVerified,
  isSalespersonProfitVerified,
  normalizeProfitStatus,
  pickProfitHouseRecord,
  PROFIT_STATUS_FILTER_OPTIONS,
  runJobProfitAccountsVerify,
  runJobProfitHoldDecision,
  runJobProfitSalespersonVerify,
} from "../../../utils/jobProfitHouseVerification";

const LIST_KEY_VERIFICATION = "JOB_PROFIT_VERIFICATION_MASTER";
const LIST_KEY_APPROVAL = "JOB_PROFIT_VERIFICATION_APPROVAL";
/** Sticky right-pin widths for approval select + actions columns. */
const APPROVAL_SELECT_COL_WIDTH = 44;
const APPROVAL_ACTIONS_COL_WIDTH = 90;
/** Uniform approval data-row height; action icons fill row minus 6px padding. */
const APPROVAL_ROW_HEIGHT = 44;
const APPROVAL_ACTION_PAD = 6;
const APPROVAL_ACTION_INNER_HEIGHT = APPROVAL_ROW_HEIGHT - APPROVAL_ACTION_PAD * 2;
const APPROVAL_ACTION_ICON_SIZE = Math.round(APPROVAL_ACTION_INNER_HEIGHT * 0.6);

type JobProfitVerificationMode = "verification" | "approval";

type JobProfitVerificationListProps = {
  mode?: JobProfitVerificationMode;
};

const SERVICE_OPTIONS = [
  { value: "AIR", label: "AIR" },
  { value: "FCL", label: "FCL" },
  { value: "LCL", label: "LCL" },
] as const;

type HouseRow = {
  housing_id?: number;
  subjob_no?: string;
  house_no?: string;
  party_name?: string;
  quotation_id?: number;
  quotation_no?: string;
  quoted_revenue?: number;
  quoted_cost?: number;
  quoted_profit?: number;
  our_gp_pct?: number;
  our_profit?: number;
  our_revenue?: number;
  our_cost?: number;
  our_volume?: number;
};

type JobProfitRow = {
  sno?: number;
  consol_id?: number;
  mbl_no?: string;
  job_no?: string;
  job_date?: string;
  trade_code?: string;
  salesperson_name?: string;
  salesman_name?: string;
  service?: string;
  job_status?: string;
  status?: string;
  origin_code?: string;
  origin_name?: string;
  destination_code?: string;
  destination_name?: string;
  housing_id?: number;
  subjob_no?: string;
  house_no?: string;
  job?: string;
  party_code?: string;
  party_name?: string;
  agent_code?: string;
  agent_name?: string;
  house_freight?: string;
  tos_code?: string;
  quotation_id?: number | null;
  quotation_no?: string | null;
  enquiry_no?: string | null;
  enquiry_id?: number | null;
  quoted_revenue?: number;
  quoted_cost?: number;
  quoted_profit?: number;
  our_gp_pct?: number | null;
  our_volume?: number;
  our_teu?: number;
  our_revenue?: number;
  our_cost?: number;
  our_profit?: number;
  is_sales?: boolean;
  accounts_verified?: boolean;
  accounts_by?: string | null;
  accounts_at?: string | null;
  /** JPV row create time — shown under Sent to Accounts status. */
  created_at?: string | null;
  salesperson_verified?: boolean;
  has_verified_profit?: boolean;
  verified?: boolean;
  brokerage?: number | string | null;
  brokerage_remark?: string | null;
  confirmed_by?: string | null;
  confirmed_at?: string | null;
  verified_by?: string | null;
  verified_at?: string | null;
  hold_remark?: string | null;
  /** UserMaster names who can pricing-verify this house. */
  pricing_person?: string[] | null;
  /** @deprecated Nested houses — API now returns flat house rows. */
  houses?: HouseRow[];
};

type JobProfitVerificationFilters = {
  date_from: Date | null;
  date_to: Date | null;
  branch_code: string;
  job_id: string;
  service: string;
  status: string;
  origin_code: string;
  origin_port_label: string;
  destination_code: string;
  destination_name: string;
  salesperson: string;
  customer_code: string;
  customer_label: string;
};

type StoredFilters = Omit<
  JobProfitVerificationFilters,
  "date_from" | "date_to"
> & {
  date_from?: string | null;
  date_to?: string | null;
};

type JobProfitListResponse = {
  success?: boolean;
  total?: number;
  index?: number;
  limit?: number;
  message?: string;
  data?: JobProfitRow[];
  scope?: {
    role?: string;
    branch_code?: string;
    country_code?: string | null;
    salesperson_name?: string;
  };
};

type UserWithSalespersonFlag = {
  is_salesperson?: boolean;
};

function createDefaultFilters(
  mode: JobProfitVerificationMode = "verification",
): JobProfitVerificationFilters {
  return {
    date_from: dayjs().startOf("month").toDate(),
    date_to: dayjs().toDate(),
    branch_code: "",
    job_id: "",
    service: "",
    status: mode === "approval" ? "hold" : "",
    origin_code: "",
    origin_port_label: "",
    destination_code: "",
    destination_name: "",
    salesperson: "",
    customer_code: "",
    customer_label: "",
  };
}

function serializeFiltersForStore(
  filters: JobProfitVerificationFilters,
): StoredFilters {
  return {
    ...filters,
    date_from: filters.date_from
      ? dayjs(filters.date_from).format("YYYY-MM-DD")
      : null,
    date_to: filters.date_to
      ? dayjs(filters.date_to).format("YYYY-MM-DD")
      : null,
  };
}

function deserializeFiltersFromStore(
  stored: StoredFilters,
  mode: JobProfitVerificationMode = "verification",
): JobProfitVerificationFilters {
  const defaults = createDefaultFilters(mode);
  return {
    ...defaults,
    ...stored,
    date_from:
      stored.date_from === undefined
        ? defaults.date_from
        : stored.date_from
          ? dayjs(stored.date_from).toDate()
          : null,
    date_to:
      stored.date_to === undefined
        ? defaults.date_to
        : stored.date_to
          ? dayjs(stored.date_to).toDate()
          : null,
    status: mode === "approval" ? "hold" : (stored.status ?? defaults.status),
  };
}

function getUniqueCustomerNames(row: JobProfitRow): string[] {
  if (row.party_name?.trim()) {
    return [row.party_name.trim()];
  }
  const names = (row.houses ?? [])
    .map((house) => house.party_name?.trim())
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)];
}

function CustomerNamesDisplay({
  row,
  color,
  fontFamily,
}: {
  row: JobProfitRow;
  color: string;
  fontFamily: string;
}) {
  const names = getUniqueCustomerNames(row);
  if (names.length === 0) {
    return (
      <Text size="sm" c={color}>
        —
      </Text>
    );
  }

  const fullText = names.join(", ");
  const displayText =
    names.length <= 2 ? fullText : `${names.slice(0, 2).join(", ")}...`;

  if (names.length <= 2) {
    return (
      <Text size="sm" c={color}>
        {displayText}
      </Text>
    );
  }

  return (
    <Tooltip
      label={fullText}
      multiline
      maw={400}
      withArrow
      styles={{
        tooltip: {
          fontFamily,
          fontSize: 12,
          whiteSpace: "pre-wrap",
        },
      }}
    >
      <Text size="sm" c={color} style={{ cursor: "default" }}>
        {displayText}
      </Text>
    </Tooltip>
  );
}

function getPricingPersonNames(row: JobProfitRow): string[] {
  const raw = row.pricing_person;
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const names = raw
    .map((name) => String(name ?? "").trim())
    .filter(Boolean);
  return [...new Set(names)];
}

/** Shows one pricing person; hover lists all names (selectable to copy). */
function PricingPersonDisplay({
  row,
  color,
  muted,
  fontFamily,
}: {
  row: JobProfitRow;
  color: string;
  muted: string;
  fontFamily: string;
}) {
  const names = getPricingPersonNames(row);
  if (names.length === 0) {
    return (
      <Text size="sm" c={muted}>
        —
      </Text>
    );
  }

  const firstName = names[0];
  if (names.length === 1) {
    return (
      <Text size="sm" c={color}>
        {firstName}
      </Text>
    );
  }

  const fullText = names.join(", ");
  return (
    <HoverCard
      width={320}
      shadow="md"
      withArrow
      openDelay={150}
      closeDelay={250}
      position="bottom-start"
      withinPortal
    >
      <HoverCard.Target>
        <Text
          size="sm"
          c={color}
          style={{ cursor: "default", display: "inline-block" }}
        >
          {firstName}
        </Text>
      </HoverCard.Target>
      <HoverCard.Dropdown
        style={{
          fontFamily,
          userSelect: "text",
          WebkitUserSelect: "text",
        }}
      >
        <Text
          size="xs"
          c={color}
          style={{
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
            userSelect: "text",
            WebkitUserSelect: "text",
            cursor: "text",
          }}
        >
          {fullText}
        </Text>
      </HoverCard.Dropdown>
    </HoverCard>
  );
}

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return formatMoneyAmountForUi(value);
}

function formatCurrencyAmount(
  value: number | null | undefined,
  currency?: string,
): string {
  const formatted = formatNumber(value);
  if (formatted === "—") return "—";
  return currency ? `${currency} ${formatted}` : formatted;
}

function formatBrokerageAmount(
  value: number | string | null | undefined,
  currency?: string,
): string {
  if (value === null || value === undefined) return "-";
  const raw = String(value).trim();
  if (!raw) return "-";
  const amount = Number(raw);
  if (!Number.isFinite(amount)) return "-";
  return formatCurrencyAmount(amount, currency);
}

function formatGpPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

function resolveSignedBadgeColor(
  value: number | null | undefined,
): "green" | "red" | "gray" | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  if (value > 0) return "green";
  if (value < 0) return "red";
  return "gray";
}

function SignedValueBadge({
  value,
  label,
}: {
  value: number | null | undefined;
  label: string;
}) {
  const color = resolveSignedBadgeColor(value);
  if (!color) {
    return (
      <Text size="sm" c="dimmed">
        —
      </Text>
    );
  }
  return (
    <Badge
      color={color}
      variant="light"
      size="sm"
      styles={{
        root: {
          whiteSpace: "nowrap",
          flexShrink: 0,
          width: "fit-content",
          maxWidth: "none",
        },
        label: {
          whiteSpace: "nowrap",
          overflow: "visible",
        },
      }}
    >
      {label}
    </Badge>
  );
}

function stripJobIdServicePrefix(jobNo: string): string {
  const trimmed = jobNo.trim();
  const hyphenIndex = trimmed.indexOf("-");
  if (hyphenIndex < 0) return trimmed;
  const withoutPrefix = trimmed.slice(hyphenIndex + 1).trim();
  return withoutPrefix || trimmed;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}

async function blobErrorMessage(blob: Blob, fallback: string): Promise<string> {
  try {
    const text = await blob.text();
    const parsed = JSON.parse(text) as {
      detail?: unknown;
      message?: unknown;
      error?: unknown;
    };
    const raw = parsed.detail ?? parsed.message ?? parsed.error ?? text;
    if (Array.isArray(raw)) return raw.map(String).join(", ");
    if (typeof raw === "string") return raw || fallback;
    return JSON.stringify(raw);
  } catch {
    return fallback;
  }
}

export default function JobProfitVerificationMaster({
  mode = "verification",
}: JobProfitVerificationListProps = {}) {
  const isApprovalMode = mode === "approval";
  const LIST_KEY = isApprovalMode ? LIST_KEY_APPROVAL : LIST_KEY_VERIFICATION;
  const listQueryKey = isApprovalMode
    ? "jobProfitVerificationApproval"
    : "jobProfitVerification";
  const listReturnPath = isApprovalMode
    ? "/job-profit-verification-approval"
    : "/job-profit-verification";

  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const theme = DEFAULT_ERP_LIST_THEME;
  const filterFieldStyles = erpListFilterUnifiedMantineStyles(theme);
  const dateFormat = useDateFormat();
  const { muted, fg, primary } = theme;

  const defaultBranch =
    user?.branches?.find((b) => b.is_default)?.branch_code ??
    user?.branches?.[0]?.branch_code ??
    "";
  const countryCode = user?.country?.country_code ?? "";
  const isStaff = Boolean(user?.is_staff);
  const isSalesperson = Boolean(
    (user as UserWithSalespersonFlag | null)?.is_salesperson,
  );
  const showBrokerageColumn = canManageJobProfitBrokerage(user);

  const getState = useListFilterStore((s) => s.getState);
  const setStoreFilters = useListFilterStore((s) => s.setFilters);
  const setStoreSearch = useListFilterStore((s) => s.setSearch);
  const clearAllStore = useListFilterStore((s) => s.clearAll);
  const clearAllExcept = useListFilterStore((s) => s.clearAllExcept);
  const setShouldRestore = useListFilterStore((s) => s.setShouldRestore);

  const [pagination, setPagination] = useState<MRT_PaginationState>({
    pageIndex: 0,
    pageSize: 25,
  });
  const [totalRecords, setTotalRecords] = useState(0);
  const currency = useMemo(
    () => getDefaultBranchCurrencyFromUser(user?.branches).branchCurrencyCode,
    [user?.branches],
  );
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 1000);
  const [showFilters, setShowFilters] = useState(false);
  const [draftFilters, setDraftFilters] =
    useState<JobProfitVerificationFilters>(() => createDefaultFilters(mode));
  const [appliedFilters, setAppliedFilters] =
    useState<JobProfitVerificationFilters>(() => createDefaultFilters(mode));
  const [isRestoring, setIsRestoring] = useState(true);
  const [branchOptions, setBranchOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [branchLoading, setBranchLoading] = useState(false);
  const [editingHeaderId, setEditingHeaderId] = useState<string | null>(null);
  const [isDownloadingCsv, setIsDownloadingCsv] = useState(false);
  /** Approval-mode row selection (shipment ids). Cleared on page/filter/search change. */
  const [selectedShipmentIds, setSelectedShipmentIds] = useState<Set<string>>(
    () => new Set(),
  );
  /** Visible width of the ERPListTableCard scrollport — keeps loader/empty centered while the table is wider. */
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const [scrollPortWidth, setScrollPortWidth] = useState<number | null>(null);

  useLayoutEffect(() => {
    const scrollParent = tableWrapRef.current?.parentElement;
    if (!scrollParent) return;

    const update = () => setScrollPortWidth(scrollParent.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(scrollParent);
    return () => observer.disconnect();
  }, []);

  const openHeaderEditor = useCallback(
    (id: string) => setEditingHeaderId(id),
    [],
  );
  const collapseHeaderEditor = useCallback(
    (id: string) => setEditingHeaderId((cur) => (cur === id ? null : cur)),
    [],
  );

  /**
   * Header-filter writes update BOTH draft and applied state at once
   * (instant filtering). This keeps the advanced filter section visually in
   * sync, resets pagination to page 1, and persists filters to the list-filter
   * store so values survive navigation to Job Ledger and back.
   */
  const commitHeaderFilters = useCallback(
    (partial: Partial<JobProfitVerificationFilters>) => {
      setDraftFilters((prev) => {
        const next = {
          ...prev,
          ...partial,
          ...(isApprovalMode ? { status: "hold" } : {}),
        };
        setAppliedFilters(next);
        setStoreFilters(LIST_KEY, serializeFiltersForStore(next));
        return next;
      });
      setPagination((p) => ({ ...p, pageIndex: 0 }));
    },
    [LIST_KEY, isApprovalMode, setStoreFilters],
  );

  useEffect(() => {
    clearAllExcept(LIST_KEY);
    const stored = getState(LIST_KEY);
    if (stored?.filters && typeof stored.filters === "object") {
      const restored = deserializeFiltersFromStore(
        stored.filters as StoredFilters,
        mode,
      );
      setDraftFilters(restored);
      setAppliedFilters(restored);
    } else if (isApprovalMode) {
      const defaults = createDefaultFilters(mode);
      setDraftFilters(defaults);
      setAppliedFilters(defaults);
    }
    if (typeof stored?.search === "string") {
      setSearch(stored.search);
    }
    setIsRestoring(false);
  }, [LIST_KEY, clearAllExcept, getState, isApprovalMode, location.key, mode]);

  useEffect(() => {
    if (!isStaff || !countryCode) {
      setBranchOptions([]);
      return;
    }

    let cancelled = false;
    const loadBranches = async () => {
      setBranchLoading(true);
      try {
        const branches = await getFilterBranchMasterOptions(countryCode);
        if (cancelled) return;
        setBranchOptions(
          branches.map((b) => ({
            value: b.branch_code,
            label: b.branch_name?.trim() || b.branch_code,
          })),
        );
      } catch {
        if (!cancelled) setBranchOptions([]);
      } finally {
        if (!cancelled) setBranchLoading(false);
      }
    };

    void loadBranches();
    return () => {
      cancelled = true;
    };
  }, [countryCode, isStaff]);

  const { data: salespersonsData = [], isLoading: salespersonsLoading } =
    useQuery({
      queryKey: ["job-profit-verification-salespersons"],
      queryFn: async () => {
        const response = (await apiCallProtected.post(
          URL.salespersons,
          {},
          API_HEADER,
        )) as { data?: unknown[] };
        return Array.isArray(response?.data) ? response.data : [];
      },
      enabled: !isSalesperson,
      staleTime: 10 * 60 * 1000,
      refetchOnWindowFocus: false,
    });

  const salespersonOptions = useMemo(() => {
    if (!Array.isArray(salespersonsData)) return [];
    return salespersonsData
      .filter((item: { sales_person?: string }) => item?.sales_person)
      .map((item: { sales_person?: string }) => ({
        value: String(item.sales_person),
        label: String(item.sales_person),
      }));
  }, [salespersonsData]);

  const branchSelectData = useMemo(
    () => [{ value: "", label: "All" }, ...branchOptions],
    [branchOptions],
  );

  const pageIndex = pagination.pageIndex;
  const pageSize = pagination.pageSize;
  const index = pageIndex * pageSize;

  const buildFiltersPayload = useCallback(
    (filters: JobProfitVerificationFilters, searchValue: string) => {
      const branchCode = isStaff
        ? filters.branch_code?.trim() || ""
        : defaultBranch;

      return {
        date_from: filters.date_from
          ? dayjs(filters.date_from).format("YYYY-MM-DD")
          : "",
        date_to: filters.date_to
          ? dayjs(filters.date_to).format("YYYY-MM-DD")
          : "",
        branch_code: branchCode,
        country_code: countryCode,
        job_id: filters.job_id?.trim() || "",
        service: filters.service?.trim() || "",
        status: isApprovalMode ? "hold" : filters.status?.trim() || "",
        service_type: "",
        trade: "",
        shipment_id: "",
        hbl_number: "",
        hawb_no: "",
        company_code: "",
        customer_code: filters.customer_code?.trim() || "",
        agent_code: "",
        salesperson: isSalesperson ? "" : filters.salesperson?.trim() || "",
        origin_code: filters.origin_code?.trim() || "",
        destination_code: filters.destination_code?.trim() || "",
        search: searchValue?.trim() || "",
        ordering: "-job_date",
      };
    },
    [countryCode, defaultBranch, isApprovalMode, isSalesperson, isStaff],
  );

  const persistFiltersToStore = useCallback(
    (filters: JobProfitVerificationFilters, searchValue: string) => {
      setStoreFilters(LIST_KEY, serializeFiltersForStore(filters));
      setStoreSearch(LIST_KEY, searchValue);
    },
    [LIST_KEY, setStoreFilters, setStoreSearch],
  );

  const persistListAndNavigate = useCallback(
    (path: string, state?: Record<string, unknown>) => {
      persistFiltersToStore(appliedFilters, search);
      setShouldRestore(LIST_KEY, true);
      navigate(path, { state });
    },
    [
      LIST_KEY,
      appliedFilters,
      navigate,
      persistFiltersToStore,
      search,
      setShouldRestore,
    ],
  );

  const handleOpenHouseLedger = useCallback(
    (row: JobProfitRow) => {
      const jobNo = row.job_no?.trim();
      const houseNo = row.house_no?.trim();
      const shipmentId = row.subjob_no?.trim();
      if (!jobNo || !houseNo) return;

      const ledgerJobId = stripJobIdServicePrefix(jobNo);

      // House-level ledger: same navigation shape as house action menus.
      persistListAndNavigate("/job-ledger", {
        jobId: ledgerJobId,
        job_id: ledgerJobId,
        hbl_hawb_no: houseNo,
        shipment_id: shipmentId || undefined,
        is_sales: row.is_sales,
        status: row.status,
        brokerage: row.brokerage ?? null,
        brokerage_remark: row.brokerage_remark ?? null,
        accounts_verified: row.accounts_verified ?? null,
        accounts_by: row.accounts_by ?? null,
        accounts_at: row.accounts_at ?? null,
        salesperson_verified: row.salesperson_verified ?? null,
        verified: row.verified ?? null,
        verified_by: row.verified_by ?? null,
        verified_at: row.verified_at ?? null,
        confirmed_by: row.confirmed_by ?? null,
        confirmed_at: row.confirmed_at ?? null,
        fromJobProfitVerification: true,
        jobReturnTo: listReturnPath,
      });
    },
    [listReturnPath, persistListAndNavigate],
  );

  const handleOpenMasterLedger = useCallback(
    (row: JobProfitRow) => {
      const jobNo = row.job_no?.trim();
      if (!jobNo) return;

      const ledgerJobId = stripJobIdServicePrefix(jobNo);

      // Master ledger omits the house bill so the full job loads.
      // Shipment verification is still passed so the same checkboxes can run;
      // when the ledger returns every house, those rows drive the checkboxes.
      persistListAndNavigate("/job-ledger", {
        jobId: ledgerJobId,
        job_id: ledgerJobId,
        shipment_id: row.subjob_no?.trim() || undefined,
        is_sales: row.is_sales,
        status: row.status,
        brokerage: row.brokerage ?? null,
        brokerage_remark: row.brokerage_remark ?? null,
        accounts_verified: row.accounts_verified ?? null,
        accounts_by: row.accounts_by ?? null,
        accounts_at: row.accounts_at ?? null,
        salesperson_verified: row.salesperson_verified ?? null,
        verified: row.verified ?? null,
        verified_by: row.verified_by ?? null,
        verified_at: row.verified_at ?? null,
        confirmed_by: row.confirmed_by ?? null,
        confirmed_at: row.confirmed_at ?? null,
        fromJobProfitVerification: true,
        jobReturnTo: listReturnPath,
      });
    },
    [listReturnPath, persistListAndNavigate],
  );

  const handleOpenQuotation = useCallback(
    (quotationId?: number) => {
      if (quotationId == null || !Number.isFinite(Number(quotationId))) return;
      navigate(`/quotation-create/${quotationId}`, {
        state: {
          returnTo: location.pathname,
          viewMode: true,
        },
      });
    },
    [navigate, location.pathname],
  );

  const refreshProfitList = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: [listQueryKey],
      refetchType: "active",
    });
  }, [listQueryKey, queryClient]);

  const downloadCsv = useCallback(async () => {
    if (!countryCode) {
      ToastNotification({
        type: "error",
        message: "Country is required to download CSV",
      });
      return;
    }

    setIsDownloadingCsv(true);
    try {
      const filtersPayload = buildFiltersPayload(appliedFilters, search);
      const response = (await apiCallProtected.post(
        URL.jobProfitVerificationDownload,
        { filters: filtersPayload },
        { ...API_HEADER, responseType: "blob" },
      )) as Blob | { data?: Blob };

      const blob =
        response instanceof Blob
          ? response
          : response?.data instanceof Blob
            ? response.data
            : null;

      if (!(blob instanceof Blob) || blob.size === 0) {
        throw new Error("Empty response from server");
      }

      const head = await blob.slice(0, 256).text();
      const headTrim = head.trimStart();
      if (headTrim.startsWith("{") || headTrim.startsWith("[")) {
        throw new Error(
          await blobErrorMessage(blob, "CSV download failed"),
        );
      }

      const stamp = dayjs().format("YYYYMMDD-HHmmss");
      const filePrefix = isApprovalMode
        ? "job-profit-verification-approval"
        : "job-profit-verification";
      downloadBlob(blob, `${filePrefix}-${stamp}.csv`);
      ToastNotification({ type: "success", message: "CSV downloaded" });
    } catch (e: unknown) {
      const err = e as { message?: string; response?: { data?: Blob } };
      let message = err?.message || "Failed to download CSV";
      const data = err?.response?.data;
      if (data instanceof Blob) {
        message = await blobErrorMessage(data, message);
      }
      ToastNotification({ type: "error", message });
    } finally {
      setIsDownloadingCsv(false);
    }
  }, [
    appliedFilters,
    buildFiltersPayload,
    countryCode,
    isApprovalMode,
    search,
  ]);

  const mergeHouseProfitPatchIntoList = useCallback(
    (shipmentId: string, patchRow?: Record<string, unknown> | null) => {
      if (!patchRow) return;
      queryClient.setQueriesData(
        { queryKey: [listQueryKey] },
        (prev: { data: JobProfitRow[]; total: number } | undefined) => {
          if (!prev?.data) return prev;
          const wanted = String(shipmentId ?? "").trim();
          return {
            ...prev,
            data: prev.data.map((row) => {
              if (String(row.subjob_no ?? "").trim() !== wanted) return row;
              return {
                ...row,
                ...(typeof patchRow.accounts_verified === "boolean"
                  ? { accounts_verified: patchRow.accounts_verified }
                  : {}),
                ...(patchRow.accounts_by != null
                  ? { accounts_by: String(patchRow.accounts_by) }
                  : {}),
                ...(patchRow.accounts_at != null
                  ? { accounts_at: String(patchRow.accounts_at) }
                  : {}),
                ...(typeof patchRow.verified === "boolean"
                  ? { verified: patchRow.verified }
                  : {}),
                ...(typeof patchRow.salesperson_verified === "boolean"
                  ? {
                      salesperson_verified: patchRow.salesperson_verified,
                    }
                  : {}),
                ...(typeof patchRow.status === "string"
                  ? { status: patchRow.status }
                  : {}),
                ...(patchRow.verified_by != null
                  ? { verified_by: String(patchRow.verified_by) }
                  : {}),
                ...(patchRow.verified_at != null
                  ? { verified_at: String(patchRow.verified_at) }
                  : {}),
                ...(patchRow.confirmed_by != null
                  ? { confirmed_by: String(patchRow.confirmed_by) }
                  : {}),
                ...(patchRow.confirmed_at != null
                  ? { confirmed_at: String(patchRow.confirmed_at) }
                  : {}),
                ...(patchRow.brokerage != null
                  ? { brokerage: patchRow.brokerage as number | string }
                  : {}),
                ...(patchRow.brokerage_remark != null
                  ? { brokerage_remark: String(patchRow.brokerage_remark) }
                  : {}),
              };
            }),
          };
        },
      );
    },
    [listQueryKey, queryClient],
  );

  const handleAccountsVerify = useCallback(
    (row: JobProfitRow) => {
      const shipmentId = row.subjob_no?.trim();
      if (!shipmentId) {
        ToastNotification({
          type: "error",
          message: "Shipment number not found.",
        });
        return;
      }
      runJobProfitAccountsVerify({
        shipmentId,
        onSuccess: (response) => {
          const nested = pickProfitHouseRecord(response, shipmentId);
          mergeHouseProfitPatchIntoList(
            shipmentId,
            (nested as Record<string, unknown> | null | undefined) ?? {
              accounts_verified: true,
              status: "accounts_verified",
            },
          );
          refreshProfitList();
        },
      });
    },
    [mergeHouseProfitPatchIntoList, refreshProfitList],
  );

  const handleSalespersonVerify = useCallback(
    (row: JobProfitRow) => {
      const shipmentId = row.subjob_no?.trim();
      if (!shipmentId) {
        ToastNotification({
          type: "error",
          message: "Shipment number not found.",
        });
        return;
      }
      runJobProfitSalespersonVerify({
        shipmentId,
        onSuccess: (response) => {
          const nested = pickProfitHouseRecord(response, shipmentId);
          mergeHouseProfitPatchIntoList(
            shipmentId,
            (nested as Record<string, unknown> | null | undefined) ?? {
              verified: true,
            },
          );
          refreshProfitList();
        },
      });
    },
    [mergeHouseProfitPatchIntoList, refreshProfitList],
  );

  const clearApprovalSelection = useCallback(() => {
    setSelectedShipmentIds(new Set());
  }, []);

  const handleApproveHold = useCallback(
    (row: JobProfitRow) => {
      const shipmentId = row.subjob_no?.trim();
      if (!shipmentId) {
        ToastNotification({
          type: "error",
          message: "Shipment number not found.",
        });
        return;
      }
      runJobProfitHoldDecision({
        shipmentId,
        decision: "approve",
        onSuccess: () => {
          clearApprovalSelection();
          refreshProfitList();
        },
      });
    },
    [clearApprovalSelection, refreshProfitList],
  );

  const handleApproveSelectedHolds = useCallback(() => {
    const shipmentIds = Array.from(selectedShipmentIds);
    if (shipmentIds.length === 0) return;
    runJobProfitHoldDecision({
      shipmentIds,
      decision: "approve",
      onSuccess: () => {
        clearApprovalSelection();
        refreshProfitList();
      },
    });
  }, [clearApprovalSelection, refreshProfitList, selectedShipmentIds]);

  const handleRejectHold = useCallback(
    (row: JobProfitRow) => {
      const shipmentId = row.subjob_no?.trim();
      if (!shipmentId) {
        ToastNotification({
          type: "error",
          message: "Shipment number not found.",
        });
        return;
      }
      runJobProfitHoldDecision({
        shipmentId,
        decision: "reject",
        onSuccess: () => {
          clearApprovalSelection();
          refreshProfitList();
        },
      });
    },
    [clearApprovalSelection, refreshProfitList],
  );

  const handleRejectSelectedHolds = useCallback(() => {
    const shipmentIds = Array.from(selectedShipmentIds);
    if (shipmentIds.length === 0) return;
    runJobProfitHoldDecision({
      shipmentIds,
      decision: "reject",
      onSuccess: () => {
        clearApprovalSelection();
        refreshProfitList();
      },
    });
  }, [clearApprovalSelection, refreshProfitList, selectedShipmentIds]);

  const toggleApprovalRowSelected = useCallback((shipmentId: string) => {
    const id = shipmentId.trim();
    if (!id) return;
    setSelectedShipmentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const {
    data: listResult,
    isLoading,
    isFetching,
    refetch: refetchProfitList,
  } = useQuery({
    queryKey: [
      listQueryKey,
      pageIndex,
      pageSize,
      JSON.stringify(appliedFilters),
      debouncedSearch,
      countryCode,
      defaultBranch,
      isStaff,
    ],
    queryFn: async () => {
      const filtersPayload = buildFiltersPayload(
        appliedFilters,
        debouncedSearch,
      );
      const response = (await apiCallProtected.post(
        URL.jobProfitVerification,
        {
          filters: filtersPayload,
          index,
          limit: pageSize,
        },
        API_HEADER,
      )) as JobProfitListResponse;

      const list = Array.isArray(response?.data) ? response.data : [];
      const total =
        response?.total != null ? Number(response.total) : list.length;
      setTotalRecords(total);
      return { data: list, total };
    },
    enabled: !isRestoring && Boolean(countryCode),
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnMount: true,
  });

  const rows = listResult?.data ?? [];

  const pageShipmentIds = useMemo(() => {
    if (!isApprovalMode) return [] as string[];
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const id = row.subjob_no?.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
    return ids;
  }, [isApprovalMode, rows]);

  const allPageSelected =
    isApprovalMode &&
    pageShipmentIds.length > 0 &&
    pageShipmentIds.every((id) => selectedShipmentIds.has(id));
  const somePageSelected =
    isApprovalMode &&
    pageShipmentIds.some((id) => selectedShipmentIds.has(id)) &&
    !allPageSelected;
  const selectedCount = selectedShipmentIds.size;

  const appliedFiltersKey = useMemo(
    () => JSON.stringify(appliedFilters),
    [appliedFilters],
  );

  useEffect(() => {
    if (!isApprovalMode) return;
    clearApprovalSelection();
  }, [
    isApprovalMode,
    pageIndex,
    pageSize,
    debouncedSearch,
    appliedFiltersKey,
    clearApprovalSelection,
  ]);

  const toggleSelectAllPage = useCallback(() => {
    setSelectedShipmentIds((prev) => {
      const next = new Set(prev);
      const allSelected =
        pageShipmentIds.length > 0 &&
        pageShipmentIds.every((id) => next.has(id));
      if (allSelected) {
        pageShipmentIds.forEach((id) => next.delete(id));
      } else {
        pageShipmentIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }, [pageShipmentIds]);

  const applyFilters = () => {
    clearApprovalSelection();
    setAppliedFilters(draftFilters);
    setPagination((p) => ({ ...p, pageIndex: 0 }));
    persistFiltersToStore(draftFilters, search);
    setShowFilters(false);
  };

  const clearAllFilters = () => {
    clearApprovalSelection();
    const reset = createDefaultFilters(mode);
    setDraftFilters(reset);
    setAppliedFilters(reset);
    setSearch("");
    setPagination((p) => ({ ...p, pageIndex: 0 }));
    clearAllStore(LIST_KEY);
  };

  const fmtDate = useCallback(
    (value: string | null | undefined) => {
      if (!value) return "—";
      const d = dayjs(value);
      return d.isValid() ? d.format(dateFormat) : value;
    },
    [dateFormat],
  );

  const fmtDateTime = useCallback(
    (value: string | null | undefined) => {
      if (!value) return "—";
      const d = dayjs(value);
      return d.isValid() ? d.format(`${dateFormat} HH:mm`) : value;
    },
    [dateFormat],
  );

  const loading = isLoading || isFetching || isRestoring;
  const tableColumnCount =
    (isApprovalMode ? 21 : 22) + (showBrokerageColumn ? 2 : 0);
  /** Approval rows share one height + vertical pad so the first row matches the rest. */
  const tdPad = isApprovalMode
    ? {
        padding: `${APPROVAL_ACTION_PAD}px 12px`,
        height: APPROVAL_ROW_HEIGHT,
        maxHeight: APPROVAL_ROW_HEIGHT,
        overflow: "hidden" as const,
        boxSizing: "border-box" as const,
        verticalAlign: "middle" as const,
      }
    : { padding: "10px 12px" as const };
  const tdDate = erpListBookingMasterDateTd(theme);
  const mergeTh = (minW: number, widthPx: number) => ({
    ...erpListThStyle(theme),
    minWidth: minW,
    width: widthPx,
  });
  const listAmountThStyle = {
    ...erpListThStyle(theme),
    width: "max-content" as const,
    minWidth: 0,
    whiteSpace: "nowrap" as const,
  };
  const listAmountTdStyle = {
    ...tdPad,
    width: "max-content" as const,
    whiteSpace: "nowrap" as const,
  };
  const listAmountBadgeThStyle = {
    ...erpListThStyle(theme),
    width: "max-content" as const,
    minWidth: "max-content" as const,
    whiteSpace: "nowrap" as const,
  };
  const listAmountBadgeTdStyle = {
    ...tdPad,
    width: "max-content" as const,
    minWidth: "max-content" as const,
    whiteSpace: "nowrap" as const,
  };
  const listGpPctThStyle = {
    ...listAmountBadgeThStyle,
    textAlign: "center" as const,
  };
  const listGpPctTdStyle = {
    ...listAmountBadgeTdStyle,
    textAlign: "center" as const,
  };
  /** Stick to the scrollport so loader/empty center in the visible window, not mid-table. */
  const scrollPortCenteredStyle = {
    position: "sticky" as const,
    left: 0,
    width: scrollPortWidth ?? undefined,
    maxWidth: "100%",
    boxSizing: "border-box" as const,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    paddingTop: 80,
    paddingBottom: 80,
    backgroundColor: theme.cardBg,
  };

  return (
    <MantineProvider theme={erpListGeistMantineTheme}>
      <Box
        className={ERP_LIST_GEIST_ROOT_CLASS}
        style={erpListGeistRootTypography}
      >
        <ERPListScreen
          theme={theme}
          className={ERP_LIST_GEIST_ROOT_CLASS}
          toolbar={{
            leading: (
              <ERPListStatPill
                theme={theme}
                icon={<IconStack2 size={14} color={theme.primary} />}
                iconBackground="#E7F5FF"
                iconColor={theme.primary}
                value={totalRecords}
                label="Total"
              />
            ),
            // secondary: isApprovalMode ? undefined : (
            //   <Group gap={8} wrap="nowrap" align="center">
            //     <IconChartBar size={16} color={muted} />
            //     <Text fw={600} size="sm" c={fg}>
            //       {totalRecords.toLocaleString()}
            //     </Text>
            //     <Text size="xs" c={muted}>
            //       job profit rows
            //     </Text>
            //   </Group>
            // ),
            actions: (
              <>
                <TextInput
                  size="xs"
                  w={220}
                  placeholder="Search…"
                  value={search}
                  onChange={(e) => {
                    const next = e.currentTarget.value;
                    setSearch(next);
                    setPagination((p) => ({ ...p, pageIndex: 0 }));
                    persistFiltersToStore(appliedFilters, next);
                  }}
                  leftSection={<IconSearch size={14} />}
                  rightSection={
                    search ? (
                      <ActionIcon
                        variant="transparent"
                        size="sm"
                        aria-label="Clear search"
                        onClick={() => {
                          setSearch("");
                          setPagination((p) => ({ ...p, pageIndex: 0 }));
                          persistFiltersToStore(appliedFilters, "");
                        }}
                      >
                        <IconX size={14} />
                      </ActionIcon>
                    ) : null
                  }
                  classNames={{ input: ERP_LIST_GEIST_ROOT_CLASS }}
                />
                <Button
                  variant="default"
                  size="xs"
                  styles={erpToolbarOutlineButtonStyles(theme)}
                  leftSection={<IconRefresh size={14} />}
                  onClick={() => {
                    void refetchProfitList();
                  }}
                  loading={isFetching}
                  disabled={isRestoring || isFetching}
                  aria-label="Refresh list"
                >
                  Refresh
                </Button>
                <Button
                  variant="default"
                  size="xs"
                  styles={erpToolbarOutlineButtonStyles(theme)}
                  leftSection={<IconDownload size={14} />}
                  onClick={() => void downloadCsv()}
                  loading={isDownloadingCsv}
                  disabled={isRestoring || isDownloadingCsv || !countryCode}
                  aria-label="Download CSV"
                >
                  Download
                </Button>
                {isApprovalMode && selectedCount > 0 ? (
                  <>
                    <Button
                      size="xs"
                      styles={erpToolbarPrimaryButtonStyles(theme)}
                      leftSection={<IconCircleCheck size={14} />}
                      onClick={handleApproveSelectedHolds}
                      disabled={loading}
                    >
                      Approve all
                      {selectedCount > 1 ? ` (${selectedCount})` : ""}
                    </Button>
                    <Button
                      size="xs"
                      color="red"
                      variant="filled"
                      styles={{
                        root: {
                          fontFamily: theme.fontSans,
                          fontWeight: 600,
                        },
                      }}
                      leftSection={<IconCircleX size={14} />}
                      onClick={handleRejectSelectedHolds}
                      disabled={loading}
                    >
                      Reject all
                      {selectedCount > 1 ? ` (${selectedCount})` : ""}
                    </Button>
                  </>
                ) : null}
                <Button
                  variant="default"
                  size="xs"
                  styles={erpToolbarOutlineButtonStyles(theme)}
                  leftSection={<IconFilter size={14} />}
                  onClick={() => setShowFilters((s) => !s)}
                >
                  {showFilters ? "Hide filters" : "Filters"}
                </Button>
              </>
            ),
          }}
          filters={{
            opened: showFilters,
            title: "Filters",
            subtitle: isApprovalMode
              ? "Refine job profit verification approval"
              : "Refine job profit verification",
            onClose: () => setShowFilters(false),
            footer: (
              <ERPListFilterActionsFooter
                theme={theme}
                onClear={clearAllFilters}
                onApply={applyFilters}
                applyLoading={loading}
                applyDisabled={loading}
              />
            ),
            children: (
              <Grid gutter={{ base: "md", md: "lg" }} align="stretch">
                <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                  <Box style={erpListFilterFieldCellStyle}>
                    <SingleDateInput
                      label="From Date"
                      placeholder="YYYY-MM-DD"
                      value={draftFilters.date_from}
                      onChange={(d) =>
                        setDraftFilters((prev) => ({ ...prev, date_from: d }))
                      }
                      size="xs"
                      classNames={{ dropdown: ERP_LIST_GEIST_ROOT_CLASS }}
                      styles={{
                        ...filterFieldStyles,
                        input: {
                          ...filterFieldStyles.input,
                          minHeight: 32,
                        },
                      }}
                    />
                  </Box>
                </Grid.Col>
                <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                  <Box style={erpListFilterFieldCellStyle}>
                    <SingleDateInput
                      label="To Date"
                      placeholder="YYYY-MM-DD"
                      value={draftFilters.date_to}
                      onChange={(d) =>
                        setDraftFilters((prev) => ({ ...prev, date_to: d }))
                      }
                      size="xs"
                      classNames={{ dropdown: ERP_LIST_GEIST_ROOT_CLASS }}
                      styles={{
                        ...filterFieldStyles,
                        input: {
                          ...filterFieldStyles.input,
                          minHeight: 32,
                        },
                      }}
                    />
                  </Box>
                </Grid.Col>
                {isStaff ? (
                  <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                    <Box style={erpListFilterFieldCellStyle}>
                      <Select
                        size="xs"
                        label="Branch"
                        placeholder={branchLoading ? "Loading..." : "All"}
                        data={branchSelectData}
                        value={draftFilters.branch_code}
                        onChange={(v) =>
                          setDraftFilters((prev) => ({
                            ...prev,
                            branch_code: v ?? "",
                          }))
                        }
                        searchable
                        disabled={branchLoading}
                        nothingFoundMessage="No branches"
                        comboboxProps={{ zIndex: 400 }}
                        classNames={erpListGeistSelectClassNames}
                        styles={filterFieldStyles}
                      />
                    </Box>
                  </Grid.Col>
                ) : null}
                <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                  <Box style={erpListFilterFieldCellStyle}>
                    <FormTextInput
                      format="capital"
                      label="Job Number"
                      placeholder="Type job number"
                      size="xs"
                      styles={filterFieldStyles}
                      value={draftFilters.job_id}
                      onChange={(e) =>
                        setDraftFilters((prev) => ({
                          ...prev,
                          job_id: e.currentTarget.value,
                        }))
                      }
                    />
                  </Box>
                </Grid.Col>
                <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                  <Box style={erpListFilterFieldCellStyle}>
                    <Dropdown
                      size="xs"
                      label="Service"
                      placeholder="Select service"
                      data={[...SERVICE_OPTIONS]}
                      value={draftFilters.service || null}
                      onChange={(v) =>
                        setDraftFilters((prev) => ({
                          ...prev,
                          service: v ?? "",
                        }))
                      }
                      clearable
                      styles={filterFieldStyles}
                    />
                  </Box>
                </Grid.Col>
                {!isApprovalMode ? (
                  <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                    <Box style={erpListFilterFieldCellStyle}>
                      <Select
                        size="xs"
                        label="Status"
                        placeholder="All statuses"
                        data={[...PROFIT_STATUS_FILTER_OPTIONS]}
                        value={draftFilters.status || null}
                        onChange={(v) =>
                          setDraftFilters((prev) => ({
                            ...prev,
                            status: v ?? "",
                          }))
                        }
                        clearable
                        searchable
                        comboboxProps={{ zIndex: 400 }}
                        classNames={erpListGeistSelectClassNames}
                        styles={filterFieldStyles}
                      />
                    </Box>
                  </Grid.Col>
                ) : null}
                <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                  <Box style={erpListFilterFieldCellStyle}>
                    <SearchableSelect
                      size="xs"
                      label="Origin"
                      placeholder="Type origin code or name"
                      apiEndpoint={URL.portMaster}
                      searchFields={["port_code", "port_name"]}
                      displayFormat={(item: Record<string, unknown>) => ({
                        value: String(item.port_code),
                        label: `${item.port_name} (${item.port_code})`,
                      })}
                      value={draftFilters.origin_code}
                      displayValue={draftFilters.origin_port_label}
                      onChange={(value, selectedData) => {
                        setDraftFilters((prev) => ({
                          ...prev,
                          origin_code: value || "",
                          origin_port_label: selectedData?.label || "",
                        }));
                      }}
                      minSearchLength={2}
                      dropdownZIndex={1000}
                      classNames={erpListGeistSelectClassNames}
                      styles={filterFieldStyles}
                    />
                  </Box>
                </Grid.Col>
                <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                  <Box style={erpListFilterFieldCellStyle}>
                    <SearchableSelect
                      size="xs"
                      label="Destination"
                      placeholder="Type destination code or name"
                      apiEndpoint={URL.portMaster}
                      searchFields={["port_code", "port_name"]}
                      displayFormat={(item: Record<string, unknown>) => ({
                        value: String(item.port_code),
                        label: `${item.port_name} (${item.port_code})`,
                      })}
                      value={draftFilters.destination_code}
                      displayValue={draftFilters.destination_name}
                      onChange={(value, selectedData) => {
                        setDraftFilters((prev) => ({
                          ...prev,
                          destination_code: value || "",
                          destination_name: selectedData?.label || "",
                        }));
                      }}
                      minSearchLength={2}
                      dropdownZIndex={1000}
                      classNames={erpListGeistSelectClassNames}
                      styles={filterFieldStyles}
                    />
                  </Box>
                </Grid.Col>
                {!isSalesperson ? (
                  <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                    <Box style={erpListFilterFieldCellStyle}>
                      <Dropdown
                        size="xs"
                        label="Salesperson"
                        placeholder={
                          salespersonsLoading
                            ? "Loading..."
                            : "Select salesperson"
                        }
                        data={salespersonOptions}
                        value={draftFilters.salesperson || null}
                        onChange={(v) =>
                          setDraftFilters((prev) => ({
                            ...prev,
                            salesperson: v ?? "",
                          }))
                        }
                        clearable
                        searchable
                        disabled={salespersonsLoading}
                        styles={filterFieldStyles}
                      />
                    </Box>
                  </Grid.Col>
                ) : null}
                <Grid.Col span={ERP_LIST_FILTER_FIELD_COL_SPAN}>
                  <Box style={erpListFilterFieldCellStyle}>
                    <SearchableSelect
                      size="xs"
                      label="Customer"
                      placeholder="Type customer name or code"
                      apiEndpoint={URL.customer}
                      searchFields={["customer_code", "customer_name", "name"]}
                      returnOriginalData
                      value={draftFilters.customer_code}
                      displayValue={draftFilters.customer_label}
                      onChange={(value, selected) => {
                        setDraftFilters((prev) => ({
                          ...prev,
                          customer_code: value || "",
                          customer_label: selected?.label || "",
                        }));
                      }}
                      displayFormat={(item) => ({
                        value: String(item.customer_code ?? item.id ?? ""),
                        label: String(
                          item.customer_name ?? item.name ?? "",
                        ).trim(),
                      })}
                      minSearchLength={1}
                      dropdownZIndex={1000}
                      classNames={erpListGeistSelectClassNames}
                      styles={filterFieldStyles}
                    />
                  </Box>
                </Grid.Col>
              </Grid>
            ),
          }}
          table={{
            footer: (
              <ERPListPaginationFooter
                theme={theme}
                pageIndex={pageIndex}
                pageSize={pageSize}
                totalRecords={totalRecords}
                onPageIndexChange={(idx) =>
                  setPagination((p) => ({ ...p, pageIndex: idx }))
                }
                onPageSizeChange={(size) =>
                  setPagination({ pageIndex: 0, pageSize: size })
                }
              />
            ),
            children: (
              <Box ref={tableWrapRef}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ height: 45 }}>
                      <th style={mergeTh(70, 70)}>S.No</th>
                      <th style={mergeTh(160, 160)}>
                        <ERPListColumnHeaderFilter
                          label="Job Number"
                          value={appliedFilters.job_id}
                          displayValue={appliedFilters.job_id}
                          theme={theme}
                          placeholder="Filter job number"
                          isEditing={editingHeaderId === "job_id"}
                          onStartEdit={() => openHeaderEditor("job_id")}
                          onStopEdit={() => collapseHeaderEditor("job_id")}
                          onChange={(next) =>
                            commitHeaderFilters({ job_id: next || "" })
                          }
                        />
                      </th>
                      <th style={mergeTh(100, 100)}>
                        <ERPListColumnHeaderFilter
                          label="Service"
                          value={appliedFilters.service}
                          displayValue={appliedFilters.service}
                          theme={theme}
                          placeholder="Service"
                          isEditing={editingHeaderId === "service"}
                          onStartEdit={() => openHeaderEditor("service")}
                          onStopEdit={() => collapseHeaderEditor("service")}
                          onChange={() => {}}
                          renderEditor={({ autoFocus, onClose }) => (
                            <Select
                              autoFocus={autoFocus}
                              placeholder="Service"
                              searchable
                              clearable
                              size="xs"
                              data={[...SERVICE_OPTIONS]}
                              value={appliedFilters.service || null}
                              onChange={(value) => {
                                commitHeaderFilters({ service: value ?? "" });
                                onClose();
                              }}
                              comboboxProps={{ zIndex: 1000 }}
                              classNames={erpListGeistSelectClassNames}
                              styles={filterFieldStyles}
                            />
                          )}
                        />
                      </th>
                      <th style={mergeTh(180, 180)}>Shipment No</th>
                      <th style={mergeTh(120, 120)}>Quotation No</th>
                      <th style={mergeTh(130, 130)}>Job Date</th>
                      <th style={mergeTh(220, 220)}>
                        <ERPListColumnHeaderFilter
                          label="Route"
                          value={
                            (appliedFilters.origin_code || "") +
                            (appliedFilters.destination_code || "")
                          }
                          displayValue={
                            appliedFilters.origin_code ||
                            appliedFilters.destination_code
                              ? `${appliedFilters.origin_code || "—"} → ${appliedFilters.destination_code || "—"}`
                              : ""
                          }
                          theme={theme}
                          isEditing={editingHeaderId === "route"}
                          onStartEdit={() => openHeaderEditor("route")}
                          onStopEdit={() => collapseHeaderEditor("route")}
                          onChange={() => {}}
                          renderEditor={({ autoFocus }) => (
                            <Group
                              gap={4}
                              wrap="nowrap"
                              style={{ width: "100%" }}
                            >
                              <Box style={{ flex: 1, minWidth: 0 }}>
                                <SearchableSelect
                                  autoFocus={autoFocus}
                                  size="xs"
                                  apiEndpoint={URL.portMaster}
                                  searchFields={["port_code", "port_name"]}
                                  placeholder="Origin"
                                  displayFormat={(
                                    item: Record<string, unknown>,
                                  ) => ({
                                    value: String(item.port_code),
                                    label: `${item.port_name} (${item.port_code})`,
                                  })}
                                  value={appliedFilters.origin_code}
                                  displayValue={
                                    appliedFilters.origin_port_label
                                  }
                                  onChange={(value, selectedData) =>
                                    commitHeaderFilters({
                                      origin_code: value || "",
                                      origin_port_label:
                                        selectedData?.label || "",
                                    })
                                  }
                                  minSearchLength={1}
                                  dropdownZIndex={1000}
                                  classNames={erpListGeistSelectClassNames}
                                  styles={filterFieldStyles}
                                />
                              </Box>
                              <Box style={{ flex: 1, minWidth: 0 }}>
                                <SearchableSelect
                                  size="xs"
                                  apiEndpoint={URL.portMaster}
                                  searchFields={["port_code", "port_name"]}
                                  placeholder="Destination"
                                  displayFormat={(
                                    item: Record<string, unknown>,
                                  ) => ({
                                    value: String(item.port_code),
                                    label: `${item.port_name} (${item.port_code})`,
                                  })}
                                  value={appliedFilters.destination_code}
                                  displayValue={appliedFilters.destination_name}
                                  onChange={(value, selectedData) =>
                                    commitHeaderFilters({
                                      destination_code: value || "",
                                      destination_name:
                                        selectedData?.label || "",
                                    })
                                  }
                                  minSearchLength={1}
                                  dropdownZIndex={1000}
                                  classNames={erpListGeistSelectClassNames}
                                  styles={filterFieldStyles}
                                />
                              </Box>
                            </Group>
                          )}
                        />
                      </th>
                      <th style={mergeTh(200, 200)}>
                        <ERPListColumnHeaderFilter
                          label="Customer Name"
                          value={appliedFilters.customer_code}
                          displayValue={appliedFilters.customer_label}
                          theme={theme}
                          placeholder="Filter customer"
                          isEditing={editingHeaderId === "customer"}
                          onStartEdit={() => openHeaderEditor("customer")}
                          onStopEdit={() => collapseHeaderEditor("customer")}
                          onChange={() => {}}
                          renderEditor={({ autoFocus }) => (
                            <SearchableSelect
                              autoFocus={autoFocus}
                              size="xs"
                              placeholder="Customer"
                              apiEndpoint={URL.customer}
                              searchFields={[
                                "customer_code",
                                "customer_name",
                                "name",
                              ]}
                              returnOriginalData
                              value={appliedFilters.customer_code}
                              displayValue={appliedFilters.customer_label}
                              onChange={(value, selected) => {
                                commitHeaderFilters({
                                  customer_code: value || "",
                                  customer_label: selected?.label || "",
                                });
                              }}
                              displayFormat={(item) => ({
                                value: String(
                                  item.customer_code ?? item.id ?? "",
                                ),
                                label: String(
                                  item.customer_name ?? item.name ?? "",
                                ).trim(),
                              })}
                              minSearchLength={1}
                              dropdownZIndex={1000}
                              classNames={erpListGeistSelectClassNames}
                              styles={filterFieldStyles}
                            />
                          )}
                        />
                      </th>
                      <th style={mergeTh(140, 140)}>Pricing</th>
                      {!isSalesperson ? (
                        <th style={mergeTh(150, 150)}>
                          <ERPListColumnHeaderFilter
                            label="Salesperson"
                            value={appliedFilters.salesperson}
                            displayValue={appliedFilters.salesperson}
                            theme={theme}
                            placeholder="Salesperson"
                            isEditing={editingHeaderId === "salesperson"}
                            onStartEdit={() => openHeaderEditor("salesperson")}
                            onStopEdit={() =>
                              collapseHeaderEditor("salesperson")
                            }
                            onChange={() => {}}
                            renderEditor={({ autoFocus, onClose }) => (
                              <Select
                                autoFocus={autoFocus}
                                placeholder="Salesperson"
                                searchable
                                clearable
                                size="xs"
                                data={salespersonOptions}
                                value={appliedFilters.salesperson || null}
                                onChange={(value) => {
                                  commitHeaderFilters({
                                    salesperson: value ?? "",
                                  });
                                  onClose();
                                }}
                                disabled={salespersonsLoading}
                                comboboxProps={{ zIndex: 1000 }}
                                classNames={erpListGeistSelectClassNames}
                                styles={filterFieldStyles}
                              />
                            )}
                          />
                        </th>
                      ) : (
                        <th style={mergeTh(150, 150)}>Salesperson</th>
                      )}
                      <th style={listAmountThStyle}>Quoted Revenue</th>
                      <th style={listAmountBadgeThStyle}>Quoted Profit</th>
                      <th style={listAmountThStyle}>Volume</th>
                      <th style={listAmountThStyle}>Revenue</th>
                      <th style={listAmountThStyle}>Profit</th>
                      {showBrokerageColumn ? (
                        <>
                          <th style={listAmountThStyle}>Brokerage</th>
                          <th style={mergeTh(180, 180)}>Brokerage Remark</th>
                        </>
                      ) : null}
                      <th style={listGpPctThStyle}>GP (%)</th>
                      <th
                        style={mergeTh(
                          isApprovalMode ? 90 : 180,
                          isApprovalMode ? 90 : 180,
                        )}
                      >
                        {isApprovalMode ? (
                          "Status"
                        ) : (
                          <ERPListColumnHeaderFilter
                            label="Status"
                            value={appliedFilters.status}
                            displayValue={
                              appliedFilters.status
                                ? getProfitStatusLabel(appliedFilters.status)
                                : ""
                            }
                            theme={theme}
                            placeholder="Status"
                            isEditing={editingHeaderId === "status"}
                            onStartEdit={() => openHeaderEditor("status")}
                            onStopEdit={() => collapseHeaderEditor("status")}
                            onChange={() => {}}
                            renderEditor={({ autoFocus, onClose }) => (
                              <Select
                                autoFocus={autoFocus}
                                placeholder="Status"
                                searchable
                                clearable
                                size="xs"
                                data={[...PROFIT_STATUS_FILTER_OPTIONS]}
                                value={appliedFilters.status || null}
                                onChange={(value) => {
                                  commitHeaderFilters({ status: value ?? "" });
                                  onClose();
                                }}
                                comboboxProps={{ zIndex: 1000 }}
                                classNames={erpListGeistSelectClassNames}
                                styles={filterFieldStyles}
                              />
                            )}
                          />
                        )}
                      </th>
                      {isApprovalMode ? (
                        <th style={mergeTh(220, 220)}>Remark</th>
                      ) : null}
                      {!isApprovalMode ? (
                        <>
                          <th style={mergeTh(130, 130)}>Accounts Verify</th>
                          <th style={mergeTh(140, 140)}>Pricing Verify</th>
                        </>
                      ) : null}
                      <th style={mergeTh(150, 150)}>Verified By</th>
                      {!isApprovalMode ? (
                        <th style={mergeTh(150, 150)}>Confirmed By</th>
                      ) : null}
                      {isApprovalMode ? (
                        <th
                          style={{
                            ...erpListStickyActionThStyle(
                              theme,
                              APPROVAL_SELECT_COL_WIDTH,
                            ),
                            right: APPROVAL_ACTIONS_COL_WIDTH,
                            width: APPROVAL_SELECT_COL_WIDTH,
                            padding: APPROVAL_ACTION_PAD,
                            boxSizing: "border-box",
                            textAlign: "left",
                            boxShadow:
                              "-4px 0 8px -4px rgba(15, 23, 42, 0.08)",
                          }}
                        >
                          <Checkbox
                            aria-label="Select all on page"
                            checked={allPageSelected}
                            indeterminate={somePageSelected}
                            disabled={loading || pageShipmentIds.length === 0}
                            onChange={toggleSelectAllPage}
                          />
                        </th>
                      ) : null}
                      <th
                        style={{
                          ...erpListStickyActionThStyle(
                            theme,
                            isApprovalMode
                              ? APPROVAL_ACTIONS_COL_WIDTH
                              : 96,
                          ),
                          ...(isApprovalMode
                            ? {
                                padding: APPROVAL_ACTION_PAD,
                                boxSizing: "border-box",
                                boxShadow: "none",
                                borderLeft: "none",
                                textAlign: "left",
                              }
                            : {}),
                        }}
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={tableColumnCount} style={{ padding: 0 }}>
                          <Box style={scrollPortCenteredStyle}>
                            <Loader color="#105476" size="lg" />
                          </Box>
                        </td>
                      </tr>
                    ) : rows.length === 0 ? (
                      <tr>
                        <td colSpan={tableColumnCount} style={{ padding: 0 }}>
                          <Box style={scrollPortCenteredStyle}>
                            <Text c="dimmed">No job profit records found</Text>
                          </Box>
                        </td>
                      </tr>
                    ) : (
                      rows.map((row, rowIndex) => {
                        const shipmentId = row.subjob_no?.trim() || "";
                        const rowSelected =
                          Boolean(shipmentId) &&
                          selectedShipmentIds.has(shipmentId);
                        const rowProps = erpListDataRowProps(theme);
                        return (
                        <tr
                          key={`${row.housing_id ?? row.subjob_no ?? row.job_no ?? "row"}-${rowIndex}`}
                          {...rowProps}
                          style={{
                            ...rowProps.style,
                            ...(isApprovalMode
                              ? {
                                  height: APPROVAL_ROW_HEIGHT,
                                  maxHeight: APPROVAL_ROW_HEIGHT,
                                }
                              : {}),
                          }}
                        >
                          <td style={tdPad}>
                            <Text size="sm" c={fg}>
                              {row.sno ?? index + rowIndex + 1}
                            </Text>
                          </td>
                          <td
                            className={ERP_LIST_GEIST_MONO_CLASS}
                            style={tdPad}
                          >
                            <Text
                              size="sm"
                              fw={600}
                              c={row.job_no?.trim() ? primary : fg}
                              style={{
                                cursor: row.job_no?.trim()
                                  ? "pointer"
                                  : "default",
                              }}
                              onClick={() => handleOpenMasterLedger(row)}
                            >
                              {row.job_no || "—"}
                            </Text>
                          </td>
                          <td style={tdPad}>
                            <Text size="sm" c={fg}>
                              {row.service?.trim() || "—"}
                            </Text>
                          </td>
                          <td
                            className={ERP_LIST_GEIST_MONO_CLASS}
                            style={tdPad}
                          >
                            <Text
                              size="sm"
                              fw={600}
                              c={
                                row.subjob_no && row.job_no && row.house_no
                                  ? primary
                                  : fg
                              }
                              style={{
                                cursor:
                                  row.subjob_no && row.job_no && row.house_no
                                    ? "pointer"
                                    : "default",
                              }}
                              onClick={() => void handleOpenHouseLedger(row)}
                            >
                              {row.subjob_no || "—"}
                            </Text>
                          </td>
                          <td
                            className={ERP_LIST_GEIST_MONO_CLASS}
                            style={tdPad}
                          >
                            <Text
                              size="sm"
                              fw={600}
                              c={row.quotation_id != null ? primary : fg}
                              style={{
                                cursor:
                                  row.quotation_id != null
                                    ? "pointer"
                                    : "default",
                              }}
                              onClick={() =>
                                handleOpenQuotation(
                                  row.quotation_id ?? undefined,
                                )
                              }
                            >
                              {row.quotation_no?.trim() || "—"}
                            </Text>
                          </td>
                          <td style={tdDate}>{fmtDate(row.job_date)}</td>
                          <td style={tdPad}>
                            <Group gap={6} wrap="nowrap">
                              <Text size="sm" fw={600} c={primary}>
                                {row.origin_code?.trim() || "—"}
                              </Text>
                              <IconArrowRight size={12} color={muted} />
                              <Text size="sm" c={fg}>
                                {row.destination_code?.trim() || "—"}
                              </Text>
                            </Group>
                          </td>
                          <td style={tdPad}>
                            <CustomerNamesDisplay
                              row={row}
                              color={fg}
                              fontFamily={theme.fontSans}
                            />
                          </td>
                          <td style={tdPad}>
                            <PricingPersonDisplay
                              row={row}
                              color={fg}
                              muted={muted}
                              fontFamily={theme.fontSans}
                            />
                          </td>
                          <td style={tdPad}>
                            <Text size="sm" c={fg}>
                              {row.salesperson_name || "—"}
                            </Text>
                          </td>
                          <td style={listAmountTdStyle}>
                            <Text size="sm" fw={600} c={fg}>
                              {formatCurrencyAmount(
                                row.quoted_revenue,
                                currency,
                              )}
                            </Text>
                          </td>
                          <td style={listAmountBadgeTdStyle}>
                            <SignedValueBadge
                              value={row.quoted_profit}
                              label={formatCurrencyAmount(
                                row.quoted_profit,
                                currency,
                              )}
                            />
                          </td>
                          <td style={listAmountTdStyle}>
                            <Text size="sm" c={fg}>
                              {formatNumber(row.our_volume)}
                            </Text>
                          </td>
                          <td style={listAmountTdStyle}>
                            <Text size="sm" fw={600} c={fg}>
                              {formatCurrencyAmount(row.our_revenue, currency)}
                            </Text>
                          </td>
                          <td style={listAmountTdStyle}>
                            <Text size="sm" fw={600} c={fg}>
                              {formatCurrencyAmount(row.our_profit, currency)}
                            </Text>
                          </td>
                          {showBrokerageColumn ? (
                            <>
                              <td style={listAmountTdStyle}>
                                <Text size="sm" fw={600} c={fg}>
                                  {formatBrokerageAmount(
                                    row.brokerage,
                                    currency,
                                  )}
                                </Text>
                              </td>
                              <td style={tdPad}>
                                <Text
                                  size="sm"
                                  c={row.brokerage_remark?.trim() ? fg : muted}
                                  style={{
                                    maxWidth: 220,
                                    whiteSpace: "normal",
                                    wordBreak: "break-word",
                                  }}
                                >
                                  {row.brokerage_remark?.trim() || "—"}
                                </Text>
                              </td>
                            </>
                          ) : null}
                          <td style={listGpPctTdStyle}>
                            <SignedValueBadge
                              value={row.our_gp_pct}
                              label={formatGpPercent(row.our_gp_pct)}
                            />
                          </td>
                          <td
                            style={{
                              ...tdPad,
                              ...(isApprovalMode
                                ? {
                                    width: 90,
                                    minWidth: 90,
                                    maxWidth: 90,
                                    whiteSpace: "nowrap" as const,
                                  }
                                : {}),
                            }}
                          >
                              <Stack gap={4} align="left" style={{width: "fit-content"}}>
                                <JobProfitStatusPill
                                  status={row.status}
                                  emptyAsDash
                                />
                                {normalizeProfitStatus(row.status) ===
                                  "sent_to_accounts" && row.created_at ? (
                                  <Text size="xs" ml={20} c={muted}>
                                    {fmtDateTime(row.created_at)}
                                  </Text>
                                ) : null}
                              </Stack>
                          </td>
                          {isApprovalMode ? (
                            <td style={tdPad}>
                              <Text
                                size="sm"
                                c={row.hold_remark?.trim() ? fg : muted}
                                lineClamp={1}
                                style={{
                                  maxWidth: 280,
                                  wordBreak: "break-word",
                                }}
                              >
                                {row.hold_remark?.trim() || "—"}
                              </Text>
                            </td>
                          ) : null}
                          {!isApprovalMode ? (
                            <>
                              <td style={tdPad}>
                                {(() => {
                                  const accountsChecked =
                                    isAccountsProfitVerified({
                                      accounts_verified: row.accounts_verified,
                                    });
                                  return (
                                    <Stack gap={4}>
                                      <Checkbox
                                        label="Accounts Verify"
                                        checked={accountsChecked}
                                        disabled={accountsChecked}
                                        styles={{
                                          label: {
                                            fontFamily: theme.fontSans,
                                            fontSize: 12,
                                            fontWeight: 600,
                                          },
                                        }}
                                        onChange={() =>
                                          handleAccountsVerify(row)
                                        }
                                      />
                                      {accountsChecked ? (
                                        <Stack gap={0}>
                                          <Text size="xs" c={muted}>
                                            {row.accounts_by?.trim() || "—"}
                                          </Text>
                                          {row.accounts_at ? (
                                            <Text size="xs" c={muted}>
                                              {fmtDateTime(row.accounts_at)}
                                            </Text>
                                          ) : null}
                                        </Stack>
                                      ) : null}
                                    </Stack>
                                  );
                                })()}
                              </td>
                              <td style={tdPad}>
                                {(() => {
                                  const salespersonChecked =
                                    isSalespersonProfitVerified({
                                      salesperson_verified:
                                        row.salesperson_verified,
                                      verified: row.verified,
                                      status: row.status,
                                    });
                                  const canSalespersonVerify =
                                    canShowSalespersonVerify({
                                      is_sales: row.is_sales,
                                      status: row.status,
                                      accounts_verified: row.accounts_verified,
                                    });
                                  if (
                                    row.is_sales !== true &&
                                    row.is_sales !== false
                                  ) {
                                    return (
                                      <Text size="sm" c={muted}>
                                        —
                                      </Text>
                                    );
                                  }
                                  return (
                                    <Stack gap={4}>
                                      <Checkbox
                                        label="Pricing Verify"
                                        checked={salespersonChecked}
                                        disabled={
                                          salespersonChecked ||
                                          !canSalespersonVerify
                                        }
                                        styles={{
                                          label: {
                                            fontFamily: theme.fontSans,
                                            fontSize: 12,
                                            fontWeight: 600,
                                          },
                                        }}
                                        onChange={() =>
                                          handleSalespersonVerify(row)
                                        }
                                      />
                                      {salespersonChecked ? (
                                        <Stack gap={0}>
                                          <Text size="xs" c={muted}>
                                            {row.verified_by?.trim() ||
                                              row.confirmed_by?.trim() ||
                                              "—"}
                                          </Text>
                                          {(row.verified_at ||
                                            row.confirmed_at) && (
                                            <Text size="xs" c={muted}>
                                              {fmtDateTime(
                                                row.verified_at ||
                                                  row.confirmed_at,
                                              )}
                                            </Text>
                                          )}
                                        </Stack>
                                      ) : null}
                                    </Stack>
                                  );
                                })()}
                              </td>
                            </>
                          ) : null}
                          <td style={tdPad}>
                            <Text
                              size="sm"
                              c={fg}
                              lineClamp={isApprovalMode ? 1 : undefined}
                            >
                              {row.verified_by?.trim() || "—"}
                            </Text>
                            {!isApprovalMode && row.verified_at ? (
                              <Text size="xs" c={muted} mt={2}>
                                {fmtDateTime(row.verified_at)}
                              </Text>
                            ) : null}
                          </td>
                          {!isApprovalMode ? (
                            <td style={tdPad}>
                              <Text size="sm" c={fg}>
                                {row.confirmed_by?.trim() || "—"}
                              </Text>
                              {row.confirmed_at ? (
                                <Text size="xs" c={muted} mt={2}>
                                  {fmtDateTime(row.confirmed_at)}
                                </Text>
                              ) : null}
                            </td>
                          ) : null}
                          {isApprovalMode ? (
                            <td
                              style={{
                                ...erpListStickyActionTdStyle(theme),
                                right: APPROVAL_ACTIONS_COL_WIDTH,
                                width: APPROVAL_SELECT_COL_WIDTH,
                                minWidth: APPROVAL_SELECT_COL_WIDTH,
                                height: APPROVAL_ROW_HEIGHT,
                                maxHeight: APPROVAL_ROW_HEIGHT,
                                padding: APPROVAL_ACTION_PAD,
                                boxSizing: "border-box",
                                textAlign: "left",
                                verticalAlign: "middle",
                                overflow: "hidden",
                              }}
                            >
                              <Checkbox
                                aria-label={`Select shipment ${shipmentId || rowIndex + 1}`}
                                checked={rowSelected}
                                disabled={!shipmentId || loading}
                                onChange={() =>
                                  toggleApprovalRowSelected(shipmentId)
                                }
                              />
                            </td>
                          ) : null}
                          <td
                            style={{
                              ...erpListStickyActionTdStyle(theme),
                              ...(isApprovalMode
                                ? {
                                    width: APPROVAL_ACTIONS_COL_WIDTH,
                                    minWidth: APPROVAL_ACTIONS_COL_WIDTH,
                                    height: APPROVAL_ROW_HEIGHT,
                                    maxHeight: APPROVAL_ROW_HEIGHT,
                                    padding: APPROVAL_ACTION_PAD,
                                    boxSizing: "border-box",
                                    boxShadow: "none",
                                    borderLeft: "none",
                                    overflow: "hidden",
                                    verticalAlign: "middle",
                                    textAlign: "left",
                                  }
                                : {}),
                            }}
                          >
                            {isApprovalMode && rowSelected ? (
                              <Group
                                gap={4}
                                wrap="nowrap"
                                grow
                                preventGrowOverflow={false}
                                align="stretch"
                                justify="flex-start"
                                style={{
                                  width: "100%",
                                  height: APPROVAL_ACTION_INNER_HEIGHT,
                                }}
                              >
                                <Tooltip label="Approve" withArrow>
                                  <Box
                                    component="span"
                                    style={{
                                      display: "flex",
                                      flex: 1,
                                      height: "100%",
                                      minWidth: 0,
                                    }}
                                  >
                                    <ActionIcon
                                      variant="filled"
                                      color="#105476"
                                      aria-label="Approve"
                                      radius={4}
                                      styles={{
                                        root: {
                                          flex: 1,
                                          width: "100%",
                                          height: "100%",
                                          minHeight:
                                            APPROVAL_ACTION_INNER_HEIGHT,
                                        },
                                      }}
                                      onClick={() => handleApproveHold(row)}
                                    >
                                      <IconCheck
                                        size={APPROVAL_ACTION_ICON_SIZE}
                                      />
                                    </ActionIcon>
                                  </Box>
                                </Tooltip>
                                <Tooltip label="Reject" withArrow>
                                  <Box
                                    component="span"
                                    style={{
                                      display: "flex",
                                      flex: 1,
                                      height: "100%",
                                      minWidth: 0,
                                    }}
                                  >
                                    <ActionIcon
                                      variant="filled"
                                      color="red"
                                      aria-label="Reject"
                                      radius={4}
                                      styles={{
                                        root: {
                                          flex: 1,
                                          width: "100%",
                                          height: "100%",
                                          minHeight:
                                            APPROVAL_ACTION_INNER_HEIGHT,
                                        },
                                      }}
                                      onClick={() => handleRejectHold(row)}
                                    >
                                      <IconX
                                        size={APPROVAL_ACTION_ICON_SIZE}
                                      />
                                    </ActionIcon>
                                  </Box>
                                </Tooltip>
                              </Group>
                            ) : null}
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </Box>
            ),
          }}
        />
      </Box>
    </MantineProvider>
  );
}

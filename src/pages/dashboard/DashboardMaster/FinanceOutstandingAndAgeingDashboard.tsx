import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Alert, Box, Group, MantineProvider, Stack, Text } from "@mantine/core";
import { IconChevronLeft } from "@tabler/icons-react";
import { useMediaQuery } from "@mantine/hooks";
import { useLocation, useNavigate } from "react-router-dom";
import { ERPListToolbar } from "../../../components";
import {
  ERP_LIST_GEIST_ROOT_CLASS,
  erpListGeistMantineTheme,
  erpListGeistRootTypography,
} from "../../../components/ERPListPage/erpListGeistShell";
import useAuthStore from "../../../store/authStore";
import { usePipelineReportCurrencyStore } from "../../../store/pipelineReportCurrencyStore";
import { useDashboardChartSearch } from "../../../hooks/useDashboardChartSearch";
import type { OutstandingListFilters } from "./financeOutstandingAgeing/components/OutstandingPageHeader";
import { AgeingSummaryBar } from "./financeOutstandingAgeing/components/AgeingSummaryBar";
import {
  CustomerDocsDrawer,
  type CustomerDocsDrawerTarget,
  type FinanceDashboardReturnState,
  type FinanceDocsDrawerRestoreState,
} from "./financeOutstandingAgeing/components/CustomerDocsDrawer";
import {
  BranchCustomersDrawer,
  type BranchCustomersTarget,
} from "./financeOutstandingAgeing/components/BranchCustomersDrawer";
import { OutstandingPageHeader } from "./financeOutstandingAgeing/components/OutstandingPageHeader";
import {
  OutstandingTable,
  OutstandingTablePaginationBar,
  type OutstandingDocsBucket,
} from "./financeOutstandingAgeing/components/OutstandingTable";
import { ViewToggle } from "./financeOutstandingAgeing/components/PartyTabs";
import { fetchOutstandingAgeing } from "./financeOutstandingAgeing/financeOutstandingAgeingApi";
import {
  emptyFinanceOutstandingAgeing,
  getPartySlice,
  normalizeFinanceOutstandingAgeing,
} from "./financeOutstandingAgeing/financeOutstandingAgeingNormalize";
import type {
  FinanceOutstandingAgeingData,
  OutstandingPartyType,
  OutstandingTableRow,
  OutstandingViewMode,
} from "./financeOutstandingAgeing/financeOutstandingAgeingTypes";
import {
  activeBranchCodeOf,
  availableBranchesFromResponse,
  outstandingBranchFilterOptions,
  type BranchLike,
} from "./outstandingListFilterOptions";
import {
  nextOutstandingSort,
  type OutstandingSortState,
} from "./outstandingListSort";
import { getDashboardCurrencySymbol } from "./outstandingDashboardDisplay";
import {
  getDefaultBranchCountryCode,
  getDefaultBranchCurrencyCode,
  resolveOutstandingDisplayCurrency,
  type BranchCurrencyContext,
} from "../../../utils/userNumberFormat";

const PAGE_LIMIT = 30;

type FinanceRouteState = FinanceDashboardReturnState & {
  restoreDocsDrawer?: FinanceDocsDrawerRestoreState | null;
};

const FinanceOutstandingAndAgeingDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const isMobile = useMediaQuery("(max-width: 48em)");
  const routeState = (location.state || {}) as FinanceRouteState;
  const user = useAuthStore((state) => state.user);
  const company = user?.company?.company_name || "PENTAGON INDIA";
  const isAdmin = Boolean(user?.is_staff);
  const defaultBranchCode = useMemo(
    () => (isAdmin ? "" : activeBranchCodeOf(user?.branches)),
    [isAdmin, user?.branches],
  );
  const [apiBranches, setApiBranches] = useState<BranchLike[]>([]);
  const branchOptions = useMemo(
    () =>
      outstandingBranchFilterOptions(
        apiBranches.length ? apiBranches : user?.branches,
        isAdmin,
      ),
    [apiBranches, isAdmin, user?.branches],
  );

  const [data, setData] = useState<FinanceOutstandingAgeingData>(
    emptyFinanceOutstandingAgeing(),
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<OutstandingListFilters>({
    location: routeState.location?.trim() || "",
    branch_code:
      routeState.branch_code != null
        ? String(routeState.branch_code).trim()
        : defaultBranchCode,
    trade: routeState.trade?.trim().toUpperCase() || "",
    service: routeState.service?.trim().toUpperCase() || "",
    customer_name: routeState.customer_name?.trim() || "",
    risk: routeState.risk?.trim() || "",
  });
  const [sort, setSort] = useState<OutstandingSortState>(() =>
    routeState.sortBy
      ? { key: String(routeState.sortBy), dir: routeState.sortDir === "asc" ? "asc" : "desc" }
      : null,
  );
  const [partyType] = useState<OutstandingPartyType>("customer");
  const [viewMode, setViewMode] = useState<OutstandingViewMode>(
    routeState.viewMode === "party" ||
    (routeState.restoreDocsDrawer && !routeState.restoreDocsDrawer.returnToBranch)
      ? "party"
      : "branch",
  );
  const [pageIndex, setPageIndex] = useState(() => {
    const n = Number(routeState.listIndex);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  const [docsTarget, setDocsTarget] = useState<CustomerDocsDrawerTarget | null>(null);
  const [branchTarget, setBranchTarget] = useState<BranchCustomersTarget | null>(null);
  const requestSeq = useRef(0);
  const restoredDocsDrawerKeyRef = useRef<string | null>(null);
  const {
    input: searchInput,
    setInput: setSearchInput,
    committed: committedSearch,
    commit: commitSearch,
  } = useDashboardChartSearch();

  const listQueryKey = `${viewMode}|${filters.location}|${filters.branch_code}|${filters.trade}|${filters.service}|${filters.customer_name}|${filters.risk}|${committedSearch}|${defaultBranchCode}|${sort?.key ?? ""}|${sort?.dir ?? ""}`;
  const [appliedListQueryKey, setAppliedListQueryKey] = useState(listQueryKey);
  if (listQueryKey !== appliedListQueryKey) {
    setAppliedListQueryKey(listQueryKey);
    setPageIndex(0);
  }

  const displayCurrencyMode = usePipelineReportCurrencyStore((state) => state.mode);
  const currencyBranches = user?.branches as unknown as BranchCurrencyContext[] | undefined;
  const branchCountryCode =
    getDefaultBranchCountryCode(currencyBranches) || user?.country?.country_code || "";
  const branchCurrencyCode = getDefaultBranchCurrencyCode(currencyBranches);
  const currencySymbol = useCallback(
    (summaryCurrency?: string | null) => {
      const code =
        displayCurrencyMode === "USD"
          ? "USD"
          : resolveOutstandingDisplayCurrency(
              summaryCurrency,
              branchCurrencyCode,
              branchCountryCode,
            );
      return getDashboardCurrencySymbol(code, branchCountryCode);
    },
    [displayCurrencyMode, branchCurrencyCode, branchCountryCode],
  );
  const currencySymbolRef = useRef(currencySymbol);
  currencySymbolRef.current = currencySymbol;

  useEffect(() => {
    if (isAdmin || !defaultBranchCode) return;
    setFilters((prev) =>
      prev.branch_code ? prev : { ...prev, branch_code: defaultBranchCode },
    );
  }, [defaultBranchCode, isAdmin]);

  /** Re-open docs drawer when returning from invoice / JV / receipt / etc. */
  useEffect(() => {
    const st = (location.state || {}) as FinanceRouteState;
    const restore = st.restoreDocsDrawer;
    const code = (restore?.customerCode || "").trim();
    if (!code) return;
    if (restoredDocsDrawerKeyRef.current === location.key) return;
    restoredDocsDrawerKeyRef.current = location.key;

    const name = (restore?.customerName || code).trim();
    const drawerIdx = Number(restore?.drawerIndex);
    setViewMode(restore?.returnToBranch ? "branch" : "party");
    if (restore?.returnToBranch) setBranchTarget(restore.returnToBranch);
    setDocsTarget({
      customerCode: code,
      customerName: name,
      bucket: restore?.bucket ?? null,
      drawerIndex: Number.isFinite(drawerIdx) && drawerIdx >= 0 ? drawerIdx : 0,
      ...(restore?.returnToBranch ? { returnToBranch: restore.returnToBranch } : {}),
    });

    const { restoreDocsDrawer: _omit, ...restState } = st;
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: restState,
    });
  }, [location.key, location.state, location.pathname, location.search, navigate]);

  const loadDashboard = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setLoadError(null);
    const searchTerm = committedSearch.trim();
    try {
      const body = await fetchOutstandingAgeing({
        company,
        branch: viewMode === "branch",
        branch_code: filters.branch_code || undefined,
        trade: filters.trade || undefined,
        service: filters.service || undefined,
        index: pageIndex,
        limit: PAGE_LIMIT,
        ...(filters.location && { location: filters.location }),
        ...(filters.customer_name && { customer_name: filters.customer_name }),
        ...(filters.risk && { risk: filters.risk }),
        ...(searchTerm && { search: searchTerm }),
        ...(sort?.key && { sort_by: sort.key, sort_dir: sort.dir }),
      });
      if (seq !== requestSeq.current) return;
      const nextBranches = availableBranchesFromResponse(body);
      if (nextBranches.length) setApiBranches(nextBranches);
      setData(() => {
        const summaryCurrency = (body as { summary?: { currency?: string } } | null)?.summary
          ?.currency;
        const next = normalizeFinanceOutstandingAgeing(
          body,
          viewMode,
          currencySymbolRef.current(summaryCurrency),
        );
        return next;
      });
    } catch {
      if (seq !== requestSeq.current) return;
      setData(emptyFinanceOutstandingAgeing());
      setLoadError(
        isAdmin || filters.branch_code || defaultBranchCode
          ? "Unable to load outstanding & ageing data. Please refresh or try again later."
          : "Select an active branch to load finance outstanding & ageing.",
      );
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [
    defaultBranchCode,
    company,
    committedSearch,
    displayCurrencyMode,
    filters.branch_code,
    filters.customer_name,
    filters.location,
    filters.risk,
    filters.service,
    filters.trade,
    isAdmin,
    pageIndex,
    sort,
    viewMode,
  ]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const partySlice = useMemo(() => getPartySlice(data, partyType), [data, partyType]);
  const tableSection = viewMode === "branch" ? partySlice.byBranch : partySlice.byParty;
  const partyColumnLabel = partyType === "agent" ? "Agent" : "Customer";

  const tablePagination = data.pagination
    ? {
        index: pageIndex,
        limit: PAGE_LIMIT,
        total: data.pagination.total,
        loading,
        onPrev: () => setPageIndex((prev) => Math.max(0, prev - PAGE_LIMIT)),
        onNext: () => setPageIndex((prev) => prev + PAGE_LIMIT),
      }
    : undefined;

  const openCustomerDocs = useCallback(
    (row: OutstandingTableRow, bucket?: OutstandingDocsBucket | null) => {
      const code = (row.id || "").trim();
      if (!code) return;
      setDocsTarget({
        customerCode: code,
        customerName: (row.customerName || row.primaryLabel || code).trim(),
        bucket: bucket ?? null,
      });
    },
    [],
  );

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
        {loadError ? (
          <Alert color="red" variant="light" radius="md" title="Could not load data" mx={10}>
            {loadError}
          </Alert>
        ) : null}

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
                  fontFamily: "'Geist', sans-serif",
                  fontWeight: 550,
                }}
              >
                {data.meta.title}
              </Text>
              <Box mt={8} mb={4}>
                <ViewToggle
                  value={viewMode}
                  onChange={setViewMode}
                  partyLabel={partyColumnLabel}
                />
              </Box>
              <Text fz={11} fw={600} c="#8AA0B9" style={{ lineHeight: 1.4 }}>
                {data.meta.subtitle ||
                  `Net Outstanding — · 0 open invoices · 0 ${viewMode === "branch" ? "branches" : "customers"}`}
              </Text>
              </Box>
            </Group>
          }
          actions={
            <OutstandingPageHeader
              meta={data.meta}
              locationOptions={branchOptions}
              filters={filters}
              onFiltersChange={setFilters}
              searchInput={searchInput}
              onSearchInputChange={setSearchInput}
              onSearchCommit={(v) => {
                commitSearch(v);
              }}
              onSearchClear={() => {
                commitSearch("");
              }}
            />
          }
        />

        <AgeingSummaryBar buckets={partySlice.ageingBuckets} />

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
          <OutstandingTable
            section={tableSection}
            viewMode={viewMode}
            partyLabel={partyColumnLabel}
            currency={currencySymbol(data.currency)}
            loading={loading}
            embedded
            onCustomerClick={openCustomerDocs}
            onBranchClick={(row) => {
              if (!row.branchCode) return;
              setBranchTarget({ branchCode: row.branchCode, branchName: row.primaryLabel, index: 0 });
            }}
            sort={sort}
            onSort={(key) => setSort((prev) => nextOutstandingSort(prev, key))}
          />
        </Box>
        {tablePagination && tablePagination.total > 0 ? (
          <Box style={{ minWidth: 0, padding: "10px 70px 0 16px" }}>
            <OutstandingTablePaginationBar pagination={tablePagination} compact={Boolean(isMobile)} />
          </Box>
        ) : null}
      </Stack>

      <BranchCustomersDrawer
        key={branchTarget?.branchCode || "none"}
        opened={!!branchTarget && !docsTarget}
        target={branchTarget}
        company={company}
        trade={filters.trade}
        service={filters.service}
        search={committedSearch.trim()}
        customerName={filters.customer_name}
        currencySymbol={currencySymbol}
        onIndexChange={(index) =>
          setBranchTarget((prev) => (prev ? { ...prev, index } : prev))
        }
        onClose={() => setBranchTarget(null)}
        onCustomerClick={(row, bucket) => {
          const code = (row.id || "").trim();
          if (!code || !branchTarget) return;
          setDocsTarget({
            customerCode: code,
            customerName: (row.customerName || row.primaryLabel || code).trim(),
            bucket: bucket ?? null,
            returnToBranch: branchTarget,
          });
        }}
      />

      <CustomerDocsDrawer
        opened={!!docsTarget}
        target={docsTarget}
        company={company}
        branchCode={docsTarget?.returnToBranch?.branchCode || filters.branch_code}
        trade={filters.trade}
        service={filters.service}
        returnFilters={{
          location: filters.location || null,
          branch_code: filters.branch_code,
          trade: filters.trade || null,
          service: filters.service || null,
          customer_name: filters.customer_name || null,
          risk: filters.risk || null,
          listIndex: pageIndex,
          viewMode,
          sortBy: sort?.key ?? null,
          sortDir: sort?.dir ?? null,
        }}
        onClose={() => {
          setDocsTarget(null);
          if (docsTarget?.returnToBranch) setBranchTarget(null);
        }}
        onBack={
          docsTarget?.returnToBranch
            ? () => {
                setBranchTarget(docsTarget.returnToBranch ?? null);
                setDocsTarget(null);
              }
            : undefined
        }
        onBucketChange={(bucket) =>
          setDocsTarget((prev) => (prev ? { ...prev, bucket } : prev))
        }
      />
      </Box>
    </MantineProvider>
  );
};

export default FinanceOutstandingAndAgeingDashboard;

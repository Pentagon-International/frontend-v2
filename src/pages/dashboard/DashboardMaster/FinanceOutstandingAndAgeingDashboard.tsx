import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Box, Flex, Skeleton } from "@mantine/core";
import { useLocation, useNavigate } from "react-router-dom";
import { ERP_LIST_FONT_SANS, ERP_LIST_GEIST_ROOT_CLASS } from "../../../components/ERPListPage/erpListGeistShell";
import useAuthStore from "../../../store/authStore";
import { usePipelineReportCurrencyStore } from "../../../store/pipelineReportCurrencyStore";
import { useDashboardChartSearch } from "../../../hooks/useDashboardChartSearch";
import type { PeriodGranularity } from "./collectionTargetVsPerformance/components/PeriodPillGroup";
import type { OutstandingListFilters } from "./financeOutstandingAgeing/components/OutstandingPageHeader";
import { AgeingSummaryBar } from "./financeOutstandingAgeing/components/AgeingSummaryBar";
import {
  CustomerDocsDrawer,
  type CustomerDocsDrawerTarget,
  type FinanceDashboardReturnState,
  type FinanceDocsDrawerRestoreState,
} from "./financeOutstandingAgeing/components/CustomerDocsDrawer";
import { OutstandingPageHeader } from "./financeOutstandingAgeing/components/OutstandingPageHeader";
import {
  OutstandingTable,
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
import { OST_PAGE_BG } from "./financeOutstandingAgeing/theme";
import {
  activeBranchCodeOf,
  availableBranchesFromResponse,
  outstandingBranchFilterOptions,
  type BranchLike,
} from "./outstandingListFilterOptions";

const PAGE_LIMIT = 30;

type FinanceRouteState = FinanceDashboardReturnState & {
  restoreDocsDrawer?: FinanceDocsDrawerRestoreState | null;
};

const FinanceOutstandingAndAgeingDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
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
  const [periodGranularity, setPeriodGranularity] = useState<PeriodGranularity>("month");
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
  const [partyType] = useState<OutstandingPartyType>("customer");
  const [viewMode, setViewMode] = useState<OutstandingViewMode>(
    routeState.viewMode === "party" || routeState.restoreDocsDrawer ? "party" : "branch",
  );
  const [pageIndex, setPageIndex] = useState(() => {
    const n = Number(routeState.listIndex);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  const [docsTarget, setDocsTarget] = useState<CustomerDocsDrawerTarget | null>(null);
  const requestSeq = useRef(0);
  const restoredDocsDrawerKeyRef = useRef<string | null>(null);
  const {
    input: searchInput,
    setInput: setSearchInput,
    committed: committedSearch,
    commit: commitSearch,
  } = useDashboardChartSearch();

  const listQueryKey = `${viewMode}|${filters.location}|${filters.branch_code}|${filters.trade}|${filters.service}|${filters.customer_name}|${filters.risk}|${committedSearch}|${defaultBranchCode}`;
  const [appliedListQueryKey, setAppliedListQueryKey] = useState(listQueryKey);
  if (listQueryKey !== appliedListQueryKey) {
    setAppliedListQueryKey(listQueryKey);
    setPageIndex(0);
  }

  const displayCurrencyMode = usePipelineReportCurrencyStore((state) => state.mode);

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
    setViewMode("party");
    setDocsTarget({
      customerCode: code,
      customerName: name,
      bucket: restore?.bucket ?? null,
      drawerIndex: Number.isFinite(drawerIdx) && drawerIdx >= 0 ? drawerIdx : 0,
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
      });
      if (seq !== requestSeq.current) return;
      const nextBranches = availableBranchesFromResponse(body);
      if (nextBranches.length) setApiBranches(nextBranches);
      setData((prev) => {
        const next = normalizeFinanceOutstandingAgeing(body, viewMode);
        const hasListOptions =
          (next.filterOptions?.customers?.length ?? 0) > 1 ||
          (next.filterOptions?.locations?.length ?? 0) > 1;
        return {
          ...next,
          filterOptions: hasListOptions ? next.filterOptions : prev.filterOptions,
        };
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
    viewMode,
  ]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const partySlice = useMemo(() => getPartySlice(data, partyType), [data, partyType]);
  const tableSection = viewMode === "branch" ? partySlice.byBranch : partySlice.byParty;
  const partyColumnLabel = partyType === "agent" ? "Agent" : "Customer";

  const customerOptions = data.filterOptions?.customers ?? [
    { value: "", label: "All customers" },
  ];
  const locationOptions = branchOptions;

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
    <Box
      className={ERP_LIST_GEIST_ROOT_CLASS}
      style={{
        background: OST_PAGE_BG,
        fontFamily: ERP_LIST_FONT_SANS,
        borderRadius: 12,
        minHeight: 400,
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      <Box px={{ base: 12, sm: 16 }} py="md" style={{ minWidth: 0 }}>
        {loadError ? (
          <Alert color="red" variant="light" mb="md" radius="md" title="Could not load data">
            {loadError}
          </Alert>
        ) : null}

        <OutstandingPageHeader
          meta={data.meta}
          periodGranularity={periodGranularity}
          onPeriodGranularityChange={setPeriodGranularity}
          customerOptions={customerOptions}
          locationOptions={locationOptions}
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
          filterOptions={data.filterOptions}
          onRefresh={() => void loadDashboard()}
        />

        <Flex
          align={{ base: "stretch", sm: "center" }}
          direction={{ base: "column", sm: "row" }}
          gap={12}
          wrap="wrap"
          mb={14}
          style={{ minWidth: 0 }}
        >
          {/* <PartyTabs data={data} value={partyType} onChange={setPartyType} /> */}
          <Box visibleFrom="sm" style={{ flex: 1, minWidth: 8 }} />
          <Box
            w="100%"
            style={{
              minWidth: 0,
              display: "flex",
            }}
          >
            <ViewToggle
              value={viewMode}
              onChange={setViewMode}
              partyLabel={partyColumnLabel}
            />
          </Box>
        </Flex>

        <Box
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 10,
            minWidth: 0,
            maxWidth: "100%",
            overflow: "hidden",
          }}
          pt={{ base: 12, sm: 16 }}
          px={{ base: 10, sm: 18 }}
          pb={8}
        >
          {loading ? (
            <Skeleton height={100} mb={16} radius="md" />
          ) : (
            <AgeingSummaryBar buckets={partySlice.ageingBuckets} currency={data.currency} />
          )}
          <OutstandingTable
            section={tableSection}
            viewMode={viewMode}
            partyLabel={partyColumnLabel}
            currency={data.currency}
            loading={loading}
            pagination={tablePagination}
            embedded
            onCustomerClick={openCustomerDocs}
          />
        </Box>
      </Box>

      <CustomerDocsDrawer
        opened={!!docsTarget}
        target={docsTarget}
        company={company}
        branchCode={filters.branch_code}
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
        }}
        onClose={() => setDocsTarget(null)}
        onBucketChange={(bucket) =>
          setDocsTarget((prev) => (prev ? { ...prev, bucket } : prev))
        }
      />
    </Box>
  );
};

export default FinanceOutstandingAndAgeingDashboard;

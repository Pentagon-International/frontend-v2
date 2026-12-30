import { useEffect, useState } from "react";
import { ActionIcon, Alert, Box, Drawer, Group, ScrollArea, Stack, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconChevronLeft, IconX } from "@tabler/icons-react";
import { usePipelineReportCurrencyStore } from "../../../../../store/pipelineReportCurrencyStore";
import { outstandingCountLabel } from "../../outstandingDashboardDisplay";
import { nextOutstandingSort, type OutstandingSortState } from "../../outstandingListSort";
import { fetchOutstandingAgeing } from "../financeOutstandingAgeingApi";
import {
  emptyFinanceOutstandingAgeing,
  normalizeFinanceOutstandingAgeing,
} from "../financeOutstandingAgeingNormalize";
import type { FinanceOutstandingAgeingData } from "../financeOutstandingAgeingTypes";
import {
  OutstandingTable,
  OutstandingTablePaginationBar,
  type OutstandingCustomerClickHandler,
} from "./OutstandingTable";

const PAGE_SIZE = 30;

export type BranchCustomersTarget = {
  branchCode: string;
  branchName: string;
  index?: number;
};

export function BranchCustomersDrawer({
  opened,
  target,
  company,
  trade,
  service,
  search,
  customerName,
  currencySymbol,
  onIndexChange,
  onClose,
  onCustomerClick,
}: {
  opened: boolean;
  target: BranchCustomersTarget | null;
  company: string;
  trade?: string;
  service?: string;
  search?: string;
  customerName?: string;
  currencySymbol: (currency?: string | null) => string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  onCustomerClick: OutstandingCustomerClickHandler;
}) {
  const isMobile = useMediaQuery("(max-width: 48em)") ?? false;
  const displayCurrencyMode = usePipelineReportCurrencyStore((s) => s.mode);
  const [data, setData] = useState<FinanceOutstandingAgeingData>(emptyFinanceOutstandingAgeing());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<OutstandingSortState>(null);
  const branchCode = target?.branchCode || "";
  const index = target?.index ?? 0;

  useEffect(() => {
    setSort(null);
  }, [branchCode]);

  useEffect(() => {
    if (!opened || !branchCode) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const body = await fetchOutstandingAgeing({
          company,
          branch: false,
          branch_code: branchCode,
          trade: trade || undefined,
          service: service || undefined,
          search: search || undefined,
          customer_name: customerName || undefined,
          index,
          limit: PAGE_SIZE,
          ...(sort?.key ? { sort_by: sort.key, sort_dir: sort.dir } : {}),
        });
        if (cancelled) return;
        const apiCurrency = (body as { summary?: { currency?: string } } | null)?.summary?.currency;
        setData(normalizeFinanceOutstandingAgeing(body, "party", currencySymbol(apiCurrency)));
      } catch {
        if (!cancelled) {
          setData(emptyFinanceOutstandingAgeing());
          setError("Unable to load customers for this branch.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    opened,
    branchCode,
    company,
    trade,
    service,
    search,
    customerName,
    index,
    sort,
    currencySymbol,
    displayCurrencyMode,
  ]);

  const total = data.pagination?.total ?? 0;

  return (
    <Drawer
      opened={opened}
      onClose={onClose}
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
        style={{ display: "flex", flexDirection: "column", height: "100vh", maxHeight: "100%" }}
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
          <Group gap={10} wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
            <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Back" onClick={onClose}>
              <IconChevronLeft size={18} stroke={2} />
            </ActionIcon>
            <Text fw={600} fz={14} c="#0F172A" truncate style={{ minWidth: 0 }}>
              {target?.branchName || branchCode}
            </Text>
          </Group>
          <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Close drawer" onClick={onClose}>
            <IconX size={18} stroke={2} />
          </ActionIcon>
        </Box>
        <ScrollArea className="outstanding-drawer-scroll" type="scroll" scrollbarSize={8} style={{ flex: 1, minHeight: 0 }}>
          <Stack gap="md" p={20} pb={12}>
            {error ? (
              <Alert color="red" variant="light" title="Could not load data">
                {error}
              </Alert>
            ) : (
              <>
                {!loading ? (
                  <Text fz={13} fw={500} c="#64748B">
                    {data.meta.subtitle || outstandingCountLabel(total, "customer")}
                  </Text>
                ) : null}
                <Box
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid #E2E8F0",
                    borderRadius: 10,
                    overflow: "hidden",
                  }}
                >
                  <OutstandingTable
                    section={data.customer.byParty}
                    viewMode="party"
                    partyLabel="Customer"
                    currency={currencySymbol(data.currency)}
                    loading={loading}
                    embedded
                    hideTotal
                    onCustomerClick={onCustomerClick}
                    sort={sort}
                    onSort={(key) => {
                      setSort((prev) => nextOutstandingSort(prev, key));
                      onIndexChange(0);
                    }}
                  />
                  {!loading && data.customer.byParty.rows.length === 0 ? (
                    <Text ta="center" py="sm" fz={13} fw={500} c="#64748B">
                      No records found
                    </Text>
                  ) : null}
                </Box>
                {total > 0 ? (
                  <OutstandingTablePaginationBar
                    pagination={{
                      index,
                      limit: PAGE_SIZE,
                      total,
                      loading,
                      onPrev: () => onIndexChange(Math.max(0, index - PAGE_SIZE)),
                      onNext: () => onIndexChange(index + PAGE_SIZE),
                    }}
                    compact={isMobile}
                  />
                ) : null}
              </>
            )}
          </Stack>
        </ScrollArea>
      </Box>
    </Drawer>
  );
}

import { type Dispatch, type SetStateAction } from "react";
import { Box, Button, Group, Select } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { DashboardChartSearch } from "../../../../../components/DashboardChartSearch";
import PipelineReportCurrencySelect from "../../../PipelineReport/PipelineReportCurrencySelect";
import type { FinanceOutstandingAgeingData } from "../financeOutstandingAgeingTypes";
import {
  FIT_CONTENT_SELECT_STYLE,
  SERVICE_FILTER_OPTIONS,
  TRADE_FILTER_OPTIONS,
} from "../../outstandingListFilterOptions";

export type OutstandingListFilters = {
  location: string;
  branch_code: string;
  trade: string;
  service: string;
  customer_name: string;
  risk: string;
};

type OutstandingPageHeaderProps = {
  meta: FinanceOutstandingAgeingData["meta"];
  locationOptions: { value: string; label: string }[];
  filters: OutstandingListFilters;
  onFiltersChange: Dispatch<SetStateAction<OutstandingListFilters>>;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onSearchCommit: (value: string) => void;
  onSearchClear: () => void;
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

export function OutstandingPageHeader({
  meta,
  filters,
  onFiltersChange,
  locationOptions,
  searchInput,
  onSearchInputChange,
  onSearchCommit,
  onSearchClear,
}: OutstandingPageHeaderProps) {
  const isMobile = useMediaQuery("(max-width: 48em)");

  return (
    <Box style={{ width: isMobile ? "100%" : "max-content", minWidth: 0, paddingRight: 10 }}>
      <Group
        align="center"
        gap={8}
        wrap={isMobile ? "wrap" : "nowrap"}
        justify="flex-end"
        style={{ width: isMobile ? "100%" : "max-content" }}
      >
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
          {meta.asOfLabel}
        </Button>
        <PipelineReportCurrencySelect />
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
          onChange={(value) => onFiltersChange((prev) => ({ ...prev, risk: value || "" }))}
          style={isMobile ? { flex: "1 1 calc(50% - 4px)", minWidth: 0 } : FIT_CONTENT_SELECT_STYLE}
          styles={selectInputStyles}
        />
        <Select
          size="xs"
          radius={6}
          data={locationOptions}
          value={filters.branch_code}
          onChange={(value) =>
            onFiltersChange((prev) => ({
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
          onChange={(value) => onFiltersChange((prev) => ({ ...prev, trade: value || "" }))}
          style={isMobile ? { flex: "1 1 calc(50% - 4px)", minWidth: 0 } : FIT_CONTENT_SELECT_STYLE}
          styles={selectInputStyles}
        />
        <Select
          size="xs"
          radius={6}
          data={SERVICE_FILTER_OPTIONS}
          value={filters.service}
          onChange={(value) => onFiltersChange((prev) => ({ ...prev, service: value || "" }))}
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
            onChange={onSearchInputChange}
            onCommit={onSearchCommit}
            onClear={onSearchClear}
            placeholder="Search customer / salesperson"
          />
        </Box>
      </Group>
    </Box>
  );
}

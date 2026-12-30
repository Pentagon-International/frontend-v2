import { Box, Button, Flex, Group, Loader, SimpleGrid, Table, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import {
  outstandingSortMark,
  type OutstandingSortState,
} from "../../outstandingListSort";
import { branchDotColor } from "../../accountsDashboardNormalize";
import type {
  OutstandingTableRow,
  OutstandingTableSection,
  OutstandingViewMode,
} from "../financeOutstandingAgeingTypes";
import {
  BRANCH_CHIP_CITY,
  OST_BAD,
  OST_BAD_BG,
  OST_CARD_BG,
  OST_GOOD_BG,
  OST_INK,
  OST_INK_3,
  OST_INK_4,
  OST_LINE,
  OST_NAVY_800,
  OST_WARN_BG,
} from "../theme";

const TABLE_SCROLL_MAX_HEIGHT = "min(68vh, 720px)";
const OSTD_LIST_HEAD_BG = "#f8fafc";
/** Match Sales outstanding clickable links (blue, no underline). */
const LINK_BLUE = "#105476";

const stickyFirstColStyle = (bg: string, zIndex: number) => ({
  position: "sticky" as const,
  left: 0,
  zIndex,
  background: bg,
  boxShadow: "4px 0 8px -4px rgba(15, 23, 42, 0.12)",
  width: "15%",
  minWidth: 160,
});

const listTd = (extra?: Record<string, unknown>) => ({
  verticalAlign: "middle" as const,
  padding: "11px 8px",
  borderBottom: `1px solid ${OST_LINE}`,
  whiteSpace: "nowrap" as const,
  ...extra,
});

const headerTh = {
  background: OSTD_LIST_HEAD_BG,
  padding: "10px 8px",
  borderBottom: `1px solid ${OST_LINE}`,
  cursor: "pointer" as const,
  whiteSpace: "nowrap" as const,
};

function riskPillStyle(risk: OutstandingTableRow["risk"]) {
  if (risk === "high") return { bg: OST_BAD_BG, fg: "#b91c1c", label: "High" };
  if (risk === "medium") return { bg: OST_WARN_BG, fg: "#92400e", label: "Medium" };
  return { bg: OST_GOOD_BG, fg: "#166534", label: "Low" };
}

function watchTagStyle(tone?: "warn" | "bad") {
  if (tone === "bad") return { bg: OST_BAD_BG, fg: "#991b1b" };
  return { bg: OST_WARN_BG, fg: "#92400e" };
}

function formatCell(value: string, currency: string): string {
  if (!value || value === "—") return "—";
  if (!currency) return value;
  return `${currency}${value}`;
}

/** Aging / all-docs filter for customer document drawer (party view). */
export type OutstandingDocsBucket =
  | "unadjust"
  | "days_1_30"
  | "days_31_60"
  | "days_61_90"
  | "days_90_180"
  | "days_180_plus";

export type OutstandingCustomerClickHandler = (
  row: OutstandingTableRow,
  bucket?: OutstandingDocsBucket | null,
) => void;

type AmountMetric = {
  label: string;
  value: string;
  highlight?: boolean;
  /** When set (including null for all docs), amount is clickable in party view. */
  docsBucket?: OutstandingDocsBucket | null;
};

function rowAmountMetrics(row: OutstandingTableRow, currency: string): AmountMetric[] {
  return [
    { label: "Credit Days", value: row.amounts.credit_days },
    { label: "Credit Limit", value: formatCell(row.amounts.credit_amount, currency) },
    {
      label: "Outstanding",
      value: formatCell(row.amounts.outstanding, currency),
      docsBucket: null,
    },
    {
      label: "Unadjusted Credit",
      value: formatCell(row.amounts.unadjust, currency),
      docsBucket: "unadjust",
    },
    { label: "Net Outstanding", value: formatCell(row.amounts.net_outstanding, currency) },
    { label: "Overdue", value: formatCell(row.amounts.overdue, currency) },
    { label: "DSO Days", value: row.amounts.dso_days },
    {
      label: "1–30",
      value: formatCell(row.amounts.days1_30, currency),
      docsBucket: "days_1_30",
    },
    {
      label: "31–60",
      value: formatCell(row.amounts.days31_60, currency),
      docsBucket: "days_31_60",
    },
    {
      label: "61–90",
      value: formatCell(row.amounts.days61_90, currency),
      highlight: row.highlight60Plus,
      docsBucket: "days_61_90",
    },
    {
      label: "90–180",
      value: formatCell(row.amounts.days90_180, currency),
      highlight: row.highlight60Plus,
      docsBucket: "days_90_180",
    },
    {
      label: "180+",
      value: formatCell(row.amounts.days180_plus, currency),
      highlight: row.highlight60Plus,
      docsBucket: "days_180_plus",
    },
    { label: "Open lines", value: row.amounts.open_line_count },
  ];
}

const amountCellStyle = {
  textAlign: "center" as const,
  fontVariantNumeric: "tabular-nums" as const,
  whiteSpace: "nowrap" as const,
};

function DocsAmountText({
  value,
  isTotal,
  highlight,
  muted,
  clickable,
  onClick,
}: {
  value: string;
  isTotal?: boolean;
  highlight?: boolean;
  /** Non-clickable aging style (muted ink). Outstanding stays full ink. */
  muted?: boolean;
  clickable?: boolean;
  onClick?: () => void;
}) {
  if (clickable && onClick) {
    return (
      <Text
        fz={12}
        fw={600}
        lh={1.35}
        c={LINK_BLUE}
        style={{ ...amountCellStyle, cursor: "pointer" }}
        onClick={onClick}
      >
        {value}
      </Text>
    );
  }
  return (
    <Text
      fz={12}
      fw={600}
      lh={1.35}
      c={highlight ? OST_BAD : muted && !isTotal ? OST_INK_3 : OST_INK}
      style={amountCellStyle}
    >
      {value}
    </Text>
  );
}

function OutstandingTableMobileCard({
  row,
  isTotal,
  firstColumnLabel,
  currency,
  onCustomerClick,
  onBranchClick,
}: {
  row: OutstandingTableRow;
  isTotal?: boolean;
  firstColumnLabel: string;
  currency: string;
  onCustomerClick?: OutstandingCustomerClickHandler;
  onBranchClick?: (row: OutstandingTableRow) => void;
}) {
  if (row.isMoreFooter) {
    return (
      <Box
        py={12}
        px={12}
        style={{
          background: "#f8fafc",
          borderTop: `1px solid ${OST_LINE}`,
          textAlign: "center",
        }}
      >
        <Text size="sm" c="#64748B">
          + {row.moreCount ?? 0} more {firstColumnLabel.toLowerCase()}s ·{" "}
          <Text component="span" c={OST_NAVY_800} fw={600} style={{ cursor: "pointer" }}>
            View all
          </Text>
        </Text>
      </Box>
    );
  }

  const risk = riskPillStyle(row.risk);
  const branchLabel =
    row.branchName?.trim() ||
    (row.branchVariant ? BRANCH_CHIP_CITY[row.branchVariant] : undefined) ||
    row.primaryLabel;
  const chipCity = row.showBranchChip && branchLabel ? branchLabel : null;
  const rowBg = isTotal ? "#f8fafc" : OST_CARD_BG;
  const canOpenBranch = !!onBranchClick && !isTotal && !!row.branchCode;

  return (
    <Box
      px={12}
      py={10}
      onClick={canOpenBranch ? () => onBranchClick?.(row) : undefined}
      style={{
        borderBottom: isTotal ? "none" : `1px solid ${OST_LINE}`,
        borderTop: isTotal ? `2px solid ${OST_NAVY_800}` : undefined,
        background: rowBg,
        marginTop: isTotal ? 4 : 0,
        cursor: canOpenBranch ? "pointer" : undefined,
      }}
    >
      <Flex justify="space-between" align="flex-start" gap={8} wrap="nowrap">
        <Box style={{ minWidth: 0, flex: 1 }}>
          {chipCity ? (
            <Box
              component="span"
              role={canOpenBranch ? "button" : undefined}
              tabIndex={canOpenBranch ? 0 : undefined}
              onKeyDown={
                canOpenBranch
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onBranchClick?.(row);
                      }
                    }
                  : undefined
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontSize: 10,
                fontWeight: 600,
                padding: "2px 7px",
                borderRadius: 3,
                background: "#f8fafc",
                color: canOpenBranch ? LINK_BLUE : OST_INK,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                border: `1px solid ${OST_LINE}`,
                maxWidth: "100%",
              }}
            >
              {row.branchVariant ? (
                <Box
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    flexShrink: 0,
                    background: branchDotColor(row.branchVariant),
                  }}
                />
              ) : null}
              <Text component="span" style={{ whiteSpace: "nowrap" }}>
                {chipCity}
              </Text>
            </Box>
          ) : null}
          {onCustomerClick && !isTotal && row.id ? (
            <Text
              fz={12}
              fw={600}
              lh={1.35}
              c={LINK_BLUE}
              mt={chipCity ? 4 : 0}
              style={{ cursor: "pointer", whiteSpace: "normal", wordBreak: "break-word" }}
              onClick={() => onCustomerClick(row)}
            >
              {row.primaryLabel}
            </Text>
          ) : (
            <Text fz={12} fw={600} lh={1.35} c={OST_INK} mt={chipCity ? 4 : 0} style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
              {row.primaryLabel}
            </Text>
          )}
          {row.subtitle ? (
            <Text fz={11} fw={500} c="#64748b" mt={4} style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
              {row.subtitle}
              {row.watchLabel ? (
                <>
                  {" · "}
                  <Box
                    component="span"
                    style={{
                      display: "inline-block",
                      fontSize: 10,
                      fontWeight: 600,
                      padding: "2px 6px",
                      borderRadius: 3,
                      ...watchTagStyle(row.watchTone),
                      textTransform: "uppercase",
                      letterSpacing: "0.04em",
                      verticalAlign: "middle",
                    }}
                  >
                    {row.watchLabel}
                  </Box>
                </>
              ) : null}
            </Text>
          ) : null}
        </Box>
        {!isTotal ? (
          <Box
            component="span"
            style={{
              flexShrink: 0,
              fontSize: 10,
              fontWeight: 500,
              padding: "4px 10px",
              borderRadius: 9999,
              background: risk.bg,
              color: risk.fg,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            {risk.label}
          </Box>
        ) : null}
      </Flex>
      <SimpleGrid cols={2} spacing={8} mt={10}>
        {rowAmountMetrics(row, currency).map((metric) => {
          const canOpenDocs =
            !!onCustomerClick &&
            !isTotal &&
            !!row.id &&
            metric.docsBucket !== undefined;
          return (
            <Box key={metric.label}>
              <Text
                fz={10}
                fw={600}
                c={OST_INK_4}
                tt="uppercase"
                style={{ letterSpacing: "0.05em" }}
              >
                {metric.label}
              </Text>
              {canOpenDocs ? (
                <Text
                  fz={12}
                  fw={600}
                  lh={1.35}
                  c={LINK_BLUE}
                  mt={2}
                  style={{
                    fontVariantNumeric: "tabular-nums",
                    wordBreak: "break-word",
                    cursor: "pointer",
                  }}
                  onClick={() => onCustomerClick(row, metric.docsBucket)}
                >
                  {metric.value}
                </Text>
              ) : (
                <Text
                  fz={12}
                  fw={600}
                  lh={1.35}
                  c={metric.highlight ? OST_BAD : OST_INK}
                  mt={2}
                  style={{ fontVariantNumeric: "tabular-nums", wordBreak: "break-word" }}
                >
                  {metric.value}
                </Text>
              )}
            </Box>
          );
        })}
      </SimpleGrid>
    </Box>
  );
}

function OutstandingTableRowView({
  row,
  isTotal,
  firstColumnLabel,
  currency,
  onCustomerClick,
  onBranchClick,
}: {
  row: OutstandingTableRow;
  isTotal?: boolean;
  firstColumnLabel: string;
  currency: string;
  onCustomerClick?: OutstandingCustomerClickHandler;
  onBranchClick?: (row: OutstandingTableRow) => void;
}) {
  const rowBg = isTotal ? "#f8fafc" : "#ffffff";
  const canOpenDocs = !!onCustomerClick && !isTotal && !!row.id;
  const canOpenBranch = !!onBranchClick && !isTotal && !!row.branchCode;

  if (row.isMoreFooter) {
    return (
      <Table.Tr>
        <Table.Td colSpan={15} style={{ ...listTd(), background: "#f8fafc", textAlign: "center" }}>
          <Text size="sm" c="#64748B">
            + {row.moreCount ?? 0} more {firstColumnLabel.toLowerCase()}s ·{" "}
            <Text component="span" c={OST_NAVY_800} fw={600} style={{ cursor: "pointer" }}>
              View all
            </Text>
          </Text>
        </Table.Td>
      </Table.Tr>
    );
  }

  const risk = riskPillStyle(row.risk);
  const branchLabel =
    row.branchName?.trim() ||
    (row.branchVariant ? BRANCH_CHIP_CITY[row.branchVariant] : undefined) ||
    row.primaryLabel;
  const chipCity = row.showBranchChip && branchLabel ? branchLabel : null;

  return (
    <Table.Tr
      onClick={canOpenBranch ? () => onBranchClick?.(row) : undefined}
      style={{
        background: rowBg,
        fontWeight: isTotal ? 600 : 400,
        cursor: canOpenBranch ? "pointer" : undefined,
      }}
    >
      <Table.Td
        style={{
          ...listTd({ whiteSpace: "normal", wordBreak: "break-word" }),
          ...stickyFirstColStyle(rowBg, 1),
          borderTop: isTotal ? `2px solid ${OST_NAVY_800}` : undefined,
        }}
      >
        {chipCity ? (
          <Box>
            <Box
              component="span"
              role={canOpenBranch ? "button" : undefined}
              tabIndex={canOpenBranch ? 0 : undefined}
              onKeyDown={
                canOpenBranch
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onBranchClick?.(row);
                      }
                    }
                  : undefined
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontSize: 10,
                fontWeight: 600,
                padding: "2px 7px",
                borderRadius: 3,
                background: "#f8fafc",
                color: canOpenBranch ? LINK_BLUE : OST_INK,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                border: `1px solid ${OST_LINE}`,
              }}
            >
              {row.branchVariant ? (
                <Box
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: branchDotColor(row.branchVariant),
                  }}
                />
              ) : null}
              {chipCity}
            </Box>
            {row.primaryLabel && row.primaryLabel !== chipCity ? (
              onCustomerClick && !isTotal && row.id ? (
                <Text
                  fz={12}
                  fw={600}
                  lh={1.35}
                  c={LINK_BLUE}
                  mt={4}
                  style={{ cursor: "pointer" }}
                  onClick={() => onCustomerClick(row)}
                >
                  {row.primaryLabel}
                </Text>
              ) : (
                <Text fz={12} fw={600} lh={1.35} c={OST_INK} mt={4}>
                  {row.primaryLabel}
                </Text>
              )
            ) : null}
          </Box>
        ) : onCustomerClick && !isTotal && row.id ? (
          <Text
            fz={12}
            fw={600}
            lh={1.35}
            c={LINK_BLUE}
            style={{ cursor: "pointer", whiteSpace: "normal", wordBreak: "break-word" }}
            onClick={() => onCustomerClick(row)}
          >
            {row.primaryLabel}
          </Text>
        ) : (
          <Text fz={12} fw={600} lh={1.35} c={OST_INK} style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
            {row.primaryLabel}
          </Text>
        )}
        {row.subtitle ? (
          <Text fz={11} fw={500} c="#64748b" mt={chipCity ? 4 : 2} style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
            {row.subtitle}
            {row.watchLabel ? (
              <>
                {" · "}
                <Box
                  component="span"
                  style={{
                    display: "inline-block",
                    fontSize: 10,
                    fontWeight: 600,
                    padding: "2px 6px",
                    borderRadius: 3,
                    ...watchTagStyle(row.watchTone),
                    textTransform: "uppercase",
                    letterSpacing: "0.04em",
                    verticalAlign: "middle",
                  }}
                >
                  {row.watchLabel}
                </Box>
              </>
            ) : null}
          </Text>
        ) : null}
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <Text fz={12} fw={600} lh={1.35} c="#0f172a" style={amountCellStyle}>
          {row.amounts.credit_days}
        </Text>
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <Text fz={12} fw={600} lh={1.35} c="#0f172a" style={amountCellStyle}>
          {formatCell(row.amounts.credit_amount, currency)}
        </Text>
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <DocsAmountText
          value={formatCell(row.amounts.outstanding, currency)}
          isTotal={isTotal}
          clickable={canOpenDocs}
          onClick={() => onCustomerClick?.(row, null)}
        />
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        {canOpenDocs ? (
          <DocsAmountText
            value={formatCell(row.amounts.unadjust, currency)}
            clickable
            onClick={() => onCustomerClick?.(row, "unadjust")}
          />
        ) : (
          <Text fz={12} fw={600} lh={1.35} c="#0f172a" style={amountCellStyle}>
            {formatCell(row.amounts.unadjust, currency)}
          </Text>
        )}
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <Text fz={12} fw={600} lh={1.35} c={OST_INK} style={amountCellStyle}>
          {formatCell(row.amounts.net_outstanding, currency)}
        </Text>
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <Text fz={12} fw={600} lh={1.35} c="#0f172a" style={amountCellStyle}>
          {formatCell(row.amounts.overdue, currency)}
        </Text>
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <Text fz={12} fw={600} lh={1.35} c="#0f172a" style={amountCellStyle}>
          {row.amounts.dso_days}
        </Text>
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <DocsAmountText
          value={formatCell(row.amounts.days1_30, currency)}
          isTotal={isTotal}
          muted
          clickable={canOpenDocs}
          onClick={() => onCustomerClick?.(row, "days_1_30")}
        />
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <DocsAmountText
          value={formatCell(row.amounts.days31_60, currency)}
          isTotal={isTotal}
          muted
          clickable={canOpenDocs}
          onClick={() => onCustomerClick?.(row, "days_31_60")}
        />
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <DocsAmountText
          value={formatCell(row.amounts.days61_90, currency)}
          isTotal={isTotal}
          muted
          highlight={row.highlight60Plus}
          clickable={canOpenDocs}
          onClick={() => onCustomerClick?.(row, "days_61_90")}
        />
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <DocsAmountText
          value={formatCell(row.amounts.days90_180, currency)}
          isTotal={isTotal}
          muted
          highlight={row.highlight60Plus}
          clickable={canOpenDocs}
          onClick={() => onCustomerClick?.(row, "days_90_180")}
        />
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <DocsAmountText
          value={formatCell(row.amounts.days180_plus, currency)}
          isTotal={isTotal}
          muted
          highlight={row.highlight60Plus}
          clickable={canOpenDocs}
          onClick={() => onCustomerClick?.(row, "days_180_plus")}
        />
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        <Text fz={12} fw={600} lh={1.35} c="#0f172a" style={amountCellStyle}>
          {row.amounts.open_line_count}
        </Text>
      </Table.Td>
      <Table.Td ta="center" style={listTd()}>
        {isTotal ? (
          <Text fz={12} fw={600} lh={1.35} c={OST_INK_4}>
            —
          </Text>
        ) : (
          <Box
            component="span"
            style={{
              display: "inline-block",
              fontSize: 10,
              fontWeight: 500,
              padding: "4px 10px",
              borderRadius: 9999,
              background: risk.bg,
              color: risk.fg,
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            {risk.label}
          </Box>
        )}
      </Table.Td>
    </Table.Tr>
  );
}

export type OutstandingTablePagination = {
  index: number;
  limit: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  loading?: boolean;
};

type OutstandingTableProps = {
  section: OutstandingTableSection;
  viewMode: OutstandingViewMode;
  partyLabel: string;
  /** From API `summary.currency` (e.g. INR). */
  currency?: string;
  loading?: boolean;
  /** Customer list pagination (`index` / `limit` query params). */
  pagination?: OutstandingTablePagination;
  /** When true, table sits inside a parent card (no extra outer border). */
  embedded?: boolean;
  hideTotal?: boolean;
  /** Party (customer) rows: open document breakdown drawer (optional aging bucket). */
  onCustomerClick?: OutstandingCustomerClickHandler;
  onBranchClick?: (row: OutstandingTableRow) => void;
  sort?: OutstandingSortState;
  onSort?: (key: string) => void;
};

export function OutstandingTablePaginationBar({
  pagination,
  compact,
}: {
  pagination: OutstandingTablePagination;
  compact?: boolean;
}) {
  const { index, limit, total, onPrev, onNext, loading } = pagination;
  const currentPage = Math.floor(index / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const rangeStart = total > 0 ? index + 1 : 0;
  const rangeEnd = total > 0 ? Math.min(total, index + limit) : 0;

  return (
    <Flex
      justify={compact ? "center" : "space-between"}
      align="center"
      direction={compact ? "column" : "row"}
      wrap="wrap"
      gap={8}
      mt={compact ? 12 : 0}
      pt={compact ? 12 : 0}
      style={compact ? { borderTop: `1px solid ${OST_LINE}` } : undefined}
    >
      <Text fz={11} fw={600} c="#64748B" ta={compact ? "center" : "left"}>
        Showing {rangeStart}-{rangeEnd} of {total}
      </Text>
      <Group gap={6} justify={compact ? "center" : "flex-end"} w={compact ? "100%" : undefined}>
        <Button
          size="compact-sm"
          variant="default"
          leftSection={<IconChevronLeft size={14} />}
          disabled={index <= 0 || loading}
          onClick={onPrev}
        >
          Prev
        </Button>
        <Text fz={11} fw={500} c="#0F172A" style={{ minWidth: 72, textAlign: "center" }}>
          Page {currentPage}/{totalPages}
        </Text>
        <Button
          size="compact-sm"
          variant="default"
          rightSection={<IconChevronRight size={14} />}
          disabled={index + limit >= total || loading}
          onClick={onNext}
        >
          Next
        </Button>
      </Group>
    </Flex>
  );
}

export function OutstandingTable({
  section,
  viewMode,
  partyLabel,
  currency = "",
  loading,
  pagination,
  embedded,
  hideTotal = false,
  onCustomerClick,
  onBranchClick,
  sort = null,
  onSort,
}: OutstandingTableProps) {
  const isMobile = useMediaQuery("(max-width: 48em)") ?? false;
  const firstCol = viewMode === "branch" ? "Branch" : partyLabel;
  const showPagination = Boolean(pagination && pagination.total > 0);
  const partyClick = viewMode === "party" ? onCustomerClick : undefined;
  const branchClick = viewMode === "branch" ? onBranchClick : undefined;
  const headerLabel = (label: string, key: string) =>
    `${label}${outstandingSortMark(sort, key)}`;
  const sortTh = (key: string) => ({
    cursor: onSort ? ("pointer" as const) : ("default" as const),
    onClick: () => onSort?.(key),
  });

  return (
    <Box
      className="co-ostd-jakarta-values"
      style={{
        background: embedded ? "transparent" : OST_CARD_BG,
        border: embedded ? "none" : `1px solid ${OST_LINE}`,
        borderRadius: embedded ? 0 : 10,
        overflow: "hidden",
        width: "100%",
        minWidth: 0,
      }}
    >
      <Box px={embedded ? 0 : { base: 0, sm: 18 }} pb={embedded ? 0 : 12} pt={embedded ? 0 : 4} style={{ minWidth: 0 }}>
        {isMobile ? (
          loading ? (
            <Group justify="center" py="md">
              <Loader size="sm" color="#153F72" />
            </Group>
          ) : (
            <>
              {section.rows.map((row) => (
                <OutstandingTableMobileCard
                  key={row.id ?? row.primaryLabel}
                  row={row}
                  firstColumnLabel={partyLabel}
                  currency={currency}
                  onCustomerClick={partyClick}
                  onBranchClick={branchClick}
                />
              ))}
              {section.moreFooter ? (
                <OutstandingTableMobileCard
                  row={section.moreFooter}
                  firstColumnLabel={partyLabel}
                  currency={currency}
                />
              ) : null}
              {!hideTotal ? (
                <OutstandingTableMobileCard
                  row={section.total}
                  isTotal
                  firstColumnLabel={partyLabel}
                  currency={currency}
                />
              ) : null}
            </>
          )
        ) : (
          <Box
            className="co-ec-table"
            style={{
              overflow: "auto",
              maxHeight: TABLE_SCROLL_MAX_HEIGHT,
              scrollBehavior: "smooth",
              WebkitOverflowScrolling: "touch",
              width: "100%",
              minWidth: 0,
            }}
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
                    fz={11}
                    fw={500}
                    c="#64748b"
                    tt="uppercase"
                    lts="0.04em"
                    style={{
                      ...headerTh,
                      ...stickyFirstColStyle(OSTD_LIST_HEAD_BG, 4),
                      top: 0,
                    }}
                    {...sortTh(viewMode === "branch" ? "location" : "customer_name")}
                  >
                    {headerLabel(firstCol, viewMode === "branch" ? "location" : "customer_name")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("credit_days")}>
                    {headerLabel("Credit Days", "credit_days")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("credit_amount")}>
                    {headerLabel("Credit Limit", "credit_amount")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("outstanding")}>
                    {headerLabel("Outstanding", "outstanding")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("unadjust")}>
                    {headerLabel("Unadjusted Credit", "unadjust")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("net_outstanding")}>
                    {headerLabel("Net Outstanding", "net_outstanding")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("overdue")}>
                    {headerLabel("Overdue", "overdue")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("dso_days")}>
                    {headerLabel("DSO Days", "dso_days")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("days_1_30")}>
                    {headerLabel("1–30", "days_1_30")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("days_31_60")}>
                    {headerLabel("31–60", "days_31_60")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("days_61_90")}>
                    {headerLabel("61-90", "days_61_90")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("days_90_180")}>
                    {headerLabel("90–180", "days_90_180")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("days_180_plus")}>
                    {headerLabel("180+", "days_180_plus")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("open_line_count")}>
                    {headerLabel("Open lines", "open_line_count")}
                  </Table.Th>
                  <Table.Th ta="center" fz={11} fw={500} c="#64748b" tt="uppercase" lts="0.04em" style={headerTh} {...sortTh("risk")}>
                    {headerLabel("Risk", "risk")}
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {loading ? (
                  <Table.Tr>
                    <Table.Td colSpan={15}>
                      <Group justify="center" py="md">
                        <Loader size="sm" color="#153F72" />
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ) : (
                  <>
                    {section.rows.map((row) => (
                      <OutstandingTableRowView
                        key={row.id ?? row.primaryLabel}
                        row={row}
                        firstColumnLabel={partyLabel}
                        currency={currency}
                        onCustomerClick={partyClick}
                        onBranchClick={branchClick}
                      />
                    ))}
                    {section.moreFooter ? (
                      <OutstandingTableRowView
                        row={section.moreFooter}
                        firstColumnLabel={partyLabel}
                        currency={currency}
                      />
                    ) : null}
                    {!hideTotal ? (
                      <OutstandingTableRowView
                        row={section.total}
                        isTotal
                        firstColumnLabel={partyLabel}
                        currency={currency}
                      />
                    ) : null}
                  </>
                )}
              </Table.Tbody>
            </Table>
          </Box>
        )}
        {showPagination && pagination && !embedded ? (
          <Box px={isMobile ? 12 : 10}>
            <OutstandingTablePaginationBar pagination={pagination} compact={isMobile} />
          </Box>
        ) : null}
      </Box>
    </Box>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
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
  ScrollArea,
  Select,
  Stack,
  Table,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";
import { useNavigate, type NavigateFunction } from "react-router-dom";
import { URL } from "../../../../../api/serverUrls";
import { ToastNotification } from "../../../../../components";
import {
  getCustomerOutstandingDocuments,
  type CustomerOutstandingDocumentItem,
  type CustomerOutstandingDocumentsResponse,
} from "../../../../../service/dashboard.service";
import { openFinanceDocument } from "../../../../accounts/invoices/financeDocumentNavigation";
import useAuthStore from "../../../../../store/authStore";
import { usePipelineReportCurrencyStore } from "../../../../../store/pipelineReportCurrencyStore";
import {
  formatUserInteger,
  getDefaultBranchCountryCode,
  getDefaultBranchCurrencyCode,
  resolveOutstandingDisplayCurrency,
  type BranchCurrencyContext,
} from "../../../../../utils/userNumberFormat";
import { getDashboardCurrencySymbol as getOutstandingAmountCurrencySymbol } from "../../outstandingDashboardDisplay";
import { enquiryConversionColors } from "../../EnquiryConversion/enquiryConversionTokens";

const PAGE_SIZE = 30;
const TABLE_SCROLL_MAX_HEIGHT = "min(68vh, 720px)";
const RETURN_TO = "/finance-dashboard/outstanding-ageing";
const LINK_BLUE = "#105476";

type DocBucket =
  | "unadjust"
  | "days_1_30"
  | "days_31_60"
  | "days_61_90"
  | "days_90_180"
  | "days_180_plus";

export type CustomerDocsDrawerTarget = {
  customerCode: string;
  customerName: string;
  bucket?: DocBucket | null;
  /** Restore docs list page when returning from a document view. */
  drawerIndex?: number;
  returnToBranch?: {
    branchCode: string;
    branchName: string;
    index?: number;
  };
};

/** Location state payload so Back from a document reopens this drawer. */
export type FinanceDocsDrawerRestoreState = {
  customerCode: string;
  customerName: string;
  bucket?: DocBucket | null;
  drawerIndex?: number;
  drawerTitle?: string;
  returnToBranch?: CustomerDocsDrawerTarget["returnToBranch"];
};

export type FinanceDashboardReturnState = {
  restoreDocsDrawer: FinanceDocsDrawerRestoreState;
  location?: string | null;
  branch_code?: string | null;
  trade?: string | null;
  service?: string | null;
  customer_name?: string | null;
  risk?: string | null;
  listIndex?: number;
  viewMode?: "branch" | "party";
  sortBy?: string | null;
  sortDir?: "asc" | "desc" | null;
};

type CustomerDocsDrawerProps = {
  opened: boolean;
  target: CustomerDocsDrawerTarget | null;
  company: string;
  /** Empty = admin country scope. */
  branchCode?: string;
  trade?: string;
  service?: string;
  returnFilters?: Omit<FinanceDashboardReturnState, "restoreDocsDrawer">;
  onClose: () => void;
  onBack?: () => void;
  onBucketChange: (bucket: DocBucket | null) => void;
};

function toNumber(value: string | number | null | undefined): number {
  if (value === undefined || value === null || value === "") return 0;
  const n = typeof value === "number" ? value : Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function formatAmountCell(
  value: string | number | undefined | null,
  countryCode?: string | null,
  currencyCode?: string | null,
  branchCountryCode?: string | null,
): string {
  if (value === undefined || value === null || value === "") return "—";
  if (toNumber(value) === 0) return "—";
  const prefix = getOutstandingAmountCurrencySymbol(currencyCode, branchCountryCode);
  return `${prefix}${formatUserInteger(value, countryCode)}`;
}

function formatDaysCell(
  value: string | number | undefined | null,
  countryCode?: string | null,
): string {
  if (value === undefined || value === null || value === "") return "—";
  return String(formatUserInteger(value, countryCode));
}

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
  returnToState?: FinanceDashboardReturnState,
): Promise<void> {
  const kind = (doc.kind || "").trim().toLowerCase();
  const returnOpts = {
    returnTo: RETURN_TO,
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
        returnOpts,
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
        returnOpts,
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
      returnOpts,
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
      returnOpts,
    );
    return;
  }

  ToastNotification({
    type: "warning",
    message: "Unable to open this document — missing document id.",
  });
}

const valueText = {
  fz: 12,
  fw: 600,
  c: "#0F172A",
  lh: 1.35,
} as const;

const numericStyle = {
  fontVariantNumeric: "tabular-nums" as const,
  textAlign: "center" as const,
};

const hdr = {
  paddingTop: 12,
  paddingBottom: 12,
};

export function CustomerDocsDrawer({
  opened,
  target,
  company,
  branchCode,
  trade,
  service,
  returnFilters,
  onClose,
  onBack,
  onBucketChange,
}: CustomerDocsDrawerProps) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const displayCurrencyMode = usePipelineReportCurrencyStore((s) => s.mode);
  const branchCountryCode = getDefaultBranchCountryCode(user?.branches);
  const amountCountryCode = branchCountryCode || user?.country?.country_code;

  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<CustomerOutstandingDocumentsResponse | null>(
    null,
  );

  useEffect(() => {
    if (!opened) return;
    const restored = Number(target?.drawerIndex);
    setIndex(Number.isFinite(restored) && restored >= 0 ? restored : 0);
  }, [opened, target?.customerCode, target?.bucket, target?.drawerIndex]);

  useEffect(() => {
    if (!opened || !target?.customerCode) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await getCustomerOutstandingDocuments({
          company,
          customer_code: target.customerCode,
          finance_scope: true,
          index,
          limit: PAGE_SIZE,
          ...(branchCode?.trim()
            ? { branch_code: branchCode.trim().toUpperCase() }
            : {}),
          ...(trade?.trim() ? { trade: trade.trim().toUpperCase() } : {}),
          ...(service?.trim() ? { service: service.trim().toUpperCase() } : {}),
          ...(target.bucket ? { bucket: target.bucket } : {}),
        });
        if (!cancelled) setResponse(data);
      } catch {
        if (!cancelled) {
          setError("Unable to load documents.");
          setResponse(null);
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
    target?.customerCode,
    target?.bucket,
    company,
    branchCode,
    trade,
    service,
    index,
    displayCurrencyMode,
  ]);

  const currency =
    displayCurrencyMode === "USD"
      ? "USD"
      : resolveOutstandingDisplayCurrency(
          response?.summary?.currency,
          getDefaultBranchCurrencyCode(
            user?.branches as unknown as BranchCurrencyContext[] | undefined,
          ),
          branchCountryCode,
        );
  const total = response?.total ?? 0;
  const currentPage = Math.floor(index / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const bucketValue = target?.bucket || "";
  const hasContent = !!response;

  const title = useMemo(() => {
    if (!target) return "Documents";
    const label =
      target.bucket === "unadjust"
        ? "Unadjusted Credit"
        : target.bucket === "days_1_30"
        ? "1-30 days"
        : target.bucket === "days_31_60"
          ? "31-60 days"
          : target.bucket === "days_61_90"
            ? "61-90 days"
            : target.bucket === "days_90_180"
              ? "90-180 days"
              : target.bucket === "days_180_plus"
                ? "180+ days"
                : null;
    return label ? `${target.customerName} · ${label}` : target.customerName;
  }, [target]);

  const handleBucketChange = useCallback(
    (value: string | null) => {
      const allowed = new Set([
        "unadjust",
        "days_1_30",
        "days_31_60",
        "days_61_90",
        "days_90_180",
        "days_180_plus",
      ]);
      const next = value && allowed.has(value) ? (value as DocBucket) : null;
      onBucketChange(next);
    },
    [onBucketChange],
  );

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
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              aria-label="Back"
              onClick={onBack ?? onClose}
            >
              <IconChevronLeft size={18} stroke={2} />
            </ActionIcon>
            <Text fw={600} fz={14} c="#0F172A" truncate style={{ minWidth: 0 }}>
              {title}
            </Text>
          </Group>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label="Close drawer"
            onClick={onClose}
          >
            <IconX size={18} stroke={2} />
          </ActionIcon>
        </Box>

        <ScrollArea className="outstanding-drawer-scroll" type="scroll" scrollbarSize={8} style={{ flex: 1, minHeight: 0 }}>
          <Stack gap="md" p={20} pb={12}>
            {loading && !hasContent ? (
              <Group justify="center" py="xl">
                <Loader color="#101C2E" />
              </Group>
            ) : error ? (
              <Alert color="red" title="Error">
                {error}
              </Alert>
            ) : response ? (
              (() => {
                const cust = response.customer;
                const bucketNote = response.bucket_label
                  ? ` · ${response.bucket_label} documents`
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
                          Credit {formatDaysCell(cust.credit_days, amountCountryCode)} days ·
                          Limit{" "}
                          {formatAmountCell(
                            cust.credit_amount,
                            amountCountryCode,
                            currency,
                            branchCountryCode,
                          )}
                        </Text>
                      </Box>
                      <Stack gap={5} style={{ width: "100%", flex: 3 }}>
                        <Group gap={5} wrap="nowrap" align="stretch" style={{ width: "100%" }}>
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
                                  currency,
                                  branchCountryCode,
                                )}
                              </Text>
                            </Box>
                          ))}
                        </Group>
                        <Group gap={5} wrap="nowrap" align="stretch" style={{ width: "100%" }}>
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
                                  currency,
                                  branchCountryCode,
                                )}
                              </Text>
                            </Box>
                          ))}
                        </Group>
                      </Stack>
                    </Flex>

                    <Text fz={13} fw={500} c="#64748B">
                      As of {response.as_of ?? "—"} ·{" "}
                      {formatUserInteger(total, amountCountryCode)} open invoices
                      {bucketNote}
                    </Text>

                    <Box style={{ position: "relative" }}>
                      <LoadingOverlay
                        visible={loading}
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
                                  bucketValue === "unadjust" ? "Unadjusted Credit" : "Outstanding",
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
                                  style={{
                                    ...hdr,
                                    verticalAlign: "middle",
                                    minWidth: 120,
                                  }}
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
                                      ...(bucketValue === "unadjust"
                                        ? [{ value: "unadjust", label: "Unadjusted Credit" }]
                                        : []),
                                    ]}
                                    value={bucketValue}
                                    onChange={handleBucketChange}
                                    allowDeselect={false}
                                    styles={{
                                      dropdown: { zIndex: 400 },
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
                              {(response.data || []).length === 0 ? (
                                <Table.Tr>
                                  <Table.Td colSpan={9}>
                                    <Text ta="center" py="sm" fz={13} fw={500} c="#64748B">
                                      No documents found
                                    </Text>
                                  </Table.Td>
                                </Table.Tr>
                              ) : (
                                (response.data || []).map((doc) => {
                                  const canOpen = outstandingDocHasNavTarget(doc);
                                  return (
                                    <Table.Tr key={`doc-${doc.sno}-${doc.document_no}`}>
                                      <Table.Td>
                                        {canOpen ? (
                                          <UnstyledButton
                                            type="button"
                                            onClick={() => {
                                              if (!target) return;
                                              const returnToState: FinanceDashboardReturnState = {
                                                ...returnFilters,
                                                restoreDocsDrawer: {
                                                  customerCode: target.customerCode,
                                                  customerName: target.customerName,
                                                  bucket: target.bucket ?? null,
                                                  drawerIndex: index,
                                                  drawerTitle: title,
                                                  ...(target.returnToBranch
                                                    ? { returnToBranch: target.returnToBranch }
                                                    : {}),
                                                },
                                              };
                                              void openOutstandingDocument(
                                                navigate,
                                                doc,
                                                returnToState,
                                              );
                                            }}
                                            style={{
                                              textAlign: "left",
                                              cursor: "pointer",
                                              borderRadius: 4,
                                            }}
                                          >
                                            <Text
                                              {...valueText}
                                              c={LINK_BLUE}
                                              style={{ textDecoration: "underline" }}
                                            >
                                              {doc.document_no || "—"}
                                            </Text>
                                          </UnstyledButton>
                                        ) : (
                                          <Text {...valueText}>{doc.document_no || "—"}</Text>
                                        )}
                                      </Table.Td>
                                      <Table.Td ta="center">
                                        <Text {...valueText}>{doc.doc_date || "—"}</Text>
                                      </Table.Td>
                                      <Table.Td ta="center">
                                        <Text {...valueText} style={numericStyle}>
                                          {formatUserInteger(doc.age_days, amountCountryCode)}
                                        </Text>
                                      </Table.Td>
                                      <Table.Td>
                                        <Text {...valueText} tt="capitalize">
                                          {(doc.kind || "—").replace(/_/g, " ")}
                                        </Text>
                                      </Table.Td>
                                      <Table.Td>
                                        <Text {...valueText}>
                                          {doc.location || doc.branch_code || "—"}
                                        </Text>
                                      </Table.Td>
                                      <Table.Td ta="center">
                                        <Text {...valueText} style={numericStyle}>
                                          {formatAmountCell(
                                            doc.original_doc_amount,
                                            amountCountryCode,
                                            currency,
                                            branchCountryCode,
                                          )}
                                        </Text>
                                      </Table.Td>
                                      <Table.Td ta="center">
                                        <Text {...valueText} style={numericStyle}>
                                          {formatAmountCell(
                                            doc.outstanding,
                                            amountCountryCode,
                                            currency,
                                            branchCountryCode,
                                          )}
                                        </Text>
                                      </Table.Td>
                                      <Table.Td ta="center">
                                        <Text {...valueText} style={numericStyle}>
                                          {formatAmountCell(
                                            doc.overdue,
                                            amountCountryCode,
                                            currency,
                                            branchCountryCode,
                                          )}
                                        </Text>
                                      </Table.Td>
                                      <Table.Td>
                                        <Text {...valueText}>{doc.bucket_label || "—"}</Text>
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
              })()
            ) : null}
          </Stack>
        </ScrollArea>

        {hasContent && !error ? (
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
                Showing {formatUserInteger(Math.min(total, index + 1), amountCountryCode)}-
                {formatUserInteger(Math.min(total, index + PAGE_SIZE), amountCountryCode)} of{" "}
                {formatUserInteger(total, amountCountryCode)}
              </Text>
              <Group gap={6}>
                <Button
                  size="compact-sm"
                  variant="default"
                  leftSection={<IconChevronLeft size={14} />}
                  disabled={index <= 0 || loading}
                  onClick={() => setIndex((prev) => Math.max(0, prev - PAGE_SIZE))}
                >
                  Prev
                </Button>
                <Text
                  fz={12}
                  fw={500}
                  c="#0F172A"
                  style={{ minWidth: 72, textAlign: "center" }}
                >
                  Page {currentPage}/{totalPages}
                </Text>
                <Button
                  size="compact-sm"
                  variant="default"
                  rightSection={<IconChevronRight size={14} />}
                  disabled={index + PAGE_SIZE >= total || loading}
                  onClick={() => setIndex((prev) => prev + PAGE_SIZE)}
                >
                  Next
                </Button>
              </Group>
            </Group>
          </Box>
        ) : null}
      </Box>
    </Drawer>
  );
}

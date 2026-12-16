import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  ThemeIcon,
} from "@mantine/core";
import { IconFileInvoice, IconUpload } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { Dropdown, SearchableSelect, SingleDateInput, ToastNotification } from "./index";
import {
  approvedAmountFromVendorCharges,
  buildVendorInvoiceOverrideDraft,
  buildVendorInvoiceStartPayload,
  canSelectVendorInvoiceExpenseType,
  differenceAmountFromApproved,
  extractSupplierInvoiceId,
  filterIndirectExpenseEnrichmentError,
  filterVendorInvoiceCandidateCharges,
  formatVendorInvoiceAccountDisplay,
  isIndirectExpenseContext,
  isJobVendorInvoiceContext,
  isVendorInvoiceCreated,
  isVendorInvoiceCreationSettled,
  isVendorInvoiceExtracted,
  isVendorInvoiceExtractionSettled,
  isOverseasCrjDaybook,
  isVendorInvoiceAlreadyCreated,
  getVendorInvoiceOverrideFieldErrors,
  hasVendorInvoiceOverrideFieldErrors,
  getVendorInvoiceDrCrDefaultsByType,
  mapCandidateChargesToOverrideCharges,
  normalizeVendorInvoiceDrCr,
  normalizeVendorInvoiceType,
  isVendorInvoiceAbortError,
  pollVendorInvoiceRecord,
  startVendorInvoiceCreation,
  uploadVendorInvoicePdf,
  VENDOR_INVOICE_EXPENSE_TYPE_OPTIONS,
  type VendorInvoiceCandidateCharge,
  type VendorInvoiceCreationContext,
  type VendorInvoiceExtractedData,
  type VendorInvoiceFieldErrors,
  type VendorInvoiceOverrideDraft,
  type VendorInvoiceRecord,
} from "../utils/vendorInvoiceAutomation";
import { URL } from "../api/serverUrls";
import { apiCallProtected } from "../api/axios";
import { API_HEADER } from "../store/storeKeys";
import { useIsAdminUser } from "../hooks/useIsAdminUser";
import { postAPICall } from "../service/postApiCall";
import {
  extractPartyAddressesFromRecord,
  getPartyGstFromPrimaryAddress,
} from "../utils/paymentRequestChargePrefill";
import { AutomationPreviewErrorBanner } from "./AutomationPreviewErrorBanner";
import {
  collectAutomationPreviewErrors,
  fieldErrorsToPreviewMessages,
} from "../utils/automationPreviewErrors";

const CRJ_DAYBOOK_TYPES = ["LOCAL CRJ", "OVERSEAS CRJ"] as const;

/** Match UI + legacy names (e.g. LOCAL CR JOURNAL, OVERSEAS CRJ - BOM). */
function isVendorInvoiceCrjDaybookLabel(label: string): boolean {
  const upper = String(label ?? "").trim().toUpperCase();
  if (!upper) return false;
  if (
    CRJ_DAYBOOK_TYPES.includes(upper as (typeof CRJ_DAYBOOK_TYPES)[number])
  ) {
    return true;
  }
  const compact = upper.replace(/[^A-Z0-9]/g, "");
  return compact.includes("LOCALCRJ") || compact.includes("OVERSEASCRJ");
}

const fetchCrjDaybooks = async (): Promise<{ id?: number; name?: string }[]> => {
  try {
    const response = await postAPICall(
      URL.daybook,
      { filters: { document_type: "CRJ" } },
      API_HEADER,
    );
    const data = (response as { data?: unknown[] })?.data ?? [];
    return Array.isArray(data) ? (data as { id?: number; name?: string }[]) : [];
  } catch {
    return [];
  }
};

type ModalStep = "upload" | "extracting" | "review" | "creating";

type VendorInvoiceAutomationModalProps = {
  opened: boolean;
  onClose: () => void;
  shipmentNo?: string;
  /**
   * indirect_expense | accounts = Indirect Expense (Accounts Master).
   * job_expense = Job Expense from Accounts toggle.
   * job_master | job_house = job Create-SI (no expense-type toggle).
   */
  creationContext?: VendorInvoiceCreationContext;
  /** Job Create-SI candidates; filtered by vendor when context is job_*. */
  candidateCharges?: VendorInvoiceCandidateCharge[];
  /** Existing extracted record. Skips upload and opens the same review preview. */
  reviewRecord?: VendorInvoiceRecord | null;
  onStarted?: () => void;
};

function resolveSupplierInvoiceRecord(raw: unknown): Record<string, unknown> | null {
  const payload = raw as { data?: unknown };
  const data = payload?.data ?? raw;
  if (Array.isArray(data)) {
    return data.length > 0 && typeof data[0] === "object"
      ? (data[0] as Record<string, unknown>)
      : null;
  }
  return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
}

function FieldKV({
  label,
  value,
  mono,
}: {
  label: string;
  value?: string | number | null;
  mono?: boolean;
}) {
  const display =
    value === null || value === undefined || String(value).trim() === ""
      ? "—"
      : String(value);
  return (
    <Box>
      <Text size="xs" c="dimmed" mb={4} fw={500}>
        {label}
      </Text>
      <Text
        size="sm"
        fw={500}
        style={mono ? { fontFamily: "Inter", fontSize: 13, letterSpacing: 0.2 } : undefined}
      >
        {display}
      </Text>
    </Box>
  );
}

function PreviewSection({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <Box
      p="md"
      style={{
        background: "#fff",
        border: "1px solid #e9ecef",
        borderRadius: 10,
      }}
    >
      <Group justify="space-between" align="baseline" mb={hint ? 2 : 10} wrap="nowrap">
        <Text size="sm" fw={600} c="#105476">
          {title}
        </Text>
      </Group>
      {hint ? (
        <Text size="xs" c="dimmed" mb={10}>
          {hint}
        </Text>
      ) : null}
      {children}
    </Box>
  );
}

function AmountTile({ label, value }: { label: string; value?: string | number | null }) {
  const text =
    value == null || String(value).trim() === "" ? "—" : `₹${value}`;
  return (
    <Box
      p="sm"
      style={{
        background: "#f8fafc",
        border: "1px solid #e9ecef",
        borderRadius: 8,
      }}
    >
      <Text size="xs" c="dimmed" mb={2}>
        {label}
      </Text>
      <Text size="sm" fw={600}>
        {text}
      </Text>
    </Box>
  );
}

/** Same CRN options as Supplier Invoice charge rows. */
const CRN_OPTIONS = [
  { value: "Cost", label: "Cost" },
  { value: "Revenue", label: "Revenue" },
  { value: "Neutral", label: "Neutral" },
];

const DR_CR_OPTIONS = [
  { value: "DR", label: "DR" },
  { value: "CR", label: "CR" },
];

/** Same INV/CRN options as Supplier Invoice Type. */
const TYPE_OPTIONS = [
  { value: "INV", label: "INV" },
  { value: "CRN", label: "CRN" },
];

const STATUS_OPTIONS = [{ value: "UNPOSTED", label: "UNPOSTED" }];

const fieldStyles = {
  label: {
    fontSize: 12,
    fontWeight: 500,
    color: "#495057",
    marginBottom: 4,
    fontFamily: "Inter",
  },
  input: {
    fontSize: 13,
    fontFamily: "Inter",
    height: 36,
    background: "#fff",
  },
} as const;

function isoDateToDate(value: string): Date | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function dateToIso(value: Date | null): string {
  if (!value) return "";
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${month}-${day}`;
}

function ExtractedPayloadBreakdown({
  record,
  extracted,
  shipmentNo,
  shipmentEditable = false,
  onShipmentNoChange,
  override,
  onOverrideChange,
  readOnly = false,
  fieldErrors,
  clearHeaderError,
  clearChargeError,
  actionError = "",
  creationContext = "job_expense",
  candidateCharges,
}: {
  record: VendorInvoiceRecord;
  extracted: VendorInvoiceExtractedData;
  shipmentNo: string;
  shipmentEditable?: boolean;
  onShipmentNoChange?: (value: string) => void;
  override: VendorInvoiceOverrideDraft;
  onOverrideChange: (
    next:
      | VendorInvoiceOverrideDraft
      | ((prev: VendorInvoiceOverrideDraft) => VendorInvoiceOverrideDraft),
  ) => void;
  readOnly?: boolean;
  fieldErrors: VendorInvoiceFieldErrors;
  clearHeaderError: (key: string) => void;
  clearChargeError: (index: number, key: string) => void;
  actionError?: string;
  creationContext?: VendorInvoiceCreationContext;
  candidateCharges?: VendorInvoiceCandidateCharge[];
}) {
  const isAdmin = useIsAdminUser();
  const [tab, setTab] = useState<string | null>("form");
  const hasPayload = Object.keys(extracted).length > 0;
  const indirect = isIndirectExpenseContext(creationContext);
  const statusUpper = String(override.status || extracted.status || "").toUpperCase();
  const computedApprovedAmount = useMemo(
    () =>
      approvedAmountFromVendorCharges(override.charges_data, override.Dr_Cr) ||
      String(extracted.approved_amount ?? "").trim(),
    [override.charges_data, override.Dr_Cr, extracted.approved_amount],
  );
  const computedDifferenceAmount = useMemo(
    () =>
      differenceAmountFromApproved(
        override.Inv_crn_amount || extracted.Inv_crn_amount,
        computedApprovedAmount,
      ) || String(extracted.difference_amount ?? "").trim(),
    [
      override.Inv_crn_amount,
      extracted.Inv_crn_amount,
      computedApprovedAmount,
      extracted.difference_amount,
    ],
  );
  const previewErrorMessages = useMemo(() => {
    const enrichment = indirect
      ? filterIndirectExpenseEnrichmentError(extracted.enrichment_error)
      : extracted.enrichment_error;
    const fieldMessages = fieldErrorsToPreviewMessages(fieldErrors).filter(
      (line) =>
        !indirect ||
        !/shipment/i.test(line),
    );
    return collectAutomationPreviewErrors([
      actionError,
      record.failer_message,
      enrichment,
      ...fieldMessages,
    ]);
  }, [
    actionError,
    record.failer_message,
    extracted.enrichment_error,
    fieldErrors,
    indirect,
  ]);

  const tabs = useMemo(() => {
    const items = [{ value: "form", label: "Form View" }];
    if (isAdmin) items.push({ value: "raw", label: "Raw JSON" });
    return items;
  }, [isAdmin]);

  useEffect(() => {
    if (!tabs.some((t) => t.value === tab)) setTab("form");
  }, [tabs, tab]);

  const patchOverride = (patch: Partial<VendorInvoiceOverrideDraft>) => {
    // Functional update so parallel patches cannot wipe Type / Dr_Cr.
    onOverrideChange((prev) => ({ ...prev, ...patch }));
  };

  const applyInvoiceType = (raw: string | null) => {
    // Dropdown may emit null on blur/clear — never treat that as INV.
    if (!raw) return;
    const nextType = normalizeVendorInvoiceType(raw);
    onOverrideChange((prev) => {
      if (nextType === (prev.type || "INV")) return prev;
      const defaults = getVendorInvoiceDrCrDefaultsByType(nextType);
      return {
        ...prev,
        type: nextType,
        Dr_Cr: defaults.header,
        charges_data: prev.charges_data.map((row) => ({
          ...row,
          Dr_Cr: defaults.charge,
        })),
      };
    });
  };

  const patchCharge = (
    index: number,
    patch: Partial<VendorInvoiceOverrideDraft["charges_data"][number]>,
  ) => {
    onOverrideChange((prev) => ({
      ...prev,
      charges_data: prev.charges_data.map((row, i) =>
        i === index ? { ...row, ...patch } : row,
      ),
    }));
  };

  const [daybookLookupRequested, setDaybookLookupRequested] = useState(false);
  const { data: daybookData = [], isLoading: isDaybookLoading } = useQuery({
    queryKey: ["daybook", "CRJ", "vendor-invoice-automation"],
    queryFn: fetchCrjDaybooks,
    // Always load on review form so enriched day_book_id can resolve to a label.
    enabled: !readOnly && tab === "form",
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const daybookOptions = useMemo(() => {
    const options = (Array.isArray(daybookData) ? daybookData : [])
      .map((item) => ({
        value: String(item.id ?? ""),
        label: String(item.name ?? "").trim(),
      }))
      .filter(
        (option) => option.value && isVendorInvoiceCrjDaybookLabel(option.label),
      );
    const currentId = String(override.day_book_id ?? "").trim();
    const currentName = String(override.day_book_name ?? "").trim();
    if (currentId && !options.some((option) => option.value === currentId)) {
      const fromList = (Array.isArray(daybookData) ? daybookData : []).find(
        (item) => String(item.id ?? "").trim() === currentId,
      );
      const label =
        currentName ||
        String(fromList?.name ?? "").trim() ||
        currentId;
      options.unshift({ value: currentId, label });
    }
    return options;
  }, [daybookData, override.day_book_id, override.day_book_name]);

  const isDaybookSelected = Boolean(String(override.day_book_id ?? "").trim());
  // Fill missing label from master list so OVERSEAS/LOCAL party API + payload stay in sync.
  useEffect(() => {
    const id = String(override.day_book_id ?? "").trim();
    if (!id || String(override.day_book_name ?? "").trim()) return;
    const match = daybookOptions.find((option) => option.value === id);
    if (!match?.label) return;
    patchOverride({ day_book_name: match.label });
    // Functional patchOverride keeps Type/CRN even if this effect is stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daybookOptions, override.day_book_id, override.day_book_name]);

  const isOverseasDaybook = isOverseasCrjDaybook(override.day_book_name);
  const vendorApiEndpoint = isOverseasDaybook ? URL.agent : URL.supplierByType;

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(extracted, null, 2));
      ToastNotification({ type: "success", message: "JSON copied" });
    } catch {
      ToastNotification({ type: "error", message: "Copy failed" });
    }
  };

  return (
    <Box
      style={{
        border: "1px solid #e9ecef",
        borderRadius: 10,
        background: "#f8f9fa",
        overflow: "hidden",
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        maxWidth: "100%",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Group justify="space-between" p="md" pb="xs" wrap="nowrap" gap="sm" style={{ flexShrink: 0 }}>
        <Box style={{ minWidth: 0, flex: 1 }}>
          <Text size="xs" c="dimmed" mb={4}>
            ID #{record.id} · {record.file_name ?? "Invoice"}
          </Text>
          <Group gap="xs" wrap="wrap">
            {(override.Inv_Crn_no || extracted.Inv_Crn_no) && (
              <Badge color="#105476" variant="light">
                {override.Inv_Crn_no || extracted.Inv_Crn_no}
              </Badge>
            )}
            {(override.status || extracted.status) && (
              <Badge
                color={statusUpper === "POSTED" ? "green" : "gray"}
                variant="light"
              >
                {override.status || extracted.status}
              </Badge>
            )}
            {(override.type || extracted.type) && (
              <Badge color="#105476" variant="outline">
                {override.type || extracted.type}
              </Badge>
            )}
            {record.status && (
              <Badge color="blue" variant="dot">
                {record.status}
              </Badge>
            )}
          </Group>
        </Box>
        {isAdmin && (
          <Button variant="light" size="xs" color="#105476" onClick={copyJson}>
            Copy JSON
          </Button>
        )}
      </Group>

      <Tabs
        value={tab}
        onChange={setTab}
        px="md"
        pb="md"
        style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}
      >
        <Tabs.List style={{ flexShrink: 0 }}>
          {tabs.map((t) => (
            <Tabs.Tab key={t.value} value={t.value}>
              {t.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>

        <Tabs.Panel
          value="form"
          pt="sm"
          style={{ flex: 1, minHeight: 0, minWidth: 0, maxWidth: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}
        >
          {!hasPayload ? (
            <Text size="sm" c="dimmed" ta="center" py="lg">
              No extracted data yet
            </Text>
          ) : (
            <Box
              style={{
                flex: 1,
                minHeight: 0,
                maxHeight: "calc(100dvh - 17rem)",
                overflowX: "hidden",
                overflowY: "auto",
                minWidth: 0,
                maxWidth: "100%",
              }}
            >
              <Stack gap="sm" pr="xs">
                <AutomationPreviewErrorBanner messages={previewErrorMessages} />
                <PreviewSection
                  title="Invoice to create"
                  hint={
                    indirect
                      ? "Indirect Expense: narration + amounts; account/SL optional. GST/TDS on SI edit after create."
                      : "Job Expense: shipment + charge lines (same as Supplier Invoice create). GST/TDS on SI edit after create."
                  }
                >
                  <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
                    {shipmentEditable && !indirect && (
                      <TextInput
                        label="Shipment No."
                        placeholder="Shipment no."
                        withAsterisk
                        value={shipmentNo}
                        error={fieldErrors.header.shipment_no}
                        onChange={(e) => {
                          const next = e.currentTarget.value;
                          clearHeaderError("shipment_no");
                          onShipmentNoChange?.(next);
                          patchOverride({
                            charges_data: override.charges_data.map((row) =>
                              row.shipment_no && row.shipment_no !== shipmentNo
                                ? row
                                : { ...row, shipment_no: next },
                            ),
                          });
                        }}
                        styles={fieldStyles}
                        disabled={readOnly}
                      />
                    )}
                    <Dropdown
                      label="Day Book"
                      placeholder={isDaybookLoading ? "Loading..." : "Select day book"}
                      data={daybookOptions}
                      value={override.day_book_id || null}
                      error={fieldErrors.header.day_book_id}
                      onChange={(value) => {
                        clearHeaderError("day_book_id");
                        clearHeaderError("agent_id");
                        const selected = daybookOptions.find((option) => option.value === value);
                        patchOverride({
                          day_book_id: value ?? "",
                          day_book_name: selected?.label ?? "",
                          agent_id: "",
                          agent_name: "",
                          customer_gst_no: "",
                        });
                      }}
                      onDropdownOpen={() => setDaybookLookupRequested(true)}
                      searchable
                      withAsterisk
                      disabled={readOnly}
                      dropdownZIndex={400}
                    />
                    <SingleDateInput
                      label="Date"
                      placeholder="Select date"
                      withAsterisk
                      size="sm"
                      value={isoDateToDate(override.date)}
                      error={fieldErrors.header.date}
                      onChange={(date) => {
                        clearHeaderError("date");
                        const next = dateToIso(date);
                        patchOverride({
                          date: next,
                          // Keep due date in sync when it was empty / same as invoice date
                          due_date:
                            !override.due_date ||
                            override.due_date === override.date
                              ? next
                              : override.due_date,
                        });
                      }}
                      styles={fieldStyles}
                      disabled={readOnly}
                    />
                    <SingleDateInput
                      label="Due Date"
                      placeholder="Select due date"
                      size="sm"
                      value={isoDateToDate(override.due_date || override.date)}
                      onChange={(date) => {
                        patchOverride({ due_date: dateToIso(date) });
                      }}
                      styles={fieldStyles}
                      disabled={readOnly}
                    />
                    <TextInput
                      label="Inv / CRN No."
                      placeholder="Inv / CRN No."
                      withAsterisk
                      value={override.Inv_Crn_no}
                      error={fieldErrors.header.Inv_Crn_no}
                      onChange={(e) => {
                        clearHeaderError("Inv_Crn_no");
                        patchOverride({ Inv_Crn_no: e.currentTarget.value });
                      }}
                      styles={fieldStyles}
                      disabled={readOnly}
                    />
                    <SearchableSelect
                      key={vendorApiEndpoint}
                      label="Vendor/Supplier"
                      placeholder={
                        isDaybookSelected
                          ? "Type supplier name"
                          : "Select day book first"
                      }
                      withAsterisk
                      apiEndpoint={vendorApiEndpoint}
                      value={override.agent_id || null}
                      displayValue={override.agent_name || undefined}
                      dropdownZIndex={400}
                      minSearchLength={1}
                      searchFields={["customer_name", "customer_code", "id"]}
                      returnOriginalData
                      styles={fieldStyles}
                      error={fieldErrors.header.agent_id}
                      displayFormat={(item) => ({
                        value: String(item.id ?? ""),
                        label: String(item.customer_name ?? item.agent_name ?? ""),
                      })}
                      onChange={(value, selected, original) => {
                        if (!isDaybookSelected) {
                          ToastNotification({
                            type: "error",
                            message: "Please select a day book before searching Vendor/Supplier.",
                          });
                          return;
                        }
                        clearHeaderError("agent_id");
                        if (!value) {
                          patchOverride({
                            agent_id: "",
                            agent_name: "",
                            customer_gst_no: "",
                          });
                          return;
                        }
                        // Same as Supplier Invoice: vendor GST from party primary address.
                        const partyGst = getPartyGstFromPrimaryAddress(
                          extractPartyAddressesFromRecord(original),
                        );
                        const agentName = selected?.label ?? "";
                        const agentCode = String(
                          (original as { customer_code?: unknown } | null | undefined)
                            ?.customer_code ?? "",
                        ).trim();
                        const next: Partial<VendorInvoiceOverrideDraft> = {
                          agent_id: value,
                          agent_name: agentName,
                          customer_gst_no: partyGst,
                        };
                        // Job flows: same vendor→charge filter as Create Supplier Invoice.
                        if (
                          isJobVendorInvoiceContext(creationContext) &&
                          Array.isArray(candidateCharges) &&
                          candidateCharges.length > 0
                        ) {
                          const filtered = filterVendorInvoiceCandidateCharges(
                            candidateCharges,
                            agentCode,
                            agentName,
                          );
                          const mapped = mapCandidateChargesToOverrideCharges(
                            filtered,
                            shipmentNo,
                            override.Dr_Cr,
                          );
                          if (mapped.length > 0) {
                            next.charges_data = mapped;
                          }
                        }
                        patchOverride(next);
                      }}
                      disabled={readOnly || !isDaybookSelected}
                    />
                    <SearchableSelect
                      label="State"
                      placeholder="Search state"
                      withAsterisk={!isOverseasDaybook}
                      apiEndpoint={URL.state}
                      value={override.state_id || null}
                      displayValue={override.state_name || undefined}
                      dropdownZIndex={400}
                      minSearchLength={1}
                      searchFields={["state_name", "id"]}
                      styles={fieldStyles}
                      error={fieldErrors.header.state_id}
                      displayFormat={(item) => ({
                        value: String(item.id ?? ""),
                        label: String(item.state_name ?? ""),
                      })}
                      onChange={(value, selected) => {
                        clearHeaderError("state_id");
                        patchOverride({
                          state_id: value ?? "",
                          state_name: selected?.label ?? "",
                        });
                      }}
                      disabled={readOnly}
                    />
                    <SearchableSelect
                      label="Currency"
                      placeholder="Search currency"
                      withAsterisk
                      apiEndpoint={URL.currencyMaster}
                      value={override.currency_id || null}
                      displayValue={
                        [override.currency_code, override.currency_name]
                          .filter(Boolean)
                          .join(" · ") || undefined
                      }
                      dropdownZIndex={400}
                      minSearchLength={1}
                      searchFields={["currency_code", "currency_name", "code", "name", "id"]}
                      returnOriginalData
                      styles={fieldStyles}
                      error={fieldErrors.header.currency_id}
                      displayFormat={(item) => ({
                        value: String(item.id ?? ""),
                        label: String(item.currency_code ?? item.code ?? ""),
                      })}
                      onChange={(value, selected, original) => {
                        clearHeaderError("currency_id");
                        const code = String(
                          original?.currency_code ??
                            original?.code ??
                            selected?.label ??
                            "",
                        );
                        const name = String(
                          original?.currency_name ?? original?.name ?? "",
                        );
                        patchOverride({
                          currency_id: value ?? "",
                          currency_code: code,
                          currency_name: name,
                          charges_data: override.charges_data.map((row) =>
                            row.currency_id
                              ? row
                              : {
                                  ...row,
                                  currency_id: value ?? "",
                                  currency_code: code,
                                },
                          ),
                        });
                      }}
                      disabled={readOnly}
                    />
                    <TextInput
                      label="Taxable Amount"
                      placeholder="0.00"
                      withAsterisk
                      value={override.taxable_amount}
                      error={fieldErrors.header.taxable_amount}
                      onChange={(e) => {
                        clearHeaderError("taxable_amount");
                        patchOverride({ taxable_amount: e.currentTarget.value });
                      }}
                      styles={fieldStyles}
                      disabled={readOnly}
                    />
                    <TextInput
                      label="Inv / CRN Amount"
                      placeholder="0.00"
                      withAsterisk
                      value={override.Inv_crn_amount}
                      error={fieldErrors.header.Inv_crn_amount}
                      onChange={(e) => {
                        clearHeaderError("Inv_crn_amount");
                        patchOverride({ Inv_crn_amount: e.currentTarget.value });
                      }}
                      styles={fieldStyles}
                      disabled={readOnly}
                    />
                    <Dropdown
                      label="Status"
                      placeholder="Status"
                      data={
                        override.status && override.status !== "UNPOSTED"
                          ? [...STATUS_OPTIONS, { value: override.status, label: override.status }]
                          : STATUS_OPTIONS
                      }
                      value={override.status || null}
                      error={fieldErrors.header.status}
                      onChange={(value) => {
                        clearHeaderError("status");
                        patchOverride({ status: value ?? "" });
                      }}
                      withAsterisk
                      searchable
                      disabled={readOnly}
                      dropdownZIndex={400}
                    />
                    <TextInput
                      label="Vendor GST No."
                      placeholder="Vendor / supplier GSTIN"
                      value={override.customer_gst_no}
                      onChange={(e) =>
                        patchOverride({ customer_gst_no: e.currentTarget.value })
                      }
                      styles={fieldStyles}
                      disabled={readOnly}
                    />
                  </SimpleGrid>
                </PreviewSection>

                <PreviewSection
                  title="Extracted reference"
                  hint="PRQ/Job/Master are read-only. Type (INV/CRN) can be changed — header & charge Dr/Cr follow Supplier Invoice rules."
                >
                  <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="md">
                    <FieldKV label="PRQ Reference No." value={extracted.prq_reference_no} mono />
                    <FieldKV label="Job No." value={extracted.job_no} />
                    <FieldKV label="Master No." value={extracted.master_bl} />
                    <Dropdown
                      label="Type"
                      placeholder="Type"
                      data={TYPE_OPTIONS}
                      value={override.type || "INV"}
                      onChange={applyInvoiceType}
                      styles={fieldStyles}
                      disabled={readOnly}
                      allowDeselect={false}
                      clearable={false}
                      dropdownZIndex={400}
                    />
                  </SimpleGrid>
                </PreviewSection>

                <PreviewSection title="Amounts">
                  <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
                    <AmountTile label="Taxable" value={extracted.taxable_amount} />
                    <AmountTile label="Non-Taxable" value={extracted.non_taxable_amount} />
                    <AmountTile label="CGST" value={extracted.cgst_amount} />
                    <AmountTile label="SGST" value={extracted.sgst_amount} />
                    <AmountTile label="IGST" value={extracted.igst_amount} />
                    <AmountTile
                      label="Inv / CRN Amount"
                      value={override.Inv_crn_amount || extracted.Inv_crn_amount}
                    />
                    <AmountTile label="Approved Amount" value={computedApprovedAmount} />
                    <AmountTile
                      label="Difference Amount"
                      value={computedDifferenceAmount}
                    />
                  </SimpleGrid>
                </PreviewSection>

                <PreviewSection
                  title={
                    indirect
                      ? `Amount lines (${override.charges_data.length})`
                      : `Charges (${override.charges_data.length})`
                  }
                  hint={
                    indirect
                      ? "Indirect Expense: narration + amounts; account/SL optional (manual). GST/TDS on SI edit after create."
                      : "Job Expense: same charge layout as Supplier Invoice. GST/TDS on SI edit after create."
                  }
                >
                  <Box
                    style={{
                      width: "100%",
                      maxWidth: "100%",
                      overflowX: "auto",
                      overflowY: "hidden",
                    }}
                  >
                    <Table
                      striped
                      highlightOnHover
                      withTableBorder
                      withColumnBorders
                      fz="xs"
                      style={{ minWidth: indirect ? 1100 : 1480 }}
                    >
                      <Table.Thead>
                        <Table.Tr>
                          {!indirect && <Table.Th>Shipment No</Table.Th>}
                          {!indirect && <Table.Th>Charge</Table.Th>}
                          {!indirect && <Table.Th>CRN</Table.Th>}
                          <Table.Th>Account</Table.Th>
                          <Table.Th>Subledger</Table.Th>
                          <Table.Th>Narration</Table.Th>
                          <Table.Th>Currency</Table.Th>
                          <Table.Th>ROE</Table.Th>
                          <Table.Th>Amount</Table.Th>
                          <Table.Th>Local Amount</Table.Th>
                          {!indirect && <Table.Th>SAC Code</Table.Th>}
                          <Table.Th>Dr/Cr</Table.Th>
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {override.charges_data.map((row, i) => {
                          const chargeErr = fieldErrors.charges[i] || {};
                          // Job Expense: same lock as SI — charge or shipment maps account.
                          const accountLocked =
                            !indirect &&
                            (Boolean(String(row.charge_id ?? "").trim()) ||
                              Boolean(String(row.shipment_no ?? "").trim()));
                          const accountDisplay = formatVendorInvoiceAccountDisplay(
                            row.account_name,
                            row.account_code,
                          );
                          return (
                            <Table.Tr key={i}>
                              {!indirect && (
                                <Table.Td style={{ minWidth: 140 }}>
                                  <TextInput
                                    placeholder={shipmentNo || "Shipment no."}
                                    value={row.shipment_no}
                                    error={chargeErr.shipment_no}
                                    onChange={(e) => {
                                      clearChargeError(i, "shipment_no");
                                      patchCharge(i, {
                                        shipment_no: e.currentTarget.value,
                                      });
                                    }}
                                    styles={fieldStyles}
                                    disabled={readOnly}
                                  />
                                </Table.Td>
                              )}
                              {!indirect && (
                                <Table.Td style={{ minWidth: 180 }}>
                                  <SearchableSelect
                                    placeholder="Search charge"
                                    apiEndpoint={URL.chargeMaster}
                                    value={row.charge_id || null}
                                    displayValue={row.charge_name || undefined}
                                    dropdownZIndex={400}
                                    minSearchLength={1}
                                    searchFields={["charge_code", "charge_name", "id"]}
                                    styles={fieldStyles}
                                    error={chargeErr.charge_id}
                                    displayFormat={(item) => ({
                                      value: String(item.id ?? ""),
                                      label: String(item.charge_name ?? ""),
                                    })}
                                    onChange={(value, selected) => {
                                      clearChargeError(i, "charge_id");
                                      patchCharge(i, {
                                        charge_id: value ?? "",
                                        charge_name: selected?.label ?? "",
                                      });
                                    }}
                                    disabled={readOnly}
                                  />
                                </Table.Td>
                              )}
                              {!indirect && (
                                <Table.Td style={{ minWidth: 110 }}>
                                  <Dropdown
                                    placeholder="CRN"
                                    data={CRN_OPTIONS}
                                    value={row.CRN || null}
                                    onChange={(value) => {
                                      patchCharge(i, { CRN: value ?? "Cost" });
                                    }}
                                    disabled={readOnly}
                                    dropdownZIndex={400}
                                  />
                                </Table.Td>
                              )}
                              <Table.Td style={{ minWidth: 200 }}>
                                <SearchableSelect
                                  placeholder="Search by account name"
                                  apiEndpoint={URL.chartOfAccounts}
                                  value={row.account_id || null}
                                  displayValue={
                                    row.account_name
                                      ? `${row.account_name}${
                                          row.account_code
                                            ? ` - ${row.account_code}`
                                            : ""
                                        }`
                                      : row.account_code || accountDisplay || undefined
                                  }
                                  dropdownZIndex={400}
                                  minSearchLength={1}
                                  searchFields={[
                                    "gl_name",
                                    "gl_account_code",
                                    "account_name",
                                    "id",
                                  ]}
                                  returnOriginalData
                                  styles={fieldStyles}
                                  error={chargeErr.account_code}
                                  displayFormat={(item: Record<string, unknown>) => {
                                    const id = String(item.id ?? "").trim();
                                    const glName = String(item.gl_name ?? "").trim();
                                    const gl = String(item.gl_account_code ?? "").trim();
                                    const name = String(item.account_name ?? "").trim();
                                    return {
                                      value: id,
                                      // Same label pattern as SI account-based charge rows.
                                      label: [name, gl, glName].filter(Boolean).join(" - "),
                                    };
                                  }}
                                  onChange={(value, _selected, originalData) => {
                                    if (!value || !originalData) {
                                      clearChargeError(i, "account_code");
                                      patchCharge(i, {
                                        account_id: "",
                                        account_code: "",
                                        account_name: "",
                                        subledger_code: "",
                                      });
                                      return;
                                    }
                                    const od = originalData as Record<string, unknown>;
                                    const gl =
                                      od.gl_account_code != null
                                        ? String(od.gl_account_code)
                                        : "";
                                    const name = String(od.account_name ?? "").trim();
                                    const glName = String(od.gl_name ?? "").trim();
                                    clearChargeError(i, "account_code");
                                    patchCharge(i, {
                                      account_id: value,
                                      account_code: gl,
                                      subledger_code:
                                        od.sl_code != null ? String(od.sl_code) : "",
                                      // Same storage as SI manual account-based rows.
                                      account_name: [gl, name, glName]
                                        .filter(Boolean)
                                        .join(" - "),
                                    });
                                  }}
                                  disabled={readOnly || accountLocked}
                                />
                              </Table.Td>
                              <Table.Td style={{ minWidth: 110 }}>
                                <TextInput
                                  placeholder="Subledger"
                                  value={row.subledger_code}
                                  readOnly
                                  styles={fieldStyles}
                                  disabled={readOnly || accountLocked}
                                />
                              </Table.Td>
                              <Table.Td style={{ minWidth: 160 }}>
                                <TextInput
                                  placeholder="Narration"
                                  value={row.narration}
                                  error={chargeErr.narration}
                                  onChange={(e) => {
                                    clearChargeError(i, "narration");
                                    patchCharge(i, { narration: e.currentTarget.value });
                                  }}
                                  styles={fieldStyles}
                                  disabled={readOnly}
                                />
                              </Table.Td>
                              <Table.Td style={{ minWidth: 120 }}>
                                <SearchableSelect
                                  placeholder="Search currency"
                                  apiEndpoint={URL.currencyMaster}
                                  value={row.currency_id || null}
                                  displayValue={row.currency_code || undefined}
                                  dropdownZIndex={400}
                                  minSearchLength={1}
                                  searchFields={[
                                    "currency_code",
                                    "currency_name",
                                    "code",
                                    "name",
                                    "id",
                                  ]}
                                  returnOriginalData
                                  styles={fieldStyles}
                                  error={chargeErr.currency_id}
                                  displayFormat={(item) => ({
                                    value: String(item.id ?? ""),
                                    label: String(item.currency_code ?? item.code ?? ""),
                                  })}
                                  onChange={(value, selected, original) => {
                                    clearChargeError(i, "currency_id");
                                    patchCharge(i, {
                                      currency_id: value ?? "",
                                      currency_code: String(
                                        original?.currency_code ??
                                          original?.code ??
                                          selected?.label ??
                                          "",
                                      ),
                                    });
                                  }}
                                  disabled={readOnly}
                                />
                              </Table.Td>
                              <Table.Td style={{ minWidth: 90 }}>
                                <TextInput
                                  placeholder="1.00"
                                  value={row.roe}
                                  error={chargeErr.roe}
                                  onChange={(e) => {
                                    clearChargeError(i, "roe");
                                    patchCharge(i, { roe: e.currentTarget.value });
                                  }}
                                  styles={fieldStyles}
                                  disabled={readOnly}
                                />
                              </Table.Td>
                              <Table.Td style={{ minWidth: 110 }}>
                                <TextInput
                                  placeholder="0.00"
                                  value={row.amount}
                                  error={chargeErr.amount}
                                  onChange={(e) => {
                                    clearChargeError(i, "amount");
                                    patchCharge(i, { amount: e.currentTarget.value });
                                  }}
                                  styles={fieldStyles}
                                  disabled={readOnly}
                                />
                              </Table.Td>
                              <Table.Td style={{ minWidth: 110 }}>
                                <TextInput
                                  placeholder="0.00"
                                  value={row.amount_in_local}
                                  error={chargeErr.amount_in_local}
                                  onChange={(e) => {
                                    clearChargeError(i, "amount_in_local");
                                    patchCharge(i, {
                                      amount_in_local: e.currentTarget.value,
                                    });
                                  }}
                                  styles={fieldStyles}
                                  disabled={readOnly}
                                />
                              </Table.Td>
                              {!indirect && (
                                <Table.Td style={{ minWidth: 110 }}>
                                  <TextInput
                                    placeholder="SAC Code"
                                    value={row.tax_code}
                                    error={chargeErr.tax_code}
                                    onChange={(e) => {
                                      clearChargeError(i, "tax_code");
                                      patchCharge(i, {
                                        tax_code: e.currentTarget.value,
                                      });
                                    }}
                                    styles={fieldStyles}
                                    disabled={readOnly}
                                  />
                                </Table.Td>
                              )}
                              <Table.Td style={{ minWidth: 90 }}>
                                <Dropdown
                                  placeholder="Dr/Cr"
                                  data={DR_CR_OPTIONS}
                                  value={row.Dr_Cr || null}
                                  error={chargeErr.Dr_Cr}
                                  onChange={(value) => {
                                    clearChargeError(i, "Dr_Cr");
                                    patchCharge(i, {
                                      Dr_Cr: normalizeVendorInvoiceDrCr(value),
                                    });
                                  }}
                                  disabled={readOnly}
                                  dropdownZIndex={400}
                                />
                              </Table.Td>
                            </Table.Tr>
                          );
                        })}
                      </Table.Tbody>
                    </Table>
                  </Box>
                </PreviewSection>
              </Stack>
            </Box>
          )}
        </Tabs.Panel>

        {isAdmin && (
          <Tabs.Panel
            value="raw"
            pt="sm"
            style={{ flex: 1, minHeight: 0, minWidth: 0, maxWidth: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}
          >
            <Box
              style={{
                flex: 1,
                minHeight: 0,
                maxHeight: "calc(100dvh - 17rem)",
                overflowX: "hidden",
                overflowY: "auto",
                minWidth: 0,
                maxWidth: "100%",
              }}
            >
              <Box
                component="pre"
                p="sm"
                style={{
                  margin: 0,
                  background: "#fff",
                  border: "1px solid #e9ecef",
                  borderRadius: 8,
                  fontFamily: "monospace",
                  fontSize: 12,
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {JSON.stringify(extracted, null, 2)}
              </Box>
            </Box>
          </Tabs.Panel>
        )}
      </Tabs>
    </Box>
  );
}

function shipmentFromExtracted(
  record: VendorInvoiceRecord | null | undefined,
  fallback = "",
): string {
  const fromCharge = record?.extracted_data?.charges_data?.find((row) =>
    String(row.shipment_no ?? "").trim(),
  )?.shipment_no;
  return String(fallback || fromCharge || "").trim();
}

function resolveInitialCreationContext(
  creationContext: VendorInvoiceCreationContext | undefined,
  _shipmentNo: string,
): VendorInvoiceCreationContext {
  // Job pages keep job_* so candidate charges stay wired.
  if (creationContext === "job_master" || creationContext === "job_house") {
    return creationContext;
  }
  // Upload Expense Type default is always Job Expense.
  if (isIndirectExpenseContext(creationContext)) return "indirect_expense";
  return "job_expense";
}

function expenseTypeDropdownValue(
  context: VendorInvoiceCreationContext,
): "job_expense" | "indirect_expense" {
  return isIndirectExpenseContext(context) ? "indirect_expense" : "job_expense";
}

function expenseTypeFromDropdown(
  value: string | null,
  entryContext: VendorInvoiceCreationContext | undefined,
): VendorInvoiceCreationContext | null {
  if (value === "indirect_expense") return "indirect_expense";
  if (value !== "job_expense") return null;
  if (entryContext === "job_master" || entryContext === "job_house") {
    return entryContext;
  }
  return "job_expense";
}

export function VendorInvoiceAutomationModal({
  opened,
  onClose,
  shipmentNo = "",
  creationContext,
  candidateCharges,
  reviewRecord = null,
  onStarted,
}: VendorInvoiceAutomationModalProps) {
  const [activeCreationContext, setActiveCreationContext] =
    useState<VendorInvoiceCreationContext>(() =>
      resolveInitialCreationContext(creationContext, shipmentNo),
    );
  const navigate = useNavigate();
  const location = useLocation();
  const fileInputId = useId();
  const resetKeyRef = useRef(0);
  const pollAbortRef = useRef<AbortController | null>(null);

  const beginPoll = () => {
    pollAbortRef.current?.abort();
    const controller = new AbortController();
    pollAbortRef.current = controller;
    return controller.signal;
  };

  const stopPoll = () => {
    pollAbortRef.current?.abort();
    pollAbortRef.current = null;
  };

  const [step, setStep] = useState<ModalStep>("upload");
  const [files, setFiles] = useState<File[]>([]);
  const [record, setRecord] = useState<VendorInvoiceRecord | null>(null);
  const [override, setOverride] = useState<VendorInvoiceOverrideDraft | null>(null);
  const [uploading, setUploading] = useState(false);
  const [startingJob, setStartingJob] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [activeShipmentNo, setActiveShipmentNo] = useState(shipmentNo);
  const [fieldErrors, setFieldErrors] = useState<VendorInvoiceFieldErrors>({
    header: {},
    charges: [],
  });
  const [actionError, setActionError] = useState("");

  const clearHeaderError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev.header[key]) return prev;
      const header = { ...prev.header };
      delete header[key];
      return { ...prev, header };
    });
  };

  const clearChargeError = (index: number, key: string) => {
    setFieldErrors((prev) => {
      const row = prev.charges[index];
      if (!row?.[key]) return prev;
      const charges = prev.charges.map((item, i) => {
        if (i !== index) return item;
        const next = { ...item };
        delete next[key];
        return next;
      });
      return { ...prev, charges };
    });
  };

  const resetModal = useCallback(() => {
    resetKeyRef.current += 1;
    setStep("upload");
    setFiles([]);
    setRecord(null);
    setOverride(null);
    setUploading(false);
    setStartingJob(false);
    setActiveShipmentNo(shipmentNo);
    setActiveCreationContext(
      resolveInitialCreationContext(creationContext, shipmentNo),
    );
    setFieldErrors({ header: {}, charges: [] });
    setActionError("");
    // Keep isRedirecting so the full-screen loader stays visible after modal close
  }, [shipmentNo, creationContext]);

  useEffect(() => {
    if (!opened && !isRedirecting) {
      stopPoll();
      resetModal();
    }
  }, [opened, isRedirecting, resetModal]);

  useEffect(() => stopPoll, []);

  // Job pages keep this modal mounted and only set shipmentNo when opened.
  // useState(shipmentNo) does not pick that up, so upload would no-op.
  // Review flow (reviewRecord) sets shipment itself — do not overwrite it.
  useEffect(() => {
    if (!opened || reviewRecord) return;
    setActiveShipmentNo(shipmentNo);
    setActiveCreationContext(
      resolveInitialCreationContext(creationContext, shipmentNo),
    );
  }, [opened, shipmentNo, reviewRecord, creationContext]);

  useEffect(() => {
    if (!opened || !reviewRecord?.id) return;
    const shipment = shipmentFromExtracted(reviewRecord, shipmentNo);
    setActiveShipmentNo(shipment);
    setActiveCreationContext(
      resolveInitialCreationContext(creationContext, shipment),
    );
    setRecord(reviewRecord);
    setOverride(
      buildVendorInvoiceOverrideDraft(reviewRecord.extracted_data, shipment),
    );
    setActionError("");
    setFieldErrors({ header: {}, charges: [] });
    setStep("review");
  }, [opened, reviewRecord, shipmentNo, creationContext]);

  const handleClose = () => {
    if (uploading || startingJob || isRedirecting) return;
    onClose();
  };

  const addFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const allowed = /\.(pdf|jpg|jpeg|png|gif|bmp|webp|tiff?|svg)$/i;
    const next = Array.from(fileList).filter((f) => allowed.test(f.name));
    setFiles((prev) => {
      const names = new Set(prev.map((f) => f.name));
      return [...prev, ...next.filter((f) => !names.has(f.name))];
    });
  };

  const handleUploadAndExtract = async () => {
    const resolvedShipment = (activeShipmentNo || shipmentNo).trim();
    if (!files.length || !resolvedShipment) return;
    if (resolvedShipment !== activeShipmentNo.trim()) {
      setActiveShipmentNo(resolvedShipment);
    }
    setUploading(true);
    setActionError("");
    setFieldErrors({ header: {}, charges: [] });
    setStep("extracting");
    try {
      const { recordId } = await uploadVendorInvoicePdf(
        files,
        resolvedShipment,
        activeCreationContext,
      );
      const extractedRecord = await pollVendorInvoiceRecord(
        recordId,
        isVendorInvoiceExtractionSettled,
        { signal: beginPoll() },
      );
      if (!isVendorInvoiceExtracted(extractedRecord)) {
        throw new Error(
          extractedRecord.failer_message || "No extracted invoice data found.",
        );
      }
      setRecord(extractedRecord);
      setOverride(
        buildVendorInvoiceOverrideDraft(
          extractedRecord.extracted_data,
          resolvedShipment,
        ),
      );
      setStep("review");
    } catch (error) {
      if (isVendorInvoiceAbortError(error)) return;
      const message =
        error instanceof Error
          ? error.message
          : "Failed to upload and extract vendor invoice.";
      setActionError(message);
      ToastNotification({
        type: "error",
        message,
      });
      setStep("upload");
    } finally {
      setUploading(false);
    }
  };

  const redirectToSupplierInvoiceEdit = async (invoiceId: number) => {
    setIsRedirecting(true);
    const returnNav = {
      returnTo: `${location.pathname}${location.search}`,
      ...(location.state != null ? { returnToState: location.state } : {}),
    };
    try {
      const res = await apiCallProtected.get(
        `${URL.supplierInvoice}${invoiceId}/`,
        API_HEADER,
      );
      const invoiceRecord = resolveSupplierInvoiceRecord(res);
      navigate("/supplier-invoice/edit", {
        state: { ...(invoiceRecord ?? { id: invoiceId }), ...returnNav },
      });
    } catch {
      navigate(`/supplier-invoice/edit/${invoiceId}`, { state: returnNav });
    }
  };

  const invoiceAlreadyCreated = isVendorInvoiceAlreadyCreated(record?.status);

  const handleStartJob = async () => {
    if (invoiceAlreadyCreated) return;
    if (!record?.id || !override) return;
    const errors = getVendorInvoiceOverrideFieldErrors(
      activeShipmentNo,
      override,
      activeCreationContext,
    );
    if (hasVendorInvoiceOverrideFieldErrors(errors)) {
      setFieldErrors(errors);
      // Field errors render in the preview banner; clear stale action errors.
      setActionError("");
      ToastNotification({
        type: "error",
        message: "Fill the required invoice fields before starting. See error details in the preview.",
      });
      return;
    }
    setFieldErrors({ header: {}, charges: [] });
    setActionError("");
    let startPayload;
    try {
      startPayload = buildVendorInvoiceStartPayload(
        record.id,
        activeShipmentNo.trim(),
        override,
        activeCreationContext,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Fill the required invoice fields before starting.";
      setActionError(message);
      ToastNotification({
        type: "error",
        message,
      });
      return;
    }
    setStartingJob(true);
    setStep("creating");
    let failedRecord: VendorInvoiceRecord | null = null;
    try {
      const startResponse = await startVendorInvoiceCreation(startPayload);
      let invoiceId = extractSupplierInvoiceId(startResponse, record);

      if (!invoiceId) {
        const createdRecord = await pollVendorInvoiceRecord(
          record.id,
          (item) => isVendorInvoiceCreationSettled(item),
          { signal: beginPoll() },
        );
        failedRecord = createdRecord;
        // Throws on INVOICE_FAILED
        const created = isVendorInvoiceCreated(createdRecord);
        invoiceId = extractSupplierInvoiceId(null, createdRecord);
        if (!invoiceId && created) {
          throw new Error(
            "Invoice was created but vendor invoice id was not returned.",
          );
        }
      }

      if (!invoiceId) {
        throw new Error("Vendor invoice was not created.");
      }

      ToastNotification({
        type: "success",
        message: "Vendor invoice created successfully. Navigating to vendor invoice edit page...",
      });
      await redirectToSupplierInvoiceEdit(invoiceId);
      onStarted?.();
      onClose();
    } catch (error) {
      if (isVendorInvoiceAbortError(error)) return;
      setIsRedirecting(false);
      if (failedRecord) setRecord(failedRecord);
      const message =
        error instanceof Error
          ? error.message
          : "Failed to start vendor invoice creation.";
      setActionError(message);
      ToastNotification({
        type: "error",
        message,
      });
      setStep("review");
    } finally {
      setStartingJob(false);
    }
  };

  const extracted = record?.extracted_data ?? {};

  return (
    <>
    <Modal
      opened={opened}
      onClose={handleClose}
      title={
        <Group gap="sm">
          <ThemeIcon size={32} radius="md" color="#105476" variant="light">
            <IconFileInvoice size={18} />
          </ThemeIcon>
          <Box>
            <Text fw={600} size="sm">
              Automate Vendor Invoice
            </Text>
            <Text size="xs" c="dimmed">
              Shipment: {activeShipmentNo || "—"}
            </Text>
          </Box>
        </Group>
      }
      size={"90%"}
      centered
      closeOnClickOutside={!uploading && !startingJob && !isRedirecting}
      closeOnEscape={!uploading && !startingJob && !isRedirecting}
      styles={{
        content: {
          overflow: "hidden",
          maxHeight: "calc(100dvh - 2rem)",
          ...(step === "review"
            ? { height: "calc(100dvh - 2rem)" }
            : {}),
          display: "flex",
          flexDirection: "column",
        },
        body: {
          overflowX: "hidden",
          overflowY: "hidden",
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
        },
      }}
    >
      <Stack
        gap="md"
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          maxWidth: "100%",
          overflow: "hidden",
        }}
      >
        {step === "upload" && !reviewRecord && (
          <>
            {/* Job pages (job_master / job_house): always Job Expense — no toggle. */}
            {canSelectVendorInvoiceExpenseType(creationContext) && (
              <Group gap="sm" align="center" wrap="nowrap" style={{ flexShrink: 0 }}>
                <Text
                  component="label"
                  size="sm"
                  fw={500}
                  style={{ whiteSpace: "nowrap", flexShrink: 0 }}
                >
                  Expense Type{" "}
                  <Text span c="red" inherit>
                    *
                  </Text>
                </Text>
                <Dropdown
                  placeholder="Select expense type"
                  data={[...VENDOR_INVOICE_EXPENSE_TYPE_OPTIONS]}
                  value={expenseTypeDropdownValue(activeCreationContext)}
                  onChange={(value) => {
                    const next = expenseTypeFromDropdown(value, creationContext);
                    if (next) setActiveCreationContext(next);
                  }}
                  disabled={uploading}
                  dropdownZIndex={400}
                  w={250}
                  styles={{
                    root: { width: 250 },
                    wrapper: { width: 250 },
                    input: { width: 250 },
                  }}
                />
              </Group>
            )}
            <Box
              onClick={() =>
                (document.getElementById(fileInputId) as HTMLInputElement)?.click()
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }}
              style={{
                border: "1.5px dashed #7dd3fc",
                borderRadius: 12,
                padding: 28,
                textAlign: "center",
                cursor: "pointer",
                background: "#f0f9ff",
              }}
            >
              <IconUpload size={28} color="#105476" />
              <Text size="sm" mt="xs">
                Drop invoice PDF or click to browse
              </Text>
              <Text size="xs" c="dimmed">
                PDF or image formats supported
              </Text>
            </Box>
            <input
              id={fileInputId}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.gif,.bmp,.webp,.tiff,.tif,.svg,image/*"
              multiple
              onChange={(e) => addFiles(e.target.files)}
              style={{ display: "none" }}
            />
            {files.map((file, index) => (
              <Group
                key={`${file.name}-${index}`}
                justify="space-between"
                p="xs"
                style={{ border: "1px solid #e9ecef", borderRadius: 8 }}
              >
                <Text size="sm" fw={500}>
                  {file.name}
                </Text>
                <Button
                  variant="subtle"
                  color="red"
                  size="xs"
                  onClick={() =>
                    setFiles((prev) => prev.filter((_, i) => i !== index))
                  }
                >
                  Remove
                </Button>
              </Group>
            ))}
            <Group justify="flex-end">
              <Button variant="default" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                color="#105476"
                leftSection={<IconUpload size={16} />}
                disabled={!files.length || uploading}
                onClick={handleUploadAndExtract}
              >
                Upload & Extract
              </Button>
            </Group>
          </>
        )}

        {(step === "extracting" || step === "creating") && (
          <Stack align="center" py="xl" gap="sm">
            <Loader color="#105476" />
            <Text size="sm" fw={500}>
              {step === "extracting"
                ? "Extracting invoice data..."
                : isRedirecting
                  ? "Opening vendor invoice..."
                  : "Creating vendor invoice..."}
            </Text>
          </Stack>
        )}

        {step === "review" && record && override && (
          <Stack gap="md" style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden" }}>
            <ExtractedPayloadBreakdown
              record={record}
              extracted={extracted}
              shipmentNo={activeShipmentNo}
              shipmentEditable={
                reviewRecord != null ||
                canSelectVendorInvoiceExpenseType(activeCreationContext)
              }
              onShipmentNoChange={setActiveShipmentNo}
              override={override}
              onOverrideChange={(next) =>
                setOverride((prev) => {
                  if (!prev) {
                    return typeof next === "function"
                      ? next(
                          buildVendorInvoiceOverrideDraft(
                            extracted,
                            activeShipmentNo,
                          ),
                        )
                      : next;
                  }
                  return typeof next === "function" ? next(prev) : next;
                })
              }
              readOnly={invoiceAlreadyCreated}
              fieldErrors={fieldErrors}
              clearHeaderError={clearHeaderError}
              clearChargeError={clearChargeError}
              actionError={actionError}
              creationContext={activeCreationContext}
              candidateCharges={candidateCharges}
            />
            
            <Group justify="flex-end" gap="sm" style={{ flexShrink: 0 }}>
              {invoiceAlreadyCreated && (
                <Text size="sm" c="dimmed">
                  Invoice already created. Create and edit are not allowed.
                </Text>
              )}
              <Button variant="default" onClick={handleClose} disabled={startingJob}>
                Cancel
              </Button>
              {!invoiceAlreadyCreated && (
              <Button
                color="#105476"
                loading={startingJob}
                disabled={startingJob}
                onClick={handleStartJob}
              >
                Create Vendor Invoice
              </Button>
              )}
            </Group>
          </Stack>
        )}
      </Stack>
    </Modal>
    </>
  );
}

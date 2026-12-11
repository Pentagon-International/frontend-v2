import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Center,
  Grid,
  Group,
  Loader,
  Menu,
  Modal,
  Stack,
  Tabs,
  Text,
} from "@mantine/core";
import { useForm, type UseFormReturnType } from "@mantine/form";
import {
  IconArrowLeft,
  IconCheck,
  IconChevronRight,
  IconDotsVertical,
  IconDownload,
  IconFileAnalytics,
  IconFileInvoice,
  IconPaperclip,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import EditPageHeadingRow from "../../../components/EditPageHeadingRow";
import { ClosedJobMasterLedgerMenu } from "../../../components/ClosedJobMasterLedgerMenu";
import { JobProfitStatusPill } from "../../../components/JobProfitStatusPill";
import { SendForVerificationMenuItem } from "../../../components/SendForVerificationMenuItem";
import { ERPListJobStatusPill } from "../../../components";
import { mergeEditPageAuditSources } from "../../../utils/editPageAuditInfo";
import { formatDisplayJobId } from "../../../utils/displayJobId";
import {
  parseJobSaveResponse,
  resolveSavedJobId,
} from "../../../utils/jobSaveResponse";
import {
  Dropdown,
  SearchableSelect,
  ToastNotification,
  DateTimeInput,
  SingleDateInput,
} from "../../../components";
import FormTextInput from "../../../components/FormTextInput";
import FormNumberInput from "../../../components/FormNumberInput";
import RequiredLabel from "../../../components/RequiredLabel";
import { ChargesLocalAmountTotalsRow } from "../../../components/JobChargeSummaryDisplay";
import { JobAccountsDocumentsTable } from "../../../components/JobAccountsDocumentsTable";
import JobDocumentsModal from "../../../components/JobDocumentsModal";
import { useJobDocuments } from "../../../hooks/useJobDocuments";
import { buildDocumentIdsPayloadField } from "../../../utils/jobDocuments";
import { isJobClosed, isJobOpenedAsView } from "../../../utils/closeJob";
import {
  getJobFormReadOnlyTabProps,
  JOB_ACCOUNTS_TAB_PANEL_CLASS,
} from "../../../utils/jobFormReadOnly";
import { buildMasterJobCreatePrqPrefill } from "../../../utils/paymentRequestChargePrefill";
import {
  ESTIMATE_SUPPLIER_ENDPOINT,
  estimateSupplierDisplayFormat,
  estimateSupplierPostBody,
} from "../../../utils/estimateSupplierSearch";
import {
  JobMasterPartyDetailsPanel,
  type JobMasterPartyDetailsValues,
  type PartyAddressOption,
} from "../../Transportation/JobMasterPartyDetailsPanel";
import { getAPICall } from "../../../service/getApiCall";
import { postAPICall } from "../../../service/postApiCall";
import { putAPICall } from "../../../service/putApiCall";
import { apiCallProtected } from "../../../api/axios";
import { URL } from "../../../api/serverUrls";
import { API_HEADER } from "../../../store/storeKeys";
import { useExchangeRateRoe } from "../../../hooks/useExchangeRateRoe";
import { useJobAccountInvoices } from "../../../hooks/useJobAccountInvoices";
import { readJobFormActiveTabFromLocation } from "../../../utils/jobFinanceDocuments";
import useAuthStore from "../../../store/authStore";
import { canEditJobDate } from "../../masters/customer-relationship-mapping/customerRelationshipMappingAccess";
import {
  ROE_DECIMAL_PLACES,
  roundRoeForPayload,
} from "../../../utils/exchangeRateRoe";
import {
  bindMoneyWholeNumberMode,
  clampCurrencyMoneyAmountBound,
  getAmountDecimalScale,
  isVietnamBranchFromUser,
  roundLocalMoneyToDecimals,
  roundMoneyToDecimals,
} from "../../../utils/nonDecimalMoneyAmount";
import { roundToDecimals } from "../../../utils/numberInputUtils";
import { buildJobUnitOptions } from "../../../utils/houseCargoChargeableWeight";
import {
  findJobUnitOptionByCode,
  resolveAutoUnitForNewCharge,
} from "../../../utils/chargeCalculationTypeUnit";
import { resolveSupplierInvoiceHouseCostAmount } from "../../../utils/houseChargeAmounts";
import {
  getMeaningfulHouseCharges,
  resolveHouseChargeMasterId,
} from "../../../utils/houseChargesPayload";
import { resolveJobAgentAddress } from "../../../utils/resolveJobAgentAddress";
import { collectAgentChargesFromHousings } from "../../../utils/collectAgentInvoiceCharges";
import dayjs from "dayjs";
import {
  formatLocalDateTime,
  parseLocalDateTime,
} from "../../../utils/localDateTime";
import { ServiceJobCargoDetailsSection } from "./ServiceJobCargoDetailsSection";
import {
  EMPTY_SERVICE_JOB_CARGO,
  EMPTY_SERVICE_JOB_CONTAINER,
  alignContainerAndCargoRows,
  getServiceJobMissingHazFields,
  isSeaServiceJobCargoMode,
  mapCargoDetailsForPayload,
  mapCargoDetailsFromApi,
  mapContainersForPayload,
  mapContainersFromApi,
  resolveServiceJobCargoMode,
  type ServiceJobCargoDetail,
  type ServiceJobContainerDetail,
} from "./serviceJobCargoShared";

const JOB_DETAILS_TAB = 0;
const PARTY_DETAILS_TAB = 1;
const CARGO_DETAILS_TAB = 2;
const CHARGES_TAB = 3;
const ACCOUNTS_TAB = 4;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ServiceMasterRow = {
  id: number;
  service_code?: string;
  service_name: string;
  transport_mode: string;
  full_groupage?: string;
  import_export?: string;
  status?: string;
};

type ServiceJobChargeDetail = {
  id?: number | null;
  charge_id: number | null;
  charge_name: string;
  pp_cc: string;
  unit_id: string;
  unit_code?: string;
  no_of_unit: number | null;
  currency_id: string;
  currency: string;
  roe: number | null;
  amount_per_unit: number | null;
  amount: number | null;
  local_amount?: number | null;
  cost_per_unit?: number | null;
  total_cost?: number | null;
  cost_local_amount?: number | null;
  supplier_code?: string;
  supplier_name?: string;
};

type SalespersonData = { sales_person?: string };
type SalespersonsResponse = { data?: SalespersonData[] };

type ServiceJobFormValues = {
  service_id: string;
  pp_cc: string;
  /** Destination agent customer_code (Ocean Export master `agent` / `origin_agent`). */
  origin_agent: string;
  agent_name: string;
  agent_address: string;
  origin_code: string;
  origin_name: string;
  destination_code: string;
  destination_name: string;
  routed: string;
  routed_by: string;
  hbl_number: string;
  mbl_number: string;
  mbl_date: Date | null;
  etd: Date | null;
  eta: Date | null;
  job_date: Date | null;
};

const EMPTY_PARTY_DETAILS: JobMasterPartyDetailsValues = {
  shipper_id: "",
  shipper_name: "",
  shipper_email: "",
  shipper_address_id: "",
  shipper_address: "",
  consignee_id: "",
  consignee_name: "",
  consignee_email: "",
  consignee_address_id: "",
  consignee_address: "",
  carrier_agent_id: "",
  carrier_agent_name: "",
  carrier_agent_email: "",
  carrier_agent_address_id: "",
  carrier_agent_address: "",
  billing_customer_id: "",
  billing_customer_name: "",
  billing_customer_email: "",
  billing_customer_address_id: "",
  billing_customer_address: "",
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getServiceJobDocumentLabels(transportMode: string): {
  houseNo: string;
  masterNo: string;
  masterDate: string;
} {
  const mode = (transportMode || "").trim().toUpperCase();
  if (mode === "SEA" || mode === "OCEAN") {
    return { houseNo: "HBL No", masterNo: "MBL No", masterDate: "MBL Date" };
  }
  if (
    mode === "INLAND" ||
    mode === "NA" ||
    mode === "ROAD" ||
    mode === "RAIL"
  ) {
    return {
      houseNo: "TWB No",
      masterNo: "WayBill No",
      masterDate: "Waybill Date",
    };
  }
  return { houseNo: "HAWB No", masterNo: "MAWB No", masterDate: "MAWB Date" };
}

function isAirTransportMode(transportMode: string): boolean {
  const mode = (transportMode || "").trim().toUpperCase();
  return mode === "AIR" || mode === "NA";
}

function getUnitServiceType(transportMode: string): string {
  return isAirTransportMode(transportMode) ? "AIR" : "SEA";
}

/** Port master filter from the selected service. AIR and SEA are sent; Common and Inland are omitted. */
function getPortTransportParams(
  transportMode: string,
): { transport_mode: string } | undefined {
  const mode = (transportMode || "").trim().toUpperCase();
  if (mode === "AIR") return { transport_mode: "AIR" };
  if (mode === "SEA") return { transport_mode: "SEA" };
  return undefined;
}

function getInvoiceServiceType(transportMode: string): string {
  return isAirTransportMode(transportMode) ? "AIR" : "SEA";
}

/** Normalize job Freight (pp_cc); defaults to Collect. */
function resolveFreightPpCc(...candidates: unknown[]): string {
  for (const value of candidates) {
    const raw = String(value ?? "").trim();
    if (!raw) continue;
    const upper = raw.toUpperCase();
    if (upper === "PP" || upper === "PREPAID") return "Prepaid";
    if (upper === "CC" || upper === "COLLECT") return "Collect";
    if (raw === "Prepaid" || raw === "Collect") return raw;
  }
  return "Collect";
}

/** Export services → Prepaid; Import services → Collect. */
function getDefaultPpCcFromService(
  importExport?: string,
): "Prepaid" | "Collect" {
  const raw = String(importExport ?? "")
    .trim()
    .toUpperCase();
  if (raw.includes("EXPORT")) return "Prepaid";
  if (raw.includes("IMPORT")) return "Collect";
  return "Collect";
}

function isExportServiceType(importExport?: string): boolean {
  return String(importExport ?? "")
    .trim()
    .toUpperCase()
    .includes("EXPORT");
}

function resolveServiceJobDate(
  importExport: string | undefined,
  etd: Date | null,
  eta: Date | null,
): Date | null {
  const source = isExportServiceType(importExport) ? etd : eta;
  if (!source || !dayjs(source).isValid()) return null;
  return dayjs(source).startOf("day").toDate();
}

function seedSavedPartyAddress(
  id: string,
  address: string,
  email: string,
): {
  options: PartyAddressOption[];
  search: string;
  custom: boolean;
} {
  const addr = String(address || "").trim();
  const addressId = String(id || "").trim();
  if (!addr) {
    return { options: [], search: "", custom: false };
  }
  if (addressId) {
    return {
      options: [
        {
          value: addressId,
          label: addr,
          email: String(email || ""),
          address: addr,
        },
      ],
      search: addr,
      custom: false,
    };
  }
  return { options: [], search: "", custom: true };
}

function getMasterAwbField(transportMode: string): "mawb_no" | "mbl_number" {
  return isAirTransportMode(transportMode) ? "mawb_no" : "mbl_number";
}

function getHouseAwbField(transportMode: string): "hawb_no" | "hbl_number" {
  return isAirTransportMode(transportMode) ? "hawb_no" : "hbl_number";
}

function readMasterAwbFromJob(
  job: Record<string, unknown>,
  house?: Record<string, unknown>,
): string {
  return String(
    job.mbl_number ?? house?.mbl_number ?? job.mbl_no ?? house?.mbl_no ?? "",
  );
}

function readHblNumber(
  house?: Record<string, unknown>,
  job?: Record<string, unknown>,
): string {
  return String(
    house?.hbl_number ??
      house?.hbl_no ??
      house?.hawb_no ??
      house?.hawb_number ??
      job?.mawb_no ??
      job?.mawb_number ??
      "",
  );
}

function readMblNumber(
  job: Record<string, unknown>,
  house?: Record<string, unknown>,
): string {
  return String(
    job.mbl_number ??
      house?.mbl_number ??
      job.mbl_no ??
      house?.mbl_no ??
      job.mawb_no ??
      job.mawb_number ??
      house?.mawb_no ??
      house?.mawb_number ??
      "",
  );
}

function readMblDate(
  job: Record<string, unknown>,
  house?: Record<string, unknown>,
): Date | null {
  return parseJobDateField(
    job.mbl_date ?? house?.mbl_date ?? job.mawb_date ?? house?.mawb_date,
  );
}

function formatMasterDocDateForPayload(value: Date | null): string | null {
  if (!value || !dayjs(value).isValid()) return null;
  return dayjs(value).format("YYYY-MM-DD");
}

function readChargesFromHouse(
  house: Record<string, unknown>,
  transportMode: string,
): unknown[] {
  const air = isAirTransportMode(transportMode);
  const src = air
    ? (house.mawb_charges ?? house.charges)
    : (house.mbl_charges ?? house.charges);
  return Array.isArray(src) ? src : [];
}

function getHousingChargesPayloadKey(
  transportMode: string,
): "mawb_charges" | "mbl_charges" {
  return isAirTransportMode(transportMode) ? "mawb_charges" : "mbl_charges";
}

function parseJobDateField(value: unknown): Date | null {
  return parseLocalDateTime(value as string | Date | null | undefined);
}

function formatJobDateForPayload(
  value: Date | null,
  transportMode: string,
): string | null {
  if (!value || !dayjs(value).isValid()) return null;
  if (!isAirTransportMode(transportMode)) {
    return dayjs(value).format("YYYY-MM-DD");
  }
  return formatLocalDateTime(value);
}

function mapChargesForPayload(
  charges: ServiceJobChargeDetail[],
  mode: "create" | "edit",
) {
  const meaningful = getMeaningfulHouseCharges(charges);
  if (meaningful.length === 0) return [];
  return meaningful.map((charge) => ({
    // Row PK only on edit — never use it as charge_id
    ...(mode === "edit" && charge.id != null && { id: Number(charge.id) }),
    charge_id: resolveHouseChargeMasterId(charge.charge_id, charge.id),
    supplier_code:
      charge.supplier_code != null ? String(charge.supplier_code) : null,
    pp_cc: charge.pp_cc || "",
    unit_id: charge.unit_id ? String(charge.unit_id) : "",
    no_of_unit: roundToDecimals(charge.no_of_unit) ?? null,
    currency_id: charge.currency_id ? String(charge.currency_id) : "",
    roe: roundRoeForPayload(charge.roe) ?? null,
    amount_per_unit: roundMoneyToDecimals(charge.amount_per_unit) ?? null,
    amount: roundMoneyToDecimals(charge.amount) ?? null,
    sell_local_amount:
      roundLocalMoneyToDecimals(charge.local_amount) ??
      roundLocalMoneyToDecimals(charge.amount) ??
      null,
    unit_cost: roundMoneyToDecimals(charge.cost_per_unit) ?? null,
    total_cost: roundMoneyToDecimals(charge.total_cost) ?? null,
    cost_local_amount:
      roundLocalMoneyToDecimals(charge.cost_local_amount) ?? null,
  }));
}

function mapChargeFromApi(
  charge: Record<string, unknown>,
): ServiceJobChargeDetail {
  const unitDetails = charge.unit_details as
    { unit_id?: number; unit_code?: string } | undefined;
  const currencyDetails = charge.currency_details as
    { currency_id?: number; currency_code?: string } | undefined;
  const toNum = (v: unknown): number | null => {
    if (v == null) return null;
    if (typeof v === "number" && !Number.isNaN(v)) return v;
    const n = parseFloat(String(v));
    return Number.isNaN(n) ? null : n;
  };
  const chargeId = resolveHouseChargeMasterId(charge.charge_id, charge.id);

  return {
    id: charge.id != null ? Number(charge.id) : undefined,
    charge_id: chargeId,
    charge_name: charge.charge_name ? String(charge.charge_name) : "",
    supplier_code: charge.supplier_code ? String(charge.supplier_code) : "",
    supplier_name: charge.supplier_name ? String(charge.supplier_name) : "",
    pp_cc: String(charge.pp_cc ?? "Collect"),
    unit_id:
      charge.unit_id != null
        ? String(charge.unit_id)
        : unitDetails?.unit_id != null
          ? String(unitDetails.unit_id)
          : "",
    unit_code: String(charge.unit_code ?? unitDetails?.unit_code ?? ""),
    no_of_unit: toNum(charge.no_of_unit),
    currency_id:
      charge.currency_id != null
        ? String(charge.currency_id)
        : currencyDetails?.currency_id != null
          ? String(currencyDetails.currency_id)
          : "",
    currency: String(
      currencyDetails?.currency_code ?? charge.currency_code ?? "",
    ),
    roe: toNum(charge.roe),
    amount_per_unit: toNum(charge.amount_per_unit),
    amount: toNum(charge.amount),
    local_amount:
      roundLocalMoneyToDecimals(
        charge.sell_local_amount ?? charge.local_amount,
      ) ?? null,
    cost_per_unit: toNum(charge.unit_cost ?? charge.cost_per_unit),
    total_cost: toNum(charge.total_cost),
    cost_local_amount:
      roundLocalMoneyToDecimals(charge.cost_local_amount) ?? null,
  };
}

function createEmptyCharge(
  defaults: {
    currency_id: string;
    currency: string;
    roe: number | null;
  },
  ppCc: "Prepaid" | "Collect" = "Collect",
): ServiceJobChargeDetail {
  return {
    charge_id: null,
    charge_name: "",
    pp_cc: ppCc,
    unit_id: "",
    no_of_unit: null,
    currency_id: defaults.currency_id,
    currency: defaults.currency,
    roe: defaults.roe,
    amount_per_unit: null,
    amount: null,
    local_amount: null,
    cost_per_unit: null,
    total_cost: null,
    cost_local_amount: null,
    supplier_code: "",
    supplier_name: "",
  };
}

const PORT_DISPLAY_FORMAT = (item: Record<string, unknown>) => ({
  value: String(item.port_code ?? ""),
  label: `${item.port_name} (${item.port_code})`,
});

const CHARGE_DISPLAY_FORMAT = (item: Record<string, unknown>) => ({
  value: String(item.id ?? ""),
  label: String(item.charge_name ?? ""),
});

const AGENT_DISPLAY_FORMAT = (item: Record<string, unknown>) => ({
  value: String(item.customer_name ?? ""),
  label: String(item.customer_name ?? ""),
});

async function fetchSalespersons() {
  return postAPICall(URL.salespersons, { customer_id: "" }, API_HEADER);
}

async function fetchCurrencyMaster() {
  try {
    return await getAPICall(`${URL.currencyMaster}`, API_HEADER);
  } catch {
    return [];
  }
}

async function fetchUnitMaster(serviceType: string) {
  try {
    const response = (await postAPICall(
      URL.unitMasterFilter,
      { filters: { service_type: serviceType } },
      API_HEADER,
    )) as { data?: unknown[] };
    return response?.data || [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Port field section
// ---------------------------------------------------------------------------

type ServiceJobPortFieldProps = {
  label: string;
  portCode: string;
  portName: string;
  disabled: boolean;
  portKey: string;
  additionalParams?: { transport_mode: string };
  onPortChange: (code: string, name: string) => void;
};

const ServiceJobPortField = memo(function ServiceJobPortField({
  label,
  portCode,
  portName,
  disabled,
  portKey,
  additionalParams,
  onPortChange,
}: ServiceJobPortFieldProps) {
  const displayValue = useMemo(() => {
    if (portName && portCode) return `${portName} (${portCode})`;
    return portCode || undefined;
  }, [portCode, portName]);

  const handleChange = useCallback(
    (
      value: string | null,
      selectedData?: { value: string; label: string } | null,
    ) => {
      const code = value || "";
      if (selectedData) {
        onPortChange(code, selectedData.label.split(" (")[0] || "");
        return;
      }
      onPortChange(code, "");
    },
    [onPortChange],
  );

  return (
    <SearchableSelect
      key={portKey}
      label={label}
      placeholder={
        disabled
          ? "Select service first"
          : `Type ${label.toLowerCase()} code or name`
      }
      apiEndpoint={URL.portMaster}
      searchFields={["port_code", "port_name"]}
      displayFormat={PORT_DISPLAY_FORMAT}
      value={portCode || null}
      displayValue={displayValue}
      disabled={disabled}
      additionalParams={additionalParams}
      minSearchLength={2}
      dropdownZIndex={1000}
      onChange={handleChange}
    />
  );
});

// ---------------------------------------------------------------------------
// Charges section
// ---------------------------------------------------------------------------

function ServiceJobChargesSection({
  form,
  transportMode,
  defaultPpCc = "Collect",
  readOnly = false,
  showCreateInvoice = false,
  onCreateInvoice,
  showCreateCreditNote = false,
  onCreateCreditNote,
  showCreateSupplierInvoice = false,
  onCreateSupplierInvoice,
  onCreateSupplierInvoiceRcm,
  showCreatePrq = false,
  onCreatePrq,
}: {
  form: UseFormReturnType<{ charges: ServiceJobChargeDetail[] }>;
  transportMode: string;
  defaultPpCc?: "Prepaid" | "Collect";
  readOnly?: boolean;
  showCreateInvoice?: boolean;
  onCreateInvoice?: () => void;
  showCreateCreditNote?: boolean;
  onCreateCreditNote?: () => void;
  showCreateSupplierInvoice?: boolean;
  onCreateSupplierInvoice?: () => void;
  onCreateSupplierInvoiceRcm?: () => void;
  showCreatePrq?: boolean;
  onCreatePrq?: () => void;
}) {
  const user = useAuthStore((state) => state.user);
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const currencyAmountDecimalScale = getAmountDecimalScale(false);
  const localAmountDecimalScale = getAmountDecimalScale(isVietnamBranch);
  const [chargeErrors, setChargeErrors] = useState<
    Record<number, Record<string, string>>
  >({});
  const {
    isChargeBaseCurrencyFor,
    ensureRoeForCurrency,
    validateRoeField,
    resolveCurrencyCode,
    getBranchCurrencyDefaults,
  } = useExchangeRateRoe();
  const branchCurrencyDefaults = getBranchCurrencyDefaults();
  const unitServiceType = getUnitServiceType(transportMode);

  const { data: currencyData = [] } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const { data: unitDataRaw = [] } = useQuery({
    queryKey: ["unitMaster", unitServiceType],
    queryFn: () => fetchUnitMaster(unitServiceType),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  const currencyOptions = useMemo(() => {
    if (!Array.isArray(currencyData)) return [];
    return (currencyData as Array<Record<string, unknown>>).map((item) => {
      const code = String(item.currency_code ?? item.code ?? "");
      const id = item.id != null ? String(item.id) : "";
      return { value: id || code, label: code || id || "" };
    });
  }, [currencyData]);

  const unitOptions = useMemo(
    () => buildJobUnitOptions(unitDataRaw),
    [unitDataRaw],
  );

  const chargeAmountPerUnits = form.values.charges
    .map((c) => c.amount_per_unit)
    .join(",");
  const chargeNoOfUnits = form.values.charges
    .map((c) => c.no_of_unit)
    .join(",");
  const chargeRoes = form.values.charges.map((c) => c.roe).join(",");
  const chargeAmounts = form.values.charges.map((c) => c.amount).join(",");
  const chargeTotalCosts = form.values.charges
    .map((c) => c.total_cost)
    .join(",");

  useEffect(() => {
    if (readOnly) return;
    const updatedCharges = form.values.charges.map((charge) => {
      const next = { ...charge };
      if (
        charge.amount_per_unit != null &&
        charge.no_of_unit != null
      ) {
        const calculatedAmount =
          clampCurrencyMoneyAmountBound(
            charge.no_of_unit * charge.amount_per_unit,
          ) ?? 0;
        next.amount = calculatedAmount;
      }
      if (
        next.amount != null &&
        next.roe != null &&
        next.roe > 0
      ) {
        next.local_amount =
          roundLocalMoneyToDecimals(next.amount * next.roe) ?? null;
      } else {
        next.local_amount = null;
      }
      if (
        next.total_cost != null &&
        next.roe != null &&
        next.roe > 0
      ) {
        next.cost_local_amount =
          roundLocalMoneyToDecimals(next.total_cost * next.roe) ?? null;
      } else {
        next.cost_local_amount = null;
      }
      return next;
    });
    const hasChanges = updatedCharges.some((charge, index) => {
      const original = form.values.charges[index];
      return (
        charge.amount !== original?.amount ||
        charge.local_amount !== original?.local_amount ||
        charge.cost_local_amount !== original?.cost_local_amount
      );
    });
    if (hasChanges) form.setValues({ charges: updatedCharges });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    chargeAmountPerUnits,
    chargeNoOfUnits,
    chargeRoes,
    chargeAmounts,
    chargeTotalCosts,
    readOnly,
  ]);

  const clearChargeError = (index: number, field: string) => {
    setChargeErrors((prev) => {
      if (!prev[index]?.[field]) return prev;
      const next = { ...prev };
      const row = { ...next[index] };
      delete row[field];
      if (Object.keys(row).length === 0) delete next[index];
      else next[index] = row;
      return next;
    });
  };

  return (
    <Box mt="md">
      <Group justify="space-between" mb="md">
        <Text size="md" fw={600} c="#105476">
          Charges
        </Text>
        <Group gap="sm">
          {showCreatePrq && onCreatePrq && (
            <Button
              variant="outline"
              color="#105476"
              size="sm"
              onClick={onCreatePrq}
            >
              Create PRQ
            </Button>
          )}
          {showCreateSupplierInvoice && onCreateSupplierInvoice && (
            <Button
              variant="outline"
              color="#105476"
              size="sm"
              onClick={onCreateSupplierInvoice}
            >
              Create Supplier Invoice
            </Button>
          )}
          {showCreateSupplierInvoice && onCreateSupplierInvoiceRcm && (
            <Button
              variant="outline"
              color="#105476"
              size="sm"
              onClick={onCreateSupplierInvoiceRcm}
            >
              Create Supplier (RCM)
            </Button>
          )}
          {showCreateCreditNote && onCreateCreditNote && (
            <Button
              variant="outline"
              color="#105476"
              leftSection={<IconFileInvoice size={16} />}
              onClick={onCreateCreditNote}
            >
              Create Credit Note
            </Button>
          )}
          {showCreateInvoice && onCreateInvoice && (
            <Button
              variant="outline"
              color="#105476"
              leftSection={<IconFileInvoice size={16} />}
              onClick={onCreateInvoice}
            >
              Create Invoice
            </Button>
          )}
          {!readOnly && (
            <Button
              variant="light"
              color="#105476"
              leftSection={<IconPlus size={16} />}
              onClick={() => {
                form.insertListItem(
                  "charges",
                  createEmptyCharge(branchCurrencyDefaults, defaultPpCc),
                );
              }}
            >
              Add Charge
            </Button>
          )}
        </Group>
      </Group>

      <Grid mb={2} gutter="sm" style={{ fontWeight: 700 }}>
        <Grid.Col span={1.4} />
        <Grid.Col span={0.9} />
        <Grid.Col span={0.8} />
        <Grid.Col span={0.8} />
        <Grid.Col span={0.7} />
        <Grid.Col span={0.7} />
        <Grid.Col span={2.55}>
          <Box
            style={{
              border: "1.5px solid #228be6",
              borderRadius: 6,
              textAlign: "center",
              padding: "2px 0",
              color: "#228be6",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            SELL
          </Box>
        </Grid.Col>
        <Grid.Col span={3.65}>
          <Box
            style={{
              border: "1.5px solid #e67700",
              borderRadius: 6,
              textAlign: "center",
              padding: "2px 0",
              color: "#e67700",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            COST
          </Box>
        </Grid.Col>
        <Grid.Col span={0.5} />
      </Grid>

      <Grid mb="xs" style={{ fontWeight: 600, color: "#105476" }} gutter="sm">
        <Grid.Col span={1.4}>
          <RequiredLabel label="Charge Name" required={false} />
        </Grid.Col>
        <Grid.Col span={0.9}>
          <RequiredLabel label="Prepaid / Collect" required={false} />
        </Grid.Col>
        <Grid.Col span={0.8}>
          <RequiredLabel label="Unit" required={false} />
        </Grid.Col>
        <Grid.Col span={0.8}>
          <RequiredLabel label="Currency" required={false} />
        </Grid.Col>
        <Grid.Col span={0.7}>
          <RequiredLabel label="ROE" required={false} />
        </Grid.Col>
        <Grid.Col span={0.7}>
          <RequiredLabel label="No of Unit" required={false} />
        </Grid.Col>
        <Grid.Col span={0.85}>
          <RequiredLabel label="Amount/Unit" required={false} />
        </Grid.Col>
        <Grid.Col span={0.85}>
          <RequiredLabel label="Amount" required={false} />
        </Grid.Col>
        <Grid.Col span={0.85}>
          <RequiredLabel label="Local Amount" required={false} />
        </Grid.Col>
        <Grid.Col span={0.85}>
          <RequiredLabel label="Cost/Unit" required={false} />
        </Grid.Col>
        <Grid.Col span={0.85}>
          <RequiredLabel label="Total Cost" required={false} />
        </Grid.Col>
        <Grid.Col span={0.85}>
          <RequiredLabel label="Local Amount" required={false} />
        </Grid.Col>
        <Grid.Col span={1.1}>
          <RequiredLabel label="Supplier" required={false} />
        </Grid.Col>
        <Grid.Col span={0.5}>
          <RequiredLabel label="Actions" required={false} />
        </Grid.Col>
      </Grid>

      {form.values.charges.map((charge, index) => (
        <Grid key={index} gutter="sm" mb="xs">
          <Grid.Col span={1.4}>
            <SearchableSelect
              placeholder="Type charge name"
              apiEndpoint={URL.chargeMaster}
              searchFields={["charge_name", "charge_code"]}
              displayFormat={CHARGE_DISPLAY_FORMAT}
              value={charge.charge_id != null ? String(charge.charge_id) : null}
              displayValue={charge.charge_name || undefined}
              readOnly={readOnly}
              returnOriginalData
              onChange={(value, selectedData, originalData) => {
                form.setFieldValue(
                  `charges.${index}.charge_id`,
                  value ? Number(value) : null,
                );
                form.setFieldValue(
                  `charges.${index}.charge_name`,
                  selectedData?.label ?? "",
                );
                clearChargeError(index, "charge_name");

                if (!value) return;
                const defaultUnitCode = resolveAutoUnitForNewCharge({
                  calculationType: (
                    originalData as { calculation_type?: string } | null
                  )?.calculation_type,
                  service: isAirTransportMode(transportMode) ? "AIR" : "",
                  currentUnitId: charge.unit_id,
                  currentUnitCode: charge.unit_code,
                });
                if (!defaultUnitCode) return;
                const unitOpt = findJobUnitOptionByCode(
                  defaultUnitCode,
                  unitOptions,
                );
                if (!unitOpt) return;
                form.setFieldValue(
                  `charges.${index}.unit_id`,
                  unitOpt.value,
                );
                form.setFieldValue(
                  `charges.${index}.unit_code`,
                  unitOpt.unit_code || unitOpt.label,
                );
              }}
              error={chargeErrors[index]?.charge_name}
              minSearchLength={2}
              dropdownZIndex={1000}
            />
          </Grid.Col>
          <Grid.Col span={0.9}>
            <Dropdown
              placeholder="Select Prepaid/Collect"
              searchable
              dropdownZIndex={1000}
              data={[
                { value: "Prepaid", label: "Prepaid" },
                { value: "Collect", label: "Collect" },
              ]}
              value={charge.pp_cc || null}
              disabled={readOnly}
              onChange={(value) => {
                form.setFieldValue(`charges.${index}.pp_cc`, value || "");
                clearChargeError(index, "pp_cc");
              }}
              error={chargeErrors[index]?.pp_cc}
            />
          </Grid.Col>
          <Grid.Col span={0.8}>
            <Dropdown
              placeholder="Select Unit"
              searchable
              dropdownZIndex={1000}
              data={unitOptions}
              value={charge.unit_id || null}
              disabled={readOnly}
              onChange={(value) => {
                const unitId = value ?? "";
                form.setFieldValue(`charges.${index}.unit_id`, unitId);
                form.setFieldValue(
                  `charges.${index}.unit_code`,
                  unitOptions.find((o) => o.value === unitId)?.label ?? "",
                );
              }}
            />
          </Grid.Col>
          <Grid.Col span={0.8}>
            <Dropdown
              placeholder="Select Currency"
              searchable
              dropdownZIndex={1000}
              data={currencyOptions}
              value={charge.currency_id || null}
              disabled={readOnly}
              onChange={(value) => {
                const currencyId = value ?? "";
                const code =
                  currencyOptions.find((o) => o.value === currencyId)?.label ??
                  "";
                form.setFieldValue(`charges.${index}.currency_id`, currencyId);
                form.setFieldValue(`charges.${index}.currency`, code);
                if (isChargeBaseCurrencyFor(charge, currencyData as never[])) {
                  form.setFieldValue(`charges.${index}.roe`, 1);
                } else {
                  void ensureRoeForCurrency(code).then((roe) => {
                    form.setFieldValue(`charges.${index}.roe`, roe);
                  });
                }
                clearChargeError(index, "currency_id");
              }}
              error={chargeErrors[index]?.currency_id}
            />
          </Grid.Col>
          <Grid.Col span={0.7}>
            <FormNumberInput
              placeholder="ROE"
              min={0}
              hideControls
              decimalScale={ROE_DECIMAL_PLACES}
              readOnly={
                readOnly ||
                isChargeBaseCurrencyFor(charge, currencyData as never[])
              }
              value={charge.roe || undefined}
              onChange={(value) => {
                const roe = value as number | null;
                form.setFieldValue(`charges.${index}.roe`, roe);
                const roeError = validateRoeField(
                  resolveCurrencyCode(charge, currencyData as never[]),
                  roe,
                  charge.currency_id,
                );
                if (roeError) {
                  setChargeErrors((prev) => ({
                    ...prev,
                    [index]: { ...(prev[index] ?? {}), roe: roeError },
                  }));
                } else {
                  clearChargeError(index, "roe");
                }
              }}
              error={chargeErrors[index]?.roe}
            />
          </Grid.Col>
          <Grid.Col span={0.7}>
            <FormNumberInput
              placeholder="No of Unit"
              min={0}
              hideControls
              readOnly={readOnly}
              value={charge.no_of_unit || undefined}
              onChange={(value) => {
                const noOfUnit = value as number | null;
                form.setFieldValue(`charges.${index}.no_of_unit`, noOfUnit);
                const current = form.values.charges[index];
                if (
                  current.amount_per_unit != null &&
                  noOfUnit != null
                ) {
                  form.setFieldValue(
                    `charges.${index}.amount`,
                    noOfUnit * current.amount_per_unit,
                  );
                }
                if (
                  current.cost_per_unit != null &&
                  noOfUnit != null
                ) {
                  form.setFieldValue(
                    `charges.${index}.total_cost`,
                    noOfUnit * current.cost_per_unit,
                  );
                }
              }}
            />
          </Grid.Col>
          <Grid.Col span={0.85}>
            <FormNumberInput
              placeholder="Amount/Unit"
              min={0}
              hideControls
              decimalScale={currencyAmountDecimalScale}
              readOnly={readOnly}
              value={charge.amount_per_unit ?? undefined}
              onChange={(value) => {
                const amountPerUnit = value as number | null;
                form.setFieldValue(
                  `charges.${index}.amount_per_unit`,
                  amountPerUnit,
                );
                const current = form.values.charges[index];
                if (
                  amountPerUnit != null &&
                  current.no_of_unit != null
                ) {
                  form.setFieldValue(
                    `charges.${index}.amount`,
                    current.no_of_unit * amountPerUnit,
                  );
                }
              }}
            />
          </Grid.Col>
          <Grid.Col span={0.85}>
            <FormNumberInput
              placeholder="Amount"
              min={0}
              hideControls
              decimalScale={currencyAmountDecimalScale}
              readOnly={readOnly}
              value={charge.amount ?? undefined}
              onChange={(value) => {
                form.setFieldValue(
                  `charges.${index}.amount`,
                  value as number | null,
                );
              }}
            />
          </Grid.Col>
          <Grid.Col span={0.85}>
            <FormNumberInput
              placeholder="Local Amount"
              min={0}
              hideControls
              groupThousands
              decimalScale={localAmountDecimalScale}
              readOnly={readOnly}
              value={charge.local_amount ?? undefined}
              onChange={(value) => {
                form.setFieldValue(
                  `charges.${index}.local_amount`,
                  value as number | null,
                );
              }}
            />
          </Grid.Col>
          <Grid.Col span={0.85}>
            <FormNumberInput
              placeholder="Cost/Unit"
              min={0}
              hideControls
              decimalScale={currencyAmountDecimalScale}
              readOnly={readOnly}
              value={charge.cost_per_unit ?? undefined}
              onChange={(value) => {
                const costPerUnit = value as number | null;
                form.setFieldValue(
                  `charges.${index}.cost_per_unit`,
                  costPerUnit,
                );
                const current = form.values.charges[index];
                if (costPerUnit != null && current.no_of_unit != null) {
                  form.setFieldValue(
                    `charges.${index}.total_cost`,
                    current.no_of_unit * costPerUnit,
                  );
                } else {
                  form.setFieldValue(`charges.${index}.total_cost`, null);
                }
              }}
            />
          </Grid.Col>
          <Grid.Col span={0.85}>
            <FormNumberInput
              placeholder="Total Cost"
              min={0}
              hideControls
              groupThousands
              decimalScale={currencyAmountDecimalScale}
              readOnly={readOnly}
              value={charge.total_cost ?? undefined}
              onChange={(value) => {
                form.setFieldValue(
                  `charges.${index}.total_cost`,
                  value as number | null,
                );
              }}
            />
          </Grid.Col>
          <Grid.Col span={0.85}>
            <FormNumberInput
              placeholder="Local Amount"
              min={0}
              hideControls
              groupThousands
              decimalScale={localAmountDecimalScale}
              readOnly={readOnly}
              value={charge.cost_local_amount ?? undefined}
              onChange={(value) => {
                form.setFieldValue(
                  `charges.${index}.cost_local_amount`,
                  value as number | null,
                );
              }}
            />
          </Grid.Col>
          <Grid.Col span={1.1}>
            <SearchableSelect
              placeholder="Type supplier"
              apiEndpoint={ESTIMATE_SUPPLIER_ENDPOINT}
              postBody={estimateSupplierPostBody}
              searchFields={["customer_name", "customer_code"]}
              displayFormat={estimateSupplierDisplayFormat}
              value={charge.supplier_code ? String(charge.supplier_code) : null}
              displayValue={charge.supplier_name || undefined}
              readOnly={readOnly}
              onChange={(value, selectedData) => {
                form.setFieldValue(
                  `charges.${index}.supplier_code`,
                  value || "",
                );
                form.setFieldValue(
                  `charges.${index}.supplier_name`,
                  selectedData?.label || "",
                );
              }}
              minSearchLength={2}
              dropdownZIndex={1000}
            />
          </Grid.Col>
          <Grid.Col
            span={0.5}
            style={{ display: "flex", gap: 6, alignItems: "center" }}
          >
            {!readOnly && form.values.charges.length > 1 && (
              <ActionIcon
                variant="light"
                color="red"
                onClick={() => form.removeListItem("charges", index)}
              >
                <IconTrash size={16} />
              </ActionIcon>
            )}
          </Grid.Col>
        </Grid>
      ))}

      <ChargesLocalAmountTotalsRow
        offsetBeforeSellCol={7.1}
        house={{ charges: form.values.charges }}
        branches={user?.branches}
      />
    </Box>
  );
}

// ---------------------------------------------------------------------------
// Accounts section
// ---------------------------------------------------------------------------

function ServiceJobAccountsSection({
  activeTab,
  accountsTabIndex,
  jobData,
  editPath,
  isReadOnly = false,
}: {
  activeTab: number;
  accountsTabIndex: number;
  jobData: Record<string, unknown> | null;
  editPath: string;
  isReadOnly?: boolean;
}) {
  const {
    invoiceList,
    invoiceListLoading,
    invoiceListTotal,
    pageIndex,
    setPageIndex,
    pageSize,
    searchFilters,
    setSearchFilter,
    invoiceDeletingId,
    expandedInvoiceRowId,
    setExpandedInvoiceRowId,
    requestDeleteInvoice,
    requestDeleteReverseInvoice,
    requestDeleteDocument,
    deleteConfirmProps,
  } = useJobAccountInvoices({
    activeTab,
    accountsTabIndex,
    jobId:
      jobData?.job_id != null && String(jobData.job_id).trim() !== ""
        ? String(jobData.job_id)
        : jobData?.id != null
          ? String(jobData.id)
          : null,
    enabled: !!(jobData?.job_id ?? jobData?.id),
  });

  return (
    <JobAccountsDocumentsTable
      documents={invoiceList}
      loading={invoiceListLoading}
      jobBasePath="/service-job"
      accountsTabIndex={accountsTabIndex}
      isReadOnly={isReadOnly}
      job={jobData}
      deletingId={invoiceDeletingId}
      expandedRowId={expandedInvoiceRowId}
      setExpandedRowId={setExpandedInvoiceRowId}
      onRequestDeleteInvoice={requestDeleteInvoice}
      onRequestDeleteReverseInvoice={requestDeleteReverseInvoice}
      onRequestDeleteDocument={requestDeleteDocument}
      deleteConfirmProps={deleteConfirmProps}
      total={invoiceListTotal}
      pageIndex={pageIndex}
      pageSize={pageSize}
      onPageChange={setPageIndex}
      searchFilters={searchFilters}
      onSearchFilterChange={setSearchFilter}
      navigationStateExtras={{
        returnTo: editPath,
        returnToState: { job: jobData },
      }}
    />
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function ServiceJobCreate() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeId } = useParams<{ id: string }>();
  const isEditMode = Boolean(routeId);
  const user = useAuthStore((state) => state.user);
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const stateJobFromNav =
    (location.state as { job?: Record<string, unknown> } | null)?.job ?? null;
  const [resolvedJob, setResolvedJob] = useState<Record<
    string,
    unknown
  > | null>(null);
  const jobData = resolvedJob ?? stateJobFromNav;
  const mode = useMemo(() => {
    const pathname = location.pathname.toLowerCase();
    const state = location.state as
      | {
          job?: { status?: string | null };
          viewMode?: boolean;
          actionType?: string;
        }
      | null
      | undefined;
    if (
      isJobOpenedAsView({
        pathname,
        viewMode: state?.viewMode,
        actionType: state?.actionType,
      })
    ) {
      return "view";
    }
    if (pathname.includes("/edit") || routeId) {
      return "edit";
    }
    return "create";
  }, [location.pathname, location.state, routeId]);
  const isViewOnly = mode === "view";
  const isClosedJob = isJobClosed(
    (jobData as { status?: string | null } | null)?.status,
  );
  const isReadOnly = isViewOnly || isClosedJob;
  const canEditJobDateField = !isReadOnly && canEditJobDate(user);
  const isServiceLocked = Boolean(routeId || jobData?.id);
  // Closed jobs keep forms locked via isReadOnly but can still attach docs.
  const documentsReadOnly = isViewOnly && !isClosedJob;
  const jobDocuments = useJobDocuments();
  const [confirmBackToListOpen, setConfirmBackToListOpen] = useState(false);
  const handleBackToListClick = () => {
    if (!isReadOnly) {
      setConfirmBackToListOpen(true);
      return;
    }
    navigate("/service-job");
  };

  const { getBranchCurrencyDefaults } = useExchangeRateRoe();
  const branchCurrencyDefaults = getBranchCurrencyDefaults();

  const [activeTab, setActiveTab] = useState(() =>
    readJobFormActiveTabFromLocation(location.state),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingJob, setIsLoadingJob] = useState(
    isEditMode && !stateJobFromNav,
  );
  const [costSheetPreviewOpen, setCostSheetPreviewOpen] = useState(false);
  const [costSheetLoading, setCostSheetLoading] = useState(false);
  const [costSheetPdfUrl, setCostSheetPdfUrl] = useState<string | null>(null);
  const lastHydrationKeyRef = useRef<string | null>(null);
  const lastQuotationPrefillKeyRef = useRef<string | null>(null);
  const forceApiFetchRef = useRef(false);

  useEffect(() => {
    if (lastHydrationKeyRef.current !== null) {
      forceApiFetchRef.current = true;
    }
    lastHydrationKeyRef.current = null;
    lastQuotationPrefillKeyRef.current = null;
    setResolvedJob(null);
  }, [routeId, location.key]);
  const [houseMeta, setHouseMeta] = useState<{
    id?: number;
    shipment_id?: string;
    status?: string | null;
  }>({});

  const form = useForm<ServiceJobFormValues>({
    initialValues: {
      service_id: "",
      pp_cc: "Collect",
      origin_agent: "",
      agent_name: "",
      agent_address: "",
      origin_code: "",
      origin_name: "",
      destination_code: "",
      destination_name: "",
      routed: "",
      routed_by: "",
      hbl_number: "",
      mbl_number: "",
      mbl_date: null,
      etd: null,
      eta: null,
      job_date: null,
    },
    validate: {
      etd: (value) => (!value ? "ETD is required" : null),
      eta: (value) => (!value ? "ETA is required" : null),
      job_date: (value) => (!value ? "Job Date is required" : null),
    },
  });

  const partyDetailsForm = useForm<JobMasterPartyDetailsValues>({
    initialValues: { ...EMPTY_PARTY_DETAILS },
  });
  const [shipperAddressOptions, setShipperAddressOptions] = useState<
    PartyAddressOption[]
  >([]);
  const [consigneeAddressOptions, setConsigneeAddressOptions] = useState<
    PartyAddressOption[]
  >([]);
  const [carrierAgentAddressOptions, setCarrierAgentAddressOptions] = useState<
    PartyAddressOption[]
  >([]);
  const [billingCustomerAddressOptions, setBillingCustomerAddressOptions] =
    useState<PartyAddressOption[]>([]);
  const [shipperAddressSearch, setShipperAddressSearch] = useState("");
  const [consigneeAddressSearch, setConsigneeAddressSearch] = useState("");
  const [carrierAgentAddressSearch, setCarrierAgentAddressSearch] =
    useState("");
  const [billingCustomerAddressSearch, setBillingCustomerAddressSearch] =
    useState("");
  const [shipperAddressCustom, setShipperAddressCustom] = useState(false);
  const [consigneeAddressCustom, setConsigneeAddressCustom] = useState(false);
  const [carrierAgentAddressCustom, setCarrierAgentAddressCustom] =
    useState(false);
  const [billingCustomerAddressCustom, setBillingCustomerAddressCustom] =
    useState(false);

  const chargesForm = useForm<{ charges: ServiceJobChargeDetail[] }>({
    initialValues: {
      charges: [createEmptyCharge(branchCurrencyDefaults)],
    },
  });

  const [containers, setContainers] = useState<ServiceJobContainerDetail[]>([
    { ...EMPTY_SERVICE_JOB_CONTAINER },
  ]);
  const [cargoDetails, setCargoDetails] = useState<ServiceJobCargoDetail[]>([
    { ...EMPTY_SERVICE_JOB_CARGO },
  ]);
  const [commodityDescription, setCommodityDescription] = useState("");
  const [marksNo, setMarksNo] = useState("");
  // Set on a blocked submit so haz fields show their mandatory errors.
  const [showHazFieldErrors, setShowHazFieldErrors] = useState(false);

  const resetCargoState = useCallback(() => {
    setContainers([{ ...EMPTY_SERVICE_JOB_CONTAINER }]);
    setCargoDetails([{ ...EMPTY_SERVICE_JOB_CARGO }]);
    setCommodityDescription("");
    setMarksNo("");
  }, []);

  const { data: serviceMasterList = [] } = useQuery({
    queryKey: ["serviceMasterList"],
    queryFn: async () => {
      const response = await getAPICall(URL.serviceMaster, API_HEADER);
      return Array.isArray(response) ? (response as ServiceMasterRow[]) : [];
    },
    staleTime: 10 * 60 * 1000,
  });

  const activeServices = useMemo(
    () =>
      serviceMasterList.filter(
        (s) => String(s.status ?? "ACTIVE").toUpperCase() === "ACTIVE",
      ),
    [serviceMasterList],
  );

  const serviceOptions = useMemo(
    () =>
      activeServices.map((s) => {
        const code = String(s.service_code ?? "").trim();
        const name = String(s.service_name ?? "").trim();
        return {
          value: String(s.id),
          // Include code in label so searchable Dropdown filters by code or name
          label:
            code && name ? `${code} - ${name}` : name || code || String(s.id),
        };
      }),
    [activeServices],
  );

  const selectedService = useMemo(
    () =>
      activeServices.find((s) => String(s.id) === form.values.service_id) ??
      null,
    [activeServices, form.values.service_id],
  );

  const transportMode = selectedService?.transport_mode ?? "";
  const cargoMode = useMemo(
    () =>
      resolveServiceJobCargoMode(
        selectedService?.transport_mode,
        selectedService?.full_groupage,
      ),
    [selectedService?.transport_mode, selectedService?.full_groupage],
  );
  const defaultPpCc = getDefaultPpCcFromService(selectedService?.import_export);
  const isSeaJob = Boolean(transportMode) && !isAirTransportMode(transportMode);
  const documentLabels = getServiceJobDocumentLabels(transportMode);

  // Create only: keep job_date in sync with ETD (export) / ETA (import) until save.
  // Edit/view: leave stored job_date alone when ETD/ETA change.
  useEffect(() => {
    if (mode !== "create" || isServiceLocked) return;
    const next = resolveServiceJobDate(
      selectedService?.import_export,
      form.values.etd,
      form.values.eta,
    );
    const current = form.values.job_date;
    const same =
      (next == null && current == null) ||
      (next != null &&
        current != null &&
        dayjs(next).isSame(dayjs(current), "day"));
    if (!same) {
      form.setFieldValue("job_date", next);
    }
  }, [
    mode,
    isServiceLocked,
    selectedService?.import_export,
    form.values.etd,
    form.values.eta,
    form.values.job_date,
    form,
  ]);

  const portTransportParams = useMemo(
    () => getPortTransportParams(transportMode),
    [transportMode],
  );

  const portsEnabled = Boolean(form.values.service_id);

  const portSelectKey = `${form.values.service_id}-${portTransportParams?.transport_mode ?? "all"}`;

  const handleOriginPortChange = useCallback(
    (code: string, name: string) => {
      form.setFieldValue("origin_code", code);
      form.setFieldValue("origin_name", name);
    },
    [form],
  );

  const handleDestinationPortChange = useCallback(
    (code: string, name: string) => {
      form.setFieldValue("destination_code", code);
      form.setFieldValue("destination_name", name);
    },
    [form],
  );

  const { data: rawSalespersonsData = [] } = useQuery({
    queryKey: ["salespersons", ""],
    queryFn: fetchSalespersons,
    staleTime: 10 * 60 * 1000,
  });

  const salespersonsData = useMemo(() => {
    const response = rawSalespersonsData as SalespersonsResponse;
    if (!response?.data?.length) return [];
    return response.data.map((item) => ({
      value: item.sales_person ? String(item.sales_person) : "",
      label: item.sales_person ?? "",
    }));
  }, [rawSalespersonsData]);

  const populateFromJob = useCallback(
    (job: Record<string, unknown>) => {
      const serviceId = job.service_id != null ? String(job.service_id) : "";
      const svc =
        serviceMasterList.find((s) => String(s.id) === serviceId) ?? null;
      const mode = svc?.transport_mode ?? "";

      const house = Array.isArray(job.housing_details)
        ? (job.housing_details[0] as Record<string, unknown> | undefined)
        : undefined;

      if (house?.id != null) {
        setHouseMeta({
          id: Number(house.id),
          shipment_id: house.shipment_id
            ? String(house.shipment_id)
            : house.shipment_no
              ? String(house.shipment_no)
              : undefined,
          status: house.status != null ? String(house.status) : null,
        });
      }

      form.setValues({
        service_id: serviceId,
        pp_cc: resolveFreightPpCc(
          job.pp_cc,
          job.freight,
          house?.pp_cc,
          house?.freight,
        ),
        // Destination Agent is master-level (Ocean Export pattern)
        origin_agent: String(
          job.agent_code ??
            job.origin_agent_code ??
            job.origin_agent ??
            job.agent ??
            "",
        ),
        agent_name: String(job.agent_name ?? job.origin_agent_name ?? ""),
        agent_address: resolveJobAgentAddress(job, [house]),
        origin_code: String(job.origin_code ?? house?.origin_code ?? ""),
        origin_name: String(job.origin_name ?? house?.origin_name ?? ""),
        destination_code: String(
          job.destination_code ?? house?.destination_code ?? "",
        ),
        destination_name: String(
          job.destination_name ?? house?.destination_name ?? "",
        ),
        routed: String(house?.routed ?? ""),
        routed_by: String(house?.routed_by ?? ""),
        hbl_number: readHblNumber(house, job),
        mbl_number: readMblNumber(job, house),
        mbl_date: readMblDate(job, house),
        etd: parseJobDateField(job.etd ?? house?.etd),
        eta: parseJobDateField(job.eta ?? house?.eta),
        // Prefer the stored job_date — it is editable (accounts/admin) and may
        // differ from ETD/ETA. Deriving it here discarded the saved value on
        // every hydration (initial load and the refetch after save), so the UI
        // reverted to the old ETD/ETA-derived date. Fall back to the derived
        // date only when no job_date was ever stored (e.g. quotation prefill).
        job_date:
          parseJobDateField(job.job_date ?? house?.job_date) ??
          resolveServiceJobDate(
            svc?.import_export,
            parseJobDateField(job.etd ?? house?.etd),
            parseJobDateField(job.eta ?? house?.eta),
          ),
      });

      partyDetailsForm.setValues({
        shipper_id: String(
          house?.shipper_id ??
            house?.shipper_code ??
            job.shipper_id ??
            job.shipper_code ??
            "",
        ),
        shipper_name: String(house?.shipper_name ?? job.shipper_name ?? ""),
        shipper_email: String(house?.shipper_email ?? job.shipper_email ?? ""),
        shipper_address_id: String(
          house?.shipper_address_id ?? job.shipper_address_id ?? "",
        ),
        shipper_address: String(
          house?.shipper_address ?? job.shipper_address ?? "",
        ),
        consignee_id: String(
          house?.consignee_id ??
            house?.consignee_code ??
            job.consignee_id ??
            job.consignee_code ??
            "",
        ),
        consignee_name: String(
          house?.consignee_name ?? job.consignee_name ?? "",
        ),
        consignee_email: String(
          house?.consignee_email ?? job.consignee_email ?? "",
        ),
        consignee_address_id: String(
          house?.consignee_address_id ?? job.consignee_address_id ?? "",
        ),
        consignee_address: String(
          house?.consignee_address ?? job.consignee_address ?? "",
        ),
        // Carrier agent is stored on job header (Air/Export pattern); housing may omit it
        carrier_agent_id: String(
          house?.carrier_agent_id ??
            house?.carrier_agent_code ??
            job.carrier_agent_id ??
            job.carrier_agent_code ??
            "",
        ),
        carrier_agent_name: String(
          house?.carrier_agent_name ?? job.carrier_agent_name ?? "",
        ),
        carrier_agent_email: String(
          house?.carrier_agent_email ?? job.carrier_agent_email ?? "",
        ),
        carrier_agent_address_id: String(
          house?.carrier_agent_address_id ?? job.carrier_agent_address_id ?? "",
        ),
        carrier_agent_address: String(
          house?.carrier_agent_address ?? job.carrier_agent_address ?? "",
        ),
        billing_customer_id: String(
          house?.billing_customer_id ?? job.billing_customer_id ?? "",
        ),
        billing_customer_name: String(
          house?.billing_customer_name ?? job.billing_customer_name ?? "",
        ),
        billing_customer_email: String(
          house?.billing_customer_email ?? job.billing_customer_email ?? "",
        ),
        billing_customer_address_id: String(
          house?.billing_customer_address_id ??
            job.billing_customer_address_id ??
            "",
        ),
        billing_customer_address: String(
          house?.billing_customer_address ??
            job.billing_customer_address ??
            "",
        ),
      });
      const shipperSeed = seedSavedPartyAddress(
        String(house?.shipper_address_id ?? job.shipper_address_id ?? ""),
        String(house?.shipper_address ?? job.shipper_address ?? ""),
        String(house?.shipper_email ?? job.shipper_email ?? ""),
      );
      setShipperAddressOptions(shipperSeed.options);
      setShipperAddressSearch(shipperSeed.search);
      setShipperAddressCustom(shipperSeed.custom);
      const consigneeSeed = seedSavedPartyAddress(
        String(house?.consignee_address_id ?? job.consignee_address_id ?? ""),
        String(house?.consignee_address ?? job.consignee_address ?? ""),
        String(house?.consignee_email ?? job.consignee_email ?? ""),
      );
      setConsigneeAddressOptions(consigneeSeed.options);
      setConsigneeAddressSearch(consigneeSeed.search);
      setConsigneeAddressCustom(consigneeSeed.custom);
      const carrierSeed = seedSavedPartyAddress(
        String(
          house?.carrier_agent_address_id ?? job.carrier_agent_address_id ?? "",
        ),
        String(house?.carrier_agent_address ?? job.carrier_agent_address ?? ""),
        String(house?.carrier_agent_email ?? job.carrier_agent_email ?? ""),
      );
      setCarrierAgentAddressOptions(carrierSeed.options);
      setCarrierAgentAddressSearch(carrierSeed.search);
      setCarrierAgentAddressCustom(carrierSeed.custom);
      const billingSeed = seedSavedPartyAddress(
        String(
          house?.billing_customer_address_id ??
            job.billing_customer_address_id ??
            "",
        ),
        String(
          house?.billing_customer_address ??
            job.billing_customer_address ??
            "",
        ),
        String(
          house?.billing_customer_email ?? job.billing_customer_email ?? "",
        ),
      );
      setBillingCustomerAddressOptions(billingSeed.options);
      setBillingCustomerAddressSearch(billingSeed.search);
      setBillingCustomerAddressCustom(billingSeed.custom);

      if (house) {
        const chargeRows = readChargesFromHouse(house, mode).map((c) =>
          mapChargeFromApi(c as Record<string, unknown>),
        );
        if (chargeRows.length > 0) {
          chargesForm.setValues({ charges: chargeRows });
        }
      }

      const mappedContainers = mapContainersFromApi(job.container_details);
      const mappedCargo = mapCargoDetailsFromApi(
        house?.cargo_details,
        mappedContainers,
      );
      const jobCargoMode = resolveServiceJobCargoMode(
        svc?.transport_mode,
        svc?.full_groupage,
      );
      if (isSeaServiceJobCargoMode(jobCargoMode)) {
        const aligned = alignContainerAndCargoRows(
          mappedContainers,
          mappedCargo,
        );
        setContainers(aligned.containers);
        setCargoDetails(aligned.cargoDetails);
      } else {
        setContainers([{ ...EMPTY_SERVICE_JOB_CONTAINER }]);
        setCargoDetails(
          mappedCargo.length > 0
            ? mappedCargo
            : [{ ...EMPTY_SERVICE_JOB_CARGO }],
        );
      }
      setCommodityDescription(
        String(house?.commodity_description ?? job.commodity_description ?? ""),
      );
      setMarksNo(String(house?.marks_no ?? job.marks_no ?? ""));
      jobDocuments.initFromJobData(job);
    },
    [
      serviceMasterList,
      chargesForm,
      form,
      partyDetailsForm,
      jobDocuments.initFromJobData,
    ],
  );

  useEffect(() => {
    const navState = location.state as {
      document_ids?: number[];
      document_display_list?: unknown[];
      document_modal_rows?: unknown[];
    } | null;
    if (
      navState?.document_ids != null ||
      navState?.document_display_list != null ||
      navState?.document_modal_rows != null
    ) {
      jobDocuments.restoreFromNavigationState(navState);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    location.state?.document_ids,
    location.state?.document_display_list,
    location.state?.document_modal_rows,
  ]);

  useEffect(() => {
    if (!isEditMode || serviceMasterList.length === 0 || !routeId) {
      return;
    }

    const hydrationKey = `${routeId}:${location.key}`;
    if (lastHydrationKeyRef.current === hydrationKey) {
      return;
    }

    const stateJob = stateJobFromNav;
    const hasMatchingStateJob =
      stateJob?.id != null && String(stateJob.id) === String(routeId);

    if (!forceApiFetchRef.current && hasMatchingStateJob) {
      populateFromJob(stateJob);
      setResolvedJob(stateJob);
      lastHydrationKeyRef.current = hydrationKey;
      setIsLoadingJob(false);
      return;
    }

    forceApiFetchRef.current = false;
    let cancelled = false;

    const load = async () => {
      setIsLoadingJob(true);
      try {
        const response = await getAPICall(
          `${URL.jobCreate}${routeId}/`,
          API_HEADER,
        );
        const job =
          response && typeof response === "object"
            ? (response as Record<string, unknown>)
            : null;
        if (!job) throw new Error("Job not found");
        if (!cancelled) {
          populateFromJob(job);
          setResolvedJob(job);
          lastHydrationKeyRef.current = hydrationKey;
        }
      } catch (err) {
        ToastNotification({
          type: "error",
          message:
            err instanceof Error ? err.message : "Failed to load service job",
        });
      } finally {
        if (!cancelled) setIsLoadingJob(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    isEditMode,
    routeId,
    location.key,
    stateJobFromNav?.id,
    populateFromJob,
    serviceMasterList.length,
  ]);

  // Prefill create form from gained quotation (OTHERS non-CHA services).
  useEffect(() => {
    if (isEditMode || mode !== "create" || serviceMasterList.length === 0) {
      return;
    }

    const prefill = (
      location.state as { quotationPrefill?: Record<string, unknown> } | null
    )?.quotationPrefill;
    if (!prefill || typeof prefill !== "object") return;

    const prefillKey = `quotation:${location.key}`;
    if (lastQuotationPrefillKeyRef.current === prefillKey) return;
    lastQuotationPrefillKeyRef.current = prefillKey;

    const serviceCode = String(prefill.service_code ?? "").trim();
    const resolvedService =
      (serviceCode
        ? serviceMasterList.find(
            (s) => String(s.service_code ?? "").trim() === serviceCode,
          )
        : null) ??
      (prefill.service_id
        ? serviceMasterList.find(
            (s) => String(s.id) === String(prefill.service_id),
          )
        : null);

    populateFromJob({
      ...prefill,
      service_id:
        resolvedService?.id != null
          ? String(resolvedService.id)
          : String(prefill.service_id ?? ""),
      service_code: serviceCode || String(resolvedService?.service_code ?? ""),
    });
  }, [
    isEditMode,
    mode,
    location.key,
    location.state,
    populateFromJob,
    serviceMasterList,
  ]);

  const serviceJobAuditSource = useMemo(
    () => mergeEditPageAuditSources(jobData),
    [jobData],
  );

  useEffect(() => {
    if (
      form.values.routed === "self" &&
      !form.values.routed_by &&
      user?.full_name
    ) {
      form.setFieldValue("routed_by", user.full_name);
    }
    if (form.values.routed !== "self" && form.values.routed !== "agent") {
      form.setFieldValue("routed_by", "");
    }
  }, [form.values.routed, form.values.routed_by, user?.full_name, form]);

  const buildPayload = () => {
    const mode = transportMode;
    const chargesKey = getHousingChargesPayloadKey(mode);
    const payloadMode = isEditMode ? "edit" : "create";
    const housePartyBlock = {
      shipper_name: partyDetailsForm.values.shipper_name || "",
      shipper_email: partyDetailsForm.values.shipper_email || "",
      shipper_address: partyDetailsForm.values.shipper_address || "",
      consignee_name: partyDetailsForm.values.consignee_name || "",
      consignee_email: partyDetailsForm.values.consignee_email || "",
      consignee_address: partyDetailsForm.values.consignee_address || "",
      carrier_agent_name: partyDetailsForm.values.carrier_agent_name || "",
      carrier_agent_email: partyDetailsForm.values.carrier_agent_email || "",
      carrier_agent_address:
        partyDetailsForm.values.carrier_agent_address || "",
    };

    const billingCustomerIdRaw = String(
      partyDetailsForm.values.billing_customer_id || "",
    ).trim();
    const billingCustomerId = billingCustomerIdRaw
      ? Number(billingCustomerIdRaw)
      : null;
    const houseBillingCustomerBlock = {
      billing_customer_id:
        billingCustomerId != null && !Number.isNaN(billingCustomerId)
          ? billingCustomerId
          : null,
      billing_customer_name:
        partyDetailsForm.values.billing_customer_name || "",
      billing_customer_address:
        partyDetailsForm.values.billing_customer_address || "",
      billing_customer_email:
        partyDetailsForm.values.billing_customer_email || "",
    };

    const cargoDetailsPayload = mapCargoDetailsForPayload(
      cargoDetails,
      containers,
      payloadMode,
      cargoMode,
    );

    const housingDetail: Record<string, unknown> = {
      ...(houseMeta.id != null && { id: houseMeta.id }),
      ...(houseMeta.shipment_id && { shipment_id: houseMeta.shipment_id }),
      pp_cc: form.values.pp_cc || "Collect",
      routed: form.values.routed || null,
      routed_by: form.values.routed_by || null,
      origin_code: form.values.origin_code || null,
      destination_code: form.values.destination_code || null,
      ...housePartyBlock,
      ...houseBillingCustomerBlock,
      hbl_number: form.values.hbl_number || null,
      commodity_description: commodityDescription || null,
      marks_no: marksNo || null,
      cargo_details: cargoDetailsPayload,
      [chargesKey]: mapChargesForPayload(
        chargesForm.values.charges,
        payloadMode,
      ),
    };

    return {
      is_service_job: true,
      service_id: form.values.service_id
        ? Number(form.values.service_id)
        : null,
      pp_cc: form.values.pp_cc || "Collect",
      // Master-level Destination Agent (Ocean Export: agent = customer_code)
      agent: form.values.origin_agent || null,
      agent_name: form.values.agent_name || null,
      agent_address: form.values.agent_address || null,
      origin_code: form.values.origin_code || null,
      destination_code: form.values.destination_code || null,
      etd: formatJobDateForPayload(form.values.etd, mode),
      eta: formatJobDateForPayload(form.values.eta, mode),
      job_date:
        form.values.job_date && dayjs(form.values.job_date).isValid()
          ? dayjs(form.values.job_date).format("YYYY-MM-DD")
          : null,
      // Header-level parties (same as housing) — required for job master sync
      ...housePartyBlock,
      mbl_number: form.values.mbl_number || null,
      mbl_date: formatMasterDocDateForPayload(form.values.mbl_date),
      container_details: mapContainersForPayload(
        containers,
        payloadMode,
        cargoMode,
      ),
      housing_details: [housingDetail],
      ...buildDocumentIdsPayloadField(jobDocuments.document_ids),
    };
  };

  const housingDetailForInvoice = useMemo(() => {
    const chargesKey = getHousingChargesPayloadKey(transportMode);
    return {
      ...(houseMeta.id != null && { id: houseMeta.id }),
      ...(houseMeta.shipment_id && {
        shipment_id: houseMeta.shipment_id,
        shipment_no: houseMeta.shipment_id,
      }),
      routed: form.values.routed,
      routed_by: form.values.routed_by,
      origin_code: form.values.origin_code,
      destination_code: form.values.destination_code,
      shipper_name: partyDetailsForm.values.shipper_name,
      shipper_email: partyDetailsForm.values.shipper_email,
      shipper_address: partyDetailsForm.values.shipper_address,
      consignee_name: partyDetailsForm.values.consignee_name,
      consignee_email: partyDetailsForm.values.consignee_email,
      consignee_address: partyDetailsForm.values.consignee_address,
      carrier_agent_name: partyDetailsForm.values.carrier_agent_name,
      carrier_agent_email: partyDetailsForm.values.carrier_agent_email,
      carrier_agent_address: partyDetailsForm.values.carrier_agent_address,
      billing_customer_id: partyDetailsForm.values.billing_customer_id
        ? Number(partyDetailsForm.values.billing_customer_id)
        : null,
      billing_customer_name: partyDetailsForm.values.billing_customer_name,
      billing_customer_email: partyDetailsForm.values.billing_customer_email,
      billing_customer_address:
        partyDetailsForm.values.billing_customer_address,
      hbl_number: form.values.hbl_number,
      mbl_number: form.values.mbl_number,
      mbl_date: form.values.mbl_date,
      charges: chargesForm.values.charges,
      [chargesKey]: chargesForm.values.charges,
    };
  }, [
    chargesForm.values.charges,
    form.values,
    houseMeta,
    partyDetailsForm.values,
    transportMode,
  ]);

  const editPath = routeId
    ? isReadOnly
      ? `/service-job/view/${routeId}`
      : `/service-job/edit/${routeId}`
    : "/service-job";

  const maxTabIndex = useMemo(() => {
    if (isEditMode && jobData?.id != null) return ACCOUNTS_TAB;
    return CHARGES_TAB;
  }, [isEditMode, jobData?.id]);

  const handleNextTab = useCallback(() => {
    setActiveTab((current) => (current < maxTabIndex ? current + 1 : current));
  }, [maxTabIndex]);

  const handlePrevTab = useCallback(() => {
    setActiveTab((current) =>
      current > JOB_DETAILS_TAB ? current - 1 : current,
    );
  }, []);

  const handleCreateInvoice = useCallback(() => {
    const collectCharges = (
      (housingDetailForInvoice.charges as Array<{ pp_cc?: string }>) ?? []
    ).filter((c) => String(c.pp_cc ?? "").trim() === "Collect");
    navigate("/service-job/invoice", {
      state: {
        serviceType: getInvoiceServiceType(transportMode),
        hawbDetails: [{ ...housingDetailForInvoice, charges: collectCharges }],
        housingDetails: [
          { ...housingDetailForInvoice, charges: collectCharges },
        ],
        is_agent: false,
        billToFrom: "consignee",
        fromJobLevel: true,
        returnTo: editPath,
        returnToState: { job: jobData },
        ...(jobData && { job: jobData }),
      },
    });
  }, [editPath, housingDetailForInvoice, jobData, navigate, transportMode]);

  const handleCreateCreditNote = useCallback(() => {
    const collectCharges = (
      (housingDetailForInvoice.charges as Array<{ pp_cc?: string }>) ?? []
    ).filter((c) => String(c.pp_cc ?? "").trim() === "Collect");
    navigate("/service-job/credit-note", {
      state: {
        serviceType: getInvoiceServiceType(transportMode),
        hawbDetails: [{ ...housingDetailForInvoice, charges: collectCharges }],
        housingDetails: [
          { ...housingDetailForInvoice, charges: collectCharges },
        ],
        is_agent: false,
        billToFrom: "consignee",
        fromJobLevel: true,
        returnTo: editPath,
        returnToState: { job: jobData },
        ...(jobData && { job: jobData }),
      },
    });
  }, [editPath, housingDetailForInvoice, jobData, navigate, transportMode]);

  const handleCreateAgentInvoice = useCallback(() => {
    const agentCode = String(form.values.origin_agent ?? "").trim();
    const agentName = String(form.values.agent_name ?? "").trim();
    const agentAddress = String(form.values.agent_address ?? "").trim();

    const houseForInvoice: Record<string, unknown> = {
      ...housingDetailForInvoice,
      ...(agentCode
        ? {
            origin_agent: agentCode,
            agent_code: agentCode,
          }
        : {}),
      ...(agentName ? { agent_name: agentName } : {}),
      ...(agentAddress ? { agent_address: agentAddress } : {}),
    };

    const allCollectCharges = collectAgentChargesFromHousings([
      houseForInvoice,
    ]);
    const housingDetailsForInvoice = [
      {
        ...houseForInvoice,
        charges: allCollectCharges,
      },
    ];

    const jobForInvoice: Record<string, unknown> = {
      ...(jobData ?? {}),
      ...(agentCode
        ? {
            agent: agentCode,
            agent_code: agentCode,
            origin_agent: agentCode,
          }
        : {}),
      ...(agentName ? { agent_name: agentName } : {}),
      ...(agentAddress ? { agent_address: agentAddress } : {}),
    };

    navigate("/service-job/invoice", {
      state: {
        serviceType: getInvoiceServiceType(transportMode),
        hawbDetails: housingDetailsForInvoice,
        housingDetails: housingDetailsForInvoice,
        is_agent: true,
        fromJobLevel: true,
        returnTo: editPath,
        returnToState: { job: jobData },
        job: jobForInvoice,
      },
    });
  }, [
    editPath,
    form.values.agent_address,
    form.values.agent_name,
    form.values.origin_agent,
    housingDetailForInvoice,
    jobData,
    navigate,
    transportMode,
  ]);

  const handleCreateSupplierInvoice = useCallback(
    (rcm = false) => {
      const toStr = (v: unknown) => String(v ?? "").trim();
      const jobId = toStr(jobData?.job_id ?? jobData?.id);
      if (!jobId) {
        ToastNotification({
          type: "error",
          message: "Job ID not found for Supplier Invoice prefill.",
        });
        return;
      }

      const charges = (chargesForm.values.charges ?? [])
        .map((e) => ({
          shipment_no: jobId,
          charge_id: resolveHouseChargeMasterId(e.charge_id, e.id),
          charge_name: e.charge_name ?? "",
          currency_id: e.currency_id || null,
          roe: e.roe ?? null,
          amount: resolveSupplierInvoiceHouseCostAmount({
            total_cost: e.total_cost,
            unit_cost: e.cost_per_unit,
            no_of_unit: e.no_of_unit,
          }),
          supplier_code: toStr(e.supplier_code),
          supplier_name: toStr(e.supplier_name),
        }))
        .filter(
          (c) =>
            toStr(c.shipment_no) &&
            c.charge_id != null &&
            c.amount != null &&
            String(c.amount).trim() !== "" &&
            (toStr(c.supplier_code) || toStr(c.supplier_name)),
        );

      if (charges.length === 0) {
        ToastNotification({
          type: "error",
          message:
            "Please select a supplier on the charge(s) to proceed with creating a Supplier Invoice.",
        });
        return;
      }

      navigate(
        rcm ? "/supplier-invoice-rcm/create" : "/supplier-invoice/create",
        {
          state: {
            prefillSupplierInvoiceFromJob: {
              source: "service-job",
              job_id: jobId,
              charges,
            },
          },
        },
      );
    },
    [chargesForm.values.charges, jobData, navigate],
  );

  const handleCreatePrq = useCallback(() => {
    const charges = (chargesForm.values.charges ?? []).map((e) => ({
      ...e,
      currency_code: e.currency,
      cost_per_unit: e.cost_per_unit,
    }));
    const prefill = buildMasterJobCreatePrqPrefill(
      charges,
      jobData?.job_id ?? jobData?.id,
    );
    if (!prefill.ok) {
      ToastNotification({
        type: "error",
        message: prefill.message,
      });
      return;
    }

    navigate("/payment-request/create", {
      state: {
        serviceType: getInvoiceServiceType(transportMode),
        chargesFromEstimates: prefill.chargesFromEstimates,
        supplier: prefill.supplier,
        job_reference_1: prefill.jobId,
        ...(jobData && { job: jobData }),
      },
    });
  }, [chargesForm.values.charges, jobData, navigate, transportMode]);

  const handleCloseCostSheetPreview = useCallback(() => {
    setCostSheetPreviewOpen(false);
    setCostSheetLoading(false);
    if (costSheetPdfUrl) {
      window.URL.revokeObjectURL(costSheetPdfUrl);
    }
    setCostSheetPdfUrl(null);
  }, [costSheetPdfUrl]);

  const handleDownloadCostSheetPdf = useCallback(() => {
    if (!costSheetPdfUrl) return;
    const jobId =
      String(jobData?.job_id ?? jobData?.id ?? "job").trim() || "job";
    const link = document.createElement("a");
    link.href = costSheetPdfUrl;
    link.download = `job-cost-sheet-${jobId}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [costSheetPdfUrl, jobData?.job_id, jobData?.id]);

  const handleJobCostSheet = useCallback(async () => {
    const jobId = String(jobData?.job_id ?? "").trim();
    if (!jobId) {
      ToastNotification({
        type: "error",
        message: "Job ID is required to generate Job Cost Sheet.",
      });
      return;
    }

    setCostSheetPreviewOpen(true);
    setCostSheetLoading(true);
    if (costSheetPdfUrl) {
      window.URL.revokeObjectURL(costSheetPdfUrl);
      setCostSheetPdfUrl(null);
    }

    try {
      const response = await apiCallProtected.post(
        `${URL.jobLedger}`,
        {
          filters: {
            job_id: jobId,
            type: "pdf",
          },
        },
        { ...API_HEADER, responseType: "blob" },
      );

      const blob =
        response instanceof Blob
          ? response
          : (response as { data?: Blob })?.data instanceof Blob
            ? (response as { data: Blob }).data
            : null;

      if (!blob || blob.size === 0) {
        throw new Error("Empty PDF response from server");
      }

      const head = await blob.slice(0, 256).text();
      const headTrim = head.trimStart();
      if (headTrim.startsWith("{") || headTrim.startsWith("[")) {
        let message = "Failed to generate Job Cost Sheet PDF";
        try {
          const parsed = JSON.parse(await blob.text()) as {
            detail?: string;
            message?: string;
            error?: string;
          };
          message = parsed.detail || parsed.message || parsed.error || message;
        } catch {
          /* keep default */
        }
        throw new Error(message);
      }

      setCostSheetPdfUrl(window.URL.createObjectURL(blob));
    } catch (error: unknown) {
      console.error("Job Cost Sheet PDF error:", error);
      ToastNotification({
        type: "error",
        message:
          (error as { message?: string })?.message ||
          "Failed to generate Job Cost Sheet PDF",
      });
      setCostSheetPreviewOpen(false);
      setCostSheetPdfUrl(null);
    } finally {
      setCostSheetLoading(false);
    }
  }, [costSheetPdfUrl, jobData?.job_id]);

  useEffect(() => {
    return () => {
      if (costSheetPdfUrl) {
        window.URL.revokeObjectURL(costSheetPdfUrl);
      }
    };
  }, [costSheetPdfUrl]);

  const handleOpenJobLedger = useCallback(() => {
    const jobId = String(jobData?.job_id ?? "").trim();
    if (!jobId) {
      ToastNotification({
        type: "error",
        message: "Job ID is required to open Job Ledger.",
      });
      return;
    }
    navigate("/job-ledger", {
      state: {
        jobId,
        service_name: selectedService?.service_name || "Service Job",
        jobReturnTo: location.pathname,
        jobReturnToState: location.state,
      },
    });
  }, [
    jobData?.job_id,
    location.pathname,
    location.state,
    navigate,
    selectedService?.service_name,
  ]);

  const handleSubmit = async () => {
    const validation = form.validate();
    if (validation.hasErrors) {
      return;
    }
    if (!partyDetailsForm.values.billing_customer_name?.trim()) {
      partyDetailsForm.setFieldError(
        "billing_customer_name",
        "Billing Customer Name is required",
      );
      setActiveTab(PARTY_DETAILS_TAB);
      ToastNotification({
        type: "error",
        message: "Billing Customer Name is required",
      });
      return;
    }
    // Haz = Yes → UN No / Class / PKG Group are mandatory (job pages parity).
    // Skipped when read-only (closed jobs use Update only for documents and
    // their cargo cannot be edited to fill legacy gaps).
    const missingHazFields = isReadOnly
      ? []
      : getServiceJobMissingHazFields(cargoDetails);
    if (missingHazFields.length > 0) {
      setShowHazFieldErrors(true);
      setActiveTab(CARGO_DETAILS_TAB);
      ToastNotification({
        type: "error",
        message: `Please fill the required haz fields: ${missingHazFields.join(", ")}`,
      });
      return;
    }
    setShowHazFieldErrors(false);
    setIsSubmitting(true);
    try {
      const payload = buildPayload();
      let saveResponse: unknown;
      if (isEditMode && jobData?.id) {
        saveResponse = await putAPICall(
          URL.jobCreate,
          { ...payload, id: jobData.id },
          API_HEADER,
        );
      } else {
        saveResponse = await postAPICall(URL.jobCreate, payload, API_HEADER);
      }
      const { message, job: savedJob } = parseJobSaveResponse(
        saveResponse,
        `Service job ${isEditMode ? "updated" : "created"} successfully`,
      );
      ToastNotification({ type: "success", message });

      const savedId = resolveSavedJobId(savedJob, jobData?.id);
      if (savedId) {
        navigate(`/service-job/edit/${savedId}`, {
          replace: true,
          state: {
            job: { ...(jobData ?? {}), ...(savedJob ?? {}), id: savedId },
          },
        });
      }
    } catch (err) {
      ToastNotification({
        type: "error",
        message:
          err instanceof Error ? err.message : "Failed to save service job",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingJob) {
    return (
      <Center style={{ minHeight: "60vh" }}>
        <Loader color="#105476" size="lg" />
      </Center>
    );
  }

  return (
    <Box
      p="md"
      mx="auto"
      style={{ display: "flex", flexDirection: "column", height: "100%" }}
    >
      <Group justify="space-between" align="center" mb="md">
        <Group gap="md">
          <EditPageHeadingRow
            visible={isEditMode && Boolean(jobData)}
            auditSource={serviceJobAuditSource}
            animateKey={(jobData as { id?: number })?.id}
          >
            <Text size="xl" fw={600} c="#105476">
              {isViewOnly
                ? "View Service Job"
                : isEditMode
                  ? "Edit Service Job"
                  : "Create Service Job"}
            </Text>
          </EditPageHeadingRow>
          {String(jobData?.job_id ?? "").trim() !== "" && (
            <Badge color="#105476" radius="md" size="md">
              {`Job ID: ${formatDisplayJobId(
                jobData?.job_id as string | number | null | undefined,
                jobData?.service_code as string | null | undefined,
              )}`}
            </Badge>
          )}
          {String(jobData?.job_id ?? "").trim() !== "" && (
            <ERPListJobStatusPill
              status={(jobData as { status?: string | null } | null)?.status}
            />
          )}
          {houseMeta.shipment_id ? (
            <Badge color="#105476" size="md" variant="light">
              Shipment ID: {houseMeta.shipment_id}
            </Badge>
          ) : null}
          {houseMeta.status ? (
            <JobProfitStatusPill status={houseMeta.status} />
          ) : null}
        </Group>
        {!isReadOnly ? (
          <Group gap="sm">
            {isEditMode && String(jobData?.job_id ?? "").trim() !== "" && (
              <Menu shadow="md" width={240} position="bottom-end">
                <Menu.Target>
                  <ActionIcon
                    variant="subtle"
                    color="#105476"
                    size="lg"
                    aria-label="Service job actions"
                    styles={{
                      root: {
                        fontFamily: "Inter",
                        fontSize: "13px",
                        border: "1px solid #E9ECEF",
                        borderRadius: "8px",
                        "&:hover": {
                          backgroundColor: "#F8F9FA",
                        },
                      },
                    }}
                  >
                    <IconDotsVertical size={18} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown
                  styles={{
                    dropdown: {
                      border: "1px solid #E9ECEF",
                      borderRadius: "8px",
                      padding: "8px",
                      boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
                    },
                  }}
                >
                  <Menu.Item
                    leftSection={
                      <Box
                        style={{
                          backgroundColor: "#E7F5FF",
                          borderRadius: "6px",
                          padding: "6px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <IconFileInvoice size={16} color="#105476" />
                      </Box>
                    }
                    styles={{
                      item: {
                        fontFamily: "Inter",
                        fontSize: "13px",
                        fontWeight: 500,
                        borderRadius: "6px",
                        padding: "10px 12px",
                        marginBottom: "4px",
                        "&:hover": {
                          backgroundColor: "#F8F9FA",
                        },
                      },
                      itemLabel: {
                        fontFamily: "Inter",
                        fontSize: "13px",
                        fontWeight: 500,
                        color: "#424242",
                      },
                    }}
                    onClick={handleOpenJobLedger}
                  >
                    Job Ledger
                  </Menu.Item>
                  <Menu.Item
                    leftSection={
                      <Box
                        style={{
                          backgroundColor: "#E7F5FF",
                          borderRadius: "6px",
                          padding: "6px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <IconFileAnalytics size={16} color="#105476" />
                      </Box>
                    }
                    styles={{
                      item: {
                        fontFamily: "Inter",
                        fontSize: "13px",
                        fontWeight: 500,
                        borderRadius: "6px",
                        padding: "10px 12px",
                        marginBottom: "4px",
                        "&:hover": {
                          backgroundColor: "#F8F9FA",
                        },
                      },
                      itemLabel: {
                        fontFamily: "Inter",
                        fontSize: "13px",
                        fontWeight: 500,
                        color: "#424242",
                      },
                    }}
                    onClick={() => void handleJobCostSheet()}
                    disabled={costSheetLoading}
                  >
                    Job Cost Sheet
                  </Menu.Item>
                  {(jobData as { id?: number } | null)?.id != null && (
                    <Menu.Item
                      leftSection={
                        <Box
                          style={{
                            backgroundColor: "#E7F5FF",
                            borderRadius: "6px",
                            padding: "6px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <IconFileInvoice size={16} color="#105476" />
                        </Box>
                      }
                      styles={{
                        item: {
                          fontFamily: "Inter",
                          fontSize: "13px",
                          fontWeight: 500,
                          borderRadius: "6px",
                          padding: "10px 12px",
                          marginBottom: "4px",
                          "&:hover": {
                            backgroundColor: "#F8F9FA",
                          },
                        },
                        itemLabel: {
                          fontFamily: "Inter",
                          fontSize: "13px",
                          fontWeight: 500,
                          color: "#424242",
                        },
                      }}
                      onClick={handleCreateAgentInvoice}
                    >
                      Create Agent Invoice
                    </Menu.Item>
                  )}
                  <SendForVerificationMenuItem
                    jobId={(jobData as { id?: number } | null)?.id}
                    getShipmentIds={() => [houseMeta.shipment_id]}
                    getStatuses={() => [houseMeta.status]}
                    onSuccess={() => {
                      setHouseMeta((prev) => ({
                        ...prev,
                        status: "sent_to_accounts",
                      }));
                    }}
                  />
                </Menu.Dropdown>
              </Menu>
            )}
            <Button
              color="#105476"
              leftSection={<IconCheck size={18} />}
              loading={isSubmitting}
              onClick={handleSubmit}
            >
              {isEditMode ? "Update" : "Create"}
            </Button>
          </Group>
        ) : (
          <Group gap="sm">
            <ClosedJobMasterLedgerMenu
              jobId={jobData?.job_id as string | number | null | undefined}
              serviceName="Service Job"
              returnTo={location.pathname}
              returnToState={location.state}
            />
            {isClosedJob && (
              <Button
                color="#105476"
                leftSection={<IconCheck size={18} />}
                loading={isSubmitting}
                onClick={handleSubmit}
              >
                Update
              </Button>
            )}
          </Group>
        )}
      </Group>

      <Tabs
        value={String(activeTab)}
        onChange={(v) => v != null && setActiveTab(Number(v))}
        color="#105476"
        style={{ flex: 1, paddingBottom: 20 }}
        {...getJobFormReadOnlyTabProps(isReadOnly)}
      >
        <Tabs.List
          mb="md"
          style={{
            display: "flex",
            gap: "8px",
            flexWrap: "wrap",
            borderBottom: "none",
          }}
        >
          <Tabs.Tab
            value={String(JOB_DETAILS_TAB)}
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom:
                activeTab === JOB_DETAILS_TAB ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: activeTab === JOB_DETAILS_TAB ? 600 : 400,
            }}
          >
            Job Details
          </Tabs.Tab>
          <Tabs.Tab
            value={String(PARTY_DETAILS_TAB)}
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom:
                activeTab === PARTY_DETAILS_TAB ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: activeTab === PARTY_DETAILS_TAB ? 600 : 400,
            }}
          >
            Party Details
          </Tabs.Tab>
          <Tabs.Tab
            value={String(CARGO_DETAILS_TAB)}
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom:
                activeTab === CARGO_DETAILS_TAB ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: activeTab === CARGO_DETAILS_TAB ? 600 : 400,
            }}
          >
            Cargo Details
          </Tabs.Tab>
          <Tabs.Tab
            value={String(CHARGES_TAB)}
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom:
                activeTab === CHARGES_TAB ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: activeTab === CHARGES_TAB ? 600 : 400,
            }}
          >
            Charges
          </Tabs.Tab>
          {isEditMode && jobData?.id != null && (
            <Tabs.Tab
              value={String(ACCOUNTS_TAB)}
              style={{
                textAlign: "center",
                padding: "12px",
                backgroundColor: "transparent",
                borderBottom:
                  activeTab === ACCOUNTS_TAB ? "3px solid #105476" : "none",
                color: "#105476",
                fontSize: 16,
                fontWeight: activeTab === ACCOUNTS_TAB ? 600 : 400,
              }}
            >
              Accounts
            </Tabs.Tab>
          )}
        </Tabs.List>

        <Tabs.Panel value={String(JOB_DETAILS_TAB)}>
          <Box mt="md">
            <Grid>
              <Grid.Col span={4}>
                <Dropdown
                  label="Service"
                  placeholder="Type service code or name"
                  searchable
                  dropdownZIndex={1000}
                  disabled={isReadOnly || isServiceLocked}
                  data={serviceOptions}
                  value={form.values.service_id || null}
                  onChange={(value) => {
                    if (isServiceLocked) return;
                    form.setFieldValue("service_id", value || "");
                    form.setFieldValue("origin_code", "");
                    form.setFieldValue("origin_name", "");
                    form.setFieldValue("destination_code", "");
                    form.setFieldValue("destination_name", "");
                    resetCargoState();
                    const svc =
                      activeServices.find(
                        (s) => String(s.id) === (value || ""),
                      ) ?? null;
                    const nextPpCc = getDefaultPpCcFromService(
                      svc?.import_export,
                    );
                    // Only retarget blank charge rows so user-edited values stay intact
                    const nextCharges = chargesForm.values.charges.map((c) => {
                      const isBlankRow =
                        !c.charge_id &&
                        !String(c.charge_name ?? "").trim() &&
                        !String(c.supplier_code ?? "").trim();
                      return isBlankRow ? { ...c, pp_cc: nextPpCc } : c;
                    });
                    chargesForm.setValues({ charges: nextCharges });
                  }}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <SearchableSelect
                  label="Agent"
                  placeholder="Type agent name"
                  apiEndpoint={URL.agent}
                  searchFields={["customer_name", "customer_code"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.customer_code),
                    label: String(item.customer_name),
                  })}
                  value={form.values.origin_agent || null}
                  displayValue={form.values.agent_name || undefined}
                  disabled={isReadOnly}
                  dropdownZIndex={1000}
                  returnOriginalData
                  minSearchLength={2}
                  onChange={(value, selectedData, originalData) => {
                    form.setFieldValue("origin_agent", value || "");
                    form.setFieldValue(
                      "agent_name",
                      selectedData?.label || "",
                    );
                    if (
                      value &&
                      originalData &&
                      (originalData as Record<string, unknown>).addresses_data
                    ) {
                      const addressesData = (
                        originalData as Record<string, unknown>
                      ).addresses_data as Array<{
                        id: number;
                        address: string;
                      }>;
                      if (
                        addressesData?.length > 0 &&
                        addressesData[0].address
                      ) {
                        form.setFieldValue(
                          "agent_address",
                          addressesData[0].address,
                        );
                      } else {
                        form.setFieldValue("agent_address", "");
                      }
                    } else {
                      form.setFieldValue("agent_address", "");
                    }
                  }}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <ServiceJobPortField
                  label="Origin"
                  portCode={form.values.origin_code}
                  portName={form.values.origin_name}
                  disabled={isReadOnly || !portsEnabled}
                  portKey={`origin-${portSelectKey}`}
                  additionalParams={portTransportParams}
                  onPortChange={handleOriginPortChange}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <ServiceJobPortField
                  label="Destination"
                  portCode={form.values.destination_code}
                  portName={form.values.destination_name}
                  disabled={isReadOnly || !portsEnabled}
                  portKey={`destination-${portSelectKey}`}
                  additionalParams={portTransportParams}
                  onPortChange={handleDestinationPortChange}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <Dropdown
                  label="Freight"
                  placeholder="Select Freight"
                  searchable
                  dropdownZIndex={1000}
                  disabled={isReadOnly}
                  data={[
                    { value: "Prepaid", label: "Prepaid" },
                    { value: "Collect", label: "Collect" },
                  ]}
                  value={form.values.pp_cc || null}
                  onChange={(value) => {
                    form.setFieldValue("pp_cc", value || "Collect");
                  }}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <Dropdown
                  label="Routed"
                  placeholder="Select routed"
                  searchable
                  dropdownZIndex={1000}
                  disabled={isReadOnly}
                  data={[
                    { value: "self", label: "Self" },
                    { value: "agent", label: "Agent" },
                  ]}
                  value={form.values.routed || null}
                  onChange={(value) =>
                    form.setFieldValue("routed", value || "")
                  }
                />
              </Grid.Col>

              <Grid.Col span={4}>
                {form.values.routed === "self" ? (
                  salespersonsData.length > 0 ? (
                    <Dropdown
                      label="Routed By"
                      placeholder="Select salesperson"
                      searchable
                      dropdownZIndex={1000}
                      disabled={isReadOnly}
                      data={salespersonsData}
                      value={form.values.routed_by || null}
                      onChange={(value) =>
                        form.setFieldValue("routed_by", value || "")
                      }
                    />
                  ) : (
                    <FormTextInput
                      label="Routed By"
                      placeholder="Enter routed by"
                      readOnly={isReadOnly}
                      {...form.getInputProps("routed_by")}
                    />
                  )
                ) : form.values.routed === "agent" ? (
                  <SearchableSelect
                    label="Routed By"
                    placeholder="Type agent name"
                    apiEndpoint={URL.agent}
                    searchFields={["customer_name", "customer_code"]}
                    displayFormat={AGENT_DISPLAY_FORMAT}
                    value={form.values.routed_by || null}
                    displayValue={form.values.routed_by || undefined}
                    disabled={isReadOnly}
                    dropdownZIndex={1000}
                    onChange={(value) =>
                      form.setFieldValue("routed_by", value || "")
                    }
                    minSearchLength={2}
                  />
                ) : (
                  <FormTextInput
                    label="Routed By"
                    placeholder="Enter routed by"
                    readOnly={isReadOnly}
                    {...form.getInputProps("routed_by")}
                  />
                )}
              </Grid.Col>

              <Grid.Col span={4}>
                <FormTextInput
                  format="capital"
                  label={documentLabels.houseNo}
                  placeholder={`Enter ${documentLabels.houseNo}`}
                  readOnly={isReadOnly}
                  {...form.getInputProps("hbl_number")}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <FormTextInput
                  format="capital"
                  label={documentLabels.masterNo}
                  placeholder={`Enter ${documentLabels.masterNo}`}
                  readOnly={isReadOnly}
                  {...form.getInputProps("mbl_number")}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <SingleDateInput
                  label={documentLabels.masterDate}
                  placeholder="YYYY-MM-DD"
                  value={form.values.mbl_date}
                  onChange={(value: Date | null) => {
                    form.setFieldValue("mbl_date", value);
                  }}
                  error={form.errors.mbl_date as string | undefined}
                  size="sm"
                  disabled={isReadOnly}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                {isSeaJob ? (
                  <SingleDateInput
                    label="ETD"
                    placeholder="YYYY-MM-DD"
                    value={form.values.etd}
                    onChange={(value: Date | null) => {
                      form.setFieldValue("etd", value);
                    }}
                    error={form.errors.etd as string | undefined}
                    size="sm"
                    disabled={isReadOnly}
                  />
                ) : (
                  <DateTimeInput
                    label="ETD"
                    placeholder="YYYY-MM-DD"
                    value={form.values.etd}
                    onChange={(value: Date | null) => {
                      form.setFieldValue("etd", value);
                    }}
                    error={form.errors.etd as string | undefined}
                    size="sm"
                    disabled={isReadOnly}
                  />
                )}
              </Grid.Col>

              <Grid.Col span={4}>
                {isSeaJob ? (
                  <SingleDateInput
                    label="ETA"
                    placeholder="YYYY-MM-DD"
                    value={form.values.eta}
                    onChange={(value: Date | null) => {
                      form.setFieldValue("eta", value);
                    }}
                    error={form.errors.eta as string | undefined}
                    size="sm"
                    disabled={isReadOnly}
                  />
                ) : (
                  <DateTimeInput
                    label="ETA"
                    placeholder="YYYY-MM-DD"
                    value={form.values.eta}
                    onChange={(value: Date | null) => {
                      form.setFieldValue("eta", value);
                    }}
                    error={form.errors.eta as string | undefined}
                    size="sm"
                    disabled={isReadOnly}
                  />
                )}
              </Grid.Col>

              <Grid.Col span={4}>
                <SingleDateInput
                  label="Job Date"
                  withAsterisk
                  placeholder="YYYY-MM-DD"
                  readOnly={!canEditJobDateField}
                  value={form.values.job_date}
                  onChange={(value: Date | null) => {
                    if (!canEditJobDateField) return;
                    form.setFieldValue("job_date", value);
                  }}
                  error={form.errors.job_date as string | undefined}
                  size="sm"
                />
              </Grid.Col>
            </Grid>
          </Box>
        </Tabs.Panel>

        <Tabs.Panel value={String(PARTY_DETAILS_TAB)}>
          <Box mt="md">
            <JobMasterPartyDetailsPanel
              idPrefix="service-job-party"
              disabled={isReadOnly}
              showBillingCustomer
              partyDetailsForm={partyDetailsForm}
              shipperAddressOptions={shipperAddressOptions}
              setShipperAddressOptions={setShipperAddressOptions}
              consigneeAddressOptions={consigneeAddressOptions}
              setConsigneeAddressOptions={setConsigneeAddressOptions}
              carrierAgentAddressOptions={carrierAgentAddressOptions}
              setCarrierAgentAddressOptions={setCarrierAgentAddressOptions}
              billingCustomerAddressOptions={billingCustomerAddressOptions}
              setBillingCustomerAddressOptions={
                setBillingCustomerAddressOptions
              }
              shipperAddressSearch={shipperAddressSearch}
              setShipperAddressSearch={setShipperAddressSearch}
              consigneeAddressSearch={consigneeAddressSearch}
              setConsigneeAddressSearch={setConsigneeAddressSearch}
              carrierAgentAddressSearch={carrierAgentAddressSearch}
              setCarrierAgentAddressSearch={setCarrierAgentAddressSearch}
              billingCustomerAddressSearch={billingCustomerAddressSearch}
              setBillingCustomerAddressSearch={
                setBillingCustomerAddressSearch
              }
              shipperAddressCustom={shipperAddressCustom}
              setShipperAddressCustom={setShipperAddressCustom}
              consigneeAddressCustom={consigneeAddressCustom}
              setConsigneeAddressCustom={setConsigneeAddressCustom}
              carrierAgentAddressCustom={carrierAgentAddressCustom}
              setCarrierAgentAddressCustom={setCarrierAgentAddressCustom}
              billingCustomerAddressCustom={billingCustomerAddressCustom}
              setBillingCustomerAddressCustom={
                setBillingCustomerAddressCustom
              }
            />
          </Box>
        </Tabs.Panel>

        <Tabs.Panel value={String(CARGO_DETAILS_TAB)}>
          <ServiceJobCargoDetailsSection
            cargoMode={cargoMode}
            readOnly={isReadOnly}
            containers={containers}
            onContainersChange={setContainers}
            cargoDetails={cargoDetails}
            onCargoDetailsChange={setCargoDetails}
            commodityDescription={commodityDescription}
            onCommodityDescriptionChange={setCommodityDescription}
            marksNo={marksNo}
            onMarksNoChange={setMarksNo}
            showHazErrors={showHazFieldErrors}
          />
        </Tabs.Panel>

        <Tabs.Panel value={String(CHARGES_TAB)}>
          <ServiceJobChargesSection
            form={chargesForm}
            transportMode={transportMode}
            defaultPpCc={defaultPpCc}
            readOnly={isReadOnly}
            showCreateInvoice={isEditMode && jobData?.id != null && !isReadOnly}
            onCreateInvoice={handleCreateInvoice}
            showCreateCreditNote={
              isEditMode && jobData?.id != null && !isReadOnly
            }
            onCreateCreditNote={handleCreateCreditNote}
            showCreateSupplierInvoice={
              isEditMode && jobData?.id != null && !isReadOnly
            }
            onCreateSupplierInvoice={() => handleCreateSupplierInvoice(false)}
            onCreateSupplierInvoiceRcm={() => handleCreateSupplierInvoice(true)}
            showCreatePrq={isEditMode && jobData?.id != null && !isReadOnly}
            onCreatePrq={handleCreatePrq}
          />
        </Tabs.Panel>

        {isEditMode && jobData?.id != null && (
          <Tabs.Panel value={String(ACCOUNTS_TAB)} className={JOB_ACCOUNTS_TAB_PANEL_CLASS}>
            <ServiceJobAccountsSection
              activeTab={activeTab}
              accountsTabIndex={ACCOUNTS_TAB}
              jobData={jobData}
              editPath={editPath}
              isReadOnly={isReadOnly}
            />
          </Tabs.Panel>
        )}
      </Tabs>

      <Box
        component="footer"
        style={{
          marginTop: "24px",
          position: "relative",
          zIndex: 1,
          backgroundColor: "#fff",
          borderTop: "1px solid #dcdcdc",
          padding: "12px 24px 12px 0",
        }}
      >
        <Group justify="space-between" maw="100%" mx="auto" w="100%">
          <Group gap="md">
            <Button
              variant="outline"
              color="#105476"
              leftSection={<IconArrowLeft size={16} />}
              onClick={handleBackToListClick}
            >
              Back to List
            </Button>
            <Button
              variant="outline"
              color="#105476"
              disabled={activeTab === JOB_DETAILS_TAB}
              leftSection={<IconArrowLeft size={16} />}
              onClick={handlePrevTab}
            >
              Back
            </Button>
          </Group>
          <Group gap="md">
            <Button
              variant="outline"
              color="#105476"
              leftSection={<IconPaperclip size={16} />}
              onClick={jobDocuments.openDocumentsModal}
            >
              {documentsReadOnly ? "View Documents" : "Attach Documents"}
            </Button>
            <Button
              color="#105476"
              disabled={activeTab === maxTabIndex}
              rightSection={<IconChevronRight size={16} />}
              onClick={handleNextTab}
            >
              Next
            </Button>
          </Group>
        </Group>
      </Box>

      <JobDocumentsModal
        opened={jobDocuments.documentsModalOpen}
        onClose={() => jobDocuments.setDocumentsModalOpen(false)}
        rows={jobDocuments.document_modal_rows}
        readOnly={documentsReadOnly}
        uploading={jobDocuments.documentUploading}
        docTypeOptions={jobDocuments.docTypeOptions}
        docCodeErrors={jobDocuments.docCodeErrors}
        onAddRow={jobDocuments.addDocumentRow}
        onUpdateRow={jobDocuments.updateDocumentRow}
        onRemoveRow={jobDocuments.removeDocumentRow}
        onSubmit={jobDocuments.handleSubmitDocumentsModal}
      />

      <Modal
        opened={confirmBackToListOpen}
        onClose={() => setConfirmBackToListOpen(false)}
        title="Unsaved Changes"
        centered
      >
        <Text size="sm" mb="md">
          Your recent changes may be lost if you close this job. Are you sure
          you want to continue?
        </Text>
        <Group justify="flex-end">
          <Button
            variant="default"
            onClick={() => setConfirmBackToListOpen(false)}
          >
            Cancel
          </Button>
          <Button
            color="#105476"
            onClick={() => {
              setConfirmBackToListOpen(false);
              navigate("/service-job");
            }}
          >
            Yes, close
          </Button>
        </Group>
      </Modal>

      <Modal
        opened={costSheetPreviewOpen}
        onClose={handleCloseCostSheetPreview}
        title={
          <Text size="lg" fw={600} c="#105476">
            Job Cost Sheet
          </Text>
        }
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
          {costSheetLoading ? (
            <Center style={{ flex: 1 }}>
              <Loader color="#105476" size="lg" />
            </Center>
          ) : costSheetPdfUrl ? (
            <>
              <iframe
                src={costSheetPdfUrl}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title="Job Cost Sheet PDF Preview"
              />
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  color="#105476"
                  leftSection={<IconDownload size={16} />}
                  onClick={handleDownloadCostSheetPdf}
                >
                  Download
                </Button>
                <Button color="#105476" onClick={handleCloseCostSheetPreview}>
                  Close
                </Button>
              </Group>
            </>
          ) : (
            <Center style={{ flex: 1 }}>
              <Text c="dimmed">No PDF available</Text>
            </Center>
          )}
        </Stack>
      </Modal>
    </Box>
  );
}

import {
  Box,
  Button,
  Grid,
  Group,
  Tabs,
  Table,
  Text,
  Badge,
  ActionIcon,
  Menu,
  Modal,
  Loader,
  Center,
  Stack,
  ScrollArea,
  Select,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import {
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
  IconPlus,
  IconTrash,
  IconDotsVertical,
  IconEye,
  IconEdit,
  IconDownload,
  IconX,
  IconRefresh,
  IconChevronDown,
  IconChevronUp,
  IconCalendar,
  IconSend,
} from "@tabler/icons-react";
import {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useCallback,
  Fragment,
  useRef,
  lazy,
  Suspense,
} from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useExchangeRateRoe } from "../../../hooks/useExchangeRateRoe";
import { URL } from "../../../api/serverUrls";
import { apiCallProtected } from "../../../api/axios";
import {
  SearchableSelect,
  Dropdown,
  PartyAddressField,
  ToastNotification,
  SingleDateInput,
  CustomerNameSelect,
} from "../../../components";
import dayjs from "dayjs";
import { useDebouncedCallback } from "@mantine/hooks";
import { commonSearchAPI } from "../../../service/searchApi";
import { toTitleCase } from "../../../utils/textFormatter";
import {
  INITIAL_CUSTOMER_SELECTION,
  type CustomerSelectionState,
  type CustomerSelectionType,
  buildShipperTempPayloadFields,
} from "../../../utils/customerSelection";
import { resolveExportHouseInvoiceBillTo } from "../../../utils/houseInvoiceBillTo";
import {
  mapShipmentPartyAddressOptions,
  mapShipmentPartySearchResults,
} from "../../../utils/shipmentParty";
import { applyShipmentTermsSelection } from "../../../utils/shipmentTermsFreight";
import { isJobClosed, isJobOpenedAsView } from "../../../utils/closeJob";
import {
  getJobFormReadOnlyTabProps,
  JOB_ACCOUNTS_TAB_PANEL_CLASS,
} from "../../../utils/jobFormReadOnly";
import {
  bindMoneyWholeNumberMode,
  getAmountDecimalScale,
  isVietnamBranchFromUser,
  clampCurrencyMoneyAmountBound,
  roundLocalMoneyToDecimals,
  roundMoneyToDecimals,
} from "../../../utils/nonDecimalMoneyAmount";
import {
  ROE_DECIMAL_PLACES,
  roundRoeForPayload,
} from "../../../utils/exchangeRateRoe";
import {
  getMeaningfulHouseCharges,
  resolveHouseChargeMasterId,
  resolveHouseChargesSource,
  validateMeaningfulHouseCharges,
} from "../../../utils/houseChargesPayload";
import { mapChargeToPaymentRequestPrefill } from "../../../utils/paymentRequestChargePrefill";
import {
  ESTIMATE_SUPPLIER_ENDPOINT,
  estimateSupplierDisplayFormat,
  estimateSupplierPostBody,
} from "../../../utils/estimateSupplierSearch";
import {
  calculateHouseChargeableWeight,
  formatHouseCargoWeightForPayload,
  HOUSE_CARGO_WEIGHT_DECIMALS,
  HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS,
  jobChargeNoOfUnitInputProps,
  houseCargoWeightValuesEqual,
  isPositiveHouseCargoWeight,
  coerceHouseCargoWeightInput,
  formatHouseCargoChargeableDisplay,
  formatHouseCargoChargeableForPayload,
  importHouseCargoWeightFromApi,
  applyJobChargeUnitChange,
  buildJobChargeNoOfUnitsSyncKey,
  buildJobUnitOptions,
  type JobChargeNoOfUnitContext,
  mapJobChargesWithUnits,
  parseNoOfUnitForPayload,
  syncJobChargesWithCargoNoOfUnits,
  toBookingCargoForNoOfUnits,
  withRecalculatedChargeableWeight,
  type HouseCargoWeightValue,
} from "../../../utils/houseCargoChargeableWeight";
import {
  findJobUnitOptionByCode,
  resolveAutoUnitForNewCharge,
} from "../../../utils/chargeCalculationTypeUnit";
import {
  eventsToEventModalRows,
  extractJobDataFromPatchAxiosResponse,
  housingEventsFromJobPatchData,
  resolveHousingEventsForHouseForm,
} from "../../../utils/jobHousingEventsFromPatch";
import {
  calcCostLocalAmount,
  calcSellLocalAmount,
  resolveSellAmount,
} from "../../../utils/houseChargeAmounts";
import {
  buildHouseSupplierInvoicePrefill,
  supplierInvoiceCreatePath,
} from "../../../utils/supplierInvoiceJobPrefill";
import { generateBillOfLadingPDF } from "../../jobs/pdf/BillOfLadingPDFTemplate";
import { buildBolFieldRegistry } from "../../../components/PdfEditor/bolFieldRegistry";
import {
  normalizePackageTypeCode,
  resolvePackageTypeName,
  pickPackageTypeCodeFromCargo,
} from "../../../utils/packageTypeOptions";
import { usePackageTypeOptions } from "../../../hooks/usePackageTypeOptions";

const BolPdfEditor = lazy(() =>
  import("../../../components/PdfEditor").then((m) => ({
    default: m.PdfEditor,
  })),
);
import { postAPICall } from "../../../service/postApiCall";
import { getAPICall } from "../../../service/getApiCall";
import {
  persistJobHousingDetails,
  resolveHouseJobIdFromLocationState,
  mergeMasterNavStateFromSavedJob,
} from "../../../utils/persistJobHousingDetails";
import { validateMasterSnapshotForHousePersist } from "../jobValidation/jobRequiredFields";
import { JobAccountsDocumentsTable } from "../../../components/JobAccountsDocumentsTable";
import { JobInvoiceDeleteConfirmModal } from "../../../components/JobInvoiceDeleteConfirmModal";
import { HouseCreateAgentInvoiceMenuItem } from "../../../components/HouseCreateAgentInvoiceMenuItem";
import { HouseAutomateVendorInvoiceMenuItem } from "../../../components/HouseAutomateVendorInvoiceMenuItem";
import { HouseAutomatePaymentRequestMenuItem } from "../../../components/HouseAutomatePaymentRequestMenuItem";
import { VendorInvoiceAutomationModal } from "../../../components/VendorInvoiceAutomationModal";
import { PaymentRequestAutomationModal } from "../../../components/PaymentRequestAutomationModal";
import SendPdfEmailModal from "../../../components/SendPdfEmailModal";
import { useDisclosure } from "@mantine/hooks";
import { HouseJobLedgerMenuItem } from "../../../components/HouseJobLedgerMenuItem";
import { SendForVerificationMenuItem } from "../../../components/SendForVerificationMenuItem";
import { JobProfitStatusPill } from "../../../components/JobProfitStatusPill";
import {
  JOB_HOUSE_ACTION_MENU_DROPDOWN_STYLES,
  JOB_HOUSE_ACTION_MENU_WIDTH,
} from "../../../utils/jobHouseActionMenuStyles";
import { JobInvoiceDeleteMenuItem } from "../../../components/JobInvoiceDeleteMenuItem";
import { JobReverseInvoiceAccountMenu } from "../../../components/JobReverseInvoiceAccountMenu";
import { useJobAccountInvoices } from "../../../hooks/useJobAccountInvoices";
import { readJobFormActiveTabFromLocation } from "../../../utils/jobFinanceDocuments";
import { useHousePageDocuments } from "../../../hooks/useHousePageDocuments";
import {
  HousePageDocumentsButton,
  HousePageDocumentsModal,
} from "../../../components/HousePageDocumentsAttach";
import {
  pickHouseDocumentFields,
  spreadMasterDocumentsNavState,
} from "../../../utils/jobDocuments";
import { API_HEADER } from "../../../store/storeKeys";
import useAuthStore from "../../../store/authStore";
import FormTextInput from "../../../components/FormTextInput";
import RequiredLabel from "../../../components/RequiredLabel";
import { ChargesLocalAmountTotalsRow } from "../../../components/JobChargeSummaryDisplay";
import { resolveHouseChargeCostFx } from "../../../utils/exchangeRateRoe";
import FormTextArea from "../../../components/FormTextArea";
import FormNumberInput from "../../../components/FormNumberInput";
import BookingDimensionsSection from "../../../components/booking/BookingDimensionsSection";
import { oceanHouseCargoSpans } from "../../../utils/houseCargoGridSpans";
import {
  type DimensionRow,
  mapDimensionDataToFormRows,
  getDimensionUnitFromData,
  dimensionDetailsForPayload,
} from "../../../utils/dimensionCargoSync";
import { useJobModulePaths } from "../chaJob/chaJobContext";
import {
  formatChaHouseBlPayload,
  readChaHouseBlInitial,
} from "../chaJob/chaHouseBlFields";
import { ChaHouseBlFormFields } from "../chaJob/ChaHouseBlFormFields";

// Type definitions
type HouseDetailsForm = {
  hbl_number: string;
  house_date: Date | null;
  bl_no: string;
  bl_date: Date | null;
  shipment_terms_code: string;
  shipment_terms_name: string;
  pp_cc: string;
  bl_type: string;
  routed: string;
  routed_by: string;
  origin_code: string;
  origin_name: string;
  destination_code: string;
  destination_name: string;
  customer_service: string;
  trade: string;
  agent_name: string;
  agent_address: string;
  agent_email: string;
  forwarder_id: number | null;
  forwarder_name: string;
  forwarder_address: string;
  forwarder_email: string;
  billing_customer_id: number | null;
  billing_customer_name: string;
  billing_customer_address: string;
  billing_customer_email: string;
  /** internal select value; not sent in payload */
  cha_code: string;
  cha_name: string;
  cha_address: string;
  shipper_code: string;
  shipper_name: string;
  shipper_address: string;
  shipper_email: string;
  shipper_state_id: string;
  consignee_code: string;
  consignee_name: string;
  consignee_address: string;
  consignee_email: string;
  notify1_customer_name: string;
  notify1_customer_address: string;
  notify1_customer_email: string;
  notify2_customer_name: string;
  notify2_customer_address: string;
  notify2_customer_email: string;
  commodity_description: string;
  marks_no: string;
  note: string;
  sub_item_no: string;
  ref_no: string;
  events: Array<{ id?: number; type: string; date: string }>;
  event_modal_rows: Array<{
    id?: number;
    eventType: string | null;
    eventDate: Date | null;
  }>;
} & HousePickupDeliveryFormValues;

// Type definitions for cargo details
type CargoDetail = {
  id?: number | string; // ID from backend when editing
  container_number: string; // UI field - used to select container
  container_id?: number | string; // Container ID for edit mode (from container_details)
  package_type: string;
  no_of_packages: number | null;
  gross_weight: HouseCargoWeightValue;
  volume: HouseCargoWeightValue;
  chargeable_weight: HouseCargoWeightValue;
  haz: boolean | null;
  un_no?: string;
  class_name?: string;
  pkg_group?: string;
};

// Type definitions for charges (charge_id, unit_id, currency_id for payload; id for update)
type ChargeDetail = {
  id?: number | string; // ID from backend when editing
  charge_id: number | null;
  charge_name: string;
  pp_cc: string;
  unit_id: string;
  unit_code: string;
  no_of_unit: number | null;
  currency_id: string;
  currency: string;
  roe: number | null;
  cost_currency_id: string;
  cost_currency: string;
  cost_roe: number | null;
  amount_per_unit: number | null;
  amount: number | null;
  // Sell group
  sell_local_amount?: number | null;
  // Cost group
  unit_cost?: number | null;
  total_cost?: number | null;
  cost_local_amount?: number | null;
  supplier_code?: string;
  supplier_name?: string;
};

// Type definitions for salespersons
type SalespersonData = {
  id: number;
  sales_person: string;
  sales_coordinator: string;
  customer_service: string;
};

type SalespersonsResponse = {
  success: boolean;
  message: string;
  data: SalespersonData[];
};

const fetchSalespersons = async (customerId: string = "") => {
  const payload = {
    customer_code: customerId,
  };
  const response = await postAPICall(URL.salespersons, payload, API_HEADER);
  return response;
};

const fetchCurrencyMaster = async () => {
  try {
    const response = await getAPICall(`${URL.currencyMaster}`, API_HEADER);
    return response;
  } catch (error) {
    console.error("Error fetching currency master:", error);
    return [];
  }
};

const fetchUnitMaster = async () => {
  try {
    const payload = {
      filters: {
        service_type: ["FCL", "LCL"],
      },
    };
    const response = (await postAPICall(
      URL.unitMasterFilter,
      payload,
      API_HEADER,
    )) as { data?: unknown[] };
    return response?.data || [];
  } catch (error) {
    console.error("Error fetching unit master:", error);
    return [];
  }
};

const fetchEventMaster = async () => {
  try {
    const payload = { filters: {} };
    const response = (await postAPICall(
      URL.eventMasterFilter,
      payload,
      API_HEADER,
    )) as { data?: unknown[] };
    return response?.data ?? [];
  } catch (error) {
    console.error("Error fetching event master:", error);
    return [];
  }
};

const fetchTermsOfShipment = async () => {
  const response = await getAPICall(`${URL.termsOfShipment}`, API_HEADER);
  return response;
};

// Validation handled in validateStep1 and validateStep2 functions

const normalizePpCc = (value: unknown): string => {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase();
  if (raw === "PP" || raw === "PREPAID") return "Prepaid";
  if (raw === "CC" || raw === "COLLECT") return "Collect";
  return "";
};

/** House Freight field: same mapping as charges, default Collect. */
const normalizeFreightPpCc = (value: unknown): string => {
  const normalized = normalizePpCc(value);
  return normalized || "Collect";
};

import { HousePickupDeliveryFields } from "../HousePickupDeliveryFields";
import {
  housePickupDeliveryPayload,
  readHousePickupDelivery,
  type HousePickupDeliveryFormValues,
} from "../housePickupDelivery";

function HouseCreate() {
  const navigate = useNavigate();
  const location = useLocation();
  const [active, setActive] = useState(() =>
    readJobFormActiveTabFromLocation(location.state),
  );
  const { isChaMode, basePath: jobModuleBasePath } = useJobModulePaths({
    basePath: "/SeaExport/export-job",
    listKey: "OCEAN_EXPORT_JOB_MASTER",
    invoiceServiceType: ["FCL", "LCL"],
  });
  const user = useAuthStore((state) => state.user);
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const currencyAmountDecimalScale = getAmountDecimalScale(false);
  const localAmountDecimalScale = getAmountDecimalScale(isVietnamBranch);

  const {
    isBaseCurrency,
    isChargeBaseCurrencyFor,
    ensureRoeForCurrency,
    validateRoeField,
    resolveCurrencyCode,
    ROE_CANNOT_BE_ONE_FIELD,
    ROE_CANNOT_BE_ONE_TOAST,
    getBranchCurrencyDefaults,
    getBranchCostCurrencyDefaults,
  } = useExchangeRateRoe();
  const branchCurrencyDefaults = getBranchCurrencyDefaults();
  const branchCostCurrencyDefaults = getBranchCostCurrencyDefaults();

  const calculateChargeableWeight = useCallback(
    (grossWeight: HouseCargoWeightValue, volume: HouseCargoWeightValue) =>
      calculateHouseChargeableWeight(grossWeight, volume, "ocean"),
    [],
  );

  // State for address options (populated from addresses_data when shipper/consignee is selected)
  const [shipperAddressOptions, setShipperAddressOptions] = useState<
    Array<{ value: string; label: string; email?: string }>
  >([]);
  const [consigneeAddressOptions, setConsigneeAddressOptions] = useState<
    Array<{ value: string; label: string; email?: string }>
  >([]);
  const [notifyCustomerAddressOptions, setNotifyCustomerAddressOptions] =
    useState<Array<{ value: string; label: string; email?: string }>>([]);
  const [notify2CustomerAddressOptions, setNotify2CustomerAddressOptions] =
    useState<Array<{ value: string; label: string; email?: string }>>([]);
  const [agentAddressOptions, setAgentAddressOptions] = useState<
    Array<{ value: string; label: string; email?: string }>
  >([]);
  const [forwarderAddressOptions, setForwarderAddressOptions] = useState<
    Array<{ value: string; label: string; email?: string }>
  >([]);
  const [shipperSelection, setShipperSelection] =
    useState<CustomerSelectionState>(INITIAL_CUSTOMER_SELECTION);
  const forwarderEmailRef = useRef<HTMLInputElement | null>(null);
  const billingCustomerEmailRef = useRef<HTMLInputElement | null>(null);
  const [billingCustomerAddressOptions, setBillingCustomerAddressOptions] =
    useState<Array<{ value: string; label: string; email?: string }>>([]);

  // Consignee (shipment-party) search state
  const [consigneeSearch, setConsigneeSearch] = useState("");
  const [consigneeOptions, setConsigneeOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  // Manual mode flag so we don't rapidly flip between Select/TextInput (prevents focus loss)
  const [consigneeManualMode, setConsigneeManualMode] = useState(false);
  const [consigneeHasResults, setConsigneeHasResults] = useState<
    boolean | null
  >(null);
  const consigneeDataRef = useRef<Record<string, Record<string, unknown>>>({});
  const consigneeFreeTextInputRef = useRef<HTMLInputElement | null>(null);
  const shouldFocusConsigneeFreeTextRef = useRef(false);

  // Notify Customer (shipment-party) - same pattern as Consignee
  const [notifyCustomerSearch, setNotifyCustomerSearch] = useState("");
  const [notifyCustomerOptions, setNotifyCustomerOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [notifyCustomerManualMode, setNotifyCustomerManualMode] =
    useState(false);
  const [notifyCustomerHasResults, setNotifyCustomerHasResults] = useState<
    boolean | null
  >(null);
  const [notifyCustomerSelectedId, setNotifyCustomerSelectedId] = useState("");
  const notifyCustomerDataRef = useRef<Record<string, Record<string, unknown>>>(
    {},
  );

  // Notify Customer 2 (shipment-party) - same pattern as Consignee / Notify 1
  const [notify2CustomerSearch, setNotify2CustomerSearch] = useState("");
  const [notify2CustomerOptions, setNotify2CustomerOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [notify2CustomerHasResults, setNotify2CustomerHasResults] = useState<
    boolean | null
  >(null);
  const [notify2CustomerSelectedId, setNotify2CustomerSelectedId] =
    useState("");
  const notify2CustomerDataRef = useRef<
    Record<string, Record<string, unknown>>
  >({});
  const [consigneeAddressSearch, setConsigneeAddressSearch] = useState("");
  const [consigneeAddressCustom, setConsigneeAddressCustom] = useState(false);
  const [notifyCustomerAddressSearch, setNotifyCustomerAddressSearch] =
    useState("");
  const [notifyCustomerAddressCustom, setNotifyCustomerAddressCustom] =
    useState(false);
  const [notify2CustomerAddressSearch, setNotify2CustomerAddressSearch] =
    useState("");
  const [notify2CustomerAddressCustom, setNotify2CustomerAddressCustom] =
    useState(false);

  // State for cargo details
  const [cargoDetails, setCargoDetails] = useState<CargoDetail[]>([
    {
      container_number: "",
      package_type: "",
      no_of_packages: null,
      gross_weight: null,
      volume: null,
      chargeable_weight: null,
      haz: null,
      un_no: "",
      class_name: "",
      pkg_group: "",
    },
  ]);

  // House-level dimensions (LCL only)
  const [dimensionUnit, setDimensionUnit] = useState("Centimeter");
  const [dimensions, setDimensions] = useState<DimensionRow[]>([]);

  // State for cargo details validation errors
  const [cargoErrors, setCargoErrors] = useState<
    Record<number, Record<string, string>>
  >({});

  // State for charges validation errors
  const [chargeErrors, setChargeErrors] = useState<
    Record<number, Record<string, string>>
  >({});

  // PDF Preview state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [pdfBlob, setPdfBlob] = useState<string | null>(null);
  const [bolPreviewRowData, setBolPreviewRowData] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [previewHasUnsavedChanges, setPreviewHasUnsavedChanges] =
    useState(false);
  const [sendEmailOpened, { open: openSendEmail, close: closeSendEmail }] =
    useDisclosure(false);
  const [activePdfBlob, setActivePdfBlob] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState("");
  const [activeDocumentLabel, setActiveDocumentLabel] = useState("");

  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [
    vendorInvoiceAutomationShipmentNo,
    setVendorInvoiceAutomationShipmentNo,
  ] = useState<string | null>(null);
  const [
    vendorInvoiceAutomationContext,
    setVendorInvoiceAutomationContext,
  ] = useState<import("../../../utils/vendorInvoiceAutomation").VendorInvoiceCreationContext>("job_house");

  const [
    paymentRequestAutomationShipmentNo,
    setPaymentRequestAutomationShipmentNo,
  ] = useState<string | null>(null);

  const openPaymentRequestAutomation = useCallback((shipmentNo: string) => {
    const normalized = shipmentNo.trim();
    if (!normalized) {
      ToastNotification({
        type: "error",
        message: "Shipment number not found for payment request automation.",
      });
      return;
    }
    setPaymentRequestAutomationShipmentNo(normalized);
  }, []);

  const openVendorInvoiceAutomation = useCallback((
    shipmentNo: string,
    creation_context: import("../../../utils/vendorInvoiceAutomation").VendorInvoiceCreationContext = "job_house",
  ) => {
    const normalized = shipmentNo.trim();
    if (!normalized) {
      ToastNotification({
        type: "error",
        message: "Shipment number not found for vendor invoice automation.",
      });
      return;
    }
    setVendorInvoiceAutomationContext(creation_context);
    setVendorInvoiceAutomationShipmentNo(normalized);
  }, []);

  const { data: eventMasterData = [] } = useQuery({
    queryKey: ["eventMaster"],
    queryFn: fetchEventMaster,
    staleTime: 5 * 60 * 1000,
  });
  const { data: termsOfShipment = [] } = useQuery({
    queryKey: ["termsOfShipment"],
    queryFn: fetchTermsOfShipment,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const packageTypeOptions = usePackageTypeOptions();

  const shipmentOptions = useMemo(() => {
    if (!Array.isArray(termsOfShipment) || !termsOfShipment.length) return [];
    return termsOfShipment.map(
      (item: { tos_code?: string; tos_name?: string }) => ({
        value: item.tos_code ? String(item.tos_code) : "",
        label: `${String(item.tos_name || "")} (${String(item.tos_code || "")})`,
      }),
    );
  }, [termsOfShipment]);

  const eventTypeOptions = useMemo(() => {
    const list = eventMasterData as Array<{ name?: string }>;
    if (!list?.length) return [];
    return list.map((item) => {
      const name = String(item.name ?? "");
      return { value: name, label: name };
    });
  }, [eventMasterData]);

  // Charges Form - Using useForm similar to routings in ImportJobCreate
  const chargesForm = useForm<{ charges: ChargeDetail[] }>({
    initialValues: {
      charges: [
        {
          charge_id: null,
          charge_name: "",
          pp_cc: "Prepaid",
          unit_id: "",
          unit_code: "",
          no_of_unit: null,
          ...branchCurrencyDefaults,
          ...branchCostCurrencyDefaults,
          amount_per_unit: null,
          amount: null,
          sell_local_amount: null,
          unit_cost: null,
          total_cost: null,
          cost_local_amount: null,
          supplier_code: "",
          supplier_name: "",
        },
      ],
    },
  });

  // Debounced shipment-party search for Consignee (export flow)
  const debouncedConsigneeSearch = useDebouncedCallback(
    async (term: string) => {
      const query = term.trim();
      if (!query || query.length < 2) {
        setConsigneeOptions([]);
        setConsigneeHasResults(null);
        setConsigneeManualMode(false);
        consigneeDataRef.current = {};
        return;
      }

      try {
        const results = await commonSearchAPI({
          endpoint: URL.shipmentParty,
          query,
        });

        const arr = Array.isArray(results)
          ? (results as Record<string, unknown>[])
          : [];

        if (!arr.length) {
          setConsigneeOptions([]);
          setConsigneeHasResults(false);
          shouldFocusConsigneeFreeTextRef.current = true;
          setConsigneeManualMode(true);
          consigneeDataRef.current = {};
          // When shipment-party has no matches, keep user's typed text as manual entry
          form.setFieldValue("consignee_code", "");
          form.setFieldValue("consignee_name", query);
          return;
        }

        const { options: opts, map } = mapShipmentPartySearchResults(arr);

        consigneeDataRef.current = map;
        setConsigneeOptions(opts);
        setConsigneeHasResults(true);
        setConsigneeManualMode(false);
      } catch (error) {
        console.error("Consignee shipment-party search failed:", error);
        setConsigneeOptions([]);
        setConsigneeHasResults(null);
        setConsigneeManualMode(false);
        consigneeDataRef.current = {};
      }
    },
    500,
  );

  useLayoutEffect(() => {
    if (!shouldFocusConsigneeFreeTextRef.current || !consigneeManualMode)
      return;
    const input = consigneeFreeTextInputRef.current;
    if (!input) return;
    const cursor = input.value.length;
    input.focus({ preventScroll: true });
    try {
      input.setSelectionRange(cursor, cursor);
    } catch {
      // ignore
    }
    shouldFocusConsigneeFreeTextRef.current = false;
  }, [consigneeManualMode, consigneeSearch]);

  // Debounced shipment-party search for Notify Customer - same API & pattern as Consignee
  const debouncedNotifyCustomerSearch = useDebouncedCallback(
    async (term: string) => {
      const query = term.trim();
      if (!query || query.length < 2) {
        setNotifyCustomerOptions([]);
        setNotifyCustomerHasResults(null);
        setNotifyCustomerManualMode(false);
        setNotifyCustomerSelectedId("");
        notifyCustomerDataRef.current = {};
        setNotifyCustomerAddressOptions([]);
        form.setFieldValue("notify1_customer_address", "");
        form.setFieldValue("notify1_customer_email", "");
        return;
      }

      try {
        const results = await commonSearchAPI({
          endpoint: URL.shipmentParty,
          query,
        });

        const arr = Array.isArray(results)
          ? (results as Record<string, unknown>[])
          : [];

        if (!arr.length) {
          setNotifyCustomerOptions([]);
          setNotifyCustomerHasResults(false);
          setNotifyCustomerManualMode(true);
          notifyCustomerDataRef.current = {};
          setNotifyCustomerAddressOptions([]);
          form.setFieldValue("notify1_customer_name", query);
          form.setFieldValue("notify1_customer_address", "");
          form.setFieldValue("notify1_customer_email", "");
          return;
        }

        const { options: opts, map } = mapShipmentPartySearchResults(arr);

        notifyCustomerDataRef.current = map;
        setNotifyCustomerOptions(opts);
        setNotifyCustomerHasResults(true);
        setNotifyCustomerManualMode(false);
      } catch (error) {
        console.error("Notify customer 1 shipment-party search failed:", error);
        setNotifyCustomerOptions([]);
        setNotifyCustomerHasResults(null);
        setNotifyCustomerManualMode(false);
        notifyCustomerDataRef.current = {};
        setNotifyCustomerAddressOptions([]);
        form.setFieldValue("notify1_customer_address", "");
        form.setFieldValue("notify1_customer_email", "");
      }
    },
    500,
  );

  // Debounced shipment-party search for Notify Customer 2 - same API as Consignee / Notify 1
  const debouncedNotify2CustomerSearch = useDebouncedCallback(
    async (term: string) => {
      const query = term.trim();
      if (!query || query.length < 2) {
        setNotify2CustomerOptions([]);
        setNotify2CustomerHasResults(null);
        setNotify2CustomerSelectedId("");
        notify2CustomerDataRef.current = {};
        setNotify2CustomerAddressOptions([]);
        form.setFieldValue("notify2_customer_address", "");
        form.setFieldValue("notify2_customer_email", "");
        return;
      }

      try {
        const results = await commonSearchAPI({
          endpoint: URL.shipmentParty,
          query,
        });

        const arr = Array.isArray(results)
          ? (results as Record<string, unknown>[])
          : [];

        if (!arr.length) {
          setNotify2CustomerOptions([]);
          setNotify2CustomerHasResults(false);
          notify2CustomerDataRef.current = {};
          setNotify2CustomerAddressOptions([]);
          form.setFieldValue("notify2_customer_name", query);
          form.setFieldValue("notify2_customer_address", "");
          form.setFieldValue("notify2_customer_email", "");
          return;
        }

        const { options: opts, map } = mapShipmentPartySearchResults(arr);

        notify2CustomerDataRef.current = map;
        setNotify2CustomerOptions(opts);
        setNotify2CustomerHasResults(true);
      } catch (error) {
        console.error("Notify customer 2 shipment-party search failed:", error);
        setNotify2CustomerOptions([]);
        setNotify2CustomerHasResults(null);
        notify2CustomerDataRef.current = {};
        setNotify2CustomerAddressOptions([]);
        form.setFieldValue("notify2_customer_address", "");
        form.setFieldValue("notify2_customer_email", "");
      }
    },
    500,
  );

  const getPartyEmail = (original: Record<string, unknown>): string => {
    const email =
      (original.customer_email as string | undefined) ??
      (original.email as string | undefined) ??
      (original.customerEmail as string | undefined) ??
      "";
    return String(email || "");
  };

  const getPartyAddresses = (
    original: Record<string, unknown>,
  ): Array<{ address?: string; email?: string; address_type?: string }> => {
    const raw =
      (original.addresses_data as unknown) ??
      (original.addresses as unknown) ??
      (original.address_data as unknown);
    if (!Array.isArray(raw)) return [];
    return (raw as Array<Record<string, unknown>>).map((a) => ({
      address:
        (a.address as string | undefined) ?? (a.address1 as string | undefined),
      email: String(a.email ?? ""),
      address_type: String(a.address_type ?? ""),
    }));
  };

  const pickPrimaryPartyAddress = <
    T extends {
      address?: string;
      email?: string;
      address_type?: string | null;
    },
  >(
    addresses: T[],
  ): T | undefined =>
    addresses.find(
      (a) =>
        String(a.address_type || "").toUpperCase() === "PRIMARY" && !!a.address,
    ) || addresses.find((a) => !!a.address);

  const addressesMatchForSelect = (a?: string, b?: string) =>
    String(a || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase() ===
    String(b || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  // Get existing housing details from location state if available
  // Support both hawbDetails and housingDetails for backward compatibility (same as AirHouseCreate)
  const existingHousingDetails =
    location.state?.hawbDetails || location.state?.housingDetails || [];
  const editIndex = location.state?.editIndex;
  const editData = location.state?.editData;
  const housePageDocuments = useHousePageDocuments(
    (editData as Record<string, unknown> | undefined) ?? undefined,
  );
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
    activeTab: active,
    accountsTabIndex: 4,
    shipmentId: editData?.shipment_id,
    enabled: !!editData?.shipment_id,
  });
  const isEditMode = editIndex !== undefined && editData !== undefined;
  const isViewOnly = isJobOpenedAsView({
    viewMode: location.state?.viewMode,
    actionType: location.state?.actionType,
  });
  const isClosedJob = isJobClosed(
    (location.state?.job as { status?: string | null } | undefined)?.status,
  );
  const isReadOnly = isViewOnly || isClosedJob;
  // Closed jobs keep forms locked but can still attach docs.
  const documentsReadOnly = isViewOnly && !isClosedJob;

  useEffect(() => {
    if (!editData) return;
    const hasCode = Boolean(String(editData.shipper_code || "").trim());
    const hasName = Boolean(String(editData.shipper_name || "").trim());
    // Name without master code → free-text shipper (same as shipment-party unmatched flow)
    if (!hasCode && hasName) {
      setShipperSelection({
        selectionType: "freeText",
        customerName: String(editData.shipper_name || ""),
        tempCode: null,
      });
    } else if (hasCode) {
      setShipperSelection(INITIAL_CUSTOMER_SELECTION);
    }
  }, [editData]);

  const [confirmBackToListOpen, setConfirmBackToListOpen] = useState(false);
  const pendingLeaveActionRef = useRef<(() => void) | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const skipUnsavedTrackingRef = useRef(true);
  const handleBackToListClick = () => {
    const leave = () => navigate(jobModuleBasePath);
    // Only warn on Back to List when the user actually changed something.
    if (!isReadOnly && hasUnsavedChanges) {
      pendingLeaveActionRef.current = leave;
      setConfirmBackToListOpen(true);
      return;
    }
    leave();
  };

  const isLclShipment = useMemo(
    () =>
      String(location.state?.mblDetails?.service ?? "").toUpperCase() === "LCL",
    [location.state?.mblDetails?.service],
  );

  const jobService = useMemo(
    () => String(location.state?.mblDetails?.service ?? "").toUpperCase(),
    [location.state?.mblDetails?.service],
  );

  useEffect(() => {
    if (!isEditMode && active === 4) setActive(0);
  }, [active, isEditMode]);

  // Unit and currency masters - fetch early for charge loading when in edit mode
  const { data: unitDataRaw = [] } = useQuery({
    queryKey: ["unitMaster", ["FCL", "LCL"]],
    queryFn: fetchUnitMaster,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const { data: currencyData = [] } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  // One-shot hydrate from editData (do not re-run when unit/currency masters load)
  const formInitializedFromEditDataRef = useRef(false);
  const lastEditKeyRef = useRef<string>("");
  const chargesIdsResolvedRef = useRef(false);

  // Load cargo_details and charges from editData when in edit mode
  useEffect(() => {
    if (!isEditMode || !editData) {
      return;
    }

    const editKey = `${editIndex}-${(editData as { id?: number })?.id ?? "new"}`;
    if (lastEditKeyRef.current !== editKey) {
      formInitializedFromEditDataRef.current = false;
      chargesIdsResolvedRef.current = false;
      lastEditKeyRef.current = editKey;
    }
    if (formInitializedFromEditDataRef.current) {
      return;
    }
    formInitializedFromEditDataRef.current = true;

    if (isEditMode && editData) {
      // Load cargo details
      if (
        editData.cargo_details &&
        Array.isArray(editData.cargo_details) &&
        editData.cargo_details.length > 0
      ) {
        // Map cargo details and add container_number from containerNumbers if available
        const containerNumbers = location.state?.containerNumbers || [];
        const containerDetails = location.state?.containerDetails || [];

        const mappedCargoDetails = editData.cargo_details.map(
          (cargo: Record<string, unknown>, index: number) => {
            // Use container_no from cargo_details API response as primary source
            // Fallback to containerNumbers[index] if container_no is not available
            const containerNumber =
              (cargo.container_no ? String(cargo.container_no) : null) ||
              (containerNumbers[index]
                ? String(containerNumbers[index])
                : "") ||
              "";

            // Find container_id by matching container_number with containerDetails
            const matchedContainer = containerDetails.find(
              (container: Record<string, unknown>) =>
                container.container_no === containerNumber,
            );
            const containerId = matchedContainer?.id
              ? typeof matchedContainer.id === "number"
                ? matchedContainer.id
                : Number(matchedContainer.id)
              : undefined;

            return {
              id: cargo.id
                ? typeof cargo.id === "number"
                  ? cargo.id
                  : Number(cargo.id)
                : undefined,
              container_number: containerNumber,
              container_id: containerId,
              package_type: pickPackageTypeCodeFromCargo(
                cargo as Record<string, unknown>,
              ),
              no_of_packages: cargo.no_of_packages as number | null,
              gross_weight: importHouseCargoWeightFromApi(cargo.gross_weight),
              volume: importHouseCargoWeightFromApi(cargo.volume),
              chargeable_weight: importHouseCargoWeightFromApi(
                cargo.chargeable_weight,
              ),
              haz:
                cargo.haz === true ||
                cargo.haz === "Yes" ||
                cargo.is_hazardous === true
                  ? true
                  : cargo.haz === false ||
                      cargo.haz === "No" ||
                      cargo.is_hazardous === false
                    ? false
                    : null,
              un_no: String(cargo.un_no || ""),
              class_name: String(cargo.class_name || ""),
              pkg_group: String(cargo.pkg_group || ""),
            };
          },
        );
        setCargoDetails(mappedCargoDetails);
      }

      const dimData = (editData as { dimension_data?: unknown[] })
        .dimension_data;
      if (Array.isArray(dimData) && dimData.length > 0) {
        setDimensions(mapDimensionDataToFormRows(dimData));
        setDimensionUnit(getDimensionUnitFromData(dimData));
      }

      // Ocean: mbl_charges first, then legacy rows stored under mawb_charges
      const chargesArray = resolveHouseChargesSource(
        editData as {
          charges?: unknown;
          mbl_charges?: unknown;
          mawb_charges?: unknown;
        },
        "mbl",
      );
      // unitArr/currArr from masters - will be empty on first run; chargesIdsResolvedRef effect resolves when masters load
      const unitArr = Array.isArray(unitDataRaw) ? unitDataRaw : [];
      const currArr = Array.isArray(currencyData) ? currencyData : [];
      if (chargesArray.length > 0) {
        const unitDataArr = unitArr as { id?: number; unit_code?: string }[];
        const currencyDataArr = currArr as {
          id?: number;
          code?: string;
          currency_code?: string;
        }[];
        const mappedCharges = chargesArray.map(
          (charge: Record<string, unknown>) => {
            const unitDetails = charge.unit_details as
              { unit_id?: number; unit_code?: string } | undefined;
            const currencyDetails = charge.currency_details as
              { currency_id?: number; currency_code?: string } | undefined;
            const unitCode = String(
              charge.unit_code ??
                charge.unit ??
                charge.unit_input ??
                unitDetails?.unit_code ??
                "",
            ).trim();
            // Prefer currency_details; never treat numeric currency id as a code.
            const currencyCode = String(
              currencyDetails?.currency_code ??
                charge.currency_code ??
                (charge.currency != null &&
                !/^\d+$/.test(String(charge.currency))
                  ? charge.currency
                  : ""),
            ).trim();

            const toNum = (v: unknown): number | null => {
              if (v == null) return null;
              if (typeof v === "number" && !Number.isNaN(v)) return v;
              const n = parseFloat(String(v));
              return Number.isNaN(n) ? null : n;
            };

            const chargeId = resolveHouseChargeMasterId(charge.charge_id, charge.id);
            const unitIdFromApi =
              charge.unit_id != null
                ? String(charge.unit_id)
                : charge.unit != null
                  ? String(charge.unit)
                  : unitDetails?.unit_id != null
                    ? String(unitDetails.unit_id)
                    : null;
            const currencyIdFromApi =
              charge.currency_id != null
                ? String(charge.currency_id)
                : charge.currency != null
                  ? String(charge.currency)
                  : currencyDetails?.currency_id != null
                    ? String(currencyDetails.currency_id)
                    : null;
            const unitByCode = unitCode
              ? unitDataArr.find((u) => (u.unit_code ?? "") === unitCode)
              : null;
            const currByCode = currencyCode
              ? currencyDataArr.find(
                  (c) => (c.currency_code ?? c.code ?? "") === currencyCode,
                )
              : null;
            const unit_id =
              unitIdFromApi ??
              (unitByCode?.id != null ? String(unitByCode.id) : "");
            const currency_id =
              currencyIdFromApi ??
              (currByCode?.id != null ? String(currByCode.id) : "");

            return {
              id:
                charge.id != null
                  ? typeof charge.id === "number"
                    ? charge.id
                    : Number(charge.id)
                  : undefined,
              charge_id: chargeId,
              charge_name: charge.charge_name ? String(charge.charge_name) : "",
              supplier_code: charge.supplier_code
                ? String(charge.supplier_code)
                : "",
              supplier_name: charge.supplier_name
                ? String(charge.supplier_name)
                : "",
              pp_cc: normalizeFreightPpCc(charge.pp_cc ?? charge.freight),
              unit_id,
              unit_code: unitCode,
              no_of_unit: toNum(charge.no_of_unit),
              currency_id,
              currency: currencyCode,
              roe: toNum(charge.roe),
              ...resolveHouseChargeCostFx(
                charge,
                { currency_id, currency: currencyCode, roe: toNum(charge.roe) },
                currencyDataArr,
              ),
              amount_per_unit: toNum(charge.amount_per_unit),
              amount: toNum(charge.amount),
              sell_local_amount: toNum(
                charge.sell_local_amount ?? charge.local_amount,
              ),
              unit_cost: toNum(charge.unit_cost ?? charge.cost_per_unit),
              total_cost: toNum(charge.total_cost),
              cost_local_amount: toNum(charge.cost_local_amount),
            };
          },
        );
        chargesForm.setValues({ charges: mappedCharges });
        if (unitArr.length > 0 && currArr.length > 0) {
          chargesIdsResolvedRef.current = true;
        }
      }

      // Set shipper_code and consignee_code if available in editData
      if (editData.shipper_code) {
        form.setFieldValue("shipper_code", String(editData.shipper_code));
      }
      if (editData.consignee_code) {
        form.setFieldValue("consignee_code", String(editData.consignee_code));
      }
      // Set agent fields from editData (party details)
      if ((editData as { agent_name?: string }).agent_name) {
        form.setFieldValue(
          "agent_name",
          String((editData as { agent_name?: string }).agent_name),
        );
      }
      if ((editData as { agent_address?: string }).agent_address) {
        form.setFieldValue(
          "agent_address",
          String((editData as { agent_address?: string }).agent_address),
        );
      }
      if ((editData as { agent_email?: string }).agent_email) {
        form.setFieldValue(
          "agent_email",
          String((editData as { agent_email?: string }).agent_email),
        );
      }
      if ((editData as { forwarder_id?: number | null }).forwarder_id != null) {
        form.setFieldValue(
          "forwarder_id",
          Number((editData as { forwarder_id?: number | null }).forwarder_id),
        );
      }
      if ((editData as { forwarder_name?: string }).forwarder_name) {
        form.setFieldValue(
          "forwarder_name",
          String((editData as { forwarder_name?: string }).forwarder_name),
        );
      }
      if ((editData as { forwarder_address?: string }).forwarder_address) {
        const addr = String(
          (editData as { forwarder_address?: string }).forwarder_address,
        );
        form.setFieldValue("forwarder_address", addr);
        setForwarderAddressOptions([
          {
            value: addr,
            label: addr,
            email: String(
              (editData as { forwarder_email?: string }).forwarder_email || "",
            ),
          },
        ]);
      }
      if ((editData as { forwarder_email?: string }).forwarder_email) {
        form.setFieldValue(
          "forwarder_email",
          String((editData as { forwarder_email?: string }).forwarder_email),
        );
      }

      if (
        (editData as { billing_customer_id?: number | null })
          .billing_customer_id != null
      ) {
        form.setFieldValue(
          "billing_customer_id",
          Number(
            (editData as { billing_customer_id?: number | null })
              .billing_customer_id,
          ),
        );
      }
      if (
        (editData as { billing_customer_name?: string }).billing_customer_name
      ) {
        form.setFieldValue(
          "billing_customer_name",
          String(
            (editData as { billing_customer_name?: string })
              .billing_customer_name,
          ),
        );
      }
      if (
        (editData as { billing_customer_address?: string })
          .billing_customer_address
      ) {
        const addr = String(
          (editData as { billing_customer_address?: string })
            .billing_customer_address,
        );
        form.setFieldValue("billing_customer_address", addr);
        setBillingCustomerAddressOptions([
          {
            value: addr,
            label: addr,
            email: String(
              (editData as { billing_customer_email?: string })
                .billing_customer_email || "",
            ),
          },
        ]);
      }
      if (
        (editData as { billing_customer_email?: string }).billing_customer_email
      ) {
        form.setFieldValue(
          "billing_customer_email",
          String(
            (editData as { billing_customer_email?: string })
              .billing_customer_email,
          ),
        );
      }

      form.setFieldValue(
        "pp_cc",
        normalizeFreightPpCc(
          (editData as { pp_cc?: unknown }).pp_cc ??
            (editData as { freight?: unknown }).freight,
        ),
      );

      // Ensure address fields show on edit even when address option lists are empty/disabled
      if (editData.shipper_address) {
        const addr = String(editData.shipper_address);
        form.setFieldValue("shipper_address", addr);
        setShipperAddressOptions([
          {
            value: addr,
            label: addr,
            email: String(editData.shipper_email || ""),
          },
        ]);
      }
      if (editData.consignee_address) {
        const addr = toTitleCase(String(editData.consignee_address));
        form.setFieldValue("consignee_address", addr);
        setConsigneeAddressOptions([{ value: addr, label: addr }]);
      }

      // Prefill consignee search and options so the Consignee field shows on edit
      if (editData.consignee_name) {
        const name = toTitleCase(String(editData.consignee_name));
        setConsigneeSearch(name);
      }
      if (editData.consignee_name) {
        const name = toTitleCase(String(editData.consignee_name));
        // Use name as the Select value since API does not use consignee_code in payload
        setConsigneeOptions([{ value: name, label: name }]);
        consigneeDataRef.current[name] = {
          customer_name: name,
          // address and email already set on form from editData; they are read-only for payload
        } as Record<string, unknown>;
        form.setFieldValue("consignee_code", name);
      }

      // Prefill notify customer 1 search and options
      const notify1Name =
        (editData as { notify1_customer_name?: string })
          .notify1_customer_name ?? editData.notify_customer1_name;
      if (notify1Name) {
        const name = toTitleCase(String(notify1Name));
        setNotifyCustomerSearch(name);
        setNotifyCustomerOptions([{ value: name, label: name }]);
        setNotifyCustomerSelectedId(name);
        notifyCustomerDataRef.current[name] = {
          customer_name: name,
        } as Record<string, unknown>;
      }
      // Prefill notify customer 2
      const notify2Name = (editData as { notify2_customer_name?: string })
        .notify2_customer_name;
      if (notify2Name) {
        const name = toTitleCase(String(notify2Name));
        setNotify2CustomerSearch(name);
        setNotify2CustomerOptions([{ value: name, label: name }]);
        setNotify2CustomerSelectedId(name);
        notify2CustomerDataRef.current[name] = {
          customer_name: name,
        } as Record<string, unknown>;
        if (
          (editData as { notify2_customer_address?: string })
            .notify2_customer_address
        ) {
          setNotify2CustomerAddressOptions([
            {
              value: String(
                (editData as { notify2_customer_address?: string })
                  .notify2_customer_address,
              ),
              label: String(
                (editData as { notify2_customer_address?: string })
                  .notify2_customer_address,
              ),
            },
          ]);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, editData, editIndex]);

  // Resolve charge unit_id/currency_id once masters are available (patch only; do not reload editData)
  useEffect(() => {
    const unitArr = Array.isArray(unitDataRaw) ? unitDataRaw : [];
    const currArr = Array.isArray(currencyData) ? currencyData : [];
    if (
      !isEditMode ||
      unitArr.length === 0 ||
      currArr.length === 0 ||
      chargesIdsResolvedRef.current
    ) {
      return;
    }
    const unitDataArr = unitArr as { id?: number; unit_code?: string }[];
    const currencyDataArr = currArr as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    let changed = false;
    const updated = chargesForm.values.charges.map((charge) => {
      let unit_id = charge.unit_id ?? "";
      let currency_id = charge.currency_id ?? "";
      if (!unit_id && charge.unit_code) {
        const match = unitDataArr.find(
          (u) => (u.unit_code ?? "") === charge.unit_code,
        );
        if (match?.id != null) {
          unit_id = String(match.id);
          changed = true;
        }
      }
      if (!currency_id && charge.currency) {
        const match = currencyDataArr.find(
          (c) => (c.currency_code ?? c.code ?? "") === charge.currency,
        );
        if (match?.id != null) {
          currency_id = String(match.id);
          changed = true;
        }
      }
      let cost_currency_id = charge.cost_currency_id ?? "";
      if (!cost_currency_id && charge.cost_currency) {
        const match = currencyDataArr.find(
          (c) => (c.currency_code ?? c.code ?? "") === charge.cost_currency,
        );
        if (match?.id != null) {
          cost_currency_id = String(match.id);
          changed = true;
        }
      }
      return unit_id !== charge.unit_id ||
        currency_id !== charge.currency_id ||
        cost_currency_id !== (charge.cost_currency_id ?? "")
        ? { ...charge, unit_id, currency_id, cost_currency_id }
        : charge;
    });
    if (changed) {
      chargesForm.setValues({ charges: updated });
    }
    chargesIdsResolvedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, unitDataRaw, currencyData]);

  // Helper function to normalize routed value (handle backwards compatibility)
  const normalizeRoutedValue = (value: unknown): string => {
    if (typeof value === "boolean") {
      return value ? "self" : "";
    }
    if (typeof value === "string") {
      const lowerValue = value.toLowerCase();
      if (lowerValue === "self" || lowerValue === "agent") {
        return lowerValue;
      }
      // Handle old values like "Self", "Agent", etc.
      if (value === "Self") return "self";
      if (value === "Agent") return "agent";
    }
    return "";
  };

  const initialHousingEvents = resolveHousingEventsForHouseForm(
    location.state?.job,
    editData,
    editIndex,
  );

  // Form with all fields - pre-fill if in edit mode, auto-set from MBL in create mode
  const form = useForm<HouseDetailsForm>({
    initialValues: {
      hbl_number: editData?.hbl_number || "",
      house_date: (editData as { house_date?: string | Date } | undefined)
        ?.house_date
        ? new Date(
            String((editData as { house_date?: string | Date }).house_date),
          )
        : null,
      ...readChaHouseBlInitial(
        editData as { bl_no?: string; bl_date?: string | Date } | undefined,
      ),
      shipment_terms_code: editData?.shipment_terms_code || "",
      shipment_terms_name: editData?.shipment_terms_name || "",
      pp_cc: normalizeFreightPpCc(
        (editData as { pp_cc?: unknown } | undefined)?.pp_cc ??
          (editData as { freight?: unknown } | undefined)?.freight,
      ),
      bl_type: (() => {
        const raw = String(
          (editData as { bl_type?: unknown } | undefined)?.bl_type ?? "",
        ).trim();
        if (raw === "Original") return "ORIGINAL";
        if (raw === "Surrender" || raw === "SURRENDER") return "SURRENDERED";
        return raw;
      })(),
      routed: normalizeRoutedValue(editData?.routed),
      routed_by: editData?.routed_by || "",
      origin_code:
        editData?.origin_code ||
        (editIndex === undefined
          ? location.state?.mblDetails?.origin_code || ""
          : ""),
      origin_name:
        editData?.origin_name ||
        (editIndex === undefined
          ? location.state?.mblDetails?.origin_name || ""
          : ""),
      destination_code:
        editData?.destination_code ||
        (editIndex === undefined
          ? location.state?.mblDetails?.destination_code || ""
          : ""),
      destination_name:
        editData?.destination_name ||
        (editIndex === undefined
          ? location.state?.mblDetails?.destination_name || ""
          : ""),
      customer_service: editData?.customer_service || "",
      trade: editData?.trade || "Re Export",
      agent_name:
        (editData as { agent_name?: string } | undefined)?.agent_name || "",
      agent_address:
        (editData as { agent_address?: string } | undefined)?.agent_address ||
        "",
      agent_email:
        (editData as { agent_email?: string } | undefined)?.agent_email || "",
      forwarder_id:
        (editData as { forwarder_id?: number | null } | undefined)
          ?.forwarder_id != null
          ? Number((editData as { forwarder_id?: number | null }).forwarder_id)
          : null,
      forwarder_name:
        (editData as { forwarder_name?: string } | undefined)?.forwarder_name ||
        "",
      forwarder_address:
        (editData as { forwarder_address?: string } | undefined)
          ?.forwarder_address || "",
      forwarder_email:
        (editData as { forwarder_email?: string } | undefined)
          ?.forwarder_email || "",
      billing_customer_id:
        (editData as { billing_customer_id?: number | null } | undefined)
          ?.billing_customer_id != null
          ? Number(
              (editData as { billing_customer_id?: number | null })
                .billing_customer_id,
            )
          : null,
      billing_customer_name:
        (editData as { billing_customer_name?: string } | undefined)
          ?.billing_customer_name || "",
      billing_customer_address:
        (editData as { billing_customer_address?: string } | undefined)
          ?.billing_customer_address || "",
      billing_customer_email:
        (editData as { billing_customer_email?: string } | undefined)
          ?.billing_customer_email || "",
      cha_code: (editData as { cha_code?: string })?.cha_code ?? "",
      cha_name: (editData as { cha_name?: string })?.cha_name ?? "",
      cha_address: (editData as { cha_address?: string })?.cha_address ?? "",
      shipper_code: editData?.shipper_code || "", // Will be set when user selects from SearchableSelect
      shipper_name: editData?.shipper_name || "",
      shipper_address: editData?.shipper_address || "",
      shipper_email: editData?.shipper_email || "",
      shipper_state_id:
        editData?.shipper_state_id != null
          ? String(editData.shipper_state_id)
          : "",
      // Preserve consignee id/code for shipment-party Select (like Air Import)
      consignee_code:
        (editData as { consignee_id?: number } | undefined)?.consignee_id !=
        null
          ? String(
              (editData as { consignee_id?: number } | undefined)?.consignee_id,
            )
          : String(editData?.consignee_code || ""),
      consignee_name: editData?.consignee_name || "",
      consignee_address: editData?.consignee_address || "",
      consignee_email: editData?.consignee_email || "",
      notify1_customer_name:
        (editData as { notify1_customer_name?: string })
          ?.notify1_customer_name ??
        editData?.notify_customer1_name ??
        "",
      notify1_customer_address:
        (editData as { notify1_customer_address?: string })
          ?.notify1_customer_address ??
        editData?.notify_customer1_address ??
        "",
      notify1_customer_email:
        (editData as { notify1_customer_email?: string })
          ?.notify1_customer_email ??
        editData?.notify_customer1_email ??
        "",
      notify2_customer_name:
        (editData as { notify2_customer_name?: string })
          ?.notify2_customer_name ?? "",
      notify2_customer_address:
        (editData as { notify2_customer_address?: string })
          ?.notify2_customer_address ?? "",
      notify2_customer_email:
        (editData as { notify2_customer_email?: string })
          ?.notify2_customer_email ?? "",
      commodity_description: editData?.commodity_description || "",
      marks_no: editData?.marks_no || "",
      ...readHousePickupDelivery(editData),
      note: String((editData as { note?: unknown } | undefined)?.note ?? ""),
      sub_item_no:
        (editData as { sub_item_no?: string } | undefined)?.sub_item_no || "",
      ref_no: (editData as { ref_no?: string } | undefined)?.ref_no || "",
      events: initialHousingEvents,
      event_modal_rows: eventsToEventModalRows(initialHousingEvents),
    },
    validate: () => {
      // Validation handled in validateStep functions
      return {};
    },
  });

  // Ignore hydration/auto-fills, then treat later form edits as unsaved changes.
  useEffect(() => {
    skipUnsavedTrackingRef.current = true;
    setHasUnsavedChanges(false);
    const timer = window.setTimeout(() => {
      skipUnsavedTrackingRef.current = false;
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isEditMode, editIndex, editData?.id]);

  useEffect(() => {
    if (skipUnsavedTrackingRef.current || isReadOnly) return;
    setHasUnsavedChanges(true);
  }, [form.values, chargesForm.values, isReadOnly]);

  const openEventsModalFromMenu = useCallback(() => {
    const existing =
      form.values.events.length > 0
        ? form.values.events
        : resolveHousingEventsForHouseForm(
            location.state?.job,
            editData,
            editIndex,
          );
    if (existing.length > 0) {
      form.setFieldValue("events", existing);
      form.setFieldValue("event_modal_rows", [
        ...existing.map((e) => ({
          id: e.id,
          eventType: e.type,
          eventDate: e.date ? new Date(String(e.date)) : null,
        })),
        { id: undefined, eventType: null, eventDate: null },
      ]);
    } else {
      form.setFieldValue("event_modal_rows", [
        { id: undefined, eventType: null, eventDate: null },
      ]);
    }
    setEventsModalOpen(true);
  }, [editData, editIndex, form, location.state?.job]);

  const handleShipperCustomerChange = ({
    value,
    customerName,
    selectionType,
    tempCode,
    originalData,
  }: {
    value: string;
    customerName: string;
    selectionType: CustomerSelectionType;
    tempCode: string | null;
    originalData?: Record<string, unknown> | null;
  }) => {
    const name = toTitleCase(customerName || value || "");
    setShipperSelection({
      selectionType,
      customerName: name,
      tempCode,
    });

    if (!value && selectionType === "master") {
      form.setFieldValue("shipper_code", "");
      form.setFieldValue("shipper_name", "");
      setShipperAddressOptions([]);
      form.setFieldValue("shipper_address", "");
      form.setFieldValue("shipper_email", "");
      form.setFieldValue("shipper_state_id", "");
      return;
    }

    if (selectionType === "master") {
      const previousCode = form.values.shipper_code;
      const previousAddress = form.values.shipper_address;
      const previousEmail = form.values.shipper_email;
      form.setFieldValue("shipper_code", value || "");
      form.setFieldValue("shipper_name", name);

      if (
        value &&
        originalData &&
        (originalData as Record<string, unknown>).addresses_data
      ) {
        const addressesData = (originalData as Record<string, unknown>)
          .addresses_data as Array<{
          id: number;
          address: string;
          email?: string;
          state_id?: number;
          address_type?: string;
        }>;

        const addressOptions = addressesData
          .filter((addr) => addr.address)
          .map((addr) => ({
            value: addr.address,
            label: addr.address,
            email: String(addr.email || ""),
          }));

        const primary =
          addressesData.find(
            (a) => String(a.address_type || "").toUpperCase() === "PRIMARY",
          ) || addressesData[0];

        const keepExisting =
          !!previousAddress && (!previousCode || previousCode === value);
        const matched = keepExisting
          ? addressOptions.find((item) =>
              addressesMatchForSelect(item.value, previousAddress),
            )
          : undefined;

        const optionsWithSaved =
          keepExisting && previousAddress && !matched
            ? [
                {
                  value: previousAddress,
                  label: previousAddress,
                  email: String(previousEmail || ""),
                },
                ...addressOptions,
              ]
            : addressOptions;

        setShipperAddressOptions(optionsWithSaved);

        if (matched) {
          form.setFieldValue("shipper_address", matched.value);
          form.setFieldValue(
            "shipper_email",
            matched.email ||
              previousEmail ||
              getPartyEmail(originalData as Record<string, unknown>) ||
              "",
          );
        } else if (keepExisting && previousAddress) {
          form.setFieldValue("shipper_address", previousAddress);
          if (previousEmail) {
            form.setFieldValue("shipper_email", previousEmail);
          }
        } else if (primary?.address) {
          form.setFieldValue("shipper_address", primary.address);
          form.setFieldValue(
            "shipper_email",
            primary?.email ||
              getPartyEmail(originalData as Record<string, unknown>) ||
              "",
          );
        } else {
          form.setFieldValue("shipper_address", "");
          form.setFieldValue("shipper_email", "");
        }

        const selectedForState =
          (matched
            ? addressesData.find((a) =>
                addressesMatchForSelect(a.address, matched.value),
              )
            : null) || (keepExisting ? null : primary);
        const addrWithState =
          (selectedForState?.state_id != null ? selectedForState : null) ||
          addressesData.find((a: { state_id?: number }) => a.state_id != null);
        if (addrWithState?.state_id != null) {
          form.setFieldValue(
            "shipper_state_id",
            String(addrWithState.state_id),
          );
        } else if (!keepExisting) {
          form.setFieldValue("shipper_state_id", "");
        }
      } else if (!value) {
        setShipperAddressOptions([]);
        form.setFieldValue("shipper_address", "");
        form.setFieldValue("shipper_email", "");
        form.setFieldValue("shipper_state_id", "");
      }
      return;
    }

    // Free-text / temp shipper: keep typed name in payload even when not in master
    form.setFieldValue(
      "shipper_code",
      selectionType === "temp" ? tempCode || value || "" : "",
    );
    form.setFieldValue("shipper_name", name);
    setShipperAddressOptions([]);
    form.setFieldValue("shipper_state_id", "");

    if (selectionType === "temp" && originalData) {
      const addr = String(originalData.address || "").trim();
      const email = String(originalData.email || "").trim();
      form.setFieldValue("shipper_address", addr);
      form.setFieldValue("shipper_email", email);
    } else if (selectionType === "freeText") {
      if (!name.trim()) {
        form.setFieldValue("shipper_address", "");
        form.setFieldValue("shipper_email", "");
      }
    }
  };

  useEffect(() => {
    if (location.state?.openEventsModal) {
      openEventsModalFromMenu();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addEventRow = () => {
    form.insertListItem("event_modal_rows", {
      id: undefined,
      eventType: null,
      eventDate: null,
    });
  };

  const updateEventRow = (
    index: number,
    field: "eventType" | "eventDate",
    value: string | Date | null,
  ) => {
    form.setFieldValue(`event_modal_rows.${index}.${field}`, value);
  };

  const removeEventRow = (index: number) => {
    if (form.values.event_modal_rows.length > 1) {
      form.removeListItem("event_modal_rows", index);
    }
  };

  const handleSubmitEventsModal = () => {
    const rows = form.values.event_modal_rows;
    const toAdd: Array<{ id?: number; type: string; date: string }> = [];

    for (const row of rows) {
      if (row.eventType && row.eventDate) {
        const item: { id?: number; type: string; date: string } = {
          type: row.eventType,
          date:
            row.eventDate instanceof Date
              ? row.eventDate.toISOString().split("T")[0]
              : String(row.eventDate),
        };
        if (row.id != null) {
          item.id = typeof row.id === "number" ? row.id : Number(row.id);
        }
        toAdd.push(item);
      }
    }

    form.setFieldValue("events", toAdd);
    form.setFieldValue("event_modal_rows", [
      { id: undefined, eventType: null, eventDate: null },
    ]);
    setEventsModalOpen(false);
  };

  // Memoize additionalParams to prevent SearchableSelect from recreating fetchData on every render
  const seaTransportParams = useMemo(() => ({ transport_mode: "SEA" }), []);

  // Auto-calculate chargeable weight when gross weight or volume changes
  const cargoGrossWeights = cargoDetails.map((c) => c.gross_weight).join(",");
  const cargoVolumes = cargoDetails.map((c) => c.volume).join(",");

  useEffect(() => {
    const updatedCargoDetails = cargoDetails.map((cargo) => {
      const chargeableWeight = calculateChargeableWeight(
        cargo.gross_weight,
        cargo.volume,
      );
      // Only update if chargeable_weight changed
      if (
        houseCargoWeightValuesEqual(cargo.chargeable_weight, chargeableWeight)
      ) {
        return cargo;
      }
      return {
        ...cargo,
        chargeable_weight: isPositiveHouseCargoWeight(chargeableWeight)
          ? chargeableWeight
          : null,
      };
    });

    // Only update if there are actual changes
    const hasChanges = updatedCargoDetails.some(
      (cargo, index) =>
        cargo.chargeable_weight !== cargoDetails[index]?.chargeable_weight,
    );

    if (hasChanges) {
      setCargoDetails(updatedCargoDetails);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargoGrossWeights, cargoVolumes, calculateChargeableWeight]);

  // When charge currency matches branch currency, ROE must always be 1
  const chargeCurrenciesKey = chargesForm.values.charges
    .map((c) => `${c.currency ?? ""}|${c.currency_id ?? ""}`)
    .join("|");
  useEffect(() => {
    const currencyArr = (currencyData ?? []) as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    let changed = false;
    const updatedCharges = chargesForm.values.charges.map((charge) => {
      if (isChargeBaseCurrencyFor(charge, currencyArr) && charge.roe !== 1) {
        changed = true;
        return { ...charge, roe: 1 };
      }
      return charge;
    });
    if (changed) chargesForm.setValues({ charges: updatedCharges });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargeCurrenciesKey, currencyData]);

  useEffect(() => {
    const currencyArr = (currencyData ?? []) as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    chargesForm.values.charges.forEach((charge, index) => {
      if (!charge.currency_id || charge.roe != null) return;
      if (isChargeBaseCurrencyFor(charge, currencyArr)) return;
      const code = resolveCurrencyCode(charge, currencyArr);
      if (!code) return;
      void ensureRoeForCurrency(code).then((roe) => {
        if (chargesForm.values.charges[index]?.roe == null) {
          chargesForm.setFieldValue(`charges.${index}.roe`, roe);
        }
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargeCurrenciesKey, currencyData]);
  const costChargeCurrenciesKey = chargesForm.values.charges
    .map((c) => `${c.cost_currency ?? ""}|${c.cost_currency_id ?? ""}`)
    .join("|");
  // When cost currency matches branch currency, cost ROE must always be 1
  useEffect(() => {
    const currencyArr = (currencyData ?? []) as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    let changed = false;
    const updatedCharges = chargesForm.values.charges.map((charge) => {
      if (
        isChargeBaseCurrencyFor(
          {
            currency: charge.cost_currency,
            currency_id: charge.cost_currency_id,
          },
          currencyArr,
        ) &&
        charge.cost_roe !== 1
      ) {
        changed = true;
        return { ...charge, cost_roe: 1 };
      }
      return charge;
    });
    if (changed) chargesForm.setValues({ charges: updatedCharges });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [costChargeCurrenciesKey, currencyData]);

  useEffect(() => {
    const currencyArr = (currencyData ?? []) as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    chargesForm.values.charges.forEach((charge, index) => {
      if (!charge.cost_currency_id || charge.cost_roe != null) return;
      const costCharge = {
        currency: charge.cost_currency,
        currency_id: charge.cost_currency_id,
      };
      if (isChargeBaseCurrencyFor(costCharge, currencyArr)) return;
      const code = resolveCurrencyCode(costCharge, currencyArr);
      if (!code) return;
      void ensureRoeForCurrency(code).then((roe) => {
        if (chargesForm.values.charges[index]?.cost_roe == null) {
          chargesForm.setFieldValue(`charges.${index}.cost_roe`, roe);
        }
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [costChargeCurrenciesKey, currencyData]);


  // Auto-calculate amount, sell_local_amount, cost_local_amount when amount_per_unit, roe, or no_of_unit changes
  // Formula: amount = no_of_unit * amount_per_unit
  //          total_cost = unit_cost * no_of_unit
  //          sell_local_amount = amount * roe
  //          cost_local_amount = total_cost * roe
  const chargeCalculationKeys = chargesForm.values.charges
    .map(
      (c) =>
        `${c.roe ?? ""}_${c.cost_roe ?? ""}_${c.no_of_unit ?? ""}_${c.amount_per_unit ?? ""}_${c.unit_cost ?? ""}_${c.total_cost ?? ""}`,
    )
    .join(",");
  const chargeAmounts = chargesForm.values.charges
    .map((c) => c.amount)
    .join(",");

  useEffect(() => {
    const updatedCharges = chargesForm.values.charges.map((charge) => {
      const next = { ...charge };

      // Calculate: amount = no_of_unit * amount_per_unit (0 allowed)
      if (
        charge.amount_per_unit !== null &&
        charge.amount_per_unit !== undefined
      ) {
        const noOfUnit =
          charge.no_of_unit !== null && charge.no_of_unit !== undefined
            ? charge.no_of_unit
            : 0;
        const calculatedAmount = clampCurrencyMoneyAmountBound(
          noOfUnit * charge.amount_per_unit,
        );
        if (calculatedAmount !== next.amount) {
          next.amount = calculatedAmount;
        }
      }

      // Calculate: total_cost = unit_cost * no_of_unit (0 allowed)
      if (charge.unit_cost !== null && charge.unit_cost !== undefined) {
        const noOfUnit =
          charge.no_of_unit !== null && charge.no_of_unit !== undefined
            ? charge.no_of_unit
            : 0;
        const calculatedTotalCost = clampCurrencyMoneyAmountBound(
          noOfUnit * charge.unit_cost,
        );
        if (calculatedTotalCost !== next.total_cost) {
          next.total_cost = calculatedTotalCost;
        }
      }

      // Calculate: sell_local_amount = amount * roe (0 allowed)
      if (next.amount != null && next.roe != null && next.roe > 0) {
        const calculatedSellLocal = next.amount * next.roe;
        if (calculatedSellLocal !== next.sell_local_amount) {
          next.sell_local_amount = calculatedSellLocal;
        }
      } else if (next.sell_local_amount != null) {
        next.sell_local_amount = null;
      }

      const costRoeForLocal = next.cost_roe;
      if (next.total_cost != null && costRoeForLocal != null && costRoeForLocal > 0) {
        const calculatedCostLocal = next.total_cost * costRoeForLocal;
        if (calculatedCostLocal !== next.cost_local_amount) {
          next.cost_local_amount = calculatedCostLocal;
        }
      } else if (next.cost_local_amount != null) {
        next.cost_local_amount = null;
      }

      return next;
    });

    const hasChanges = updatedCharges.some((charge, index) => {
      const orig = chargesForm.values.charges[index];
      return (
        charge.amount !== orig?.amount ||
        charge.total_cost !== orig?.total_cost ||
        charge.sell_local_amount !== orig?.sell_local_amount ||
        charge.cost_local_amount !== orig?.cost_local_amount
      );
    });

    if (hasChanges) {
      chargesForm.setValues({ charges: updatedCharges });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chargeCalculationKeys, chargeAmounts]);

  // Salespersons data query
  const { data: rawSalespersonsData = [] } = useQuery({
    queryKey: ["salespersons", ""],
    queryFn: () => fetchSalespersons(""),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    enabled: true,
  });

  // Format salespersons data
  const salespersonsData = useMemo(() => {
    const response = rawSalespersonsData as SalespersonsResponse;
    if (
      !response?.data ||
      !Array.isArray(response.data) ||
      !response.data.length
    )
      return [];

    return response.data.map((item) => ({
      value: item.sales_person ? String(item.sales_person) : "",
      label: item.sales_person,
      sales_coordinator: item.sales_coordinator || "",
      customer_service: item.customer_service || "",
    }));
  }, [rawSalespersonsData]);

  // Format currency data: value = id, label = currency_code (for payload we send currency_id)
  const currencyOptions = useMemo(() => {
    if (!Array.isArray(currencyData)) return [];
    const data = currencyData as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    return data.map((item) => {
      const code = item.currency_code ?? item.code ?? "";
      const id = item.id != null ? String(item.id) : "";
      return { value: id || code, label: code || id || "" };
    });
  }, [currencyData]);

  const unitOptions = useMemo(
    () => buildJobUnitOptions(unitDataRaw),
    [unitDataRaw],
  );

  const bookingCargoForCharges = useMemo(
    () => toBookingCargoForNoOfUnits(cargoDetails),
    [cargoDetails],
  );

  const jobChargeNoOfUnitContext = useMemo((): JobChargeNoOfUnitContext => {
    const containerDetails =
      (location.state
        ?.containerDetails as JobChargeNoOfUnitContext["containerDetails"]) ??
      [];
    return {
      containerDetails,
      jobCargoDetails: cargoDetails.map((cargo) => ({
        container_number: cargo.container_number,
        no_of_packages: cargo.no_of_packages,
      })),
    };
  }, [cargoDetails, location.state?.containerDetails]);

  const cargoNoOfUnitsSyncKey = useMemo(
    () =>
      buildJobChargeNoOfUnitsSyncKey(
        jobService,
        bookingCargoForCharges,
        jobChargeNoOfUnitContext,
      ),
    [jobService, bookingCargoForCharges, jobChargeNoOfUnitContext],
  );

  useEffect(() => {
    if (!jobService || !unitOptions.length) return;
    const updated = syncJobChargesWithCargoNoOfUnits(
      chargesForm.values.charges,
      jobService,
      bookingCargoForCharges,
      unitOptions,
      jobChargeNoOfUnitContext,
    );
    if (updated) {
      chargesForm.setValues({ charges: updated });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargoNoOfUnitsSyncKey, jobService, unitOptions]);

  useEffect(() => {
    if (!unitOptions.length || !jobService) return;
    const updated = mapJobChargesWithUnits(
      chargesForm.values.charges,
      jobService,
      bookingCargoForCharges,
      unitOptions,
      jobChargeNoOfUnitContext,
    );
    if (updated) {
      chargesForm.setValues({ charges: updated });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    unitOptions,
    jobService,
    bookingCargoForCharges,
    jobChargeNoOfUnitContext,
  ]);

  // Format container numbers from location state into dropdown options
  const containerNumberOptions = useMemo(() => {
    const containerNumbers = location.state?.containerNumbers || [];
    if (!Array.isArray(containerNumbers)) return [];
    return containerNumbers
      .filter((no) => no && String(no).trim() !== "")
      .map((no) => ({
        value: String(no),
        label: String(no),
      }));
  }, [location.state?.containerNumbers]);

  // Auto-set routed_by when routed is "self" and user data is available
  useEffect(() => {
    if (
      form.values.routed === "self" &&
      user?.full_name &&
      !form.values.routed_by
    ) {
      form.setFieldValue("routed_by", user.full_name);
    }
  }, [form.values.routed, user?.full_name, form]);

  // Clear routed_by when routed changes to something other than "agent" or "self"
  useEffect(() => {
    if (
      form.values.routed &&
      form.values.routed !== "agent" &&
      form.values.routed !== "self"
    ) {
      form.setFieldValue("routed_by", "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.routed]);

  // Trade dropdown options (not used for export pages - trade is always "Export")
  const tradeOptions = [
    { value: "Import", label: "Import" },
    { value: "Transshipment", label: "Transshipment" },
    { value: "Re Export", label: "Re Export" },
  ];

  // Ensure trade is always "Re Export" for export pages
  useEffect(() => {
    if (form.values.trade !== "Re Export") {
      form.setFieldValue("trade", "Re Export");
    }
  }, [form.values.trade]);

  // Function to update Trade field based on destination comparison
  const updateTradeField = (hblDestinationCode: string) => {
    console.log("🔄 updateTradeField called with:", hblDestinationCode);
    const mblDestinationCode =
      location.state?.mblDetails?.destination_code || "";

    console.log("🔍 updateTradeField comparison:", {
      hblDestinationCode,
      mblDestinationCode,
      currentTradeValue: form.values.trade,
    });

    // Only update if both destinations exist
    if (hblDestinationCode && mblDestinationCode) {
      // Compare HBL destination with MBL destination
      const newTradeValue =
        hblDestinationCode === mblDestinationCode ? "Import" : "Transshipment";

      console.log("💡 updateTradeField calculated value:", newTradeValue);

      if (form.values.trade !== newTradeValue) {
        form.setFieldValue("trade", newTradeValue);
      }
    } else if (!hblDestinationCode && form.values.trade) {
      // Clear trade if HBL destination is cleared
      console.log("🧹 updateTradeField clearing Trade");
      form.setFieldValue("trade", "");
    }
  };

  // Auto-update Trade field whenever HBL destination or MBL destination changes
  useEffect(() => {
    console.log("🔄 useEffect triggered for Trade update:", {
      destinationCode: form.values.destination_code,
      mblDestinationCode: location.state?.mblDetails?.destination_code,
      currentTradeValue: form.values.trade,
    });
    updateTradeField(form.values.destination_code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.values.destination_code,
    location.state?.mblDetails?.destination_code,
  ]);

  // Auto-set HBL origin and destination from MBL in create mode
  useEffect(() => {
    if (!isEditMode && location.state?.mblDetails) {
      const mblOriginCode = location.state.mblDetails.origin_code || "";
      const mblOriginName = location.state.mblDetails.origin_name || "";
      const mblDestinationCode =
        location.state.mblDetails.destination_code || "";
      const mblDestinationName =
        location.state.mblDetails.destination_name || "";

      // Set origin if not already set
      if (mblOriginCode && !form.values.origin_code) {
        form.setFieldValue("origin_code", mblOriginCode);
        if (mblOriginName) {
          form.setFieldValue("origin_name", mblOriginName);
        }
      }

      // Set destination if not already set
      if (mblDestinationCode && !form.values.destination_code) {
        form.setFieldValue("destination_code", mblDestinationCode);
        if (mblDestinationName) {
          form.setFieldValue("destination_name", mblDestinationName);
        }
        // Also trigger Trade update when destination is auto-set
        updateTradeField(mblDestinationCode);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, location.state?.mblDetails]);

  // Auto-update house Agent name/address from MBL origin agent
  useEffect(() => {
    if (isChaMode) return;
    const mblDetails = location.state?.mblDetails;
    if (!mblDetails) return;

    const mblOriginAgent = mblDetails.origin_agent || ""; // This is the customer_code
    const mblOriginAgentName = mblDetails.origin_agent_name || ""; // This is the customer_name
    const mblOriginAgentData = mblDetails.origin_agent_data as
      Record<string, unknown> | null | undefined;

    console.log("🔍 MBL Origin Agent Auto-fill:", {
      mblOriginAgent,
      mblOriginAgentName,
      hasMblOriginAgentData: !!mblOriginAgentData,
      mblOriginAgentData,
      addressesData: mblOriginAgentData?.addresses_data,
      fullMblDetails: mblDetails,
      isEditMode,
      currentAgentName: form.values.agent_name,
    });

    // In create mode: always set from MBL if available
    // In edit mode: only set if not already set (to preserve user edits)
    if (mblOriginAgent && mblOriginAgent.trim() !== "") {
      // Auto-set HBL origin agent name from MBL origin agent name
      if (mblOriginAgentName && mblOriginAgentName.trim() !== "") {
        // Only set if not already set in edit mode, or always in create mode
        if (!isEditMode || !form.values.agent_name) {
          form.setFieldValue("agent_name", mblOriginAgentName);
        }
      } else if (
        mblOriginAgentData &&
        (mblOriginAgentData as Record<string, unknown>).customer_name
      ) {
        // Fallback: try to get customer_name from origin_agent_data
        const customerName = (mblOriginAgentData as Record<string, unknown>)
          .customer_name as string;
        if (customerName && customerName.trim() !== "") {
          // Only set if not already set in edit mode, or always in create mode
          if (!isEditMode || !form.values.agent_name) {
            form.setFieldValue("agent_name", customerName);
          }
        }
      }

      // Auto-set HBL origin agent address from MBL
      // Priority: 1. mblDetails.origin_agent_address (direct field), 2. addresses_data from origin_agent_data
      const mblOriginAgentAddress = mblDetails.origin_agent_address as
        string | undefined;

      if (mblOriginAgentAddress && mblOriginAgentAddress.trim() !== "") {
        // Use direct origin_agent_address field from mblDetails if available
        // Only set if not already set in edit mode, or always in create mode
        if (!isEditMode || !form.values.agent_address) {
          console.log(
            "✅ Setting HBL origin agent address from mblDetails.origin_agent_address:",
            mblOriginAgentAddress,
          );
          form.setFieldValue("agent_address", mblOriginAgentAddress);
        }
      } else if (mblOriginAgentData && mblOriginAgentData.addresses_data) {
        // Fallback: Check if addresses_data exists and is an array
        const addressesData = Array.isArray(mblOriginAgentData.addresses_data)
          ? (mblOriginAgentData.addresses_data as Array<{
              id: number;
              address: string;
            }>)
          : null;

        console.log("📍 Processed Addresses Data:", addressesData);

        // Auto-select the first address if available
        if (
          addressesData &&
          addressesData.length > 0 &&
          addressesData[0].address
        ) {
          const firstAddress = addressesData[0].address;
          // Only set if not already set in edit mode, or always in create mode
          if (!isEditMode || !form.values.agent_address) {
            console.log(
              "✅ Setting HBL origin agent address from addresses_data:",
              firstAddress,
            );
            form.setFieldValue("agent_address", firstAddress);
          }
        } else {
          console.log("⚠️ No valid address found in addresses_data");
          // Clear address if no addresses_data available (only in create mode)
          if (!isEditMode) {
            form.setFieldValue("agent_address", "");
          }
        }
      } else {
        console.log("⚠️ No mblOriginAgentData or addresses_data found");
        // Clear address if no origin_agent_data (only in create mode)
        if (!isEditMode) {
          form.setFieldValue("agent_address", "");
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // Auto-set routed_by to MBL origin agent name when routed is "agent"
  useEffect(() => {
    if (form.values.routed === "agent") {
      const mblDetails = location.state?.mblDetails;
      if (!mblDetails) return;

      // Get origin agent name from mblDetails
      // origin_agent_name is the customer_name (name) for display
      let mblOriginAgentName = mblDetails.origin_agent_name || "";

      // If origin_agent_name is empty, try to get it from origin_agent_data
      if (!mblOriginAgentName && mblDetails.origin_agent_data) {
        const originAgentData = mblDetails.origin_agent_data as Record<
          string,
          unknown
        >;
        // Try to get customer_name from origin_agent_data
        mblOriginAgentName = (originAgentData.customer_name as string) || "";
      }

      if (mblOriginAgentName && mblOriginAgentName.trim() !== "") {
        // Auto-set routed_by to MBL origin agent name if not already set or if MBL origin agent changed
        if (
          !form.values.routed_by ||
          form.values.routed_by !== mblOriginAgentName
        ) {
          form.setFieldValue("routed_by", mblOriginAgentName);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.values.routed,
    location.state?.mblDetails?.origin_agent_name,
    location.state?.mblDetails?.origin_agent_data,
  ]);

  // Validate step 1 - Validate required fields
  const validateStep1 = () => {
    const errors: Record<string, string> = {};

    if (!form.values.hbl_number?.trim()) {
      errors.hbl_number = "HBL No is required";
    }
    if (!form.values.origin_code?.trim()) {
      errors.origin_code = "Origin is required";
    }
    if (!form.values.destination_code?.trim()) {
      errors.destination_code = "Destination is required";
    }
    if (!form.values.trade?.trim()) {
      errors.trade = "Trade is required";
    }
    if (!form.values.shipment_terms_code?.trim()) {
      errors.shipment_terms_code = "Shipment Terms is required";
    }
    if (!form.values.routed?.trim()) {
      errors.routed = "Routed is required";
    }
    if (!form.values.routed_by?.trim()) {
      errors.routed_by = "Routed By is required";
    }

    if (Object.keys(errors).length > 0) {
      form.setErrors(errors);
      return false;
    }
    return true;
  };

  // Validate step 2 - Validate required fields and email format
  const validateStep2 = () => {
    const errors: Record<string, string> = {};

    if (!form.values.shipper_name?.trim()) {
      errors.shipper_name = "Shipper Name is required";
    }
    if (!form.values.consignee_name?.trim()) {
      errors.consignee_name = "Consignee Name is required";
    }
    if (!form.values.billing_customer_name?.trim()) {
      errors.billing_customer_name = "Billing Customer Name is required";
    }
    // Email validations
    if (
      form.values.shipper_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.values.shipper_email)
    ) {
      errors.shipper_email = "Invalid email format";
    }
    if (
      form.values.consignee_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.values.consignee_email)
    ) {
      errors.consignee_email = "Invalid email format";
    }
    if (
      form.values.agent_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.values.agent_email)
    ) {
      errors.agent_email = "Invalid email format";
    }
    if (
      form.values.notify1_customer_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.values.notify1_customer_email)
    ) {
      errors.notify1_customer_email = "Invalid email format";
    }
    if (
      form.values.notify2_customer_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.values.notify2_customer_email)
    ) {
      errors.notify2_customer_email = "Invalid email format";
    }

    if (Object.keys(errors).length > 0) {
      form.setErrors(errors);
      return false;
    }
    return true;
  };

  // Validate step 3 - Cargo Details
  // Mandatory validations apply to both create and edit modes
  const validateStep3 = () => {
    const newErrors: Record<number, Record<string, string>> = {};
    let hasErrors = false;

    cargoDetails.forEach((cargo, index) => {
      const cargoError: Record<string, string> = {};

      // Mandatory fields: container_number, no_of_packages, gross_weight, volume
      if (!cargo.container_number || cargo.container_number.trim() === "") {
        cargoError.container_number = "Container Number is required";
        hasErrors = true;
      }
      if (cargo.no_of_packages === null || cargo.no_of_packages === undefined) {
        cargoError.no_of_packages = "No of Packages is required";
        hasErrors = true;
      }
      if (cargo.gross_weight === null || cargo.gross_weight === undefined) {
        cargoError.gross_weight = "Gross Weight is required";
        hasErrors = true;
      }
      if (cargo.volume === null || cargo.volume === undefined) {
        cargoError.volume = "Volume is required";
        hasErrors = true;
      }

      if (Object.keys(cargoError).length > 0) {
        newErrors[index] = cargoError;
      }
    });

    setCargoErrors(newErrors);

    if (hasErrors) {
      return false;
    }
    return true;
  };

  // Validate step 4 - Charges (optional; only rows with user-entered data are validated/sent)
  const validateStep4 = () => {
    const currencyArr = (currencyData ?? []) as {
      id?: number;
      code?: string;
      currency_code?: string;
    }[];
    const result = validateMeaningfulHouseCharges(
      chargesForm.values.charges,
      (charge) =>
        validateRoeField(
          resolveCurrencyCode(charge, currencyArr),
          charge.roe,
          charge.currency_id,
        ),
      {
        roeCannotBeOneField: ROE_CANNOT_BE_ONE_FIELD,
        roeCannotBeOneToast: ROE_CANNOT_BE_ONE_TOAST,
        validateCostRoe: (charge) =>
          validateRoeField(
            resolveCurrencyCode(
              {
                currency: charge.cost_currency,
                currency_id: String(charge.cost_currency_id ?? ""),
              },
              currencyArr,
            ),
            charge.cost_roe,
            String(charge.cost_currency_id ?? ""),
          ),
      },
    );

    setChargeErrors(result.errors);

    if (!result.valid) {
      if (result.roeToastMessage) {
        ToastNotification({
          type: "error",
          message: result.roeToastMessage,
        });
      } else {
        ToastNotification({
          type: "error",
          message: "Please fill all mandatory fields.",
        });
      }
      return false;
    }
    return true;
  };

  const notifyMandatoryFieldsMissing = () => {
    ToastNotification({
      type: "error",
      message: "Please fill all mandatory fields.",
    });
  };

  // Handle next step
  const handleNext = () => {
    if (active === 0) {
      if (validateStep1()) {
        setActive(1);
      }
    } else if (active === 1) {
      if (validateStep2()) {
        setActive(2);
      }
    } else if (active === 2) {
      // Step 3: Validate cargo details before proceeding to Step 4
      if (validateStep3()) {
        setActive(3);
      }
    } else if (active === 3) {
      // Navigate to Accounts in edit mode; save stays on top Update
      if (isEditMode && validateStep4()) {
        setActive(4);
      }
    }
  };

  // Handle previous step
  const handlePrev = () => {
    if (active > 0) {
      setActive(active - 1);
    }
  };

  /** Builds the housing list from the current form (events, cargo, charges) for sync with Job Create. */
  const buildUpdatedHousingDetailsFromForm = () => {
    // Get container details to map container_number to container_id
    const containerDetails = location.state?.containerDetails || [];
    const containerNumbers = location.state?.containerNumbers || [];

    // Prepare cargo details with container_no (create) or container_id (edit)
    const cargoDetailsForPayload = cargoDetails.map((cargo, idx) => {
      // Keep the raw UI fields separate
      const {
        container_number, // UI field selected by user
        container_id, // maybe pre-populated in edit mode
        id, // cargo id (only present in editData)
        package_type,
        no_of_packages,
        gross_weight,
        volume,
        haz,
        un_no,
        class_name,
        pkg_group,
      } = cargo as any;

      // Try to find matching container object (from containerDetails) by container_no
      const matchedContainer = containerDetails.find(
        (c: Record<string, unknown>) =>
          c.container_no === container_number ||
          // Also allow matching by index if containerNumbers are aligned
          (Array.isArray(containerNumbers) &&
            containerNumbers[idx] === container_number),
      );

      // Build base payload common to create/edit
      const hazValue = typeof haz === "boolean" ? haz : null;

      const basePayload: Record<string, unknown> = {
        no_of_packages: no_of_packages ?? null,
        gross_weight: formatHouseCargoWeightForPayload(gross_weight),
        volume: formatHouseCargoWeightForPayload(volume),
        chargeable_weight: formatHouseCargoChargeableForPayload(
          gross_weight,
          volume,
          "ocean",
        ),
        haz: hazValue,
        un_no: hazValue === true ? un_no || null : null,
        class_name: hazValue === true ? class_name || null : null,
        pkg_group: hazValue === true ? pkg_group || null : null,
        // Keep package_type for in-memory Job Create state; API uses package_type_code
        package_type: normalizePackageTypeCode(package_type) || "",
        package_type_code: normalizePackageTypeCode(package_type) || null,
      };

      // Include id only when editing and id exists
      if (isEditMode && id !== undefined && id !== null) {
        basePayload.id = typeof id === "number" ? id : Number(id);
      }

      // Always include container_no in the payload (from container_number)
      if (container_number) {
        (basePayload as any).container_no = String(container_number);
      }

      // Also include container_id when available (for edit mode or when container is matched)
      // Resolve container id from cargo or matched container (both edit/create)
      const resolvedContainerId =
        container_id !== undefined && container_id !== null
          ? typeof container_id === "number"
            ? container_id
            : Number(container_id)
          : matchedContainer?.id !== undefined && matchedContainer?.id !== null
            ? typeof matchedContainer.id === "number"
              ? matchedContainer.id
              : Number(matchedContainer.id)
            : undefined;

      if (resolvedContainerId !== undefined) {
        (basePayload as any).container_id = resolvedContainerId;
      }

      return basePayload;
    });

    // Prepare charges payload - include id only in edit mode, charge_id, supplier_code for API
    const meaningfulCharges = getMeaningfulHouseCharges(
      chargesForm.values.charges,
    );
    const chargesForPayload =
      meaningfulCharges.length === 0
        ? []
        : meaningfulCharges.map((charge) => ({
            ...(isEditMode &&
              charge.id && {
                id:
                  typeof charge.id === "number" ? charge.id : Number(charge.id),
              }),
            charge_id: resolveHouseChargeMasterId(charge.charge_id, charge.id),
            charge_name: charge.charge_name,
            pp_cc: charge.pp_cc,
            unit_id: charge.unit_id || undefined,
            unit_code: charge.unit_code,
            currency_id: charge.currency_id || undefined,
            currency: charge.currency,
            no_of_unit: parseNoOfUnitForPayload(charge.no_of_unit),
            roe: roundRoeForPayload(charge.roe) ?? null,
            cost_currency_id: charge.cost_currency_id || undefined,
            cost_currency: charge.cost_currency,
            cost_roe: roundRoeForPayload(charge.cost_roe) ?? null,
            amount_per_unit:
              roundMoneyToDecimals(charge.amount_per_unit) ?? null,
            amount: roundMoneyToDecimals(charge.amount) ?? null,
            sell_local_amount:
              roundLocalMoneyToDecimals(charge.sell_local_amount) ?? null,
            unit_cost: roundMoneyToDecimals(charge.unit_cost) ?? null,
            total_cost: roundMoneyToDecimals(charge.total_cost) ?? null,
            cost_local_amount:
              roundLocalMoneyToDecimals(charge.cost_local_amount) ?? null,
            supplier_code: charge.supplier_code || null,
            supplier_name: charge.supplier_name ?? null,
          }));

    // Prepare housing detail object
    const housingDetail = {
      // Include id and shipment_id when editing (for update operations)
      ...(isEditMode &&
        editData?.id && {
          id:
            typeof editData.id === "number" ? editData.id : Number(editData.id),
        }),
      ...(isEditMode &&
        editData?.shipment_id && { shipment_id: editData.shipment_id }),
      ...((editData as { booking_id?: number | null } | undefined)
        ?.booking_id != null && {
        booking_id: (editData as { booking_id?: number | null }).booking_id,
      }),
      hbl_number: form.values.hbl_number,
      house_date: form.values.house_date
        ? dayjs(form.values.house_date).format("YYYY-MM-DD")
        : null,
      ...formatChaHouseBlPayload(form.values),
      shipment_terms_code: form.values.shipment_terms_code,
      shipment_terms_name: form.values.shipment_terms_name,
      pp_cc: form.values.pp_cc || "Collect",
      bl_type: form.values.bl_type || "",
      routed: form.values.routed,
      routed_by: form.values.routed_by,
      origin_code: form.values.origin_code,
      origin_name: form.values.origin_name,
      destination_code: form.values.destination_code,
      destination_name: form.values.destination_name,
      customer_service: form.values.customer_service,
      trade: form.values.trade,
      agent_name: form.values.agent_name,
      agent_address: form.values.agent_address,
      agent_email: form.values.agent_email,
      forwarder_id: form.values.forwarder_id ?? null,
      forwarder_name: form.values.forwarder_name || "",
      forwarder_address: form.values.forwarder_address || "",
      forwarder_email: form.values.forwarder_email || "",
      billing_customer_id: form.values.billing_customer_id ?? null,
      billing_customer_name: form.values.billing_customer_name || "",
      billing_customer_address: form.values.billing_customer_address || "",
      billing_customer_email: form.values.billing_customer_email || "",
      cha_name: form.values.cha_name,
      cha_address: form.values.cha_address,
      shipper_code: form.values.shipper_code,
      shipper_name: form.values.shipper_name,
      shipper_address: form.values.shipper_address,
      shipper_email: form.values.shipper_email,
      ...buildShipperTempPayloadFields(shipperSelection),
      shipper_state_id: form.values.shipper_state_id
        ? Number(form.values.shipper_state_id)
        : ((
            editData as
              { shipment_id?: string; shipper_state_id?: number } | undefined
          )?.shipper_state_id ?? null),
      shipment_id:
        (editData as { shipment_id?: string } | undefined)?.shipment_id ?? null,
      consignee_name: form.values.consignee_name,
      consignee_address: form.values.consignee_address,
      consignee_email: form.values.consignee_email,
      notify1_customer_name: form.values.notify1_customer_name,
      notify1_customer_address: form.values.notify1_customer_address,
      notify1_customer_email: form.values.notify1_customer_email,
      notify2_customer_name: form.values.notify2_customer_name,
      notify2_customer_address: form.values.notify2_customer_address,
      notify2_customer_email: form.values.notify2_customer_email,
      commodity_description: form.values.commodity_description,
      marks_no: form.values.marks_no,
      ...housePickupDeliveryPayload(form.values),
      note: form.values.note || "",
      sub_item_no: form.values.sub_item_no,
      ref_no: form.values.ref_no,
      events: form.values.events ?? [],
      cargo_details: cargoDetailsForPayload,
      charges: chargesForPayload,
      ...(isLclShipment
        ? dimensionDetailsForPayload("LCL", dimensions, dimensionUnit)
        : {}),
      ...pickHouseDocumentFields(housePageDocuments.getNavigationState()),
    };

    // Update existing housing details
    let updatedHousingDetails: typeof existingHousingDetails;

    if (isEditMode && editIndex !== undefined) {
      // Deep clone existing list (prevents stale nested references)
      updatedHousingDetails = JSON.parse(
        JSON.stringify(existingHousingDetails),
      );

      // Safely replace the updated house
      updatedHousingDetails[editIndex] = {
        ...updatedHousingDetails[editIndex],
        ...housingDetail,
        pp_cc: form.values.pp_cc || "Collect",
        cargo_details: [...housingDetail.cargo_details], // ensure fresh arrays
        charges: [...housingDetail.charges],
      };
    } else {
      // Creating a new HBL (simple append)
      updatedHousingDetails = [
        ...existingHousingDetails,
        {
          ...housingDetail,
          cargo_details: [...housingDetail.cargo_details],
          charges: [...housingDetail.charges],
        },
      ];
    }

    return updatedHousingDetails;
  };

  const navigateToJobWithHousingList = (
    updatedHousingDetails: typeof existingHousingDetails,
  ) => {
    const isInEditMode = location.state?.job && location.state.job.id;
    const navigatePath = isViewOnly
      ? `${jobModuleBasePath}/view`
      : isInEditMode
        ? `${jobModuleBasePath}/edit`
        : `${jobModuleBasePath}/create`;

    navigate(navigatePath, {
      state: {
        fromHouseCreate: true,
        housingDetails: updatedHousingDetails,
        ...(isViewOnly && { viewMode: true, actionType: "view" }),
        ...(location.state?.fromGlobalSearch && {
          fromGlobalSearch: location.state.fromGlobalSearch,
        }),
        ...(location.state?.job && {
          job: {
            ...location.state.job,
            housing_details: updatedHousingDetails,
          },
        }),
        ...(location.state?.mblDetails && {
          mblDetails: location.state.mblDetails,
        }),
        ...(location.state?.carrierDetails && {
          carrierDetails: location.state.carrierDetails,
        }),
        ...(location.state?.routings && {
          routings: location.state.routings,
        }),
        ...(location.state?.containerNumbers && {
          containerNumbers: location.state.containerNumbers,
        }),
        ...(location.state?.containerDetails && {
          containerDetails: location.state.containerDetails,
        }),
        ...(location.state?.estimates && {
          estimates: location.state.estimates,
        }),
        ...spreadMasterDocumentsNavState(
          location.state as Record<string, unknown> | undefined,
        ),
      },
    });
  };

  const [isSavingHouse, setIsSavingHouse] = useState(false);

  const validateAllStepsBeforeSave = (): boolean => {
    if (!validateStep1()) {
      notifyMandatoryFieldsMissing();
      setActive(0);
      return false;
    }
    if (!validateStep2()) {
      notifyMandatoryFieldsMissing();
      setActive(1);
      return false;
    }
    if (!validateStep3()) {
      notifyMandatoryFieldsMissing();
      setActive(2);
      return false;
    }
    if (!validateStep4()) {
      setActive(3);
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (isViewOnly) return;
    if (!validateAllStepsBeforeSave()) return;
    const updatedHousingDetails = buildUpdatedHousingDetailsFromForm();
    const jobId = resolveHouseJobIdFromLocationState(location.state);

    // Job not persisted yet — keep prior in-memory handoff to job create/edit
    if (!jobId) {
      navigateToJobWithHousingList(updatedHousingDetails);
      return;
    }

    // House update must also satisfy master required fields from job snapshot
    const masterGate = validateMasterSnapshotForHousePersist(
      { family: "ocean", direction: "export", isChaMode },
      {
        master: (location.state?.mblDetails ?? null) as Record<
          string,
          unknown
        > | null,
        carrier: (location.state?.carrierDetails ?? null) as Record<
          string,
          unknown
        > | null,
      },
    );
    if (!masterGate.ok) {
      ToastNotification({ type: "error", message: masterGate.message });
      return;
    }

    setIsSavingHouse(true);
    try {
      const { message, job: savedJob } = await persistJobHousingDetails(
        jobId,
        updatedHousingDetails,
        location.state,
        undefined,
        undefined,
        isChaMode ? { clearOriginDestinationAgent: true } : undefined,
      );
      ToastNotification({ type: "success", message });

      const houses = Array.isArray(savedJob?.housing_details)
        ? (savedJob.housing_details as typeof updatedHousingDetails)
        : updatedHousingDetails;

      let nextEditIndex = editIndex;
      let nextEditData: (typeof houses)[number] | undefined =
        nextEditIndex != null ? houses[nextEditIndex] : undefined;

      if (isEditMode && editData?.id != null) {
        const found = houses.findIndex(
          (h) =>
            h &&
            typeof h === "object" &&
            Number((h as { id?: unknown }).id) === Number(editData.id),
        );
        if (found >= 0) {
          nextEditIndex = found;
          nextEditData = houses[found];
        }
      } else if (!isEditMode) {
        nextEditIndex = Math.max(0, houses.length - 1);
        nextEditData = houses[nextEditIndex];
      }

      const refreshedNav = mergeMasterNavStateFromSavedJob(
        location.state as Record<string, unknown> | undefined,
        (savedJob as Record<string, unknown> | null) ?? {
          ...((location.state?.job as Record<string, unknown> | undefined) ??
            {}),
          id: jobId,
          housing_details: houses,
        },
      );
      navigate(location.pathname, {
        replace: true,
        state: {
          ...refreshedNav,
          job: refreshedNav.job ??
            savedJob ?? {
              ...(location.state?.job ?? {}),
              id: jobId,
              housing_details: houses,
            },
          housingDetails: houses,
          editIndex: nextEditIndex,
          editData: nextEditData,
        },
      });
    } catch (err) {
      ToastNotification({
        type: "error",
        message:
          err instanceof Error ? err.message : "Failed to save house details",
      });
    } finally {
      setIsSavingHouse(false);
    }
  };

  // Build current form as housing detail (for Create Invoice and PDF)
  const getCurrentHousingDetail = () => {
    const v = form.values;
    return {
      hbl_number: v.hbl_number,
      house_date: v.house_date
        ? dayjs(v.house_date).format("YYYY-MM-DD")
        : null,
      ...formatChaHouseBlPayload(v),
      shipment_terms_code: v.shipment_terms_code,
      shipment_terms_name: v.shipment_terms_name,
      pp_cc: v.pp_cc || "Collect",
      bl_type: v.bl_type || "",
      routed: v.routed,
      routed_by: v.routed_by,
      origin_code: v.origin_code,
      origin_name: v.origin_name,
      destination_code: v.destination_code,
      destination_name: v.destination_name,
      customer_service: v.customer_service,
      trade: v.trade,
      agent_name: v.agent_name,
      agent_address: v.agent_address,
      agent_email: v.agent_email,
      forwarder_id: v.forwarder_id ?? null,
      forwarder_name: v.forwarder_name || "",
      forwarder_address: v.forwarder_address || "",
      forwarder_email: v.forwarder_email || "",
      billing_customer_id: v.billing_customer_id ?? null,
      billing_customer_name: v.billing_customer_name || "",
      billing_customer_address: v.billing_customer_address || "",
      billing_customer_email: v.billing_customer_email || "",
      cha_name: v.cha_name,
      cha_address: v.cha_address,
      shipper_code: v.shipper_code,
      shipper_name: v.shipper_name,
      shipper_address: v.shipper_address,
      shipper_email: v.shipper_email,
      ...buildShipperTempPayloadFields(shipperSelection),
      shipper_gst_id:
        (v as { shipper_gst_id?: string }).shipper_gst_id ??
        (
          location.state?.job as {
            housing_details?: Array<{ shipper_gst_id?: string | null }>;
          }
        )?.housing_details?.[editIndex ?? 0]?.shipper_gst_id ??
        null,
      shipper_state_id: v.shipper_state_id
        ? Number(v.shipper_state_id)
        : ((editData as { shipper_state_id?: number } | undefined)
            ?.shipper_state_id ??
          (
            location.state?.job as {
              housing_details?: Array<{ shipper_state_id?: number }>;
            }
          )?.housing_details?.[editIndex ?? 0]?.shipper_state_id ??
          null),
      shipment_id:
        (editData as { shipment_id?: string } | undefined)?.shipment_id ?? null,
      status:
        (editData as { status?: string | null } | undefined)?.status ?? null,
      consignee_name: v.consignee_name,
      consignee_gst_id:
        (v as { consignee_gst_id?: string }).consignee_gst_id ??
        (
          location.state?.job as {
            housing_details?: Array<{ consignee_gst_id?: string | null }>;
          }
        )?.housing_details?.[editIndex ?? 0]?.consignee_gst_id ??
        null,
      consignee_address: v.consignee_address,
      consignee_email: v.consignee_email,
      notify1_customer_name: v.notify1_customer_name,
      notify1_customer_address: v.notify1_customer_address,
      notify1_customer_email: v.notify1_customer_email,
      notify2_customer_name: v.notify2_customer_name,
      notify2_customer_address: v.notify2_customer_address,
      notify2_customer_email: v.notify2_customer_email,
      commodity_description: v.commodity_description,
      marks_no: v.marks_no,
      ...housePickupDeliveryPayload(v),
      note: v.note || "",
      sub_item_no: v.sub_item_no,
      ref_no: v.ref_no,
      cargo_details: cargoDetails,
      charges: getMeaningfulHouseCharges(chargesForm.values.charges),
    };
  };

  const housingAlreadyHasEventType = (
    events: unknown,
    eventType: string,
  ): boolean =>
    Array.isArray(events) &&
    events.some((e: { type?: string }) => String(e?.type ?? "") === eventType);

  const patchHousingPdfReleasedEvent = async () => {
    const jobId = location.state?.job?.id;
    const rawHousingId = editData?.id;
    if (!jobId || rawHousingId == null) return;

    const housingId =
      typeof rawHousingId === "number" ? rawHousingId : Number(rawHousingId);
    if (!housingId) return;
    if (housingAlreadyHasEventType(form.values.events, "BL Released")) return;

    const date = new Date().toISOString().slice(0, 10);

    const res = await apiCallProtected.patch(
      `${URL.importJob}${jobId}/`,
      {
        id: jobId,
        housing_details: [
          {
            id: housingId,
            house_date: form.values.house_date
              ? dayjs(form.values.house_date).format("YYYY-MM-DD")
              : null,
            events: [{ type: "BL Released", date }],
          },
        ],
      },
      API_HEADER,
    );
    const jobPayload = extractJobDataFromPatchAxiosResponse(res);
    const nextEvents = housingEventsFromJobPatchData(jobPayload, housingId);
    if (nextEvents) {
      form.setFieldValue("events", nextEvents);
      form.setFieldValue(
        "event_modal_rows",
        eventsToEventModalRows(nextEvents),
      );
    }
  };

  // Generate Bill of Lading PDF preview from current form data
  // Shape must match ExportJobCreate house-card BL generator / PDF template fields.
  const generatePDFPreview = (options?: { draft?: boolean }) => {
    try {
      setBolPreviewRowData(null);
      setPdfBlob(null);
      setPreviewHasUnsavedChanges(false);
      setPreviewOpen(true);
      const defaultBranch = user?.branches?.find(
        (branch) => branch.is_default,
      ) ||
        user?.branches?.[0] || { branch_name: "CHENNAI" };
      const country = user?.country || null;
      const isDraft = options?.draft === true;
      const containerDetailsForPdf =
        (location.state?.containerDetails as Record<string, unknown>[]) ||
        (
          location.state?.job as {
            container_details?: Record<string, unknown>[];
          }
        )?.container_details ||
        [];
      const notifyName = form.values.notify1_customer_name || "";
      const notifyAddress = form.values.notify1_customer_address || "";
      const notifyEmail = form.values.notify1_customer_email || "";
      const freightPpCc = form.values.pp_cc || "Collect";
      const editSummary = (
        editData as
          | {
              summary?: {
                total_no_of_packages?: number | string;
                total_gross_weight?: number | string;
                total_volume?: number | string;
                container_type?: string[];
              };
            }
          | undefined
      )?.summary;
      const cargoDetailsForPdf = cargoDetails.map((c) => {
        const matchedContainer = containerDetailsForPdf.find(
          (container) =>
            String(container.container_no ?? "") ===
            String(c.container_number ?? ""),
        );
        const packageTypeDisplay = resolvePackageTypeName(
          c.package_type,
          packageTypeOptions,
        );
        return {
          no_of_packages: c.no_of_packages,
          package_type: packageTypeDisplay || c.package_type || "",
          gross_weight: formatHouseCargoWeightForPayload(c.gross_weight),
          volume: formatHouseCargoWeightForPayload(c.volume),
          chargeable_weight: formatHouseCargoChargeableForPayload(
            c.gross_weight,
            c.volume,
            "ocean",
          ),
          haz: c.haz,
          un_no: c.haz === true ? c.un_no || null : null,
          class_name: c.haz === true ? c.class_name || null : null,
          pkg_group: c.haz === true ? c.pkg_group || null : null,
          container_no: c.container_number || "",
          container_id: c.container_id,
          actual_seal_no:
            (matchedContainer?.actual_seal_no as string | undefined) || "",
          customs_seal_no:
            (matchedContainer?.customs_seal_no as string | undefined) || "",
          container_type_name:
            (
              matchedContainer?.container_type_details as
                { container_type_name?: string } | undefined
            )?.container_type_name ||
            (matchedContainer?.container_type_name as string | undefined) ||
            "",
        };
      });
      const housingPackageType =
        cargoDetailsForPdf
          .map((c) => c.package_type)
          .find((pt) => Boolean(pt && String(pt).trim())) || "";
      const computedSummary = {
        total_no_of_packages: cargoDetailsForPdf.reduce(
          (sum, cargo) => sum + (Number(cargo.no_of_packages) || 0),
          0,
        ),
        total_gross_weight: cargoDetailsForPdf.reduce(
          (sum, cargo) => sum + (parseFloat(String(cargo.gross_weight)) || 0),
          0,
        ),
        total_volume: cargoDetailsForPdf.reduce(
          (sum, cargo) => sum + (parseFloat(String(cargo.volume)) || 0),
          0,
        ),
        container_type: Array.from(
          new Set(
            cargoDetailsForPdf
              .map((cargo) => cargo.container_type_name)
              .filter((name): name is string =>
                Boolean(name && String(name).trim()),
              ),
          ),
        ),
      };
      const housingData = {
        id: (editData as { id?: number | string } | undefined)?.id,
        hbl_number: form.values.hbl_number,
        house_date: form.values.house_date
          ? dayjs(form.values.house_date).format("YYYY-MM-DD")
          : null,
        routed: form.values.routed,
        routed_by: form.values.routed_by,
        origin_code: form.values.origin_code,
        origin_name: form.values.origin_name,
        destination_code: form.values.destination_code,
        destination_name: form.values.destination_name,
        customer_service: form.values.customer_service,
        trade: form.values.trade,
        agent_name: form.values.agent_name,
        agent_address: form.values.agent_address,
        agent_email: form.values.agent_email,
        forwarder_id: form.values.forwarder_id ?? null,
        forwarder_name: form.values.forwarder_name || "",
        forwarder_address: form.values.forwarder_address || "",
        forwarder_email: form.values.forwarder_email || "",
        billing_customer_id: form.values.billing_customer_id ?? null,
        billing_customer_name: form.values.billing_customer_name || "",
        billing_customer_address: form.values.billing_customer_address || "",
        billing_customer_email: form.values.billing_customer_email || "",
        shipper_code: form.values.shipper_code,
        shipper_name: form.values.shipper_name,
        shipper_address: form.values.shipper_address,
        shipper_email: form.values.shipper_email,
        ...buildShipperTempPayloadFields(shipperSelection),
        shipper_state_id: form.values.shipper_state_id
          ? Number(form.values.shipper_state_id)
          : ((
              editData as
                { shipment_id?: string; shipper_state_id?: number } | undefined
            )?.shipper_state_id ?? null),
        shipment_id:
          (editData as { shipment_id?: string } | undefined)?.shipment_id ??
          null,
        consignee_name: form.values.consignee_name,
        consignee_address: form.values.consignee_address,
        consignee_email: form.values.consignee_email,
        // House form uses notify1_*; PDF / house-card path uses notify_customer1_*
        notify1_customer_name: notifyName,
        notify1_customer_address: notifyAddress,
        notify1_customer_email: notifyEmail,
        notify_customer1_name: notifyName,
        notify_customer1_address: notifyAddress,
        notify_customer1_email: notifyEmail,
        notify2_customer_name: form.values.notify2_customer_name,
        notify2_customer_address: form.values.notify2_customer_address,
        notify2_customer_email: form.values.notify2_customer_email,
        commodity_description: form.values.commodity_description,
        marks_no: form.values.marks_no,
        ...housePickupDeliveryPayload(form.values),
        note: form.values.note || "",
        bl_type: form.values.bl_type || "",
        pp_cc: freightPpCc,
        freight: freightPpCc,
        package_type: housingPackageType,
        summary: editSummary ?? computedSummary,
        cargo_details: cargoDetailsForPdf,
        mbl_charges: (() => {
          const meaningfulCharges = getMeaningfulHouseCharges(
            chargesForm.values.charges,
          );
          if (meaningfulCharges.length === 0) return [];
          return meaningfulCharges.map((charge) => ({
            ...(charge.id != null &&
              charge.id !== undefined && { id: Number(charge.id) }),
            charge_id: resolveHouseChargeMasterId(charge.charge_id, charge.id),
            charge_name: charge.charge_name,
            pp_cc: charge.pp_cc,
            unit_id: charge.unit_id ? Number(charge.unit_id) : null,
            unit: charge.unit_code,
            currency_id: charge.currency_id ? Number(charge.currency_id) : null,
            currency: charge.currency,
            no_of_unit: charge.no_of_unit,
            roe: roundRoeForPayload(charge.roe) ?? null,
            cost_currency_id: charge.cost_currency_id ? Number(charge.cost_currency_id) : null,
            cost_currency: charge.cost_currency,
            cost_roe: roundRoeForPayload(charge.cost_roe) ?? null,
            amount_per_unit:
              roundMoneyToDecimals(charge.amount_per_unit) ?? null,
            amount: roundMoneyToDecimals(charge.amount) ?? null,
            sell_local_amount:
              roundLocalMoneyToDecimals(charge.sell_local_amount) ?? null,
            unit_cost: roundMoneyToDecimals(charge.unit_cost) ?? null,
            total_cost: roundMoneyToDecimals(charge.total_cost) ?? null,
            cost_local_amount:
              roundLocalMoneyToDecimals(charge.cost_local_amount) ?? null,
            supplier_code: charge.supplier_code || null,
            supplier_name: charge.supplier_name || null,
          }));
        })(),
      };
      // Build job data in the same shape as ExportJobCreate BL generator
      const houseIndex1Based =
        editIndex != null && Number.isFinite(Number(editIndex))
          ? Number(editIndex) + 1
          : existingHousingDetails.length + 1;
      const jobData = {
        ...(location.state?.job || {}),
        mblDetails: location.state?.mblDetails || {},
        carrierDetails: location.state?.carrierDetails || {},
        containerDetails: containerDetailsForPdf,
        container_details: containerDetailsForPdf,
        housing_details: existingHousingDetails,
      };

      const blobUrl = generateBillOfLadingPDF(
        jobData,
        housingData,
        defaultBranch,
        country,
        {
          draft: isDraft,
          blType: form.values.bl_type || "",
          houseIndex: houseIndex1Based,
        },
      );
      setBolPreviewRowData({
        jobData,
        housingData,
        defaultBranch,
        country,
        draft: isDraft,
        blType: form.values.bl_type || "",
        houseIndex: houseIndex1Based,
      });
      setPreviewHasUnsavedChanges(false);
      setPdfBlob(blobUrl);
      void patchHousingPdfReleasedEvent().catch((e) =>
        console.error("Failed to patch PDF release event:", e),
      );
    } catch (error) {
      console.error("Error generating PDF:", error);
      ToastNotification({
        type: "error",
        message: "Error generating PDF preview",
      });
      setPreviewOpen(false);
    }
  };

  const regenerateBolPreviewPdf = async (rowData: Record<string, unknown>) => {
    return generateBillOfLadingPDF(
      rowData.jobData,
      rowData.housingData,
      rowData.defaultBranch,
      rowData.country,
      {
        draft: rowData.draft === true,
        blType: String(
          rowData.blType ??
            (rowData.housingData as { bl_type?: unknown } | undefined)
              ?.bl_type ??
            "",
        ),
        houseIndex:
          typeof rowData.houseIndex === "number"
            ? rowData.houseIndex
            : undefined,
      },
    );
  };

  const handleBolPreviewPdfRegenerated = (newBlobUrl: string) => {
    if (pdfBlob) {
      window.URL.revokeObjectURL(pdfBlob);
    }
    setPdfBlob(newBlobUrl);
  };

  const handleClosePreview = () => {
    setPreviewOpen(false);
    if (pdfBlob) {
      window.URL.revokeObjectURL(pdfBlob);
    }
    setPdfBlob(null);
    setBolPreviewRowData(null);
    setPreviewHasUnsavedChanges(false);
  };

  const handleDownloadPDF = () => {
    if (pdfBlob) {
      const link = document.createElement("a");
      link.href = pdfBlob;
      link.download = `Bill-of-Lading-${form.values.hbl_number || "HBL"}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      ToastNotification({
        type: "success",
        message: "PDF downloaded successfully",
      });
    }
  };

  const handleOpenSendEmailForBol = () => {
    setActivePdfBlob(pdfBlob);
    setActiveFileName(`Bill-of-Lading-${form.values.hbl_number || "HBL"}.pdf`);
    setActiveDocumentLabel("Bill Of Lading");
    openSendEmail();
  };

  return (
    <Box p="md" mx="auto">
      <Group justify="space-between" mb="lg">
        <Group gap="md">
          <Text size="xl" fw={600} c="#105476">
            {isViewOnly
              ? "View HBL Details"
              : isEditMode
                ? "Edit HBL Details"
                : "Create HBL Details"}
          </Text>
          {isEditMode && editData?.shipment_id && (
            <Badge color="#105476" size="md" variant="light">
              Shipment ID: {editData.shipment_id}
            </Badge>
          )}
          {editData?.status ? (
            <JobProfitStatusPill status={editData.status} />
          ) : null}
        </Group>
        {/* Save button moved to top */}
        <Group>
          {/* <Button
            variant="outline"
            color="#105476"
            leftSection={<IconArrowLeft size={16} />}
            onClick={() =>
              navigate("/SeaExport/export-job/create", {
                state: {
                  housingDetails: existingHousingDetails,
                  // Preserve any existing job data
                  ...(location.state?.job && { job: location.state.job }),
                  // Preserve form state when navigating back
                  ...(location.state?.mblDetails && {
                    mblDetails: location.state.mblDetails,
                  }),
                  ...(location.state?.carrierDetails && {
                    carrierDetails: location.state.carrierDetails,
                  }),
                  ...(location.state?.routings && {
                    routings: location.state.routings,
                  }),
                },
              })
            }
          >
            Back to Export Job
          </Button> */}
          {(!isViewOnly || isClosedJob) && (
            <Button
              color="#105476"
              variant="outline"
              loading={isSavingHouse}
              onClick={() => {
                if (active === 0) {
                  if (!validateStep1()) {
                    notifyMandatoryFieldsMissing();
                    return;
                  }
                  if (!validateStep2()) {
                    notifyMandatoryFieldsMissing();
                    setActive(1);
                    return;
                  }
                  if (!validateStep3()) {
                    notifyMandatoryFieldsMissing();
                    setActive(2);
                    return;
                  }
                  if (!validateStep4()) {
                    setActive(3);
                    return;
                  }
                  handleSave();
                } else if (active === 1) {
                  if (!validateStep2()) {
                    notifyMandatoryFieldsMissing();
                    return;
                  }
                  if (!validateStep3()) {
                    notifyMandatoryFieldsMissing();
                    setActive(2);
                    return;
                  }
                  if (!validateStep4()) {
                    setActive(3);
                    return;
                  }
                  handleSave();
                } else if (active === 2) {
                  if (!validateStep3()) {
                    notifyMandatoryFieldsMissing();
                    return;
                  }
                  if (!validateStep4()) {
                    setActive(3);
                    return;
                  }
                  handleSave();
                } else if (active === 3) {
                  if (!validateStep4()) return;
                  handleSave();
                } else if (active === 4) {
                  if (!validateStep1()) {
                    notifyMandatoryFieldsMissing();
                    setActive(0);
                    return;
                  }
                  if (!validateStep2()) {
                    notifyMandatoryFieldsMissing();
                    setActive(1);
                    return;
                  }
                  if (!validateStep3()) {
                    notifyMandatoryFieldsMissing();
                    setActive(2);
                    return;
                  }
                  if (!validateStep4()) {
                    setActive(3);
                    return;
                  }
                  handleSave();
                } else if (active === 5) {
                  handleSave();
                }
              }}
            >
              Update
            </Button>
          )}
          <Menu
            shadow="md"
            width={JOB_HOUSE_ACTION_MENU_WIDTH}
            position="bottom-end"
          >
            <Menu.Target>
              <ActionIcon
                variant="subtle"
                color="#105476"
                size="lg"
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

            <Menu.Dropdown styles={JOB_HOUSE_ACTION_MENU_DROPDOWN_STYLES}>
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
                    <IconEye size={16} color="#105476" />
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
                onClick={() => generatePDFPreview({ draft: true })}
              >
                Draft Bill Of Lading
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
                    <IconEye size={16} color="#105476" />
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
                onClick={() => generatePDFPreview()}
              >
                Bill Of Lading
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
                    <IconCalendar size={16} color="#105476" />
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
                onClick={openEventsModalFromMenu}
              >
                Events
              </Menu.Item>

              {!isReadOnly && (
                <>
                  <HouseCreateAgentInvoiceMenuItem
                    invoicePath="/SeaExport/export-job/invoice"
                    serviceType={location.state?.mblDetails?.service || "FCL"}
                    getCurrentHousingDetail={getCurrentHousingDetail}
                    jobId={location.state?.job?.id}
                  />

                  <HouseAutomateVendorInvoiceMenuItem
                    getCurrentHousingDetail={getCurrentHousingDetail}
                    jobId={location.state?.job?.id}
                    onOpen={openVendorInvoiceAutomation}
                  />
                  <HouseAutomatePaymentRequestMenuItem
                    getCurrentHousingDetail={getCurrentHousingDetail}
                    jobId={location.state?.job?.id}
                    onOpen={openPaymentRequestAutomation}
                  />
                </>
              )}

              <SendForVerificationMenuItem
                jobId={location.state?.job?.id}
                getShipmentIds={() => [getCurrentHousingDetail().shipment_id]}
                getStatuses={() => [getCurrentHousingDetail().status]}
              />
              <HouseJobLedgerMenuItem
                serviceName="Ocean Export"
                getHouseDetail={getCurrentHousingDetail}
              />
            </Menu.Dropdown>
          </Menu>
        </Group>
      </Group>
      <Modal
        opened={eventsModalOpen}
        onClose={() => setEventsModalOpen(false)}
        title="Events"
        centered
        size="xl"
        styles={{ content: { maxWidth: 640 } }}
      >
        <Stack gap="md">
          {form.values.event_modal_rows.length > 0 && (
            <Grid gutter="sm" style={{ fontWeight: 600, color: "#105476" }}>
              <Grid.Col span={5}>
                <RequiredLabel label="Event Type" required={false} />
              </Grid.Col>
              <Grid.Col span={5}>
                <RequiredLabel label="Event Date" required={false} />
              </Grid.Col>
              <Grid.Col span={2}>
                <RequiredLabel label="Actions" required={false} />
              </Grid.Col>
            </Grid>
          )}

          {form.values.event_modal_rows.map((row, index) => (
            <Grid key={index} align="flex-start" gutter="sm">
              <Grid.Col span={5}>
                <Select
                  placeholder="Select event type"
                  data={eventTypeOptions}
                  searchable
                  value={row.eventType}
                  onChange={(value) =>
                    updateEventRow(index, "eventType", value ?? null)
                  }
                  clearable
                />
              </Grid.Col>
              <Grid.Col span={5}>
                <SingleDateInput
                  placeholder="Pick date"
                  value={row.eventDate}
                  onChange={(value) =>
                    updateEventRow(index, "eventDate", value ?? null)
                  }
                  size="sm"
                />
              </Grid.Col>
              <Grid.Col
                span={2}
                style={{ display: "flex", gap: 4, marginBottom: 4 }}
              >
                {form.values.event_modal_rows.length > 1 && (
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    size="lg"
                    onClick={() => removeEventRow(index)}
                    title="Remove row"
                  >
                    <IconTrash size={18} />
                  </ActionIcon>
                )}
                {index === form.values.event_modal_rows.length - 1 && (
                  <ActionIcon
                    variant="light"
                    color="blue"
                    size="lg"
                    onClick={addEventRow}
                    title="Add row"
                  >
                    <IconPlus size={18} />
                  </ActionIcon>
                )}
              </Grid.Col>
            </Grid>
          ))}

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={() => setEventsModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmitEventsModal}>Save Events</Button>
          </Group>
        </Stack>
      </Modal>

      <Tabs
        value={String(active)}
        onChange={(v) => v !== null && setActive(Number(v))}
        color="#105476"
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
            value="0"
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom: active === 0 ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: active === 0 ? 600 : 400,
            }}
          >
            Shipment Details
          </Tabs.Tab>
          <Tabs.Tab
            value="1"
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom: active === 1 ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: active === 1 ? 600 : 400,
            }}
          >
            Party Details
          </Tabs.Tab>
          <Tabs.Tab
            value="2"
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom: active === 2 ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: active === 2 ? 600 : 400,
            }}
          >
            Cargo Details
          </Tabs.Tab>
          <Tabs.Tab
            value="5"
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom: active === 5 ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: active === 5 ? 600 : 400,
            }}
          >
            Pickup & Delivery
          </Tabs.Tab>
          <Tabs.Tab
            value="3"
            style={{
              textAlign: "center",
              padding: "12px",
              backgroundColor: "transparent",
              borderBottom: active === 3 ? "3px solid #105476" : "none",
              color: "#105476",
              fontSize: 16,
              fontWeight: active === 3 ? 600 : 400,
            }}
          >
            Charges
          </Tabs.Tab>
          {isEditMode && (
            <Tabs.Tab
              value="4"
              style={{
                textAlign: "center",
                padding: "12px",
                backgroundColor: "transparent",
                borderBottom: active === 4 ? "3px solid #105476" : "none",
                color: "#105476",
                fontSize: 16,
                fontWeight: active === 4 ? 600 : 400,
              }}
            >
              Accounts
            </Tabs.Tab>
          )}
        </Tabs.List>

        <Tabs.Panel value="5">
          <HousePickupDeliveryFields form={form} readOnly={isReadOnly} />
        </Tabs.Panel>

        <Tabs.Panel value="0">
          <Group align="center" mb="xs">
            <Text size="md" fw={600} c="#105476">
              Shipment Details
            </Text>
          </Group>

          <Box mt="md">
            <Grid>
              <Grid.Col span={4}>
                <FormTextInput
                  format="capital"
                  label="HBL No"
                  required
                  placeholder="Enter HBL No"
                  {...form.getInputProps("hbl_number")}
                  readOnly={!isChaMode || isViewOnly}
                  error={form.errors.hbl_number}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <SearchableSelect
                  label="Origin"
                  required
                  apiEndpoint={URL.portMaster}
                  dropdownZIndex={10}
                  placeholder="Type origin code or name"
                  searchFields={["port_code", "port_name"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.port_code),
                    label: `${item.port_name} (${item.port_code})`,
                  })}
                  value={form.values.origin_code}
                  displayValue={
                    form.values.origin_name
                      ? `${form.values.origin_name} (${form.values.origin_code})`
                      : form.values.origin_code || ""
                  }
                  onChange={(value, selectedData) => {
                    if (value === null) {
                      form.setFieldValue(`origin_code`, "");
                      form.setFieldValue(`origin_name`, "");
                      return;
                    }
                    form.setFieldValue("origin_code", value || "");
                    if (selectedData) {
                      form.setFieldValue(
                        "origin_name",
                        selectedData.label.split(" (")[0] || "",
                      );
                    }
                  }}
                  additionalParams={seaTransportParams}
                  minSearchLength={2}
                  error={form.errors.origin_code as string}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <SearchableSelect
                  label="Destination"
                  required
                  apiEndpoint={URL.portMaster}
                  dropdownZIndex={10}
                  placeholder="Type destination code or name"
                  searchFields={["port_code", "port_name"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.port_code),
                    label: `${item.port_name} (${item.port_code})`,
                  })}
                  value={form.values.destination_code}
                  displayValue={
                    form.values.destination_name
                      ? `${form.values.destination_name} (${form.values.destination_code})`
                      : form.values.destination_code || ""
                  }
                  onChange={(value, selectedData) => {
                    console.log("🚀 Destination onChange triggered", {
                      value,
                      selectedData,
                    });
                    const hblDestinationCode = value || "";

                    // Update destination fields first
                    form.setFieldValue("destination_code", hblDestinationCode);
                    if (selectedData) {
                      form.setFieldValue(
                        "destination_name",
                        selectedData.label.split(" (")[0] || "",
                      );
                    } else if (!value) {
                      form.setFieldValue("destination_name", "");
                    }

                    // Update Trade field immediately based on comparison
                    const mblDestinationCode =
                      location.state?.mblDetails?.destination_code || "";

                    console.log("🔍 Comparing destinations:", {
                      hblDestinationCode,
                      mblDestinationCode,
                      match: hblDestinationCode === mblDestinationCode,
                    });

                    if (hblDestinationCode && mblDestinationCode) {
                      // Compare HBL destination with MBL destination
                      const newTradeValue =
                        hblDestinationCode === mblDestinationCode
                          ? "Import"
                          : "Transshipment";
                      console.log("✅ Setting Trade value:", newTradeValue);
                      // Use setValues to ensure state is properly updated
                      form.setValues({
                        ...form.values,
                        destination_code: hblDestinationCode,
                        destination_name: selectedData
                          ? selectedData.label.split(" (")[0] || ""
                          : "",
                        trade: newTradeValue,
                      });
                      console.log(
                        "📝 After setValues, form.values.trade:",
                        form.values.trade,
                      );
                    } else if (!hblDestinationCode) {
                      // Clear trade if HBL destination is cleared
                      console.log("🧹 Clearing Trade (no HBL destination)");
                      form.setFieldValue("trade", "");
                    } else {
                      console.log(
                        "⚠️ No MBL destination found, cannot update Trade",
                      );
                    }
                  }}
                  additionalParams={seaTransportParams}
                  minSearchLength={2}
                  error={form.errors.destination_code as string}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <SingleDateInput
                  label="HBL Date"
                  placeholder="Select HBL Date"
                  value={form.values.house_date}
                  onChange={(d) => form.setFieldValue("house_date", d)}
                  size="sm"
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <Dropdown
                  label="Trade"
                  required
                  placeholder="Select Trade"
                  data={tradeOptions}
                  value={form.values.trade || "Re Export"}
                  disabled
                  onChange={() => {
                    // Prevent changes - trade is always "Re Export" for export pages
                    form.setFieldValue("trade", "Re Export");
                  }}
                  styles={{
                    input: {
                      backgroundColor: "#f8f9fa",
                      cursor: "not-allowed",
                    },
                  }}
                  error={form.errors.trade}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <Dropdown
                  label="Shipment Terms"
                  required
                  placeholder="Select Shipment Terms"
                  searchable
                  data={shipmentOptions}
                  value={form.values.shipment_terms_code}
                  onChange={(value) => {
                    applyShipmentTermsSelection(
                      form.setFieldValue,
                      termsOfShipment,
                      value,
                      { freightField: "pp_cc" },
                    );
                  }}
                  error={form.errors.shipment_terms_code}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <Dropdown
                  label="Freight"
                  placeholder="Select Freight"
                  searchable
                  data={[
                    { value: "Prepaid", label: "Prepaid" },
                    { value: "Collect", label: "Collect" },
                  ]}
                  {...form.getInputProps("pp_cc")}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <Dropdown
                  label="Routed"
                  required
                  placeholder="Select Routed"
                  searchable
                  data={[
                    { value: "self", label: "Self" },
                    { value: "agent", label: "Agent" },
                  ]}
                  {...form.getInputProps("routed")}
                  error={form.errors.routed}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                {form.values.routed === "self" ? (
                  salespersonsData.length > 0 ? (
                    <Dropdown
                      label="Routed By"
                      required
                      placeholder="Select salesperson"
                      searchable
                      data={salespersonsData}
                      value={form.values.routed_by}
                      onChange={(value) => {
                        form.setFieldValue("routed_by", value || "");
                      }}
                      error={form.errors.routed_by}
                    />
                  ) : (
                    <FormTextInput
                      label="Routed By"
                      required
                      placeholder="Enter routed by"
                      {...form.getInputProps("routed_by")}
                      error={form.errors.routed_by}
                    />
                  )
                ) : form.values.routed === "agent" ? (
                  <SearchableSelect
                    label="Routed By"
                    required
                    placeholder="Type agent name"
                    apiEndpoint={URL.agent}
                    dropdownZIndex={10}
                    searchFields={["customer_name", "customer_code"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.customer_name),
                      label: String(item.customer_name),
                    })}
                    value={form.values.routed_by}
                    displayValue={form.values.routed_by}
                    onChange={(value) => {
                      form.setFieldValue("routed_by", value || "");
                    }}
                    error={form.errors.routed_by as string}
                    minSearchLength={2}
                  />
                ) : (
                  <FormTextInput
                    label="Routed By"
                    required
                    placeholder="Enter routed by"
                    {...form.getInputProps("routed_by")}
                    error={form.errors.routed_by}
                  />
                )}
              </Grid.Col>
              <Grid.Col span={4}>
                <FormTextInput
                  label="Customer Service"
                  placeholder="Enter Customer Service"
                  value={form.values.customer_service}
                  onChange={(e) => {
                    const formattedValue = toTitleCase(e.target.value);
                    form.setFieldValue("customer_service", formattedValue);
                  }}
                  error={form.errors.customer_service}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <FormTextInput
                  format="capital"
                  label="Sub Item Number"
                  placeholder="Enter Sub Item Number"
                  {...form.getInputProps("sub_item_no")}
                  error={form.errors.sub_item_no}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <FormTextInput
                  format="capital"
                  label="Customer Ref No"
                  placeholder="Enter Customer Ref No"
                  {...form.getInputProps("ref_no")}
                  error={form.errors.ref_no}
                />
              </Grid.Col>

              <ChaHouseBlFormFields isChaMode={isChaMode} form={form} />

              <Grid.Col span={4}>
                <Dropdown
                  label="BL Type"
                  placeholder="Select BL Type"
                  searchable
                  data={[
                    { value: "ORIGINAL", label: "ORIGINAL" },
                    { value: "SEAWAY BILL", label: "SEAWAY BILL" },
                    { value: "SURRENDERED", label: "SURRENDERED" },
                  ]}
                  {...form.getInputProps("bl_type")}
                />
              </Grid.Col>

              <Grid.Col span={3}>
                <FormTextArea
                  label="Note/Remark"
                  placeholder="Enter note / remark"
                  minRows={2}
                  size="sm"
                  radius="sm"
                  {...form.getInputProps("note")}
                />
              </Grid.Col>
            </Grid>
          </Box>
        </Tabs.Panel>

        <Tabs.Panel value="1">
          <Box mt="md">
            {/* Shipper Section */}
            <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
              Shipper
            </Text>
            <Grid mb="xs">
              <Grid.Col span={4}>
                <CustomerNameSelect
                  label="Shipper Name"
                  required
                  placeholder="Type shipper name"
                  apiEndpoint={URL.shipper}
                  dropdownZIndex={10}
                  searchFields={["customer_name", "customer_code"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.customer_code),
                    label: String(item.customer_name),
                  })}
                  value={
                    shipperSelection.selectionType === "temp"
                      ? shipperSelection.tempCode || ""
                      : shipperSelection.selectionType === "freeText"
                        ? shipperSelection.customerName ||
                          form.values.shipper_name ||
                          ""
                        : form.values.shipper_code
                  }
                  displayValue={form.values.shipper_name}
                  allowFreeText
                  showNewCustomerDetailsAction={false}
                  selectionType={shipperSelection.selectionType}
                  onCustomerChange={handleShipperCustomerChange}
                  returnOriginalData={true}
                  error={form.errors.shipper_name as string}
                  minSearchLength={3}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <FormTextInput
                  label="Shipper Email"
                  type="email"
                  format="normal"
                  placeholder="Enter Shipper Email"
                  {...form.getInputProps("shipper_email")}
                  error={form.errors.shipper_email}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <PartyAddressField
                  label="Shipper Address"
                  placeholder="Enter shipper address"
                  selectPlaceholder="Select shipper address"
                  value={form.values.shipper_address || ""}
                  options={shipperAddressOptions}
                  partyKey={
                    form.values.shipper_code || form.values.shipper_name || ""
                  }
                  onChange={(next, option) => {
                    form.setFieldValue("shipper_address", next);
                    if (option?.email) {
                      form.setFieldValue("shipper_email", option.email);
                    } else if (!next) {
                      form.setFieldValue("shipper_email", "");
                    }
                  }}
                  error={form.errors.shipper_address}
                />
              </Grid.Col>
            </Grid>

            {/* Consignee Section */}
            <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
              Consignee
            </Text>
            <Grid mb="xs">
              <Grid.Col span={4}>
                {consigneeManualMode && consigneeSearch.trim().length >= 2 ? (
                  <FormTextInput
                    ref={consigneeFreeTextInputRef}
                    label="Consignee Name"
                    required
                    placeholder="Enter consignee name"
                    value={consigneeSearch}
                    onChange={(e) => {
                      const v = toTitleCase(e.currentTarget.value);
                      setConsigneeSearch(v);
                      form.setFieldValue("consignee_name", v);
                      form.setFieldValue("consignee_code", "");
                      if (!v.trim()) {
                        form.setFieldValue("consignee_address", "");
                        form.setFieldValue("consignee_email", "");
                        setConsigneeAddressOptions([]);
                        setConsigneeAddressCustom(false);
                        setConsigneeAddressSearch("");
                      }
                    }}
                    error={form.errors.consignee_name as string}
                  />
                ) : (
                  <Select
                    label="Consignee Name"
                    required
                    placeholder="Select or search consignee"
                    searchable
                    clearable
                    data={consigneeOptions}
                    searchValue={consigneeSearch}
                    onSearchChange={(value) => {
                      const v = toTitleCase(value);
                      setConsigneeSearch(v);
                      debouncedConsigneeSearch(v);
                    }}
                    value={form.values.consignee_code || ""}
                    onChange={(value) => {
                      if (!value) {
                        form.setFieldValue("consignee_code", "");
                        form.setFieldValue("consignee_name", "");
                        form.setFieldValue("consignee_address", "");
                        form.setFieldValue("consignee_email", "");
                        setConsigneeAddressOptions([]);
                        setConsigneeAddressCustom(false);
                        setConsigneeAddressSearch("");
                        setConsigneeSearch("");
                        return;
                      }
                      const original = consigneeDataRef.current[value] || {};
                      const name = String(
                        (original as Record<string, unknown>).customer_name ||
                          "",
                      );
                      const addressOptions = mapShipmentPartyAddressOptions(
                        original as Record<string, unknown>,
                        toTitleCase,
                      );
                      const primaryAddr = addressOptions[0];

                      form.setFieldValue("consignee_address", "");
                      setConsigneeAddressOptions(addressOptions);
                      setConsigneeAddressCustom(false);
                      if (primaryAddr?.value) {
                        form.setFieldValue(
                          "consignee_address",
                          primaryAddr.value,
                        );
                        setConsigneeAddressSearch(primaryAddr.value);
                      } else {
                        setConsigneeAddressSearch("");
                      }

                      form.setFieldValue("consignee_code", value);
                      form.setFieldValue("consignee_name", toTitleCase(name));
                      form.setFieldValue(
                        "consignee_email",
                        primaryAddr?.email || "",
                      );
                      setConsigneeSearch(name);
                    }}
                    comboboxProps={{ zIndex: 10 }}
                    styles={{
                      input: {
                        fontSize: "13px",
                        height: "36px",
                        fontFamily: "Inter",
                      },
                      label: {
                        fontSize: "13px",
                        fontWeight: 500,
                        color: "#424242",
                        marginBottom: "4px",
                        fontFamily: "Inter",
                        fontStyle: "medium",
                      },
                    }}
                    nothingFoundMessage="No consignee found - type to enter new consignee"
                    error={form.errors.consignee_name as string}
                  />
                )}
              </Grid.Col>
              <Grid.Col span={4}>
                <FormTextInput
                  label="Consignee Email"
                  type="email"
                  format="normal"
                  placeholder="Enter Consignee Email"
                  {...form.getInputProps("consignee_email")}
                  error={form.errors.consignee_email}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <PartyAddressField
                  label="Consignee Address"
                  placeholder="Enter consignee address"
                  selectPlaceholder="Select consignee address"
                  value={form.values.consignee_address || ""}
                  options={consigneeAddressOptions}
                  partyKey={
                    form.values.consignee_code ||
                    form.values.consignee_name ||
                    ""
                  }
                  onChange={(next, option) => {
                    form.setFieldValue("consignee_address", next);
                    if (option?.email) {
                      form.setFieldValue("consignee_email", option.email);
                    } else if (!next) {
                      form.setFieldValue("consignee_email", "");
                    }
                    setConsigneeAddressCustom(false);
                    setConsigneeAddressSearch(next || "");
                  }}
                  error={form.errors.consignee_address}
                />
              </Grid.Col>
            </Grid>

            {/* Forwarder Section */}
            <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
              Forwarder
            </Text>
            <Grid mb="xs">
              <Grid.Col span={4}>
                <SearchableSelect
                  label="Forwarder Name"
                  placeholder="Type forwarder name"
                  apiEndpoint={URL.forwarder}
                  dropdownZIndex={10}
                  searchFields={["customer_name", "customer_code"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.id),
                    label: String(item.customer_name),
                  })}
                  value={
                    form.values.forwarder_id != null
                      ? String(form.values.forwarder_id)
                      : null
                  }
                  displayValue={form.values.forwarder_name}
                  onChange={(value, selectedData, originalData) => {
                    const id =
                      originalData &&
                      (originalData as Record<string, unknown>).id != null
                        ? Number((originalData as Record<string, unknown>).id)
                        : null;
                    const newName =
                      selectedData?.label ||
                      String(
                        (originalData as Record<string, unknown> | undefined)
                          ?.customer_name || "",
                      ) ||
                      "";

                    if (!value) {
                      form.setFieldValue("forwarder_id", null);
                      form.setFieldValue("forwarder_name", "");
                      form.setFieldValue("forwarder_address", "");
                      form.setFieldValue("forwarder_email", "");
                      setForwarderAddressOptions([]);
                      return;
                    }

                    form.setFieldValue("forwarder_id", id);
                    form.setFieldValue("forwarder_name", newName);

                    if (
                      originalData &&
                      (originalData as Record<string, unknown>).addresses_data
                    ) {
                      const addressesData = (
                        originalData as Record<string, unknown>
                      ).addresses_data as Array<{
                        id: number;
                        address: string;
                        email?: string;
                        address_type?: string;
                      }>;

                      const addressOptions = addressesData
                        .filter((a) => a.address)
                        .map((a) => {
                          const addr = toTitleCase(String(a.address || ""));
                          return {
                            value: addr,
                            label: addr,
                            email: String(a.email || ""),
                          };
                        });
                      setForwarderAddressOptions(addressOptions);

                      const primaryAddr =
                        pickPrimaryPartyAddress(addressesData);

                      form.setFieldValue("forwarder_address", "");
                      if (primaryAddr?.address) {
                        form.setFieldValue(
                          "forwarder_address",
                          toTitleCase(String(primaryAddr.address)),
                        );
                      }
                      form.setFieldValue(
                        "forwarder_email",
                        String(primaryAddr?.email || ""),
                      );
                    } else {
                      setForwarderAddressOptions([]);
                      form.setFieldValue("forwarder_address", "");
                      form.setFieldValue("forwarder_email", "");
                    }

                    requestAnimationFrame(() => {
                      forwarderEmailRef.current?.focus({ preventScroll: true });
                    });
                  }}
                  returnOriginalData={true}
                  error={form.errors.forwarder_name as string}
                  minSearchLength={2}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <FormTextInput
                  ref={forwarderEmailRef}
                  label="Forwarder Email"
                  type="email"
                  format="normal"
                  placeholder="Enter Forwarder Email"
                  {...form.getInputProps("forwarder_email")}
                  error={form.errors.forwarder_email}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <PartyAddressField
                  label="Forwarder Address"
                  placeholder="Enter Forwarder Address"
                  selectPlaceholder="Select forwarder address"
                  value={form.values.forwarder_address || ""}
                  options={forwarderAddressOptions}
                  partyKey={
                    form.values.forwarder_id != null
                      ? String(form.values.forwarder_id)
                      : form.values.forwarder_name || ""
                  }
                  onChange={(next, option) => {
                    form.setFieldValue("forwarder_address", next);
                    if (option?.email) {
                      form.setFieldValue("forwarder_email", option.email);
                    } else if (!next) {
                      form.setFieldValue("forwarder_email", "");
                    }
                  }}
                  error={form.errors.forwarder_address}
                />
              </Grid.Col>
            </Grid>

            {/* Billing Customer Section */}
            <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
              Billing Customer
            </Text>
            <Grid mb="xs">
              <Grid.Col span={4}>
                <SearchableSelect
                  label="Billing Customer Name"
                  placeholder="Type billing customer name"
                  required
                  apiEndpoint={URL.customer}
                  dropdownZIndex={10}
                  searchFields={["customer_name", "customer_code"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.id),
                    label: String(item.customer_name),
                  })}
                  value={
                    form.values.billing_customer_id != null
                      ? String(form.values.billing_customer_id)
                      : null
                  }
                  displayValue={form.values.billing_customer_name}
                  onChange={(value, selectedData, originalData) => {
                    const id =
                      originalData &&
                      (originalData as Record<string, unknown>).id != null
                        ? Number((originalData as Record<string, unknown>).id)
                        : null;
                    const newName =
                      selectedData?.label ||
                      String(
                        (originalData as Record<string, unknown> | undefined)
                          ?.customer_name || "",
                      ) ||
                      "";

                    if (!value) {
                      form.setFieldValue("billing_customer_id", null);
                      form.setFieldValue("billing_customer_name", "");
                      form.setFieldValue("billing_customer_address", "");
                      form.setFieldValue("billing_customer_email", "");
                      setBillingCustomerAddressOptions([]);
                      return;
                    }

                    form.setFieldValue("billing_customer_id", id);
                    form.setFieldValue("billing_customer_name", newName);

                    if (
                      originalData &&
                      (originalData as Record<string, unknown>).addresses_data
                    ) {
                      const addressesData = (
                        originalData as Record<string, unknown>
                      ).addresses_data as Array<{
                        id: number;
                        address: string;
                        email?: string;
                        address_type?: string;
                      }>;

                      const addressOptions = addressesData
                        .filter((a) => a.address)
                        .map((a) => {
                          const addr = toTitleCase(String(a.address || ""));
                          return {
                            value: addr,
                            label: addr,
                            email: String(a.email || ""),
                          };
                        });
                      setBillingCustomerAddressOptions(addressOptions);

                      const primaryAddr =
                        pickPrimaryPartyAddress(addressesData);

                      form.setFieldValue("billing_customer_address", "");
                      if (primaryAddr?.address) {
                        form.setFieldValue(
                          "billing_customer_address",
                          toTitleCase(String(primaryAddr.address)),
                        );
                      }
                      form.setFieldValue(
                        "billing_customer_email",
                        String(primaryAddr?.email || ""),
                      );
                    } else {
                      setBillingCustomerAddressOptions([]);
                      form.setFieldValue("billing_customer_address", "");
                      form.setFieldValue("billing_customer_email", "");
                    }

                    requestAnimationFrame(() => {
                      billingCustomerEmailRef.current?.focus({
                        preventScroll: true,
                      });
                    });
                  }}
                  returnOriginalData={true}
                  error={form.errors.billing_customer_name as string}
                  minSearchLength={2}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <FormTextInput
                  ref={billingCustomerEmailRef}
                  label="Billing Customer Email"
                  type="email"
                  format="normal"
                  placeholder="Enter Billing Customer Email"
                  {...form.getInputProps("billing_customer_email")}
                  error={form.errors.billing_customer_email}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <PartyAddressField
                  label="Billing Customer Address"
                  placeholder="Enter Billing Customer Address"
                  selectPlaceholder="Select billing customer address"
                  value={form.values.billing_customer_address || ""}
                  options={billingCustomerAddressOptions}
                  partyKey={
                    form.values.billing_customer_id != null
                      ? String(form.values.billing_customer_id)
                      : form.values.billing_customer_name || ""
                  }
                  onChange={(next, option) => {
                    form.setFieldValue("billing_customer_address", next);
                    if (option?.email) {
                      form.setFieldValue(
                        "billing_customer_email",
                        option.email,
                      );
                    } else if (!next) {
                      form.setFieldValue("billing_customer_email", "");
                    }
                  }}
                  error={form.errors.billing_customer_address}
                />
              </Grid.Col>
            </Grid>

            {/* CHA Section */}
            <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
              CHA
            </Text>
            <Grid mb="xs">
              <Grid.Col span={4}>
                <SearchableSelect
                  label="CHA Name"
                  placeholder="Type CHA name"
                  apiEndpoint={URL.cha}
                  searchFields={["customer_name", "customer_code"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.customer_code ?? ""),
                    label: String(item.customer_name ?? ""),
                  })}
                  value={form.values.cha_code || null}
                  displayValue={form.values.cha_name}
                  onChange={(value, _selectedData, originalData) => {
                    const chaCode = value || "";
                    const chaName =
                      (originalData as Record<string, unknown> | undefined)
                        ?.customer_name != null
                        ? String(
                            (originalData as Record<string, unknown>)
                              .customer_name,
                          )
                        : "";
                    form.setFieldValue("cha_code", chaCode);
                    form.setFieldValue("cha_name", chaName);

                    const addr =
                      (originalData as Record<string, unknown> | undefined)
                        ?.addresses_data &&
                      Array.isArray(
                        (originalData as Record<string, unknown>)
                          .addresses_data,
                      ) &&
                      (
                        (originalData as Record<string, unknown>)
                          .addresses_data as Array<{
                          address?: unknown;
                        }>
                      )[0]?.address
                        ? String(
                            (
                              (originalData as Record<string, unknown>)
                                .addresses_data as Array<{
                                address?: unknown;
                              }>
                            )[0].address,
                          )
                        : "";

                    if (addr) {
                      form.setFieldValue("cha_address", toTitleCase(addr));
                    } else if (!chaCode) {
                      form.setFieldValue("cha_address", "");
                    }
                  }}
                  returnOriginalData={true}
                  minSearchLength={2}
                  dropdownZIndex={1000}
                />
              </Grid.Col>
              <Grid.Col span={8}>
                <PartyAddressField
                  label="CHA Address"
                  placeholder="Enter CHA Address"
                  value={form.values.cha_address || ""}
                  options={[]}
                  onChange={(next) => {
                    form.setFieldValue("cha_address", next);
                  }}
                />
              </Grid.Col>
            </Grid>

            {!isChaMode && (
              <>
                {/* Destination Agent Section */}
                <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
                  Destination Agent
                </Text>
                <Grid mb="xs">
                  <Grid.Col span={4}>
                    <SearchableSelect
                      label="Destination Agent Name"
                      placeholder="Type agent name"
                      apiEndpoint={URL.agent}
                      dropdownZIndex={10}
                      searchFields={["customer_name", "customer_code"]}
                      displayFormat={(item: Record<string, unknown>) => ({
                        value: String(item.customer_code), // Use code as value for API payload
                        label: String(item.customer_name), // Display name to user
                      })}
                      value={form.values.agent_name}
                      displayValue={form.values.agent_name}
                      onChange={(value, selectedData, originalData) => {
                        const newValue = selectedData?.label || value || "";
                        form.setFieldValue("agent_name", newValue);

                        // Auto-fill address from addresses_data if available
                        if (
                          newValue &&
                          originalData &&
                          (originalData as Record<string, unknown>)
                            .addresses_data
                        ) {
                          const addressesData = (
                            originalData as Record<string, unknown>
                          ).addresses_data as Array<{
                            id: number;
                            address: string;
                            email?: string;
                            address_type?: string;
                          }>;

                          const addressOptions = addressesData
                            .filter((a) => a.address)
                            .map((a) => {
                              const addr = toTitleCase(String(a.address || ""));
                              return {
                                value: addr,
                                label: addr,
                                email: String(a.email || ""),
                              };
                            });
                          setAgentAddressOptions(addressOptions);

                          const primaryAddr =
                            pickPrimaryPartyAddress(addressesData);

                          form.setFieldValue("agent_address", "");
                          if (primaryAddr?.address) {
                            form.setFieldValue(
                              "agent_address",
                              toTitleCase(String(primaryAddr.address)),
                            );
                          }
                          form.setFieldValue(
                            "agent_email",
                            String(primaryAddr?.email || ""),
                          );
                        } else {
                          setAgentAddressOptions([]);
                          form.setFieldValue("agent_address", "");
                          form.setFieldValue("agent_email", "");
                        }
                      }}
                      returnOriginalData={true}
                      error={form.errors.agent_name as string}
                      minSearchLength={2}
                    />
                  </Grid.Col>
                  <Grid.Col span={4}>
                    <FormTextInput
                      label="Destination Agent Email"
                      type="email"
                      format="normal"
                      placeholder="Enter Destination Agent Email"
                      {...form.getInputProps("agent_email")}
                      error={form.errors.agent_email}
                    />
                  </Grid.Col>

                  <Grid.Col span={4}>
                    <PartyAddressField
                      label="Destination Agent Address"
                      placeholder="Enter Destination Agent Address"
                      selectPlaceholder="Select destination agent address"
                      value={form.values.agent_address || ""}
                      options={agentAddressOptions}
                      partyKey={form.values.agent_name || ""}
                      onChange={(next, option) => {
                        form.setFieldValue("agent_address", next);
                        if (option?.email) {
                          form.setFieldValue("agent_email", option.email);
                        } else if (!next) {
                          form.setFieldValue("agent_email", "");
                        }
                      }}
                      error={form.errors.agent_address}
                    />
                  </Grid.Col>
                </Grid>
              </>
            )}

            {/* Notify Customer 1 Details */}
            <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
              Notify Customer 1 Details
            </Text>
            <Grid mb="xs">
              <Grid.Col span={4}>
                {notifyCustomerManualMode &&
                notifyCustomerSearch.trim().length >= 2 ? (
                  <FormTextInput
                    label="Notify Customer 1 Name"
                    placeholder="Enter notify customer name"
                    value={notifyCustomerSearch}
                    onChange={(e) => {
                      const v = toTitleCase(e.currentTarget.value);
                      setNotifyCustomerSearch(v);
                      form.setFieldValue("notify1_customer_name", v);
                      setNotifyCustomerAddressOptions([]);
                      setNotifyCustomerAddressCustom(false);
                      setNotifyCustomerAddressSearch("");
                      form.setFieldValue("notify1_customer_address", "");
                      form.setFieldValue("notify1_customer_email", "");
                    }}
                    error={form.errors.notify1_customer_name as string}
                  />
                ) : (
                  <Select
                    label="Notify Customer 1 Name"
                    placeholder="Select or search notify customer"
                    searchable
                    clearable
                    data={notifyCustomerOptions}
                    searchValue={notifyCustomerSearch}
                    onSearchChange={(value) => {
                      const v = toTitleCase(value);
                      setNotifyCustomerSearch(v);
                      debouncedNotifyCustomerSearch(v);
                    }}
                    value={notifyCustomerSelectedId || ""}
                    onChange={(value) => {
                      if (!value) {
                        setNotifyCustomerSelectedId("");
                        form.setFieldValue("notify1_customer_name", "");
                        form.setFieldValue("notify1_customer_address", "");
                        form.setFieldValue("notify1_customer_email", "");
                        setNotifyCustomerAddressOptions([]);
                        setNotifyCustomerAddressCustom(false);
                        setNotifyCustomerAddressSearch("");
                        setNotifyCustomerSearch("");
                        return;
                      }
                      const original =
                        notifyCustomerDataRef.current[value] || {};
                      const name = String(
                        (original as Record<string, unknown>).customer_name ||
                          "",
                      );
                      const addressOptions = mapShipmentPartyAddressOptions(
                        original as Record<string, unknown>,
                        toTitleCase,
                      );
                      const primaryAddr = addressOptions[0];
                      setNotifyCustomerAddressOptions(addressOptions);
                      setNotifyCustomerAddressCustom(false);

                      form.setFieldValue(
                        "notify1_customer_name",
                        toTitleCase(name),
                      );
                      form.setFieldValue(
                        "notify1_customer_email",
                        primaryAddr?.email || "",
                      );
                      form.setFieldValue("notify1_customer_address", "");
                      if (primaryAddr?.value) {
                        form.setFieldValue(
                          "notify1_customer_address",
                          primaryAddr.value,
                        );
                        setNotifyCustomerAddressSearch(primaryAddr.value);
                      } else {
                        setNotifyCustomerAddressSearch("");
                      }
                      setNotifyCustomerSearch(name);
                      setNotifyCustomerSelectedId(value);
                    }}
                    comboboxProps={{ zIndex: 10 }}
                    styles={{
                      input: {
                        fontSize: "13px",
                        height: "36px",
                        fontFamily: "Inter",
                      },
                      label: {
                        fontSize: "13px",
                        fontWeight: 500,
                        color: "#424242",
                        marginBottom: "4px",
                        fontFamily: "Inter",
                        fontStyle: "medium",
                      },
                    }}
                    nothingFoundMessage="No notify customer found - type to enter new"
                    error={form.errors.notify1_customer_name as string}
                  />
                )}
              </Grid.Col>
              <Grid.Col span={4}>
                <FormTextInput
                  label="Notify Customer 1 Email"
                  type="email"
                  format="normal"
                  placeholder="Enter Notify Customer 1 Email"
                  {...form.getInputProps("notify1_customer_email")}
                  error={form.errors.notify1_customer_email}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <PartyAddressField
                  label="Notify Customer 1 Address"
                  placeholder="Enter Notify Customer 1 Address"
                  selectPlaceholder="Select notify address"
                  value={form.values.notify1_customer_address || ""}
                  options={notifyCustomerAddressOptions}
                  partyKey={
                    notifyCustomerSelectedId ||
                    form.values.notify1_customer_name ||
                    ""
                  }
                  onChange={(next, option) => {
                    form.setFieldValue("notify1_customer_address", next);
                    if (option?.email) {
                      form.setFieldValue(
                        "notify1_customer_email",
                        option.email,
                      );
                    } else if (!next) {
                      form.setFieldValue("notify1_customer_email", "");
                    }
                    setNotifyCustomerAddressCustom(false);
                    setNotifyCustomerAddressSearch(next || "");
                  }}
                  error={form.errors.notify1_customer_address}
                />
              </Grid.Col>
            </Grid>

            {/* Notify Customer 2 Details */}
            <Text size="md" mt="md" fw={600} c="#105476" mb="xs">
              Notify Customer 2 Details
            </Text>
            <Grid mb="xs">
              <Grid.Col span={4}>
                {notify2CustomerHasResults === false &&
                notify2CustomerSearch.trim().length >= 2 ? (
                  <FormTextInput
                    label="Notify Customer 2 Name"
                    placeholder="Enter notify customer name"
                    value={notify2CustomerSearch}
                    onChange={(e) => {
                      const v = toTitleCase(e.currentTarget.value);
                      setNotify2CustomerSearch(v);
                      form.setFieldValue("notify2_customer_name", v);
                      setNotify2CustomerAddressOptions([]);
                      setNotify2CustomerAddressCustom(false);
                      setNotify2CustomerAddressSearch("");
                      form.setFieldValue("notify2_customer_address", "");
                      form.setFieldValue("notify2_customer_email", "");
                    }}
                    error={form.errors.notify2_customer_name as string}
                  />
                ) : (
                  <Select
                    label="Notify Customer 2 Name"
                    placeholder="Select or search notify customer"
                    searchable
                    clearable
                    data={notify2CustomerOptions}
                    searchValue={notify2CustomerSearch}
                    onSearchChange={(value) => {
                      const v = toTitleCase(value);
                      setNotify2CustomerSearch(v);
                      debouncedNotify2CustomerSearch(v);
                    }}
                    value={notify2CustomerSelectedId || ""}
                    onChange={(value) => {
                      if (!value) {
                        setNotify2CustomerSelectedId("");
                        form.setFieldValue("notify2_customer_name", "");
                        form.setFieldValue("notify2_customer_address", "");
                        form.setFieldValue("notify2_customer_email", "");
                        setNotify2CustomerAddressOptions([]);
                        setNotify2CustomerAddressCustom(false);
                        setNotify2CustomerAddressSearch("");
                        setNotify2CustomerSearch("");
                        return;
                      }
                      const original =
                        notify2CustomerDataRef.current[value] || {};
                      const name = String(
                        (original as Record<string, unknown>).customer_name ||
                          "",
                      );
                      const addressOptions = mapShipmentPartyAddressOptions(
                        original as Record<string, unknown>,
                        toTitleCase,
                      );
                      const primaryAddr = addressOptions[0];
                      setNotify2CustomerAddressOptions(addressOptions);
                      setNotify2CustomerAddressCustom(false);

                      form.setFieldValue(
                        "notify2_customer_name",
                        toTitleCase(name),
                      );
                      form.setFieldValue(
                        "notify2_customer_email",
                        primaryAddr?.email || "",
                      );
                      form.setFieldValue("notify2_customer_address", "");
                      if (primaryAddr?.value) {
                        form.setFieldValue(
                          "notify2_customer_address",
                          primaryAddr.value,
                        );
                        setNotify2CustomerAddressSearch(primaryAddr.value);
                      } else {
                        setNotify2CustomerAddressSearch("");
                      }
                      setNotify2CustomerSearch(name);
                      setNotify2CustomerSelectedId(value);
                    }}
                    comboboxProps={{ zIndex: 10 }}
                    styles={{
                      input: {
                        fontSize: "13px",
                        height: "36px",
                        fontFamily: "Inter",
                      },
                      label: {
                        fontSize: "13px",
                        fontWeight: 500,
                        color: "#424242",
                        marginBottom: "4px",
                        fontFamily: "Inter",
                        fontStyle: "medium",
                      },
                    }}
                    nothingFoundMessage="No notify customer found - type to enter new"
                    error={form.errors.notify2_customer_name as string}
                  />
                )}
              </Grid.Col>
              <Grid.Col span={4}>
                <FormTextInput
                  label="Notify Customer 2 Email"
                  type="email"
                  format="normal"
                  placeholder="Enter Notify Customer 2 Email"
                  {...form.getInputProps("notify2_customer_email")}
                  error={form.errors.notify2_customer_email}
                />
              </Grid.Col>
              <Grid.Col span={4}>
                <PartyAddressField
                  label="Notify Customer 2 Address"
                  placeholder="Enter Notify Customer 2 Address"
                  selectPlaceholder="Select notify address"
                  value={form.values.notify2_customer_address || ""}
                  options={notify2CustomerAddressOptions}
                  partyKey={
                    notify2CustomerSelectedId ||
                    form.values.notify2_customer_name ||
                    ""
                  }
                  onChange={(next, option) => {
                    form.setFieldValue("notify2_customer_address", next);
                    if (option?.email) {
                      form.setFieldValue(
                        "notify2_customer_email",
                        option.email,
                      );
                    } else if (!next) {
                      form.setFieldValue("notify2_customer_email", "");
                    }
                    setNotify2CustomerAddressCustom(false);
                    setNotify2CustomerAddressSearch(next || "");
                  }}
                  error={form.errors.notify2_customer_address}
                />
              </Grid.Col>
            </Grid>
          </Box>
        </Tabs.Panel>

        <Tabs.Panel value="2">
          <Box mt="md">
            <Text size="md" fw={600} c="#105476" mb="md">
              Cargo Details{" "}
              {cargoDetails.length > 1 && `(${cargoDetails.length})`}
            </Text>

            <Grid mb="md">
              <Grid.Col span={6}>
                <FormTextArea
                  label="Commodity Description"
                  placeholder="Enter Commodity Description"
                  minRows={4}
                  maxRows={10}
                  autosize
                  resize="vertical"
                  size="sm"
                  radius="sm"
                  value={form.values.commodity_description}
                  onChange={(e) => {
                    form.setFieldValue(
                      "commodity_description",
                      e.currentTarget.value,
                    );
                  }}
                  error={form.errors.commodity_description}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <FormTextArea
                  label="Marks No"
                  placeholder="Enter Marks No"
                  minRows={4}
                  maxRows={10}
                  autosize
                  resize="vertical"
                  size="sm"
                  radius="sm"
                  {...form.getInputProps("marks_no")}
                />
              </Grid.Col>
            </Grid>

            {/* Dynamic Cargo Rows */}
            <Box mb="md">
              {(() => {
                const showHazDetailsCols = cargoDetails.some(
                  (c) => c.haz === true,
                );
                const cargoSpans = oceanHouseCargoSpans(showHazDetailsCols);
                return (
                  <>
                    <Grid
                      mb="xs"
                      style={{
                        fontWeight: 600,
                        color: "#105476",
                      }}
                      gutter="sm"
                    >
                      <Grid.Col span={cargoSpans.container}>
                        <RequiredLabel
                          label="Container Number"
                          required={true}
                        />
                      </Grid.Col>
                      <Grid.Col span={cargoSpans.packageType}>
                        <RequiredLabel label="Package Type" required={false} />
                      </Grid.Col>
                      <Grid.Col span={cargoSpans.noOfPackages}>
                        <RequiredLabel label="No of Packages" required={true} />
                      </Grid.Col>
                      <Grid.Col span={cargoSpans.gross}>
                        <RequiredLabel
                          label="Gross Weight (KG)"
                          required={true}
                        />
                      </Grid.Col>
                      <Grid.Col span={cargoSpans.volume}>
                        <RequiredLabel label="Volume (CBM)" required={true} />
                      </Grid.Col>
                      <Grid.Col span={cargoSpans.chargeable}>
                        <RequiredLabel
                          label="Chargeable Weight (CBM)"
                          required={false}
                        />
                      </Grid.Col>
                      <Grid.Col span={cargoSpans.haz}>
                        <RequiredLabel label="Haz" required={false} />
                      </Grid.Col>
                      {showHazDetailsCols && (
                        <>
                          <Grid.Col span={cargoSpans.un}>
                            <RequiredLabel label="UN No" required={false} />
                          </Grid.Col>
                          <Grid.Col span={cargoSpans.className}>
                            <RequiredLabel label="Class" required={false} />
                          </Grid.Col>
                          <Grid.Col span={cargoSpans.pkg}>
                            <RequiredLabel label="PKG Group" required={false} />
                          </Grid.Col>
                        </>
                      )}
                      <Grid.Col span={cargoSpans.actions}>
                        <RequiredLabel label="Actions" required={false} />
                      </Grid.Col>
                    </Grid>

                    {cargoDetails.map((cargo, index) => {
                      const isHazRow = cargo.haz === true;
                      return (
                        <Fragment key={index}>
                          <Grid gutter="sm" mb="xs">
                            <Grid.Col span={cargoSpans.container}>
                              <Dropdown
                                placeholder={
                                  containerNumberOptions.length > 0
                                    ? "Select Container Number"
                                    : "No containers available"
                                }
                                searchable
                                data={containerNumberOptions}
                                value={cargo.container_number || null}
                                onChange={(value) => {
                                  const containerDetails =
                                    location.state?.containerDetails || [];
                                  const matchedContainer =
                                    containerDetails.find(
                                      (container: Record<string, unknown>) =>
                                        container.container_no === value,
                                    );
                                  const containerId =
                                    matchedContainer?.id !== undefined &&
                                    matchedContainer?.id !== null
                                      ? typeof matchedContainer.id === "number"
                                        ? matchedContainer.id
                                        : Number(matchedContainer.id)
                                      : undefined;

                                  const updated = [...cargoDetails];
                                  updated[index] = {
                                    ...updated[index],
                                    container_number: value || "",
                                    container_id: containerId,
                                  };
                                  setCargoDetails(updated);

                                  if (cargoErrors[index]?.container_number) {
                                    const newErrors = { ...cargoErrors };
                                    if (newErrors[index]) {
                                      delete newErrors[index].container_number;
                                      if (
                                        Object.keys(newErrors[index]).length ===
                                        0
                                      ) {
                                        delete newErrors[index];
                                      }
                                    }
                                    setCargoErrors(newErrors);
                                  }
                                }}
                                disabled={containerNumberOptions.length === 0}
                                clearable
                                error={cargoErrors[index]?.container_number}
                              />
                            </Grid.Col>
                            <Grid.Col span={cargoSpans.packageType}>
                              <Dropdown
                                placeholder="Package Type"
                                searchable
                                data={packageTypeOptions}
                                value={cargo.package_type || null}
                                onChange={(value) => {
                                  const updated = [...cargoDetails];
                                  updated[index] = {
                                    ...updated[index],
                                    package_type: value || "",
                                  };
                                  setCargoDetails(updated);
                                }}
                                clearable
                              />
                            </Grid.Col>
                            <Grid.Col span={cargoSpans.noOfPackages}>
                              <FormNumberInput
                                placeholder="Enter No of Packages"
                                min={0}
                                hideControls
                                value={cargo.no_of_packages || undefined}
                                onChange={(value) => {
                                  const updated = [...cargoDetails];
                                  updated[index] = {
                                    ...updated[index],
                                    no_of_packages: value as number | null,
                                  };
                                  setCargoDetails(updated);
                                  // Clear error when field is updated
                                  if (cargoErrors[index]?.no_of_packages) {
                                    const newErrors = { ...cargoErrors };
                                    if (newErrors[index]) {
                                      delete newErrors[index].no_of_packages;
                                      if (
                                        Object.keys(newErrors[index]).length ===
                                        0
                                      ) {
                                        delete newErrors[index];
                                      }
                                    }
                                    setCargoErrors(newErrors);
                                  }
                                }}
                                error={cargoErrors[index]?.no_of_packages}
                              />
                            </Grid.Col>
                            <Grid.Col span={cargoSpans.gross}>
                              <FormNumberInput
                                placeholder="Enter Gross Weight"
                                min={0}
                                hideControls
                                {...HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS}
                                value={cargo.gross_weight ?? undefined}
                                onChange={(value) => {
                                  const updated = [...cargoDetails];
                                  updated[index] =
                                    withRecalculatedChargeableWeight(
                                      {
                                        ...updated[index],
                                        gross_weight:
                                          coerceHouseCargoWeightInput(
                                            value,
                                            cargo.gross_weight,
                                          ),
                                      },
                                      "ocean",
                                    );
                                  setCargoDetails(updated);
                                  // Clear error when field is updated
                                  if (cargoErrors[index]?.gross_weight) {
                                    const newErrors = { ...cargoErrors };
                                    if (newErrors[index]) {
                                      delete newErrors[index].gross_weight;
                                      if (
                                        Object.keys(newErrors[index]).length ===
                                        0
                                      ) {
                                        delete newErrors[index];
                                      }
                                    }
                                    setCargoErrors(newErrors);
                                  }
                                }}
                                onBlur={(e) => {
                                  const raw = e.currentTarget.value
                                    .replace(/,/g, "")
                                    .trim();
                                  if (!raw) return;
                                  const updated = [...cargoDetails];
                                  updated[index] =
                                    withRecalculatedChargeableWeight(
                                      {
                                        ...updated[index],
                                        gross_weight:
                                          coerceHouseCargoWeightInput(
                                            raw,
                                            cargo.gross_weight,
                                          ),
                                      },
                                      "ocean",
                                    );
                                  setCargoDetails(updated);
                                }}
                                error={cargoErrors[index]?.gross_weight}
                              />
                            </Grid.Col>
                            <Grid.Col span={cargoSpans.volume}>
                              <FormNumberInput
                                placeholder="Enter Volume"
                                min={0}
                                hideControls
                                {...HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS}
                                value={cargo.volume ?? undefined}
                                onChange={(value) => {
                                  const updated = [...cargoDetails];
                                  updated[index] =
                                    withRecalculatedChargeableWeight(
                                      {
                                        ...updated[index],
                                        volume: coerceHouseCargoWeightInput(
                                          value,
                                          cargo.volume,
                                        ),
                                      },
                                      "ocean",
                                    );
                                  setCargoDetails(updated);
                                  // Clear error when field is updated
                                  if (cargoErrors[index]?.volume) {
                                    const newErrors = { ...cargoErrors };
                                    if (newErrors[index]) {
                                      delete newErrors[index].volume;
                                      if (
                                        Object.keys(newErrors[index]).length ===
                                        0
                                      ) {
                                        delete newErrors[index];
                                      }
                                    }
                                    setCargoErrors(newErrors);
                                  }
                                }}
                                onBlur={(e) => {
                                  const raw = e.currentTarget.value
                                    .replace(/,/g, "")
                                    .trim();
                                  if (!raw) return;
                                  const updated = [...cargoDetails];
                                  updated[index] =
                                    withRecalculatedChargeableWeight(
                                      {
                                        ...updated[index],
                                        volume: coerceHouseCargoWeightInput(
                                          raw,
                                          cargo.volume,
                                        ),
                                      },
                                      "ocean",
                                    );
                                  setCargoDetails(updated);
                                }}
                                error={cargoErrors[index]?.volume}
                              />
                            </Grid.Col>
                            <Grid.Col span={cargoSpans.chargeable}>
                              <FormTextInput
                                placeholder=""
                                format="normal"
                                value={formatHouseCargoChargeableDisplay(
                                  cargo.gross_weight,
                                  cargo.volume,
                                  "ocean",
                                )}
                                readOnly
                                disabled
                              />
                            </Grid.Col>
                            <Grid.Col span={cargoSpans.haz}>
                              <Dropdown
                                placeholder="Select Haz"
                                searchable
                                data={[
                                  { value: "Yes", label: "Yes" },
                                  { value: "No", label: "No" },
                                ]}
                                value={
                                  cargo.haz === true
                                    ? "Yes"
                                    : cargo.haz === false
                                      ? "No"
                                      : null
                                }
                                onChange={(value) => {
                                  const updated = [...cargoDetails];
                                  const nextHaz =
                                    value === "Yes" ? true : false;
                                  updated[index] = {
                                    ...updated[index],
                                    haz: nextHaz,
                                    ...(nextHaz !== true
                                      ? {
                                          un_no: "",
                                          class_name: "",
                                          pkg_group: "",
                                        }
                                      : {}),
                                  };
                                  setCargoDetails(updated);
                                }}
                              />
                            </Grid.Col>
                            {showHazDetailsCols &&
                              (isHazRow ? (
                                <>
                                  <Grid.Col span={cargoSpans.un}>
                                    <FormTextInput
                                      placeholder="UN No"
                                      format="normal"
                                      value={cargo.un_no || ""}
                                      onChange={(e) => {
                                        const updated = [...cargoDetails];
                                        updated[index] = {
                                          ...updated[index],
                                          un_no: e.currentTarget.value,
                                        };
                                        setCargoDetails(updated);
                                      }}
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={cargoSpans.className}>
                                    <FormTextInput
                                      placeholder="Class"
                                      format="normal"
                                      value={cargo.class_name || ""}
                                      onChange={(e) => {
                                        const updated = [...cargoDetails];
                                        updated[index] = {
                                          ...updated[index],
                                          class_name: e.currentTarget.value,
                                        };
                                        setCargoDetails(updated);
                                      }}
                                    />
                                  </Grid.Col>
                                  <Grid.Col span={cargoSpans.pkg}>
                                    <FormTextInput
                                      placeholder="PKG Group"
                                      format="normal"
                                      value={cargo.pkg_group || ""}
                                      onChange={(e) => {
                                        const updated = [...cargoDetails];
                                        updated[index] = {
                                          ...updated[index],
                                          pkg_group: e.currentTarget.value,
                                        };
                                        setCargoDetails(updated);
                                      }}
                                    />
                                  </Grid.Col>
                                </>
                              ) : (
                                <>
                                  <Grid.Col span={cargoSpans.un} />
                                  <Grid.Col span={cargoSpans.className} />
                                  <Grid.Col span={cargoSpans.pkg} />
                                </>
                              ))}
                            <Grid.Col span={cargoSpans.actions}>
                              <Group gap="xs">
                                {cargoDetails.length > 1 && (
                                  <Button
                                    size="sm"
                                    px={12}
                                    variant="light"
                                    color="red"
                                    onClick={() => {
                                      const updated = cargoDetails.filter(
                                        (_, i) => i !== index,
                                      );
                                      setCargoDetails(updated);
                                    }}
                                  >
                                    <IconTrash size={16} />
                                  </Button>
                                )}
                                {cargoDetails.length - 1 === index && (
                                  <Button
                                    size="sm"
                                    px={12}
                                    variant="light"
                                    color="#105476"
                                    onClick={() => {
                                      setCargoDetails([
                                        ...cargoDetails,
                                        {
                                          container_number: "",
                                          package_type: "",
                                          no_of_packages: null,
                                          gross_weight: null,
                                          volume: null,
                                          chargeable_weight: null,
                                          haz: null,
                                          un_no: "",
                                          class_name: "",
                                          pkg_group: "",
                                        },
                                      ]);
                                    }}
                                  >
                                    <IconPlus size={16} />
                                  </Button>
                                )}
                              </Group>
                            </Grid.Col>
                          </Grid>
                        </Fragment>
                      );
                    })}
                  </>
                );
              })()}
            </Box>

            {isLclShipment && (
              <Box mt="md">
                <BookingDimensionsSection
                  headerTitle="Dimensions"
                  service="LCL"
                  dimensionUnit={dimensionUnit}
                  rows={dimensions}
                  onUnitChange={setDimensionUnit}
                  onRowsChange={setDimensions}
                  onTotalsChange={() => {}}
                  readOnly={isReadOnly}
                />
              </Box>
            )}
          </Box>
        </Tabs.Panel>

        <Tabs.Panel value="3">
          <Box mt="md">
            <Group justify="space-between" align="center" mb="md">
              <Text size="md" fw={600} c="#105476">
                Charges{" "}
                {chargesForm.values.charges.length > 1 &&
                  ` (${chargesForm.values.charges.length})`}
              </Text>
              {location.state?.job?.id != null && !isReadOnly && (
                <Group gap="xs">
                  <Button
                    variant="outline"
                    color="#105476"
                    onClick={() => {
                      const toStr = (v: unknown) => String(v ?? "").trim();
                      const fullDetail = getCurrentHousingDetail();
                      const houseShipmentNo = toStr(
                        (fullDetail as { shipment_id?: unknown }).shipment_id ??
                          (editData as { shipment_id?: unknown } | undefined)
                            ?.shipment_id,
                      );
                      const jobId = toStr(
                        (
                          location.state?.job as {
                            job_id?: unknown;
                            shipment_id?: unknown;
                          } | null
                        )?.job_id ??
                          (
                            location.state?.job as {
                              shipment_id?: unknown;
                            } | null
                          )?.shipment_id ??
                          location.state?.job?.id ??
                          houseShipmentNo,
                      );
                      const built = buildHouseSupplierInvoicePrefill({
                        houseCharges: Array.isArray(chargesForm.values.charges)
                          ? chargesForm.values.charges
                          : [],
                        houseShipmentNo,
                        jobId,
                      });
                      if (!built.ok) {
                        ToastNotification({
                          type: "error",
                          message: built.message,
                        });
                        return;
                      }
                      navigate(supplierInvoiceCreatePath(false), {
                        state: {
                          prefillSupplierInvoiceFromJob: built.prefill,
                        },
                      });
                    }}
                  >
                    Create Supplier Invoice
                  </Button>
                  <Button
                    variant="outline"
                    color="#105476"
                    onClick={() => {
                      const toStr = (v: unknown) => String(v ?? "").trim();
                      const fullDetail = getCurrentHousingDetail();
                      const houseShipmentNo = toStr(
                        (fullDetail as { shipment_id?: unknown }).shipment_id ??
                          (editData as { shipment_id?: unknown } | undefined)
                            ?.shipment_id,
                      );
                      const jobId = toStr(
                        (
                          location.state?.job as {
                            job_id?: unknown;
                            shipment_id?: unknown;
                          } | null
                        )?.job_id ??
                          (
                            location.state?.job as {
                              shipment_id?: unknown;
                            } | null
                          )?.shipment_id ??
                          location.state?.job?.id ??
                          houseShipmentNo,
                      );
                      const built = buildHouseSupplierInvoicePrefill({
                        houseCharges: Array.isArray(chargesForm.values.charges)
                          ? chargesForm.values.charges
                          : [],
                        houseShipmentNo,
                        jobId,
                      });
                      if (!built.ok) {
                        ToastNotification({
                          type: "error",
                          message: built.message,
                        });
                        return;
                      }
                      navigate(supplierInvoiceCreatePath(true), {
                        state: {
                          prefillSupplierInvoiceFromJob: built.prefill,
                        },
                      });
                    }}
                  >
                    Create Supplier (RCM)
                  </Button>
                  <Button
                    variant="outline"
                    color="#105476"
                    onClick={() => {
                      const fullDetail = getCurrentHousingDetail();
                      const charges = Array.isArray(fullDetail.charges)
                        ? fullDetail.charges
                        : [];

                      const chargesFromHouse = charges
                        .filter(
                          (e: any) =>
                            e?.charge_id != null ||
                            (e?.charge_name &&
                              String(e.charge_name).trim() !== ""),
                        )
                        .map((e: any) =>
                          mapChargeToPaymentRequestPrefill(e, {
                            // NOTE: PRQ "Job Id" should receive shipment_id from house context
                            job_no: String(
                              (fullDetail as { shipment_id?: unknown })
                                ?.shipment_id ??
                                (
                                  location.state?.job as {
                                    shipment_id?: unknown;
                                  } | null
                                )?.shipment_id ??
                                location.state?.job?.job_id ??
                                location.state?.job?.id ??
                                "",
                            ),
                            sub_job: String(
                              fullDetail?.hbl_number ??
                                fullDetail?.hbl_no ??
                                fullDetail?.id ??
                                "",
                            ),
                          }),
                        );

                      const firstSupplier =
                        charges.find(
                          (e: any) =>
                            String(e?.supplier_code ?? "").trim() !== "" ||
                            String(e?.supplier_name ?? "").trim() !== "",
                        ) ?? null;

                      navigate("/payment-request/create", {
                        state: {
                          serviceType:
                            location.state?.mblDetails?.service || "FCL",
                          voucherType: "OCEAN EXPORTS",
                          chargesFromEstimates:
                            chargesFromHouse.length > 0
                              ? chargesFromHouse
                              : undefined,
                          supplier:
                            firstSupplier != null
                              ? {
                                  supplier_code: String(
                                    firstSupplier?.supplier_code ?? "",
                                  ),
                                  supplier_name: String(
                                    firstSupplier?.supplier_name ?? "",
                                  ),
                                }
                              : null,
                          job_reference_1: String(
                            (fullDetail as { shipment_id?: unknown })
                              ?.shipment_id ??
                              (
                                location.state?.job as {
                                  shipment_id?: unknown;
                                } | null
                              )?.shipment_id ??
                              location.state?.job?.job_id ??
                              location.state?.job?.id ??
                              "",
                          ),
                          ...(location.state?.job && {
                            job: location.state.job,
                          }),
                        },
                      });
                    }}
                  >
                    Create PRQ
                  </Button>
                  <Button
                    variant="outline"
                    color="#105476"
                    onClick={() => {
                      const fullDetail = getCurrentHousingDetail();
                      const prepaidCharges = (fullDetail.charges ?? []).filter(
                        (c: { pp_cc?: string }) =>
                          String(c.pp_cc ?? "").trim() === "Prepaid",
                      );
                      const detailForInvoice = {
                        ...fullDetail,
                        charges: prepaidCharges,
                      };
                      navigate("/SeaExport/export-job/credit-note", {
                        state: {
                          serviceType:
                            location.state?.mblDetails?.service || "FCL",
                          hawbDetails: [detailForInvoice],
                          housingDetails: [detailForInvoice],
                          is_agent: false,
                          billToFrom: resolveExportHouseInvoiceBillTo(
                            fullDetail as Record<string, unknown>,
                          ),
                          ...(location.state?.job && {
                            job: location.state.job,
                          }),
                          ...(location.state?.mblDetails && {
                            mblDetails: location.state.mblDetails,
                          }),
                          ...(location.state?.carrierDetails && {
                            carrierDetails: location.state.carrierDetails,
                          }),
                          ...(location.state?.routings && {
                            routings: location.state.routings,
                          }),
                        },
                      });
                    }}
                  >
                    Create Credit Note
                  </Button>
                  <Button
                    variant="outline"
                    color="#105476"
                    onClick={() => {
                      const fullDetail = getCurrentHousingDetail();
                      const currencyArr = (currencyData ?? []) as {
                        id?: number;
                        code?: string;
                        currency_code?: string;
                      }[];
                      // Pass house charge / currency / ROE as shown on the house form.
                      const prepaidCharges = (fullDetail.charges ?? [])
                        .filter(
                          (c: { pp_cc?: string }) =>
                            String(c.pp_cc ?? "").trim() === "Prepaid",
                        )
                        .map((c) => {
                          const currencyId = String(
                            (c as { currency_id?: string | number | null })
                              .currency_id ?? "",
                          ).trim();
                          const rawCode = String(
                            (c as { currency?: string | null }).currency ?? "",
                          ).trim();
                          const currencyCode =
                            resolveCurrencyCode(
                              {
                                currency: rawCode,
                                currency_id: currencyId,
                              },
                              currencyArr,
                            ) || (!/^\d+$/.test(rawCode) ? rawCode : "");
                          return {
                            ...c,
                            currency: currencyCode || rawCode,
                            currency_id: currencyId,
                            currency_code: currencyCode || rawCode,
                            currency_details: {
                              currency_id: currencyId
                                ? Number(currencyId)
                                : undefined,
                              currency_code: currencyCode || undefined,
                            },
                            roe: (c as { roe?: number | null }).roe,
                            charge_id: (c as { charge_id?: number | null })
                              .charge_id,
                            charge_name: (c as { charge_name?: string })
                              .charge_name,
                          };
                        });
                      const detailForInvoice = {
                        ...fullDetail,
                        charges: prepaidCharges,
                      };
                      navigate("/SeaExport/export-job/invoice", {
                          state: {
                            serviceType:
                              location.state?.mblDetails?.service || "FCL",
                            hawbDetails: [detailForInvoice],
                            housingDetails: [detailForInvoice],
                            is_agent: false,
                            billToFrom: resolveExportHouseInvoiceBillTo(
                              fullDetail as Record<string, unknown>,
                            ),
                            ...(location.state?.job && {
                              job: location.state.job,
                            }),
                            ...(location.state?.mblDetails && {
                              mblDetails: location.state.mblDetails,
                            }),
                            ...(location.state?.carrierDetails && {
                              carrierDetails: location.state.carrierDetails,
                            }),
                            ...(location.state?.routings && {
                              routings: location.state.routings,
                            }),
                          },
                        });
                      }}
                  >
                    Create Invoice
                  </Button>
                </Group>
              )}
            </Group>

            {/* Dynamic Charges Rows */}
            <Box mb="md">
              {/* Group title row: Sell / Cost */}
              <Grid mb={2} gutter="sm" style={{ fontWeight: 700 }}>
                <Grid.Col span={1.2} />
                <Grid.Col span={0.8} />
                <Grid.Col span={1} />
                <Grid.Col span={0.7} />
                <Grid.Col span={0.6} />
                <Grid.Col span={0.6} />
                <Grid.Col span={2.1}>
                  <Box
                    style={{
                      border: "1.5px solid #228be6",
                      borderRadius: 6,
                      textAlign: "center",
                      padding: "2px 0",
                      color: "#228be6",
                      fontSize: 12,
                      fontWeight: 700,
                      letterSpacing: 1,
                    }}
                  >
                    SELL
                  </Box>
                </Grid.Col>
                <Grid.Col span={4.3}>
                  <Box
                    style={{
                      border: "1.5px solid #e67700",
                      borderRadius: 6,
                      textAlign: "center",
                      padding: "2px 0",
                      color: "#e67700",
                      fontSize: 12,
                      fontWeight: 700,
                      letterSpacing: 1,
                    }}
                  >
                    COST
                  </Box>
                </Grid.Col>
                <Grid.Col span={0.5} />
              </Grid>
              <Grid
                mb="xs"
                style={{
                  fontWeight: 600,
                  color: "#105476",
                }}
                gutter="sm"
              >
                <Grid.Col span={1.2}>
                  <RequiredLabel label="Charge Name" required={true} />
                </Grid.Col>
                <Grid.Col span={0.8}>
                  <RequiredLabel label="PP/CC" required={true} />
                </Grid.Col>
                <Grid.Col span={1}>
                  <RequiredLabel label="Unit" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Sell Currency" required={true} />
                </Grid.Col>
                <Grid.Col span={0.6}>
                  <RequiredLabel label="Sell ROE" required={true} />
                </Grid.Col>
                <Grid.Col span={0.6}>
                  <RequiredLabel label="No of Unit" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Amount/Unit" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Amount" required={true} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Sell Local Amt" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Cost Currency" required={false} />
                </Grid.Col>
                <Grid.Col span={0.6}>
                  <RequiredLabel label="Cost ROE" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Cost/Unit" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Total Cost" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Cost Local Amt" required={false} />
                </Grid.Col>
                <Grid.Col span={0.9}>
                  <RequiredLabel label="Supplier" required={false} />
                </Grid.Col>
                <Grid.Col span={0.5}>
                  <RequiredLabel label="Actions" required={false} />
                </Grid.Col>
              </Grid>

              {chargesForm.values.charges.map((charge, index) => (
                <Grid key={index} gutter="sm" mb="xs">
                  <Grid.Col span={1.2}>
                    <SearchableSelect
                      placeholder="Type charge name"
                      apiEndpoint={URL.chargeMaster}
                      searchFields={["charge_name", "charge_code"]}
                      displayFormat={(item: Record<string, unknown>) => ({
                        value: String(item.id ?? ""),
                        label: String(item.charge_name ?? ""),
                      })}
                      value={
                        charge.charge_id != null
                          ? String(charge.charge_id)
                          : null
                      }
                      displayValue={charge.charge_name || undefined}
                      returnOriginalData
                      onChange={(value, selectedData, originalData) => {
                        const chargeId = value ? Number(value) : null;
                        const chargeName = selectedData?.label ?? "";
                        chargesForm.setFieldValue(
                          `charges.${index}.charge_id`,
                          chargeId,
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.charge_name`,
                          chargeName,
                        );
                        if (chargeErrors[index]?.charge_name) {
                          const newErrors = { ...chargeErrors };
                          if (newErrors[index]) {
                            delete newErrors[index].charge_name;
                            if (Object.keys(newErrors[index]).length === 0) {
                              delete newErrors[index];
                            }
                          }
                          setChargeErrors(newErrors);
                        }

                        if (!value) return;
                        const defaultUnitCode = resolveAutoUnitForNewCharge({
                          calculationType: (
                            originalData as {
                              calculation_type?: string;
                            } | null
                          )?.calculation_type,
                          service: jobService,
                          currentUnitId: charge.unit_id,
                          currentUnitCode: charge.unit_code,
                        });
                        if (!defaultUnitCode) return;
                        const unitOpt = findJobUnitOptionByCode(
                          defaultUnitCode,
                          unitOptions,
                        );
                        if (!unitOpt) return;
                        const updated = applyJobChargeUnitChange(
                          {
                            ...charge,
                            charge_id: chargeId,
                            charge_name: chargeName,
                          },
                          unitOpt.value,
                          unitOptions,
                          jobService,
                          bookingCargoForCharges,
                          jobChargeNoOfUnitContext,
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.unit_id`,
                          updated.unit_id ?? "",
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.unit_code`,
                          updated.unit_code ?? "",
                        );
                        if (
                          charge.no_of_unit === null ||
                          charge.no_of_unit === undefined
                        ) {
                          chargesForm.setFieldValue(
                            `charges.${index}.no_of_unit`,
                            updated.no_of_unit ?? null,
                          );
                        }
                      }}
                      error={chargeErrors[index]?.charge_name}
                      minSearchLength={2}
                      dropdownZIndex={1000}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.8}>
                    <Dropdown
                      placeholder="PP/CC"
                      searchable
                      data={[
                        { value: "Prepaid", label: "Prepaid" },
                        { value: "Collect", label: "Collect" },
                      ]}
                      value={charge.pp_cc || null}
                      onChange={(value) => {
                        chargesForm.setFieldValue(
                          `charges.${index}.pp_cc`,
                          value || "",
                        );
                        // Clear error when field is updated
                        if (chargeErrors[index]?.pp_cc) {
                          const newErrors = { ...chargeErrors };
                          if (newErrors[index]) {
                            delete newErrors[index].pp_cc;
                            if (Object.keys(newErrors[index]).length === 0) {
                              delete newErrors[index];
                            }
                          }
                          setChargeErrors(newErrors);
                        }
                      }}
                      error={chargeErrors[index]?.pp_cc}
                    />
                  </Grid.Col>
                  <Grid.Col span={1}>
                    <Dropdown
                      placeholder="Select Unit"
                      searchable
                      data={unitOptions}
                      value={charge.unit_id || null}
                      onChange={(value) => {
                        const unitId = value ?? "";
                        if (unitId === (charge.unit_id || "")) return;
                        const updated = applyJobChargeUnitChange(
                          charge,
                          unitId,
                          unitOptions,
                          jobService,
                          bookingCargoForCharges,
                          jobChargeNoOfUnitContext,
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.unit_id`,
                          updated.unit_id ?? "",
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.unit_code`,
                          updated.unit_code ?? "",
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.no_of_unit`,
                          updated.no_of_unit ?? null,
                        );
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <Dropdown
                      placeholder="Select Currency"
                      searchable
                      data={currencyOptions}
                      value={charge.currency_id || null}
                      onChange={(value) => {
                        const currencyId = value ?? "";
                        const code =
                          currencyOptions.find((o) => o.value === currencyId)
                            ?.label ?? "";
                        chargesForm.setFieldValue(
                          `charges.${index}.currency_id`,
                          currencyId,
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.currency`,
                          code,
                        );
                        if (isBaseCurrency(code)) {
                          chargesForm.setFieldValue(`charges.${index}.roe`, 1);
                        } else {
                          void ensureRoeForCurrency(code).then((roe) => {
                            chargesForm.setFieldValue(
                              `charges.${index}.roe`,
                              roe,
                            );
                          });
                        }
                        if (chargeErrors[index]?.currency_id) {
                          const newErrors = { ...chargeErrors };
                          if (newErrors[index]) {
                            delete newErrors[index].currency_id;
                            if (Object.keys(newErrors[index]).length === 0)
                              delete newErrors[index];
                          }
                          setChargeErrors(newErrors);
                        }
                      }}
                      error={chargeErrors[index]?.currency_id}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.6}>
                    <FormNumberInput
                      placeholder="ROE"
                      min={0}
                      hideControls
                      decimalScale={ROE_DECIMAL_PLACES}
                      readOnly={isChargeBaseCurrencyFor(
                        charge,
                        (currencyData ?? []) as {
                          id?: number;
                          code?: string;
                          currency_code?: string;
                        }[],
                      )}
                      value={charge.roe || undefined}
                      onChange={(value) => {
                        if (
                          isChargeBaseCurrencyFor(
                            charge,
                            (currencyData ?? []) as {
                              id?: number;
                              code?: string;
                              currency_code?: string;
                            }[],
                          )
                        ) {
                          chargesForm.setFieldValue(`charges.${index}.roe`, 1);
                          return;
                        }
                        const roe = value as number | null;
                        chargesForm.setFieldValue(`charges.${index}.roe`, roe);
                        const currencyArr = (currencyData ?? []) as {
                          id?: number;
                          code?: string;
                          currency_code?: string;
                        }[];
                        const roeError = validateRoeField(
                          resolveCurrencyCode(charge, currencyArr),
                          roe,
                          charge.currency_id,
                        );
                        if (roeError) {
                          setChargeErrors((prev) => ({
                            ...prev,
                            [index]: { ...(prev[index] ?? {}), roe: roeError },
                          }));
                        } else {
                          setChargeErrors((prev) => {
                            if (!prev[index]?.roe) return prev;
                            const newErrors = { ...prev };
                            if (newErrors[index]) {
                              delete newErrors[index].roe;
                              if (Object.keys(newErrors[index]).length === 0)
                                delete newErrors[index];
                            }
                            return newErrors;
                          });
                        }
                      }}
                      error={chargeErrors[index]?.roe}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.6}>
                    <FormNumberInput
                      placeholder="No of Unit"
                      min={0}
                      hideControls
                      {...jobChargeNoOfUnitInputProps(
                        charge.unit_code ?? "",
                        unitOptions.find((o) => o.value === charge.unit_id)
                          ?.label,
                      )}
                      value={
                        chargesForm.values.charges[index].no_of_unit ??
                        undefined
                      }
                      onChange={(value) => {
                        const noOfUnit = value as number | null;
                        chargesForm.setFieldValue(
                          `charges.${index}.no_of_unit`,
                          noOfUnit,
                        );
                        const currentCharge = chargesForm.values.charges[index];
                        if (
                          currentCharge.amount_per_unit != null &&
                          noOfUnit != null
                        ) {
                          chargesForm.setFieldValue(
                            `charges.${index}.amount`,
                            clampCurrencyMoneyAmountBound(
                              Number(noOfUnit) * currentCharge.amount_per_unit,
                            ),
                          );
                        }
                        if (
                          currentCharge.unit_cost != null &&
                          noOfUnit != null
                        ) {
                          chargesForm.setFieldValue(
                            `charges.${index}.total_cost`,
                            clampCurrencyMoneyAmountBound(
                              noOfUnit * currentCharge.unit_cost,
                            ),
                          );
                        } else {
                          chargesForm.setFieldValue(
                            `charges.${index}.total_cost`,
                            null,
                          );
                        }
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <FormNumberInput
                      placeholder="Amount/Unit"
                      min={0}
                      hideControls
                      decimalScale={currencyAmountDecimalScale}
                      value={charge.amount_per_unit ?? undefined}
                      onChange={(value) => {
                        const amountPerUnit = value as number | null;
                        chargesForm.setFieldValue(
                          `charges.${index}.amount_per_unit`,
                          amountPerUnit,
                        );
                        const currentCharge = chargesForm.values.charges[index];
                        if (
                          amountPerUnit != null &&
                          currentCharge.no_of_unit != null
                        ) {
                          chargesForm.setFieldValue(
                            `charges.${index}.amount`,
                            clampCurrencyMoneyAmountBound(
                              currentCharge.no_of_unit * amountPerUnit,
                            ),
                          );
                        } else {
                          chargesForm.setFieldValue(
                            `charges.${index}.amount`,
                            null,
                          );
                        }
                        if (chargeErrors[index]?.amount_per_unit) {
                          const newErrors = { ...chargeErrors };
                          if (newErrors[index]) {
                            delete newErrors[index].amount_per_unit;
                            if (Object.keys(newErrors[index]).length === 0)
                              delete newErrors[index];
                          }
                          setChargeErrors(newErrors);
                        }
                      }}
                      error={chargeErrors[index]?.amount_per_unit}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <FormNumberInput
                      placeholder="Amount"
                      min={0}
                      hideControls
                      decimalScale={currencyAmountDecimalScale}
                      value={charge.amount ?? undefined}
                      onChange={(value) => {
                        chargesForm.setFieldValue(
                          `charges.${index}.amount`,
                          value as number | null,
                        );
                        if (chargeErrors[index]?.amount) {
                          const newErrors = { ...chargeErrors };
                          if (newErrors[index]) {
                            delete newErrors[index].amount;
                            if (Object.keys(newErrors[index]).length === 0)
                              delete newErrors[index];
                          }
                          setChargeErrors(newErrors);
                        }
                      }}
                      error={chargeErrors[index]?.amount}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <FormNumberInput
                      placeholder="Sell Local Amt"
                      min={0}
                      hideControls
                      groupThousands
                      decimalScale={localAmountDecimalScale}
                      value={charge.sell_local_amount ?? undefined}
                      onChange={(value) => {
                        chargesForm.setFieldValue(
                          `charges.${index}.sell_local_amount`,
                          value as number | null,
                        );
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <Dropdown
                      placeholder="Select Currency"
                      searchable
                      data={currencyOptions}
                      value={charge.cost_currency_id || null}
                      onChange={(value) => {
                        const currencyId = value ?? "";
                        const code =
                          currencyOptions.find((o) => o.value === currencyId)?.label ?? "";
                        chargesForm.setFieldValue(
                          `charges.${index}.cost_currency_id`,
                          currencyId,
                        );
                        chargesForm.setFieldValue(`charges.${index}.cost_currency`, code);
                        if (isBaseCurrency(code)) {
                          chargesForm.setFieldValue(`charges.${index}.cost_roe`, 1);
                        } else {
                          void ensureRoeForCurrency(code).then((roe) => {
                            chargesForm.setFieldValue(`charges.${index}.cost_roe`, roe);
                          });
                        }
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.6}>
                    <FormNumberInput
                      placeholder="ROE"
                      min={0}
                      hideControls
                      decimalScale={ROE_DECIMAL_PLACES}
                      readOnly={isChargeBaseCurrencyFor(
                        {
                          currency: charge.cost_currency,
                          currency_id: charge.cost_currency_id,
                        },
                        (currencyData ?? []) as {
        id?: number;
        code?: string;
        currency_code?: string;
      }[],
                      )}
                      value={charge.cost_roe || undefined}
                      onChange={(value) => {
                        const costCharge = {
                          currency: charge.cost_currency,
                          currency_id: charge.cost_currency_id,
                        };
                        const currencyArr = (currencyData ?? []) as {
        id?: number;
        code?: string;
        currency_code?: string;
      }[];
                        if (isChargeBaseCurrencyFor(costCharge, currencyArr)) {
                          chargesForm.setFieldValue(`charges.${index}.cost_roe`, 1);
                          return;
                        }
                        const roe = value as number | null;
                        chargesForm.setFieldValue(`charges.${index}.cost_roe`, roe);
                        const roeError = validateRoeField(
                          resolveCurrencyCode(costCharge, currencyArr),
                          roe,
                          charge.cost_currency_id,
                        );
                        if (roeError) {
                          setChargeErrors((prev) => ({
                            ...prev,
                            [index]: { ...(prev[index] ?? {}), cost_roe: roeError },
                          }));
                        } else {
                          setChargeErrors((prev) => {
                            if (!prev[index]?.cost_roe) return prev;
                            const newErrors = { ...prev };
                            if (newErrors[index]) {
                              delete newErrors[index].cost_roe;
                              if (Object.keys(newErrors[index]).length === 0)
                                delete newErrors[index];
                            }
                            return newErrors;
                          });
                        }
                      }}
                      error={chargeErrors[index]?.cost_roe}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <FormNumberInput
                      placeholder="Cost/Unit"
                      min={0}
                      hideControls
                      decimalScale={currencyAmountDecimalScale}
                      value={charge.unit_cost ?? undefined}
                      onChange={(value) => {
                        const unitCost = value as number | null;
                        chargesForm.setFieldValue(
                          `charges.${index}.unit_cost`,
                          unitCost,
                        );
                        const currentCharge = chargesForm.values.charges[index];
                        if (
                          unitCost != null &&
                          currentCharge.no_of_unit != null
                        ) {
                          chargesForm.setFieldValue(
                            `charges.${index}.total_cost`,
                            clampCurrencyMoneyAmountBound(
                              currentCharge.no_of_unit * unitCost,
                            ),
                          );
                        } else {
                          chargesForm.setFieldValue(
                            `charges.${index}.total_cost`,
                            null,
                          );
                        }
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <FormNumberInput
                      placeholder="Total Cost"
                      min={0}
                      hideControls
                      groupThousands
                      decimalScale={currencyAmountDecimalScale}
                      value={charge.total_cost ?? undefined}
                      onChange={(value) => {
                        chargesForm.setFieldValue(
                          `charges.${index}.total_cost`,
                          value as number | null,
                        );
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.7}>
                    <FormNumberInput
                      placeholder="Cost Local Amt"
                      min={0}
                      hideControls
                      groupThousands
                      decimalScale={localAmountDecimalScale}
                      value={charge.cost_local_amount ?? undefined}
                      onChange={(value) => {
                        chargesForm.setFieldValue(
                          `charges.${index}.cost_local_amount`,
                          value as number | null,
                        );
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col span={0.9}>
                    <SearchableSelect
                      placeholder="Type supplier"
                      apiEndpoint={ESTIMATE_SUPPLIER_ENDPOINT}
                      postBody={estimateSupplierPostBody}
                      searchFields={["customer_name", "customer_code"]}
                      displayFormat={estimateSupplierDisplayFormat}
                      value={
                        charge.supplier_code
                          ? String(charge.supplier_code)
                          : null
                      }
                      displayValue={charge.supplier_name || undefined}
                      onChange={(value, selectedData) => {
                        chargesForm.setFieldValue(
                          `charges.${index}.supplier_code`,
                          value || "",
                        );
                        chargesForm.setFieldValue(
                          `charges.${index}.supplier_name`,
                          selectedData?.label || "",
                        );
                      }}
                      minSearchLength={2}
                      dropdownZIndex={1000}
                      styles={{
                        input: {
                          fontSize: "13px",
                          fontFamily: "Inter",
                          height: "36px",
                        },
                      }}
                    />
                  </Grid.Col>
                  <Grid.Col
                    span={0.5}
                    style={{
                      display: "flex",
                      gap: "6px",
                      alignItems: "center",
                      justifyContent: "flex-start",
                    }}
                  >
                    {chargesForm.values.charges.length - 1 === index && (
                      <ActionIcon
                        variant="light"
                        color="#105476"
                        onClick={() => {
                          chargesForm.insertListItem("charges", {
                            charge_id: null,
                            charge_name: "",
                            pp_cc: "Prepaid",
                            unit_id: "",
                            unit_code: "",
                            ...branchCurrencyDefaults,
                            ...branchCostCurrencyDefaults,
                            no_of_unit: null,
                            amount_per_unit: null,
                            amount: null,
                            sell_local_amount: null,
                            unit_cost: null,
                            total_cost: null,
                            cost_local_amount: null,
                            supplier_code: "",
                            supplier_name: "",
                          });
                        }}
                      >
                        <IconPlus size={16} />
                      </ActionIcon>
                    )}
                    {chargesForm.values.charges.length > 1 && (
                      <ActionIcon
                        variant="light"
                        color="red"
                        onClick={() => {
                          chargesForm.removeListItem("charges", index);
                        }}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    )}
                  </Grid.Col>
                </Grid>
              ))}

              <ChargesLocalAmountTotalsRow
                offsetBeforeSellCol={6.3}
                amountColSpan={0.7}
                sellColSpan={0.7}
                middleColSpan={2.7}
                costColSpan={0.7}
                house={{
                  charges: getMeaningfulHouseCharges(
                    chargesForm.values.charges,
                  ),
                  mawb_charges: (editData as { mawb_charges?: unknown })
                    ?.mawb_charges as
                    | Array<{
                        sell_local_amount?: unknown;
                        cost_local_amount?: unknown;
                      }>
                    | undefined,
                  mbl_charges: (editData as { mbl_charges?: unknown })
                    ?.mbl_charges as
                    | Array<{
                        sell_local_amount?: unknown;
                        cost_local_amount?: unknown;
                      }>
                    | undefined,
                  summary: (
                    editData as {
                      summary?: {
                        total_local_sell?: number | string | null;
                        total_local_cost?: number | string | null;
                      };
                    }
                  )?.summary,
                }}
                branches={user?.branches}
              />
            </Box>
          </Box>
        </Tabs.Panel>

        {isEditMode && (
          <Tabs.Panel value="4" className={JOB_ACCOUNTS_TAB_PANEL_CLASS}>
            <JobAccountsDocumentsTable
              documents={invoiceList}
              loading={invoiceListLoading}
              jobBasePath={jobModuleBasePath}
              accountsTabIndex={4}
              isReadOnly={isReadOnly}
              total={invoiceListTotal}
              pageIndex={pageIndex}
              pageSize={pageSize}
              onPageChange={setPageIndex}
              searchFilters={searchFilters}
              onSearchFilterChange={setSearchFilter}
              job={location.state?.job}
              deletingId={invoiceDeletingId}
              expandedRowId={expandedInvoiceRowId}
              setExpandedRowId={setExpandedInvoiceRowId}
              onRequestDeleteInvoice={requestDeleteInvoice}
              onRequestDeleteReverseInvoice={requestDeleteReverseInvoice}
              onRequestDeleteDocument={requestDeleteDocument}
              deleteConfirmProps={deleteConfirmProps}
            />
          </Tabs.Panel>
        )}
      </Tabs>

      <HousePageDocumentsModal
        documents={housePageDocuments}
        readOnly={documentsReadOnly}
      />

      <Modal
        opened={confirmBackToListOpen}
        onClose={() => setConfirmBackToListOpen(false)}
        title="Unsaved Changes"
        centered
      >
        <Text size="sm" mb="md">
          You have unsaved changes. If you leave without saving, your data will
          be lost. Are you sure you want to continue?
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
              const action = pendingLeaveActionRef.current;
              pendingLeaveActionRef.current = null;
              if (action) action();
              else navigate(jobModuleBasePath);
            }}
          >
            Leave without saving
          </Button>
        </Group>
      </Modal>

      <Group justify="space-between" mt="xl">
        <Group gap="sm">
          <Button
            variant="outline"
            color="#105476"
            leftSection={<IconArrowLeft size={16} />}
            onClick={handleBackToListClick}
          >
            Back to List
          </Button>
          <Button
            variant="subtle"
            color="#105476"
            leftSection={<IconArrowLeft size={16} />}
            onClick={() => {
              if (isViewOnly) {
                navigateToJobWithHousingList(existingHousingDetails);
              } else {
                navigateToJobWithHousingList(
                  buildUpdatedHousingDetailsFromForm(),
                );
              }
            }}
          >
            Back to Export Job
          </Button>
        </Group>

        <Group>
          <HousePageDocumentsButton
            documents={housePageDocuments}
            readOnly={documentsReadOnly}
          />
          {active > 0 && (
            <Button
              leftSection={<IconChevronLeft size={16} />}
              variant="outline"
              onClick={handlePrev}
            >
              Previous
            </Button>
          )}

          {(active < 3 || (active === 3 && isEditMode)) && (
            <Button
              rightSection={<IconChevronRight size={16} />}
              color="#105476"
              onClick={handleNext}
            >
              Next
            </Button>
          )}
        </Group>
      </Group>

      {/* PDF Preview Modal */}
      <Modal
        opened={previewOpen}
        onClose={handleClosePreview}
        title="PDF Preview"
        size="95%"
        styles={{ body: { padding: 0 } }}
      >
        <Stack h="82vh" style={{ width: "100%" }}>
          {pdfBlob && bolPreviewRowData ? (
            <>
              <Box
                style={{
                  flex: 1,
                  minHeight: 0,
                  minWidth: 0,
                  display: "flex",
                  width: "100%",
                }}
              >
                <Suspense
                  fallback={
                    <Center style={{ flex: 1 }}>
                      <Loader size="lg" color="#105476" />
                    </Center>
                  }
                >
                  <BolPdfEditor
                    pdfBlobUrl={pdfBlob}
                    rowData={bolPreviewRowData}
                    generatePdf={regenerateBolPreviewPdf}
                    onQuotationChange={setBolPreviewRowData}
                    onPdfRegenerated={handleBolPreviewPdfRegenerated}
                    onUnsavedChangesChange={setPreviewHasUnsavedChanges}
                    buildFieldRegistry={buildBolFieldRegistry}
                    editable
                  />
                </Suspense>
              </Box>
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  onClick={handleClosePreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  onClick={handleDownloadPDF}
                  leftSection={<IconDownload size={16} />}
                  color="#105476"
                  disabled={previewHasUnsavedChanges}
                >
                  Download PDF
                </Button>
                <Button
                  onClick={handleOpenSendEmailForBol}
                  leftSection={<IconSend size={16} />}
                  color="#105476"
                  variant="outline"
                  disabled={previewHasUnsavedChanges}
                >
                  Send Email
                </Button>
              </Group>
            </>
          ) : (
            <Center h="100%">
              <Stack align="center">
                <Loader size="lg" color="#105476" />
                <Text c="dimmed">Generating PDF preview...</Text>
              </Stack>
            </Center>
          )}
        </Stack>
      </Modal>

      <SendPdfEmailModal
        opened={sendEmailOpened}
        onClose={closeSendEmail}
        pdfBlobUrl={activePdfBlob}
        fileName={activeFileName}
        documentLabel={activeDocumentLabel}
      />

      <VendorInvoiceAutomationModal
        opened={vendorInvoiceAutomationShipmentNo != null}
        shipmentNo={vendorInvoiceAutomationShipmentNo ?? ""}
        creationContext={vendorInvoiceAutomationContext}
        onClose={() => {
          setVendorInvoiceAutomationShipmentNo(null);
          setVendorInvoiceAutomationContext("job_house");
        }}
      />
      <PaymentRequestAutomationModal
        opened={paymentRequestAutomationShipmentNo != null}
        shipmentNo={paymentRequestAutomationShipmentNo ?? ""}
        voucherType="SEA EXPORTS"
        onClose={() => setPaymentRequestAutomationShipmentNo(null)}
      />
    </Box>
  );
}

export default HouseCreate;

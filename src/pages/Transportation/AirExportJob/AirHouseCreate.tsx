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
  Radio,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import {
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
  IconFileInvoice,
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
  useRef,
  Fragment,
} from "react";
import { useDebouncedCallback, useDisclosure } from "@mantine/hooks";
import SendPdfEmailModal from "../../../components/SendPdfEmailModal";
import { useNavigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useExchangeRateRoe } from "../../../hooks/useExchangeRateRoe";
import { URL } from "../../../api/serverUrls";
import {
  SearchableSelect,
  Dropdown,
  PartyAddressField,
  ToastNotification,
  SingleDateInput,
  CustomerNameSelect,
} from "../../../components";
import { toTitleCase } from "../../../utils/textFormatter";
import {
  INITIAL_CUSTOMER_SELECTION,
  type CustomerSelectionState,
  type CustomerSelectionType,
  buildShipperTempPayloadFields,
  resolveCustomerMasterCode,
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
import { roundToDecimals } from "../../../utils/numberInputUtils";
import {
  bindMoneyWholeNumberMode,
  getAmountDecimalScale,
  isVietnamBranchFromUser,
  roundMoneyAmountBound,
  clampCurrencyMoneyAmountBound,
  roundMoneyToDecimals,
  roundLocalMoneyToDecimals,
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
  type HouseChargeLike,
} from "../../../utils/houseChargesPayload";
import { mapChargeToPaymentRequestPrefill } from "../../../utils/paymentRequestChargePrefill";
import {
  ESTIMATE_SUPPLIER_ENDPOINT,
  estimateSupplierDisplayFormat,
  estimateSupplierPostBody,
} from "../../../utils/estimateSupplierSearch";
import {
  buildHouseSupplierInvoicePrefill,
  supplierInvoiceCreatePath,
} from "../../../utils/supplierInvoiceJobPrefill";
import {
  calculateHouseChargeableWeight,
  formatHouseCargoWeightForPayload,
  HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS,
  jobChargeNoOfUnitInputProps,
  houseCargoWeightValuesEqual,
  isPositiveHouseCargoWeight,
  coerceHouseCargoWeightInput,
  formatHouseCargoChargeableDisplay,
  formatHouseCargoChargeableForPayload,
  importHouseCargoWeightFromApi,
  applyJobChargeUnitChange,
  buildBookingCargoNoOfUnitsSyncKey,
  buildJobUnitOptions,
  mapJobChargesWithUnits,
  syncJobChargesWithCargoNoOfUnits,
  toBookingCargoForNoOfUnits,
  withRecalculatedChargeableWeight,
  type HouseCargoWeightValue,
} from "../../../utils/houseCargoChargeableWeight";
import {
  findJobUnitOptionByCode,
  resolveAutoUnitForNewCharge,
} from "../../../utils/chargeCalculationTypeUnit";
import { previewCargoArrivalNoticePDF } from "../../jobs/pdf/canPdfPreview";
import { postAPICall } from "../../../service/postApiCall";
import {
  persistJobHousingDetails,
  resolveHouseJobIdFromLocationState,
  mergeMasterNavStateFromSavedJob,
} from "../../../utils/persistJobHousingDetails";
import { validateMasterSnapshotForHousePersist } from "../jobValidation/jobRequiredFields";
import { getAPICall } from "../../../service/getApiCall";
import { JobAccountsDocumentsTable } from "../../../components/JobAccountsDocumentsTable";
import { JobInvoiceDeleteConfirmModal } from "../../../components/JobInvoiceDeleteConfirmModal";
import { HouseCreateAgentInvoiceMenuItem } from "../../../components/HouseCreateAgentInvoiceMenuItem";
import { HouseAutomateVendorInvoiceMenuItem } from "../../../components/HouseAutomateVendorInvoiceMenuItem";
import { HouseAutomatePaymentRequestMenuItem } from "../../../components/HouseAutomatePaymentRequestMenuItem";
import { VendorInvoiceAutomationModal } from "../../../components/VendorInvoiceAutomationModal";
import { PaymentRequestAutomationModal } from "../../../components/PaymentRequestAutomationModal";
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
import {
  normalizePackageTypeCode,
  pickPackageTypeCodeFromCargo,
} from "../../../utils/packageTypeOptions";
import { usePackageTypeOptions } from "../../../hooks/usePackageTypeOptions";
import { API_HEADER } from "../../../store/storeKeys";
import useAuthStore from "../../../store/authStore";
import FormTextInput from "../../../components/FormTextInput";
import RequiredLabel from "../../../components/RequiredLabel";
import { ChargesLocalAmountTotalsRow } from "../../../components/JobChargeSummaryDisplay";
import { resolveHouseChargeCostFx } from "../../../utils/exchangeRateRoe";
import FormTextArea from "../../../components/FormTextArea";
import FormNumberInput from "../../../components/FormNumberInput";
import BookingDimensionsSection from "../../../components/booking/BookingDimensionsSection";
import { airHouseCargoSpans } from "../../../utils/houseCargoGridSpans";
import {
  type DimensionRow,
  mapDimensionDataToFormRows,
  getDimensionUnitFromData,
  dimensionDetailsForPayload,
} from "../../../utils/dimensionCargoSync";
import {
  SPECIAL_CHARACTERS_NOT_ALLOWED_MESSAGE,
  hasInvalidNumericInputCharacters,
} from "../../../utils/specialCharactersFieldValidation";
import { commonSearchAPI } from "../../../service/searchApi";
import {
  fetchAirWayBillLabelPdf,
  AIR_EXPORT_AIR_PDF_MENU_DOCUMENTS,
  getAirExportAirPdfMenuTitle,
  resolveHousingDetailsPrimaryKey,
  type AirExportAirPdfDocument,
} from "../../../utils/airWayBillPdf";
import { useJobModulePaths } from "../chaJob/chaJobContext";
import {
  formatChaHouseBlPayload,
  readChaHouseBlInitial,
} from "../chaJob/chaHouseBlFields";
import { ChaHouseBlFormFields } from "../chaJob/ChaHouseBlFormFields";

// Type definitions
type HAWBDetailsForm = {
  hawb_no: string;
  bl_no: string;
  bl_date: Date | null;
  shipment_terms_code: string;
  shipment_terms_name: string;
  pp_cc: string;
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
  handling_information: string;
  is_agreed_charges: boolean;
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
  // container_number removed for Air HAWB
  package_type: string;
  no_of_packages: number | null;
  gross_weight: HouseCargoWeightValue;
  volume: HouseCargoWeightValue;
  chargeable_weight: HouseCargoWeightValue;
  haz: string;
  un_no?: string;
  class_name?: string;
  pkg_group?: string;
};

// Type definitions for charges (charge_id, unit_id, currency_id sent in payload; id for update)
type ChargeDetail = {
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
  cost_currency_id: string;
  cost_currency: string;
  cost_roe: number | null;
  amount_per_unit: number | null;
  amount: number | null;
  // Sell group UI fields
  local_amount?: number | null;
  // Cost group UI fields
  cost_per_unit?: number | null;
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

const fetchUnitMaster = async (serviceType: string = "AIR") => {
  try {
    const payload = {
      filters: {
        service_type: serviceType,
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

const resolveHouseFreightPpCc = (...candidates: unknown[]): string => {
  for (const candidate of candidates) {
    const normalized = normalizePpCc(candidate);
    if (normalized) return normalized;
  }
  return "Collect";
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
  const [isSavingHouse, setIsSavingHouse] = useState(false);
  const { isChaMode, basePath: jobModuleBasePath } = useJobModulePaths({
    basePath: "/air/export-job",
    listKey: "AIR_EXPORT_JOB_MASTER",
    invoiceServiceType: "AIR",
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
    (grossWeight: HouseCargoWeightValue, volumeWeight: HouseCargoWeightValue) =>
      calculateHouseChargeableWeight(grossWeight, volumeWeight, "air"),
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
      package_type: "",
      no_of_packages: null,
      gross_weight: null,
      volume: null,
      chargeable_weight: null,
      haz: "",
      un_no: "",
      class_name: "",
      pkg_group: "",
    },
  ]);

  // House-level dimensions (AIR)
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

  const [airWayBillPreviewOpen, setAirWayBillPreviewOpen] = useState(false);
  const [airWayBillPdfBlob, setAirWayBillPdfBlob] = useState<string | null>(
    null,
  );
  const [airWayBillPreviewTitle, setAirWayBillPreviewTitle] =
    useState("Air Way Bill");
  const [sendEmailOpened, { open: openSendEmail, close: closeSendEmail }] =
    useDisclosure(false);
  const [activePdfBlob, setActivePdfBlob] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState("");
  const [activeDocumentLabel, setActiveDocumentLabel] = useState("");

  // Charges Form - Using useForm similar to routings in ExportJobCreate
  const chargesForm = useForm<{ charges: ChargeDetail[] }>({
    initialValues: {
      charges: [
        {
          charge_id: null,
          charge_name: "",
          pp_cc: "Prepaid",
          unit_id: "",
          no_of_unit: null,
          ...branchCurrencyDefaults,
          ...branchCostCurrencyDefaults,
          amount_per_unit: null,
          amount: null,
          local_amount: null,
          cost_per_unit: null,
          total_cost: null,
          cost_local_amount: null,
          supplier_code: "",
          supplier_name: "",
        },
      ],
    },
  });

  // Get existing housing details from location state if available
  // Check both hawbDetails and housingDetails for backward compatibility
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
  const handleBackToListClick = () => {
    const leave = () => navigate(jobModuleBasePath);
    if (!isReadOnly) {
      pendingLeaveActionRef.current = leave;
      setConfirmBackToListOpen(true);
      return;
    }
    leave();
  };
  const savedHousingId = useMemo(
    () => resolveHousingDetailsPrimaryKey(editData as { id?: unknown }),
    [editData],
  );
  const canShowAirExportAirDocs =
    isEditMode && savedHousingId > 0 && Boolean(location.state?.job?.id);

  useEffect(() => {
    if (!isEditMode && active === 4) setActive(0);
  }, [active, isEditMode]);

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

  const parseBoolean = (value: unknown): boolean => {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;
    if (typeof value === "string") {
      const s = value.trim().toLowerCase();
      return s === "true" || s === "1" || s === "yes" || s === "y";
    }
    return false;
  };

  // Form with all fields - pre-fill if in edit mode, auto-set from MAWB in create mode
  const form = useForm<HAWBDetailsForm>({
    initialValues: {
      hawb_no: editData?.hawb_no ? String(editData.hawb_no) : "",
      ...readChaHouseBlInitial(
        editData as { bl_no?: string; bl_date?: string | Date } | undefined,
      ),
      shipment_terms_code: editData?.shipment_terms_code || "",
      shipment_terms_name: editData?.shipment_terms_name || "",
      pp_cc: resolveHouseFreightPpCc(
        editData?.pp_cc,
        (editData as { freight?: string } | undefined)?.freight,
      ),
      routed: normalizeRoutedValue(editData?.routed),
      routed_by: editData?.routed_by || "",
      origin_code:
        editData?.origin_code ||
        (editIndex === undefined
          ? location.state?.mawbDetails?.origin_code ||
            location.state?.mawbDetails?.origin_code ||
            ""
          : ""),
      origin_name:
        editData?.origin_name ||
        (editIndex === undefined
          ? location.state?.mawbDetails?.origin_name ||
            location.state?.mawbDetails?.origin_name ||
            ""
          : ""),
      destination_code:
        editData?.destination_code ||
        (editIndex === undefined
          ? location.state?.mawbDetails?.destination_code ||
            location.state?.mawbDetails?.destination_code ||
            ""
          : ""),
      destination_name:
        editData?.destination_name ||
        (editIndex === undefined
          ? location.state?.mawbDetails?.destination_name ||
            location.state?.mawbDetails?.destination_name ||
            ""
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
          ? Number(
              (editData as { forwarder_id?: number | null }).forwarder_id,
            )
          : null,
      forwarder_name:
        (editData as { forwarder_name?: string } | undefined)
          ?.forwarder_name || "",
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
              (editData as { billing_customer_id?: number | null }).billing_customer_id,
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
      consignee_code: editData?.consignee_code || "", // Will be set when user selects from SearchableSelect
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
      handling_information:
        (editData as { handling_information?: string } | undefined)
          ?.handling_information || "",
      is_agreed_charges: parseBoolean(
        (editData as { is_agreed_charges?: unknown } | undefined)
          ?.is_agreed_charges,
      ),
      marks_no: editData?.marks_no || "",
      ...readHousePickupDelivery(editData),
      note: (editData as { note?: string } | undefined)?.note || "",
      sub_item_no:
        (editData as { sub_item_no?: string } | undefined)?.sub_item_no || "",
      ref_no: (editData as { ref_no?: string } | undefined)?.ref_no || "",
      events: Array.isArray(
        (editData as { events?: unknown } | undefined)?.events,
      )
        ? (
            (
              editData as
                | {
                    events?: Array<{
                      id?: number;
                      type?: string;
                      date?: string;
                    }>;
                  }
                | undefined
            )?.events ?? []
          ).map((e) => ({
            id: e.id != null ? Number(e.id) : undefined,
            type: String(e.type ?? ""),
            date: String(e.date ?? ""),
          }))
        : (() => {
            const jobEvents =
              (
                location.state?.job as {
                  housing_details?: Array<{
                    events?: Array<{
                      id?: number;
                      type?: string;
                      date?: string;
                    }>;
                  }>;
                }
              )?.housing_details?.[editIndex ?? 0]?.events ?? [];
            if (!Array.isArray(jobEvents)) return [];
            return jobEvents.map((e) => ({
              id: e.id != null ? Number(e.id) : undefined,
              type: String(e.type ?? ""),
              date: String(e.date ?? ""),
            }));
          })(),
      event_modal_rows: [
        ...(() => {
          const sourceEvents =
            (
              editData as
                | {
                    events?: Array<{
                      id?: number;
                      type?: string;
                      date?: string;
                    }>;
                  }
                | undefined
            )?.events ??
            (
              location.state?.job as {
                housing_details?: Array<{
                  events?: Array<{ id?: number; type?: string; date?: string }>;
                }>;
              }
            )?.housing_details?.[editIndex ?? 0]?.events ??
            [];
          if (!Array.isArray(sourceEvents) || sourceEvents.length === 0) {
            return [];
          }
          return sourceEvents.map((e) => ({
            id: e.id != null ? Number(e.id) : undefined,
            eventType: String(e.type ?? ""),
            eventDate: e.date ? new Date(String(e.date)) : null,
          }));
        })(),
        { id: undefined, eventType: null, eventDate: null },
      ],
    },
    validate: () => {
      // Validation handled in validateStep functions
      return {};
    },
  });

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

  const openEventsModalFromMenu = useCallback(() => {
    const existing = form.values.events;
    if (existing.length > 0) {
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
  }, [form]);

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
  const seaTransportParams = useMemo(() => ({ transport_mode: "AIR" }), []);

  // Auto-calculate chargeable weight when gross weight or volume weight changes
  const cargoGrossWeights = cargoDetails.map((c) => c.gross_weight).join(",");
  const cargoVolumeWeights = cargoDetails.map((c) => c.volume).join(",");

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
  }, [cargoGrossWeights, cargoVolumeWeights, calculateChargeableWeight]);

  // Track if form has been initialized from editData to prevent overwriting user changes (reset when editData id/index changes) - same as AirImportJob
  const formInitializedFromEditDataRef = useRef(false);
  const lastEditKeyRef = useRef<string>("");
  const chargesIdsResolvedRef = useRef(false);

  // Initialize form values from editData when in edit mode (re-run when editData/editIndex changes so different house loads) - same as AirImportJob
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

    if (!formInitializedFromEditDataRef.current) {
      // Set all form values from editData (main form fields - only once per house)
      form.setValues({
        hawb_no: editData.hawb_no ? String(editData.hawb_no) : "",
        ...readChaHouseBlInitial(
          editData as { bl_no?: string; bl_date?: string | Date },
        ),
        shipment_terms_code: editData.shipment_terms_code || "",
        shipment_terms_name: editData.shipment_terms_name || "",
        pp_cc: resolveHouseFreightPpCc(
          editData.pp_cc,
          (editData as { freight?: string }).freight,
        ),
        routed: normalizeRoutedValue(editData.routed),
        routed_by: editData.routed_by || "",
        origin_code: editData.origin_code || "",
        origin_name: editData.origin_name || "",
        destination_code: editData.destination_code || "",
        destination_name: editData.destination_name || "",
        customer_service: editData.customer_service || "",
        trade: editData.trade || "Re Export",
        agent_name: (editData as { agent_name?: string }).agent_name || "",
        agent_address:
          (editData as { agent_address?: string }).agent_address || "",
        agent_email: (editData as { agent_email?: string }).agent_email || "",
        forwarder_id:
          (editData as { forwarder_id?: number | null }).forwarder_id != null
            ? Number(
                (editData as { forwarder_id?: number | null }).forwarder_id,
              )
            : null,
        forwarder_name:
          (editData as { forwarder_name?: string }).forwarder_name || "",
        forwarder_address:
          (editData as { forwarder_address?: string }).forwarder_address || "",
        forwarder_email:
          (editData as { forwarder_email?: string }).forwarder_email || "",
        billing_customer_id:
          (editData as { billing_customer_id?: number | null }).billing_customer_id != null
            ? Number(
                (editData as { billing_customer_id?: number | null }).billing_customer_id,
              )
            : null,
        billing_customer_name:
          (editData as { billing_customer_name?: string }).billing_customer_name || "",
        billing_customer_address:
          (editData as { billing_customer_address?: string }).billing_customer_address || "",
        billing_customer_email:
          (editData as { billing_customer_email?: string }).billing_customer_email || "",
        shipper_code: "", // Will be set when user selects from SearchableSelect
        shipper_name: editData.shipper_name || "",
        shipper_address: editData.shipper_address || "",
        shipper_email: editData.shipper_email || "",
        shipper_state_id:
          editData.shipper_state_id != null
            ? String(editData.shipper_state_id)
            : "",
        // For Air Export house, API payload only needs name/address/email.
        // Use consignee_name as the internal Select key so it shows in-field on edit.
        consignee_code: editData.consignee_name
          ? toTitleCase(String(editData.consignee_name))
          : "",
        consignee_name: editData.consignee_name || "",
        consignee_address: editData.consignee_address || "",
        consignee_email: editData.consignee_email || "",
        notify1_customer_name:
          (editData as { notify1_customer_name?: string })
            .notify1_customer_name ??
          editData.notify_customer1_name ??
          "",
        notify1_customer_address:
          (editData as { notify1_customer_address?: string })
            .notify1_customer_address ??
          editData.notify_customer1_address ??
          "",
        notify1_customer_email:
          (editData as { notify1_customer_email?: string })
            .notify1_customer_email ??
          editData.notify_customer1_email ??
          "",
        notify2_customer_name:
          (editData as { notify2_customer_name?: string })
            .notify2_customer_name ?? "",
        notify2_customer_address:
          (editData as { notify2_customer_address?: string })
            .notify2_customer_address ?? "",
        notify2_customer_email:
          (editData as { notify2_customer_email?: string })
            .notify2_customer_email ?? "",
        commodity_description: editData.commodity_description || "",
        handling_information:
          (editData as { handling_information?: string })
            .handling_information || "",
        is_agreed_charges: parseBoolean(
          (editData as { is_agreed_charges?: unknown }).is_agreed_charges,
        ),
        marks_no: editData.marks_no || "",
        ...readHousePickupDelivery(editData),
        note: (editData as { note?: string }).note || "",
        ref_no: (editData as { ref_no?: string }).ref_no || "",
      });

      const savedForwarderAddress = String(
        (editData as { forwarder_address?: string }).forwarder_address || "",
      );
      if (savedForwarderAddress) {
        setForwarderAddressOptions([
          {
            value: savedForwarderAddress,
            label: savedForwarderAddress,
            email: String(
              (editData as { forwarder_email?: string }).forwarder_email || "",
            ),
          },
        ]);
      }

      const savedBillingCustomerAddress = String(
        (editData as { billing_customer_address?: string }).billing_customer_address || "",
      );
      if (savedBillingCustomerAddress) {
        setBillingCustomerAddressOptions([
          {
            value: savedBillingCustomerAddress,
            label: savedBillingCustomerAddress,
            email: String(
              (editData as { billing_customer_email?: string }).billing_customer_email || "",
            ),
          },
        ]);
      }

      // Prefill consignee search and options so the Consignee field shows on edit
      if (editData.consignee_name) {
        const name = toTitleCase(String(editData.consignee_name));
        setConsigneeSearch(name);
        setConsigneeOptions([{ value: name, label: name }]);
        consigneeDataRef.current[name] = {
          customer_name: name,
        } as Record<string, unknown>;
      }

      // Prefill notify customer 1 search and options so the Notify Customer 1 field shows on edit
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
      // Prefill notify customer 2 search and options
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

    // Load cargo_details and charges once per house (inside one-shot init)
    if (editData.cargo_details && Array.isArray(editData.cargo_details)) {
      const loadedCargoDetails = editData.cargo_details.map(
        (cargo: Record<string, unknown>) => ({
          package_type: pickPackageTypeCodeFromCargo(
            cargo as Record<string, unknown>,
          ),
          no_of_packages: cargo.no_of_packages as number | null,
          gross_weight: importHouseCargoWeightFromApi(cargo.gross_weight),
          volume: importHouseCargoWeightFromApi(cargo.volume),
          chargeable_weight: importHouseCargoWeightFromApi(
            cargo.chargeable_weight,
          ),
          haz: cargo.haz === true || cargo.haz === "Yes" || cargo.is_hazardous === true
                          ? "Yes"
                          : cargo.haz === false || cargo.haz === "No" || cargo.is_hazardous === false
                            ? "No"
                            : "",
          un_no: String(cargo.un_no || ""),
          class_name: String(cargo.class_name || ""),
          pkg_group: String(cargo.pkg_group || ""),
        }),
      );
      if (loadedCargoDetails.length > 0) {
        setCargoDetails(loadedCargoDetails);
      }
    }

    const dimData = (editData as { dimension_data?: unknown[] }).dimension_data;
    if (Array.isArray(dimData) && dimData.length > 0) {
      setDimensions(mapDimensionDataToFormRows(dimData));
      setDimensionUnit(getDimensionUnitFromData(dimData));
    }

    // Load charges - prefer non-empty charges, then mawb_charges/mbl_charges
    const chargesArray = resolveHouseChargesSource(
      editData as {
        charges?: unknown;
        mbl_charges?: unknown;
        mawb_charges?: unknown;
      },
    );
    console.log("_____chargesToLoad", chargesArray);
    if (chargesArray.length > 0) {
      const unitDataArr: { id?: number; unit_code?: string }[] = [];
      const currencyDataArr: {
        id?: number;
        code?: string;
        currency_code?: string;
      }[] = [];
      const loadedCharges = chargesArray.map(
        (charge: Record<string, unknown>) => {
          console.log("_____charge LOADED", charge);
          const unitDetails = charge.unit_details as
            { unit_id?: number; unit_code?: string } | undefined;
          const currencyDetails = charge.currency_details as
            { currency_id?: number; currency_code?: string } | undefined;
          const unitCode = String(
            charge.unit_code ??
              charge.unit_input ??
              unitDetails?.unit_code ??
              "",
          ).trim();
          const currencyCode = String(
            currencyDetails?.currency_code ?? charge.currency_code ?? "",
          ).trim();
          const pp_cc = normalizePpCc(charge.pp_cc);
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
            id: charge.id != null ? Number(charge.id) : undefined,
            charge_id: chargeId,
            charge_name: charge.charge_name ? String(charge.charge_name) : "",
            supplier_code: charge.supplier_code
              ? String(charge.supplier_code)
              : "",
            supplier_name: charge.supplier_name
              ? String(charge.supplier_name)
              : "",
            pp_cc,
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
            local_amount: toNum(
              charge.sell_local_amount ?? charge.local_amount,
            ),
            cost_per_unit: toNum(charge.unit_cost ?? charge.cost_per_unit),
            total_cost: toNum(charge.total_cost),
            cost_local_amount: toNum(charge.cost_local_amount),
          };
        },
      );
      if (loadedCharges.length > 0) {
        chargesForm.setValues({ charges: loadedCharges });
      }
    }

    formInitializedFromEditDataRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, editData, editIndex]);

  // Auto-calculate amount, local_amount, cost_local_amount when dependencies change
  // amount = no_of_unit * amount_per_unit
  // local_amount = amount * roe
  // cost_local_amount = total_cost * roe
  const chargeAmountPerUnits = chargesForm.values.charges
    .map((c) => c.amount_per_unit)
    .join(",");
  const chargeNoOfUnits = chargesForm.values.charges
    .map((c) => c.no_of_unit)
    .join(",");
  const chargeRoes = chargesForm.values.charges.map((c) => c.roe).join(",");
  const chargeCostRoes = chargesForm.values.charges
    .map((c) => c.cost_roe)
    .join(",");
  const chargeAmounts = chargesForm.values.charges
    .map((c) => c.amount)
    .join(",");
  const chargeTotalCosts = chargesForm.values.charges
    .map((c) => c.total_cost)
    .join(",");

  useEffect(() => {
    const updatedCharges = chargesForm.values.charges.map((charge) => {
      const next = { ...charge };

      // Recalculate amount from no_of_unit and amount_per_unit (0 allowed)
      if (
        charge.amount_per_unit !== null &&
        charge.amount_per_unit !== undefined
      ) {
        const noOfUnit = charge.no_of_unit || 0;
        const amountPerUnit = charge.amount_per_unit || 0;
        const calculatedAmount = clampCurrencyMoneyAmountBound(
          noOfUnit * amountPerUnit,
        );
        if (calculatedAmount !== next.amount) {
          next.amount = calculatedAmount;
        }
      }

      // Recalculate local_amount (sell) from amount and roe (0 allowed)
      if (
        next.amount !== null &&
        next.amount !== undefined &&
        next.roe !== null &&
        next.roe !== undefined &&
        next.roe > 0
      ) {
        const calculatedLocal = next.amount * next.roe;
        if (calculatedLocal !== next.local_amount) {
          next.local_amount = calculatedLocal;
        }
      } else {
        if (next.local_amount !== null && next.local_amount !== undefined) {
          next.local_amount = null;
        }
      }

      // Recalculate cost_local_amount from total_cost and roe (0 allowed)
      const costRoeForLocal = next.cost_roe;
      if (
        next.total_cost !== null &&
        next.total_cost !== undefined &&
        costRoeForLocal !== null &&
        costRoeForLocal !== undefined &&
        costRoeForLocal > 0
      ) {
        const calculatedCostLocal = next.total_cost * costRoeForLocal;
        if (calculatedCostLocal !== next.cost_local_amount) {
          next.cost_local_amount = calculatedCostLocal;
        }
      } else {
        if (
          next.cost_local_amount !== null &&
          next.cost_local_amount !== undefined
        ) {
          next.cost_local_amount = null;
        }
      }

      return next;
    });

    // Only update if there are actual changes
    const hasChanges = updatedCharges.some((charge, index) => {
      const original = chargesForm.values.charges[index];
      return (
        charge.amount !== original?.amount ||
        charge.local_amount !== original?.local_amount ||
        charge.cost_local_amount !== original?.cost_local_amount
      );
    });

    if (hasChanges) {
      chargesForm.setValues({ charges: updatedCharges });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    chargeAmountPerUnits,
    chargeNoOfUnits,
    chargeRoes,
    chargeCostRoes,
    chargeAmounts,
    chargeTotalCosts,
  ]);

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

  // Currency master query
  const { data: currencyData = [] } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  // Unit master query - use AIR for Air Export House
  const { data: unitDataRaw = [] } = useQuery({
    queryKey: ["unitMaster", "AIR"],
    queryFn: () => fetchUnitMaster("AIR"),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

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

  const jobService = "AIR";

  const unitOptions = useMemo(
    () => buildJobUnitOptions(unitDataRaw),
    [unitDataRaw],
  );

  const bookingCargoForCharges = useMemo(
    () =>
      toBookingCargoForNoOfUnits(
        cargoDetails.map((cargo) => ({
          gross_weight: cargo.gross_weight,
          volume: cargo.volume,
          volume_weight: cargo.volume,
          chargeable_weight: cargo.chargeable_weight,
        })),
      ),
    [cargoDetails],
  );

  const cargoNoOfUnitsSyncKey = useMemo(
    () => buildBookingCargoNoOfUnitsSyncKey(jobService, bookingCargoForCharges),
    [bookingCargoForCharges],
  );

  useEffect(() => {
    if (!unitOptions.length) return;
    const updated = syncJobChargesWithCargoNoOfUnits(
      chargesForm.values.charges,
      jobService,
      bookingCargoForCharges,
      unitOptions,
    );
    if (updated) {
      chargesForm.setValues({ charges: updated });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargoNoOfUnitsSyncKey, unitOptions]);

  useEffect(() => {
    if (!unitOptions.length) return;
    const updated = mapJobChargesWithUnits(
      chargesForm.values.charges,
      jobService,
      bookingCargoForCharges,
      unitOptions,
    );
    if (updated) {
      chargesForm.setValues({ charges: updated });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitOptions, bookingCargoForCharges]);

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
    if (
      !shouldFocusConsigneeFreeTextRef.current ||
      consigneeHasResults !== false
    ) {
      return;
    }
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
  }, [consigneeHasResults, consigneeSearch]);

  // Debounced shipment-party search for Notify Customer 1 - same API & pattern as Consignee
  const debouncedNotifyCustomerSearch = useDebouncedCallback(
    async (term: string) => {
      const query = term.trim();
      if (!query || query.length < 2) {
        setNotifyCustomerOptions([]);
        setNotifyCustomerHasResults(null);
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
      } catch (error) {
        console.error("Notify customer 1 shipment-party search failed:", error);
        setNotifyCustomerOptions([]);
        setNotifyCustomerHasResults(null);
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
    T extends { address?: string; email?: string; address_type?: string | null },
  >(
    addresses: T[],
  ): T | undefined =>
    addresses.find(
      (a) =>
        String(a.address_type || "").toUpperCase() === "PRIMARY" && !!a.address,
    ) || addresses.find((a) => !!a.address);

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
      const original = (originalData || {}) as Record<string, unknown>;
      const shipperCode =
        resolveCustomerMasterCode(original.customer_code, value) ||
        String(value || "");
      form.setFieldValue("shipper_code", shipperCode);
      form.setFieldValue("shipper_name", name);

      if (
        shipperCode &&
        originalData &&
        (originalData as Record<string, unknown>).addresses_data
      ) {
        const addressesData = (
          originalData as Record<string, unknown>
        ).addresses_data as Array<{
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

        setShipperAddressOptions(addressOptions);

        const primary =
          addressesData.find(
            (a) =>
              String(a.address_type || "").toUpperCase() === "PRIMARY",
          ) || addressesData[0];

        if (primary?.address) {
          form.setFieldValue("shipper_address", primary.address);
        } else {
          form.setFieldValue("shipper_address", "");
        }

        form.setFieldValue(
          "shipper_email",
          primary?.email ||
            getPartyEmail(originalData as Record<string, unknown>) ||
            "",
        );

        const addrWithState =
          (primary?.state_id != null ? primary : null) ||
          addressesData.find(
            (a: { state_id?: number }) => a.state_id != null,
          );
        if (addrWithState?.state_id != null) {
          form.setFieldValue(
            "shipper_state_id",
            String(addrWithState.state_id),
          );
        } else {
          form.setFieldValue("shipper_state_id", "");
        }
      } else {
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
      const unitCode = (charge as { unit_code?: string }).unit_code;
      if (!unit_id && unitCode) {
        const match = unitDataArr.find(
          (u) => (u.unit_code ?? "") === unitCode,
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


  // Note: Container numbers removed for Air HAWB - no containerNumberOptions needed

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.trade]);

  // Function to update Trade field based on destination comparison
  const updateTradeField = (hawbDestinationCode: string) => {
    console.log("🔄 updateTradeField called with:", hawbDestinationCode);
    const mawbDestinationCode =
      location.state?.mawbDetails?.destination_code ||
      location.state?.mawbDetails?.destination_code ||
      "";

    console.log("🔍 updateTradeField comparison:", {
      hawbDestinationCode,
      mawbDestinationCode,
      currentTradeValue: form.values.trade,
    });

    // Only update if both destinations exist
    if (hawbDestinationCode && mawbDestinationCode) {
      // Compare HAWB destination with MAWB destination
      const newTradeValue =
        hawbDestinationCode === mawbDestinationCode
          ? "Import"
          : "Transshipment";

      console.log("💡 updateTradeField calculated value:", newTradeValue);

      if (form.values.trade !== newTradeValue) {
        form.setFieldValue("trade", newTradeValue);
      }
    } else if (!hawbDestinationCode && form.values.trade) {
      // Clear trade if HAWB destination is cleared
      console.log("🧹 updateTradeField clearing Trade");
      form.setFieldValue("trade", "");
    }
  };

  // Auto-update Trade field whenever HAWB destination or MAWB destination changes
  useEffect(() => {
    const mawbDestinationCode =
      location.state?.mawbDetails?.destination_code || "";
    console.log("🔄 useEffect triggered for Trade update:", {
      destinationCode: form.values.destination_code,
      mawbDestinationCode,
      currentTradeValue: form.values.trade,
    });
    updateTradeField(form.values.destination_code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.values.destination_code,
    location.state?.mawbDetails?.destination_code,
  ]);

  // Auto-set HAWB origin and destination from MAWB in create mode
  useEffect(() => {
    const mawbDetails = location.state?.mawbDetails;
    if (!isEditMode && mawbDetails) {
      const mawbOriginCode = mawbDetails.origin_code || "";
      const mawbOriginName = mawbDetails.origin_name || "";
      const mawbDestinationCode = mawbDetails.destination_code || "";
      const mawbDestinationName = mawbDetails.destination_name || "";

      // Set origin if not already set
      if (mawbOriginCode && !form.values.origin_code) {
        form.setFieldValue("origin_code", mawbOriginCode);
        if (mawbOriginName) {
          form.setFieldValue("origin_name", mawbOriginName);
        }
      }

      // Set destination if not already set
      if (mawbDestinationCode && !form.values.destination_code) {
        form.setFieldValue("destination_code", mawbDestinationCode);
        if (mawbDestinationName) {
          form.setFieldValue("destination_name", mawbDestinationName);
        }
        // Also trigger Trade update when destination is auto-set
        updateTradeField(mawbDestinationCode);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, location.state?.mawbDetails]);

  // Auto-update HAWB origin agent name and address from MAWB origin agent
  useEffect(() => {
    if (isChaMode) return;
    const mawbDetails =
      location.state?.mawbDetails || location.state?.mawbDetails;
    if (!mawbDetails) return;

    const mawbOriginAgent =
      (mawbDetails as { agent_name?: string })?.agent_name || "";
    const mawbOriginAgentData = (mawbDetails as { agent_data?: unknown })
      ?.agent_data as Record<string, unknown> | null | undefined;

    console.log("🔍 MAWB Origin Agent Auto-fill:", {
      mawbOriginAgent,
      hasMawbOriginAgentData: !!mawbOriginAgentData,
      mawbOriginAgentData,
      addressesData: mawbOriginAgentData?.addresses_data,
      fullMawbDetails: mawbDetails,
    });

    if (mawbOriginAgent && mawbOriginAgent.trim() !== "") {
      // Auto-set HAWB origin agent name from MAWB origin agent
      form.setFieldValue("agent_name", mawbOriginAgent);

      // Auto-set HAWB origin agent address from MAWB origin agent addresses_data
      if (mawbOriginAgentData && mawbOriginAgentData.addresses_data) {
        // Check if addresses_data exists and is an array
        const addressesData = Array.isArray(mawbOriginAgentData.addresses_data)
          ? (mawbOriginAgentData.addresses_data as Array<{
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
          console.log("✅ Setting HBL origin agent address:", firstAddress);
          form.setFieldValue("agent_address", firstAddress);
        } else {
          console.log("⚠️ No valid address found in addresses_data");
          // Clear address if no addresses_data available
          form.setFieldValue("agent_address", "");
        }
      } else {
        console.log("⚠️ No mawbOriginAgentData or addresses_data found");
        // Clear address if no agent_data
        form.setFieldValue("agent_address", "");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // Auto-set routed_by to MAWB origin agent name when routed is "agent"
  useEffect(() => {
    if (form.values.routed === "agent") {
      const mawbDetails = location.state?.mawbDetails;
      if (!mawbDetails) return;

      // Get agent name from mawbDetails (display name)
      let mawbOriginAgentName =
        (mawbDetails as { agent_name?: string })?.agent_name || "";

      // If agent_name is empty, try to get it from agent_data
      if (
        !mawbOriginAgentName &&
        (mawbDetails as { agent_data?: unknown })?.agent_data
      ) {
        const originAgentData = (mawbDetails as { agent_data?: unknown })
          .agent_data as Record<string, unknown>;
        // Try to get customer_name from agent_data
        mawbOriginAgentName = (originAgentData.customer_name as string) || "";
      }

      if (mawbOriginAgentName && mawbOriginAgentName.trim() !== "") {
        // Auto-set routed_by to MAWB origin agent name if not already set or if MAWB origin agent changed
        if (
          !form.values.routed_by ||
          form.values.routed_by !== mawbOriginAgentName
        ) {
          form.setFieldValue("routed_by", mawbOriginAgentName);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.values.routed,
    location.state?.mawbDetails?.agent_name,
    location.state?.mawbDetails?.agent_data,
  ]);

  // Auto-set routed_by to MAWB origin agent when routed is "agent"
  useEffect(() => {
    if (form.values.routed === "agent") {
      const mawbOriginAgent = location.state?.mawbDetails?.agent_name || "";
      if (mawbOriginAgent && mawbOriginAgent.trim() !== "") {
        // Auto-set routed_by to MAWB origin agent if not already set or if MAWB origin agent changed
        if (
          !form.values.routed_by ||
          form.values.routed_by !== mawbOriginAgent
        ) {
          form.setFieldValue("routed_by", mawbOriginAgent);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.routed, location.state?.mawbDetails?.agent_name]);

  // Validate step 1 - Validate required fields
  const validateStep1 = () => {
    const errors: Record<string, string> = {};

    if (!form.values.hawb_no?.trim()) {
      errors.hawb_no = "HAWB No is required";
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

      // Mandatory fields: no_of_packages, gross_weight, volume (container_number removed for Air)
      if (cargo.no_of_packages === null || cargo.no_of_packages === undefined) {
        cargoError.no_of_packages = "No of Packages is required";
        hasErrors = true;
      }
      if (cargo.gross_weight === null || cargo.gross_weight === undefined) {
        cargoError.gross_weight = "Gross Weight is required";
        hasErrors = true;
      }
      if (cargo.volume === null || cargo.volume === undefined) {
        cargoError.volume = "Volume Weight is required";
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
      chargesForm.values.charges as HouseChargeLike[],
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

  // Build current form as housing detail (for passing to invoice page)
  const getCurrentHousingDetail = () => {
    const v = form.values;
    const housingPk = resolveHousingDetailsPrimaryKey(
      editData as { id?: unknown },
    );
    return {
      ...(housingPk > 0 ? { id: housingPk } : {}),
      hawb_no: v.hawb_no,
      ...formatChaHouseBlPayload(v),
      shipment_terms_code: v.shipment_terms_code,
      shipment_terms_name: v.shipment_terms_name,
      pp_cc: v.pp_cc || "Collect",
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
      shipper_code:
        resolveCustomerMasterCode(
          v.shipper_code,
          (editData as { shipper_code?: string } | undefined)?.shipper_code,
        ) || String(v.shipper_code || ""),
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
      consignee_code:
        resolveCustomerMasterCode(
          v.consignee_code,
          (editData as { consignee_code?: string } | undefined)?.consignee_code,
        ) || String(v.consignee_code || ""),
      consignee_address: v.consignee_address,
      consignee_email: v.consignee_email,
      consignee_gst_id:
        (v as { consignee_gst_id?: string }).consignee_gst_id ??
        (
          location.state?.job as {
            housing_details?: Array<{ consignee_gst_id?: string | null }>;
          }
        )?.housing_details?.[editIndex ?? 0]?.consignee_gst_id ??
        null,
      notify1_customer_name: v.notify1_customer_name,
      notify1_customer_address: v.notify1_customer_address,
      notify1_customer_email: v.notify1_customer_email,
      notify2_customer_name: v.notify2_customer_name,
      notify2_customer_address: v.notify2_customer_address,
      notify2_customer_email: v.notify2_customer_email,
      commodity_description: v.commodity_description,
      handling_information: v.handling_information,
      is_agreed_charges: v.is_agreed_charges,
      marks_no: v.marks_no,
      ...housePickupDeliveryPayload(v),
      note: v.note || "",
      sub_item_no: v.sub_item_no,
      ref_no: v.ref_no,
      cargo_details: cargoDetails,
      charges: getMeaningfulHouseCharges(chargesForm.values.charges),
    };
  };

  // Handle save - navigate to ExportJobCreate with housing details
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
        hawbDetails: updatedHousingDetails,
        housingDetails: updatedHousingDetails,
        ...(isViewOnly && { viewMode: true, actionType: "view" }),
        ...(location.state?.fromGlobalSearch && {
          fromGlobalSearch: location.state.fromGlobalSearch,
        }),
        ...(location.state?.job && { job: location.state.job }),
        ...(location.state?.mawbDetails && {
          mawbDetails: location.state.mawbDetails,
        }),
        ...(location.state?.carrierDetails && {
          carrierDetails: location.state.carrierDetails,
        }),
        ...(location.state?.routings && {
          routings: location.state.routings,
        }),
        ...(location.state?.estimates && {
          estimates: location.state.estimates,
        }),
        ...(location.state?.cargoDetails && {
          cargoDetails: location.state.cargoDetails,
        }),
        ...spreadMasterDocumentsNavState(
          location.state as Record<string, unknown> | undefined,
        ),
      },
    });
  };

  const buildUpdatedHousingDetailsFromForm = () => {
    // Prepare cargo details (container_number removed for Air)
    // Keep payload stable; only round known numeric cargo fields to 2dp
    const cargoDetailsForPayload = cargoDetails.map((cargo) => {
      const isHaz = cargo.haz === "Yes";
      return {
        ...cargo,
        gross_weight: formatHouseCargoWeightForPayload(
          (cargo as any).gross_weight,
        ),
        volume: formatHouseCargoWeightForPayload((cargo as any).volume),
        chargeable_weight: formatHouseCargoChargeableForPayload(
          (cargo as any).gross_weight,
          (cargo as any).volume,
          "air",
        ),
        un_no: isHaz ? cargo.un_no || null : null,
        class_name: isHaz ? cargo.class_name || null : null,
        pkg_group: isHaz ? cargo.pkg_group || null : null,
      };
    });

    // Get current form values - ensure we're using the latest form state
    const currentFormValues = form.values;

    console.log("💾 HAWB Form Save - Current Form Values:", {
      origin_code: currentFormValues.origin_code,
      origin_name: currentFormValues.origin_name,
      destination_code: currentFormValues.destination_code,
      destination_name: currentFormValues.destination_name,
      allValues: currentFormValues,
    });

    const housingPk = resolveHousingDetailsPrimaryKey(
      editData as { id?: unknown },
    );

    // Prepare housing detail object - use current form values
    const housingDetail = {
      ...(housingPk > 0 ? { id: housingPk } : {}),
      ...((editData as { booking_id?: number | null } | undefined)
        ?.booking_id != null && {
        booking_id: (editData as { booking_id?: number | null }).booking_id,
      }),
      hawb_no: currentFormValues.hawb_no,
      ...formatChaHouseBlPayload(currentFormValues),
      shipment_terms_code: currentFormValues.shipment_terms_code,
      shipment_terms_name: currentFormValues.shipment_terms_name,
      pp_cc: currentFormValues.pp_cc || "Collect",
      routed: currentFormValues.routed,
      routed_by: currentFormValues.routed_by,
      origin_code: currentFormValues.origin_code,
      origin_name: currentFormValues.origin_name,
      destination_code: currentFormValues.destination_code,
      destination_name: currentFormValues.destination_name,
      customer_service: currentFormValues.customer_service,
      trade: currentFormValues.trade,
      agent_name: currentFormValues.agent_name,
      agent_address: currentFormValues.agent_address,
      agent_email: currentFormValues.agent_email,
      forwarder_id: currentFormValues.forwarder_id ?? null,
      forwarder_name: currentFormValues.forwarder_name || "",
      forwarder_address: currentFormValues.forwarder_address || "",
      forwarder_email: currentFormValues.forwarder_email || "",
      billing_customer_id: currentFormValues.billing_customer_id ?? null,
      billing_customer_name: currentFormValues.billing_customer_name || "",
      billing_customer_address: currentFormValues.billing_customer_address || "",
      billing_customer_email: currentFormValues.billing_customer_email || "",
      cha_name: currentFormValues.cha_name,
      cha_address: currentFormValues.cha_address,
      shipper_code: currentFormValues.shipper_code,
      shipper_name: currentFormValues.shipper_name,
      shipper_address: currentFormValues.shipper_address,
      shipper_email: currentFormValues.shipper_email,
      ...buildShipperTempPayloadFields(shipperSelection),
      shipper_state_id: currentFormValues.shipper_state_id
        ? Number(currentFormValues.shipper_state_id)
        : ((
            editData as
              { shipment_id?: string; shipper_state_id?: number } | undefined
          )?.shipper_state_id ?? null),
      shipment_id:
        (editData as { shipment_id?: string } | undefined)?.shipment_id ?? null,
      consignee_name: currentFormValues.consignee_name,
      consignee_address: currentFormValues.consignee_address,
      consignee_email: currentFormValues.consignee_email,
      notify1_customer_name: currentFormValues.notify1_customer_name,
      notify1_customer_address: currentFormValues.notify1_customer_address,
      notify1_customer_email: currentFormValues.notify1_customer_email,
      notify2_customer_name: currentFormValues.notify2_customer_name,
      notify2_customer_address: currentFormValues.notify2_customer_address,
      notify2_customer_email: currentFormValues.notify2_customer_email,
      commodity_description: currentFormValues.commodity_description,
      handling_information: currentFormValues.handling_information,
      is_agreed_charges: currentFormValues.is_agreed_charges,
      marks_no: currentFormValues.marks_no,
      note: currentFormValues.note || "",
      sub_item_no: currentFormValues.sub_item_no,
      ref_no: currentFormValues.ref_no,
      events: currentFormValues.events ?? [],
      cargo_details: cargoDetailsForPayload,
      charges: getMeaningfulHouseCharges(chargesForm.values.charges),
      ...dimensionDetailsForPayload("AIR", dimensions, dimensionUnit),
      ...pickHouseDocumentFields(housePageDocuments.getNavigationState()),
    };

    // Update existing housing details
    let updatedHousingDetails: typeof existingHousingDetails;

    if (isEditMode && editIndex !== undefined) {
      // Preserve server-only fields not on the form (e.g. status)
      updatedHousingDetails = [...existingHousingDetails];
      updatedHousingDetails[editIndex] = {
        ...updatedHousingDetails[editIndex],
        ...housingDetail,
      };
    } else {
      // Add new housing detail
      updatedHousingDetails = [...existingHousingDetails, housingDetail];
    }

    return updatedHousingDetails;
  };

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
    if (!jobId) {
      navigateToJobWithHousingList(updatedHousingDetails);
      return;
    }

    const masterGate = validateMasterSnapshotForHousePersist(
      { family: "air", direction: "export", isChaMode },
      {
        master: (location.state?.mawbDetails ?? null) as Record<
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
          ...((location.state?.job as Record<string, unknown> | undefined) ?? {}),
          id: jobId,
          housing_details: houses,
        },
      );
      navigate(location.pathname, {
        replace: true,
        state: {
          ...refreshedNav,
          job: refreshedNav.job ?? savedJob ?? {
            ...(location.state?.job ?? {}),
            id: jobId,
            housing_details: houses,
          },
          hawbDetails: houses,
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

  // Generate PDF preview from current form data
  const generatePDFPreview = async () => {
    try {
      setPreviewOpen(true);

      const defaultBranch = user?.branches?.find(
        (branch) => branch.is_default,
      ) ||
        user?.branches?.[0] || { branch_name: "CHENNAI" };
      const country = user?.country || null;

      const hawbData = {
        hawb_no: form.values.hawb_no,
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
        shipment_id:
          (editData as { shipment_id?: string } | undefined)?.shipment_id ??
          null,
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
        handling_information: form.values.handling_information,
        is_agreed_charges: form.values.is_agreed_charges,
        marks_no: form.values.marks_no,
      ...housePickupDeliveryPayload(form.values),
        note: form.values.note || "",
        cargo_details: cargoDetails.map((cargo) => {
          const isHaz = cargo.haz === "Yes";
          return {
            package_type: normalizePackageTypeCode(cargo.package_type) || "",
            package_type_code:
              normalizePackageTypeCode(cargo.package_type) || null,
            no_of_packages: cargo.no_of_packages,
            gross_weight: formatHouseCargoWeightForPayload(cargo.gross_weight),
            volume: formatHouseCargoWeightForPayload(cargo.volume),
            chargeable_weight: formatHouseCargoChargeableForPayload(
              cargo.gross_weight,
              cargo.volume,
              "air",
            ),
            haz: isHaz,
            un_no: isHaz ? cargo.un_no || null : null,
            class_name: isHaz ? cargo.class_name || null : null,
            pkg_group: isHaz ? cargo.pkg_group || null : null,
          };
        }),
        ...dimensionDetailsForPayload("AIR", dimensions, dimensionUnit),
        mawb_charges: (() => {
          const meaningfulCharges = getMeaningfulHouseCharges(
            chargesForm.values.charges as HouseChargeLike[],
          ) as ChargeDetail[];
          if (meaningfulCharges.length === 0) return [];
          return meaningfulCharges.map((charge) => ({
            ...(isEditMode &&
              charge.id != null && { id: Number(charge.id) }),
            charge_id: resolveHouseChargeMasterId(charge.charge_id, charge.id),
            pp_cc: charge.pp_cc || "",
            unit_id: charge.unit_id ? Number(charge.unit_id) : null,
            currency_id: charge.currency_id ? Number(charge.currency_id) : null,
            no_of_unit: roundToDecimals(charge.no_of_unit) ?? null,
            roe: roundRoeForPayload(charge.roe) ?? null,
            cost_currency_id: charge.cost_currency_id ? Number(charge.cost_currency_id) : null,
            cost_roe: roundRoeForPayload(charge.cost_roe) ?? null,
            amount_per_unit:
              roundMoneyToDecimals(charge.amount_per_unit) ?? null,
            amount: roundMoneyToDecimals(charge.amount) ?? null,
            sell_local_amount:
              roundLocalMoneyToDecimals(charge.local_amount) ?? null,
            unit_cost: roundMoneyToDecimals(charge.cost_per_unit) ?? null,
            total_cost: roundMoneyToDecimals(charge.total_cost) ?? null,
            cost_local_amount:
              roundLocalMoneyToDecimals(charge.cost_local_amount) ?? null,
            supplier_code: charge.supplier_code || null,
            supplier_name: charge.supplier_name || null,
          }));
        })(),
      };

      const jobData = {
        service: location.state?.mawbDetails?.service || "AIR",
        service_type: "Export",
        ...location.state?.mawbDetails,
        ...location.state?.carrierDetails,
        notes: location.state?.job?.notes || [],
      };

      const blobUrl = await previewCargoArrivalNoticePDF(
        jobData,
        hawbData,
        defaultBranch,
        country,
      );
      setPdfBlob(blobUrl);
    } catch (error) {
      console.error("Error generating PDF:", error);
      ToastNotification({
        type: "error",
        message: "Error generating PDF preview",
      });
      setPreviewOpen(false);
    }
  };

  const handleClosePreview = () => {
    setPreviewOpen(false);
    if (pdfBlob) {
      window.URL.revokeObjectURL(pdfBlob);
    }
    setPdfBlob(null);
  };

  const handleDownloadPDF = () => {
    if (pdfBlob) {
      const link = document.createElement("a");
      link.href = pdfBlob;
      link.download = `Cargo-Arrival-Notice-${form.values.hawb_no || "HAWB"}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      ToastNotification({
        type: "success",
        message: "PDF downloaded successfully",
      });
    }
  };

  const handleAirExportAirPdfPreview = async (
    document: AirExportAirPdfDocument,
  ) => {
    if (!savedHousingId) {
      ToastNotification({
        type: "error",
        message: "House ID not found for PDF.",
      });
      return;
    }

    const previewTitle = getAirExportAirPdfMenuTitle(document);
    setAirWayBillPreviewTitle(previewTitle);
    setAirWayBillPreviewOpen(true);
    setAirWayBillPdfBlob(null);

    try {
      const blob = await fetchAirWayBillLabelPdf(savedHousingId, document);
      const pdfUrl = window.URL.createObjectURL(blob);
      setAirWayBillPdfBlob(pdfUrl);
    } catch (error) {
      console.error("Error fetching Air PDF:", error);
      ToastNotification({
        type: "error",
        message: `Failed to load ${previewTitle}`,
      });
      setAirWayBillPreviewOpen(false);
    }
  };

  const handleAirWayBillClosePreview = () => {
    setAirWayBillPreviewOpen(false);
    if (airWayBillPdfBlob) {
      window.URL.revokeObjectURL(airWayBillPdfBlob);
    }
    setAirWayBillPdfBlob(null);
  };

  const handleAirWayBillDownloadPDF = () => {
    if (airWayBillPdfBlob) {
      const link = document.createElement("a");
      link.href = airWayBillPdfBlob;
      link.download = `${airWayBillPreviewTitle.replace(/\s+/g, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleOpenSendEmailForPdf = (
    pdfBlobUrl: string | null,
    fileName: string,
    documentLabel: string,
  ) => {
    setActivePdfBlob(pdfBlobUrl);
    setActiveFileName(fileName);
    setActiveDocumentLabel(documentLabel);
    openSendEmail();
  };

  return (
    <Box p="md" mx="auto">
      <Group justify="space-between" mb="lg">
        <Group gap="md">
          <Text size="xl" fw={600} c="#105476">
            {isViewOnly
              ? "View HAWB Details"
              : isEditMode
                ? "Edit HAWB Details"
                : "Create HAWB Details"}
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
              navigate("/SeaExport/import-job/create", {
                state: {
                  housingDetails: existingHousingDetails,
                  // Preserve any existing job data
                  ...(location.state?.job && { job: location.state.job }),
                  // Preserve form state when navigating back
                  ...(location.state?.mawbDetails && {
                    mawbDetails: location.state.mawbDetails,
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
                    invoicePath="/air/export-job/invoice"
                    serviceType="AIR"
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
                serviceName="Air Export"
                getHouseDetail={getCurrentHousingDetail}
              />

              {canShowAirExportAirDocs && (
                <>
                  {AIR_EXPORT_AIR_PDF_MENU_DOCUMENTS.map((document) => {
                    const previewTitle = getAirExportAirPdfMenuTitle(document);
                    return (
                      <Menu.Item
                        key={`house-air-pdf-${document}`}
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
                        onClick={() => handleAirExportAirPdfPreview(document)}
                      >
                        {previewTitle}
                      </Menu.Item>
                    );
                  })}
                </>
              )}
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
                  label="HAWB No"
                  required
                  placeholder="Enter HAWB No"
                  {...form.getInputProps("hawb_no")}
                  readOnly={!isChaMode || isViewOnly}
                  error={form.errors.hawb_no}
                />
              </Grid.Col>

              <Grid.Col span={4}>
                <SearchableSelect
                  label="Origin"
                  required
                  apiEndpoint={URL.portMaster}
                  placeholder="Type origin code or name"
                  searchFields={["port_code", "port_name"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.port_code),
                    label: `${item.port_name} (${item.port_code})`,
                  })}
                  value={form.values.origin_code || null}
                  displayValue={
                    form.values.origin_name && form.values.origin_code
                      ? `${form.values.origin_name} (${form.values.origin_code})`
                      : form.values.origin_code || null
                  }
                  onChange={(value, selectedData) => {
                    // Handle both selection and clearing (value will be null when cleared)
                    form.setFieldValue("origin_code", value || "");
                    if (selectedData) {
                      const portName = selectedData.label.split(" (")[0] || "";
                      form.setFieldValue("origin_name", portName);
                    } else if (!value) {
                      form.setFieldValue("origin_name", "");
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
                  placeholder="Type destination code or name"
                  searchFields={["port_code", "port_name"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.port_code),
                    label: `${item.port_name} (${item.port_code})`,
                  })}
                  value={form.values.destination_code || null}
                  displayValue={
                    form.values.destination_name && form.values.destination_code
                      ? `${form.values.destination_name} (${form.values.destination_code})`
                      : form.values.destination_code || null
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
                      const portName = selectedData.label.split(" (")[0] || "";
                      form.setFieldValue("destination_name", portName);
                    } else if (!value) {
                      form.setFieldValue("destination_name", "");
                    }

                    // Update Trade field immediately based on comparison
                    const mawbDestinationCode =
                      location.state?.mawbDetails?.destination_code || "";

                    console.log("🔍 Comparing destinations:", {
                      hblDestinationCode,
                      mawbDestinationCode,
                      match: hblDestinationCode === mawbDestinationCode,
                    });

                    if (hblDestinationCode && mawbDestinationCode) {
                      // Compare HBL destination with MAWB destination
                      const newTradeValue =
                        hblDestinationCode === mawbDestinationCode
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
                        "⚠️ No MAWB destination found, cannot update Trade",
                      );
                    }
                  }}
                  additionalParams={seaTransportParams}
                  minSearchLength={2}
                  error={form.errors.destination_code as string}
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
                  label="Customer Ref No"
                  placeholder="Enter Customer Ref No"
                  {...form.getInputProps("ref_no")}
                  error={form.errors.ref_no}
                />
              </Grid.Col>

              <ChaHouseBlFormFields isChaMode={isChaMode} form={form} />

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
                  format="normal"
                  label="Shipper Email"
                  type="email"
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
                  partyKey={form.values.shipper_code || form.values.shipper_name || ""}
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
                {consigneeHasResults === false &&
                consigneeSearch.trim().length >= 2 ? (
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
                      setConsigneeAddressOptions(addressOptions);
                      setConsigneeAddressCustom(false);

                      form.setFieldValue("consignee_address", "");
                      if (primaryAddr?.value) {
                        form.setFieldValue("consignee_address", primaryAddr.value);
                        setConsigneeAddressSearch(primaryAddr.value);
                      } else {
                        setConsigneeAddressSearch("");
                      }

                      const consigneeCode =
                        resolveCustomerMasterCode(
                          (original as Record<string, unknown>).customer_code,
                          value,
                        ) || String(value || "");
                      form.setFieldValue("consignee_code", consigneeCode);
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
                  partyKey={form.values.consignee_code || form.values.consignee_name || ""}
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
                  partyKey={form.values.forwarder_id != null ? String(form.values.forwarder_id) : (form.values.forwarder_name || "")}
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
                      billingCustomerEmailRef.current?.focus({ preventScroll: true });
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
                  partyKey={form.values.billing_customer_id != null ? String(form.values.billing_customer_id) : (form.values.billing_customer_name || "")}
                  onChange={(next, option) => {
                    form.setFieldValue("billing_customer_address", next);
                    if (option?.email) {
                      form.setFieldValue("billing_customer_email", option.email);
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
                  searchFields={["customer_name", "customer_code"]}
                  displayFormat={(item: Record<string, unknown>) => ({
                    value: String(item.customer_code),
                    label: String(item.customer_name),
                  })}
                  value={form.values.agent_name}
                  displayValue={form.values.agent_name}
                  onChange={(value, _selectedData, originalData) => {
                    const newValue = value || "";

                    form.setFieldValue("agent_name", newValue);

                    // Use originalData to populate address options
                    if (
                      newValue &&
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

                      const addressOptions = addressesData.map(
                        (addr: {
                          id: number;
                          address: string;
                          email?: string;
                        }) => ({
                          value: addr.address,
                          label: addr.address,
                          email: String(addr.email || ""),
                        }),
                      );

                      setAgentAddressOptions(addressOptions);

                      const primaryAddr = pickPrimaryPartyAddress(addressesData);

                      if (primaryAddr?.address) {
                        form.setFieldValue("agent_address", primaryAddr.address);
                      } else {
                        form.setFieldValue("agent_address", "");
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
                {notifyCustomerHasResults === false &&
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
                  partyKey={notifyCustomerSelectedId || form.values.notify1_customer_name || ""}
                  onChange={(next, option) => {
                    form.setFieldValue("notify1_customer_address", next);
                    if (option?.email) {
                      form.setFieldValue("notify1_customer_email", option.email);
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
                  partyKey={notify2CustomerSelectedId || form.values.notify2_customer_name || ""}
                  onChange={(next, option) => {
                    form.setFieldValue("notify2_customer_address", next);
                    if (option?.email) {
                      form.setFieldValue("notify2_customer_email", option.email);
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
              Cargo Details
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
                  value={form.values.marks_no}
                  onChange={(e) => {
                    form.setFieldValue("marks_no", e.currentTarget.value);
                  }}
                  error={form.errors.marks_no}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <FormTextArea
                  label="Handling Information"
                  placeholder="Enter Handling Information"
                  minRows={3}
                  value={form.values.handling_information}
                  onChange={(e) => {
                    form.setFieldValue(
                      "handling_information",
                      e.currentTarget.value,
                    );
                  }}
                  error={form.errors.handling_information}
                />
              </Grid.Col>
              <Grid.Col span={6}>
                <Radio.Group
                  label="As Agreed Charges"
                  value={form.values.is_agreed_charges ? "true" : "false"}
                  onChange={(value) => {
                    form.setFieldValue("is_agreed_charges", value === "true");
                  }}
                  styles={{
                    label: {
                      fontSize: "13px",
                      fontWeight: 500,
                      color: "#424242",
                      marginBottom: "4px",
                    },
                  }}
                >
                  <Group mt="xs">
                    <Radio value="true" label="Yes" />
                    <Radio value="false" label="No" />
                  </Group>
                </Radio.Group>
              </Grid.Col>
            </Grid>

            {/* Dynamic Cargo Rows */}
            <Box mb="md">
              {(() => {
                const showHazDetailsCols = cargoDetails.some(
                  (c) => c.haz === "Yes" || c.haz === "true",
                );
                const cargoSpans = airHouseCargoSpans(showHazDetailsCols);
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
                <Grid.Col span={cargoSpans.packageType}>
                  <RequiredLabel label="Package Type" required={false} />
                </Grid.Col>
                <Grid.Col span={cargoSpans.noOfPackages}>
                  <RequiredLabel label="No of Packages" required={true} />
                </Grid.Col>
                <Grid.Col span={cargoSpans.gross}>
                  <RequiredLabel label="Gross Weight (KG)" required={true} />
                </Grid.Col>
                <Grid.Col span={cargoSpans.volume}>
                  <RequiredLabel label="Volume (KG)" required={true} />
                </Grid.Col>
                <Grid.Col span={cargoSpans.chargeable}>
                  <RequiredLabel
                    label="Chargeable Weight (KG)"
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
                  <Text size="xs" fw={600}>
                    Actions
                  </Text>
                </Grid.Col>
              </Grid>

              {cargoDetails.map((cargo, index) => {
                const isHazRow =
                  cargo.haz === "Yes" || cargo.haz === "true";
                return (
                <Fragment key={index}>
                <Grid gutter="sm" mb="xs">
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
                      withAsterisk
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
                            if (Object.keys(newErrors[index]).length === 0) {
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
                        if (raw && hasInvalidNumericInputCharacters(raw)) {
                          setCargoErrors((prev) => ({
                            ...prev,
                            [index]: {
                              ...prev[index],
                              no_of_packages:
                                SPECIAL_CHARACTERS_NOT_ALLOWED_MESSAGE,
                            },
                          }));
                        }
                      }}
                      error={cargoErrors[index]?.no_of_packages}
                    />
                  </Grid.Col>
                  <Grid.Col span={cargoSpans.gross}>
                    <FormNumberInput
                      placeholder="Enter Gross Weight"
                      min={0}
                      withAsterisk
                      hideControls
                      {...HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS}
                      value={cargo.gross_weight ?? undefined}
                      onChange={(value) => {
                        const updated = [...cargoDetails];
                        updated[index] = withRecalculatedChargeableWeight(
                          {
                            ...updated[index],
                            gross_weight: coerceHouseCargoWeightInput(
                              value,
                              cargo.gross_weight,
                            ),
                          },
                          "air",
                        );
                        setCargoDetails(updated);
                        // Clear error when field is updated
                        if (cargoErrors[index]?.gross_weight) {
                          const newErrors = { ...cargoErrors };
                          if (newErrors[index]) {
                            delete newErrors[index].gross_weight;
                            if (Object.keys(newErrors[index]).length === 0) {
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
                        if (raw && hasInvalidNumericInputCharacters(raw)) {
                          setCargoErrors((prev) => ({
                            ...prev,
                            [index]: {
                              ...prev[index],
                              gross_weight:
                                SPECIAL_CHARACTERS_NOT_ALLOWED_MESSAGE,
                            },
                          }));
                          return;
                        }
                        if (!raw) return;
                        const updated = [...cargoDetails];
                        updated[index] = withRecalculatedChargeableWeight(
                          {
                            ...updated[index],
                            gross_weight: coerceHouseCargoWeightInput(
                              raw,
                              cargo.gross_weight,
                            ),
                          },
                          "air",
                        );
                        setCargoDetails(updated);
                      }}
                      error={cargoErrors[index]?.gross_weight}
                    />
                  </Grid.Col>
                  <Grid.Col span={cargoSpans.volume}>
                    <FormNumberInput
                      placeholder="Enter Volume Weight"
                      min={0}
                      withAsterisk
                      hideControls
                      {...HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS}
                      value={cargo.volume ?? undefined}
                      onChange={(value) => {
                        const updated = [...cargoDetails];
                        updated[index] = withRecalculatedChargeableWeight(
                          {
                            ...updated[index],
                            volume: coerceHouseCargoWeightInput(
                              value,
                              cargo.volume,
                            ),
                          },
                          "air",
                        );
                        setCargoDetails(updated);
                        // Clear error when field is updated
                        if (cargoErrors[index]?.volume) {
                          const newErrors = { ...cargoErrors };
                          if (newErrors[index]) {
                            delete newErrors[index].volume;
                            if (Object.keys(newErrors[index]).length === 0) {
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
                        if (raw && hasInvalidNumericInputCharacters(raw)) {
                          setCargoErrors((prev) => ({
                            ...prev,
                            [index]: {
                              ...prev[index],
                              volume: SPECIAL_CHARACTERS_NOT_ALLOWED_MESSAGE,
                            },
                          }));
                          return;
                        }
                        if (!raw) return;
                        const updated = [...cargoDetails];
                        updated[index] = withRecalculatedChargeableWeight(
                          {
                            ...updated[index],
                            volume: coerceHouseCargoWeightInput(
                              raw,
                              cargo.volume,
                            ),
                          },
                          "air",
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
                        "air",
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
                      value={cargo.haz || null}
                      onChange={(value) => {
                        const updated = [...cargoDetails];
                        const nextHaz = value || "";
                        updated[index] = {
                          ...updated[index],
                          haz: nextHaz,
                          ...(nextHaz !== "Yes"
                            ? { un_no: "", class_name: "", pkg_group: "" }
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
                          variant="light"
                          color="red"
                          px={12}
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
                          variant="light"
                          color="#105476"
                          px={12}
                          onClick={() => {
                            setCargoDetails([
                              ...cargoDetails,
                              {
                                package_type: "",
                                no_of_packages: null,
                                gross_weight: null,
                                volume: null,
                                chargeable_weight: null,
                                haz: "",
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

            <Box mt="md">
              <BookingDimensionsSection
                headerTitle="Dimensions"
                service="AIR"
                dimensionUnit={dimensionUnit}
                rows={dimensions}
                onUnitChange={setDimensionUnit}
                onRowsChange={setDimensions}
                onTotalsChange={() => {}}
                readOnly={isReadOnly}
              />
            </Box>
          </Box>
        </Tabs.Panel>

        <Tabs.Panel value="3">
          <Box mt="md">
            <Group justify="space-between" align="center" mb="md">
              <Text size="md" fw={600} c="#105476">
                Charges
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
                          (
                            editData as { shipment_id?: unknown } | undefined
                          )?.shipment_id,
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
                          (
                            editData as { shipment_id?: unknown } | undefined
                          )?.shipment_id,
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
                              fullDetail?.hawb_no ?? fullDetail?.id ?? "",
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
                          serviceType: "AIR",
                          voucherType: "AIR EXPORTS",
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
                      navigate("/air/export-job/credit-note", {
                        state: {
                          serviceType: "AIR",
                          hawbDetails: [detailForInvoice],
                          housingDetails: [detailForInvoice],
                          is_agent: false,
                          billToFrom: resolveExportHouseInvoiceBillTo(
                            fullDetail as Record<string, unknown>,
                          ),
                          ...(location.state?.job && {
                            job: location.state.job,
                          }),
                          ...(location.state?.mawbDetails && {
                            mawbDetails: location.state.mawbDetails,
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
                      const prepaidCharges = (fullDetail.charges ?? []).filter(
                        (c: { pp_cc?: string }) =>
                          String(c.pp_cc ?? "").trim() === "Prepaid",
                      );
                      const detailForInvoice = {
                        ...fullDetail,
                        charges: prepaidCharges,
                      };
                      navigate("/air/export-job/invoice", {
                        state: {
                          serviceType: "AIR",
                          hawbDetails: [detailForInvoice],
                          housingDetails: [detailForInvoice],
                          is_agent: false,
                          billToFrom: resolveExportHouseInvoiceBillTo(
                            fullDetail as Record<string, unknown>,
                          ),
                          ...(location.state?.job && {
                            job: location.state.job,
                          }),
                          ...(location.state?.mawbDetails && {
                            mawbDetails: location.state.mawbDetails,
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
              {/* Field labels row */}
              <Grid
                mb="xs"
                style={{
                  fontWeight: 600,
                  color: "#105476",
                }}
                gutter="sm"
              >
                <Grid.Col span={1.2}>
                  <RequiredLabel label="Charge Name" required />
                </Grid.Col>
                <Grid.Col span={0.8}>
                  <RequiredLabel label="PP/CC" required />
                </Grid.Col>
                <Grid.Col span={1}>
                  <RequiredLabel label="Unit" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Sell Currency" required />
                </Grid.Col>
                <Grid.Col span={0.6}>
                  <RequiredLabel label="Sell ROE" required />
                </Grid.Col>
                <Grid.Col span={0.6}>
                  <RequiredLabel label="No of Unit" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Amount/Unit" required={false} />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Amount" required />
                </Grid.Col>
                <Grid.Col span={0.7}>
                  <RequiredLabel label="Local Amount" required={false} />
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
                  <RequiredLabel label="Local Amount" required={false} />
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
                            if (Object.keys(newErrors[index]).length === 0)
                              delete newErrors[index];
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
                      styles={{
                        input: {
                          fontSize: "13px",
                          fontFamily: "Inter",
                          height: "36px",
                        },
                      }}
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
                              if (Object.keys(newErrors[index]).length === 0) {
                                delete newErrors[index];
                              }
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
                      {...(() => {
                        const inputProps = chargesForm.getInputProps(
                          `charges.${index}.no_of_unit`,
                        );
                        return {
                          value: inputProps.value as number | undefined,
                          onChange: (value: number | string | null) => {
                            const noOfUnit = value as number | null;
                            chargesForm.setFieldValue(
                              `charges.${index}.no_of_unit`,
                              noOfUnit,
                            );
                            const currentCharge =
                              chargesForm.values.charges[index];
                            if (
                              currentCharge.amount_per_unit != null &&
                              currentCharge.amount_per_unit != null &&
                              noOfUnit != null
                            ) {
                              chargesForm.setFieldValue(
                                `charges.${index}.amount`,
                                clampCurrencyMoneyAmountBound(
                                  noOfUnit * currentCharge.amount_per_unit,
                                ),
                              );
                            } else {
                              chargesForm.setFieldValue(
                                `charges.${index}.amount`,
                                null,
                              );
                            }
                            if (
                              currentCharge.cost_per_unit != null &&
                              currentCharge.cost_per_unit != null &&
                              noOfUnit != null
                            ) {
                              chargesForm.setFieldValue(
                                `charges.${index}.total_cost`,
                                clampCurrencyMoneyAmountBound(
                                  noOfUnit * currentCharge.cost_per_unit,
                                ),
                              );
                            } else {
                              chargesForm.setFieldValue(
                                `charges.${index}.total_cost`,
                                null,
                              );
                            }
                          },
                        };
                      })()}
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
                          amountPerUnit == null ||
                          amountPerUnit === 0 ||
                          currentCharge.no_of_unit == null ||
                          currentCharge.no_of_unit === 0
                        ) {
                          chargesForm.setFieldValue(
                            `charges.${index}.amount`,
                            null,
                          );
                        } else {
                          chargesForm.setFieldValue(
                            `charges.${index}.amount`,
                            clampCurrencyMoneyAmountBound(
                              currentCharge.no_of_unit * amountPerUnit,
                            ),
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
                      placeholder="Local Amount"
                      min={0}
                      hideControls
                      groupThousands
                      decimalScale={localAmountDecimalScale}
                      value={charge.local_amount ?? undefined}
                      onChange={(value) => {
                        chargesForm.setFieldValue(
                          `charges.${index}.local_amount`,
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
                      value={charge.cost_per_unit ?? undefined}
                      onChange={(value) => {
                        const costPerUnit = value as number | null;
                        chargesForm.setFieldValue(
                          `charges.${index}.cost_per_unit`,
                          costPerUnit,
                        );
                        const currentCharge = chargesForm.values.charges[index];
                        if (
                          costPerUnit != null &&
                          currentCharge.no_of_unit != null
                        ) {
                          chargesForm.setFieldValue(
                            `charges.${index}.total_cost`,
                            clampCurrencyMoneyAmountBound(
                              currentCharge.no_of_unit * costPerUnit,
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
                      placeholder="Local Amount"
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
                            no_of_unit: null,
                            ...branchCurrencyDefaults,
                            ...branchCostCurrencyDefaults,
                            amount_per_unit: null,
                            amount: null,
                            local_amount: null,
                            cost_per_unit: null,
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
                        local_amount?: unknown;
                        cost_local_amount?: unknown;
                      }>
                    | undefined,
                  mbl_charges: (editData as { mbl_charges?: unknown })
                    ?.mbl_charges as
                    | Array<{
                        sell_local_amount?: unknown;
                        local_amount?: unknown;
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
              const action = pendingLeaveActionRef.current;
              pendingLeaveActionRef.current = null;
              if (action) action();
              else navigate(jobModuleBasePath);
            }}
          >
            Yes, close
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

      <Modal
        opened={airWayBillPreviewOpen}
        onClose={handleAirWayBillClosePreview}
        title={airWayBillPreviewTitle}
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
          {airWayBillPdfBlob ? (
            <>
              <iframe
                src={airWayBillPdfBlob}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title={airWayBillPreviewTitle}
              />
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  onClick={handleAirWayBillClosePreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  onClick={handleAirWayBillDownloadPDF}
                  leftSection={<IconDownload size={16} />}
                  color="#105476"
                >
                  Download PDF
                </Button>
                <Button
                  onClick={() =>
                    handleOpenSendEmailForPdf(
                      airWayBillPdfBlob,
                      `${airWayBillPreviewTitle.replace(/\s+/g, "-")}.pdf`,
                      airWayBillPreviewTitle,
                    )
                  }
                  leftSection={<IconSend size={16} />}
                  color="#105476"
                  variant="outline"
                >
                  Send Email
                </Button>
              </Group>
            </>
          ) : (
            <Center h="100%">
              <Stack align="center">
                <Loader size="lg" color="#105476" />
                <Text c="dimmed">Generating {airWayBillPreviewTitle}...</Text>
              </Stack>
            </Center>
          )}
        </Stack>
      </Modal>

      {/* PDF Preview Modal */}
      <Modal
        opened={previewOpen}
        onClose={handleClosePreview}
        title="PDF Preview"
        size="xl"
        styles={{
          body: {
            padding: 0,
          },
        }}
      >
        <Stack h="82vh">
          {pdfBlob ? (
            <>
              <iframe
                src={pdfBlob}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title="PDF Preview"
              />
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
                >
                  Download PDF
                </Button>
                <Button
                  onClick={() =>
                    handleOpenSendEmailForPdf(
                      pdfBlob,
                      `Cargo-Arrival-Notice-${form.values.hawb_no || "HAWB"}.pdf`,
                      "Cargo Arrival Notice",
                    )
                  }
                  leftSection={<IconSend size={16} />}
                  color="#105476"
                  variant="outline"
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
        voucherType="AIR EXPORTS"
        onClose={() => setPaymentRequestAutomationShipmentNo(null)}
      />
    </Box>
  );
}

export default HouseCreate;

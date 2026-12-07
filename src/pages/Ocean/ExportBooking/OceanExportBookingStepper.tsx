import React, {
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef,
  lazy,
  Suspense,
} from "react";
import {
  carrierDisplayFormat,
  formatCarrierDisplayValue,
  parseCarrierNameFromLabel,
} from "../../../utils/carrierSelect";
import {
  getMaerskBookingRequiredErrors,
  isMaerskCarrier,
  MAERSK_RECEIPT_DELIVERY_OPTIONS,
} from "../../../utils/maerskBookingValidation";
import { getServerErrorMessage } from "../../../utils/apiErrorMessage";
import {
  Box,
  Button,
  Group,
  Text,
  Grid,
  Stack,
  Radio,
  Divider,
  Loader,
  ActionIcon,
  Menu,
  Modal,
  Select,
  Center,
} from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import { useForm } from "@mantine/form";
import {
  IconArrowLeft,
  IconCheck,
  IconPlus,
  IconTrash,
  IconDotsVertical,
  IconUpload,
  IconDownload,
  IconX,
  IconCalendarEvent,
  IconFileDescription,
  IconBellRinging,
  IconFileInvoice,
  IconSend,
  IconPrinter,
} from "@tabler/icons-react";
import { generateBillOfLadingPDF } from "../../jobs/pdf/BillOfLadingPDFTemplate";
import { mapOceanExportBookingToBillOfLadingData } from "../../jobs/pdf/mapOceanExportBookingToBillOfLading";
import { buildBolFieldRegistry } from "../../../components/PdfEditor/bolFieldRegistry";
import {
  applyShipmentTermsSelection,
  normalizeShipmentTermsFreight,
} from "../../../utils/shipmentTermsFreight";

const BolPdfEditor = lazy(() =>
  import("../../../components/PdfEditor").then((m) => ({
    default: m.PdfEditor,
  })),
);
import FormTextInput from "../../../components/FormTextInput";
import FormNumberInput from "../../../components/FormNumberInput";
import FormTextArea from "../../../components/FormTextArea";
import SingleDateInput from "../../../components/SingleDateInput";
import RequiredLabel from "../../../components/RequiredLabel";
import BookingPackageTypeDropdown from "../../../components/BookingPackageTypeDropdown";
import JobDocumentsModal from "../../../components/JobDocumentsModal";
import { useBookingPageDocuments } from "../../../hooks/useBookingPageDocuments";
import { parseJobDocumentsFromApi } from "../../../utils/jobDocuments";
import BookingDimensionsSection from "../../../components/booking/BookingDimensionsSection";
import {
  type DimensionRow,
  mapDimensionDataToFormRows,
  getDimensionUnitFromData,
  dimensionDetailsForPayload,
  coerceHazardousFlag,
} from "../../../utils/dimensionCargoSync";
import { pickPackageTypeCodeFromCargo } from "../../../utils/packageTypeOptions";
import { useNavigate } from "react-router-dom";
import { postAPICall } from "../../../service/postApiCall";
import { putAPICall } from "../../../service/putApiCall";
import {
  Dropdown,
  PartyAddressField,
  ToastNotification,
} from "../../../components";
import { useQuery } from "@tanstack/react-query";
import { URL } from "../../../api/serverUrls";
import { API_HEADER } from "../../../store/storeKeys";
import { getAPICall } from "../../../service/getApiCall";
import { SearchableSelect, CustomerNameSelect } from "../../../components";
import * as yup from "yup";
import { yupResolver } from "mantine-form-yup-resolver";
import useAuthStore from "../../../store/authStore";
import {
  buildShipperTempPayloadFields,
  hasForwarderParty,
  INITIAL_CUSTOMER_SELECTION,
  isNewCustomerSelection,
  type CustomerSelectionState,
  type CustomerSelectionType,
} from "../../../utils/customerSelection";
import {
  getDefaultBookingChargeCurrencyFields,
  ROE_DECIMAL_PLACES,
  roundRoeForPayload,
} from "../../../utils/exchangeRateRoe";
import { useBookingChargesRoe } from "../../../hooks/useBookingChargesRoe";
import { useDebouncedCallback, useDisclosure } from "@mantine/hooks";
import SendPdfEmailModal from "../../../components/SendPdfEmailModal";
import {
  fetchWarehouseReceiptPdf,
  resolveBookingPrimaryKey,
} from "../../../utils/warehouseReceiptPdf";
import { toTitleCase } from "../../../utils/textFormatter";
import {
  mapShipmentPartyAddressOptions,
  mapShipmentPartySearchResults,
} from "../../../utils/shipmentParty";
import { roundToDecimals } from "../../../utils/numberInputUtils";
import {
  bindMoneyWholeNumberMode,
  formatMoneyAmountBound,
  formatMoneyAmountForUi,
  getAmountDecimalScale,
  isVietnamBranchFromUser,
  roundMoneyToDecimals,
  roundLocalMoneyToDecimals,
} from "../../../utils/nonDecimalMoneyAmount";
import {
  buildOceanBookingCargoWeightPayload,
  calculateHouseChargeableWeight,
  coerceHouseCargoWeightInput,
  formatHouseCargoWeightDisplay,
  HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS,
  houseCargoWeightValuesEqual,
  importHouseCargoWeightFromApi,
  applyBookingChargeUnitChange,
  buildBookingCargoNoOfUnitsSyncKey,
  buildBookingUnitOptions,
  mapBookingChargesWithUnits,
  isPositiveHouseCargoWeight,
  parseNoOfUnitForPayload,
  syncBookingChargesWithCargoNoOfUnits,
  type HouseCargoWeightValue,
} from "../../../utils/houseCargoChargeableWeight";
import {
  findUnitOptionValueByCode,
  resolveAutoUnitForNewCharge,
} from "../../../utils/chargeCalculationTypeUnit";
import { commonSearchAPI } from "../../../service/searchApi";
import OceanBookingCarrierSelect from "../components/OceanBookingCarrierSelect";

interface ExportShipmentStepperProps {
  onStepChange?: (step: number) => void;
  onComplete?: () => void;
  initialData?: Record<string, unknown>;
  isEditMode?: boolean;
  jobData?: Record<string, unknown>;
  active?: number;
  setActive?: (step: number) => void;
  /** Called when quotation flow returns is_booked: true - Create should fetch booking and switch to edit */
  onQuotationAlreadyBooked?: (
    bookingMessage: string,
    bookingId: number,
  ) => void;
  /** Called when edit form has been fully populated with jobData (for hiding loader) */
  onEditFormPopulated?: () => void;
}

interface BookingEvent {
  type: string;
  date: string;
}

interface RoutingDetail {
  id?: number | string;
  move_type: string;
  from_location_code: string;
  to_location_code: string;
  etd: Date | null;
  eta: Date | null;
  carrier_code: string;
  from_location_name: string;
  to_location_name: string;
  carrier_name: string;
  flight_no: string | null;
  status: string;
}

type VesselSavedSchedulesResponse = {
  success: boolean;
  data: VesselSavedScheduleItem[];
};

type VesselSavedScheduleItem = {
  schedule_id: number | string;
  schedule: {
    order_id?: number;
    mode?: string;
    vessel_name: string;
    voyage_no: string;
    carrier_code: string;
    carrier_name: string;
    origin_code: string;
    origin_name: string;
    etd: string;
    destination_code: string;
    destination_name: string;
    eta: string;
    service_name?: string;
    service_code?: string;
  };
  routings: Array<{
    order_id?: number;
    mode: string;
    origin_code: string;
    origin_name: string;
    etd: string;
    destination_code: string;
    destination_name: string;
    eta: string;
    carrier_code: string;
    carrier_name: string;
  }>;
};

interface CargoDetail {
  // Common fields
  id?: number;
  no_of_packages?: number;
  package_type?: string;
  gross_weight?: HouseCargoWeightValue;
  volume_weight?: HouseCargoWeightValue;
  chargeable_weight?: HouseCargoWeightValue;
  volume?: HouseCargoWeightValue;
  chargeable_volume?: HouseCargoWeightValue;

  // FCL specific fields
  container_type_code?: string;
  no_of_containers?: number;
}

const DEFAULT_CARGO_ROW: CargoDetail = {
  no_of_packages: undefined,
  package_type: "",
  gross_weight: undefined,
  volume_weight: undefined,
  chargeable_weight: undefined,
  volume: undefined,
  chargeable_volume: undefined,
  container_type_code: undefined,
  no_of_containers: undefined,
};

interface FormValues {
  // Export Shipment fields
  customer_code: string;
  customer_name: string;
  service: string;
  date: Date;
  origin_code: string;
  origin_name: string;
  destination_code: string;
  destination_name: string;
  shipment_terms_code: string;
  shipment_terms_name: string;
  freight: string;
  routed: string;
  routed_by: string;
  customer_service_name: string;
  is_direct: boolean;
  is_coload: boolean;
  receipt_type_at_origin: string;
  delivery_type_at_destination: string;
  reference: string;

  // Ocean Schedule fields
  schedule_id: string;
  carrier_code: string;
  carrier_name: string;
  eta: Date | null;
  etd: Date | null;
  vessel_name: string;
  voyage_no: string;

  // Routing Details
  routingDetails: RoutingDetail[];

  // Party Details fields
  shipper_code: string;
  shipper_name: string;
  shipper_address: string;
  shipper_address_id: number;
  shipper_email: string;
  consignee_code: string;
  consignee_name: string;
  consignee_address: string;
  consignee_address_id: number;
  consignee_email: string;
  forwarder_code: string;
  forwarder_address_id: number;
  forwarder_address: string;
  forwarder_email: string;
  destination_agent_code: string;
  destination_agent_address_id: number;
  destination_agent_address: string;
  destination_agent_email: string;
  billing_customer_code: string;
  billing_customer_address_id: number;
  billing_customer_address: string;
  notify1_customer_name: string;
  notify1_customer_address: string;
  notify1_customer_email: string;
  notify2_customer_name: string;
  notify2_customer_address: string;
  notify2_customer_email: string;
  cha_code: string;
  cha_address_id: number;
  cha_address: string;

  // Commodity Details
  is_hazardous: boolean;
  un_no: string;
  class_name: string;
  pkg_group: string;
  commodity_description: string;
  marks_no: string;
  dimension_unit: string;
  dimensions: DimensionRow[];
  cargo_details: CargoDetail[];

  // Pickup Details
  pickup_location: string;
  pickup_from_code: string;
  pickup_address_id: string;
  planned_pickup_date: Date;
  actual_pickup_date: Date | null;
  transporter_code: string;
  transporter_name: string;
  transporter_email: string;

  // Delivery Details
  delivery_location: string;
  delivery_from_code: string;
  delivery_address_id: string;
  planned_delivery_date: Date;
  actual_delivery_date: Date | null;

  // Events, Documents, Trigger Updates (action menu)
  events: Array<{ type: string; date: string }>;
  document_ids: number[];
  /** Display list for documents (name + file name + url) until submit */
  document_display_list: Array<{
    id: number;
    documentName: string;
    doc_code?: string;
    userFileName?: string;
    document_url?: string;
  }>;
  trigger_updates: Array<{
    id?: number;
    type: string;
    code: string;
    description: string;
  }>;
  // Modal rows for Events / Documents / Trigger Updates (dynamic rows in modals)
  event_modal_rows: Array<{ eventType: string | null; eventDate: Date | null }>;
  document_modal_rows: Array<{
    id?: number;
    documentName: string;
    doc_code?: string;
    file: File | null;
    userFileName?: string;
    document_url?: string;
  }>;
  trigger_modal_rows: Array<{
    id?: number;
    type: string | null;
    code: string | null;
    description: string;
  }>;
}

// Yup validation schema
const validationSchema = yup.object({
  // Export Shipment fields - Only these are required
  customer_code: yup.string().required("Customer is required"),
  service: yup.string().required("Service is required"),
  date: yup.date().required("Date is required"),
  origin_code: yup.string().required("Origin is required"),
  destination_code: yup.string().required("Destination is required"),
  shipment_terms_code: yup.string().required("Shipment terms are required"),
  freight: yup.string().required("Freight is required"),
  routed: yup.string().required("Routed is required"),
  routed_by: yup.string().required("Routed by is required"),
  customer_service_name: yup
    .string()
    .required("Customer service name is required"),
  is_direct: yup.boolean(),
  is_coload: yup.boolean(),
  receipt_type_at_origin: yup.string(),
  delivery_type_at_destination: yup.string(),
  reference: yup.string(),

  // Ocean Schedule fields
  schedule_id: yup.string(),
  carrier_code: yup.string(),
  eta: yup.date().nullable(),
  etd: yup.date().nullable(),
  vessel_name: yup.string(),
  voyage_no: yup.string(),

  // Routing Details - All optional
  routingDetails: yup.array().of(
    yup.object({
      move_type: yup.string(),
      from_location_code: yup.string(),
      to_location_code: yup.string(),
      etd: yup.date().nullable(),
      eta: yup.date().nullable(),
      carrier_code: yup.string(),
      flight_no: yup.string().nullable(),
      status: yup.string(),
    }),
  ),

  // Party Details fields - All optional
  shipper_code: yup.string(),
  shipper_address_id: yup.number(),
  shipper_email: yup.string().email("Invalid email format"),
  consignee_code: yup.string(),
  consignee_address_id: yup.number(),
  consignee_email: yup.string().email("Invalid email format"),
  forwarder_code: yup.string(),
  forwarder_address_id: yup.number(),
  forwarder_email: yup.string().email("Invalid email format"),
  destination_agent_code: yup.string(),
  destination_agent_address_id: yup.number().nullable(),
  destination_agent_address: yup.string(),
  destination_agent_email: yup
    .string()
    .email("Invalid email format")
    .nullable()
    .notRequired(),
  billing_customer_code: yup.string(),
  billing_customer_address_id: yup.number(),
  billing_customer_address: yup.string(),
  notify1_customer_name: yup.string(),
  notify1_customer_address: yup.string(),
  notify1_customer_email: yup
    .string()
    .email("Invalid email format")
    .nullable()
    .notRequired(),
  notify2_customer_name: yup.string(),
  notify2_customer_address: yup.string(),
  notify2_customer_email: yup
    .string()
    .email("Invalid email format")
    .nullable()
    .notRequired(),
  cha_code: yup.string(),
  cha_address_id: yup.number(),
  cha_address: yup.string(),

  // Commodity Details - All optional
  is_hazardous: yup.boolean(),
  un_no: yup.string().when("is_hazardous", {
    is: true,
    then: (s) => s.required("UN No is required when hazardous"),
    otherwise: (s) => s.notRequired(),
  }),
  class_name: yup.string().when("is_hazardous", {
    is: true,
    then: (s) => s.required("Class is required when hazardous"),
    otherwise: (s) => s.notRequired(),
  }),
  pkg_group: yup.string().when("is_hazardous", {
    is: true,
    then: (s) => s.required("PKG Group is required when hazardous"),
    otherwise: (s) => s.notRequired(),
  }),
  commodity_description: yup.string(),
  marks_no: yup.string(),
  dimension_unit: yup.string(),
  dimensions: yup.array(),
  cargo_details: yup.array().of(
    yup.object({
      no_of_packages: yup.number().nullable(),
      package_type: yup.string().nullable(),
      gross_weight: yup.mixed().nullable(),
      volume_weight: yup.mixed().nullable(),
      chargeable_weight: yup.mixed().nullable(),
      volume: yup.mixed().nullable(),
      chargeable_volume: yup.mixed().nullable(),
      container_type_code: yup.string().nullable(),
      no_of_containers: yup.number().nullable(),
    }),
  ),

  // Pickup Details - All optional
  pickup_location: yup.string(),
  pickup_from_code: yup.string(),
  pickup_address_id: yup.string(),
  planned_pickup_date: yup.date(),
  actual_pickup_date: yup.date().nullable(),
  transporter_code: yup.string(),
  transporter_name: yup.string(),
  transporter_email: yup.string().email("Invalid email format"),

  // Delivery Details - All optional
  delivery_location: yup.string(),
  delivery_from_code: yup.string(),
  delivery_address_id: yup.string(),
  planned_delivery_date: yup.date(),
  actual_delivery_date: yup.date().nullable(),

  // Events, Documents, Trigger Updates - optional
  events: yup
    .array()
    .of(yup.object({ type: yup.string(), date: yup.string() })),
  document_ids: yup.array().of(yup.number()),
  trigger_updates: yup.array().of(
    yup.object({
      type: yup.string(),
      code: yup.string(),
      description: yup.string(),
    }),
  ),
});

// Data fetching functions
const fetchTermsOfShipment = async () => {
  const response = await getAPICall(`${URL.termsOfShipment}`, API_HEADER);
  return response;
};

const fetchContainerType = async () => {
  const response = await getAPICall(`${URL.containerType}`, API_HEADER);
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
    const response = (await postAPICall(
      URL.unitMasterFilter,
      { filters: { service_type: ["FCL", "LCL"] } },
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

const fetchTriggerMaster = async () => {
  const res = (await postAPICall(URL.triggerMaster, {}, API_HEADER)) as {
    data?: Array<{ code?: string }>;
  };
  const list = Array.isArray(res?.data) ? res.data : [];
  return list;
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

type QuotationCharge = {
  id: number;
  charge_id?: number | null;
  charge_name: string;
  pp_cc?: string | null;
  currency: string;
  roe: number;
  cost_currency?: string | null;
  cost_currency_country_code?: string | null;
  cost_roe?: number | string | null;
  no_of_units: number;
  unit: string;
  sell_per_unit: number;
  min_sell: number;
  cost_per_unit: number;
  min_cost: number | null;
  total_cost: number;
  total_sell: number;
};

type QuotationItem = {
  quotation_id: string;
  service?: string;
  service_type?: string;
  charges: QuotationCharge[];
  is_booked?: boolean;
  booking_id?: number | null;
  booking_message?: string | null;
  shipment_code?: string | null;
};

type QuotationsResponse = {
  status: boolean;
  message: string;
  data: QuotationItem[];
};

const fetchSalespersons = async (customerId: string = "") => {
  const payload = {
    customer_code: customerId,
  };
  const response = await postAPICall(URL.salespersons, payload, API_HEADER);
  return response;
};

type FilterGainedPayload =
  | {
      customer_code: string;
      origin_code: string;
      destination_code: string;
      service: string;
      service_type: string;
    }
  | { quotation_id: number };

const fetchQuotations = async (
  payload: FilterGainedPayload,
): Promise<QuotationsResponse> => {
  if ("quotation_id" in payload) {
    if (!payload.quotation_id) {
      return { status: false, message: "", data: [] };
    }
  } else {
    if (
      !payload.customer_code ||
      !payload.origin_code ||
      !payload.destination_code ||
      !payload.service ||
      !payload.service_type
    ) {
      return { status: false, message: "", data: [] };
    }
  }
  const response = (await postAPICall(
    URL.quotationFilterGained,
    payload,
    API_HEADER,
  )) as QuotationsResponse;
  return response;
};

// Helper function to get transport_mode based on move_type
const getTransportMode = (
  moveType: string | null | undefined,
): string | undefined => {
  if (!moveType) return undefined;
  const type = moveType.trim().toUpperCase();
  if (type === "AIR") return "AIR";
  if (type === "SEA") return "SEA";
  if (type === "ROAD" || type === "RAIL") return "LAND";
  return undefined;
};

const toYMD = (date: Date | null | undefined) => {
  if (!date) return "";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const parseApiDateToDate = (value?: string | null) => {
  if (!value) return null;
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  const base = match ? match[1] : null;
  // Prefer the YYYY-MM-DD base so JS date parsing behaves consistently.
  return base ? new Date(base) : new Date(str);
};

const extractApiYMD = (value?: string | null) => {
  if (!value) return "";
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : "";
};

const normalizeMoveType = (mode?: string | null) => {
  if (!mode) return "SEA";
  const m = String(mode).trim().toUpperCase();
  if (m === "SEA" || m === "AIR" || m === "ROAD" || m === "RAIL") return m;
  if (m === "VESSEL") return "SEA";
  return "SEA";
};

const DEFAULT_EMPTY_ROUTING_DETAIL_ROW: RoutingDetail = {
  move_type: "",
  from_location_code: "",
  to_location_code: "",
  from_location_name: "",
  to_location_name: "",
  carrier_code: "",
  carrier_name: "",
  etd: null,
  eta: null,
  flight_no: null,
  status: "Active",
};

const mapRoutingDetailsFromApi = (routingDetails: unknown): RoutingDetail[] => {
  const routes = Array.isArray(routingDetails) ? routingDetails : [];
  if (routes.length === 0) {
    return [{ ...DEFAULT_EMPTY_ROUTING_DETAIL_ROW }];
  }
  return routes.map((route: Record<string, unknown>) => ({
    id: route.id != null ? Number(route.id) : undefined,
    move_type: String(route.move_type || ""),
    from_location_code: String(route.from_location_code || ""),
    to_location_code: String(route.to_location_code || ""),
    from_location_name: String(route.from_location_name || ""),
    to_location_name: String(route.to_location_name || ""),
    carrier_code: String(route.carrier_code || ""),
    carrier_name: String(route.carrier_name || ""),
    etd: route.etd ? new Date(String(route.etd)) : null,
    eta: route.eta ? new Date(String(route.eta)) : null,
    flight_no: route.flight_no ? String(route.flight_no) : null,
    status: String(route.status || ""),
  }));
};

const OceanExportBookingStepper: React.FC<ExportShipmentStepperProps> = ({
  onStepChange,
  onComplete,
  initialData,
  isEditMode = false,
  jobData,
  active: externalActive,
  setActive: externalSetActive,
  onQuotationAlreadyBooked,
  onEditFormPopulated,
}) => {
  const [internalActive, setInternalActive] = useState(0);

  // Use external active/setActive if provided, otherwise use internal state
  const active = externalActive !== undefined ? externalActive : internalActive;
  const setActive = externalSetActive || setInternalActive;
  const isServiceReadOnly =
    isEditMode &&
    String(jobData?.status ?? "").toUpperCase() === "GENERATED";

  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCarrierIntegrating, setIsCarrierIntegrating] = useState(false);
  const maerskSaveReminderShownRef = useRef(false);
  const [charges, setCharges] = useState([
    {
      id: undefined as number | undefined,
      charge_id: "",
      charge_name: "",
      pp_cc: "Prepaid",
      ...getDefaultBookingChargeCurrencyFields(
        useAuthStore.getState().user?.branches,
      ),
      unit: "",
      no_of_units: "",
      sell_per_unit: "",
      min_sell: "",
      cost_per_unit: "",
      total_cost: "",
      total_sell: "",
    },
  ]);
  const [quotationId, setQuotationId] = useState("");

  // Ocean schedule lookup (vessel-saved) - options + cached response
  const [scheduleOptions, setScheduleOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const scheduleItemsRef = useRef<VesselSavedScheduleItem[]>([]);
  const [isFetchingSchedules, setIsFetchingSchedules] = useState(false);
  const scheduleRequestKeyRef = useRef<string>("");

  // Query-ready fields: we only fetch after user has selected all three.
  const [scheduleQueryOriginCode, setScheduleQueryOriginCode] =
    useState<string>("");
  const [scheduleQueryDestinationCode, setScheduleQueryDestinationCode] =
    useState<string>("");
  const [scheduleQueryEtdFrom, setScheduleQueryEtdFrom] = useState<string>("");

  // Edit-flow behavior:
  // - First fetch after mounting should NOT overwrite the already-saved schedule/routings values.
  // - Any subsequent fetch triggered by user-changing origin/destination/date should overwrite (or clear if API returns empty).
  const isInitialScheduleFetchRef = useRef<boolean>(true);
  const initialScheduleQueryRef = useRef<{
    originCode: string;
    destinationCode: string;
    etdFrom: string;
  } | null>(null);

  // Memoized props to prevent unnecessary extra API calls in SearchableSelect.
  const seaTransportParams = useMemo(() => ({ transport_mode: "SEA" }), []);
  const customerSearchFields = useMemo(
    () => ["customer_code", "customer_name"],
    [],
  );
  const customerDisplayFormat = useCallback(
    (item: Record<string, unknown>) => ({
      value: String(item.customer_code),
      label: String(item.customer_name),
    }),
    [],
  );
  const portDisplayFormat = useCallback(
    (item: Record<string, unknown>) => ({
      value: String(item.port_code),
      label: `${String(item.port_name)} (${String(item.port_code)})`,
    }),
    [],
  );

  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [triggerModalOpen, setTriggerModalOpen] = useState(false);
  const [bolPreviewOpen, setBolPreviewOpen] = useState(false);
  const [bolPdfBlob, setBolPdfBlob] = useState<string | null>(null);
  const [bolPreviewRowData, setBolPreviewRowData] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [bolPreviewHasUnsavedChanges, setBolPreviewHasUnsavedChanges] =
    useState(false);
  const [bolPreviewLabel, setBolPreviewLabel] = useState("HBL");
  const [warehouseReceiptPreviewOpen, setWarehouseReceiptPreviewOpen] =
    useState(false);
  const [warehouseReceiptPdfBlob, setWarehouseReceiptPdfBlob] = useState<
    string | null
  >(null);
  const [sendEmailOpened, { open: openSendEmail, close: closeSendEmail }] =
    useDisclosure(false);
  const [activePdfBlob, setActivePdfBlob] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState("");
  const [activeDocumentLabel, setActiveDocumentLabel] = useState("");

  // State for display values
  const [shipperDisplayName, setShipperDisplayName] = useState<string | null>(
    null,
  );
  const [pickupFromDisplayName, setPickupFromDisplayName] = useState<
    string | null
  >(null);
  const [deliveryFromDisplayName, setDeliveryFromDisplayName] = useState<
    string | null
  >(null);
  const [forwarderDisplayName, setForwarderDisplayName] = useState<
    string | null
  >(null);
  const [destinationAgentDisplayName, setDestinationAgentDisplayName] =
    useState<string | null>(null);
  const [billingCustomerDisplayName, setBillingCustomerDisplayName] = useState<
    string | null
  >(null);
  const [notifyCustomerDisplayName, setNotifyCustomerDisplayName] = useState<
    string | null
  >(null);
  const [notify2CustomerDisplayName, setNotify2CustomerDisplayName] = useState<
    string | null
  >(null);
  const [chaDisplayName, setChaDisplayName] = useState<string | null>(null);
  const [pickupAddressDisplayName, setPickupAddressDisplayName] = useState<
    string | null
  >(null);
  const [deliveryAddressDisplayName, setDeliveryAddressDisplayName] = useState<
    string | null
  >(null);

  // State for address options
  const [agentAddressOptions, setAgentAddressOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [shipperAddressOptions, setShipperAddressOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [shipperSelection, setShipperSelection] =
    useState<CustomerSelectionState>(INITIAL_CUSTOMER_SELECTION);
  const [forwarderAddressOptions, setForwarderAddressOptions] = useState<
    Array<{ value: string; label: string; email?: string }>
  >([]);
  const [chaAddressOptions, setChaAddressOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [billingCustomerAddressOptions, setBillingCustomerAddressOptions] =
    useState<Array<{ value: string; label: string }>>([]);
  const [notifyCustomerAddressOptions, setNotifyCustomerAddressOptions] =
    useState<Array<{ value: string; label: string; email?: string }>>([]);
  const [notify2CustomerAddressOptions, setNotify2CustomerAddressOptions] =
    useState<Array<{ value: string; label: string; email?: string }>>([]);
  const [notifyCustomerAddressSearch, setNotifyCustomerAddressSearch] =
    useState("");
  const [notifyCustomerAddressCustom, setNotifyCustomerAddressCustom] =
    useState(false);
  const [notify2CustomerAddressSearch, setNotify2CustomerAddressSearch] =
    useState("");
  const [notify2CustomerAddressCustom, setNotify2CustomerAddressCustom] =
    useState(false);

  // Notify Customer 1 (shipment-party) - same pattern as Consignee
  const [notifyCustomerSearch, setNotifyCustomerSearch] = useState("");
  const [notifyCustomerOptions, setNotifyCustomerOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [notifyCustomerHasResults, setNotifyCustomerHasResults] = useState<
    boolean | null
  >(null);
  const [notifyCustomerIsSearching, setNotifyCustomerIsSearching] =
    useState(false);
  const [notifyCustomerSelectedId, setNotifyCustomerSelectedId] = useState("");
  const notifyCustomerDataRef = useRef<Record<string, Record<string, unknown>>>(
    {},
  );

  // Notify Customer 2 (shipment-party) - same pattern as Consignee
  const [notify2CustomerSearch, setNotify2CustomerSearch] = useState("");
  const [notify2CustomerOptions, setNotify2CustomerOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [notify2CustomerHasResults, setNotify2CustomerHasResults] = useState<
    boolean | null
  >(null);
  const [notify2CustomerIsSearching, setNotify2CustomerIsSearching] =
    useState(false);
  const [notify2CustomerSelectedId, setNotify2CustomerSelectedId] =
    useState("");
  const notify2CustomerDataRef = useRef<
    Record<string, Record<string, unknown>>
  >({});

  // Consignee (shipment-party) - same pattern as Air Export
  const [consigneeSearch, setConsigneeSearch] = useState("");
  const [consigneeOptions, setConsigneeOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [consigneeHasResults, setConsigneeHasResults] = useState<
    boolean | null
  >(null);
  const [consigneeIsSearching, setConsigneeIsSearching] = useState(false);
  const consigneeDataRef = useRef<Record<string, Record<string, unknown>>>({});
  const [consigneeAddressOptions, setConsigneeAddressOptions] = useState<
    Array<{ value: string; label: string; email?: string }>
  >([]);
  const [consigneeAddressSearch, setConsigneeAddressSearch] = useState("");
  const [consigneeAddressCustom, setConsigneeAddressCustom] = useState(false);

  const consigneeSelectRef = useRef<HTMLInputElement | null>(null);
  const consigneeTextRef = useRef<HTMLInputElement | null>(null);
  const notify1SelectRef = useRef<HTMLInputElement | null>(null);
  const notify1TextRef = useRef<HTMLInputElement | null>(null);
  const notify2SelectRef = useRef<HTMLInputElement | null>(null);
  const notify2TextRef = useRef<HTMLInputElement | null>(null);
  const forwarderEmailRef = useRef<HTMLInputElement | null>(null);

  const consigneeUseTextInput =
    consigneeHasResults === false && consigneeSearch.trim().length >= 2;
  const notify1UseTextInput =
    notifyCustomerHasResults === false &&
    notifyCustomerSearch.trim().length >= 2;
  const notify2UseTextInput =
    notify2CustomerHasResults === false &&
    notify2CustomerSearch.trim().length >= 2;

  const focusSoon = (el: HTMLInputElement | null) => {
    if (!el) return;
    setTimeout(() => el.focus(), 0);
  };

  useEffect(() => {
    focusSoon(
      consigneeUseTextInput
        ? consigneeTextRef.current
        : consigneeSelectRef.current,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consigneeUseTextInput]);

  useEffect(() => {
    focusSoon(
      notify1UseTextInput ? notify1TextRef.current : notify1SelectRef.current,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notify1UseTextInput]);

  useEffect(() => {
    focusSoon(
      notify2UseTextInput ? notify2TextRef.current : notify2SelectRef.current,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notify2UseTextInput]);

  const defaultCurrency = (() => {
    const userData = localStorage.getItem("user");
    if (!userData) return "";

    const parsed = JSON.parse(userData);

    return (
      parsed?.branches?.find((b: any) => b.is_default)?.currency
        ?.currency_code || ""
    );
  })();

  // Data fetching queries
  const { data: termsOfShipment = [] } = useQuery({
    queryKey: ["tosData"],
    queryFn: fetchTermsOfShipment,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });

  const { data: rawContainerData = [] } = useQuery({
    queryKey: ["containerType"],
    queryFn: fetchContainerType,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });

  // Currency master query
  const { data: currencyData = [] } = useQuery({
    queryKey: ["currencyMaster"],
    queryFn: fetchCurrencyMaster,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });

  const { data: eventMasterData = [] } = useQuery({
    queryKey: ["eventMaster"],
    queryFn: fetchEventMaster,
    staleTime: 5 * 60 * 1000,
  });

  const { data: triggerMasterData = [] } = useQuery({
    queryKey: ["triggerMaster"],
    queryFn: fetchTriggerMaster,
    staleTime: 5 * 60 * 1000,
  });

  // Get user data from auth store
  const user = useAuthStore((state) => state.user);
  const isVietnamBranch = useMemo(() => isVietnamBranchFromUser(user), [user]);
  bindMoneyWholeNumberMode(isVietnamBranch);
  const currencyAmountDecimalScale = getAmountDecimalScale(false);
  const localAmountDecimalScale = getAmountDecimalScale(isVietnamBranch);

  // Type for terms of shipment data
  type TermsOfShipmentData = {
    tos_code: string;
    tos_name: string;
    freight?: string;
  };

  // Memoized shipment options
  const shipmentOptions = useMemo(() => {
    if (!Array.isArray(termsOfShipment) || !termsOfShipment.length) return [];
    return termsOfShipment.map((item: TermsOfShipmentData) => ({
      value: item.tos_code ? String(item.tos_code) : "",
      label: `${item.tos_name} (${item.tos_code})`,
    }));
  }, [termsOfShipment]);

  // Memoized container type options
  const containerTypeOptions = useMemo(() => {
    if (!Array.isArray(rawContainerData) || !rawContainerData.length) return [];
    return rawContainerData.map((item: Record<string, unknown>) => ({
      value: item.container_code ? String(item.container_code) : "",
      label: String(item.container_name || ""),
    }));
  }, [rawContainerData]);

  // Memoized currency options
  const currencyOptions = useMemo(() => {
    if (!Array.isArray(currencyData)) return [];
    return currencyData.map((item: { code?: string }) => ({
      value: String(item.code || ""),
      label: item.code || "",
    }));
  }, [currencyData]);

  const eventTypeOptions = useMemo(() => {
    const list = eventMasterData as Array<{ name?: string }>;
    if (!list?.length) return [];
    return list.map((item) => {
      const name = String(item.name ?? "");
      return {
        value: name,
        label: name,
      };
    });
  }, [eventMasterData]);

  // Trigger type has no master data – static options
  const triggerTypeOptions = useMemo(
    () => [
      { value: "Customer", label: "Customer" },
      { value: "Agent", label: "Agent" },
    ],
    [],
  );

  const triggerCodeOptions = useMemo(() => {
    const list = triggerMasterData as Array<{ name?: string }>;
    if (!list?.length) return [];
    const names = new Set<string>();
    const options: Array<{ value: string; label: string }> = [];
    list.forEach((item) => {
      const rawName = item.name;
      if (rawName == null || !String(rawName).trim()) return;
      const name = String(rawName);
      if (names.has(name)) return;
      names.add(name);
      options.push({ value: name, label: name });
    });
    return options;
  }, [triggerMasterData]);

  const updateCharge = (
    index: number,
    field: string,
    value: string | number,
  ) => {
    setCharges((prev) =>
      prev.map((charge, i) => {
        if (i === index) {
          const updatedCharge = { ...charge, [field]: value };

          if (field === "unit") {
            return applyBookingChargeUnitChange(
              updatedCharge,
              String(value),
              form.values.service,
              form.values.cargo_details,
              unitOptions,
            );
          }

          // Calculate total_sell when relevant fields change (row-level)
          // Formula: sell_per_unit * roe * no_of_units
          if (
            field === "no_of_units" ||
            field === "unit" ||
            field === "sell_per_unit" ||
            field === "roe"
          ) {
            const noOfUnits = parseFloat(updatedCharge.no_of_units) || 0;
            const sellPerUnit = parseFloat(updatedCharge.sell_per_unit) || 0;
            const roe = parseFloat(updatedCharge.roe) || 1;

            updatedCharge.total_sell = formatMoneyAmountBound(
              sellPerUnit * roe * noOfUnits,
            );
          }

          // Calculate total_cost when relevant fields change
          // Formula: cost_per_unit * roe * no_of_units
          if (
            field === "no_of_units" ||
            field === "unit" ||
            field === "cost_per_unit" ||
            field === "cost_roe"
          ) {
            const noOfUnits = parseFloat(updatedCharge.no_of_units) || 0;
            const costPerUnit = parseFloat(updatedCharge.cost_per_unit) || 0;
            const costRoe =
              parseFloat(String(updatedCharge.cost_roe)) ||
              1;

            updatedCharge.total_cost = formatMoneyAmountBound(
              costPerUnit * costRoe * noOfUnits,
            );
          }

          return updatedCharge;
        }
        return charge;
      }),
    );
  };

  const addNewCharge = () => {
    const newCharge = {
      id: undefined as number | undefined,
      charge_id: "",
      charge_name: "",
      pp_cc: "Prepaid",
      ...getDefaultBookingChargeCurrencyFields(
        useAuthStore.getState().user?.branches,
      ),
      unit: "",
      no_of_units: "",
      sell_per_unit: "",
      min_sell: "",
      cost_per_unit: "",
      total_cost: "",
      total_sell: "",
    };
    setCharges((prev) => [...prev, newCharge]);
  };

  const removeCharge = (index: number) => {
    setCharges((prev) =>
      prev.length > 1 ? prev.filter((_, i) => i !== index) : prev,
    );
  };

  const bookingRoe = useBookingChargesRoe(charges, setCharges);
  const { validateChargesRoe } = bookingRoe;

  // Function to map initial data to form values
  const mapInitialDataToFormValues = (
    data: Record<string, unknown>,
  ): Partial<FormValues> => {
    if (!data) return {};

    return {
      // Export Shipment fields
      // Check for both _read and regular versions to handle API response format
      customer_code: String(
        data.customer_code_read || data.customer_code || "",
      ),
      customer_name: String(data.customer_name || ""),
      service: String(data.service || ""),
      date: data.date ? new Date(String(data.date)) : new Date(),
      origin_code: String(data.origin_code_read || data.origin_code || ""),
      origin_name: String(data.origin_name || ""),
      destination_code: String(
        data.destination_code_read || data.destination_code || "",
      ),
      destination_name: String(data.destination_name || ""),
      shipment_terms_code: String(
        data.shipment_terms_code_read || data.shipment_terms_code || "",
      ),
      shipment_terms_name: String(data.shipment_terms_name || ""),
      freight:
        normalizeShipmentTermsFreight(data.freight) ||
        String(data.freight || ""),
      routed: String(data.routed || ""),
      routed_by: String(data.routed_by || ""),
      customer_service_name: String(data.customer_service_name || ""),
      is_direct: Boolean(data.is_direct),
      is_coload: Boolean(data.is_coload),
      receipt_type_at_origin: String(data.receipt_type_at_origin || ""),
      delivery_type_at_destination: String(
        data.delivery_type_at_destination || "",
      ),
      reference: String(data.reference || ""),

      // Ocean Schedule fields
      schedule_id: String(data.schedule_id || ""),
      carrier_code: String(data.carrier_code || ""),
      carrier_name: String(data.carrier_name || ""),
      eta: data.eta ? new Date(String(data.eta)) : null,
      etd: data.etd ? new Date(String(data.etd)) : null,
      vessel_name: String(data.vessel_name || ""),
      voyage_no: String(data.voyage_no || ""),

      // Routing Details - map from routing_details array
      routingDetails: mapRoutingDetailsFromApi(data.routing_details),

      // Party Details fields - map from the provided data structure
      // Check for both _read and regular versions to handle API response format
      shipper_code: String(data.shipper_code_read || data.shipper_code || ""),
      shipper_name: String(data.shipper_name || ""),
      shipper_address: String(
        data.shipper_address || data.shipper_address_text || "",
      ),
      shipper_address_id: Number(data.shipper_address_id) || 0,
      shipper_email: String(data.shipper_email || ""),
      consignee_code: String(
        data.consignee_code_read || data.consignee_code || "",
      ),
      consignee_name: String(data.consignee_name || ""),
      consignee_address: String(
        data.consignee_address || data.consignee_address_text || "",
      ),
      consignee_address_id: Number(data.consignee_address_id) || 0,
      consignee_email: String(data.consignee_email || ""),
      forwarder_code: String(
        data.forwarder_code_read || data.forwarder_code || "",
      ),
      forwarder_address_id: Number(data.forwarder_address_id) || 0,
      forwarder_address: String(data.forwarder_address || ""),
      forwarder_email: String(data.forwarder_email || ""),
      destination_agent_code: String(
        data.destination_agent_code_read || data.destination_agent_code || "",
      ),
      destination_agent_address_id:
        Number(data.destination_agent_address_id) || 0,
      destination_agent_address: String(data.destination_agent_address || ""),
      destination_agent_email: String(data.destination_agent_email || ""),
      billing_customer_code: String(
        data.billing_customer_code_read || data.billing_customer_code || "",
      ),
      billing_customer_address_id:
        Number(data.billing_customer_address_id) || 0,
      billing_customer_address: String(data.billing_customer_address || ""),
      notify1_customer_name: String(
        data.notify1_customer_name ?? data.notify_customer_name ?? "",
      ),
      notify1_customer_address: String(
        data.notify1_customer_address ?? data.notify_customer_address ?? "",
      ),
      notify1_customer_email: String(
        data.notify1_customer_email ?? data.notify_customer_email ?? "",
      ),
      notify2_customer_name: String(data.notify2_customer_name ?? ""),
      notify2_customer_address: String(data.notify2_customer_address ?? ""),
      notify2_customer_email: String(data.notify2_customer_email ?? ""),
      cha_code: String(data.cha_code_read || data.cha_code || ""),
      cha_address_id: Number(data.cha_address_id) || 0,
      cha_address: String(data.cha_address || ""),

      // Commodity Details
      is_hazardous: coerceHazardousFlag(
        data.is_hazardous ?? data.hazardous_cargo,
      ),
      un_no: String(data.un_no || ""),
      class_name: String(data.class_name || data.class || ""),
      pkg_group: String(data.pkg_group || ""),
      commodity_description: String(data.commodity_description || ""),
      marks_no: String(data.marks_no || ""),
      dimension_unit:
        Array.isArray(data.dimensions) &&
        (data.dimensions as unknown[]).length > 0
          ? String(data.dimension_unit || "Centimeter")
          : Array.isArray(data.dimension_data) &&
              (data.dimension_data as unknown[]).length > 0
            ? getDimensionUnitFromData(data.dimension_data as unknown[])
            : String(data.dimension_unit || "Centimeter"),
      dimensions:
        Array.isArray(data.dimensions) &&
        (data.dimensions as unknown[]).length > 0
          ? (data.dimensions as DimensionRow[])
          : Array.isArray(data.dimension_data) &&
              (data.dimension_data as unknown[]).length > 0
            ? mapDimensionDataToFormRows(data.dimension_data as unknown[])
            : [],
      cargo_details: data.cargo_details
        ? (data.cargo_details as Array<Record<string, unknown>>).map(
            (cargo: Record<string, unknown>) => ({
              id: cargo.id != null ? Number(cargo.id) : undefined,
              no_of_packages: cargo.no_of_packages
                ? Number(cargo.no_of_packages)
                : undefined,
              package_type: pickPackageTypeCodeFromCargo(cargo),
              gross_weight: importHouseCargoWeightFromApi(cargo.gross_weight),
              volume_weight: importHouseCargoWeightFromApi(cargo.volume_weight),
              chargeable_weight: importHouseCargoWeightFromApi(
                cargo.chargeable_weight,
              ),
              volume: importHouseCargoWeightFromApi(cargo.volume),
              chargeable_volume: importHouseCargoWeightFromApi(
                cargo.chargeable_volume,
              ),
              container_type_code: cargo.container_type_code
                ? String(cargo.container_type_code)
                : undefined,
              no_of_containers: cargo.no_of_containers
                ? Number(cargo.no_of_containers)
                : undefined,
            }),
          )
        : [
            {
              no_of_packages: undefined,
              package_type: "",
              gross_weight: undefined,
              volume_weight: undefined,
              chargeable_weight: undefined,
              volume: undefined,
              chargeable_volume: undefined,
              container_type_code: undefined,
              no_of_containers: undefined,
            },
          ],

      // Pickup Details
      pickup_location: String(data.pickup_location || ""),
      pickup_from_code: String(data.pickup_from_code || ""),
      pickup_address_id: String(data.pickup_address_id || ""),
      planned_pickup_date: data.planned_pickup_date
        ? new Date(String(data.planned_pickup_date))
        : new Date(),
      actual_pickup_date: data.actual_pickup_date
        ? new Date(String(data.actual_pickup_date))
        : null,
      transporter_code: String(data.transporter_code || ""),
      transporter_name: String(data.transporter_name || ""),
      transporter_email: String(data.transporter_email || ""),

      // Delivery Details
      delivery_location: String(data.delivery_location || ""),
      delivery_from_code: String(data.delivery_from_code || ""),
      delivery_address_id: String(data.delivery_address_id || ""),
      planned_delivery_date: data.planned_delivery_date
        ? new Date(String(data.planned_delivery_date))
        : new Date(),
      actual_delivery_date: data.actual_delivery_date
        ? new Date(String(data.actual_delivery_date))
        : null,

      // Events, Documents, Trigger Updates
      events: Array.isArray(data.events)
        ? (data.events as Array<{ type?: string; date?: string }>).map((e) => ({
            type: String(e.type ?? ""),
            date: String(e.date ?? ""),
          }))
        : [],
      document_ids: parseJobDocumentsFromApi(data as Record<string, unknown>)
        .document_ids,
      document_display_list: parseJobDocumentsFromApi(
        data as Record<string, unknown>,
      ).document_display_list,
      trigger_updates: Array.isArray(data.trigger_updates)
        ? (
            data.trigger_updates as Array<{
              id?: number;
              type?: string;
              code?: string;
              description?: string;
            }>
          ).map((t) => ({
            id: t.id != null ? Number(t.id) : undefined,
            type: String(t.type ?? ""),
            code: String(t.code ?? ""),
            description: String(t.description ?? ""),
          }))
        : [],
      document_modal_rows: parseJobDocumentsFromApi(
        data as Record<string, unknown>,
      ).document_modal_rows,
      trigger_modal_rows: Array.isArray(data.trigger_updates)
        ? (
            data.trigger_updates as Array<{
              id?: number;
              type?: string;
              code?: string;
              description?: string;
            }>
          ).map((t) => ({
            id: t.id != null ? Number(t.id) : undefined,
            type: t.type ? String(t.type) : null,
            code: t.code ? String(t.code) : null,
            description: String(t.description ?? ""),
          }))
        : [{ id: undefined, type: null, code: null, description: "" }],
    };
  };

  const form = useForm<FormValues>({
    validate: yupResolver(validationSchema) as unknown as (
      values: FormValues,
    ) => Record<string, string>,
    initialValues: {
      // Export Shipment fields
      customer_code: "",
      customer_name: "",
      service: "FCL",
      date: new Date(),
      origin_code: "",
      origin_name: "",
      destination_code: "",
      destination_name: "",
      shipment_terms_code: "",
      shipment_terms_name: "",
      freight: "",
      routed: "Self",
      routed_by: "",
      customer_service_name: "",
      is_direct: false,
      is_coload: false,
      receipt_type_at_origin: "",
      delivery_type_at_destination: "",
      reference: "",

      // Ocean Schedule fields
      schedule_id: "",
      carrier_code: "",
      carrier_name: "",
      eta: null,
      etd: null,
      vessel_name: "",
      voyage_no: "",

      // Routing Details - start with one empty row
      routingDetails: [
        {
          move_type: "",
          from_location_code: "",
          to_location_code: "",
          from_location_name: "",
          to_location_name: "",
          carrier_code: "",
          carrier_name: "",
          etd: null,
          eta: null,
          flight_no: null,
          status: "",
        },
      ],

      // Party Details fields
      shipper_code: "",
      shipper_name: "",
      shipper_address: "",
      shipper_address_id: 0,
      shipper_email: "",
      consignee_code: "",
      consignee_name: "",
      consignee_address: "",
      consignee_address_id: 0,
      consignee_email: "",
      forwarder_code: "",
      forwarder_address_id: 0,
      forwarder_address: "",
      forwarder_email: "",
      destination_agent_code: "",
      destination_agent_address_id: 0,
      destination_agent_address: "",
      destination_agent_email: "",
      billing_customer_code: "",
      billing_customer_address_id: 0,
      billing_customer_address: "",
      notify1_customer_name: "",
      notify1_customer_address: "",
      notify1_customer_email: "",
      notify2_customer_name: "",
      notify2_customer_address: "",
      notify2_customer_email: "",
      cha_code: "",
      cha_address_id: 0,
      cha_address: "",

      // Commodity Details
      is_hazardous: false,
      un_no: "",
      class_name: "",
      pkg_group: "",
      commodity_description: "",
      marks_no: "",
      dimension_unit: "Centimeter",
      dimensions: [],
      cargo_details: [
        {
          no_of_packages: undefined,
          package_type: "",
          gross_weight: undefined,
          volume_weight: undefined,
          chargeable_weight: undefined,
          volume: undefined,
          chargeable_volume: undefined,
          container_type_code: undefined,
          no_of_containers: undefined,
        },
      ],

      // Pickup Details
      pickup_location: "",
      pickup_from_code: "",
      pickup_address_id: "",
      planned_pickup_date: new Date(),
      actual_pickup_date: null,
      transporter_code: "",
      transporter_name: "",
      transporter_email: "",

      // Delivery Details
      delivery_location: "",
      delivery_from_code: "",
      delivery_address_id: "",
      planned_delivery_date: new Date(),
      actual_delivery_date: null,

      // Events, Documents, Trigger Updates
      events: [],
      document_ids: [],
      document_display_list: [],
      trigger_updates: [],
      event_modal_rows: [{ eventType: null, eventDate: null }],
      document_modal_rows: [
        {
          id: undefined,
          documentName: "",
          doc_code: "",
          file: null,
          userFileName: "",
        },
      ],
      trigger_modal_rows: [{ type: null, code: null, description: "" }],

      // Merge with initial data when provided (edit mode or create-from-quotation)
      ...(initialData ? mapInitialDataToFormValues(initialData) : {}),
    },
  });

  const bookingDocuments = useBookingPageDocuments((state) => {
    form.setFieldValue("document_ids", state.document_ids);
    form.setFieldValue("document_display_list", state.document_display_list);
  });

  const isForwarderSelected = () =>
    hasForwarderParty({
      forwarderCode: form.values.forwarder_code,
      forwarderName:
        forwarderDisplayName ||
        (form.values as { forwarder_name?: string }).forwarder_name,
    });

  const clearFreeTextShipper = () => {
    setShipperSelection(INITIAL_CUSTOMER_SELECTION);
    setShipperDisplayName(null);
    form.setFieldValue("shipper_code", "");
    form.setFieldValue("shipper_name", "");
    setShipperAddressOptions([]);
    form.setFieldValue("shipper_address", "");
    form.setFieldValue("shipper_address_id", 0);
    form.setFieldValue("shipper_email", "");
  };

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
      setShipperDisplayName(null);
      form.setFieldValue("shipper_code", "");
      form.setFieldValue("shipper_name", "");
      setShipperAddressOptions([]);
      form.setFieldValue("shipper_address_id", 0);
      form.setFieldValue("shipper_address", "");
      form.setFieldValue("shipper_email", "");
      return;
    }

    if (selectionType === "master") {
      form.setFieldValue("shipper_code", value || "");
      setShipperDisplayName(name || null);
      form.setFieldValue("shipper_name", name);

      if (
        originalData &&
        (originalData as Record<string, unknown>).addresses_data
      ) {
        const addressesData = (originalData as Record<string, unknown>)
          .addresses_data as Array<{
          id: number;
          address: string;
          email?: string;
          address_type?: string;
        }>;
        const addressOptions = addressesData.map((addr) => ({
          value: addr.address,
          label: addr.address,
          email: addr.email || "",
          id: addr.id,
        }));
        setShipperAddressOptions(addressOptions);

        const primary = addressesData?.find(
          (a) => String(a.address_type || "").toUpperCase() === "PRIMARY",
        );
        if (primary) {
          form.setFieldValue("shipper_address_id", primary.id);
          form.setFieldValue("shipper_address", primary.address ?? "");
          form.setFieldValue("shipper_email", primary.email ?? "");
        } else {
          form.setFieldValue("shipper_address_id", 0);
          form.setFieldValue("shipper_address", "");
          form.setFieldValue("shipper_email", "");
        }
      }
      return;
    }

    // freeText / temp — only valid with a forwarder
    if (!isForwarderSelected()) {
      clearFreeTextShipper();
      return;
    }

    // Keep shipper_code empty for freeText so address stays manually editable.
    // For temp, store temp_code on shipper_code for job/booking identity.
    form.setFieldValue(
      "shipper_code",
      selectionType === "temp" ? tempCode || value || "" : "",
    );
    setShipperDisplayName(name || null);
    form.setFieldValue("shipper_name", name);
    setShipperAddressOptions([]);
    form.setFieldValue("shipper_address_id", 0);

    if (selectionType === "temp" && originalData) {
      const addr = String(originalData.address || "").trim();
      const email = String(originalData.email || "").trim();
      if (addr) form.setFieldValue("shipper_address", addr);
      else form.setFieldValue("shipper_address", "");
      if (email) form.setFieldValue("shipper_email", email);
      else form.setFieldValue("shipper_email", "");
    } else if (selectionType === "freeText") {
      // Preserve address/email if user is still typing the name; clear only when empty name
      if (!name.trim()) {
        form.setFieldValue("shipper_address", "");
        form.setFieldValue("shipper_email", "");
      }
    }
  };

  useEffect(() => {
    if (!initialData) return;
    bookingDocuments.initFromJobData(initialData as Record<string, unknown>);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync documents once from initial booking data
  }, []);

  const { data: unitDataRaw = [] } = useQuery({
    queryKey: ["unitMaster"],
    queryFn: fetchUnitMaster,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });

  const unitOptions = useMemo(
    () => buildBookingUnitOptions(unitDataRaw),
    [unitDataRaw],
  );

  useEffect(() => {
    if (!unitOptions.length) return;
    setCharges(
      (prev) =>
        mapBookingChargesWithUnits(
          prev,
          form.values.service,
          form.values.cargo_details,
          unitOptions,
        ) ?? prev,
    );
  }, [unitOptions, form.values.service, form.values.cargo_details]);

  // Debug: Log the final form values
  console.log("Final form initialValues:", form.values);
  console.log(
    "Mapped initial data:",
    isEditMode && initialData
      ? mapInitialDataToFormValues(initialData)
      : "Not in edit mode",
  );

  const emptyRoutingDetailRow = useMemo<RoutingDetail>(
    () => ({ ...DEFAULT_EMPTY_ROUTING_DETAIL_ROW }),
    [],
  );

  const applyScheduleSelection = useCallback(
    (selectedScheduleId: string) => {
      const items = scheduleItemsRef.current;
      const selected = items.find(
        (i) => String(i.schedule_id) === String(selectedScheduleId),
      );
      if (!selected) return;

      const s = selected.schedule;

      form.setFieldValue("schedule_id", String(selected.schedule_id || ""));
      form.setFieldValue("carrier_code", s.carrier_code || "");
      form.setFieldValue("carrier_name", s.carrier_name || "");
      form.setFieldValue("vessel_name", s.vessel_name || "");
      form.setFieldValue("voyage_no", s.voyage_no || "");
      form.setFieldValue("etd", parseApiDateToDate(s.etd));
      form.setFieldValue("eta", parseApiDateToDate(s.eta));

      const apiRoutings = Array.isArray(selected.routings)
        ? selected.routings
        : [];

      const mappedRoutingDetails =
        apiRoutings.length > 0
          ? apiRoutings.map((r) => ({
              move_type: normalizeMoveType(r.mode),
              from_location_code: r.origin_code || "",
              to_location_code: r.destination_code || "",
              from_location_name: r.origin_name || "",
              to_location_name: r.destination_name || "",
              etd: parseApiDateToDate(r.etd),
              eta: parseApiDateToDate(r.eta),
              carrier_code: r.carrier_code || "",
              carrier_name: r.carrier_name || "",
              flight_no: null,
              status: "Active",
            }))
          : [emptyRoutingDetailRow];

      form.setFieldValue("routingDetails", mappedRoutingDetails);
    },
    [form, emptyRoutingDetailRow],
  );

  // Initialize schedule query values on mount so the schedules endpoint can run
  // immediately when origin/destination are already present.
  useEffect(() => {
    setScheduleQueryOriginCode(form.values.origin_code || "");
    setScheduleQueryDestinationCode(form.values.destination_code || "");
    const etdFrom = toYMD(form.values.date || null);
    setScheduleQueryEtdFrom(etdFrom);
    initialScheduleQueryRef.current = {
      originCode: form.values.origin_code || "",
      destinationCode: form.values.destination_code || "",
      etdFrom,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch vessel schedules only when all query fields are explicitly selected.
  useEffect(() => {
    const originCode = scheduleQueryOriginCode;
    const destinationCode = scheduleQueryDestinationCode;
    const etdFrom = scheduleQueryEtdFrom;

    if (!originCode || !destinationCode || !etdFrom) {
      scheduleRequestKeyRef.current = "";
      scheduleItemsRef.current = [];
      setScheduleOptions([]);
      if (!isEditMode) {
        form.setFieldValue("schedule_id", "");
        if (form.values.routingDetails.length === 0) {
          form.setFieldValue("routingDetails", [emptyRoutingDetailRow]);
        }
      }
      return;
    }

    const requestKey = `${originCode}|${destinationCode}|${etdFrom}`;
    if (scheduleRequestKeyRef.current === requestKey) return;
    scheduleRequestKeyRef.current = requestKey;

    const existingScheduleId = form.values.schedule_id;

    const preserveSaved =
      isEditMode &&
      isInitialScheduleFetchRef.current &&
      initialScheduleQueryRef.current != null &&
      initialScheduleQueryRef.current.originCode === originCode &&
      initialScheduleQueryRef.current.destinationCode === destinationCode &&
      initialScheduleQueryRef.current.etdFrom === etdFrom;

    (async () => {
      setIsFetchingSchedules(true);
      scheduleItemsRef.current = [];
      setScheduleOptions([]);

      // In edit mode, keep the saved schedule/routings values visible.
      if (!preserveSaved) {
        form.setFieldValue("schedule_id", "");
      }

      try {
        const payload = {
          origin_code: originCode,
          destination_code: destinationCode,
          etd_from: etdFrom,
        };

        const res = (await postAPICall(
          URL.vesselSavedSchedules,
          payload,
          API_HEADER,
        )) as VesselSavedSchedulesResponse;

        const items = Array.isArray(res?.data) ? res.data : [];
        scheduleItemsRef.current = items;
        const options = items.map((item) => ({
          value: String(item.schedule_id),
          label: `${String(item.schedule_id)}/${String(
            item.schedule?.carrier_code ?? "",
          )}/${extractApiYMD(item.schedule?.etd)}/${extractApiYMD(
            item.schedule?.eta,
          )}`,
        }));

        // Ensure the saved schedule_id shows up in dropdown options for the initial edit fetch.
        if (preserveSaved && existingScheduleId) {
          const existingValue = String(existingScheduleId);
          const hasExistingOption = options.some(
            (o) => o.value === existingValue,
          );
          if (!hasExistingOption) {
            options.unshift({
              value: existingValue,
              label: `${existingValue}/${form.values.carrier_code || ""}/${toYMD(
                form.values.etd || null,
              )}/${toYMD(form.values.eta || null)}`,
            });
          }
        }

        setScheduleOptions(options);

        if (!preserveSaved) {
          if (existingScheduleId) {
            const hasExisting = items.some(
              (i) => String(i.schedule_id) === String(existingScheduleId),
            );
            if (hasExisting) {
              applyScheduleSelection(String(existingScheduleId));
            } else {
              form.setFieldValue("schedule_id", "");
            }
          } else {
            form.setFieldValue("schedule_id", "");
            if (form.values.routingDetails.length === 0) {
              form.setFieldValue("routingDetails", [emptyRoutingDetailRow]);
            }
          }
        }
      } catch (e) {
        console.error("Failed to fetch vessel schedules:", e);
        ToastNotification({
          type: "error",
          message: "Failed to fetch schedules for the selected route/date.",
        });
      } finally {
        setIsFetchingSchedules(false);
        if (isInitialScheduleFetchRef.current) {
          isInitialScheduleFetchRef.current = false;
        }
      }
    })();
  }, [
    scheduleQueryOriginCode,
    scheduleQueryDestinationCode,
    scheduleQueryEtdFrom,
    applyScheduleSelection,
    emptyRoutingDetailRow,
  ]);

  // Events, Documents, Trigger Updates – form-based handlers
  const addEventRow = () => {
    form.insertListItem("event_modal_rows", {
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
    const toAdd: BookingEvent[] = [];
    for (const row of rows) {
      if (row.eventType && row.eventDate) {
        toAdd.push({
          type: row.eventType,
          date:
            row.eventDate instanceof Date
              ? row.eventDate.toISOString().split("T")[0]
              : String(row.eventDate),
        });
      }
    }
    if (toAdd.length === 0) {
      ToastNotification({
        type: "warning",
        message: "Please add at least one event with type and date",
      });
      return;
    }
    // Replace existing events with the current modal rows (edit full list)
    form.setFieldValue("events", toAdd);
    form.setFieldValue("event_modal_rows", [
      { eventType: null, eventDate: null },
    ]);
    setEventsModalOpen(false);
  };

  const addTriggerRow = () => {
    form.insertListItem("trigger_modal_rows", {
      id: undefined,
      type: null,
      code: null,
      description: "",
    });
  };

  const updateTriggerRow = (
    index: number,
    field: "type" | "code" | "description",
    value: string | null,
  ) => {
    form.setFieldValue(`trigger_modal_rows.${index}.${field}`, value ?? "");
  };

  const removeTriggerRow = (index: number) => {
    const rows = form.values.trigger_modal_rows;
    if (rows.length === 1) {
      form.setFieldValue("trigger_modal_rows", [
        { id: undefined, type: null, code: null, description: "" },
      ]);
    } else {
      form.removeListItem("trigger_modal_rows", index);
    }
  };

  const handleSubmitTriggerModal = () => {
    const rows = form.values.trigger_modal_rows;
    const toAdd: {
      id?: number;
      type: string;
      code: string;
      description: string;
    }[] = [];
    for (const row of rows) {
      if (row.type && row.code) {
        const item: {
          id?: number;
          type: string;
          code: string;
          description: string;
        } = {
          type: row.type,
          code: row.code,
          description: row.description.trim(),
        };
        if (row.id != null) {
          item.id = typeof row.id === "number" ? row.id : Number(row.id);
        }
        toAdd.push(item);
      }
    }
    if (toAdd.length === 0) {
      ToastNotification({
        type: "warning",
        message: "Please add at least one trigger with type and code",
      });
      return;
    }
    form.setFieldValue("trigger_updates", toAdd);
    setTriggerModalOpen(false);
  };

  // Salespersons data query - must be after form initialization
  const { data: rawSalespersonsData = [] } = useQuery({
    queryKey: ["salespersons", form.values.customer_code || ""],
    queryFn: () => fetchSalespersons(""),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    enabled: true,
  });

  // When customer is selected, customer API may return assigned_to_display; we add it to routed-by options so we can set routed_by
  const [assignedToDisplayFromCustomer, setAssignedToDisplayFromCustomer] =
    useState<string | null>(null);

  // Format salespersons data
  const salespersonsData = useMemo(() => {
    const response = rawSalespersonsData as SalespersonsResponse;
    const options: Array<{
      value: string;
      label: string;
      sales_coordinator: string;
      customer_service: string;
    }> =
      response?.data && Array.isArray(response.data) && response.data.length > 0
        ? response.data.map((item: SalespersonData) => ({
            value: item.sales_person ? String(item.sales_person) : "",
            label: item.sales_person,
            sales_coordinator: item.sales_coordinator || "",
            customer_service: item.customer_service || "",
          }))
        : [];

    // Ensure prefilled routed_by (edit or quotation→booking) is in options so the dropdown shows it
    if (initialData?.routed_by) {
      const routedByValue = String(initialData.routed_by).trim();
      const exists = options.some((opt) => opt.value === routedByValue);
      if (!exists && routedByValue) {
        options.unshift({
          value: routedByValue,
          label: routedByValue,
          sales_coordinator: "",
          customer_service: String(initialData.customer_service_name || ""),
        });
      }
    }

    if (
      assignedToDisplayFromCustomer &&
      assignedToDisplayFromCustomer.trim() !== ""
    ) {
      const exists = options.some(
        (opt) => opt.value === assignedToDisplayFromCustomer,
      );
      if (!exists) {
        options.unshift({
          value: assignedToDisplayFromCustomer,
          label: assignedToDisplayFromCustomer,
          sales_coordinator: "",
          customer_service: "",
        });
      }
    }

    // Create flow: ensure logged-in user is in options so "Routed By" can default to them
    if (!isEditMode && user?.full_name?.trim()) {
      const userDisplay = user.full_name.trim();
      const exists = options.some((opt) => opt.value === userDisplay);
      if (!exists) {
        options.unshift({
          value: userDisplay,
          label: userDisplay,
          sales_coordinator: "",
          customer_service: "",
        });
      }
    }

    return options;
  }, [
    rawSalespersonsData,
    assignedToDisplayFromCustomer,
    isEditMode,
    initialData,
    user?.full_name,
  ]);

  // quotation_primary_id when creating from quotation page (for filter-gained API)
  const quotationPrimaryId = initialData?.quotation_primary_id
    ? Number(initialData.quotation_primary_id)
    : null;
  const isFromQuotationFlow = !!quotationPrimaryId;

  // Fetch quotations: Flow 1 (create new) - customer/origin/destination/service; Flow 2 (from quotation) - quotation_id
  const { data: quotationsData } = useQuery<QuotationsResponse>({
    queryKey: isFromQuotationFlow
      ? ["quotations", "byQuotation", quotationPrimaryId]
      : [
          "quotations",
          form.values.customer_code,
          form.values.origin_code,
          form.values.destination_code,
          form.values.service,
        ],
    queryFn: () =>
      isFromQuotationFlow
        ? fetchQuotations({ quotation_id: quotationPrimaryId! })
        : fetchQuotations({
            customer_code: form.values.customer_code,
            origin_code: form.values.origin_code,
            destination_code: form.values.destination_code,
            service: form.values.service,
            service_type: "Export", // Ocean Export
          }),
    enabled: isFromQuotationFlow
      ? !!quotationPrimaryId
      : !!form.values.customer_code &&
        !!form.values.origin_code &&
        !!form.values.destination_code &&
        !!form.values.service,
    staleTime: 30000, // 30 seconds
    refetchOnWindowFocus: false,
  });

  // Memoized quotation options
  const quotationOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [];

    // Add options from fetched quotations data
    if (
      quotationsData &&
      quotationsData?.status &&
      Array.isArray(quotationsData?.data)
    ) {
      quotationsData.data.forEach((item: QuotationItem) => {
        options.push({
          value: String(item.quotation_id || ""),
          label: String(item.quotation_id || ""),
        });
      });
    }

    // Keep the mapped quotation selectable (edit, create-from-quotation, and duplicate)
    if (initialData?.quotation_id) {
      const quotationIdValue = String(initialData.quotation_id);
      const exists = options.some((opt) => opt.value === quotationIdValue);
      if (!exists) {
        options.unshift({
          value: quotationIdValue,
          label: quotationIdValue,
        });
      }
    }

    return options;
  }, [quotationsData, initialData]);

  // Quotation flow: when is_booked false set charges; when is_booked true fetch existing booking
  const lastBookedIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (
      !isFromQuotationFlow ||
      !quotationsData?.status ||
      !Array.isArray(quotationsData.data) ||
      quotationsData.data.length === 0 ||
      !onQuotationAlreadyBooked
    ) {
      return;
    }
    const firstItem = quotationsData.data[0] as QuotationItem;
    if (firstItem.is_booked === true && firstItem.booking_id) {
      const bookingId = Number(firstItem.booking_id);
      if (lastBookedIdRef.current === bookingId) return;
      lastBookedIdRef.current = bookingId;
      onQuotationAlreadyBooked(
        firstItem.booking_message ||
          "This quotation is already linked to a booking.",
        bookingId,
      );
    } else if (firstItem.is_booked !== true && firstItem.charges?.length) {
      lastBookedIdRef.current = null;
      setQuotationId(String(firstItem.quotation_id || ""));
      const mappedCharges = firstItem.charges.map(
        (charge: QuotationCharge) => ({
          id: undefined as number | undefined,
          charge_id: charge.charge_id != null ? String(charge.charge_id) : "",
          charge_name: String(charge.charge_name || ""),
          pp_cc: charge.pp_cc ? String(charge.pp_cc) : "Prepaid",
          currency_country_code: String(charge.currency || ""),
          roe: charge.roe ? String(charge.roe) : "",
          cost_currency_country_code: String(
            charge.cost_currency_country_code ||
              charge.cost_currency ||
              "",
          ),
          cost_roe: charge.cost_roe != null && charge.cost_roe !== ""
            ? String(charge.cost_roe)
            : "",
          unit: String(charge.unit || ""),
          no_of_units: charge.no_of_units ? String(charge.no_of_units) : "",
          sell_per_unit: charge.sell_per_unit
            ? String(charge.sell_per_unit)
            : "",
          min_sell: charge.min_sell ? String(charge.min_sell) : "",
          cost_per_unit: charge.cost_per_unit
            ? String(charge.cost_per_unit)
            : "",
          total_cost: charge.total_cost ? String(charge.total_cost) : "",
          total_sell: charge.total_sell ? String(charge.total_sell) : "",
        }),
      );
      setCharges(
        mapBookingChargesWithUnits(
          mappedCharges,
          form.values.service,
          form.values.cargo_details,
          unitOptions,
        ) ?? mappedCharges,
      );
    }
  }, [
    isFromQuotationFlow,
    quotationsData,
    onQuotationAlreadyBooked,
    unitOptions,
    form.values.service,
    form.values.cargo_details,
  ]);

  // Track which job we've populated from - run only once per job to avoid overwriting user edits
  const debouncedConsigneeSearch = useDebouncedCallback(
    async (term: string) => {
      const query = term.trim();
      if (!query || query.length < 2) {
        setConsigneeOptions([]);
        setConsigneeHasResults(null);
        setConsigneeIsSearching(false);
        consigneeDataRef.current = {};
        return;
      }
      try {
        setConsigneeIsSearching(true);
        setConsigneeHasResults(null);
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
          form.setFieldValue("consignee_name", toTitleCase(query));
          form.setFieldValue("consignee_code", "");
          form.setFieldValue("consignee_address", "");
          form.setFieldValue("consignee_address_id", 0);
          form.setFieldValue("consignee_email", "");
          consigneeDataRef.current = {};
          return;
        }
        const { options: opts, map } = mapShipmentPartySearchResults(arr);
        consigneeDataRef.current = map;
        setConsigneeOptions(opts);
        setConsigneeHasResults(true);
      } catch (error) {
        console.error("Consignee shipment-party search failed:", error);
        setConsigneeOptions([]);
        setConsigneeHasResults(null);
        consigneeDataRef.current = {};
      } finally {
        setConsigneeIsSearching(false);
      }
    },
    300,
  );

  const debouncedNotifyCustomerSearch = useDebouncedCallback(
    async (term: string) => {
      const query = term.trim();
      if (!query || query.length < 2) {
        setNotifyCustomerOptions([]);
        setNotifyCustomerHasResults(null);
        setNotifyCustomerIsSearching(false);
        setNotifyCustomerAddressOptions([]);
        notifyCustomerDataRef.current = {};
        return;
      }
      try {
        setNotifyCustomerIsSearching(true);
        setNotifyCustomerHasResults(null);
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
          setNotifyCustomerAddressOptions([]);
          form.setFieldValue("notify1_customer_name", toTitleCase(query));
          form.setFieldValue("notify1_customer_address", "");
          form.setFieldValue("notify1_customer_email", "");
          notifyCustomerDataRef.current = {};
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
      } finally {
        setNotifyCustomerIsSearching(false);
      }
    },
    300,
  );

  const debouncedNotify2CustomerSearch = useDebouncedCallback(
    async (term: string) => {
      const query = term.trim();
      if (!query || query.length < 2) {
        setNotify2CustomerOptions([]);
        setNotify2CustomerHasResults(null);
        setNotify2CustomerIsSearching(false);
        setNotify2CustomerAddressOptions([]);
        notify2CustomerDataRef.current = {};
        return;
      }
      try {
        setNotify2CustomerIsSearching(true);
        setNotify2CustomerHasResults(null);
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
          setNotify2CustomerAddressOptions([]);
          form.setFieldValue("notify2_customer_name", toTitleCase(query));
          form.setFieldValue("notify2_customer_address", "");
          form.setFieldValue("notify2_customer_email", "");
          notify2CustomerDataRef.current = {};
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
      } finally {
        setNotify2CustomerIsSearching(false);
      }
    },
    300,
  );

  const prevRoutedRef = useRef<string | null>(null);
  const customerServiceNameInitializedRef = useRef(false);
  const populatedJobIdRef = useRef<number | null>(null);

  // Effect to load edit data when jobData is available (runs ONCE per job)
  useEffect(() => {
    if (!isEditMode || !jobData) return;
    const jobId =
      jobData.id != null
        ? typeof jobData.id === "number"
          ? jobData.id
          : Number(jobData.id)
        : null;
    if (jobId != null && populatedJobIdRef.current === jobId) return;
    if (jobId != null) populatedJobIdRef.current = jobId;

    const mappedData = mapInitialDataToFormValues(jobData);
    form.setValues(mappedData as FormValues);
    bookingDocuments.initFromJobData(jobData as Record<string, unknown>);

    if (jobData.shipper_name) {
      setShipperDisplayName(String(jobData.shipper_name));
      form.setFieldValue("shipper_name", String(jobData.shipper_name));
      const hasShipperCode = Boolean(
        String(
          jobData.shipper_code ||
            (mappedData as { shipper_code?: string }).shipper_code ||
            "",
        ).trim(),
      );
      const hasFwd =
        Boolean(String(jobData.forwarder_code || "").trim()) ||
        Boolean(String(jobData.forwarder_name || "").trim()) ||
        Boolean(
          String(
            (mappedData as { forwarder_code?: string }).forwarder_code || "",
          ).trim(),
        ) ||
        Boolean(
          String(
            (mappedData as { forwarder_name?: string }).forwarder_name || "",
          ).trim(),
        );
      if (!hasShipperCode && hasFwd) {
        setShipperSelection({
          selectionType: "freeText",
          customerName: String(jobData.shipper_name),
          tempCode: null,
        });
      } else if (hasShipperCode) {
        setShipperSelection({
          selectionType: "master",
          customerName: String(jobData.shipper_name || ""),
          tempCode: null,
        });
      }
    }
    if (jobData.consignee_name) {
      const name = String(jobData.consignee_name);
      form.setFieldValue("consignee_name", name);
      form.setFieldValue("consignee_code", name);
      setConsigneeSearch(name);
      setConsigneeOptions([{ value: name, label: name }]);
      consigneeDataRef.current[name] = { customer_name: name };
    }
    if (jobData.forwarder_name)
      setForwarderDisplayName(String(jobData.forwarder_name));
    if (jobData.destination_agent_name)
      setDestinationAgentDisplayName(String(jobData.destination_agent_name));
    if (jobData.billing_customer_name)
      setBillingCustomerDisplayName(String(jobData.billing_customer_name));
    else if (jobData.billing_customer)
      setBillingCustomerDisplayName(String(jobData.billing_customer));
    if (jobData.notify1_customer_name) {
      const name = String(jobData.notify1_customer_name);
      setNotifyCustomerDisplayName(name);
      setNotifyCustomerSearch(name);
      setNotifyCustomerOptions([{ value: name, label: name }]);
      setNotifyCustomerSelectedId(name);
      notifyCustomerDataRef.current[name] = { customer_name: name };
      setNotifyCustomerAddressOptions(
        jobData.notify1_customer_address
          ? [
              {
                value: String(jobData.notify1_customer_address),
                label: String(jobData.notify1_customer_address),
                email: String(jobData.notify1_customer_email || ""),
              },
            ]
          : [],
      );
      if (jobData.notify1_customer_address) {
        setNotifyCustomerAddressSearch(
          String(jobData.notify1_customer_address),
        );
        setNotifyCustomerAddressCustom(false);
      }
    } else if (jobData.notify_customer_name) {
      const name = String(jobData.notify_customer_name);
      setNotifyCustomerDisplayName(name);
      setNotifyCustomerSearch(name);
    } else if (jobData.notify_customer) {
      setNotifyCustomerDisplayName(String(jobData.notify_customer));
      setNotifyCustomerSearch(String(jobData.notify_customer));
    }
    if (jobData.notify2_customer_name) {
      const name = String(jobData.notify2_customer_name);
      setNotify2CustomerDisplayName(name);
      setNotify2CustomerSearch(name);
      setNotify2CustomerOptions([{ value: name, label: name }]);
      setNotify2CustomerSelectedId(name);
      notify2CustomerDataRef.current[name] = { customer_name: name };
      setNotify2CustomerAddressOptions(
        jobData.notify2_customer_address
          ? [
              {
                value: String(jobData.notify2_customer_address),
                label: String(jobData.notify2_customer_address),
                email: String(jobData.notify2_customer_email || ""),
              },
            ]
          : [],
      );
      if (jobData.notify2_customer_address) {
        setNotify2CustomerAddressSearch(
          String(jobData.notify2_customer_address),
        );
        setNotify2CustomerAddressCustom(false);
      }
    }
    if (jobData.cha_name) setChaDisplayName(String(jobData.cha_name));
    else if (jobData.cha) setChaDisplayName(String(jobData.cha));
    if (jobData.pickup_from)
      setPickupFromDisplayName(
        jobData.pickup_from_code
          ? `${String(jobData.pickup_from)} (${String(jobData.pickup_from_code)})`
          : String(jobData.pickup_from),
      );
    if (jobData.delivery_from)
      setDeliveryFromDisplayName(
        jobData.delivery_from_code
          ? `${String(jobData.delivery_from)} (${String(jobData.delivery_from_code)})`
          : String(jobData.delivery_from),
      );
    if (jobData.pickup_address_text || jobData.pickup_address)
      setPickupAddressDisplayName(
        String(jobData.pickup_address_text ?? jobData.pickup_address ?? ""),
      );
    if (jobData.delivery_address_text || jobData.delivery_address)
      setDeliveryAddressDisplayName(
        String(jobData.delivery_address_text ?? jobData.delivery_address ?? ""),
      );

    if (jobData.shipper_address) {
      const addrId = jobData.shipper_address_id;
      const hasRealId = addrId != null && Number(addrId) !== 0;
      const resolvedId = hasRealId ? Number(addrId) : -1;

      setShipperAddressOptions([
        { value: String(resolvedId), label: String(jobData.shipper_address) },
      ]);
      form.setFieldValue("shipper_address_id", resolvedId);
      form.setFieldValue("shipper_address", String(jobData.shipper_address));
    }

    if (jobData.consignee_address) {
      const addr = String(jobData.consignee_address);
      form.setFieldValue("consignee_address", addr);
      setConsigneeAddressOptions([
        {
          value: addr,
          label: addr,
          email: String(jobData.consignee_email || ""),
        },
      ]);
      setConsigneeAddressSearch(addr);
      setConsigneeAddressCustom(false);
    } else if (jobData.consignee_address_text) {
      const addr = String(jobData.consignee_address_text);
      form.setFieldValue("consignee_address", addr);
      setConsigneeAddressOptions([
        {
          value: addr,
          label: addr,
          email: String(jobData.consignee_email || ""),
        },
      ]);
      setConsigneeAddressSearch(addr);
      setConsigneeAddressCustom(false);
    }
    if (jobData.forwarder_address_id && jobData.forwarder_address) {
      setForwarderAddressOptions([
        {
          value: String(jobData.forwarder_address),
          label: String(jobData.forwarder_address),
          email: String(jobData.forwarder_email || ""),
          id: jobData.forwarder_address_id,
        },
      ]);
    }
    if (
      jobData.destination_agent_address_id &&
      jobData.destination_agent_address
    ) {
      setAgentAddressOptions([
        {
          value: String(jobData.destination_agent_address),
          label: String(jobData.destination_agent_address),
          id: jobData.destination_agent_address_id,
        },
      ]);
    }
    if (
      jobData.billing_customer_address_id &&
      jobData.billing_customer_address
    ) {
      setBillingCustomerAddressOptions([
        {
          value: String(jobData.billing_customer_address),
          label: String(jobData.billing_customer_address),
          id: jobData.billing_customer_address_id,
        },
      ]);
    }
    if (jobData.notify1_customer_address && !jobData.notify1_customer_name) {
      const addr = String(jobData.notify1_customer_address);
      setNotifyCustomerAddressOptions([
        {
          value: addr,
          label: addr,
          email: String(jobData.notify1_customer_email || ""),
        },
      ]);
      setNotifyCustomerAddressSearch(addr);
      setNotifyCustomerAddressCustom(false);
    }
    if (jobData.cha_address_id && jobData.cha_address) {
      setChaAddressOptions([
        {
          value: String(jobData.cha_address),
          label: String(jobData.cha_address),
          id: jobData.cha_address_id,
        },
      ]);
    }
    if (jobData.quotation_id) setQuotationId(String(jobData.quotation_id));
    if (
      jobData.rate_details &&
      Array.isArray(jobData.rate_details) &&
      jobData.rate_details.length > 0
    ) {
      const mappedCharges = (
        jobData.rate_details as Array<Record<string, unknown>>
      ).map((charge: Record<string, unknown>) => ({
        id:
          charge.id != null
            ? typeof charge.id === "number"
              ? charge.id
              : Number(charge.id)
            : undefined,
        charge_id: charge.charge_id != null ? String(charge.charge_id) : "",
        charge_name: String(charge.charge_name ?? ""),
        pp_cc: String(charge.pp_cc ?? "Prepaid"),
        currency_country_code: String(
          charge.currency_country_code ?? charge.currency ?? "",
        ),
        roe: charge.roe != null ? String(charge.roe) : "",
        cost_currency_country_code: String(
          charge.cost_currency_country_code ||
            charge.cost_currency ||
            "",
        ),
        cost_roe: charge.cost_roe != null && charge.cost_roe !== ""
          ? String(charge.cost_roe)
          : "",
        unit: String(charge.unit ?? ""),
        no_of_units:
          charge.no_of_units != null ? String(charge.no_of_units) : "",
        sell_per_unit:
          charge.sell_per_unit != null ? String(charge.sell_per_unit) : "",
        min_sell: charge.min_sell != null ? String(charge.min_sell) : "",
        cost_per_unit:
          charge.cost_per_unit != null ? String(charge.cost_per_unit) : "",
        total_cost: charge.total_cost != null ? String(charge.total_cost) : "",
        total_sell: charge.total_sell != null ? String(charge.total_sell) : "",
      }));
      setCharges(
        mapBookingChargesWithUnits(
          mappedCharges,
          form.values.service,
          form.values.cargo_details,
          unitOptions,
        ) ?? mappedCharges,
      );
    }
    if (jobData.shipment_terms_code && jobData.shipment_terms_name) {
      form.setFieldValue(
        "shipment_terms_name",
        String(jobData.shipment_terms_name),
      );
    }

    queueMicrotask(() => {
      onEditFormPopulated?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- form excluded to prevent re-running on user edits
  }, [isEditMode, jobData, onEditFormPopulated]);

  // Effect to set up display names when initialData is provided (skip in edit mode with jobData)
  useEffect(() => {
    if (!initialData || (isEditMode && jobData)) return;

    console.log("Setting up display names from initialData:", initialData);

    // Set display names for SearchableSelect components
    if (initialData.shipper_name) {
      setShipperDisplayName(String(initialData.shipper_name));
      const hasShipperCode = Boolean(
        String(initialData.shipper_code || "").trim(),
      );
      const hasFwd =
        Boolean(String(initialData.forwarder_code || "").trim()) ||
        Boolean(String(initialData.forwarder_name || "").trim());
      if (!hasShipperCode && hasFwd) {
        setShipperSelection({
          selectionType: "freeText",
          customerName: String(initialData.shipper_name),
          tempCode: null,
        });
      } else if (hasShipperCode) {
        setShipperSelection({
          selectionType: "master",
          customerName: String(initialData.shipper_name || ""),
          tempCode: null,
        });
      }
    }
    if (initialData.consignee_name) {
      const name = String(initialData.consignee_name);
      form.setFieldValue("consignee_name", name);
      form.setFieldValue("consignee_code", name);
      setConsigneeSearch(name);
      setConsigneeOptions([{ value: name, label: name }]);
      consigneeDataRef.current[name] = { customer_name: name };
    }
    if (initialData.consignee_address) {
      const addr = String(initialData.consignee_address);
      form.setFieldValue("consignee_address", addr);
      setConsigneeAddressOptions([
        {
          value: addr,
          label: addr,
          email: String(initialData.consignee_email || ""),
        },
      ]);
      setConsigneeAddressSearch(addr);
      setConsigneeAddressCustom(false);
    } else if (initialData.consignee_address_text) {
      const addr = String(initialData.consignee_address_text);
      form.setFieldValue("consignee_address", addr);
      setConsigneeAddressOptions([
        {
          value: addr,
          label: addr,
          email: String(initialData.consignee_email || ""),
        },
      ]);
      setConsigneeAddressSearch(addr);
      setConsigneeAddressCustom(false);
    }
    if (initialData.forwarder_name) {
      setForwarderDisplayName(String(initialData.forwarder_name));
    }
    if (initialData.destination_agent_name) {
      setDestinationAgentDisplayName(
        String(initialData.destination_agent_name),
      );
    }
    // Billing Customer - check for both billing_customer_name and billing_customer
    if (initialData.billing_customer_name) {
      setBillingCustomerDisplayName(String(initialData.billing_customer_name));
    } else if (initialData.billing_customer) {
      setBillingCustomerDisplayName(String(initialData.billing_customer));
    }
    // Notify Customer 1
    if (initialData.notify1_customer_name) {
      const name = String(initialData.notify1_customer_name);
      setNotifyCustomerDisplayName(name);
      setNotifyCustomerSearch(name);
      setNotifyCustomerOptions([{ value: name, label: name }]);
      setNotifyCustomerSelectedId(name);
      notifyCustomerDataRef.current[name] = { customer_name: name };
      if (initialData.notify1_customer_address) {
        const addr = String(initialData.notify1_customer_address);
        setNotifyCustomerAddressOptions([
          {
            value: addr,
            label: addr,
            email: String(initialData.notify1_customer_email || ""),
          },
        ]);
        setNotifyCustomerAddressSearch(addr);
        setNotifyCustomerAddressCustom(false);
      }
    } else if (initialData.notify_customer_name) {
      const name = String(initialData.notify_customer_name);
      setNotifyCustomerDisplayName(name);
      setNotifyCustomerSearch(name);
    } else if (initialData.notify_customer) {
      setNotifyCustomerDisplayName(String(initialData.notify_customer));
      setNotifyCustomerSearch(String(initialData.notify_customer));
    }
    // Notify Customer 2
    if (initialData.notify2_customer_name) {
      const name = String(initialData.notify2_customer_name);
      setNotify2CustomerDisplayName(name);
      setNotify2CustomerSearch(name);
      setNotify2CustomerOptions([{ value: name, label: name }]);
      setNotify2CustomerSelectedId(name);
      notify2CustomerDataRef.current[name] = { customer_name: name };
      if (initialData.notify2_customer_address) {
        const addr = String(initialData.notify2_customer_address);
        setNotify2CustomerAddressOptions([
          {
            value: addr,
            label: addr,
            email: String(initialData.notify2_customer_email || ""),
          },
        ]);
        setNotify2CustomerAddressSearch(addr);
        setNotify2CustomerAddressCustom(false);
      }
    }
    // CHA - check for both cha_name and cha
    if (initialData.cha_name) {
      setChaDisplayName(String(initialData.cha_name));
    } else if (initialData.cha) {
      setChaDisplayName(String(initialData.cha));
    }

    // Set Pickup From display name - check for both pickup_from and pickup_from_name
    if (initialData.pickup_from) {
      const pickupFromName = String(initialData.pickup_from);
      const pickupFromCode = initialData.pickup_from_code
        ? String(initialData.pickup_from_code)
        : "";
      setPickupFromDisplayName(
        pickupFromCode
          ? `${pickupFromName} (${pickupFromCode})`
          : pickupFromName,
      );
    } else if (initialData.pickup_from_name) {
      setPickupFromDisplayName(String(initialData.pickup_from_name));
    }

    // Set Delivery From display name - check for both delivery_from and delivery_from_name
    if (initialData.delivery_from) {
      const deliveryFromName = String(initialData.delivery_from);
      const deliveryFromCode = initialData.delivery_from_code
        ? String(initialData.delivery_from_code)
        : "";
      setDeliveryFromDisplayName(
        deliveryFromCode
          ? `${deliveryFromName} (${deliveryFromCode})`
          : deliveryFromName,
      );
    } else if (initialData.delivery_from_name) {
      setDeliveryFromDisplayName(String(initialData.delivery_from_name));
    }

    if (initialData.pickup_address_text || initialData.pickup_address) {
      setPickupAddressDisplayName(
        String(
          initialData.pickup_address_text || initialData.pickup_address || "",
        ),
      );
    }
    if (initialData.delivery_address_text || initialData.delivery_address) {
      setDeliveryAddressDisplayName(
        String(
          initialData.delivery_address_text ||
            initialData.delivery_address ||
            "",
        ),
      );
    }

    // Populate address options from response data for Party Details
    // Shipper Address (from quotation list address string or with id)
    if (initialData.shipper_address) {
      setShipperAddressOptions([
        {
          value: String(initialData.shipper_address),
          label: String(initialData.shipper_address),
          id: initialData.shipper_address_id,
        },
      ]);
      form.setFieldValue(
        "shipper_address_id",
        Number(initialData.shipper_address_id) || 0,
      );
    }

    // Forwarder Address
    if (initialData.forwarder_address_id && initialData.forwarder_address) {
      setForwarderAddressOptions([
        {
          value: String(initialData.forwarder_address),
          label: String(initialData.forwarder_address),
          email: String(initialData.forwarder_email || ""),
          id: initialData.forwarder_address_id,
        },
      ]);
    }

    // Destination Agent Address
    if (
      initialData.destination_agent_address_id &&
      initialData.destination_agent_address
    ) {
      setAgentAddressOptions([
        {
          value: String(initialData.destination_agent_address),
          label: String(initialData.destination_agent_address),
          id: initialData.destination_agent_address_id,
        },
      ]);
    }

    // Billing Customer Address
    if (
      initialData.billing_customer_address_id &&
      initialData.billing_customer_address
    ) {
      setBillingCustomerAddressOptions([
        {
          value: String(initialData.billing_customer_address),
          label: String(initialData.billing_customer_address),
          id: initialData.billing_customer_address_id,
        },
      ]);
    }

    // Notify Customer 1 address options when we have address but didn't set from name
    if (
      initialData.notify1_customer_address &&
      !initialData.notify1_customer_name
    ) {
      const addr = String(initialData.notify1_customer_address);
      setNotifyCustomerAddressOptions([
        {
          value: addr,
          label: addr,
          email: String(initialData.notify1_customer_email || ""),
        },
      ]);
      setNotifyCustomerAddressSearch(addr);
      setNotifyCustomerAddressCustom(false);
    }
    // Notify Customer 2 address options when we have address but didn't set from name
    if (
      initialData.notify2_customer_address &&
      !initialData.notify2_customer_name
    ) {
      const addr = String(initialData.notify2_customer_address);
      setNotify2CustomerAddressOptions([
        {
          value: addr,
          label: addr,
          email: String(initialData.notify2_customer_email || ""),
        },
      ]);
      setNotify2CustomerAddressSearch(addr);
      setNotify2CustomerAddressCustom(false);
    }

    // CHA Address
    if (initialData.cha_address_id && initialData.cha_address) {
      setChaAddressOptions([
        {
          value: String(initialData.cha_address),
          label: String(initialData.cha_address),
          id: initialData.cha_address_id,
        },
      ]);
    }

    // Set quotation ID
    if (initialData.quotation_id) {
      setQuotationId(String(initialData.quotation_id));
    }

    // Set up charges from rate_details (priority) or quotation_charges
    let chargesData = null;
    if (
      initialData.rate_details &&
      Array.isArray(initialData.rate_details) &&
      initialData.rate_details.length > 0
    ) {
      chargesData = initialData.rate_details;
    } else if (
      initialData.quotation_charges &&
      Array.isArray(initialData.quotation_charges)
    ) {
      chargesData = initialData.quotation_charges;
    }

    if (chargesData) {
      const mappedCharges = (chargesData as Array<Record<string, unknown>>).map(
        (charge: Record<string, unknown>) => {
          const nestedCharge = charge.charge as
            Record<string, unknown> | undefined;
          const chargeName =
            charge.charge_name || nestedCharge?.charge_name || "";
          return {
            id:
              charge.id != null
                ? typeof charge.id === "number"
                  ? charge.id
                  : Number(charge.id)
                : undefined,
            charge_id: charge.charge_id != null ? String(charge.charge_id) : "",
            charge_name: String(chargeName),
            pp_cc: String(charge.pp_cc ?? "Prepaid"),
            currency_country_code: String(
              charge.currency_country_code || charge.currency || "",
            ),
            roe: charge.roe ? String(charge.roe) : "",
            cost_currency_country_code: String(
              charge.cost_currency_country_code ||
                charge.cost_currency ||
                "",
            ),
            cost_roe: charge.cost_roe != null && charge.cost_roe !== ""
              ? String(charge.cost_roe)
              : "",
            unit: String(charge.unit || ""),
            no_of_units: charge.no_of_units ? String(charge.no_of_units) : "",
            sell_per_unit: charge.sell_per_unit
              ? String(charge.sell_per_unit)
              : "",
            min_sell: charge.min_sell ? String(charge.min_sell) : "",
            cost_per_unit: charge.cost_per_unit
              ? String(charge.cost_per_unit)
              : "",
            total_cost: charge.total_cost ? String(charge.total_cost) : "",
            total_sell: charge.total_sell ? String(charge.total_sell) : "",
          };
        },
      );
      setCharges(
        mapBookingChargesWithUnits(
          mappedCharges,
          form.values.service,
          form.values.cargo_details,
          unitOptions,
        ) ?? mappedCharges,
      );
    }
  }, [isEditMode, initialData, jobData]);

  // Set customer_service_name to logged-in user once in create mode (never when routed_by is selected)
  useEffect(() => {
    if (
      isEditMode ||
      !user?.full_name ||
      customerServiceNameInitializedRef.current
    )
      return;
    if (form.values.customer_service_name !== "") return;
    form.setFieldValue("customer_service_name", user.full_name);
    customerServiceNameInitializedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, user?.full_name, form.values.customer_service_name]);

  // Create flow only: when Routed is "Self", Routed By is empty, and no customer
  // assigned_to — default Routed By to logged-in user. Preserve enquiry salesperson
  // (or any other prefilled value) from quotation → booking mapping.
  useEffect(() => {
    if (
      isEditMode ||
      form.values.routed !== "Self" ||
      assignedToDisplayFromCustomer
    )
      return;
    if (form.values.routed_by?.trim()) return;
    if (!user?.full_name?.trim()) return;
    form.setFieldValue("routed_by", user.full_name.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isEditMode,
    form.values.routed,
    form.values.routed_by,
    assignedToDisplayFromCustomer,
    user?.full_name,
  ]);

  // When user switches Routed to "Agent", clear routed_by (not on initial load).
  useEffect(() => {
    if (
      prevRoutedRef.current !== null &&
      prevRoutedRef.current !== form.values.routed &&
      form.values.routed === "Agent"
    ) {
      form.setFieldValue("routed_by", "");
    }
    prevRoutedRef.current = form.values.routed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.values.routed]);

  // Calculate chargeable weight for AIR service (max of gross weight and volume weight)
  const calculateChargeableWeight = useCallback(
    (grossWeight: number | null, volumeWeight: number | null): number => {
      if (!grossWeight && !volumeWeight) return 0;
      const gross = grossWeight || 0;
      const volume = volumeWeight || 0;
      return Math.max(gross, volume);
    },
    [],
  );

  // Debounced function to update chargeable volume and chargeable weight
  const debouncedUpdateChargeableValues = useDebouncedCallback(() => {
    const cargo = form.values.cargo_details[0];
    if (!cargo) return;

    if (form.values.service === "LCL") {
      const chargeable = calculateHouseChargeableWeight(
        cargo.gross_weight ?? null,
        cargo.volume ?? null,
        "ocean",
      );
      const nextChargeable = isPositiveHouseCargoWeight(chargeable)
        ? chargeable
        : null;
      if (
        !houseCargoWeightValuesEqual(cargo.chargeable_volume, nextChargeable)
      ) {
        form.setFieldValue("cargo_details.0.chargeable_volume", nextChargeable);
      }
      // Clear chargeable weight when service is LCL
      if (cargo.chargeable_weight !== null) {
        form.setFieldValue("cargo_details.0.chargeable_weight", null);
      }
    } else if (form.values.service === "AIR") {
      const grossWeight = Number(cargo.gross_weight) || null;
      const volumeWeight = Number(cargo.volume_weight) || null;

      if (grossWeight || volumeWeight) {
        const chargeableWeight = calculateChargeableWeight(
          grossWeight,
          volumeWeight,
        );
        if (cargo.chargeable_weight !== chargeableWeight) {
          form.setFieldValue(
            "cargo_details.0.chargeable_weight",
            chargeableWeight,
          );
        }
      } else {
        if (cargo.chargeable_weight !== null) {
          form.setFieldValue("cargo_details.0.chargeable_weight", null);
        }
      }
      // Clear chargeable volume when service is AIR
      if (cargo.chargeable_volume !== null) {
        form.setFieldValue("cargo_details.0.chargeable_volume", null);
      }
    } else {
      // Clear chargeable values when service is neither LCL nor AIR
      if (cargo.chargeable_volume !== null) {
        form.setFieldValue("cargo_details.0.chargeable_volume", null);
      }
      if (cargo.chargeable_weight !== null) {
        form.setFieldValue("cargo_details.0.chargeable_weight", null);
      }
    }
  }, 300);

  // Track cargo values for recalculation
  const cargoValuesKey = useMemo(() => {
    const cargo = form.values.cargo_details[0];
    if (!cargo) return "empty";
    return `${form.values.service}:${cargo.gross_weight || 0}:${cargo.volume_weight || 0}:${cargo.volume || 0}`;
  }, [form.values.service, form.values.cargo_details]);

  // Recalculate chargeable values when cargo inputs change
  useEffect(() => {
    debouncedUpdateChargeableValues();
  }, [cargoValuesKey, debouncedUpdateChargeableValues]);

  const cargoNoOfUnitsSyncKey = useMemo(
    () =>
      buildBookingCargoNoOfUnitsSyncKey(
        form.values.service,
        form.values.cargo_details,
      ),
    [form.values.service, form.values.cargo_details],
  );

  useEffect(() => {
    if (!form.values.service) return;

    setCharges((prev) => {
      const updated = syncBookingChargesWithCargoNoOfUnits(
        prev,
        form.values.service,
        form.values.cargo_details,
        unitOptions,
        {
          preserveExistingNoOfUnits:
            Boolean(quotationId) || isFromQuotationFlow,
        },
      );
      return updated ?? prev;
    });
  }, [
    cargoNoOfUnitsSyncKey,
    form.values.service,
    unitOptions,
    quotationId,
    isFromQuotationFlow,
  ]);

  const handleSubmit = async () => {
    try {
      // Set loading state
      setIsSubmitting(true);

      // Validate only the required fields before submission
      const requiredFields = [
        "customer_code",
        "service",
        "date",
        "origin_code",
        "destination_code",
        "shipment_terms_code",
        "freight",
        "routed",
        "routed_by",
        "customer_service_name",
      ];

      const validation = form.validate();
      console.log("validation check---", validation);

      // Check if any required fields have errors
      const hasRequiredFieldErrors = requiredFields.some(
        (field) => validation.errors[field],
      );

      if (hasRequiredFieldErrors) {
        console.log(
          "Required fields have validation errors:",
          validation.errors,
        );
        ToastNotification({
          type: "error",
          message: "Please fill in all required fields before submitting.",
        });
        setIsSubmitting(false);
        return;
      }

      if (!validateChargesRoe()) {
        setIsSubmitting(false);
        return;
      }

      // Helper function to format dates to YYYY-MM-DD
      const formatDate = (dateValue: Date | string | null | undefined) => {
        if (!dateValue) return "";
        if (typeof dateValue === "string") {
          // If it's already a string, try to parse and format
          const date = new Date(dateValue);
          return date.toISOString().split("T")[0];
        }
        if (dateValue instanceof Date) {
          return dateValue.toISOString().split("T")[0];
        }
        return "";
      };

      const formatDateOrNull = (
        dateValue: Date | string | null | undefined,
      ) => {
        if (!dateValue) return null;
        const formatted = formatDate(dateValue);
        return formatted || null;
      };

      // Transform form data to match API payload structure
      const payload: Record<string, unknown> = {
        customer_code: form.values.customer_code,
        service: form.values.service,
        date: formatDate(form.values.date),
        origin_code: form.values.origin_code,
        destination_code: form.values.destination_code,
        shipment_terms_code: form.values.shipment_terms_code,
        freight: form.values.freight,
        routed: form.values.routed,
        routed_by: form.values.routed_by,
        customer_service_name: form.values.customer_service_name,
        is_direct: form.values.is_direct,
        is_coload: form.values.is_coload,
        receipt_type_at_origin: form.values.receipt_type_at_origin || null,
        delivery_type_at_destination:
          form.values.delivery_type_at_destination || null,
        reference: form.values.reference || null,

        schedule_id: form.values.schedule_id || null,
        carrier_code: form.values.carrier_code,
        eta: formatDateOrNull(form.values.eta),
        etd: formatDateOrNull(form.values.etd),
        vessel_name: form.values.vessel_name,
        voyage_no: form.values.voyage_no,

        // Party Details - shipper and consignee use name/address/email (text only)
        shipper_name: form.values.shipper_name || "",
        shipper_address: form.values.shipper_address || "",
        shipper_email: form.values.shipper_email || "",
        ...buildShipperTempPayloadFields(shipperSelection),

        consignee_name: form.values.consignee_name || "",
        consignee_address: form.values.consignee_address || "",
        consignee_email: form.values.consignee_email || "",

        forwarder_code: form.values.forwarder_code || "",
        forwarder_name: forwarderDisplayName || "",
        forwarder_address_id: Number(form.values.forwarder_address_id) || 0,
        forwarder_address: form.values.forwarder_address || "",
        forwarder_email: form.values.forwarder_email || "",

        destination_agent_code: form.values.destination_agent_code || "",
        destination_agent_address_id:
          Number(form.values.destination_agent_address_id) || 0,
        destination_agent_email: form.values.destination_agent_email || "",

        billing_customer_code: form.values.billing_customer_code || "",
        billing_customer_address_id:
          Number(form.values.billing_customer_address_id) || 0,

        notify1_customer_name: form.values.notify1_customer_name || null,
        notify1_customer_address: form.values.notify1_customer_address || null,
        notify1_customer_email: form.values.notify1_customer_email || null,
        notify2_customer_name: form.values.notify2_customer_name || null,
        notify2_customer_address: form.values.notify2_customer_address || null,
        notify2_customer_email: form.values.notify2_customer_email || null,

        cha_code: form.values.cha_code || "",
        cha_address_id: Number(form.values.cha_address_id) || 0,

        is_hazardous: form.values.is_hazardous,
        un_no: form.values.is_hazardous ? form.values.un_no || null : null,
        class_name: form.values.is_hazardous
          ? form.values.class_name || null
          : null,
        pkg_group: form.values.is_hazardous
          ? form.values.pkg_group || null
          : null,
        commodity_description: form.values.commodity_description,
        marks_no: form.values.marks_no,
        ...dimensionDetailsForPayload(
          form.values.service || "LCL",
          form.values.dimensions,
          form.values.dimension_unit,
        ),
        cargo_details: form.values.cargo_details.map((cargo) => {
          const weights = buildOceanBookingCargoWeightPayload(
            cargo,
            form.values.service,
            "chargeable_volume",
          );
          const cargoPayload: Record<string, unknown> = {
            no_of_packages: cargo.no_of_packages || null,
            package_type_code:
              pickPackageTypeCodeFromCargo(
                cargo as unknown as Record<string, unknown>,
              ) || null,
            ...weights,
            container_type_code: cargo.container_type_code || null,
            no_of_containers: cargo.no_of_containers || null,
          };
          if (cargo.id != null && cargo.id !== undefined) {
            cargoPayload.id =
              typeof cargo.id === "number" ? cargo.id : Number(cargo.id);
          }
          return cargoPayload;
        }),

        pickup_location: form.values.pickup_location,
        pickup_from_code: form.values.pickup_from_code,
        pickup_address_id: form.values.pickup_address_id || "0",
        planned_pickup_date: formatDate(form.values.planned_pickup_date),
        actual_pickup_date: form.values.actual_pickup_date
          ? formatDate(form.values.actual_pickup_date)
          : null,
        transporter_code: form.values.transporter_code,
        transporter_name: form.values.transporter_name,
        transporter_email: form.values.transporter_email,

        delivery_location: form.values.delivery_location,
        delivery_from_code: form.values.delivery_from_code,
        delivery_address_id: form.values.delivery_address_id || "0",
        planned_delivery_date: formatDate(form.values.planned_delivery_date),
        actual_delivery_date: form.values.actual_delivery_date
          ? formatDate(form.values.actual_delivery_date)
          : null,

        routing_details: form.values.routingDetails
          .filter(
            (route) =>
              route.move_type ||
              route.from_location_code ||
              route.to_location_code ||
              route.carrier_code ||
              route.etd ||
              route.eta ||
              route.flight_no,
          )
          .map((route) => {
            const routePayload: Record<string, unknown> = {
              move_type: route.move_type,
              from_location_code: route.from_location_code || null,
              to_location_code: route.to_location_code || null,
              etd: formatDate(route.etd),
              eta: formatDate(route.eta),
              carrier_code: route.carrier_code || null,
              flight_no: route.flight_no,
              status: route.status,
            };
            if (route.id != null && route.id !== undefined) {
              routePayload.id =
                typeof route.id === "number" ? route.id : Number(route.id);
            }
            return routePayload;
          }),

        quotation_id: quotationId,
        document_ids: form.values.document_ids,
        events: form.values.events,
        trigger_updates: form.values.trigger_updates,
        rate_details: charges.map((charge) => {
          const chargePayload: Record<string, unknown> = {
            charge_id: charge.charge_id ? Number(charge.charge_id) : null,
            // charge_name: charge.charge_name,
            pp_cc: charge.pp_cc || "",
            currency_country_code: charge.currency_country_code,
            roe: roundRoeForPayload(charge.roe) ?? 1,
            cost_currency_country_code:
              charge.cost_currency_country_code || "",
            cost_roe: roundRoeForPayload(charge.cost_roe) ?? null,
            unit: charge.unit,
            no_of_units: parseNoOfUnitForPayload(charge.no_of_units) ?? 0,
            sell_per_unit:
              roundMoneyToDecimals(parseFloat(charge.sell_per_unit)) || 0,
            min_sell: roundMoneyToDecimals(parseFloat(charge.min_sell)) || 0,
            cost_per_unit:
              roundMoneyToDecimals(parseFloat(charge.cost_per_unit)) || 0,
            total_cost:
              roundLocalMoneyToDecimals(parseFloat(charge.total_cost)) || 0,
            total_sell:
              roundLocalMoneyToDecimals(parseFloat(charge.total_sell)) || 0,
          };
          // Only attach id when it was received from filter endpoint; do not send generated values
          if (charge.id != null && charge.id !== undefined) {
            chargePayload.id =
              typeof charge.id === "number" ? charge.id : Number(charge.id);
          }
          return chargePayload;
        }),
      };

      // Add service_type and import_to_export for export bookings
      payload.service_type = "EXPORT";
      payload.import_to_export = false;

      // Include id for edit mode
      if (isEditMode && jobData?.id) {
        payload.id =
          typeof jobData.id === "number" ? jobData.id : Number(jobData.id);
      }

      if (isEditMode) {
        // Use PUT API for edit mode
        await putAPICall("customer-service-shipment/", payload, API_HEADER);
      } else {
        // Use POST API for create mode
        await postAPICall("customer-service-shipment/", payload, API_HEADER);
      }

      // Navigate to export shipment master page with refresh flag
      navigate("/export-shipment", { state: { refreshData: true } });

      // Show success notification immediately after navigation
      ToastNotification({
        type: "success",
        message: `Export shipment ${isEditMode ? "updated" : "created"} successfully!`,
      });

      // Also call onComplete if provided
      onComplete?.();
    } catch (error) {
      console.error("Error submitting export shipment:", error);
      ToastNotification({
        type: "error",
        message: `Failed to ${isEditMode ? "update" : "create"} export shipment. Please try again.`,
      });
    } finally {
      // Reset loading state
      setIsSubmitting(false);
    }
  };

  const handleNext = () => {
    if (active < 4) {
      const nextStep = active + 1;
      setActive(nextStep);
      onStepChange?.(nextStep);
    } else {
      handleSubmit();
    }
  };

  const handlePrevious = () => {
    if (active > 0) {
      const prevStep = active - 1;
      setActive(prevStep);
      onStepChange?.(prevStep);
    }
  };

  const handleStepClick = (step: number) => {
    setActive(step);
    onStepChange?.(step);
  };

  const addRoutingDetail = () => {
    form.insertListItem("routingDetails", {
      move_type: "",
      from_location_code: "",
      to_location_code: "",
      from_location_name: "",
      to_location_name: "",
      carrier_code: "",
      carrier_name: "",
      etd: null,
      eta: null,
      flight_no: null,
      status: "",
    });
  };

  const removeRoutingDetail = (index: number) => {
    form.removeListItem("routingDetails", index);
  };

  const handleDraftBillOfLadingPreview = () => {
    try {
      setBolPreviewOpen(true);
      setBolPdfBlob(null);

      const bookingRecord = (jobData ?? null) as Record<string, unknown> | null;
      const selectedAgentAddress = agentAddressOptions.find(
        (option) =>
          option.value === String(form.values.destination_agent_address_id),
      )?.label;

      const { jobData: bolJobData, housingData } =
        mapOceanExportBookingToBillOfLadingData(form.values, bookingRecord, {
          destinationAgentName: destinationAgentDisplayName,
          destinationAgentAddress:
            selectedAgentAddress ||
            String(bookingRecord?.destination_agent_address ?? ""),
        });

      const defaultBranch = user?.branches?.find(
        (branch) => branch.is_default,
      ) ||
        user?.branches?.[0] || { branch_name: "CHENNAI" };
      const country = user?.country || null;

      const blobUrl = generateBillOfLadingPDF(
        bolJobData,
        housingData,
        defaultBranch,
        country,
        {
          draft: true,
          documentTitle: "SHIPPING BILL OF LADING",
          originalCountLabel: "Number of Original B/L's",
        },
      );

      setBolPreviewLabel(
        String(
          housingData.hbl_number ||
            bookingRecord?.houseno ||
            bookingRecord?.shipment_code ||
            "HBL",
        ),
      );
      setBolPreviewRowData({
        jobData: bolJobData,
        housingData,
        defaultBranch,
        country,
        draft: true,
        documentTitle: "SHIPPING BILL OF LADING",
        originalCountLabel: "Number of Original B/L's",
      });
      setBolPreviewHasUnsavedChanges(false);
      setBolPdfBlob(blobUrl);
    } catch (error) {
      console.error("Error generating draft Bill of Lading PDF:", error);
      ToastNotification({
        type: "error",
        message: "Error generating draft Bill of Lading PDF",
      });
      setBolPreviewOpen(false);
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
        documentTitle:
          typeof rowData.documentTitle === "string"
            ? rowData.documentTitle
            : undefined,
        originalCountLabel:
          typeof rowData.originalCountLabel === "string"
            ? rowData.originalCountLabel
            : undefined,
      },
    );
  };

  const handleMakeCarrierIntegration = async () => {
    const bookingId = resolveBookingPrimaryKey(jobData);
    if (!bookingId) {
      ToastNotification({
        type: "error",
        message: "Save the booking before making carrier integration.",
      });
      return;
    }
    if (
      isMaerskCarrier(form.values.carrier_code, form.values.carrier_name)
    ) {
      const maerskErrors = getMaerskBookingRequiredErrors({
        service: form.values.service,
        service_type: "export",
        origin_code: form.values.origin_code,
        destination_code: form.values.destination_code,
        etd: form.values.etd,
        eta: form.values.eta,
        receipt_type_at_origin: form.values.receipt_type_at_origin,
        delivery_type_at_destination:
          form.values.delivery_type_at_destination,
        reference: form.values.reference,
        commodity_description: form.values.commodity_description,
        gross_weight: form.values.gross_weight,
        cargo_details: form.values.cargo_details,
        shipper_name: form.values.shipper_name,
        shipper_email: form.values.shipper_email,
        consignee_name: form.values.consignee_name,
        consignee_email: form.values.consignee_email,
      });
      if (Object.keys(maerskErrors).length > 0) {
        form.setErrors(maerskErrors);
        ToastNotification({
          type: "error",
          message:
            Object.values(maerskErrors)[0] ||
            "Please fill in all Maersk required fields before carrier integration.",
        });
        return;
      }
      // Maersk fields are filled — remind once to save so the API uses latest data.
      if (!maerskSaveReminderShownRef.current) {
        maerskSaveReminderShownRef.current = true;
        ToastNotification({
          type: "warning",
          message:
            "Please save the booking once, then click Make Carrier Integration again.",
        });
        return;
      }
    }
    try {
      setIsCarrierIntegrating(true);
      const response = (await postAPICall(
        URL.carrierIntegrationBookingCreate(bookingId),
        {},
        API_HEADER,
      )) as {
        success?: boolean | string;
        message?: string;
        data?: {
          carrier_booking_reference?: string | null;
          booking_status?: string | null;
        };
      };
      const ok = response?.success === true || response?.success === "true";
      if (!ok) {
        ToastNotification({
          type: "error",
          message:
            response?.message ||
            "Failed to create booking on carrier.",
        });
        return;
      }
      const ref = response?.data?.carrier_booking_reference;
      ToastNotification({
        type: "success",
        message: ref
          ? `Carrier booking created: ${ref}`
          : response?.message || "Booking created on carrier.",
      });
    } catch (error) {
      ToastNotification({
        type: "error",
        message: getServerErrorMessage(
          error,
          "Failed to create booking on carrier.",
        ),
      });
    } finally {
      setIsCarrierIntegrating(false);
    }
  };

  const handleBolPreviewPdfRegenerated = (newBlobUrl: string) => {
    if (bolPdfBlob) {
      window.URL.revokeObjectURL(bolPdfBlob);
    }
    setBolPdfBlob(newBlobUrl);
  };

  const handleCloseBolPreview = () => {
    setBolPreviewOpen(false);
    if (bolPdfBlob) {
      window.URL.revokeObjectURL(bolPdfBlob);
    }
    setBolPdfBlob(null);
    setBolPreviewRowData(null);
    setBolPreviewHasUnsavedChanges(false);
  };

  const handleDownloadBolPdf = () => {
    if (!bolPdfBlob) return;
    const link = document.createElement("a");
    link.href = bolPdfBlob;
    link.download = `Bill-Of-Lading-${bolPreviewLabel || "HBL"}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    ToastNotification({
      type: "success",
      message: "PDF downloaded successfully",
    });
  };

  const handleOpenSendEmailForBol = () => {
    setActivePdfBlob(bolPdfBlob);
    setActiveFileName(`Bill-Of-Lading-${bolPreviewLabel || "HBL"}.pdf`);
    setActiveDocumentLabel("Draft Bill Of Lading");
    openSendEmail();
  };

  const warehouseReceiptFileLabel = String(
    jobData?.shipment_code ?? (resolveBookingPrimaryKey(jobData) || "booking"),
  );

  const handleWarehouseReceiptPreview = async () => {
    const bookingId = resolveBookingPrimaryKey(jobData);
    if (!bookingId) {
      ToastNotification({
        type: "error",
        message: "Booking ID not found for Warehouse Receipt",
      });
      return;
    }

    setWarehouseReceiptPreviewOpen(true);
    setWarehouseReceiptPdfBlob(null);
    try {
      const blob = await fetchWarehouseReceiptPdf(bookingId);
      const pdfUrl = window.URL.createObjectURL(blob);
      setWarehouseReceiptPdfBlob(pdfUrl);
    } catch (error) {
      console.error("Error fetching Warehouse Receipt PDF:", error);
      ToastNotification({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "Failed to load Warehouse Receipt PDF",
      });
      setWarehouseReceiptPreviewOpen(false);
    }
  };

  const handleWarehouseReceiptClosePreview = () => {
    setWarehouseReceiptPreviewOpen(false);
    if (warehouseReceiptPdfBlob) {
      window.URL.revokeObjectURL(warehouseReceiptPdfBlob);
    }
    setWarehouseReceiptPdfBlob(null);
  };

  const handleWarehouseReceiptDownloadPDF = () => {
    if (warehouseReceiptPdfBlob) {
      const link = document.createElement("a");
      link.href = warehouseReceiptPdfBlob;
      link.download = `Warehouse-Receipt-${warehouseReceiptFileLabel}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleOpenSendEmailForWarehouseReceipt = () => {
    setActivePdfBlob(warehouseReceiptPdfBlob);
    setActiveFileName(`Warehouse-Receipt-${warehouseReceiptFileLabel}.pdf`);
    setActiveDocumentLabel("Warehouse Receipt");
    openSendEmail();
  };

  const handleWarehouseReceiptPrint = () => {
    if (warehouseReceiptPdfBlob) {
      const win = window.open(warehouseReceiptPdfBlob, "_blank");
      if (win) win.print();
    }
  };

  return (
    <>
      {/* Events modal - single heading row, multiple data rows (like Rate Details) */}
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
            <Grid key={index} align="flex-end" gutter="sm">
              <Grid.Col span={5}>
                <Select
                  placeholder="Select event type"
                  data={eventTypeOptions}
                  value={row.eventType}
                  onChange={(value) =>
                    updateEventRow(index, "eventType", value ?? null)
                  }
                  clearable
                  searchable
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
            <Button onClick={handleSubmitEventsModal}>Add Events</Button>
          </Group>
        </Stack>
      </Modal>

      <JobDocumentsModal
        opened={bookingDocuments.documentsModalOpen}
        onClose={() => bookingDocuments.setDocumentsModalOpen(false)}
        rows={bookingDocuments.document_modal_rows}
        uploading={bookingDocuments.documentUploading}
        docTypeOptions={bookingDocuments.docTypeOptions}
        docCodeErrors={bookingDocuments.docCodeErrors}
        onAddRow={bookingDocuments.addDocumentRow}
        onUpdateRow={bookingDocuments.updateDocumentRow}
        onRemoveRow={bookingDocuments.removeDocumentRow}
        onSubmit={bookingDocuments.handleSubmitDocumentsModal}
      />

      {/* Trigger Update modal - single heading row, multiple data rows (like Rate Details) */}
      <Modal
        opened={triggerModalOpen}
        onClose={() => setTriggerModalOpen(false)}
        title="Trigger Update"
        centered
        size="70vw"
        // styles={{ content: { maxWidth: 640 } }}
      >
        <Stack gap="md">
          {form.values.trigger_modal_rows.length > 0 && (
            <Grid
              columns={12}
              gutter="sm"
              style={{ fontWeight: 600, color: "#105476" }}
            >
              <Grid.Col span={3}>
                <RequiredLabel label="Type" required={false} />
              </Grid.Col>
              <Grid.Col span={3}>
                <RequiredLabel label="Code" required={false} />
              </Grid.Col>
              <Grid.Col span={5}>
                <RequiredLabel label="Description" required={false} />
              </Grid.Col>
              <Grid.Col span={1}>
                <RequiredLabel label="Actions" required={false} />
              </Grid.Col>
            </Grid>
          )}
          {form.values.trigger_modal_rows.map((row, index) => (
            <Grid key={index} columns={12} gutter="sm" align="flex-end">
              <Grid.Col span={3}>
                <Select
                  placeholder="Select type"
                  data={triggerTypeOptions}
                  value={row.type}
                  onChange={(value) =>
                    updateTriggerRow(index, "type", value ?? null)
                  }
                  searchable
                  clearable
                />
              </Grid.Col>
              <Grid.Col span={3}>
                <Select
                  placeholder="Select code"
                  data={triggerCodeOptions}
                  value={row.code}
                  onChange={(value) => {
                    const name = value ?? null;
                    updateTriggerRow(index, "code", name);

                    const list = triggerMasterData as Array<{
                      name?: string;
                      code?: string;
                      note?: string;
                    }>;

                    if (name) {
                      const match = list.find(
                        (item) =>
                          item.name != null && String(item.name) === name,
                      );
                      if (match && match.note != null) {
                        updateTriggerRow(
                          index,
                          "description",
                          String(match.note),
                        );
                      } else {
                        updateTriggerRow(index, "description", "");
                      }
                    } else {
                      // Code cleared via clearable button – also clear description
                      updateTriggerRow(index, "description", "");
                    }
                  }}
                  searchable
                  clearable
                />
              </Grid.Col>
              <Grid.Col span={5}>
                <FormTextInput
                  placeholder="Enter description"
                  value={row.description}
                  onChange={(e) =>
                    updateTriggerRow(index, "description", e.target.value)
                  }
                />
              </Grid.Col>
              <Grid.Col
                span={1}
                style={{ display: "flex", gap: 4, marginBottom: 4 }}
              >
                {form.values.trigger_modal_rows.length > 1 && (
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    size="lg"
                    onClick={() => removeTriggerRow(index)}
                    title="Remove row"
                  >
                    <IconTrash size={18} />
                  </ActionIcon>
                )}
                {index === form.values.trigger_modal_rows.length - 1 && (
                  <ActionIcon
                    variant="light"
                    color="blue"
                    size="lg"
                    onClick={addTriggerRow}
                    title="Add row"
                  >
                    <IconPlus size={18} />
                  </ActionIcon>
                )}
              </Grid.Col>
            </Grid>
          ))}
          {form.values.trigger_modal_rows.length === 0 && (
            <Button
              variant="light"
              color="#105476"
              leftSection={<IconPlus size={16} />}
              onClick={addTriggerRow}
              fullWidth
            >
              Add Trigger
            </Button>
          )}
          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={() => setTriggerModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmitTriggerModal}>Save</Button>
          </Group>
        </Stack>
      </Modal>

      <Modal
        opened={bolPreviewOpen}
        onClose={handleCloseBolPreview}
        title={`Draft Bill Of Lading - ${bolPreviewLabel}`}
        size="xl"
        overlayProps={{
          backgroundOpacity: 0.55,
          blur: 3,
        }}
        centered
        fullScreen
        transitionProps={{ transition: "fade", duration: 200 }}
        styles={{
          body: {
            padding: 0,
            height: "100%",
          },
        }}
      >
        <Stack h="82vh" style={{ width: "100%" }}>
          {bolPdfBlob && bolPreviewRowData ? (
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
                    pdfBlobUrl={bolPdfBlob}
                    rowData={bolPreviewRowData}
                    generatePdf={regenerateBolPreviewPdf}
                    onQuotationChange={setBolPreviewRowData}
                    onPdfRegenerated={handleBolPreviewPdfRegenerated}
                    onUnsavedChangesChange={setBolPreviewHasUnsavedChanges}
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
                  onClick={handleCloseBolPreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  onClick={handleDownloadBolPdf}
                  leftSection={<IconDownload size={16} />}
                  color="#105476"
                  disabled={bolPreviewHasUnsavedChanges}
                >
                  Download PDF
                </Button>
                <Button
                  onClick={handleOpenSendEmailForBol}
                  leftSection={<IconSend size={16} />}
                  color="#105476"
                  variant="outline"
                  disabled={bolPreviewHasUnsavedChanges}
                >
                  Send Email
                </Button>
              </Group>
            </>
          ) : bolPdfBlob ? (
            <>
              <iframe
                src={bolPdfBlob}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title="Draft Bill Of Lading PDF Preview"
              />
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  onClick={handleCloseBolPreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  onClick={handleDownloadBolPdf}
                  leftSection={<IconDownload size={16} />}
                  color="#105476"
                >
                  Download PDF
                </Button>
                <Button
                  onClick={handleOpenSendEmailForBol}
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
                <Text c="dimmed">Generating draft Bill of Lading PDF...</Text>
              </Stack>
            </Center>
          )}
        </Stack>
      </Modal>

      {/* Warehouse Receipt PDF Preview Modal (LCL export edit mode; dummy data) */}
      <Modal
        opened={warehouseReceiptPreviewOpen}
        onClose={handleWarehouseReceiptClosePreview}
        title="Warehouse Receipt"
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
          {warehouseReceiptPdfBlob ? (
            <>
              <iframe
                src={warehouseReceiptPdfBlob}
                style={{
                  width: "100%",
                  height: "100%",
                  border: "none",
                  borderRadius: "8px",
                }}
                title="Warehouse Receipt Preview"
              />
              <Group
                justify="flex-end"
                p="md"
                style={{ borderTop: "1px solid #e9ecef" }}
              >
                <Button
                  variant="outline"
                  onClick={handleWarehouseReceiptClosePreview}
                  leftSection={<IconX size={16} />}
                >
                  Close
                </Button>
                <Button
                  variant="outline"
                  onClick={handleWarehouseReceiptPrint}
                  leftSection={<IconPrinter size={16} />}
                >
                  Print
                </Button>
                <Button
                  onClick={handleWarehouseReceiptDownloadPDF}
                  leftSection={<IconDownload size={16} />}
                  color="#105476"
                >
                  Download PDF
                </Button>
                <Button
                  onClick={handleOpenSendEmailForWarehouseReceipt}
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

      <Box
        style={{
          flex: 1,
          overflowY: "auto",
          borderRadius: "8px",
          backgroundColor: "#FFFFFF",
        }}
      >
        <Box style={{ padding: "24px 24px 32px" }}>
          <Group justify="space-between" mb="md">
            <Text size="md" fw={600} c="#105476">
              {active === 0
                ? "Export Booking"
                : active === 1
                  ? "Party Details"
                  : active === 2
                    ? "Cargo Details"
                    : active === 3
                      ? "Pickup & Delivery Details"
                      : "Charges & Summary"}
            </Text>
            <Menu shadow="md" width={220} position="bottom-end">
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
                      "&:hover": { backgroundColor: "#F8F9FA" },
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
                  leftSection={<IconCalendarEvent size={16} />}
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      marginBottom: "4px",
                      "&:hover": { backgroundColor: "#F8F9FA" },
                    },
                  }}
                  onClick={() => {
                    const existing = form.values.events;
                    if (existing.length > 0) {
                      form.setFieldValue("event_modal_rows", [
                        ...existing.map((e) => ({
                          eventType: e.type,
                          eventDate: e.date ? new Date(e.date) : null,
                        })),
                        { eventType: null, eventDate: null },
                      ]);
                    } else {
                      form.setFieldValue("event_modal_rows", [
                        { eventType: null, eventDate: null },
                      ]);
                    }
                    setEventsModalOpen(true);
                  }}
                >
                  Events
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconFileDescription size={16} />}
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      marginBottom: "4px",
                      "&:hover": { backgroundColor: "#F8F9FA" },
                    },
                  }}
                  onClick={() => bookingDocuments.openDocumentsModal()}
                >
                  Documents
                </Menu.Item>
                {isEditMode && (
                  <Menu.Item
                    leftSection={<IconFileInvoice size={16} />}
                    styles={{
                      item: {
                        fontFamily: "Inter",
                        fontSize: "13px",
                        fontWeight: 500,
                        borderRadius: "6px",
                        padding: "10px 12px",
                        marginBottom: "4px",
                        "&:hover": { backgroundColor: "#F8F9FA" },
                      },
                    }}
                    onClick={handleDraftBillOfLadingPreview}
                  >
                    Draft Bill of Lading
                  </Menu.Item>
                )}
                {isEditMode &&
                  form.values.service === "LCL" &&
                  resolveBookingPrimaryKey(jobData) > 0 && (
                    <Menu.Item
                      leftSection={<IconFileDescription size={16} />}
                      styles={{
                        item: {
                          fontFamily: "Inter",
                          fontSize: "13px",
                          fontWeight: 500,
                          borderRadius: "6px",
                          padding: "10px 12px",
                          marginBottom: "4px",
                          "&:hover": { backgroundColor: "#F8F9FA" },
                        },
                      }}
                      onClick={handleWarehouseReceiptPreview}
                    >
                      Warehouse Receipt
                    </Menu.Item>
                  )}
                <Menu.Item
                  leftSection={<IconBellRinging size={16} />}
                  styles={{
                    item: {
                      fontFamily: "Inter",
                      fontSize: "13px",
                      fontWeight: 500,
                      borderRadius: "6px",
                      padding: "10px 12px",
                      marginBottom: "4px",
                      "&:hover": { backgroundColor: "#F8F9FA" },
                    },
                  }}
                  onClick={() => {
                    const existing = form.values.trigger_updates;
                    if (existing.length > 0) {
                      form.setFieldValue(
                        "trigger_modal_rows",
                        existing.map((t) => ({
                          id: t.id != null ? Number(t.id) : undefined,
                          type: t.type || null,
                          code: t.code || null,
                          description: t.description || "",
                        })),
                      );
                    } else {
                      form.setFieldValue("trigger_modal_rows", [
                        {
                          id: undefined,
                          type: null,
                          code: null,
                          description: "",
                        },
                      ]);
                    }
                    setTriggerModalOpen(true);
                  }}
                >
                  Trigger Update
                </Menu.Item>
                {isEditMode && resolveBookingPrimaryKey(jobData) > 0 && (
                  <Menu.Item
                    leftSection={
                      isCarrierIntegrating ? (
                        <Loader size={14} />
                      ) : (
                        <IconSend size={16} />
                      )
                    }
                    disabled={isCarrierIntegrating}
                    styles={{
                      item: {
                        fontFamily: "Inter",
                        fontSize: "13px",
                        fontWeight: 500,
                        borderRadius: "6px",
                        padding: "10px 12px",
                        marginBottom: "4px",
                        "&:hover": { backgroundColor: "#F8F9FA" },
                      },
                    }}
                    onClick={handleMakeCarrierIntegration}
                  >
                    Make Carrier Integration
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
          </Group>
          {/* Added events / documents / trigger updates (display until submit) */}
          {/* {(form.values.events.length > 0 ||
            form.values.document_display_list.length > 0 ||
            form.values.trigger_updates.length > 0) && (
            <Box
              mb="md"
              p="sm"
              style={{
                border: "1px solid #E9ECEF",
                borderRadius: 8,
                backgroundColor: "#F8F9FA",
              }}
            >
              <Text size="xs" fw={600} c="#105476" mb="xs">
                Added until submit
              </Text>
              <Stack gap="xs">
                {form.values.events.length > 0 && (
                  <Box>
                    <Text size="xs" c="dimmed" fw={500}>
                      Events
                    </Text>
                    {form.values.events.map((e, i) => (
                      <Text key={i} size="xs" ml="sm">
                        {e.type} – {e.date || "—"}
                      </Text>
                    ))}
                  </Box>
                )}
                {form.values.document_display_list.length > 0 && (
                  <Box>
                    <Text size="xs" c="dimmed" fw={500}>
                      Documents
                    </Text>
                    {form.values.document_display_list.map((d) => (
                      <Text key={d.id} size="xs" ml="sm">
                        {d.documentName}
                        {d.userFileName ? ` (${d.userFileName})` : ""}
                      </Text>
                    ))}
                  </Box>
                )}
                {form.values.trigger_updates.length > 0 && (
                  <Box>
                    <Text size="xs" c="dimmed" fw={500}>
                      Trigger updates
                    </Text>
                    {form.values.trigger_updates.map((t, i) => (
                      <Text key={i} size="xs" ml="sm">
                        {t.type} – {t.code}
                        {t.description ? `: ${t.description}` : ""}
                      </Text>
                    ))}
                  </Box>
                )}
              </Stack>
            </Box>
          )} */}
          {/* Step 1: Export Booking */}
          {active === 0 && (
            <Box>
              {/* Export Shipment Section */}
              <Grid mb="lg">
                <Grid.Col span={4}>
                  <SearchableSelect
                    label="Customer Name"
                    required
                    apiEndpoint={URL.allCustomers}
                    placeholder="Type customer name"
                    searchFields={customerSearchFields}
                    displayFormat={customerDisplayFormat}
                    value={form.values.customer_code}
                    displayValue={form.values.customer_name}
                    returnOriginalData
                    onChange={(value, selectedData, originalData) => {
                      const newCode = value || "";
                      form.setFieldValue("customer_code", newCode);
                      form.setFieldValue(
                        "customer_name",
                        selectedData?.label || "",
                      );
                      if (!newCode) {
                        setAssignedToDisplayFromCustomer(null);
                        if (form.values.routed === "Self") {
                          form.setFieldValue(
                            "routed_by",
                            user?.full_name?.trim() || "",
                          );
                        }
                        return;
                      }
                      const assignedToDisplay =
                        originalData?.assigned_to_display != null
                          ? String(originalData.assigned_to_display).trim()
                          : "";
                      if (assignedToDisplay) {
                        setAssignedToDisplayFromCustomer(assignedToDisplay);
                        if (form.values.routed === "Self") {
                          form.setFieldValue("routed_by", assignedToDisplay);
                        }
                      } else {
                        setAssignedToDisplayFromCustomer(null);
                        if (form.values.routed === "Self") {
                          form.setFieldValue(
                            "routed_by",
                            user?.full_name?.trim() || "",
                          );
                        }
                      }
                    }}
                    error={form.errors.customer_code as string}
                    minSearchLength={3}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <Dropdown
                    label="Service"
                    placeholder="Select service"
                    searchable
                    withAsterisk
                    data={["FCL", "LCL"]}
                    value={form.values.service}
                    onChange={(value) => {
                      form.setFieldValue("service", value ?? "");
                      form.setFieldValue("cargo_details", [DEFAULT_CARGO_ROW]);
                    }}
                    error={form.errors.service}
                    readOnly={isServiceReadOnly}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <SingleDateInput
                    label="Date"
                    placeholder="YYYY-MM-DD"
                    withAsterisk
                    value={form.values.date}
                    onChange={(date) => {
                      if (!date) {
                        setScheduleQueryEtdFrom("");
                        form.setFieldValue("date", new Date());
                        return;
                      }
                      form.setFieldValue("date", date);
                      setScheduleQueryEtdFrom(toYMD(date));
                    }}
                    error={form.errors.date}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <SearchableSelect
                    label="Origin"
                    required
                    apiEndpoint={URL.portMaster}
                    placeholder="Type origin code or name"
                    searchFields={["port_code", "port_name"]}
                    displayFormat={portDisplayFormat}
                    value={form.values.origin_code}
                    displayValue={form.values.origin_name}
                    onChange={(value, selectedData) => {
                      const nextOriginCode = value || "";
                      form.setFieldValue("origin_code", nextOriginCode);
                      setScheduleQueryOriginCode(nextOriginCode);
                      form.setFieldValue(
                        "origin_name",
                        selectedData?.label || "",
                      );
                    }}
                    error={form.errors.origin_code as string}
                    minSearchLength={3}
                    additionalParams={seaTransportParams}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <SearchableSelect
                    label="Destination"
                    required
                    apiEndpoint={URL.portMaster}
                    placeholder="Type destination code or name"
                    searchFields={["port_code", "port_name"]}
                    displayFormat={portDisplayFormat}
                    value={form.values.destination_code}
                    displayValue={form.values.destination_name}
                    onChange={(value, selectedData) => {
                      const nextDestinationCode = value || "";
                      form.setFieldValue(
                        "destination_code",
                        nextDestinationCode,
                      );
                      setScheduleQueryDestinationCode(nextDestinationCode);
                      form.setFieldValue(
                        "destination_name",
                        selectedData?.label || "",
                      );
                    }}
                    error={form.errors.destination_code as string}
                    minSearchLength={3}
                    additionalParams={seaTransportParams}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <Dropdown
                    label="Shipment Terms"
                    placeholder="Select shipment terms"
                    withAsterisk
                    searchable
                    data={shipmentOptions}
                    value={form.values.shipment_terms_code}
                    onChange={(value) => {
                      applyShipmentTermsSelection(
                        form.setFieldValue,
                        termsOfShipment,
                        value,
                      );
                    }}
                    error={form.errors.shipment_terms_code as string}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <Dropdown
                    label="Freight"
                    searchable
                    placeholder="Select freight"
                    withAsterisk
                    data={["Prepaid", "Collect"]}
                    {...form.getInputProps("freight")}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <Dropdown
                    label="Routed"
                    placeholder="Select routed"
                    withAsterisk
                    searchable
                    data={["Self", "Agent"]}
                    {...form.getInputProps("routed")}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  {form.values.routed === "Self" ? (
                    salespersonsData.length > 0 ? (
                      <Dropdown
                        label="Routed By"
                        placeholder="Select salesperson"
                        searchable
                        withAsterisk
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
                        placeholder="Enter routed by"
                        withAsterisk
                        {...form.getInputProps("routed_by")}
                        error={form.errors.routed_by}
                      />
                    )
                  ) : form.values.routed === "Agent" ? (
                    <SearchableSelect
                      label="Routed By"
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
                      required
                    />
                  ) : (
                    <FormTextInput
                      label="Routed By"
                      placeholder="Enter routed by"
                      withAsterisk
                      {...form.getInputProps("routed_by")}
                      error={form.errors.routed_by}
                    />
                  )}
                </Grid.Col>
                <Grid.Col span={4}>
                  <FormTextInput
                    label="Customer Service Name"
                    placeholder="Enter customer service name"
                    withAsterisk
                    value={form.values.customer_service_name}
                    onChange={(e) => {
                      const formattedValue = toTitleCase(e.target.value);
                      form.setFieldValue(
                        "customer_service_name",
                        formattedValue,
                      );
                    }}
                    error={form.errors.customer_service_name}
                  />
                </Grid.Col>
                {(form.values.service === "AIR" ||
                  form.values.service === "FCL") && (
                  <Grid.Col span={4}>
                    <Radio.Group
                      label="Direct"
                      value={form.values.is_direct ? "true" : "false"}
                      onChange={(value) =>
                        form.setFieldValue("is_direct", value === "true")
                      }
                      styles={{
                        root: {
                          fontFamily: "Inter",
                        },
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
                )}
                {form.values.service === "LCL" && (
                  <Grid.Col span={4}>
                    <Radio.Group
                      label="Coload"
                      value={form.values.is_coload ? "true" : "false"}
                      onChange={(value) =>
                        form.setFieldValue("is_coload", value === "true")
                      }
                      styles={{
                        root: {
                          fontFamily: "Inter",
                        },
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
                )}
              </Grid>

              <Divider my="lg" />

              {/* Ocean Schedule Section */}
              <Text size="md" fw={600} mb="md" c="#105476">
                Ocean Schedule
              </Text>
              <Grid mb="lg">
                <Grid.Col span={4}>
                  <Dropdown
                    label="Schedule ID"
                    placeholder="Select schedule"
                    searchable
                    clearable
                    data={scheduleOptions}
                    value={form.values.schedule_id || null}
                    rightSection={
                      isFetchingSchedules ? <Loader size={14} /> : undefined
                    }
                    onChange={(value) => {
                      const selectedId = value || "";
                      if (!selectedId) {
                        form.setFieldValue("schedule_id", "");
                        return;
                      }

                      applyScheduleSelection(selectedId);
                    }}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <OceanBookingCarrierSelect
                    value={form.values.carrier_code}
                    displayValue={form.values.carrier_name}
                    onChange={(value, selectedData) => {
                      form.setFieldValue("carrier_code", value || "");
                      form.setFieldValue(
                        "carrier_name",
                        parseCarrierNameFromLabel(selectedData?.label || ""),
                      );
                    }}
                    error={form.errors.carrier_code as string}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <FormTextInput
                    label="Vessel Name"
                    placeholder="Enter vessel name"
                    format="normal"
                    {...form.getInputProps("vessel_name")}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <FormTextInput
                    label="Voyage Number"
                    placeholder="Enter voyage number"
                    format="capital"
                    {...form.getInputProps("voyage_no")}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <SingleDateInput
                    label="ETD (Estimated Time of Departure)"
                    placeholder="YYYY-MM-DD"
                    value={form.values.etd ?? undefined}
                    onChange={(date) => {
                      form.setFieldValue("etd", date ?? null);
                    }}
                    error={form.errors.etd}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <SingleDateInput
                    label="ETA (Estimated Time of Arrival)"
                    placeholder="YYYY-MM-DD"
                    value={form.values.eta ?? undefined}
                    onChange={(date) => {
                      form.setFieldValue("eta", date ?? null);
                    }}
                    error={form.errors.eta}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <Select
                    label="Receipt Type at Origin"
                    placeholder="CY / SD / CFS"
                    clearable
                    data={[...MAERSK_RECEIPT_DELIVERY_OPTIONS]}
                    value={form.values.receipt_type_at_origin || null}
                    onChange={(value) =>
                      form.setFieldValue(
                        "receipt_type_at_origin",
                        value || "",
                      )
                    }
                    error={form.errors.receipt_type_at_origin}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <Select
                    label="Delivery Type at Destination"
                    placeholder="CY / SD / CFS"
                    clearable
                    data={[...MAERSK_RECEIPT_DELIVERY_OPTIONS]}
                    value={form.values.delivery_type_at_destination || null}
                    onChange={(value) =>
                      form.setFieldValue(
                        "delivery_type_at_destination",
                        value || "",
                      )
                    }
                    error={form.errors.delivery_type_at_destination}
                  />
                </Grid.Col>
                <Grid.Col span={4}>
                  <FormTextInput
                    label="Service Contract / Quotation"
                    placeholder="Enter service contract or quotation reference"
                    format="normal"
                    {...form.getInputProps("reference")}
                  />
                </Grid.Col>
              </Grid>

              <Divider my="lg" />

              {/* Routing Details Section */}
              <Text size="md" fw={600} mb="md" c="#105476">
                Routings Details
              </Text>
              <Grid
                mb="sm"
                style={{
                  fontWeight: 600,
                  color: "#105476",
                }}
                gutter="sm"
              >
                <Grid.Col span={1.25}>
                  <RequiredLabel label="Move Type" required={false} />
                </Grid.Col>
                <Grid.Col span={1.25}>
                  <RequiredLabel label="From" required={false} />
                </Grid.Col>
                <Grid.Col span={1.25}>
                  <RequiredLabel label="To" required={false} />
                </Grid.Col>
                <Grid.Col span={1.5}>
                  <RequiredLabel label="ETD" required={false} />
                </Grid.Col>
                <Grid.Col span={1.5}>
                  <RequiredLabel label="ETA" required={false} />
                </Grid.Col>
                <Grid.Col span={1.5}>
                  <RequiredLabel label="Carrier" required={false} />
                </Grid.Col>
                <Grid.Col span={1.5}>
                  <RequiredLabel
                    label={
                      form.values.routingDetails[0]?.move_type === "AIR"
                        ? "Flight Number"
                        : form.values.routingDetails[0]?.move_type === "SEA"
                          ? "Voyage Number"
                          : form.values.routingDetails[0]?.move_type === "ROAD"
                            ? "Truck Number"
                            : form.values.routingDetails[0]?.move_type ===
                                "RAIL"
                              ? "Rail Number"
                              : "Transport Number"
                    }
                    required={false}
                  />
                </Grid.Col>
                <Grid.Col span={1.25}>
                  <RequiredLabel label="Status" required={false} />
                </Grid.Col>
                <Grid.Col span={1}>
                  <RequiredLabel label="Actions" required={false} />
                </Grid.Col>
              </Grid>
              <Stack gap="sm">
                {form.values.routingDetails.map((_, index) => (
                  <Box key={index}>
                    <Grid gutter="sm">
                      <Grid.Col span={1.25}>
                        <Dropdown
                          data={["SEA", "AIR", "ROAD", "RAIL"]}
                          placeholder="Select move type"
                          searchable
                          value={
                            form.values.routingDetails[index]?.move_type || ""
                          }
                          onChange={(value) => {
                            const previousMoveType =
                              form.values.routingDetails[index]?.move_type;
                            form.setFieldValue(
                              `routingDetails.${index}.move_type`,
                              value || "",
                            );
                            if (value && value !== previousMoveType) {
                              form.setFieldValue(
                                `routingDetails.${index}.from_location_code`,
                                "",
                              );
                              form.setFieldValue(
                                `routingDetails.${index}.to_location_code`,
                                "",
                              );
                              form.setFieldValue(
                                `routingDetails.${index}.carrier_code`,
                                "",
                              );
                              form.setFieldValue(
                                `routingDetails.${index}.from_location_name`,
                                "",
                              );
                              form.setFieldValue(
                                `routingDetails.${index}.to_location_name`,
                                "",
                              );
                              form.setFieldValue(
                                `routingDetails.${index}.carrier_name`,
                                "",
                              );
                            }
                          }}
                          error={
                            form.errors[
                              `routingDetails.${index}.move_type`
                            ] as string
                          }
                        />
                      </Grid.Col>
                      <Grid.Col span={1.25}>
                        <SearchableSelect
                          placeholder="Type from location code or name"
                          apiEndpoint={URL.portMaster}
                          searchFields={["port_code", "port_name"]}
                          displayFormat={(item: Record<string, unknown>) => ({
                            value: String(item.port_code),
                            label: `${item.port_name} (${item.port_code})`,
                          })}
                          value={
                            form.values.routingDetails[index]
                              ?.from_location_code || ""
                          }
                          displayValue={
                            form.values.routingDetails[index]
                              ?.from_location_name &&
                            form.values.routingDetails[index]
                              ?.from_location_code
                              ? `${form.values.routingDetails[index].from_location_name} (${form.values.routingDetails[index].from_location_code})`
                              : undefined
                          }
                          onChange={(value, selectedData) => {
                            form.setFieldValue(
                              `routingDetails.${index}.from_location_code`,
                              value || "",
                            );
                            form.setFieldValue(
                              `routingDetails.${index}.from_location_name`,
                              selectedData?.label || "",
                            );
                          }}
                          minSearchLength={3}
                          additionalParams={
                            getTransportMode(
                              form.values.routingDetails[index]?.move_type,
                            )
                              ? {
                                  transport_mode: getTransportMode(
                                    form.values.routingDetails[index]
                                      ?.move_type,
                                  )!,
                                }
                              : undefined
                          }
                        />
                      </Grid.Col>
                      <Grid.Col span={1.25}>
                        <SearchableSelect
                          placeholder="Type to location code or name"
                          apiEndpoint={URL.portMaster}
                          searchFields={["port_code", "port_name"]}
                          displayFormat={(item: Record<string, unknown>) => ({
                            value: String(item.port_code),
                            label: `${item.port_name} (${item.port_code})`,
                          })}
                          value={
                            form.values.routingDetails[index]
                              ?.to_location_code || ""
                          }
                          displayValue={
                            form.values.routingDetails[index]
                              ?.to_location_name &&
                            form.values.routingDetails[index]?.to_location_code
                              ? `${form.values.routingDetails[index].to_location_name} (${form.values.routingDetails[index].to_location_code})`
                              : undefined
                          }
                          onChange={(value, selectedData) => {
                            form.setFieldValue(
                              `routingDetails.${index}.to_location_code`,
                              value || "",
                            );
                            form.setFieldValue(
                              `routingDetails.${index}.to_location_name`,
                              selectedData?.label || "",
                            );
                          }}
                          minSearchLength={3}
                          additionalParams={
                            getTransportMode(
                              form.values.routingDetails[index]?.move_type,
                            )
                              ? {
                                  transport_mode: getTransportMode(
                                    form.values.routingDetails[index]
                                      ?.move_type,
                                  )!,
                                }
                              : undefined
                          }
                        />
                      </Grid.Col>
                      <Grid.Col span={1.5}>
                        <SingleDateInput
                          placeholder="YYYY-MM-DD"
                          value={
                            form.values.routingDetails[index]?.etd ?? undefined
                          }
                          onChange={(date) => {
                            form.setFieldValue(
                              `routingDetails.${index}.etd`,
                              date ?? null,
                            );
                          }}
                        />
                      </Grid.Col>
                      <Grid.Col span={1.5}>
                        <SingleDateInput
                          placeholder="YYYY-MM-DD"
                          value={
                            form.values.routingDetails[index]?.eta ?? undefined
                          }
                          onChange={(date) => {
                            form.setFieldValue(
                              `routingDetails.${index}.eta`,
                              date ?? null,
                            );
                          }}
                        />
                      </Grid.Col>
                      <Grid.Col span={1.5}>
                        <SearchableSelect
                          placeholder="Type carrier name"
                          apiEndpoint={URL.carrier}
                          searchFields={["carrier_code", "carrier_name"]}
                          displayFormat={carrierDisplayFormat}
                          value={
                            form.values.routingDetails[index]?.carrier_code ||
                            ""
                          }
                          displayValue={formatCarrierDisplayValue(
                            form.values.routingDetails[index]?.carrier_name,
                            form.values.routingDetails[index]?.carrier_code,
                          )}
                          onChange={(value, selectedData) => {
                            form.setFieldValue(
                              `routingDetails.${index}.carrier_code`,
                              value || "",
                            );
                            form.setFieldValue(
                              `routingDetails.${index}.carrier_name`,
                              parseCarrierNameFromLabel(
                                selectedData?.label || "",
                              ),
                            );
                          }}
                          error={
                            form.errors[
                              `routingDetails.${index}.carrier_code`
                            ] as string
                          }
                          minSearchLength={2}
                          additionalParams={
                            getTransportMode(
                              form.values.routingDetails[index]?.move_type,
                            )
                              ? {
                                  transport_mode: getTransportMode(
                                    form.values.routingDetails[index]
                                      ?.move_type,
                                  )!,
                                }
                              : undefined
                          }
                        />
                      </Grid.Col>
                      <Grid.Col span={1.5}>
                        <FormTextInput
                          placeholder={
                            form.values.routingDetails[index]?.move_type ===
                            "AIR"
                              ? "Enter flight number"
                              : form.values.routingDetails[index]?.move_type ===
                                  "SEA"
                                ? "Enter voyage number"
                                : form.values.routingDetails[index]
                                      ?.move_type === "ROAD"
                                  ? "Enter truck number"
                                  : form.values.routingDetails[index]
                                        ?.move_type === "RAIL"
                                    ? "Enter rail number"
                                    : "Enter transport number"
                          }
                          {...form.getInputProps(
                            `routingDetails.${index}.flight_no`,
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={1.25}>
                        <Dropdown
                          data={["Active", "Inactive", "Pending", "Completed"]}
                          placeholder="Select status"
                          searchable
                          {...form.getInputProps(
                            `routingDetails.${index}.status`,
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={1}>
                        <Group gap="xs">
                          {form.values.routingDetails.length - 1 === index && (
                            <Button
                              variant="light"
                              color="#105476"
                              size="sm"
                              px={12}
                              onClick={addRoutingDetail}
                            >
                              <IconPlus size={14} />
                            </Button>
                          )}
                          {form.values.routingDetails.length > 1 && (
                            <Button
                              variant="light"
                              color="red"
                              size="sm"
                              px={12}
                              onClick={() => removeRoutingDetail(index)}
                            >
                              <IconTrash size={14} />
                            </Button>
                          )}
                        </Group>
                      </Grid.Col>
                    </Grid>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}

          {/* Step 2: Party Details */}
          {active === 1 && (
            <Box>
              {/* Shipper Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Shipper Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={6}>
                  <CustomerNameSelect
                    label="Shipper Name"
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
                    displayValue={shipperDisplayName}
                    allowFreeText={isForwarderSelected()}
                    showNewCustomerDetailsAction={false}
                    selectionType={shipperSelection.selectionType}
                    onCustomerChange={handleShipperCustomerChange}
                    returnOriginalData={true}
                    error={form.errors.shipper_code as string}
                    minSearchLength={2}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <FormTextInput
                    label="Shipper E-mail ID"
                    placeholder="Enter email address"
                    format="normal"
                    {...form.getInputProps("shipper_email")}
                  />
                </Grid.Col>
                <Grid.Col span={12}>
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
                      form.setFieldValue(
                        "shipper_address_id",
                        option?.id != null ? Number(option.id) || 0 : 0,
                      );
                      if (option?.email) {
                        form.setFieldValue("shipper_email", option.email);
                      } else if (!next) {
                        form.setFieldValue("shipper_email", "");
                      }
                    }}
                    error={
                      form.errors.shipper_address_id ||
                      form.errors.shipper_address
                    }
                  />
                </Grid.Col>
              </Grid>

              <Divider my="md" />

              {/* Consignee Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Consignee Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={6}>
                  {consigneeHasResults === false &&
                  consigneeSearch.trim().length >= 2 ? (
                    <FormTextInput
                      ref={consigneeTextRef}
                      label="Consignee Name"
                      placeholder="Enter consignee name"
                      value={form.values.consignee_name || consigneeSearch}
                      onChange={(e) => {
                        const v = toTitleCase(e.currentTarget.value);
                        setConsigneeSearch(v);
                        form.setFieldValue("consignee_name", v);
                        form.setFieldValue("consignee_code", "");
                        if (!v.trim()) {
                          form.setFieldValue("consignee_address", "");
                          form.setFieldValue("consignee_address_id", 0);
                          form.setFieldValue("consignee_email", "");
                          setConsigneeAddressOptions([]);
                          setConsigneeAddressCustom(false);
                          setConsigneeAddressSearch("");
                        }
                      }}
                    />
                  ) : (
                    <Select
                      ref={consigneeSelectRef}
                      label="Consignee Name"
                      placeholder="Select or search consignee"
                      searchable
                      clearable
                      data={consigneeOptions}
                      searchValue={consigneeSearch}
                      onSearchChange={(value) => {
                        const v = toTitleCase(value);
                        setConsigneeSearch(v);
                        setConsigneeHasResults(null);
                        debouncedConsigneeSearch(v);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Tab" && consigneeIsSearching) {
                          e.preventDefault();
                        }
                      }}
                      value={form.values.consignee_code || ""}
                      onChange={(value) => {
                        if (!value) {
                          form.setFieldValue("consignee_code", "");
                          form.setFieldValue("consignee_name", "");
                          form.setFieldValue("consignee_address", "");
                          form.setFieldValue("consignee_address_id", 0);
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
                        form.setFieldValue("consignee_code", value);
                        form.setFieldValue("consignee_name", toTitleCase(name));
                        form.setFieldValue(
                          "consignee_address",
                          primaryAddr?.value || "",
                        );
                        form.setFieldValue("consignee_address_id", 0);
                        form.setFieldValue(
                          "consignee_email",
                          primaryAddr?.email || "",
                        );
                        setConsigneeAddressSearch(primaryAddr?.value || "");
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
                    />
                  )}
                </Grid.Col>
                <Grid.Col span={6}>
                  <FormTextInput
                    label="Consignee Email Id"
                    placeholder="Enter email address"
                    format="normal"
                    {...form.getInputProps("consignee_email")}
                  />
                </Grid.Col>
                <Grid.Col span={12}>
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
                      form.setFieldValue(
                        "consignee_address_id",
                        option?.id != null ? Number(option.id) || 0 : 0,
                      );
                      if (option?.email) {
                        form.setFieldValue("consignee_email", option.email);
                      } else if (!next) {
                        form.setFieldValue("consignee_email", "");
                      }
                    }}
                    error={
                      form.errors.consignee_address_id ||
                      form.errors.consignee_address
                    }
                  />
                </Grid.Col>
              </Grid>
              <Divider my="md" />

              {/* Forwarder Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Forwarder Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={6}>
                  <SearchableSelect
                    label="Forwarder Name"
                    placeholder="Type forwarder name"
                    apiEndpoint={URL.forwarder}
                    searchFields={["customer_name", "customer_code"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.customer_code),
                      label: String(item.customer_name),
                    })}
                    value={form.values.forwarder_code}
                    displayValue={forwarderDisplayName}
                    onChange={(value, selectedData, originalData) => {
                      const newValue = value || "";
                      form.setFieldValue("forwarder_code", newValue);

                      if (!newValue) {
                        setForwarderDisplayName(null);
                        setForwarderAddressOptions([]);
                        form.setFieldValue("forwarder_address_id", 0);
                        form.setFieldValue("forwarder_address", "");
                        form.setFieldValue("forwarder_email", "");
                        // Free-text / temp shipper is only allowed with a forwarder — clear it.
                        // Keep master-selected shipper.
                        if (isNewCustomerSelection(shipperSelection)) {
                          clearFreeTextShipper();
                        }
                        return;
                      }

                      if (selectedData) {
                        setForwarderDisplayName(selectedData.label);
                      }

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
                        const addressOptions = addressesData.map((addr) => ({
                          value: addr.address,
                          label: addr.address,
                          email: addr.email || "",
                          id: addr.id,
                        }));
                        setForwarderAddressOptions(addressOptions);

                        const primary = addressesData?.find(
                          (a) =>
                            String(a.address_type || "").toUpperCase() ===
                            "PRIMARY",
                        );
                        if (primary) {
                          form.setFieldValue(
                            "forwarder_address_id",
                            primary.id,
                          );
                          form.setFieldValue(
                            "forwarder_address",
                            primary.address ?? "",
                          );
                          form.setFieldValue(
                            "forwarder_email",
                            primary.email ?? "",
                          );
                        } else {
                          form.setFieldValue("forwarder_address_id", 0);
                          form.setFieldValue("forwarder_address", "");
                          form.setFieldValue("forwarder_email", "");
                        }
                      }

                      requestAnimationFrame(() => {
                        forwarderEmailRef.current?.focus({
                          preventScroll: true,
                        });
                      });
                    }}
                    returnOriginalData={true}
                    error={form.errors.forwarder_code as string}
                    minSearchLength={2}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <FormTextInput
                    ref={forwarderEmailRef}
                    label="Forwarder Email Id"
                    placeholder="Enter email address"
                    format="normal"
                    {...form.getInputProps("forwarder_email")}
                  />
                </Grid.Col>
                <Grid.Col span={12}>
                  <PartyAddressField
                    label="Forwarder Address"
                    placeholder="Enter forwarder address"
                    selectPlaceholder="Select forwarder address"
                    value={form.values.forwarder_address || ""}
                    options={forwarderAddressOptions}
                    partyKey={form.values.forwarder_code || ""}
                    onChange={(next, option) => {
                      form.setFieldValue("forwarder_address", next);
                      form.setFieldValue(
                        "forwarder_address_id",
                        option?.id != null ? Number(option.id) || 0 : 0,
                      );
                      if (option?.email) {
                        form.setFieldValue("forwarder_email", option.email);
                      } else if (!next) {
                        form.setFieldValue("forwarder_email", "");
                      }
                    }}
                    error={
                      form.errors.forwarder_address_id ||
                      form.errors.forwarder_address
                    }
                  />
                </Grid.Col>
              </Grid>
              <Divider my="md" />

              {/* Destination Agent Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Destination Agent Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={6}>
                  <SearchableSelect
                    label="Destination Agent Name"
                    placeholder="Type destination agent name"
                    apiEndpoint={URL.agent}
                    searchFields={["customer_name", "customer_code"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.customer_code),
                      label: String(item.customer_name),
                    })}
                    value={form.values.destination_agent_code}
                    displayValue={destinationAgentDisplayName}
                    onChange={(value, selectedData, originalData) => {
                      const newValue = value || "";
                      form.setFieldValue("destination_agent_code", newValue);

                      if (!newValue) {
                        setDestinationAgentDisplayName(null);
                        setAgentAddressOptions([]);
                        form.setFieldValue("destination_agent_address_id", 0);
                        form.setFieldValue("destination_agent_address", "");
                        form.setFieldValue("destination_agent_address", "");
                        form.setFieldValue("destination_agent_email", "");
                        return;
                      }

                      if (selectedData) {
                        setDestinationAgentDisplayName(selectedData.label);
                      }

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
                        const addressOptions = addressesData.map((addr) => ({
                          value: addr.address,
                          label: addr.address,
                          email: addr.email || "",
                          id: addr.id,
                        }));
                        setAgentAddressOptions(addressOptions);

                        const primary = addressesData?.find(
                          (a) =>
                            String(a.address_type || "").toUpperCase() ===
                            "PRIMARY",
                        );
                        if (primary) {
                          form.setFieldValue(
                            "destination_agent_address_id",
                            primary.id,
                          );
                          form.setFieldValue(
                            "destination_agent_address",
                            primary.address ?? "",
                          );
                          form.setFieldValue(
                            "destination_agent_email",
                            primary.email ?? "",
                          );
                        } else {
                          form.setFieldValue("destination_agent_address_id", 0);
                          form.setFieldValue("destination_agent_address", "");
                          form.setFieldValue("destination_agent_email", "");
                        }
                      }
                    }}
                    returnOriginalData={true}
                    error={form.errors.destination_agent_code as string}
                    minSearchLength={2}
                    // required
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <FormTextInput
                    label="Destination Agent Email Id"
                    placeholder="Enter email address"
                    format="normal"
                    {...form.getInputProps("destination_agent_email")}
                  />
                </Grid.Col>
                <Grid.Col span={12}>
                  <PartyAddressField
                    label="Destination Agent Address"
                    placeholder="Enter agent address"
                    selectPlaceholder="Select agent address"
                    value={form.values.destination_agent_address || ""}
                    options={agentAddressOptions}
                    partyKey={form.values.destination_agent_code || ""}
                    onChange={(next, option) => {
                      form.setFieldValue("destination_agent_address", next);
                      form.setFieldValue(
                        "destination_agent_address_id",
                        option?.id != null ? Number(option.id) || 0 : 0,
                      );
                      if (option?.email) {
                        form.setFieldValue(
                          "destination_agent_email",
                          option.email,
                        );
                      } else if (!next) {
                        form.setFieldValue("destination_agent_email", "");
                      }
                    }}
                    error={
                      form.errors.destination_agent_address_id ||
                      form.errors.destination_agent_address
                    }
                  />
                </Grid.Col>
              </Grid>
              <Divider my="md" />

              {/* Billing Customer Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Billing Customer Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={4}>
                  <SearchableSelect
                    label="Billing Customer Name"
                    placeholder="Type billing customer name"
                    apiEndpoint={URL.customer}
                    searchFields={["customer_name", "customer_code"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.customer_code),
                      label: String(item.customer_name),
                    })}
                    value={form.values.billing_customer_code}
                    displayValue={billingCustomerDisplayName}
                    onChange={(value, selectedData, originalData) => {
                      const newValue = value || "";
                      form.setFieldValue("billing_customer_code", newValue);

                      if (!newValue) {
                        setBillingCustomerDisplayName(null);
                        setBillingCustomerAddressOptions([]);
                        form.setFieldValue("billing_customer_address_id", 0);
                        form.setFieldValue("billing_customer_address", "");
                        form.setFieldValue("billing_customer_address", "");
                        return;
                      }

                      if (selectedData) {
                        setBillingCustomerDisplayName(selectedData.label);
                      }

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
                        const addressOptions = addressesData.map((addr) => ({
                          value: addr.address,
                          label: addr.address,
                          email: addr.email || "",
                          id: addr.id,
                        }));
                        setBillingCustomerAddressOptions(addressOptions);

                        const primary = addressesData?.find(
                          (a) =>
                            String(a.address_type || "").toUpperCase() ===
                            "PRIMARY",
                        );
                        if (primary) {
                          form.setFieldValue(
                            "billing_customer_address_id",
                            primary.id,
                          );
                          form.setFieldValue(
                            "billing_customer_address",
                            primary.address ?? "",
                          );
                        } else {
                          form.setFieldValue("billing_customer_address_id", 0);
                          form.setFieldValue("billing_customer_address", "");
                        }
                      }
                    }}
                    returnOriginalData={true}
                    error={form.errors.billing_customer_code as string}
                    minSearchLength={2}
                    // required
                  />
                </Grid.Col>
                <Grid.Col span={8}>
                  <PartyAddressField
                    label="Billing Customer Address"
                    placeholder="Enter billing address"
                    selectPlaceholder="Select billing address"
                    value={form.values.billing_customer_address || ""}
                    options={billingCustomerAddressOptions}
                    partyKey={form.values.billing_customer_code || ""}
                    onChange={(next, option) => {
                      form.setFieldValue("billing_customer_address", next);
                      form.setFieldValue(
                        "billing_customer_address_id",
                        option?.id != null ? Number(option.id) || 0 : 0,
                      );
                    }}
                    error={
                      form.errors.billing_customer_address_id ||
                      form.errors.billing_customer_address
                    }
                  />
                </Grid.Col>
              </Grid>
              <Divider my="md" />

              {/* Notify Customer 1 Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Notify Customer 1 Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={6}>
                  {notifyCustomerHasResults === false &&
                  notifyCustomerSearch.trim().length >= 2 ? (
                    <FormTextInput
                      ref={notify1TextRef}
                      label="Notify Customer 1 Name"
                      placeholder="Enter notify customer name"
                      value={
                        notifyCustomerSearch || notifyCustomerDisplayName || ""
                      }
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
                    />
                  ) : (
                    <Select
                      ref={notify1SelectRef}
                      label="Notify Customer 1 Name"
                      placeholder="Select or search notify customer"
                      searchable
                      clearable
                      data={notifyCustomerOptions}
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
                      searchValue={notifyCustomerSearch}
                      onSearchChange={(value) => {
                        const v = toTitleCase(value);
                        setNotifyCustomerSearch(v);
                        setNotifyCustomerHasResults(null);
                        debouncedNotifyCustomerSearch(v);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Tab" && notifyCustomerIsSearching) {
                          e.preventDefault();
                        }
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
                          (original as any).customer_name || "",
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
                        form.setFieldValue(
                          "notify1_customer_address",
                          primaryAddr?.value || "",
                        );
                        setNotifyCustomerAddressSearch(
                          primaryAddr?.value || "",
                        );
                        setNotifyCustomerSearch(name);
                        setNotifyCustomerSelectedId(value);
                      }}
                      nothingFoundMessage="No notify customer found - type to enter new"
                    />
                  )}
                </Grid.Col>
                <Grid.Col span={6}>
                  <FormTextInput
                    label="Notify Customer 1 Email Id"
                    placeholder="Enter email address"
                    format="normal"
                    {...form.getInputProps("notify1_customer_email")}
                  />
                </Grid.Col>
                <Grid.Col span={12}>
                  <PartyAddressField
                    label="Notify Customer 1 Address"
                    placeholder="Enter notify address"
                    selectPlaceholder="Select notify address"
                    value={form.values.notify1_customer_address || ""}
                    options={notifyCustomerAddressOptions}
                    partyKey={
                      form.values.notify1_customer_name ||
                      notifyCustomerSelectedId ||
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
                    }}
                    error={form.errors.notify1_customer_address}
                  />
                </Grid.Col>
              </Grid>
              <Divider my="md" />

              {/* Notify Customer 2 Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Notify Customer 2 Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={6}>
                  {notify2CustomerHasResults === false &&
                  notify2CustomerSearch.trim().length >= 2 ? (
                    <FormTextInput
                      ref={notify2TextRef}
                      label="Notify Customer 2 Name"
                      placeholder="Enter notify customer name"
                      value={
                        notify2CustomerSearch ||
                        notify2CustomerDisplayName ||
                        ""
                      }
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
                    />
                  ) : (
                    <Select
                      ref={notify2SelectRef}
                      label="Notify Customer 2 Name"
                      placeholder="Select or search notify customer"
                      searchable
                      clearable
                      data={notify2CustomerOptions}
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
                      searchValue={notify2CustomerSearch}
                      onSearchChange={(value) => {
                        const v = toTitleCase(value);
                        setNotify2CustomerSearch(v);
                        setNotify2CustomerHasResults(null);
                        debouncedNotify2CustomerSearch(v);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Tab" && notify2CustomerIsSearching) {
                          e.preventDefault();
                        }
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
                          (original as any).customer_name || "",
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
                        form.setFieldValue(
                          "notify2_customer_address",
                          primaryAddr?.value || "",
                        );
                        setNotify2CustomerAddressSearch(
                          primaryAddr?.value || "",
                        );
                        setNotify2CustomerSearch(name);
                        setNotify2CustomerSelectedId(value);
                      }}
                      nothingFoundMessage="No notify customer found - type to enter new"
                    />
                  )}
                </Grid.Col>
                <Grid.Col span={6}>
                  <FormTextInput
                    label="Notify Customer 2 Email Id"
                    placeholder="Enter email address"
                    format="normal"
                    {...form.getInputProps("notify2_customer_email")}
                  />
                </Grid.Col>
                <Grid.Col span={12}>
                  <PartyAddressField
                    label="Notify Customer 2 Address"
                    placeholder="Enter notify address"
                    selectPlaceholder="Select notify address"
                    value={form.values.notify2_customer_address || ""}
                    options={notify2CustomerAddressOptions}
                    partyKey={
                      form.values.notify2_customer_name ||
                      notify2CustomerSelectedId ||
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
                    }}
                    error={form.errors.notify2_customer_address}
                  />
                </Grid.Col>
              </Grid>
              <Divider my="md" />

              {/* CHA Details */}
              <Text size="sm" fw={500} mb="sm" c="#105476">
                CHA Details
              </Text>
              <Grid mb="md">
                <Grid.Col span={4}>
                  <SearchableSelect
                    label="CHA Name"
                    placeholder="Type CHA name"
                    apiEndpoint={URL.cha}
                    searchFields={["customer_name", "customer_code"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.customer_code),
                      label: String(item.customer_name),
                    })}
                    value={form.values.cha_code}
                    displayValue={chaDisplayName}
                    onChange={(value, selectedData, originalData) => {
                      const newValue = value || "";
                      form.setFieldValue("cha_code", newValue);

                      if (!newValue) {
                        setChaDisplayName(null);
                        setChaAddressOptions([]);
                        form.setFieldValue("cha_address_id", 0);
                        form.setFieldValue("cha_address", "");
                        form.setFieldValue("cha_address", "");
                        return;
                      }

                      if (selectedData) {
                        setChaDisplayName(selectedData.label);
                      }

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
                        const addressOptions = addressesData.map((addr) => ({
                          value: addr.address,
                          label: addr.address,
                          email: addr.email || "",
                          id: addr.id,
                        }));
                        setChaAddressOptions(addressOptions);

                        const primary = addressesData?.find(
                          (a) =>
                            String(a.address_type || "").toUpperCase() ===
                            "PRIMARY",
                        );
                        if (primary) {
                          form.setFieldValue("cha_address_id", primary.id);
                          form.setFieldValue(
                            "cha_address",
                            primary.address ?? "",
                          );
                        } else {
                          form.setFieldValue("cha_address_id", 0);
                        }
                      }
                    }}
                    returnOriginalData={true}
                    error={form.errors.cha_code as string}
                    minSearchLength={2}
                  />
                </Grid.Col>
                <Grid.Col span={8}>
                  <PartyAddressField
                    label="CHA Address"
                    placeholder="Enter CHA address"
                    selectPlaceholder="Select CHA address"
                    value={form.values.cha_address || ""}
                    options={chaAddressOptions}
                    partyKey={form.values.cha_code || ""}
                    onChange={(next, option) => {
                      form.setFieldValue("cha_address", next);
                      form.setFieldValue(
                        "cha_address_id",
                        option?.id != null ? Number(option.id) || 0 : 0,
                      );
                    }}
                    error={
                      form.errors.cha_address_id || form.errors.cha_address
                    }
                  />
                </Grid.Col>
              </Grid>
            </Box>
          )}

          {/* Step 3: Cargo Details */}
          {active === 2 && (
            <Box>
              {/* Common Fields */}
              <Grid mb="xl">
                <Grid.Col span={6}>
                  <FormTextArea
                    label="Commodity Description"
                    placeholder="Enter commodity description"
                    minRows={3}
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
                    placeholder="Enter marks and numbers"
                    minRows={3}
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
                <Grid.Col span={form.values.is_hazardous ? 1.5 : 6}>
                  <Radio.Group
                    label="Hazardous Cargo"
                    value={form.values.is_hazardous ? "true" : "false"}
                    onChange={(value) => {
                      const haz = value === "true";
                      form.setFieldValue("is_hazardous", haz);
                      if (!haz) {
                        form.setFieldValue("un_no", "");
                        form.setFieldValue("class_name", "");
                        form.setFieldValue("pkg_group", "");
                      }
                    }}
                    styles={{
                      root: {
                        fontFamily: "Inter",
                      },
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
                {form.values.is_hazardous && (
                  <>
                    <Grid.Col span={1.5}>
                      <FormTextInput
                        label="UN No"
                        placeholder="Enter UN number"
                        format="normal"
                        value={form.values.un_no}
                        onChange={(e) =>
                          form.setFieldValue("un_no", e.currentTarget.value)
                        }
                        error={form.errors.un_no as string}
                        required
                      />
                    </Grid.Col>
                    <Grid.Col span={1.5}>
                      <FormTextInput
                        label="Class"
                        placeholder="Enter hazard class"
                        format="normal"
                        value={form.values.class_name}
                        onChange={(e) =>
                          form.setFieldValue(
                            "class_name",
                            e.currentTarget.value,
                          )
                        }
                        error={form.errors.class_name as string}
                        required
                      />
                    </Grid.Col>
                    <Grid.Col span={1.5}>
                      <FormTextInput
                        label="PKG Group"
                        placeholder="Enter packaging group"
                        format="normal"
                        value={form.values.pkg_group}
                        onChange={(e) =>
                          form.setFieldValue("pkg_group", e.currentTarget.value)
                        }
                        error={form.errors.pkg_group as string}
                        required
                      />
                    </Grid.Col>
                  </>
                )}
              </Grid>

              <Divider my="md" />

              {/* Service-specific Cargo Details - Only show when service is selected */}
              {form.values.service && (
                <>
                  <Text size="sm" fw={500} mb="md" c="#105476">
                    Cargo Details for {form.values.service}
                  </Text>

                  {/* AIR Service Cargo Details - Single Fields */}
                  {form.values.service === "AIR" && (
                    <Grid>
                      <Grid.Col span={2.4}>
                        <BookingPackageTypeDropdown
                          value={form.values.cargo_details[0]?.package_type}
                          onChange={(value) =>
                            form.setFieldValue(
                              "cargo_details.0.package_type",
                              value,
                            )
                          }
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormNumberInput
                          label="No of Packages"
                          placeholder="Enter number of packages"
                          min={1}
                          {...form.getInputProps(
                            "cargo_details.0.no_of_packages",
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormNumberInput
                          label="Gross Weight (kg)"
                          placeholder="Enter gross weight"
                          min={0}
                          decimalScale={3}
                          {...form.getInputProps(
                            "cargo_details.0.gross_weight",
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormNumberInput
                          label="Volume Weight (kg)"
                          placeholder="Enter volume weight"
                          min={0}
                          decimalScale={3}
                          {...form.getInputProps(
                            "cargo_details.0.volume_weight",
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormNumberInput
                          label="Chargeable Weight (kg)"
                          // placeholder="Auto-calculated"
                          min={0}
                          decimalScale={3}
                          readOnly
                          {...form.getInputProps(
                            "cargo_details.0.chargeable_weight",
                          )}
                          styles={{
                            input: {
                              backgroundColor: "#f5f5f5",
                              cursor: "not-allowed",
                            },
                          }}
                        />
                      </Grid.Col>
                    </Grid>
                  )}
                  {form.values.service === "AIR" && (
                    <BookingDimensionsSection
                      service="AIR"
                      dimensionUnit={form.values.dimension_unit || "Centimeter"}
                      rows={form.values.dimensions}
                      onUnitChange={(u) =>
                        form.setFieldValue("dimension_unit", u)
                      }
                      onRowsChange={(rows) =>
                        form.setFieldValue("dimensions", rows)
                      }
                      onTotalsChange={({ totalPieces, totalVolWeight }) => {
                        if (totalPieces > 0)
                          form.setFieldValue(
                            "cargo_details.0.no_of_packages",
                            totalPieces,
                          );
                        if (totalVolWeight > 0)
                          form.setFieldValue(
                            "cargo_details.0.volume_weight",
                            totalVolWeight,
                          );
                      }}
                    />
                  )}

                  {/* LCL Service Cargo Details - Single Fields */}
                  {form.values.service === "LCL" && (
                    <Grid>
                      <Grid.Col span={2.4}>
                        <BookingPackageTypeDropdown
                          value={form.values.cargo_details[0]?.package_type}
                          onChange={(value) =>
                            form.setFieldValue(
                              "cargo_details.0.package_type",
                              value,
                            )
                          }
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormNumberInput
                          label="No of Packages"
                          placeholder="Enter number of packages"
                          min={1}
                          {...form.getInputProps(
                            "cargo_details.0.no_of_packages",
                          )}
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormNumberInput
                          label="Gross Weight (kg)"
                          placeholder="Enter gross weight"
                          min={0}
                          hideControls
                          {...HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS}
                          value={
                            form.values.cargo_details[0]?.gross_weight ??
                            undefined
                          }
                          onChange={(value) => {
                            form.setFieldValue(
                              "cargo_details.0.gross_weight",
                              coerceHouseCargoWeightInput(
                                value,
                                form.values.cargo_details[0]?.gross_weight,
                              ),
                            );
                          }}
                          onBlur={(e) => {
                            const raw = e.currentTarget.value
                              .replace(/,/g, "")
                              .trim();
                            if (!raw) return;
                            form.setFieldValue(
                              "cargo_details.0.gross_weight",
                              coerceHouseCargoWeightInput(
                                raw,
                                form.values.cargo_details[0]?.gross_weight,
                              ),
                            );
                          }}
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormTextInput
                          label="Volume (cbm)"
                          placeholder="Enter volume"
                          format="normal"
                          value={formatHouseCargoWeightDisplay(
                            form.values.cargo_details[0]?.volume ?? null,
                          )}
                          onChange={(e) => {
                            form.setFieldValue(
                              "cargo_details.0.volume",
                              coerceHouseCargoWeightInput(
                                e.currentTarget.value.replace(/,/g, ""),
                                form.values.cargo_details[0]?.volume,
                              ),
                            );
                          }}
                        />
                      </Grid.Col>
                      <Grid.Col span={2.4}>
                        <FormTextInput
                          label="Chargeable Volume (cbm)"
                          format="normal"
                          readOnly
                          value={formatHouseCargoWeightDisplay(
                            form.values.cargo_details[0]?.chargeable_volume ??
                              null,
                          )}
                          styles={{
                            input: {
                              backgroundColor: "#f5f5f5",
                              cursor: "not-allowed",
                            },
                          }}
                        />
                      </Grid.Col>
                    </Grid>
                  )}
                  {form.values.service === "LCL" && (
                    <BookingDimensionsSection
                      service="LCL"
                      dimensionUnit={form.values.dimension_unit || "Centimeter"}
                      rows={form.values.dimensions}
                      onUnitChange={(u) =>
                        form.setFieldValue("dimension_unit", u)
                      }
                      onRowsChange={(rows) =>
                        form.setFieldValue("dimensions", rows)
                      }
                      onTotalsChange={({ totalPieces, totalVolWeight }) => {
                        if (totalPieces > 0)
                          form.setFieldValue(
                            "cargo_details.0.no_of_packages",
                            totalPieces,
                          );
                        if (totalVolWeight > 0)
                          form.setFieldValue(
                            "cargo_details.0.volume",
                            totalVolWeight,
                          );
                      }}
                    />
                  )}

                  {/* FCL Service Cargo Details */}
                  {form.values.service === "FCL" && (
                    <>
                      <Grid
                        mb="sm"
                        style={{
                          fontWeight: 600,
                          color: "#105476",
                        }}
                        gutter="sm"
                      >
                        <Grid.Col span={2.5}>
                          <RequiredLabel
                            label="Container Type"
                            required={false}
                          />
                        </Grid.Col>
                        <Grid.Col span={2.5}>
                          <RequiredLabel
                            label="Package Type"
                            required={false}
                          />
                        </Grid.Col>
                        <Grid.Col span={2.5}>
                          <RequiredLabel
                            label="No of Containers"
                            required={false}
                          />
                        </Grid.Col>
                        <Grid.Col span={2.5}>
                          <RequiredLabel
                            label="Gross Weight"
                            required={false}
                          />
                        </Grid.Col>
                        <Grid.Col span={2}>
                          <RequiredLabel label="Actions" required={false} />
                        </Grid.Col>
                      </Grid>
                      <Stack gap="sm">
                        {form.values.cargo_details.map((_, cargoIndex) => (
                          <Box key={cargoIndex}>
                            <Grid gutter={"sm"}>
                              <Grid.Col span={2.5}>
                                <Dropdown
                                  placeholder="Select container type"
                                  searchable
                                  data={containerTypeOptions}
                                  nothingFoundMessage="No container types found"
                                  {...form.getInputProps(
                                    `cargo_details.${cargoIndex}.container_type_code`,
                                  )}
                                />
                              </Grid.Col>
                              <Grid.Col span={2.5}>
                                <BookingPackageTypeDropdown
                                  hideLabel
                                  value={
                                    form.values.cargo_details[cargoIndex]
                                      ?.package_type
                                  }
                                  onChange={(value) =>
                                    form.setFieldValue(
                                      `cargo_details.${cargoIndex}.package_type`,
                                      value,
                                    )
                                  }
                                />
                              </Grid.Col>
                              <Grid.Col span={2.5}>
                                <FormNumberInput
                                  placeholder="Enter number of containers"
                                  min={1}
                                  {...form.getInputProps(
                                    `cargo_details.${cargoIndex}.no_of_containers`,
                                  )}
                                />
                              </Grid.Col>
                              <Grid.Col span={2.5}>
                                <FormNumberInput
                                  placeholder="Enter gross weight"
                                  min={0}
                                  hideControls
                                  {...HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS}
                                  value={
                                    form.values.cargo_details[cargoIndex]
                                      ?.gross_weight ?? undefined
                                  }
                                  onChange={(value) => {
                                    form.setFieldValue(
                                      `cargo_details.${cargoIndex}.gross_weight`,
                                      coerceHouseCargoWeightInput(
                                        value,
                                        form.values.cargo_details[cargoIndex]
                                          ?.gross_weight,
                                      ),
                                    );
                                  }}
                                  onBlur={(e) => {
                                    const raw = e.currentTarget.value
                                      .replace(/,/g, "")
                                      .trim();
                                    if (!raw) return;
                                    form.setFieldValue(
                                      `cargo_details.${cargoIndex}.gross_weight`,
                                      coerceHouseCargoWeightInput(
                                        raw,
                                        form.values.cargo_details[cargoIndex]
                                          ?.gross_weight,
                                      ),
                                    );
                                  }}
                                />
                              </Grid.Col>
                              {/* Add/Remove buttons */}
                              <Grid.Col span={2}>
                                <Group gap="sm">
                                  {cargoIndex ===
                                    form.values.cargo_details.length - 1 && (
                                    <Button
                                      variant="light"
                                      color="#105476"
                                      size="sm"
                                      px={12}
                                      onClick={() => {
                                        form.insertListItem("cargo_details", {
                                          no_of_packages: undefined,
                                          package_type: "",
                                          gross_weight: undefined,
                                          volume_weight: undefined,
                                          chargeable_weight: undefined,
                                          volume: undefined,
                                          chargeable_volume: undefined,
                                          container_type_code: undefined,
                                          no_of_containers: undefined,
                                        });
                                      }}
                                    >
                                      <IconPlus size={14} />
                                    </Button>
                                  )}
                                  {form.values.cargo_details.length > 1 && (
                                    <Button
                                      variant="light"
                                      color="red"
                                      size="sm"
                                      px={12}
                                      onClick={() =>
                                        form.removeListItem(
                                          "cargo_details",
                                          cargoIndex,
                                        )
                                      }
                                    >
                                      <IconTrash size={14} />
                                    </Button>
                                  )}
                                </Group>
                              </Grid.Col>
                            </Grid>
                          </Box>
                        ))}
                      </Stack>
                    </>
                  )}
                </>
              )}
            </Box>
          )}

          {/* Step 4: Pickup/Delivery */}
          {active === 3 && (
            <Box>
              <Text size="sm" fw={500} mb="sm" c="#105476">
                Pickup Details
              </Text>
              <Grid mb="lg" gutter={"sm"}>
                {/* Row 1: Pickup Location & Pickup From */}
                <Grid.Col span={6}>
                  <FormTextInput
                    label="Pickup Location"
                    placeholder="Enter pickup location"
                    value={form.values.pickup_location}
                    onChange={(e) => {
                      const formattedValue = toTitleCase(e.target.value);
                      form.setFieldValue("pickup_location", formattedValue);
                    }}
                    error={form.errors.pickup_location}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <SearchableSelect
                    label="Pickup From"
                    placeholder="Type port name or code"
                    apiEndpoint={URL.portMaster}
                    searchFields={["port_code", "port_name"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.port_code),
                      label: `${item.port_name} (${item.port_code})`,
                    })}
                    value={form.values.pickup_from_code}
                    displayValue={pickupFromDisplayName}
                    onChange={(value, selectedData) => {
                      form.setFieldValue("pickup_from_code", value || "");
                      if (value && selectedData) {
                        setPickupFromDisplayName(selectedData.label);
                      } else {
                        setPickupFromDisplayName(null);
                      }
                    }}
                    error={form.errors.pickup_from_code as string}
                    minSearchLength={2}
                  />
                </Grid.Col>

                {/* Row 2: Pickup Address & Planned Pickup Date */}
                <Grid.Col span={12}>
                  <SearchableSelect
                    label="Pickup Address"
                    placeholder="Type pickup address"
                    apiEndpoint={URL.allCustomers}
                    searchFields={["customer_code", "customer_name"]}
                    displayFormat={(item: Record<string, unknown>) => {
                      // Get the first address from addresses_data
                      const addressesData =
                        (item.addresses_data as Array<
                          Record<string, unknown>
                        >) || [];
                      const firstAddress = addressesData[0];
                      if (firstAddress) {
                        return {
                          value: String(firstAddress.id),
                          label: `${firstAddress.address} - ${item.customer_name}`,
                        };
                      }
                      return {
                        value: String(item.id || ""),
                        label: String(item.customer_name || ""),
                      };
                    }}
                    value={
                      form.values.pickup_address_id
                        ? String(form.values.pickup_address_id)
                        : ""
                    }
                    displayValue={pickupAddressDisplayName}
                    onChange={(value, selectedData) => {
                      form.setFieldValue("pickup_address_id", value || "");
                      if (value && selectedData) {
                        setPickupAddressDisplayName(selectedData.label);
                      } else {
                        setPickupAddressDisplayName(null);
                      }
                    }}
                    error={form.errors.pickup_address_id as string}
                    minSearchLength={3}
                  />
                </Grid.Col>
                <Grid.Col span={3}>
                  <SingleDateInput
                    label="Planned Pickup Date"
                    placeholder="YYYY-MM-DD"
                    value={form.values.planned_pickup_date}
                    onChange={(date) =>
                      form.setFieldValue(
                        "planned_pickup_date",
                        date || new Date(),
                      )
                    }
                    error={form.errors.planned_pickup_date}
                  />
                </Grid.Col>

                {/* Row 3: Actual Pickup Date, Transporter Name, Transporter Email */}
                <Grid.Col span={3}>
                  <SingleDateInput
                    label="Actual Pickup Date"
                    placeholder="YYYY-MM-DD"
                    value={form.values.actual_pickup_date}
                    onChange={(date) =>
                      form.setFieldValue(
                        "actual_pickup_date",
                        date || new Date(),
                      )
                    }
                    error={form.errors.actual_pickup_date}
                  />
                </Grid.Col>
                <Grid.Col span={3}>
                  <SearchableSelect
                    label="Transporter Name"
                    placeholder="Type transporter / customer name"
                    apiEndpoint={URL.transporter}
                    searchFields={["customer_code", "customer_name"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.customer_code),
                      label: String(item.customer_name),
                    })}
                    value={form.values.transporter_code}
                    displayValue={form.values.transporter_name}
                    onChange={(value, selectedData) => {
                      form.setFieldValue("transporter_code", value || "");
                      form.setFieldValue(
                        "transporter_name",
                        selectedData?.label || "",
                      );
                    }}
                    error={form.errors.transporter_code as string}
                    minSearchLength={2}
                  />
                </Grid.Col>
                <Grid.Col span={3}>
                  <FormTextInput
                    label="Transporter Email Id"
                    placeholder="Enter transporter email"
                    type="email"
                    format="normal"
                    {...form.getInputProps("transporter_email")}
                  />
                </Grid.Col>
              </Grid>
              <Divider my="md" />

              <Text size="sm" fw={500} mb="sm" mt="lg" c="#105476">
                Delivery Details
              </Text>
              <Grid gutter={"sm"}>
                {/* Delivery Location & Delivery From */}
                <Grid.Col span={6}>
                  <FormTextInput
                    label="Delivery Location"
                    placeholder="Enter delivery location"
                    value={form.values.delivery_location}
                    onChange={(e) => {
                      const formattedValue = toTitleCase(e.target.value);
                      form.setFieldValue("delivery_location", formattedValue);
                    }}
                    error={form.errors.delivery_location}
                  />
                </Grid.Col>
                <Grid.Col span={6}>
                  <SearchableSelect
                    label="Delivery From"
                    placeholder="Type port name or code"
                    apiEndpoint={URL.portMaster}
                    searchFields={["port_code", "port_name"]}
                    displayFormat={(item: Record<string, unknown>) => ({
                      value: String(item.port_code),
                      label: `${item.port_name} (${item.port_code})`,
                    })}
                    value={form.values.delivery_from_code}
                    displayValue={deliveryFromDisplayName}
                    onChange={(value, selectedData) => {
                      form.setFieldValue("delivery_from_code", value || "");
                      if (value && selectedData) {
                        setDeliveryFromDisplayName(selectedData.label);
                      } else {
                        setDeliveryFromDisplayName(null);
                      }
                    }}
                    error={form.errors.delivery_from_code as string}
                    minSearchLength={2}
                  />
                </Grid.Col>

                {/* Delivery Address */}
                <Grid.Col span={12}>
                  <SearchableSelect
                    label="Delivery Address"
                    placeholder="Type delivery address"
                    apiEndpoint={URL.allCustomers}
                    searchFields={["customer_code", "customer_name"]}
                    displayFormat={(item: Record<string, unknown>) => {
                      // Get the first address from addresses_data
                      const addressesData =
                        (item.addresses_data as Array<
                          Record<string, unknown>
                        >) || [];
                      const firstAddress = addressesData[0];
                      if (firstAddress) {
                        return {
                          value: String(firstAddress.id),
                          label: `${firstAddress.address} - ${item.customer_name}`,
                        };
                      }
                      return {
                        value: String(item.id || ""),
                        label: String(item.customer_name || ""),
                      };
                    }}
                    value={
                      form.values.delivery_address_id
                        ? String(form.values.delivery_address_id)
                        : ""
                    }
                    displayValue={deliveryAddressDisplayName}
                    onChange={(value, selectedData) => {
                      form.setFieldValue("delivery_address_id", value || "");
                      if (value && selectedData) {
                        setDeliveryAddressDisplayName(selectedData.label);
                      } else {
                        setDeliveryAddressDisplayName(null);
                      }
                    }}
                    error={form.errors.delivery_address_id as string}
                    minSearchLength={3}
                  />
                </Grid.Col>

                {/* Planned & Actual Delivery Dates */}
                <Grid.Col span={3}>
                  <SingleDateInput
                    label="Planned Delivery Date"
                    placeholder="YYYY-MM-DD"
                    value={form.values.planned_delivery_date}
                    onChange={(date) =>
                      form.setFieldValue(
                        "planned_delivery_date",
                        date || new Date(),
                      )
                    }
                    error={form.errors.planned_delivery_date}
                  />
                </Grid.Col>
                <Grid.Col span={3}>
                  <SingleDateInput
                    label="Actual Delivery Date"
                    placeholder="YYYY-MM-DD"
                    value={form.values.actual_delivery_date}
                    onChange={(date) =>
                      form.setFieldValue(
                        "actual_delivery_date",
                        date || new Date(),
                      )
                    }
                    error={form.errors.actual_delivery_date}
                  />
                </Grid.Col>
              </Grid>
            </Box>
          )}

          {/* Step 5: Rate Details */}
          {active === 4 && (
            <Box>
              {/* Quotation/Contract No - Separate common field */}
              <Grid mb="md">
                <Grid.Col span={4}>
                  {quotationOptions && quotationOptions.length > 0 ? (
                    <Dropdown
                      label="Quotation/Contract No"
                      placeholder="Select quotation"
                      searchable
                      data={quotationOptions}
                      value={quotationId}
                      disabled={isEditMode}
                      onChange={(value) => {
                        if (isEditMode) return; // Prevent changes in edit mode
                        setQuotationId(value || "");
                        // Map charges when quotation is selected
                        if (
                          value &&
                          quotationsData?.status &&
                          quotationsData.data
                        ) {
                          const selectedQuotation = quotationsData.data.find(
                            (item: QuotationItem) =>
                              String(item.quotation_id) === value,
                          );
                          if (selectedQuotation?.charges) {
                            const mappedCharges = selectedQuotation.charges.map(
                              (charge: QuotationCharge) => ({
                                id: undefined as number | undefined,
                                charge_id:
                                  charge.charge_id != null
                                    ? String(charge.charge_id)
                                    : "",
                                charge_name: String(charge.charge_name || ""),
                                pp_cc: charge.pp_cc
                                  ? String(charge.pp_cc)
                                  : "Prepaid",
                                currency_country_code: String(
                                  charge.currency || "",
                                ),
                                roe: charge.roe ? String(charge.roe) : "",
                                cost_currency_country_code: String(
                                  charge.cost_currency_country_code ||
                                    charge.cost_currency ||
                                    "",
                                ),
                                cost_roe: charge.cost_roe != null && charge.cost_roe !== ""
                                  ? String(charge.cost_roe)
                                  : "",
                                unit: String(charge.unit || ""),
                                no_of_units: charge.no_of_units
                                  ? String(charge.no_of_units)
                                  : "",
                                sell_per_unit: charge.sell_per_unit
                                  ? String(charge.sell_per_unit)
                                  : "",
                                min_sell: charge.min_sell
                                  ? String(charge.min_sell)
                                  : "",
                                cost_per_unit: charge.cost_per_unit
                                  ? String(charge.cost_per_unit)
                                  : "",
                                total_cost: charge.total_cost
                                  ? String(charge.total_cost)
                                  : "",
                                total_sell: charge.total_sell
                                  ? String(charge.total_sell)
                                  : "",
                              }),
                            );
                            setCharges(
                              mapBookingChargesWithUnits(
                                mappedCharges,
                                form.values.service,
                                form.values.cargo_details,
                                unitOptions,
                              ) ?? mappedCharges,
                            );
                          }
                        }
                      }}
                      styles={{
                        label: {
                          fontSize: 14,
                          fontWeight: 600,
                          color: "#105476",
                          marginBottom: 8,
                        },
                      }}
                    />
                  ) : (
                    <FormTextInput
                      label="Quotation/Contract No"
                      placeholder="Enter quotation number"
                      value={quotationId}
                      onChange={(event) =>
                        setQuotationId(event.currentTarget.value)
                      }
                      disabled={isEditMode}
                      styles={{
                        label: {
                          fontSize: 14,
                          fontWeight: 600,
                          color: "#105476",
                          marginBottom: 8,
                        },
                      }}
                    />
                  )}
                </Grid.Col>
              </Grid>

              {/* Charges Table */}
              <Stack justify="lg" px={0}>
                {charges.length > 0 && (
                  <Grid
                    style={{
                      fontWeight: 600,
                      color: "#105476",
                    }}
                    gutter="sm"
                  >
                    <Grid.Col span={1.2}>
                      <RequiredLabel label="Charge Name" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.85}>
                      <RequiredLabel label="PP/CC" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.75}>
                      <RequiredLabel label="Sell Currency" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.6}>
                      <RequiredLabel label="Sell ROE" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.9}>
                      <RequiredLabel label="Unit" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.65}>
                      <RequiredLabel label="No of Units" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.85}>
                      <RequiredLabel label="Sell Per Unit" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.8}>
                      <RequiredLabel label="Min Sell" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.75}>
                      <RequiredLabel label="Cost Currency" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.6}>
                      <RequiredLabel label="Cost ROE" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.85}>
                      <RequiredLabel label="Cost Per Unit" required={false} />
                    </Grid.Col>
                    <Grid.Col span={0.9}>
                      <RequiredLabel
                        label={`Total Sell (${defaultCurrency})`}
                        required={false}
                      />
                    </Grid.Col>
                    <Grid.Col span={0.9}>
                      <RequiredLabel
                        label={`Total Cost (${defaultCurrency})`}
                        required={false}
                      />
                    </Grid.Col>
                    <Grid.Col span={1.1}>
                      <RequiredLabel label="Actions" required={false} />
                    </Grid.Col>
                  </Grid>
                )}
                {/* Dynamic Charge Rows */}
                {charges.map((charge, index) => (
                  <Box key={`charge-row-${index}`}>
                    <Grid gutter="sm">
                      <Grid.Col span={1.2}>
                        <SearchableSelect
                          apiEndpoint={URL.chargeMaster}
                          placeholder="Charge Name"
                          dropdownZIndex={1000}
                          value={charge.charge_id || null}
                          displayValue={charge.charge_name || null}
                          minSearchLength={1}
                          size="xs"
                          displayFormat={(item: Record<string, unknown>) => ({
                            value: String(item.id ?? ""),
                            label: String(item.charge_name ?? ""),
                          })}
                          returnOriginalData
                          onChange={(val, selectedItem, originalData) => {
                            setCharges((prev) =>
                              prev.map((c, i) => {
                                if (i !== index) return c;
                                const next = {
                                  ...c,
                                  charge_id: val ?? "",
                                  charge_name: val
                                    ? (selectedItem?.label ?? "")
                                    : "",
                                };
                                if (!val) return next;
                                const defaultUnitCode =
                                  resolveAutoUnitForNewCharge({
                                    calculationType: (
                                      originalData as {
                                        calculation_type?: string;
                                      } | null
                                    )?.calculation_type,
                                    service: form.values.service,
                                    currentUnit: c.unit,
                                  });
                                if (!defaultUnitCode) return next;
                                const unitValue =
                                  findUnitOptionValueByCode(
                                    defaultUnitCode,
                                    unitOptions,
                                  ) ?? defaultUnitCode;
                                // Preserve populated qty; only cargo-fill when empty
                                if (
                                  c.no_of_units != null &&
                                  String(c.no_of_units).trim() !== ""
                                ) {
                                  return { ...next, unit: unitValue };
                                }
                                return applyBookingChargeUnitChange(
                                  next,
                                  unitValue,
                                  form.values.service,
                                  form.values.cargo_details,
                                  unitOptions,
                                );
                              }),
                            );
                          }}
                        />
                      </Grid.Col>
                      <Grid.Col span={0.85}>
                        <Dropdown
                          placeholder="Prepaid/Collect"
                          searchable
                          data={["Prepaid", "Collect"]}
                          value={charge.pp_cc}
                          onChange={(value) =>
                            updateCharge(index, "pp_cc", value || "")
                          }
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.75}>
                        <Dropdown
                          placeholder="Select Currency"
                          searchable
                          value={charge.currency_country_code}
                          onChange={(value) =>
                            bookingRoe.handleCurrencyChange(
                              index,
                              value || "",
                              updateCharge,
                            )
                          }
                          data={currencyOptions}
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.6}>
                        <FormNumberInput
                          placeholder="ROE"
                          value={charge.roe}
                          readOnly={bookingRoe.isChargeBaseCurrency(
                            charge.currency_country_code,
                          )}
                          onChange={(val) =>
                            bookingRoe.handleRoeChange(
                              index,
                              val ?? "",
                              updateCharge,
                            )
                          }
                          error={bookingRoe.chargeRoeErrors[index]}
                          size="xs"
                          decimalScale={ROE_DECIMAL_PLACES}
                        />
                      </Grid.Col>
                      <Grid.Col span={0.9}>
                        <Dropdown
                          placeholder="Select Unit"
                          searchable
                          value={charge.unit}
                          onChange={(value) => {
                            if (value) updateCharge(index, "unit", value);
                          }}
                          onOptionSubmit={(value) => {
                            if (value) updateCharge(index, "unit", value);
                          }}
                          data={unitOptions}
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.65}>
                        <FormNumberInput
                          placeholder="0"
                          {...HOUSE_CARGO_WEIGHT_NUMBER_INPUT_PROPS}
                          value={charge.no_of_units}
                          onChange={(val) =>
                            updateCharge(index, "no_of_units", val ?? "")
                          }
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.85}>
                        <FormNumberInput
                          placeholder="0.00"
                          value={charge.sell_per_unit}
                          decimalScale={currencyAmountDecimalScale}
                          onChange={(val) =>
                            updateCharge(index, "sell_per_unit", val ?? "")
                          }
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.8}>
                        <FormNumberInput
                          placeholder="0.00"
                          value={charge.min_sell}
                          decimalScale={currencyAmountDecimalScale}
                          onChange={(val) =>
                            updateCharge(index, "min_sell", val ?? "")
                          }
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.75}>
                        <Dropdown
                          placeholder="Select Currency"
                          searchable
                          value={charge.cost_currency_country_code}
                          onChange={(value) =>
                            bookingRoe.handleCostCurrencyChange(
                              index,
                              value || "",
                              updateCharge,
                            )
                          }
                          data={currencyOptions}
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.6}>
                        <FormNumberInput
                          placeholder="ROE"
                          value={charge.cost_roe}
                          readOnly={bookingRoe.isChargeBaseCurrency(
                            charge.cost_currency_country_code,
                          )}
                          onChange={(val) =>
                            bookingRoe.handleCostRoeChange(index, val || "", updateCharge)
                          }
                          error={bookingRoe.costChargeRoeErrors[index]}
                          size="xs"
                          decimalScale={ROE_DECIMAL_PLACES}
                        />
                      </Grid.Col>
                      <Grid.Col span={0.85}>
                        <FormNumberInput
                          placeholder="0.00"
                          value={charge.cost_per_unit}
                          decimalScale={currencyAmountDecimalScale}
                          onChange={(val) =>
                            updateCharge(index, "cost_per_unit", val ?? "")
                          }
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.9}>
                        <FormNumberInput
                          value={charge.total_sell || ""}
                          decimalScale={localAmountDecimalScale}
                          groupThousands
                          readOnly
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={0.9}>
                        <FormNumberInput
                          value={charge.total_cost || ""}
                          decimalScale={localAmountDecimalScale}
                          groupThousands
                          readOnly
                          size="xs"
                        />
                      </Grid.Col>
                      <Grid.Col span={1.1}>
                        <Group gap="xs">
                          {index === charges.length - 1 && (
                            <Button
                              radius="sm"
                              size="sm"
                              px={12}
                              variant="light"
                              color="#105476"
                              onClick={addNewCharge}
                            >
                              <IconPlus size={16} />
                            </Button>
                          )}
                          {charges.length > 1 && (
                            <Button
                              variant="light"
                              color="red"
                              size="sm"
                              px={12}
                              onClick={() => removeCharge(index)}
                            >
                              <IconTrash size={16} />
                            </Button>
                          )}
                        </Group>
                      </Grid.Col>
                    </Grid>
                  </Box>
                ))}
              </Stack>

              {/* Totals */}
              <Grid
                style={{
                  fontWeight: 600,
                  color: "#105476",
                  paddingTop: "0.5rem",
                }}
              >
                <Grid.Col span={1} offset={7.9} pl={8}>
                  <Text size="sm" fw={600} mb="md" c="#105476">
                    Total :
                  </Text>
                </Grid.Col>
                <Grid.Col span={1} pl={8}>
                  <Text size="sm" fw={600} mb="md" c="#105476">
                    {formatMoneyAmountForUi(
                      charges.reduce((sum, charge) => {
                        const totalSell = parseFloat(charge.total_sell) || 0;
                        return sum + totalSell;
                      }, 0),
                    )}
                  </Text>
                </Grid.Col>
                <Grid.Col span={1} pl={8}>
                  <Text size="sm" fw={600} mb="md" c="#105476">
                    {formatMoneyAmountForUi(
                      charges.reduce((sum, charge) => {
                        const totalCost = parseFloat(charge.total_cost) || 0;
                        return sum + totalCost;
                      }, 0),
                    )}
                  </Text>
                </Grid.Col>
              </Grid>
            </Box>
          )}
        </Box>
      </Box>
      <Box
        style={{
          borderRadius: "8px",
          backgroundColor: "#FFFFFF",
          minHeight: 60,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          padding: "20px 48px 20px 24px",
        }}
      >
        <Group justify="space-between" gap={8}>
          <Button
            variant="outline"
            color="#105476"
            leftSection={<IconArrowLeft size={16} />}
            onClick={() => navigate("../")}
          >
            Back to List
          </Button>
          <Button
            variant="outline"
            color="#105476"
            onClick={handlePrevious}
            disabled={active === 0}
          >
            Previous
          </Button>
        </Group>
        <Group justify="space-between" gap={8}>
          <Button
            variant="outline"
            onClick={handleNext}
            color="#105476"
            disabled={active === 4}
          >
            Next
          </Button>
          <Button
            rightSection={
              isSubmitting ? <Loader size={16} /> : <IconCheck size={16} />
            }
            onClick={() => handleSubmit()}
            color="#105476"
            disabled={active === 4 && isSubmitting}
          >
            {isSubmitting
              ? isEditMode
                ? "Updating booking..."
                : "Creating booking..."
              : "Submit"}
          </Button>
        </Group>
      </Box>
    </>
  );
};

export default OceanExportBookingStepper;

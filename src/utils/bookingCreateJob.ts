import type { NavigateFunction } from "react-router-dom";
import dayjs from "dayjs";
import { apiCallProtected } from "../api/axios";
import { URL } from "../api/serverUrls";
import { getAPICall } from "../service/getApiCall";
import { postAPICall } from "../service/postApiCall";
import { API_HEADER } from "../store/storeKeys";
import useAuthStore from "../store/authStore";
import { ToastNotification } from "../components";
import {
  housePickupDeliveryPayload,
  readHousePickupDelivery,
} from "../pages/Transportation/housePickupDelivery";
import {
  costLocalAmountForPayload,
  roundChargeAmount,
  roundLocalChargeAmount,
  sellLocalAmountForPayload,
} from "./houseChargeAmounts";
import {
  extractUploadDocumentsFromApiBody,
  isDocumentUploadSuccessful,
  mapUploadDocumentsToDisplayList,
  unwrapPostApiResponseBody,
} from "./jobDocuments";
import {
  bindMoneyWholeNumberMode,
  isVietnamBranchFromUser,
  roundMoneyToDecimals,
} from "./nonDecimalMoneyAmount";
import { parseNoOfUnitForPayload } from "./houseCargoChargeableWeight";
import { pickPackageTypeCodeFromCargo } from "./packageTypeOptions";
import {
  preferBookingScheduleDates,
  validateBookingForJobCreate,
} from "./bookingScheduleDates";

export type BookingCreateJobMode =
  | "air-export"
  | "inland-export"
  | "inland-import"
  | "air-import"
  | "ocean-export"
  | "ocean-import";

const JOB_EDIT_PATH: Record<BookingCreateJobMode, string> = {
  "air-export": "/air/export-job/edit",
  "inland-export": "/inland/export-job/edit",
  "inland-import": "/inland/import-job/edit",
  "air-import": "/air/import-job/edit",
  "ocean-export": "/SeaExport/export-job/edit",
  "ocean-import": "/SeaExport/import-job/edit",
};

/** Ensure Vietnam whole-number money mode matches the logged-in branch. */
function syncBookingJobMoneyMode(): void {
  bindMoneyWholeNumberMode(
    isVietnamBranchFromUser(useAuthStore.getState().user),
  );
}

function toNumberOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const n = parseFloat(String(value));
  return Number.isNaN(n) ? null : n;
}

/** Monetary number for job payload (whole numbers for Vietnam, else 2 dp). */
function toMoneyOrNull(value: unknown): number | null {
  const n = toNumberOrNull(value);
  if (n == null) return null;
  const rounded = roundMoneyToDecimals(n);
  return rounded == null || rounded === undefined ? null : rounded;
}

function toMoneyFormValue(value: unknown): string | number | "" {
  if (value == null || value === "") return "";
  const n = toMoneyOrNull(value);
  return n == null ? "" : n;
}

function formatRoutingDate(value: unknown): string | null {
  if (!value) return null;
  const d = dayjs(value as string);
  return d.isValid() ? d.format("YYYY-MM-DD") : null;
}

/** Booking header carrier only — not routing leg carrier. */
function resolveCarrierCode(booking: Record<string, unknown>): string {
  return String(booking.carrier_code ?? "").trim();
}

function resolveCarrierName(booking: Record<string, unknown>): string {
  return String(booking.carrier_name ?? "").trim();
}

/** Booking header flight number only — not routing leg flight. */
function resolveFlightNumber(booking: Record<string, unknown>): string {
  return String(
    booking.flight_no ?? booking.flightno ?? booking.flight_number ?? "",
  ).trim();
}

/** Booking header voyage number only — not routing leg voyage. */
function resolveVoyageNumber(booking: Record<string, unknown>): string {
  return String(booking.voyage_no ?? booking.voyage_number ?? "").trim();
}

function resolveVesselName(booking: Record<string, unknown>): string {
  return String(booking.vessel_name ?? "").trim();
}

/** House reference from booking (HAWB / HBL). */
function resolveBookingHouseNumber(booking: Record<string, unknown>): string {
  return String(
    booking.houseno ??
      booking.house_no ??
      booking.hawb_no ??
      booking.hawb_number ??
      booking.hbl_number ??
      "",
  ).trim();
}

/** Normalize booking Routed for house payload (`Self`/`Agent` → `self`/`agent`). */
function normalizeRoutedForHouse(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (lower === "self" || lower === "agent") return lower;
  return raw;
}

function resolveBookingRoutedBy(booking: Record<string, unknown>): string {
  return String(booking.routed_by ?? "").trim();
}

function resolveBookingCustomerService(booking: Record<string, unknown>): string {
  return String(
    booking.customer_service_name ?? booking.customer_service ?? "",
  ).trim();
}

/**
 * Billing customer for house payloads from IMPORT/EXPORT booking.
 * Prefer booking billing_* ; fall back to main customer when billing FK empty.
 * Code is UI/select value; id + name are what job-create API persists.
 */
function resolveBillingCustomerFromBooking(booking: Record<string, unknown>): {
  billing_customer_id: number | null;
  billing_customer_code: string;
  billing_customer_name: string;
  billing_customer_address: string;
  billing_customer_email: string;
} {
  const hasBilling =
    booking.billing_customer_id != null &&
    String(booking.billing_customer_id).trim() !== "";
  const idRaw = hasBilling
    ? booking.billing_customer_id
    : booking.customer_id;
  const idNum = idRaw != null && String(idRaw).trim() !== "" ? Number(idRaw) : null;
  return {
    billing_customer_id:
      idNum != null && Number.isFinite(idNum) ? idNum : null,
    billing_customer_code: String(
      (hasBilling
        ? booking.billing_customer_code_read ?? booking.billing_customer_code
        : booking.customer_code_read ?? booking.customer_code) ?? "",
    ).trim(),
    billing_customer_name: String(
      (hasBilling
        ? booking.billing_customer_name
        : booking.customer_name) ?? "",
    ).trim(),
    billing_customer_address: String(
      (hasBilling
        ? booking.billing_customer_address ||
          booking.billing_customer_address_text
        : booking.customer_address || booking.customer_address_text) ?? "",
    ).trim(),
    billing_customer_email: String(
      (hasBilling
        ? booking.billing_customer_email
        : booking.customer_email) ?? "",
    ).trim(),
  };
}

/** Master reference from booking (MAWB / MBL). */
function resolveBookingMasterNumber(booking: Record<string, unknown>): string {
  return String(
    booking.mawb_no ??
      booking.master_no ??
      booking.mbl_number ??
      booking.masterno ??
      "",
  ).trim();
}

function isLclBooking(booking: Record<string, unknown>): boolean {
  return String(booking.service ?? "").trim().toUpperCase() === "LCL";
}

function isFclBooking(booking: Record<string, unknown>): boolean {
  return String(booking.service ?? "").trim().toUpperCase() === "FCL";
}

function resolveContainerTypeCode(cargo: Record<string, unknown>): string {
  return String(
    cargo.container_type_code ??
      cargo.container_type ??
      cargo.container_type_name ??
      "",
  ).trim();
}

function buildJobContainerDetailRow(
  containerType: string,
  containerNo?: string | null,
): Record<string, unknown> {
  const no = String(containerNo ?? "").trim();
  return {
    container_type_input: containerType || null,
    container_no: no || null,
    actual_seal_no: null,
    customs_seal_no: null,
    loading_date: null,
    uploading_date: null,
  };
}

/**
 * Ocean FCL booking cargo is grouped by container type:
 *   cargo_details[].container_type_code + cargo_details[].containers[]
 * Job container_details needs one row per physical container (type + container_no).
 */
function mapFclContainerDetailsFromBooking(
  cargoList: unknown[],
): Array<Record<string, unknown>> {
  if (!cargoList.length) return [];

  const containers: Array<Record<string, unknown>> = [];

  for (const cargo of cargoList) {
    const row = cargo as Record<string, unknown>;
    const containerType = resolveContainerTypeCode(row);
    const nested = Array.isArray(row.containers) ? row.containers : [];

    if (nested.length > 0) {
      for (const nestedRow of nested) {
        const container = nestedRow as Record<string, unknown>;
        const containerNo = String(container.container_no ?? "").trim();
        if (!containerNo && !containerType) continue;
        containers.push(buildJobContainerDetailRow(containerType, containerNo));
      }
      continue;
    }

    // Fallback: no nested list — use parent row (type + optional single container_no).
    // Prefer creating `no_of_containers` blank-number rows of the same type when count > 1.
    const declaredCount = toNumberOrNull(row.no_of_containers);
    const containerNo = String(row.container_no ?? "").trim();
    if (!containerNo && !containerType) continue;
    if (declaredCount != null && declaredCount > 1 && !nested.length) {
      for (let i = 0; i < Math.floor(declaredCount); i += 1) {
        containers.push(
          buildJobContainerDetailRow(
            containerType,
            i === 0 ? containerNo || null : null,
          ),
        );
      }
      continue;
    }
    containers.push(buildJobContainerDetailRow(containerType, containerNo));
  }

  return containers;
}

function mapContainerDetailsFromBooking(booking: Record<string, unknown>) {
  const cargoList = Array.isArray(booking.cargo_details)
    ? booking.cargo_details
    : [];

  if (isFclBooking(booking)) {
    return mapFclContainerDetailsFromBooking(cargoList);
  }

  if (!isLclBooking(booking)) return [];

  const containers: Array<Record<string, unknown>> = [];

  for (const cargo of cargoList) {
    const row = cargo as Record<string, unknown>;
    const containerType = resolveContainerTypeCode(row);
    const nested = Array.isArray(row.containers) ? row.containers : [];

    if (nested.length > 0) {
      for (const nestedRow of nested) {
        const container = nestedRow as Record<string, unknown>;
        const containerNo = String(container.container_no ?? "").trim();
        if (!containerNo && !containerType) continue;
        containers.push(buildJobContainerDetailRow(containerType, containerNo));
      }
      continue;
    }

    const containerNo = String(row.container_no ?? "").trim();
    if (!containerNo && !containerType) continue;
    containers.push(buildJobContainerDetailRow(containerType, containerNo));
  }

  return containers;
}

/** True when a booking routing leg has real data (not just move_type / status placeholders). */
function isRoutingRowDefined(row: Record<string, unknown>): boolean {
  return Boolean(
    row.from_port_code ||
      row.from_location_code ||
      row.from_code ||
      row.to_port_code ||
      row.to_location_code ||
      row.to_code ||
      row.carrier_code ||
      row.carrier_name ||
      row.etd ||
      row.eta ||
      row.atd ||
      row.ata ||
      row.flight ||
      row.flight_no ||
      row.rail_no ||
      row.truck_no ||
      row.voyage_number ||
      row.voyage_no ||
      row.vessel ||
      row.vessel_name,
  );
}

function mapRoutingTransportType(
  row: Record<string, unknown>,
  fallback: string,
): string {
  const move = String(row.move_type ?? "").trim().toUpperCase();
  if (move === "AIR") return "Air";
  if (move === "SEA") return "Sea";
  if (move === "ROAD") return "Road";
  if (move === "RAIL") return "Rail";
  return fallback;
}

function mapOceanRoutings(booking: Record<string, unknown>, transportType: string) {
  const routingDetails = (
    Array.isArray(booking.routing_details) ? booking.routing_details : []
  ).filter((r) => isRoutingRowDefined(r as Record<string, unknown>));

  if (routingDetails.length === 0) {
    return [];
  }

  return routingDetails.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      transport_type: mapRoutingTransportType(row, transportType),
      from_port_code:
        row.from_port_code || row.from_location_code || row.from_code || "",
      to_port_code:
        row.to_port_code || row.to_location_code || row.to_code || "",
      carrier_code: row.carrier_code || row.carrier_name || "",
      flight: row.flight || row.flight_no || "",
      rail_no: row.rail_no || "",
      truck_no: row.truck_no || "",
      voyage_number: row.voyage_number || row.voyage_no || "",
      vessel: row.vessel || row.vessel_name || "",
      etd: formatRoutingDate(row.etd),
      eta: formatRoutingDate(row.eta),
      atd: formatRoutingDate(row.atd),
      ata: formatRoutingDate(row.ata),
    };
  });
}

/** Cargo measure placeholders (0 / "0.00") — treat as empty so extract can fill. */
function isEmptyCargoScalar(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === "boolean") return false;
  if (typeof v === "string" && !v.trim()) return true;
  if (typeof v === "number") return Number.isNaN(v) || v === 0;
  if (typeof v === "string") {
    const s = v.trim();
    if (!s) return true;
    const n = Number(s);
    return Number.isFinite(n) && n === 0;
  }
  return false;
}

const CARGO_PLACEHOLDER_KEYS = new Set([
  "gross_weight",
  "gross_weight_kgs",
  "volume",
  "volume_cbm",
  "chargeable_weight",
  "no_of_packages",
  "packages",
  "no_of_containers",
]);

/** Prefer first non-empty cargo scalar (booking/extract alias-safe). */
function firstCargoScalar(...vals: unknown[]): string | number | null {
  for (const v of vals) {
    if (isEmptyCargoScalar(v)) continue;
    return v as string | number;
  }
  return null;
}

/**
 * Normalize house cargo row for Form View + job create:
 * job uses gross_weight/volume; extract often uses gross_weight_kgs/volume_cbm.
 */
function normalizeHouseCargoRow(
  row: Record<string, unknown>,
): Record<string, unknown> {
  const gw = firstCargoScalar(
    row.gross_weight,
    row.gross_weight_kgs,
  );
  const vol = firstCargoScalar(row.volume, row.volume_cbm);
  const pkgs = firstCargoScalar(
    row.no_of_packages,
    row.packages,
    row.no_of_containers,
  );
  const containerNo = firstCargoScalar(
    row.container_no,
    row.container_number,
  );
  const pkgType =
    pickPackageTypeCodeFromCargo(row) ||
    String(row.package_type ?? row.package_type_code ?? "").trim() ||
    "";
  return {
    ...row,
    container_no: containerNo != null ? String(containerNo) : null,
    no_of_packages:
      pkgs != null
        ? typeof pkgs === "number"
          ? pkgs
          : toNumberOrNull(pkgs) ?? pkgs
        : null,
    package_type: pkgType,
    package_type_code: pkgType || null,
    gross_weight: gw ?? "",
    volume: vol ?? "",
    // Aliases for Form View / extract payloads
    gross_weight_kgs: firstCargoScalar(row.gross_weight_kgs, gw) ?? "",
    volume_cbm: firstCargoScalar(row.volume_cbm, vol) ?? "",
    chargeable_weight: firstCargoScalar(row.chargeable_weight) ?? "",
    haz: Boolean(row.haz),
    ...(() => {
      const un_no = String(row.un_no ?? "").trim();
      const class_name = String(row.class_name ?? "").trim();
      const pkg_group = String(row.pkg_group ?? "").trim();
      return {
        ...(un_no ? { un_no } : {}),
        ...(class_name ? { class_name } : {}),
        ...(pkg_group ? { pkg_group } : {}),
      };
    })(),
  };
}

/** Complete haz classification from a cargo row (BE requires all three when haz=true). */
function pickCompleteHazDetails(
  rows: Record<string, unknown>[],
): { un_no: string; class_name: string; pkg_group: string } | null {
  for (const row of rows) {
    if (!row.haz) continue;
    const un_no = String(row.un_no ?? "").trim();
    const class_name = String(row.class_name ?? "").trim();
    const pkg_group = String(row.pkg_group ?? "").trim();
    if (un_no && class_name && pkg_group) {
      return { un_no, class_name, pkg_group };
    }
  }
  return null;
}

/**
 * When haz=true but UN/Class/PKG missing, fill from booking cargo that already
 * has a complete classification (covers leftover extract rows after merge).
 */
function enrichIncompleteHazCargoRows(
  rows: Record<string, unknown>[],
  hazSource: Record<string, unknown>[],
): Record<string, unknown>[] {
  const details = pickCompleteHazDetails(hazSource);
  if (!details) return rows;
  return rows.map((row) => {
    if (!row.haz) return row;
    const un_no = String(row.un_no ?? "").trim();
    const class_name = String(row.class_name ?? "").trim();
    const pkg_group = String(row.pkg_group ?? "").trim();
    if (un_no && class_name && pkg_group) return row;
    return normalizeHouseCargoRow({
      ...row,
      un_no: un_no || details.un_no,
      class_name: class_name || details.class_name,
      pkg_group: pkg_group || details.pkg_group,
    });
  });
}

/**
 * Booking cargo wins per non-empty field; extract fills gaps (by container_no, else index).
 * Unused extract rows are kept so PDF-only lines are not dropped.
 */
function mergeAutomationCargoDetails(
  extractCargo: unknown,
  bookingCargo: unknown,
): Record<string, unknown>[] {
  const extract = (
    Array.isArray(extractCargo) ? extractCargo : []
  ).map((r) =>
    normalizeHouseCargoRow(
      r && typeof r === "object" ? (r as Record<string, unknown>) : {},
    ),
  );
  const booking = (
    Array.isArray(bookingCargo) ? bookingCargo : []
  ).map((r) =>
    normalizeHouseCargoRow(
      r && typeof r === "object" ? (r as Record<string, unknown>) : {},
    ),
  );
  if (!booking.length) return extract;
  if (!extract.length) return booking;

  const used = new Set<number>();
  const result = booking.map((bRow, i) => {
    let eIdx = -1;
    const bCont = String(bRow.container_no ?? "")
      .trim()
      .toLowerCase();
    if (bCont) {
      eIdx = extract.findIndex((e, idx) => {
        if (used.has(idx)) return false;
        return (
          String(e.container_no ?? "")
            .trim()
            .toLowerCase() === bCont
        );
      });
    }
    if (eIdx < 0 && i < extract.length && !used.has(i)) eIdx = i;
    if (eIdx >= 0) used.add(eIdx);
    const eRow = eIdx >= 0 ? extract[eIdx] : {};
    const merged: Record<string, unknown> = { ...eRow };
    for (const [k, v] of Object.entries(bRow)) {
      const empty = CARGO_PLACEHOLDER_KEYS.has(k)
        ? isEmptyCargoScalar(v)
        : isEmptyMergeValue(v);
      if (!empty) merged[k] = v;
    }
    return normalizeHouseCargoRow(merged);
  });
  extract.forEach((e, idx) => {
    if (!used.has(idx)) result.push(e);
  });
  // Leftover extract haz rows may lack UN/Class/PKG — fill from booking when complete
  return enrichIncompleteHazCargoRows(result, booking);
}

function mapCargoDetails(
  booking: Record<string, unknown>,
  transport: "air" | "ocean" = "ocean",
) {
  const cargo = Array.isArray(booking.cargo_details) ? booking.cargo_details : [];
  const isFclOcean =
    transport === "ocean" &&
    String(booking.service ?? "")
      .trim()
      .toUpperCase() === "FCL";
  // BE requires UN/Class/PKG when haz=True — only send haz when complete
  // so Booking→Job (incl. inland / legacy incomplete) does not fail cargo create.
  const un_no = String(booking.un_no ?? "").trim() || null;
  const class_name = String(booking.class_name ?? "").trim() || null;
  const pkg_group = String(booking.pkg_group ?? "").trim() || null;
  const haz =
    Boolean(booking.is_hazardous) && !!un_no && !!class_name && !!pkg_group;
  const hazFields = haz
    ? { haz: true, un_no, class_name, pkg_group }
    : { haz: false };

  const bookingGw = firstCargoScalar(
    booking.gross_weight,
    booking.gross_weight_kgs,
  );
  const bookingVol = firstCargoScalar(
    booking.volume,
    booking.volume_cbm,
    transport === "air" ? booking.volume_weight : null,
  );
  const bookingCw = firstCargoScalar(booking.chargeable_weight);

  // Ocean FCL: expand nested `containers[]` into house cargo rows (one per container_no).
  if (isFclOcean) {
    const expanded: Array<Record<string, unknown>> = [];
    for (const c of cargo) {
      const row = c as Record<string, unknown>;
      const nested = Array.isArray(row.containers) ? row.containers : [];
      if (nested.length > 0) {
        for (const nestedRow of nested) {
          const container = nestedRow as Record<string, unknown>;
          const containerNo = String(container.container_no ?? "").trim();
          const pkgType =
            pickPackageTypeCodeFromCargo(container) ||
            pickPackageTypeCodeFromCargo(row);
          expanded.push(
            normalizeHouseCargoRow({
              container_no: containerNo || null,
              no_of_packages: toNumberOrNull(
                firstCargoScalar(
                  container.no_of_packages,
                  row.no_of_packages,
                  booking.no_of_packages,
                ),
              ),
              package_type: pkgType,
              package_type_code: pkgType || null,
              gross_weight: firstCargoScalar(
                container.gross_weight,
                container.gross_weight_kgs,
                row.gross_weight,
                row.gross_weight_kgs,
                bookingGw,
              ),
              volume: firstCargoScalar(
                container.volume,
                container.volume_cbm,
                row.volume,
                row.volume_cbm,
                bookingVol,
              ),
              chargeable_weight: firstCargoScalar(
                container.chargeable_weight,
                row.chargeable_weight,
                bookingCw,
              ),
              ...hazFields,
            }),
          );
        }
        continue;
      }
      const pkgType = pickPackageTypeCodeFromCargo(row);
      expanded.push(
        normalizeHouseCargoRow({
          container_no: String(row.container_no ?? "").trim() || null,
          no_of_packages: toNumberOrNull(
            firstCargoScalar(
              row.no_of_packages,
              row.no_of_containers,
              booking.no_of_packages,
            ),
          ),
          package_type: pkgType,
          package_type_code: pkgType || null,
          gross_weight: firstCargoScalar(
            row.gross_weight,
            row.gross_weight_kgs,
            bookingGw,
          ),
          volume: firstCargoScalar(row.volume, row.volume_cbm, bookingVol),
          chargeable_weight: firstCargoScalar(
            row.chargeable_weight,
            bookingCw,
          ),
          ...hazFields,
        }),
      );
    }
    if (expanded.length > 0) return expanded;
    // FCL with no cargo rows: still emit haz so container remap keeps booking haz
    return [
      normalizeHouseCargoRow({
        container_no: null,
        no_of_packages: toNumberOrNull(booking.no_of_packages),
        package_type: "",
        package_type_code: null,
        gross_weight: bookingGw ?? "",
        volume: bookingVol ?? "",
        chargeable_weight: bookingCw ?? "",
        ...hazFields,
      }),
    ];
  }

  if (cargo.length === 0) {
    return [
      normalizeHouseCargoRow({
        no_of_packages: toNumberOrNull(booking.no_of_packages),
        package_type: "",
        package_type_code: null,
        gross_weight: bookingGw ?? "",
        volume: bookingVol ?? "",
        chargeable_weight: bookingCw ?? "",
        ...hazFields,
      }),
    ];
  }

  return cargo.map((c) => {
    const row = c as Record<string, unknown>;
    const noOfPackages =
      toNumberOrNull(
        firstCargoScalar(
          row.no_of_packages,
          row.no_of_containers,
          booking.no_of_packages,
        ),
      );
    const pkgType = pickPackageTypeCodeFromCargo(row);

    return normalizeHouseCargoRow({
      container_no: firstCargoScalar(
        row.container_no,
        row.container_number,
      ),
      no_of_packages: noOfPackages,
      package_type: pkgType,
      package_type_code: pkgType || null,
      gross_weight: firstCargoScalar(
        row.gross_weight,
        row.gross_weight_kgs,
        bookingGw,
      ),
      volume: firstCargoScalar(
        transport === "air" ? row.volume_weight : null,
        row.volume,
        row.volume_cbm,
        bookingVol,
      ),
      chargeable_weight: firstCargoScalar(
        row.chargeable_weight,
        bookingCw,
      ),
      ...hazFields,
    });
  });
}

function normalizePpCc(value: unknown): string {
  const raw = String(value ?? "").trim().toUpperCase();
  if (raw === "PP" || raw === "PREPAID") return "Prepaid";
  if (raw === "CC" || raw === "COLLECT") return "Collect";
  return String(value ?? "").trim();
}

function resolveJobUnitFromBookingRow(row: Record<string, unknown>): {
  unit_id: number | null;
  unit_code: string;
} {
  const rawUnit = row.unit ?? row.unit_id;
  const explicitCode = String(row.unit_code ?? "").trim();
  if (rawUnit == null || rawUnit === "") {
    return { unit_id: null, unit_code: explicitCode };
  }
  const rawStr = String(rawUnit).trim();
  const asNum = Number(rawStr);
  if (Number.isFinite(asNum) && !Number.isNaN(asNum) && rawStr === String(asNum)) {
    return { unit_id: asNum, unit_code: explicitCode };
  }
  return { unit_id: null, unit_code: explicitCode || rawStr };
}

/**
 * Cost-side currency/ROE for a booking rate row (cost fields only — no sell fallback).
 */
function resolveBookingRowCostFx(row: Record<string, unknown>): {
  hasCostCurrency: boolean;
  cost_currency_id: string | number;
  cost_currency: string;
  cost_roe: number | null;
} {
  const rawId =
    row.cost_currency_id != null && row.cost_currency_id !== ""
      ? row.cost_currency_id
      : null;
  const rawCode = String(
    row.cost_currency_code ?? row.cost_currency_country_code ?? "",
  ).trim();
  const hasCostCurrency = rawId != null || rawCode !== "";
  return {
    hasCostCurrency,
    cost_currency_id: (rawId as string | number | null) ?? "",
    cost_currency: rawCode,
    cost_roe: toNumberOrNull(row.cost_roe),
  };
}

/** Skip blank booking rate rows so create does not seed empty house/estimate charges. */
function isMeaningfulBookingRateRow(row: Record<string, unknown>): boolean {
  const chargeId = row.charge_id;
  if (
    chargeId != null &&
    String(chargeId).trim() !== "" &&
    Number(chargeId) !== 0 &&
    !Number.isNaN(Number(chargeId))
  ) {
    return true;
  }
  if (String(row.charge_name ?? row.charge_code ?? "").trim()) return true;
  const amountKeys = [
    "sell_per_unit",
    "min_sell",
    "total_sell",
    "sell_amount_total",
    "cost_per_unit",
    "total_cost",
  ] as const;
  for (const key of amountKeys) {
    const n = Number(row[key]);
    if (!Number.isNaN(n) && n !== 0) return true;
  }
  return false;
}

/** Map booking quotation/rate lines to job master-level estimates (FCL Export). */
function mapBookingRateDetailsToEstimates(booking: Record<string, unknown>) {
  const rates = Array.isArray(booking.rate_details) ? booking.rate_details : [];
  return rates.filter((c) => isMeaningfulBookingRateRow(c as Record<string, unknown>)).map((c) => {
    const row = c as Record<string, unknown>;
    const chargeId = row.charge_id != null ? Number(row.charge_id) : null;
    const { unit_id, unit_code } = resolveJobUnitFromBookingRow(row);
    // Estimates are cost-only: use booking cost currency/ROE only.
    const costFx = resolveBookingRowCostFx(row);
    const costCurrencyIdNum = toNumberOrNull(costFx.cost_currency_id);
    return {
      supplier_code: null,
      charge_id: chargeId != null && !Number.isNaN(chargeId) ? chargeId : null,
      pp_cc: normalizePpCc(row.pp_cc) || "Prepaid",
      unit_id,
      ...(unit_code ? { unit_code } : {}),
      no_of_unit:
        parseNoOfUnitForPayload(row.no_of_units) ??
        parseNoOfUnitForPayload(row.no_of_unit),
      currency_id: costCurrencyIdNum,
      roe: costFx.cost_roe,
      cost_per_unit:
        toMoneyOrNull(row.cost_per_unit) ?? toMoneyOrNull(row.sell_per_unit),
      total_cost:
        toMoneyOrNull(row.total_cost) ??
        toMoneyOrNull(row.min_sell) ??
        toMoneyOrNull(row.total_sell) ??
        toMoneyOrNull(row.sell_amount_total),
    };
  });
}

function getOceanExportService(booking: Record<string, unknown>): string {
  return String(booking.service ?? "FCL").trim().toUpperCase();
}

/** Job create API expects "Export" / "Import", not "EXPORT" / "IMPORT". */
function normalizeJobServiceType(
  value: unknown,
  fallback: "Export" | "Import",
): "Export" | "Import" {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  const upper = raw.toUpperCase();
  if (upper === "IMPORT") return "Import";
  if (upper === "EXPORT") return "Export";
  if (raw === "Import" || raw === "Export") return raw;
  return fallback;
}

type OceanBookingChargeProfile = "fcl-export" | "lcl-export" | "other";

function getOceanBookingChargeProfile(
  mode: BookingCreateJobMode,
  booking: Record<string, unknown>,
): OceanBookingChargeProfile | null {
  if (mode !== "ocean-export" && mode !== "ocean-import") return null;
  const service = getOceanExportService(booking);
  if (mode === "ocean-export" && service === "FCL") return "fcl-export";
  if (mode === "ocean-export" && service === "LCL") return "lcl-export";
  return "other";
}

/** FCL export only: master-level estimates from booking rate_details. */
function shouldMapBookingChargesToEstimates(
  mode: BookingCreateJobMode,
  booking: Record<string, unknown>,
): boolean {
  return getOceanBookingChargeProfile(mode, booking) === "fcl-export";
}

function hasBookingRateDetails(booking: Record<string, unknown>): boolean {
  const rates = Array.isArray(booking.rate_details) ? booking.rate_details : [];
  return rates.some((c) =>
    isMeaningfulBookingRateRow(c as Record<string, unknown>),
  );
}

/**
 * House charge lines for job create (mawb_charges / mbl_charges payload shape).
 * @param includeCost LCL export: true (sell + cost). FCL/other/air house: false (sell only).
 *
 * Booking totals already include ROE:
 *   total_sell = sell_per_unit × roe × no_of_units
 *   total_cost = cost_per_unit × roe × no_of_units
 * Job fields:
 *   amount / total_cost (currency) = units × per-unit (no ROE)
 *   sell_local_amount / cost_local_amount = booking totals (ROE already applied)
 */
function mapHouseChargesFromBooking(
  booking: Record<string, unknown>,
  includeCost: boolean,
) {
  const rates = Array.isArray(booking.rate_details) ? booking.rate_details : [];
  return rates.filter((c) => isMeaningfulBookingRateRow(c as Record<string, unknown>)).map((c) => {
    const row = c as Record<string, unknown>;
    const noOfUnit = row.no_of_units || row.no_of_unit || "";
    const qty = toNumberOrNull(noOfUnit);
    const amountPerUnit = toMoneyFormValue(row.sell_per_unit);
    const sellPerUnit = toMoneyOrNull(row.sell_per_unit);
    const minSell = toMoneyOrNull(row.min_sell);
    const roe = row.roe ?? "";
    const costFx = resolveBookingRowCostFx(row);
    const costRoe = costFx.cost_roe;

    // Currency sell: units × sell_per_unit (never use booking.total_sell — that is local).
    let currencySell: number | null = null;
    if (qty != null && sellPerUnit != null && qty > 0 && sellPerUnit > 0) {
      currencySell = roundChargeAmount(qty * sellPerUnit);
    }
    if (minSell != null && minSell > 0) {
      currencySell =
        currencySell != null
          ? roundChargeAmount(Math.max(currencySell, minSell))
          : roundChargeAmount(minSell);
    }
    const amount = currencySell != null ? currencySell : "";

    // Local sell: booking total_sell already has ROE applied.
    const bookingTotalSell =
      toNumberOrNull(row.total_sell) ?? toNumberOrNull(row.sell_amount_total);
    const sellLocalAmount =
      bookingTotalSell != null && bookingTotalSell > 0
        ? roundLocalChargeAmount(bookingTotalSell)
        : sellLocalAmountForPayload(amount, roe, noOfUnit, amountPerUnit);

    const unitCost = includeCost ? toMoneyFormValue(row.cost_per_unit) : "";
    const costPerUnit = includeCost ? toMoneyOrNull(row.cost_per_unit) : null;

    // Currency cost: units × cost_per_unit (never use booking.total_cost — that is local).
    let currencyCost: number | null = null;
    if (
      includeCost &&
      qty != null &&
      costPerUnit != null &&
      qty > 0 &&
      costPerUnit > 0
    ) {
      currencyCost = roundChargeAmount(qty * costPerUnit);
    }
    const totalCost = includeCost
      ? currencyCost != null
        ? currencyCost
        : ""
      : "";

    // Local cost: booking total_cost already has ROE applied.
    const bookingTotalCost = toNumberOrNull(row.total_cost);
    const costLocalAmount = includeCost
      ? bookingTotalCost != null && bookingTotalCost > 0
        ? roundLocalChargeAmount(bookingTotalCost)
        : costLocalAmountForPayload(totalCost, costRoe)
      : "";

    return {
      charge_id: row.charge_id || "",
      // Display-only for Form View; create serializers use charge_id FK
      charge_name: row.charge_name || row.charge_code || "",
      charge_code: row.charge_code || "",
      supplier_code: "",
      pp_cc: row.pp_cc || "",
      // Prefer numeric FKs only — code strings fail MblChargesSerializer
      unit_id: row.unit_id || "",
      no_of_unit: noOfUnit,
      amount,
      amount_per_unit: amountPerUnit,
      currency_id: row.currency_id || "",
      roe,
      // Numeric FK only (like currency_id) — code strings fail MblChargesSerializer
      cost_currency_id: costFx.cost_currency_id,
      cost_roe: costRoe,
      sell_local_amount: sellLocalAmount,
      total_cost: totalCost,
      unit_cost: unitCost,
      cost_local_amount: costLocalAmount,
    };
  });
}

/** Job housing events use `{ type, date }`; send `[]` when booking has none. */
function mapBookingEventsForJob(booking: Record<string, unknown>) {
  const raw = Array.isArray(booking.events) ? booking.events : [];
  if (raw.length === 0) return [];

  const mapped = raw
    .map((e) => {
      const row = e as Record<string, unknown>;
      const type = String(row.type ?? row.event_type ?? "").trim();
      const dateRaw = row.date ?? row.event_date ?? "";
      const date =
        dateRaw instanceof Date
          ? dayjs(dateRaw).isValid()
            ? dayjs(dateRaw).format("YYYY-MM-DD")
            : ""
          : String(dateRaw ?? "").trim();
      if (!type && !date) return null;
      const id =
        row.id != null && row.id !== ""
          ? typeof row.id === "number"
            ? row.id
            : Number(row.id)
          : null;
      return {
        ...(id != null && !Number.isNaN(id) ? { id } : {}),
        type,
        date,
      };
    })
    .filter((row): row is { type: string; date: string; id?: number } => row != null);

  return mapped;
}

function getBookingIdsFromBooking(booking: Record<string, unknown>): number[] {
  const id = booking.id;
  if (id == null || id === "") return [];
  const n = typeof id === "number" ? id : Number(String(id).trim());
  return Number.isFinite(n) && n > 0 ? [n] : [];
}

function toPositiveBookingId(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** House / HAWB number fields used on booking filter rows. */
export function resolveBookingLinkHouseNumber(
  booking: Record<string, unknown>,
): string {
  return String(
    booking.houseno ??
      booking.house_no ??
      booking.hawb_no ??
      booking.hawb_number ??
      booking.hbl_number ??
      "",
  ).trim();
}

export type BookingLinkHouseConflict = {
  id: number;
  bookingCode: string;
  houseNo: string;
};

/** Bookings whose house no already exists on the current job. */
export function getBookingsBlockedByJobHouseNumbers(
  bookings: Record<string, unknown>[],
  existingHouseNumbers: Iterable<string>,
): BookingLinkHouseConflict[] {
  const existing = new Set(
    [...existingHouseNumbers]
      .map((value) => String(value ?? "").trim().toLowerCase())
      .filter(Boolean),
  );
  const blocked: BookingLinkHouseConflict[] = [];
  const seenIds = new Set<number>();

  for (const booking of bookings) {
    const houseNo = resolveBookingLinkHouseNumber(booking);
    if (!houseNo || !existing.has(houseNo.toLowerCase())) continue;

    const id = Number(booking.id ?? "");
    if (!Number.isFinite(id) || id <= 0 || seenIds.has(id)) continue;
    seenIds.add(id);

    blocked.push({
      id,
      bookingCode: String(
        booking.shipment_code ??
          booking.shipment_id ??
          booking.shipment_no ??
          booking.id ??
          "",
      ),
      houseNo,
    });
  }

  return blocked;
}

export function buildDuplicateHouseLinkBlockedMessage(
  blocked: BookingLinkHouseConflict[],
  houseLabel: "HBL" | "HAWB" = "HBL",
): string {
  if (blocked.length === 0) return "";

  if (blocked.length === 1) {
    const item = blocked[0];
    const code = item.bookingCode ? ` ${item.bookingCode}` : "";
    return `Booking${code} has ${houseLabel} ${item.houseNo} which already exists on this job and cannot be linked. Please change the ${houseLabel} number on the booking.`;
  }

  const details = blocked
    .map((item) => `${item.bookingCode || "booking"} (${item.houseNo})`)
    .join(", ");
  return `These bookings have ${houseLabel} numbers that already exist on this job and cannot be linked: ${details}. Please change the ${houseLabel} number on those bookings.`;
}

/**
 * Normalize `customer-service-shipment/filter/` responses into a row array.
 * Handles interceptor-unwrapped bodies, raw Axios responses, and nested `data`.
 */
export function extractCustomerServiceShipmentFilterRows(
  response: unknown,
): Record<string, unknown>[] {
  const asRows = (value: unknown): Record<string, unknown>[] | null => {
    if (Array.isArray(value)) return value as Record<string, unknown>[];
    return null;
  };

  const fromObject = (
    value: unknown,
  ): Record<string, unknown>[] | null => {
    if (!value || typeof value !== "object") return null;
    const obj = value as Record<string, unknown>;
    return (
      asRows(obj.data) ??
      asRows(obj.results) ??
      asRows(obj.result) ??
      null
    );
  };

  const direct = asRows(response);
  if (direct) return direct;

  const fromRoot = fromObject(response);
  if (fromRoot) return fromRoot;

  // Raw AxiosResponse (interceptor not applied): response.data is the API body.
  if (response && typeof response === "object") {
    const maybeAxiosData = (response as Record<string, unknown>).data;
    const nested = fromObject(maybeAxiosData);
    if (nested) return nested;
  }

  return [];
}

/** Unique booking PKs from houses, job.booking_ids, and extra ids (link-booking). */
export function collectLinkedBookingIds(
  housing?: Array<{ booking_id?: unknown }> | null,
  jobBookingIds?: unknown,
  extraIds?: unknown[],
): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  const push = (value: unknown) => {
    const n = toPositiveBookingId(value);
    if (n == null || seen.has(n)) return;
    seen.add(n);
    out.push(n);
  };
  for (const row of housing ?? []) {
    push(row?.booking_id);
  }
  if (Array.isArray(jobBookingIds)) {
    for (const value of jobBookingIds) push(value);
  } else {
    push(jobBookingIds);
  }
  for (const value of extraIds ?? []) push(value);
  return out;
}

type JobCreateFromBookingDocOptions = {
  /** Fresh job-upload document ids (cloned from booking attachments). */
  houseDocumentIds?: number[];
};

/**
 * House `document_ids` for job create — ids returned from
 * `prepareHouseDocumentIdsFromBooking` (booking source ids are already attached).
 */
function mapBookingDocumentsForHousingPayload(
  _booking: Record<string, unknown>,
  houseDocumentIds?: number[],
): { document_ids: number[] } | Record<string, never> {
  if (!houseDocumentIds || houseDocumentIds.length === 0) return {};
  return {
    document_ids: houseDocumentIds
      .map((id) => Number(id))
      .filter((id) => Number.isFinite(id) && id > 0),
  };
}

function getBookingDocumentRows(
  booking: Record<string, unknown>,
): Array<Record<string, unknown>> {
  return Array.isArray(booking.documents)
    ? (booking.documents as Array<Record<string, unknown>>).filter(
        (doc) => doc.id != null,
      )
    : [];
}

/**
 * Copy booking attachments into the job document store the same way PRQ docs
 * are carried into supplier invoice: reference existing `document_id`s on the
 * upload FormData (no file GET / re-download). Backend returns ids that can be
 * attached on the house row.
 */
export async function prepareHouseDocumentIdsFromBooking(
  booking: Record<string, unknown>,
): Promise<number[]> {
  const documents = getBookingDocumentRows(booking);
  if (documents.length === 0) return [];

  const formData = new FormData();
  let index = 0;
  for (const doc of documents) {
    const sourceId = Number(doc.id);
    if (!Number.isFinite(sourceId) || sourceId <= 0) continue;

    const documentName =
      String(doc.document_name ?? doc.doc_name ?? doc.user_file_name ?? "")
        .trim() || `document-${sourceId}`;
    const docCode = String(doc.doc_code ?? "").trim();

    // Same multipart shape as JobDocumentsModal / PRQ→SIN: names + document_id,
    // without downloading the file via GET.
    formData.append(`document_names[${index}]`, documentName);
    formData.append(`doc_code[${index}]`, docCode);
    formData.append(`document_id[${index}]`, String(sourceId));
    index += 1;
  }

  if (index === 0) return [];

  const rawResponse = await postAPICall(URL.jobCreateUploadDocument, formData, {
    headers: {
      "Content-Type": "multipart/form-data",
      ...API_HEADER.headers,
    },
  });
  const body = unwrapPostApiResponseBody(rawResponse);
  if (!isDocumentUploadSuccessful(body)) {
    throw new Error(
      String(body.message ?? "").trim() ||
        "Failed to attach booking documents for job create",
    );
  }

  const uploadedIds = mapUploadDocumentsToDisplayList(
    extractUploadDocumentsFromApiBody(body),
  )
    .map((d) => d.id)
    .filter((id) => Number.isFinite(id) && id > 0);

  if (uploadedIds.length === 0) {
    throw new Error(
      "Booking documents were uploaded but no document ids were returned for job attach.",
    );
  }

  return uploadedIds;
}

const PICKUP_DELIVERY_DETAIL_KEYS = [
  "pickup_location",
  "pickup_from",
  "pickup_from_name",
  "pickup_from_code",
  "pickup_from_code_read",
  "pickup_address",
  "pickup_address_text",
  "pickup_address_id",
  "pickup_address_id_read",
  "planned_pickup_date",
  "actual_pickup_date",
  "transporter_code",
  "transporter_code_read",
  "transporter_name",
  "transporter_email",
  "delivery_location",
  "delivery_from",
  "delivery_from_name",
  "delivery_from_code",
  "delivery_from_code_read",
  "delivery_address",
  "delivery_address_text",
  "delivery_address_id",
  "delivery_address_id_read",
  "planned_delivery_date",
  "actual_delivery_date",
] as const;

function bookingNeedsPickupDeliveryDetail(
  booking: Record<string, unknown>,
): boolean {
  return ![
    "pickup_from_code",
    "pickup_from_code_read",
    "pickup_address_id",
    "pickup_address_id_read",
    "delivery_from_code",
    "delivery_from_code_read",
    "delivery_address_id",
    "delivery_address_id_read",
  ].some((key) => key in booking);
}

function pickupDeliveryFieldsFromBooking(
  detail: Record<string, unknown>,
): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const key of PICKUP_DELIVERY_DETAIL_KEYS) {
    if (key in detail) picked[key] = detail[key];
  }
  return picked;
}

export async function resolveBookingRecordForJobCreate(
  booking: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const hasDocuments = getBookingDocumentRows(booking).length > 0;
  const needsPickupDetail = bookingNeedsPickupDeliveryDetail(booking);
  if (hasDocuments && !needsPickupDetail) {
    return booking;
  }

  const bookingIds = getBookingIdsFromBooking(booking);
  if (bookingIds.length === 0) return booking;

  try {
    const response = (await getAPICall(
      `${URL.customerServiceShipment}${bookingIds[0]}/`,
      API_HEADER,
    )) as {
      success?: boolean;
      status?: boolean;
      data?: Record<string, unknown> | Record<string, unknown>[];
    };
    const raw = response?.data;
    const detail = Array.isArray(raw)
      ? raw.length > 0
        ? (raw[0] as Record<string, unknown>)
        : null
      : raw && typeof raw === "object"
        ? (raw as Record<string, unknown>)
        : null;
    if (!detail) return booking;

    if (hasDocuments) {
      return { ...booking, ...pickupDeliveryFieldsFromBooking(detail) };
    }
    return { ...booking, ...detail };
  } catch (err) {
    console.error("Error fetching booking for job create documents:", err);
    return booking;
  }
}

function buildAirHousing(
  booking: Record<string, unknown>,
  trade: string,
  houseDocumentIds?: number[],
) {
  // Dimensions: do not send dimension_details — BE attaches booking rows
  // (Shipment_dimension_details) onto the house by setting housing_details_id.
  return {
    hawb_no: resolveBookingHouseNumber(booking),
    origin_code: booking.origin_code || booking.origin_code_read || "",
    destination_code:
      booking.destination_code || booking.destination_code_read || "",
    trade,
    routed: normalizeRoutedForHouse(booking.routed),
    routed_by: resolveBookingRoutedBy(booking),
    customer_service: resolveBookingCustomerService(booking),
    agent_name:
      booking.destination_agent_name ||
      booking.forwarder_name ||
      booking.agent_name ||
      "",
    agent_address:
      booking.destination_agent_address || booking.agent_address || "",
    agent_email:
      booking.destination_agent_email || booking.agent_email || "",
    forwarder_id:
      booking.forwarder_id != null ? Number(booking.forwarder_id) : null,
    forwarder_name: booking.forwarder_name || "",
    forwarder_address: booking.forwarder_address || "",
    forwarder_email: booking.forwarder_email || "",
    ...resolveBillingCustomerFromBooking(booking),
    shipper_name: booking.shipper_name || booking.customer_name || "",
    shipper_address: booking.shipper_address || "",
    shipper_email: booking.shipper_email || "",
    consignee_name: booking.consignee_name || "",
    consignee_address: booking.consignee_address || "",
    consignee_email: booking.consignee_email || "",
    notify1_customer_name:
      booking.notify1_customer_name || booking.notify_customer_name || "",
    notify1_customer_address:
      booking.notify1_customer_address || booking.notify_customer_address || "",
    notify1_customer_email:
      booking.notify1_customer_email || booking.notify_customer_email || "",
    notify2_customer_name: booking.notify2_customer_name || "",
    notify2_customer_address: booking.notify2_customer_address || "",
    notify2_customer_email: booking.notify2_customer_email || "",
    cha_name: booking.cha || booking.cha_name || "",
    cha_address: booking.cha_address || "",
    commodity_description: booking.commodity_description || "",
    marks_no: booking.marks_no || "",
    shipment_terms_code:
      booking.shipment_terms_code || booking.shipment_terms_code_read || "",
    shipment_terms_name: booking.shipment_terms_name || "",
    cargo_details: mapCargoDetails(booking, "air"),
    mawb_charges: hasBookingRateDetails(booking)
      ? mapHouseChargesFromBooking(booking, true)
      : [],
    events: mapBookingEventsForJob(booking),
    ...mapBookingDocumentsForHousingPayload(booking, houseDocumentIds),
    ...housePickupDeliveryPayload(readHousePickupDelivery(booking)),
  };
}

function buildOceanHousing(
  booking: Record<string, unknown>,
  trade: string,
  mode: BookingCreateJobMode,
  houseDocumentIds?: number[],
) {
  // Dimensions: do not send dimension_details — BE attaches booking rows
  // (Shipment_dimension_details) onto the house by setting housing_details_id.
  const housing: Record<string, unknown> = {
    hbl_number: resolveBookingHouseNumber(booking),
    origin_code: booking.origin_code || booking.origin_code_read || "",
    destination_code:
      booking.destination_code || booking.destination_code_read || "",
    trade,
    routed: normalizeRoutedForHouse(booking.routed),
    routed_by: resolveBookingRoutedBy(booking),
    customer_service: resolveBookingCustomerService(booking),
    agent_name:
      booking.destination_agent_name ||
      booking.forwarder_name ||
      booking.agent_name ||
      "",
    agent_address: booking.destination_agent_address || booking.agent_address || "",
    agent_email: booking.destination_agent_email || booking.agent_email || "",
    forwarder_id:
      booking.forwarder_id != null ? Number(booking.forwarder_id) : null,
    forwarder_name: booking.forwarder_name || "",
    forwarder_address: booking.forwarder_address || "",
    forwarder_email: booking.forwarder_email || "",
    ...resolveBillingCustomerFromBooking(booking),
    shipper_name: booking.shipper_name || booking.customer_name || "",
    shipper_address: booking.shipper_address || "",
    shipper_email: booking.shipper_email || "",
    consignee_name: booking.consignee_name || "",
    consignee_address: booking.consignee_address || "",
    consignee_email: booking.consignee_email || "",
    notify1_customer_name:
      booking.notify1_customer_name || booking.notify_customer_name || "",
    notify1_customer_address:
      booking.notify1_customer_address || booking.notify_customer_address || "",
    notify1_customer_email:
      booking.notify1_customer_email || booking.notify_customer_email || "",
    notify2_customer_name: booking.notify2_customer_name || "",
    notify2_customer_address: booking.notify2_customer_address || "",
    notify2_customer_email: booking.notify2_customer_email || "",
    cha_name: booking.cha || booking.cha_name || "",
    cha_address: booking.cha_address || "",
    commodity_description: booking.commodity_description || "",
    marks_no: booking.marks_no || "",
    shipment_terms_code:
      booking.shipment_terms_code || booking.shipment_terms_code_read || "",
    shipment_terms_name: booking.shipment_terms_name || "",
    cargo_details: mapCargoDetails(booking),
    events: mapBookingEventsForJob(booking),
    ...mapBookingDocumentsForHousingPayload(booking, houseDocumentIds),
    ...housePickupDeliveryPayload(readHousePickupDelivery(booking)),
  };

  const profile = getOceanBookingChargeProfile(mode, booking);
  if (profile && hasBookingRateDetails(booking)) {
    const includeCost = profile === "lcl-export";
    housing.mbl_charges = mapHouseChargesFromBooking(booking, includeCost);
  }

  return housing;
}

function isEmptyMergeValue(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === "string" && !v.trim()) return true;
  if (Array.isArray(v) && v.length === 0) return true;
  return false;
}

/**
 * Import Job Automation: merge booking into extracted HBL house.
 * - Booking non-empty fields win; extract fills remaining empties.
 * - Charges are exclusive: booking rate_details → mbl_charges when linked
 *   (full sell + cost), otherwise keep extract mbl_charges only (never mix).
 * - Always keep extracted hbl_number.
 */
export function mergeImportAutomationHousingFromBooking(
  extractHouse: Record<string, unknown>,
  booking: Record<string, unknown>,
): Record<string, unknown> {
  syncBookingJobMoneyMode();
  const fromBooking = buildOceanHousing(booking, "Import", "ocean-import");
  const merged: Record<string, unknown> = { ...extractHouse };

  for (const [key, value] of Object.entries(fromBooking)) {
    if (
      key === "hbl_number" ||
      key === "mbl_charges" ||
      key === "cargo_details"
    ) {
      continue;
    }
    if (isEmptyMergeValue(value)) continue;
    merged[key] = value;
  }

  // Cargo: booking non-empty fields win; extract fills gaps (LCL/FCL-aware map above)
  merged.cargo_details = mergeAutomationCargoDetails(
    extractHouse.cargo_details,
    fromBooking.cargo_details,
  );

  // Charges exclusive when booking is linked: full sell + cost from rate_details
  merged.mbl_charges = hasBookingRateDetails(booking)
    ? mapHouseChargesFromBooking(booking, true)
    : [];

  const bookingId = booking.id != null ? Number(booking.id) : null;
  merged.booking_id = Number.isFinite(bookingId as number) ? bookingId : null;
  merged.booking_shipment_code = String(booking.shipment_code ?? "");

  return merged;
}

export function buildJobCreatePayloadFromBooking(
  booking: Record<string, unknown>,
  mode: BookingCreateJobMode,
  options?: JobCreateFromBookingDocOptions,
): Record<string, unknown> {
  syncBookingJobMoneyMode();
  const houseDocumentIds = options?.houseDocumentIds;
  const isInlandExport = mode === "inland-export";
  const isInlandImport = mode === "inland-import";
  const isInland = isInlandExport || isInlandImport;
  const isAir =
    mode === "air-export" || isInland || mode === "air-import";
  const serviceType =
    mode === "air-import" ||
    mode === "ocean-import" ||
    isInlandImport
      ? "Import"
      : "Export";
  const service = isInland
    ? "INLAND"
    : String(booking.service || (isAir ? "AIR" : "FCL"));
  const routingTransport = isAir ? "Air" : "Sea";
  const oceanRoutings = mapOceanRoutings(booking, routingTransport);
  const etd = formatRoutingDate(booking.etd);
  const eta = formatRoutingDate(booking.eta);
  // Match booking_to_job_sync / job UI: Import job_date ← ETA, Export ← ETD.
  const jobDate =
    serviceType === "Import" ? eta : serviceType === "Export" ? etd : null;

  const base: Record<string, unknown> = {
    service,
    service_type: isInlandExport
      ? "EXPORT"
      : isInlandImport
        ? "IMPORT"
        : normalizeJobServiceType(booking.service_type, serviceType),
    ...(isInland
      ? { service_code: String(booking.service_code ?? "").trim() }
      : {}),
    agent:
      booking.destination_agent_code ||
      booking.origin_agent ||
      booking.agent_code ||
      "",
    origin_code: booking.origin_code || booking.origin_code_read || "",
    destination_code:
      booking.destination_code || booking.destination_code_read || "",
    etd,
    eta,
    atd: formatRoutingDate(booking.atd),
    ata: formatRoutingDate(booking.ata),
    job_date: jobDate,
    carrier_code: resolveCarrierCode(booking),
    carrier_name: resolveCarrierName(booking),
    carrier_booking_no: booking.carrier_booking_no || "",
    voyage_number: resolveVoyageNumber(booking) || null,
    booking_ids: getBookingIdsFromBooking(booking),
    estimates: shouldMapBookingChargesToEstimates(mode, booking)
      ? mapBookingRateDetailsToEstimates(booking)
      : [],
    ...(oceanRoutings.length > 0 ? { ocean_routings: oceanRoutings } : {}),
    housing_details: [
      isAir
        ? buildAirHousing(
            booking,
            mode === "air-export" || mode === "inland-export"
              ? "Re Export"
              : "Import",
            houseDocumentIds,
          )
        : buildOceanHousing(
            booking,
            mode === "ocean-export" ? "Export" : "Import",
            mode,
            houseDocumentIds,
          ),
    ],
  };

  if (isAir) {
    const masterNo = resolveBookingMasterNumber(booking);
    const flightNo = resolveFlightNumber(booking);
    return {
      ...base,
      flightno: flightNo || null,
      flight_no: flightNo || null,
      is_direct: booking.is_direct ?? false,
      mawb_no: masterNo,
      mawb_date: formatRoutingDate(
        booking.mawb_date || booking.mbl_date || booking.master_date,
      ),
    };
  }

  const containerDetails = mapContainerDetailsFromBooking(booking);
  const masterNo = resolveBookingMasterNumber(booking);

  return {
    ...base,
    is_direct: booking.is_direct ?? false,
    schedule_id: booking.schedule_id ? String(booking.schedule_id) : null,
    vessel_name: resolveVesselName(booking) || null,
    mbl_number: masterNo || null,
    mbl_date: formatRoutingDate(booking.mbl_date || booking.mawb_date),
    ...(containerDetails.length > 0
      ? { container_details: containerDetails }
      : {}),
    ...(mode === "ocean-import"
      ? {
          igm_no: booking.igm_no ? String(booking.igm_no).trim() : null,
          igm_date: formatRoutingDate(booking.igm_date),
        }
      : {}),
  };
}

export function extractJobDetailsIdFromResponse(
  response: unknown,
): number | undefined {
  const r = response as Record<string, unknown>;
  const data = (r?.data as Record<string, unknown> | undefined) ?? r;
  const nested = data?.data as Record<string, unknown> | undefined;
  const candidates = [
    nested?.job_details_id,
    nested?.id,
    data?.job_details_id,
    data?.id,
    r?.job_details_id,
    r?.id,
  ];
  for (const c of candidates) {
    if (c == null || c === "") continue;
    const n = typeof c === "number" ? c : Number(String(c).trim());
    if (Number.isFinite(n) && n > 0) return n;
  }
  return undefined;
}

export async function fetchJobRecordByDetailsId(
  jobDetailsId: number,
): Promise<Record<string, unknown> | null> {
  const jobListRes = await getAPICall(
    `${URL.jobCreate}${jobDetailsId}/`,
    API_HEADER,
  );
  const body = (jobListRes as { data?: unknown })?.data ?? jobListRes;
  const list = Array.isArray((body as { data?: unknown[] })?.data)
    ? (body as { data: unknown[] }).data
    : Array.isArray(body)
      ? (body as unknown[])
      : [];
  return list.length > 0 ? (list[0] as Record<string, unknown>) : null;
}

export type CreateJobFromBookingOptions = {
  navigate: NavigateFunction;
  mode: BookingCreateJobMode;
  onStart?: () => void;
  onEnd?: () => void;
  invalidateList?: () => void;
};

export async function createJobFromBooking(
  booking: Record<string, unknown>,
  options: CreateJobFromBookingOptions,
): Promise<boolean> {
  const { navigate, mode, onStart, onEnd, invalidateList } = options;
  const jobEditPath = JOB_EDIT_PATH[mode];

  // Only booking-available fields (ETD/ETA). Job-page requireds are enforced later on job Update.
  const bookingGate = validateBookingForJobCreate(booking);
  if (!bookingGate.ok) {
    ToastNotification({
      type: "error",
      message: bookingGate.message,
    });
    return false;
  }

  onStart?.();
  try {
    const bookingForPayload = preferBookingScheduleDates(
      await resolveBookingRecordForJobCreate(booking),
      booking,
    );
    const houseDocumentIds =
      await prepareHouseDocumentIdsFromBooking(bookingForPayload);
    const payload = buildJobCreatePayloadFromBooking(bookingForPayload, mode, {
      houseDocumentIds,
    });
    const response = (await apiCallProtected.post(
      URL.jobCreate,
      payload,
    )) as unknown;
    const jobDetailsId = extractJobDetailsIdFromResponse(response);

    if (!jobDetailsId) {
      ToastNotification({
        type: "error",
        message: "Job was created but no job id was returned from the server.",
      });
      return false;
    }

    ToastNotification({
      type: "success",
      message: "Job created successfully",
    });

    invalidateList?.();

    let job: Record<string, unknown> | null = null;
    try {
      job = await fetchJobRecordByDetailsId(jobDetailsId);
    } catch (fetchErr) {
      console.error("Error fetching job after create:", fetchErr);
    }

    const payloadEstimates = Array.isArray(payload.estimates)
      ? payload.estimates
      : [];

    if (job) {
      const jobEstimates = Array.isArray(job.estimates) ? job.estimates : [];
      const estimates =
        jobEstimates.length > 0 ? jobEstimates : payloadEstimates;
      navigate(jobEditPath, {
        state: {
          job: { ...job, estimates },
          ...(estimates.length > 0 ? { estimates } : {}),
        },
      });
    } else {
      navigate(jobEditPath, {
        state: {
          jobId: jobDetailsId,
          ...(payloadEstimates.length > 0
            ? { estimates: payloadEstimates }
            : {}),
        },
      });
    }
    return true;
  } catch (err: unknown) {
    const axiosErr = err as {
      response?: {
        data?: { message?: string; detail?: string; error?: string };
      };
      message?: string;
    };
    const errMsg =
      axiosErr?.response?.data?.message ||
      axiosErr?.response?.data?.detail ||
      axiosErr?.response?.data?.error ||
      (err instanceof Error ? err.message : "Failed to create job");
    ToastNotification({ type: "error", message: String(errMsg) });
    return false;
  } finally {
    onEnd?.();
  }
}

export type EffectiveServiceType = "AIR" | "FCL" | "LCL" | "INLAND";

export type OtherServiceOption = {
  id?: number | null;
  value: string;
  label?: string;
  transport_mode?: string;
  full_groupage?: string;
};

/** CHA service master codes (aligned with chaJobConfig). */
export const CHA_SERVICE_CODES = ["81", "82", "83", "84", "85", "86"] as const;

export function isChaServiceCode(
  serviceCode: string | undefined | null,
): boolean {
  if (!serviceCode) return false;
  return (CHA_SERVICE_CODES as readonly string[]).includes(
    String(serviceCode).trim(),
  );
}

export function resolveEffectiveServiceFromTransport(
  transportMode: string,
  fullGroupage: string,
): EffectiveServiceType {
  const mode = (transportMode || "").trim().toUpperCase();
  const fg = (fullGroupage || "").trim().toUpperCase();

  // SEA/INLAND + FULL → FCL; SEA/INLAND + GROUPAGE → LCL; AIR/NA → Air
  if ((mode === "SEA" || mode === "INLAND") && fg === "FULL") return "FCL";
  if ((mode === "SEA" || mode === "INLAND") && fg === "GROUPAGE") return "LCL";
  return "AIR";
}

export function findOtherService(
  otherServicesData: OtherServiceOption[],
  serviceCode: string,
): OtherServiceOption | undefined {
  return otherServicesData.find((item) => item.value === serviceCode);
}

export function resolveEffectiveServiceType(
  service: string,
  serviceCode: string | undefined | null,
  otherServicesData: OtherServiceOption[],
): string {
  if (service === "OTHERS" && serviceCode) {
    const selected = findOtherService(otherServicesData, serviceCode);
    if (selected) {
      return resolveEffectiveServiceFromTransport(
        selected.transport_mode || "",
        selected.full_groupage || "",
      );
    }
  }
  return service;
}

export function isOtherServiceInland(
  serviceCode: string | undefined | null,
  otherServicesData: OtherServiceOption[],
): boolean {
  if (!serviceCode) return false;
  const selected = findOtherService(otherServicesData, serviceCode);
  const mode = (selected?.transport_mode || "").trim().toUpperCase();
  // Inland identity (trade/booking) — independent of cargo FCL/LCL/Air format
  return mode === "NA" || mode === "INLAND";
}

export function usesAirCargoStructure(effectiveServiceType: string): boolean {
  return effectiveServiceType === "AIR" || effectiveServiceType === "INLAND";
}

export function getBookingCreatePath(
  serviceType: string,
  trade: string | null | undefined,
  options?: {
    serviceCode?: string;
    otherServicesData?: OtherServiceOption[];
  },
): string | null {
  const { serviceCode, otherServicesData = [] } = options || {};

  if (serviceType === "INLAND") {
    if (trade === "Export") return "/inland/export-booking/create";
    if (trade === "Import") return "/inland/import-booking/create";
    return null;
  }

  if (
    serviceType === "OTHERS" &&
    serviceCode &&
    isOtherServiceInland(serviceCode, otherServicesData)
  ) {
    if (trade === "Export") return "/inland/export-booking/create";
    if (trade === "Import") return "/inland/import-booking/create";
    return null;
  }

  if (serviceType === "AIR") {
    if (trade === "Export") return "/air/export-booking/create";
    if (trade === "Import") return "/air/import-booking/create";
    return null;
  }

  if (serviceType === "FCL" || serviceType === "LCL") {
    if (trade === "Export") return "/SeaExport/export-booking/create";
    if (trade === "Import") return "/SeaExport/import-booking/create";
    return null;
  }

  return null;
}

const SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  KES: "KSh",
  VND: "₫",
  CNY: "¥",
  AED: "د.إ",
  SAR: "ر.س",
  QAR: "ر.ق",
  OMR: "ر.ع.",
  KWD: "د.ك",
  BHD: "د.ب",
};

const COUNTRY_CURRENCY: Record<string, string> = {
  IN: "INR",
  US: "USD",
  KE: "KES",
  VN: "VND",
  CN: "CNY",
  AE: "AED",
  SA: "SAR",
  QA: "QAR",
  OM: "OMR",
  KW: "KWD",
  BH: "BHD",
  GB: "GBP",
  SG: "SGD",
  AU: "AUD",
  CA: "CAD",
  ZA: "ZAR",
  TZ: "TZS",
  UG: "UGX",
  BD: "BDT",
  LK: "LKR",
  NP: "NPR",
  MY: "MYR",
  TH: "THB",
  JP: "JPY",
};

/** Currency symbol for the Sales and Finance outstanding dashboards. */
export function getDashboardCurrencySymbol(
  currencyCode?: string | null,
  countryCode?: string | null,
): string {
  const code =
    String(currencyCode ?? "").trim().toUpperCase() ||
    COUNTRY_CURRENCY[String(countryCode ?? "").trim().toUpperCase()] ||
    "";
  if (!code) return "";
  if (SYMBOLS[code]) return SYMBOLS[code];
  try {
    const symbol = (display: "symbol" | "narrowSymbol") =>
      new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: code,
        currencyDisplay: display,
      })
        .formatToParts(0)
        .find((part) => part.type === "currency")?.value ?? "";
    const standard = symbol("symbol");
    if (standard && standard !== code) return standard;
    const narrow = symbol("narrowSymbol");
    return narrow && narrow !== code ? narrow : "";
  } catch {
    return "";
  }
}

export function formatOutstandingDays(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value).trim();
  const match = text.match(/-?\d[\d,]*(?:\.\d+)?/);
  return match ? match[0] : "—";
}

export function outstandingCountLabel(
  count: number | string | null | undefined,
  singular: "customer" | "branch" | "salesperson",
  formatted: string | number = count ?? 0,
): string {
  const plural = singular === "branch" ? "branches" : `${singular}s`;
  return `${formatted} ${Number(count) === 1 ? singular : plural}`;
}

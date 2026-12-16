import axios from "axios";

const invoiceApi = axios.create({
  baseURL: `${import.meta.env.VITE_API_BASE_URL}ai-workflow`,
});

const AUTH_HEADERS = () => ({
  Authorization: `Bearer ${localStorage.getItem("accessToken") || ""}`,
});

export const VENDOR_INVOICE_AUTOMATION_URLS = {
  list: "/document-upload-list/resource",
  upload: "/upload-invoice/",
  startJob: "/start-creation-invoice/",
} as const;

/** Backend status lifecycle for vendor invoice automation records. */
export type VendorInvoiceFileStatus =
  | "PENDING"
  | "EXTRACTING"
  | "COMPLETED"
  | "FAILED"
  | "INVOICE_CREATION_IN_PROGRESS"
  | "INVOICE_CREATED"
  | "INVOICE_FAILED"
  | string;

export interface VendorInvoiceChargeRow {
  account_code?: string;
  account_name?: string;
  account_id?: string | number;
  hsn_sac_code?: string;
  subledger_code?: string;
  CRN?: string;
  narration?: string;
  shipment_no?: string;
  charge_id?: string | number;
  charge_code?: string;
  charge_name?: string;
  currency_id?: string | number;
  currency_code?: string;
  currency_name?: string;
  roe?: string;
  amount?: string;
  amount_in_local?: string;
  tax_code?: string;
  Dr_Cr?: string;
  cgst?: number;
  sgst?: number;
  igst?: number;
  cgst_rate?: number;
  sgst_rate?: number;
  igst_rate?: number;
}

export interface VendorInvoiceExtractedData {
  date?: string;
  prq_reference_no?: string;
  agent_id?: string | number;
  agent_name?: string;
  Inv_Crn_no?: string;
  customer_gst_no?: string;
  location_gst_no?: string;
  taxable_amount?: string;
  non_taxable_amount?: string;
  cgst_amount?: string;
  sgst_amount?: string;
  igst_amount?: string;
  Inv_crn_amount?: string;
  approved_amount?: string;
  difference_amount?: string;
  due_date?: string;
  status?: string;
  Dr_Cr?: string;
  type?: string;
  job_no?: string;
  master_bl?: string;
  day_book_id?: string | number;
  day_book_name?: string;
  state_id?: string | number;
  state_name?: string;
  currency_id?: string | number;
  currency_code?: string;
  currency_name?: string;
  charges_data?: VendorInvoiceChargeRow[];
  /** Upload-selected path; ignored on supplier-invoice POST. */
  creation_context?: VendorInvoiceCreationContext | string;
  supplier_invoice_payload?: { creation_context?: VendorInvoiceCreationContext | string };
  /** Master-match / enrich warnings from the backend (user-facing). */
  enrichment_error?: string;
}

/** Editable preview values. Display names stay on the form; ids go in the payload. */
export interface VendorInvoiceOverrideCharge {
  shipment_no: string;
  charge_id: string;
  charge_name: string;
  /** Chart of Accounts — same as Supplier Invoice charge row. */
  account_id: string;
  account_code: string;
  account_name: string;
  subledger_code: string;
  /** Cost / Revenue / Neutral — SI default Cost. */
  CRN: string;
  currency_id: string;
  currency_code: string;
  roe: string;
  amount: string;
  amount_in_local: string;
  Dr_Cr: string;
  narration: string;
  tax_code: string;
}

/**
 * How automation was opened / which expense path to run.
 * - indirect_expense | accounts: Indirect Expense (account amounts, no shipment/charge)
 * - job_expense: Job Expense from Accounts Master toggle (shipment + charge, SI parity)
 * - job_master / job_house: Job Create-SI (existing job flows)
 * GST/TDS stay on SI edit after create.
 */
export type VendorInvoiceCreationContext =
  | "accounts"
  | "indirect_expense"
  | "job_expense"
  | "job_master"
  | "job_house";

export const VENDOR_INVOICE_EXPENSE_TYPE_OPTIONS = [
  { value: "job_expense" as const, label: "Job Expense" },
  { value: "indirect_expense" as const, label: "Indirect Expense" },
];

const VENDOR_INVOICE_EXPENSE_TYPE_STORAGE_KEY =
  "vendorInvoiceExpenseTypeByRecord";

/**
 * Accounts / Direct paths may edit shipment in preview.
 * Job pages (job_master / job_house) keep shipment locked unless reviewing a Direct upload.
 */
export function canSelectVendorInvoiceExpenseType(
  context: VendorInvoiceCreationContext | null | undefined,
): boolean {
  return (
    context == null ||
    context === "accounts" ||
    context === "indirect_expense" ||
    context === "job_expense"
  );
}

/** Persist upload Expense Type until Review (same browser session). */
export function rememberVendorInvoiceExpenseType(
  recordId: number,
  context: "job_expense" | "indirect_expense",
): void {
  if (!Number.isFinite(recordId)) return;
  try {
    const raw = sessionStorage.getItem(VENDOR_INVOICE_EXPENSE_TYPE_STORAGE_KEY);
    const map =
      raw && typeof raw === "string" ? (JSON.parse(raw) as Record<string, string>) : {};
    map[String(recordId)] = context;
    sessionStorage.setItem(
      VENDOR_INVOICE_EXPENSE_TYPE_STORAGE_KEY,
      JSON.stringify(map),
    );
  } catch {
    /* ignore storage failures */
  }
}

function recallVendorInvoiceExpenseType(
  recordId: number,
): "job_expense" | "indirect_expense" | null {
  try {
    const raw = sessionStorage.getItem(VENDOR_INVOICE_EXPENSE_TYPE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    const value = map[String(recordId)];
    if (value === "job_expense" || value === "indirect_expense") return value;
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Resolve Expense Type for review/start. Default is always Job Expense.
 * Prefers session memory, then stamped extracted_data.creation_context.
 */
export function resolveVendorInvoiceExpenseType(
  record?: VendorInvoiceRecord | null,
): "job_expense" | "indirect_expense" {
  if (record?.id != null) {
    const remembered = recallVendorInvoiceExpenseType(record.id);
    if (remembered) return remembered;
  }
  const extracted = record?.extracted_data;
  const raw = String(
    extracted?.creation_context ??
      extracted?.supplier_invoice_payload?.creation_context ??
      "",
  )
    .trim()
    .toLowerCase();
  if (raw === "indirect_expense" || raw === "accounts") return "indirect_expense";
  return "job_expense";
}

/** Indirect Expense: account-based CRJ (no shipment / charge master). */
export function isIndirectExpenseContext(
  context: VendorInvoiceCreationContext | null | undefined,
): boolean {
  return context === "accounts" || context === "indirect_expense";
}

/** Job Expense: shipment + charge lines (manual CRJ parity). */
export function isJobExpenseContext(
  context: VendorInvoiceCreationContext | null | undefined,
): boolean {
  return (
    context === "job_master" ||
    context === "job_house" ||
    context === "job_expense"
  );
}

/** Display account as `{account_name} - {code}` (Indirect Expense / CoA preview). */
export function formatVendorInvoiceAccountDisplay(
  accountName?: string | null,
  accountCode?: string | null,
): string {
  const code = textValue(accountCode);
  let name = textValue(accountName);
  if (name && code) {
    // Normalize older "code - name - …" storage to name - code.
    if (name.startsWith(`${code} - `)) {
      name = name.slice(code.length + 3).trim();
    }
    if (name.endsWith(` - ${code}`)) return name;
    return `${name} - ${code}`;
  }
  return name || code;
}

/** Same shape as SupplierInvoiceJobPrefillCharge — job estimate/house cost candidates. */
export type VendorInvoiceCandidateCharge = {
  shipment_no: string;
  charge_id: number | null;
  charge_name?: string;
  currency_id?: string | number | null;
  roe?: string | number | null;
  amount?: string | number | null;
  supplier_code?: string;
  supplier_name?: string;
};

export type VendorInvoiceAutomationSession = {
  shipmentNo: string;
  creation_context: VendorInvoiceCreationContext;
  candidate_charges?: VendorInvoiceCandidateCharge[];
};

export interface VendorInvoiceOverrideDraft {
  day_book_id: string;
  day_book_name: string;
  state_id: string;
  state_name: string;
  currency_id: string;
  currency_code: string;
  currency_name: string;
  date: string;
  due_date: string;
  Inv_Crn_no: string;
  taxable_amount: string;
  Inv_crn_amount: string;
  status: string;
  agent_id: string;
  agent_name: string;
  /** INV | CRN — same as Supplier Invoice type; drives header/charge Dr_Cr defaults. */
  type: "INV" | "CRN";
  Dr_Cr: string;
  customer_gst_no: string;
  location_gst_no: string;
  charges_data: VendorInvoiceOverrideCharge[];
}

export interface VendorInvoiceRecord {
  id: number;
  file_name?: string;
  file_url?: string;
  status?: VendorInvoiceFileStatus;
  failer_message?: string | null;
  extracted_data?: VendorInvoiceExtractedData;
  supplier_invoice_id?: number;
  invoice_id?: number;
  created_invoice_id?: number;
}

interface UploadResult {
  statusCode?: number;
  message?: string;
  record_id?: number;
  file_name?: string;
  file_url?: string;
  status?: string;
  /** @deprecated Prefer file_name from API */
  filename?: string;
  uploaded?: Array<{ filename: string; size_kb: number; id?: number }>;
  errors?: Array<{ filename: string; error: string }>;
}

function authConfig(extra?: Record<string, string>) {
  return { headers: { ...AUTH_HEADERS(), ...extra } };
}

function normalizeStatus(status?: string | null): string {
  return String(status ?? "").trim().toUpperCase();
}

function isRecordObject(value: unknown): value is VendorInvoiceRecord {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Number.isFinite(Number((value as VendorInvoiceRecord).id))
  );
}

/**
 * Supports resource responses:
 * - { data: { id, status, extracted_data, ... } }  (single record)
 * - { data: { rows: [...] } } | { data: [...] }
 * - { rows: [...] } | { files: [...] } | [...]
 */
function parseInvoiceRecords(data: unknown): VendorInvoiceRecord[] {
  const payload = data as Record<string, unknown> | null | undefined;
  if (!payload || typeof payload !== "object") return [];

  const nested = payload.data;

  if (isRecordObject(nested)) {
    return [nested];
  }

  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const nestedObj = nested as Record<string, unknown>;
    if (Array.isArray(nestedObj.rows)) {
      return nestedObj.rows as VendorInvoiceRecord[];
    }
    if (Array.isArray(nestedObj.files)) {
      return nestedObj.files as VendorInvoiceRecord[];
    }
  }

  if (Array.isArray(nested)) {
    return nested as VendorInvoiceRecord[];
  }

  if (Array.isArray(payload.rows)) {
    return payload.rows as VendorInvoiceRecord[];
  }
  if (Array.isArray(payload.files)) {
    return payload.files as VendorInvoiceRecord[];
  }
  if (Array.isArray(data)) {
    return data as VendorInvoiceRecord[];
  }

  return [];
}

/** Master-level start-creation payload: business Job ID (`job_id`). */
export function getMasterShipmentNo(
  jobData?: { job_id?: string | number | null; id?: string | number | null } | null,
): string {
  return String(jobData?.job_id ?? "").trim();
}

/** House-level start-creation payload: house `shipment_id`. */
export function getHouseShipmentNo(house: Record<string, unknown>): string {
  return String(house.shipment_id ?? "").trim();
}

export async function uploadVendorInvoicePdf(
  files: File[],
  shipmentNo?: string,
  creationContext?: VendorInvoiceCreationContext,
): Promise<{ recordId: number; filename: string }> {
  const fd = new FormData();
  files.forEach((f) => fd.append("invoice_attachments", f));
  const shipment = String(shipmentNo ?? "").trim();
  if (shipment) fd.append("shipment_no", shipment);
  const expenseType =
    creationContext === "indirect_expense" || creationContext === "accounts"
      ? "indirect_expense"
      : creationContext
        ? "job_expense"
        : "";
  if (expenseType) fd.append("creation_context", expenseType);
  const { data } = await invoiceApi.post<UploadResult>(
    VENDOR_INVOICE_AUTOMATION_URLS.upload,
    fd,
    authConfig({ "Content-Type": "multipart/form-data" }),
  );
  const uploaded = data;
  const recordId = uploaded?.record_id;
  if (recordId == null) {
    throw new Error("Upload succeeded but no record id was returned.");
  }
  if (expenseType === "job_expense" || expenseType === "indirect_expense") {
    rememberVendorInvoiceExpenseType(recordId, expenseType);
  }
  return {
    recordId,
    filename:
      uploaded.file_name ??
      uploaded.filename ??
      files[0]?.name ??
      "invoice.pdf",
  };
}

export async function fetchVendorInvoiceRecord(
  recordId: number,
  signal?: AbortSignal,
): Promise<VendorInvoiceRecord | null> {
  try {
    const { data } = await invoiceApi.get(
      `${VENDOR_INVOICE_AUTOMATION_URLS.list}/${recordId}`,
      { ...authConfig(), signal },
    );
    const records = parseInvoiceRecords(data);
    return records.find((r) => r.id === recordId) ?? records[0] ?? null;
  } catch (error: unknown) {
    // Make polling robust against transient "not ready yet" states.
    if (isVendorInvoiceAbortError(error)) {
      throw error;
    }

    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      if (status === 404) {
        // "Record not found" can occur while backend is still preparing it.
        return null;
      }

      const payload = error.response?.data as
        | { message?: unknown; error?: unknown; data?: { error?: unknown } }
        | undefined;
      const backendError =
        payload?.data?.error ?? payload?.error ?? payload?.message;

      throw new Error(
        backendError != null && String(backendError).trim() !== ""
          ? String(backendError)
          : "Failed to fetch record.",
      );
    }

    throw new Error("Failed to fetch record.");
  }
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function abortError() {
  return new DOMException("Aborted", "AbortError");
}

export function isVendorInvoiceAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") return true;
  if (error instanceof Error && error.name === "AbortError") return true;
  return axios.isAxiosError(error) && error.code === "ERR_CANCELED";
}

export async function pollVendorInvoiceRecord(
  recordId: number,
  isDone: (record: VendorInvoiceRecord) => boolean,
  options?: { intervalMs?: number; maxAttempts?: number; signal?: AbortSignal },
): Promise<VendorInvoiceRecord> {
  const intervalMs = options?.intervalMs ?? 3000;
  const maxAttempts = options?.maxAttempts ?? 60;
  const signal = options?.signal;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (signal?.aborted) throw abortError();
    const record = await fetchVendorInvoiceRecord(recordId, signal);
    if (record && isDone(record)) return record;
    await sleep(intervalMs, signal);
  }
  throw new Error("Timed out waiting for invoice processing.");
}

export async function startVendorInvoiceCreation(
  payload: VendorInvoiceStartPayload,
): Promise<unknown> {
  const { data } = await invoiceApi.post(
    VENDOR_INVOICE_AUTOMATION_URLS.startJob,
    payload,
    authConfig(),
  );
  return data;
}

export interface VendorInvoiceStartCharge {
  shipment_no: string;
  /** Null/omit for accounts direct-account rows (SI parity). */
  charge_id: number | null;
  charge_name: string;
  currency_id: number;
  roe: string;
  amount: string;
  amount_in_local: string;
  Dr_Cr: string;
  narration: string;
  /** Optional — SI does not always require SAC (e.g. overseas). */
  tax_code?: string;
  account_code?: string;
  account_name?: string;
  subledger_code?: string;
  CRN?: string;
}

export interface VendorInvoiceStartPayload {
  record_ids: number[];
  shipment_no: string;
  day_book_id: number;
  state_id: number | null;
  currency_id: number;
  date: string;
  due_date?: string;
  Inv_Crn_no: string;
  taxable_amount: string;
  Inv_crn_amount: string;
  status: string;
  agent_id: number;
  agent_name: string;
  /** INV | CRN — same as Supplier Invoice type. */
  type: "INV" | "CRN";
  Dr_Cr: string;
  customer_gst_no: string;
  location_gst_no: string;
  /** Overseas CRJ daybook — same as Supplier Invoice is_agent */
  is_agent: boolean;
  /** Always false on this automation path (RCM out of scope). */
  is_rcm: false;
  creation_context: VendorInvoiceCreationContext;
  charges_data: VendorInvoiceStartCharge[];
}

function textValue(value: unknown): string {
  return String(value ?? "").trim();
}

function toIsoDateString(value: unknown): string {
  const raw = textValue(value);
  if (!raw) return "";
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "";
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const day = String(parsed.getDate()).padStart(2, "0");
  return `${parsed.getFullYear()}-${month}-${day}`;
}

function toAmountString(value: unknown, fallback = ""): string {
  const raw = textValue(value);
  if (!raw) return fallback;
  const num = Number(raw.replace(/,/g, ""));
  return Number.isFinite(num) ? num.toFixed(2) : raw;
}

export function normalizeVendorInvoiceDrCr(value: unknown): string {
  const raw = textValue(value).toUpperCase();
  if (raw === "DR" || raw === "D" || raw === "DEBIT") return "DR";
  if (raw === "CR" || raw === "C" || raw === "CREDIT") return "CR";
  return "";
}

function idString(value: unknown): string {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? String(num) : "";
}

export function isJobVendorInvoiceContext(
  context: VendorInvoiceCreationContext | null | undefined,
): boolean {
  // Job pages only — candidate charge prefill; Accounts job_expense has no job candidates.
  return context === "job_master" || context === "job_house";
}

function normalizeSupplierMatchKey(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Normalize Supplier Invoice type (INV/CRN). */
export function normalizeVendorInvoiceType(value: unknown): "INV" | "CRN" {
  const raw = textValue(value).toUpperCase();
  if (raw === "CRN" || raw === "CREDIT NOTE" || raw === "CREDIT_NOTE") return "CRN";
  return "INV";
}

/** Same Dr/Cr defaults as SupplierInvoiceCreate.getDrCrDefaultsByType. */
export function getVendorInvoiceDrCrDefaultsByType(
  type: "INV" | "CRN",
): { header: string; charge: string } {
  return type === "CRN"
    ? { header: "DR", charge: "CR" }
    : { header: "CR", charge: "DR" };
}

/** INV header Cr → charge Dr; CRN header Dr → charge Cr (SI defaults). */
export function defaultChargeDrCrFromHeader(headerDrCr: unknown): string {
  return normalizeVendorInvoiceDrCr(headerDrCr) === "DR" ? "CR" : "DR";
}

/** Same vendor filter as SupplierInvoiceCreate.applyPrefillChargesForSupplier. */
export function filterVendorInvoiceCandidateCharges(
  candidates: VendorInvoiceCandidateCharge[] | null | undefined,
  supplierCodeRaw?: string | null,
  supplierNameRaw?: string | null,
): VendorInvoiceCandidateCharge[] {
  const rows = Array.isArray(candidates) ? candidates : [];
  const supplierCode = textValue(supplierCodeRaw);
  const supplierName = textValue(supplierNameRaw);
  if (!supplierCode && !supplierName) return [];

  const codeKey = normalizeSupplierMatchKey(supplierCode);
  const nameKey = normalizeSupplierMatchKey(supplierName);
  return rows.filter((c) => {
    const rowCode = normalizeSupplierMatchKey(textValue(c.supplier_code));
    const rowName = normalizeSupplierMatchKey(textValue(c.supplier_name));
    if (codeKey && rowCode && rowCode === codeKey) return true;
    if (nameKey && rowName && rowName === nameKey) return true;
    return false;
  });
}

/** Map job candidates → override charge rows (operational only; no GST/TDS). */
export function mapCandidateChargesToOverrideCharges(
  candidates: VendorInvoiceCandidateCharge[],
  fallbackShipmentNo: string,
  headerDrCr: string,
): VendorInvoiceOverrideCharge[] {
  const shipmentFallback = textValue(fallbackShipmentNo);
  const lineDrCr = defaultChargeDrCrFromHeader(headerDrCr);

  return candidates
    .map((c) => {
      const chargeId = c.charge_id != null ? Number(c.charge_id) : NaN;
      if (!Number.isFinite(chargeId) || chargeId <= 0) return null;
      const amount = toAmountString(c.amount);
      if (!amount) return null;
      const roe = toAmountString(c.roe, "1.00");
      const amountNum = Number(amount);
      const roeNum = Number(roe);
      const local =
        Number.isFinite(amountNum) && Number.isFinite(roeNum)
          ? (amountNum * roeNum).toFixed(2)
          : amount;
      const shipment = textValue(c.shipment_no) || shipmentFallback;
      const chargeName = textValue(c.charge_name);
      return {
        shipment_no: shipment,
        charge_id: String(chargeId),
        charge_name: chargeName,
        account_id: "",
        account_code: "",
        account_name: "",
        subledger_code: "",
        CRN: "Cost",
        currency_id: idString(c.currency_id),
        currency_code: "",
        roe,
        amount,
        amount_in_local: local,
        Dr_Cr: lineDrCr,
        narration: chargeName,
        tax_code: "",
      } satisfies VendorInvoiceOverrideCharge;
    })
    .filter(Boolean) as VendorInvoiceOverrideCharge[];
}

function emptyOverrideCharge(
  shipmentNo: string,
  headerDrCr: string,
): VendorInvoiceOverrideCharge {
  return {
    shipment_no: shipmentNo,
    charge_id: "",
    charge_name: "",
    account_id: "",
    account_code: "",
    account_name: "",
    subledger_code: "",
    CRN: "Cost",
    currency_id: "",
    currency_code: "",
    roe: "1.00",
    amount: "",
    amount_in_local: "",
    Dr_Cr: defaultChargeDrCrFromHeader(headerDrCr),
    narration: "",
    tax_code: "",
  };
}

export function buildVendorInvoiceOverrideDraft(
  extracted: VendorInvoiceExtractedData | null | undefined,
  shipmentNo: string,
): VendorInvoiceOverrideDraft {
  const headerShipment = shipmentNo.trim();
  // Type drives header/charge Dr_Cr (SI parity). Prefer extracted type; else infer from header Dr_Cr.
  const extractedType = textValue(extracted?.type);
  const invoiceType: "INV" | "CRN" = extractedType
    ? normalizeVendorInvoiceType(extractedType)
    : normalizeVendorInvoiceDrCr(extracted?.Dr_Cr) === "DR"
      ? "CRN"
      : "INV";
  const defaults = getVendorInvoiceDrCrDefaultsByType(invoiceType);
  const headerDrCr = defaults.header;
  const sourceCharges = Array.isArray(extracted?.charges_data)
    ? extracted.charges_data
    : [];
  const charges =
    sourceCharges.length > 0
      ? sourceCharges.map((row) => ({
          shipment_no: headerShipment || textValue(row.shipment_no),
          charge_id: idString(row.charge_id),
          charge_name: textValue(row.charge_name),
          account_id: idString(row.account_id),
          account_code: textValue(row.account_code),
          account_name: textValue(row.account_name),
          subledger_code: textValue(row.subledger_code),
          CRN: textValue(row.CRN) || "Cost",
          currency_id: idString(row.currency_id) || idString(extracted?.currency_id),
          currency_code:
            textValue(row.currency_code) || textValue(extracted?.currency_code),
          roe: toAmountString(row.roe, "1.00"),
          amount: toAmountString(row.amount),
          amount_in_local: toAmountString(row.amount_in_local),
          Dr_Cr:
            normalizeVendorInvoiceDrCr(row.Dr_Cr) ||
            defaultChargeDrCrFromHeader(headerDrCr),
          narration: textValue(row.narration) || textValue(row.charge_name),
          tax_code: textValue(row.tax_code) || textValue(row.hsn_sac_code),
        }))
      : [emptyOverrideCharge(headerShipment, headerDrCr)];

  return {
    day_book_id: idString(extracted?.day_book_id),
    day_book_name: textValue(extracted?.day_book_name),
    state_id: idString(extracted?.state_id),
    state_name: textValue(extracted?.state_name),
    currency_id: idString(extracted?.currency_id),
    currency_code: textValue(extracted?.currency_code),
    currency_name: textValue(extracted?.currency_name),
    date: toIsoDateString(extracted?.date),
    due_date: toIsoDateString(extracted?.due_date) || toIsoDateString(extracted?.date),
    Inv_Crn_no: textValue(extracted?.Inv_Crn_no),
    taxable_amount: toAmountString(extracted?.taxable_amount),
    Inv_crn_amount: toAmountString(extracted?.Inv_crn_amount),
    status: textValue(extracted?.status) || "UNPOSTED",
    agent_id: idString(extracted?.agent_id),
    // Unresolved master id → leave the name blank so the user picks the vendor.
    agent_name: idString(extracted?.agent_id) ? textValue(extracted?.agent_name) : "",
    type: invoiceType,
    Dr_Cr: headerDrCr,
    customer_gst_no: textValue(extracted?.customer_gst_no),
    location_gst_no: textValue(extracted?.location_gst_no),
    charges_data: charges,
  };
}

export function isOverseasCrjDaybook(dayBookName?: string | null): boolean {
  return textValue(dayBookName).toUpperCase().includes("OVERSEAS");
}

function parseMoneyNumber(value: string | number | null | undefined): number | null {
  const raw = String(value ?? "")
    .replace(/,/g, "")
    .trim();
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

/**
 * SI-style approved = |sum(Dr) − sum(Cr)| of amount_in_local.
 * Charge GST is ignored (Calculate GST on SI edit).
 */
export function approvedAmountFromVendorCharges(
  charges: Array<{
    amount?: string | number | null;
    amount_in_local?: string | number | null;
    Dr_Cr?: string | null;
  }>,
  headerDrCr?: string | null,
): string {
  const header = normalizeVendorInvoiceDrCr(headerDrCr) || "DR";
  let net = 0;
  let saw = false;
  for (const row of charges) {
    const amt =
      parseMoneyNumber(row.amount_in_local) ?? parseMoneyNumber(row.amount);
    if (amt == null) continue;
    saw = true;
    const side = normalizeVendorInvoiceDrCr(row.Dr_Cr) || header;
    net += side === "CR" ? -amt : amt;
  }
  if (!saw) return "";
  return toAmountString(Math.abs(net));
}

export function differenceAmountFromApproved(
  invCrnAmount: string | number | null | undefined,
  approvedAmount: string | number | null | undefined,
): string {
  const inv = parseMoneyNumber(invCrnAmount);
  const approved = parseMoneyNumber(approvedAmount);
  if (inv == null || approved == null) return "";
  return toAmountString(inv - approved);
}

/** Drop shipment/global-search noise from Indirect Expense enrichment text. */
export function filterIndirectExpenseEnrichmentError(
  message?: string | null,
): string {
  const raw = String(message ?? "").trim();
  if (!raw) return "";
  return raw
    .split(/\s*;\s*/)
    .map((part) => part.trim())
    .filter((part) => {
      const lower = part.toLowerCase();
      if (!part) return false;
      if (lower.includes("shipment")) return false;
      if (lower.includes("global-search")) return false;
      if (lower.includes("container")) return false;
      if (lower.includes("charge master")) return false;
      return true;
    })
    .join("; ");
}

export function isVendorInvoiceAlreadyCreated(status?: string | null): boolean {
  return normalizeStatus(status) === "INVOICE_CREATED";
}

function hasPositiveId(value: string): boolean {
  const num = Number(value);
  return Number.isFinite(num) && num > 0;
}

/** SI direct-account row: GL filled, charge/shipment optional. */
export function isAccountBasedVendorChargeRow(row: {
  account_id?: string | number | null;
  account_code?: string | null;
  account_name?: string | null;
}): boolean {
  return (
    hasPositiveId(idString(row.account_id)) ||
    Boolean(textValue(row.account_code)) ||
    Boolean(textValue(row.account_name))
  );
}

/** True only when every start-creation override field is present. */
export function isVendorInvoiceOverrideReady(
  shipmentNo: string,
  draft: VendorInvoiceOverrideDraft | null | undefined,
  creationContext: VendorInvoiceCreationContext = "job_expense",
): boolean {
  return !hasVendorInvoiceOverrideFieldErrors(
    getVendorInvoiceOverrideFieldErrors(shipmentNo, draft, creationContext),
  );
}

export type VendorInvoiceFieldErrors = {
  header: Partial<Record<string, string>>;
  charges: Array<Partial<Record<string, string>>>;
};

/**
 * Pre-create checks aligned with Supplier Invoice create (operational draft only).
 * Indirect Expense: account amounts only (no shipment/charge).
 * Job Expense: shipment + charge required (manual CRJ parity).
 * GST/TDS calculate + supporting-doc gates remain on SI edit after redirect.
 */
export function getVendorInvoiceOverrideFieldErrors(
  shipmentNo: string,
  draft: VendorInvoiceOverrideDraft | null | undefined,
  creationContext: VendorInvoiceCreationContext = "job_expense",
): VendorInvoiceFieldErrors {
  const header: VendorInvoiceFieldErrors["header"] = {};
  const charges: VendorInvoiceFieldErrors["charges"] = [];
  const indirect = isIndirectExpenseContext(creationContext);
  if (!draft) {
    if (!indirect) header.shipment_no = "Shipment number is required";
    return { header, charges };
  }
  const shipment = shipmentNo.trim();
  if (!shipment && !indirect) header.shipment_no = "Shipment number is required";
  if (!hasPositiveId(draft.day_book_id)) header.day_book_id = "Day Book is required";
  // SI: India + LOCAL CRJ requires state; overseas may omit (same as is_agent daybook).
  if (!isOverseasCrjDaybook(draft.day_book_name) && !hasPositiveId(draft.state_id)) {
    header.state_id = "State is required";
  }
  if (!hasPositiveId(draft.currency_id)) header.currency_id = "Currency is required";
  if (!toIsoDateString(draft.date)) header.date = "Date is required";
  if (!textValue(draft.Inv_Crn_no)) header.Inv_Crn_no = "Inv / CRN No. is required";
  if (!textValue(draft.taxable_amount)) header.taxable_amount = "Taxable amount is required";
  if (!textValue(draft.Inv_crn_amount)) header.Inv_crn_amount = "Inv / CRN amount is required";
  if (!textValue(draft.status)) header.status = "Status is required";
  if (!hasPositiveId(draft.agent_id) || !textValue(draft.agent_name)) {
    header.agent_id = "Vendor/Supplier is required";
  }
  if (!draft.type) header.type = "Type is required";
  if (!normalizeVendorInvoiceDrCr(draft.Dr_Cr)) header.Dr_Cr = "Dr/Cr is required";
  if (!draft.charges_data.length) {
    header.charges_data = indirect
      ? "At least one amount line is required"
      : "At least one charge line is required";
  } else {
    const hasNonZeroAmount = draft.charges_data.some((row) => {
      const n = Number(textValue(row.amount).replace(/,/g, ""));
      return Number.isFinite(n) && n !== 0;
    });
    if (!hasNonZeroAmount) {
      header.charges_data = indirect
        ? "Please enter at least one amount before saving."
        : "Please enter at least one charge before saving.";
    }
    draft.charges_data.forEach((row, index) => {
      const rowErrors: Partial<Record<string, string>> = {};
      const lineShipment = textValue(row.shipment_no) || shipment;
      if (!indirect) {
        if (!lineShipment) rowErrors.shipment_no = "Shipment no. is required";
        if (!hasPositiveId(row.charge_id) || !textValue(row.charge_name)) {
          rowErrors.charge_id = "Charge is required";
        }
      }
      if (!hasPositiveId(row.currency_id)) rowErrors.currency_id = "Currency is required";
      if (!textValue(row.roe)) rowErrors.roe = "ROE is required";
      if (!textValue(row.amount)) rowErrors.amount = "Amount is required";
      if (!textValue(row.amount_in_local)) rowErrors.amount_in_local = "Local amount is required";
      if (!normalizeVendorInvoiceDrCr(row.Dr_Cr)) rowErrors.Dr_Cr = "Dr/Cr is required";
      if (indirect) {
        if (!textValue(row.narration)) {
          rowErrors.narration = "Narration is required";
        }
      } else if (!textValue(row.narration) && !textValue(row.charge_name)) {
        rowErrors.narration = "Charge name is required";
      }
      // tax_code / SAC not always required (overseas / ops without GST) — SI parity.
      charges[index] = rowErrors;
    });
  }
  return { header, charges };
}

export function hasVendorInvoiceOverrideFieldErrors(
  errors: VendorInvoiceFieldErrors,
): boolean {
  if (Object.keys(errors.header).length > 0) return true;
  return errors.charges.some((row) => Object.keys(row).length > 0);
}

function positiveId(value: string, label: string): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`${label} is required.`);
  }
  return num;
}

export function buildVendorInvoiceStartPayload(
  recordId: number,
  shipmentNo: string,
  draft: VendorInvoiceOverrideDraft,
  creationContext: VendorInvoiceCreationContext = "job_expense",
): VendorInvoiceStartPayload {
  const indirect = isIndirectExpenseContext(creationContext);
  const shipment = shipmentNo.trim();
  if (!shipment && !indirect) throw new Error("Shipment number is required.");

  const date = toIsoDateString(draft.date);
  if (!date) throw new Error("Date is required.");
  const dueDate = toIsoDateString(draft.due_date) || date;
  if (!textValue(draft.Inv_Crn_no)) throw new Error("Inv / CRN No. is required.");
  if (!textValue(draft.taxable_amount)) throw new Error("Taxable amount is required.");
  if (!textValue(draft.Inv_crn_amount)) throw new Error("Inv / CRN amount is required.");
  if (!textValue(draft.status)) throw new Error("Status is required.");
  if (!textValue(draft.agent_name)) throw new Error("Vendor/Supplier is required.");
  // Prefer explicit draft.type; if missing, infer from header Dr_Cr (CRN→DR, INV→CR).
  const invoiceType: "INV" | "CRN" = textValue(draft.type)
    ? normalizeVendorInvoiceType(draft.type)
    : normalizeVendorInvoiceDrCr(draft.Dr_Cr) === "DR"
      ? "CRN"
      : "INV";
  const typeDefaults = getVendorInvoiceDrCrDefaultsByType(invoiceType);
  const headerDrCr =
    normalizeVendorInvoiceDrCr(draft.Dr_Cr) || typeDefaults.header;
  if (!headerDrCr) throw new Error("Dr/Cr is required.");
  if (!draft.charges_data.length) {
    throw new Error(
      indirect
        ? "At least one amount line is required."
        : "At least one charge line is required.",
    );
  }

  const overseas = isOverseasCrjDaybook(draft.day_book_name);
  // Normalize legacy "accounts" → explicit indirect_expense for create payload.
  const normalizedContext: VendorInvoiceCreationContext = indirect
    ? "indirect_expense"
    : creationContext === "job_expense"
      ? "job_expense"
      : creationContext;
  return {
    record_ids: [recordId],
    shipment_no: shipment,
    day_book_id: positiveId(draft.day_book_id, "Day book"),
    state_id: overseas
      ? hasPositiveId(draft.state_id)
        ? positiveId(draft.state_id, "State")
        : null
      : positiveId(draft.state_id, "State"),
    currency_id: positiveId(draft.currency_id, "Currency"),
    date,
    due_date: dueDate,
    Inv_Crn_no: textValue(draft.Inv_Crn_no),
    taxable_amount: toAmountString(draft.taxable_amount),
    Inv_crn_amount: toAmountString(draft.Inv_crn_amount),
    status: textValue(draft.status),
    agent_id: positiveId(draft.agent_id, "Vendor/Supplier"),
    agent_name: textValue(draft.agent_name),
    type: invoiceType,
    Dr_Cr: headerDrCr,
    customer_gst_no: textValue(draft.customer_gst_no),
    // Location GST is PRQ-only — keep blank for vendor invoice automation.
    location_gst_no: "",
    is_agent: overseas,
    is_rcm: false,
    creation_context: normalizedContext,
    // Operational lines only — no GST/TDS amounts (Calculate GST/TDS on SI edit).
    charges_data: draft.charges_data.map((row, index) => {
      const line = index + 1;
      const lineShipment = indirect ? "" : textValue(row.shipment_no) || shipment;
      const lineDrCr = normalizeVendorInvoiceDrCr(row.Dr_Cr);
      const accountLabel = formatVendorInvoiceAccountDisplay(
        row.account_name,
        row.account_code,
      );
      const narration =
        textValue(row.narration) ||
        textValue(row.charge_name) ||
        (!indirect ? accountLabel : "");
      if (!indirect) {
        if (!lineShipment) {
          throw new Error(`Charge line ${line}: shipment no. is required.`);
        }
        if (!hasPositiveId(row.charge_id)) {
          throw new Error(`Charge line ${line}: charge is required.`);
        }
      }
      if (!narration) {
        throw new Error(
          indirect
            ? `Line ${line}: narration is required.`
            : `Charge line ${line}: charge name is required.`,
        );
      }
      if (!textValue(row.amount)) throw new Error(`Charge line ${line}: amount is required.`);
      if (!textValue(row.amount_in_local)) {
        throw new Error(`Charge line ${line}: local amount is required.`);
      }
      if (!lineDrCr) throw new Error(`Charge line ${line}: Dr/Cr is required.`);
      return {
        shipment_no: lineShipment,
        charge_id:
          !indirect && hasPositiveId(row.charge_id)
            ? positiveId(row.charge_id, `Charge line ${line}: charge`)
            : null,
        charge_name: indirect
          ? narration
          : textValue(row.charge_name) || narration,
        currency_id: positiveId(row.currency_id, `Charge line ${line}: currency`),
        roe: toAmountString(row.roe, "1.00"),
        amount: toAmountString(row.amount),
        amount_in_local: toAmountString(row.amount_in_local),
        Dr_Cr: lineDrCr,
        narration,
        tax_code: textValue(row.tax_code),
        // Indirect: account/SL optional (manual preview or later on SI).
        account_code: textValue(row.account_code) || undefined,
        account_name:
          textValue(row.account_name) || accountLabel || undefined,
        subledger_code: textValue(row.subledger_code) || undefined,
        CRN: textValue(row.CRN) || "Cost",
      };
    }),
  };
}

function pickPositiveId(...values: unknown[]): number | null {
  for (const value of values) {
    const num = Number(value);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return null;
}

export function extractSupplierInvoiceId(
  startJobResponse: unknown,
  record?: VendorInvoiceRecord | null,
): number | null {
  const response = startJobResponse as Record<string, unknown> | null | undefined;
  const nested =
    response?.data && typeof response.data === "object" && !Array.isArray(response.data)
      ? (response.data as Record<string, unknown>)
      : null;

  // Prefer explicit invoice id fields only — avoid bare `id`, which is the
  // document-upload record id in resource/upload responses.
  return (
    pickPositiveId(
      response?.supplier_invoice_id,
      response?.invoice_id,
      response?.created_invoice_id,
      nested?.supplier_invoice_id,
      nested?.invoice_id,
      nested?.created_invoice_id,
      record?.supplier_invoice_id,
      record?.invoice_id,
      record?.created_invoice_id,
    ) ?? null
  );
}

/** Extraction finished (success or failure). Keep polling while PENDING / EXTRACTING. */
export function isVendorInvoiceExtractionSettled(
  record: VendorInvoiceRecord,
): boolean {
  const status = normalizeStatus(record.status);
  return status === "COMPLETED" || status === "DONE" || status === "FAILED";
}

export function isVendorInvoiceExtracted(record: VendorInvoiceRecord): boolean {
  const status = normalizeStatus(record.status);
  if (status === "FAILED") {
    throw new Error(record.failer_message || "Invoice extraction failed.");
  }
  const payload = record.extracted_data ?? {};
  return (
    (status === "COMPLETED" || status === "DONE") &&
    Object.keys(payload).length > 0
  );
}

/** Creation finished (success or failure). Keep polling while INVOICE_CREATION_IN_PROGRESS. */
export function isVendorInvoiceCreationSettled(
  record: VendorInvoiceRecord,
): boolean {
  const status = normalizeStatus(record.status);
  return (
    status === "INVOICE_CREATED" ||
    status === "INVOICE_FAILED" ||
    extractSupplierInvoiceId(null, record) != null
  );
}

export function isVendorInvoiceCreated(record: VendorInvoiceRecord): boolean {
  const status = normalizeStatus(record.status);
  if (status === "INVOICE_FAILED") {
    throw new Error(record.failer_message || "Invoice creation failed.");
  }
  return status === "INVOICE_CREATED";
}

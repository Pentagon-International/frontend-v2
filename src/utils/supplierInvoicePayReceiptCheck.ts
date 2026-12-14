import { URL } from "../api/serverUrls";
import { ToastNotification } from "../components";
import { postAPICall } from "../service/postApiCall";
import { API_HEADER } from "../store/storeKeys";
import { getServerErrorMessage } from "./apiErrorMessage";

type PrecheckLine = {
  document_no?: string | null;
  document_type?: string | null;
  day_book_document_type?: string | null;
  day_book_type?: string | null;
};

type PrecheckResponse = {
  data?: {
    data?: {
      blocked?: boolean;
      messages?: unknown;
    };
    blocked?: boolean;
    messages?: unknown;
  };
};

function uniqueDocumentNos(values: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const text = (value ?? "").toString().trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

function readMessages(payload: PrecheckResponse["data"]): string[] {
  const nested = payload?.data;
  const raw = nested?.messages ?? payload?.messages;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (item == null ? "" : String(item).trim()))
    .filter(Boolean);
}

function isBlocked(payload: PrecheckResponse["data"]): boolean {
  return Boolean(payload?.data?.blocked ?? payload?.blocked);
}

/**
 * Before posting a supplier-invoice payment, block when a Commission and
 * Brokerage invoice's shipment has no customer invoice or an unreceipted one.
 * Returns true when posting may continue.
 */
export async function allowSupplierInvoicePaymentPost(options: {
  source: "payment" | "document_allocation";
  documentNos: Array<string | null | undefined>;
  lines?: PrecheckLine[];
}): Promise<boolean> {
  const documentNos = uniqueDocumentNos(options.documentNos);
  if (documentNos.length === 0) return true;

  try {
    const response = (await postAPICall(
      URL.supplierInvoicePayPrecheck,
      {
        source: options.source,
        document_nos: documentNos,
        ...(options.lines ? { lines: options.lines } : {}),
      },
      API_HEADER,
    )) as PrecheckResponse;

    const payload = response?.data;
    if (!isBlocked(payload)) return true;

    const messages = readMessages(payload);
    if (messages.length === 0) {
      ToastNotification({
        type: "error",
        message:
          "The Customer Invoice for this shipment is not receipted yet. Collect or allocate the receipt before posting this payment.",
      });
      return false;
    }
    for (const message of messages) {
      ToastNotification({ type: "error", message });
    }
    return false;
  } catch (error) {
    ToastNotification({
      type: "error",
      message: getServerErrorMessage(
        error,
        "Unable to verify customer invoice receipt before posting.",
      ),
    });
    return false;
  }
}

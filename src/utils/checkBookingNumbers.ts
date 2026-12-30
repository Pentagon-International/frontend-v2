import { postAPICall } from "../service/postApiCall";
import { URL } from "../api/serverUrls";
import { API_HEADER } from "../store/storeKeys";

type CheckNumbersData = { houseno?: string | null };

/**
 * Asks the backend whether the house number is already used by another booking of
 * the same agent. Returns the error text, or null when the number is free. If the
 * check itself fails it returns null, because the save API runs the same check.
 */
export async function checkHouseNumber(params: {
  bookingId?: unknown;
  service: string;
  houseno: string;
  destination_agent_code: string;
}): Promise<string | null> {
  try {
    const response = (await postAPICall(
      `${URL.customerServiceShipment}check-numbers/`,
      {
        booking_id: params.bookingId ?? null,
        service: params.service,
        houseno: params.houseno,
        destination_agent_code: params.destination_agent_code,
      },
      API_HEADER,
    )) as { data?: CheckNumbersData & { data?: CheckNumbersData } };
    return response?.data?.data?.houseno ?? response?.data?.houseno ?? null;
  } catch (error) {
    console.error("Error checking house number:", error);
    return null;
  }
}

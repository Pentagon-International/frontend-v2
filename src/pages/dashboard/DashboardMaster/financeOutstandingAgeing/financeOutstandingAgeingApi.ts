import { apiCallProtected } from "../../../../api/axios";
import { URL } from "../../../../api/serverUrls";
import { noteMissingDashboardExchangeRate } from "../../../../service/dashboard.service";
import { getDashboardDisplayCurrencyFields } from "../../../../utils/dashboardDisplayCurrency";

export type OutstandingAgeingRequest = {
  company: string;
  branch: boolean;
  /** Empty = admin country scope. Non-admin sends selected/active branch. */
  branch_code?: string | null;
  trade?: string | null;
  service?: string | null;
  index?: number;
  limit?: number;
  risk?: string | null;
  location?: string | null;
  customer_name?: string | null;
  search?: string | null;
  sort_by?: string | null;
  sort_dir?: "asc" | "desc" | null;
};

export async function fetchOutstandingAgeing(
  params: OutstandingAgeingRequest,
): Promise<unknown> {
  const index = params.index ?? 0;
  const limit = params.limit ?? 30;
  const query = new URLSearchParams({
    index: String(index),
    limit: String(limit),
  });

  const payload: Record<string, unknown> = {
    company: params.company,
    branch: params.branch,
    finance_scope: true,
    company_wide: true,
    ...getDashboardDisplayCurrencyFields(),
  };

  if (params.branch_code?.trim()) {
    payload.branch_code = params.branch_code.trim().toUpperCase();
  }
  if (params.trade?.trim()) payload.trade = params.trade.trim().toUpperCase();
  if (params.service?.trim()) payload.service = params.service.trim().toUpperCase();
  if (params.risk?.trim()) payload.risk = params.risk.trim();
  if (params.location?.trim()) payload.location = params.location.trim();
  if (params.customer_name?.trim()) payload.customer_name = params.customer_name.trim();
  if (params.search?.trim()) payload.search = params.search.trim();
  if (params.sort_by?.trim()) {
    payload.sort_by = params.sort_by.trim();
    payload.sort_dir = params.sort_dir === "asc" ? "asc" : "desc";
  }

  const url = `${URL.dashboard.customerOutstandingVsOverdue}?${query.toString()}`;
  const response = await apiCallProtected.post(url, payload);
  noteMissingDashboardExchangeRate(
    payload.display_currency as string | undefined,
    response,
  );
  return response;
}

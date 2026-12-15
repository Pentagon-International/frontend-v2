import { apiCallProtected } from "../api/axios";
import { URL } from "../api/serverUrls";
import { API_HEADER } from "../store/storeKeys";

/** True when job status is CLOSED (case-insensitive). */
export function isJobClosed(status?: string | null): boolean {
  return String(status ?? "").trim().toUpperCase() === "CLOSED";
}

/** True when the page was opened as View (/view, viewMode, or actionType=view). */
export function isJobOpenedAsView(options: {
  pathname?: string | null;
  viewMode?: boolean | null;
  actionType?: string | null;
}): boolean {
  const pathname = String(options.pathname ?? "").toLowerCase();
  return (
    pathname.includes("/view") ||
    options.viewMode === true ||
    String(options.actionType ?? "").toLowerCase() === "view"
  );
}

type JobNavRow = {
  id?: number | string | null;
  job_id?: number | string | null;
  status?: string | null;
};

/**
 * List/search navigation for opening a job.
 * Closed jobs always open via editPath (no viewMode) so Attach Documents can
 * persist; job pages already lock every other field when status is CLOSED.
 */
export function getClosedAwareJobNavigation(options: {
  editPath: string;
  viewPath: string;
  job: JobNavRow;
  intent: "view" | "edit";
}): { path: string; state: Record<string, unknown> } {
  const { editPath, viewPath, job, intent } = options;
  if (intent === "edit" || isJobClosed(job.status)) {
    return { path: editPath, state: { job } };
  }
  return {
    path: viewPath,
    state: {
      job,
      jobId: job.id ?? job.job_id,
      actionType: "view",
      viewMode: true,
    },
  };
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  if (typeof err === "object" && err !== null && "message" in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }
  return fallback;
}

export async function closeJob(id: number): Promise<void> {
  await updateJobStatus(id, "CLOSED", "Failed to close job");
}

export async function reopenJob(id: number, remark: string): Promise<void> {
  const reason = remark.trim();
  if (!reason) {
    throw new Error("Reason for Reopen is required");
  }
  await updateJobStatus(id, "ACTIVE", "Failed to reopen job", reason);
}

async function updateJobStatus(
  id: number,
  status: "CLOSED" | "ACTIVE",
  fallback: string,
  reopenRemark?: string,
): Promise<void> {
  const payload: {
    id: number;
    status: "CLOSED" | "ACTIVE";
    reopen_remark?: string;
  } = { id, status };
  if (status === "ACTIVE" && reopenRemark) {
    payload.reopen_remark = reopenRemark;
  }
  try {
    const response = (await apiCallProtected.patch(
      `${URL.importJob}${id}/`,
      payload,
      API_HEADER,
    )) as { status?: boolean; message?: string };

    if (response?.status === false) {
      throw new Error(response?.message || fallback);
    }
  } catch (err: unknown) {
    throw new Error(extractErrorMessage(err, fallback));
  }
}

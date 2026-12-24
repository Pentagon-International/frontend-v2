const SESSION_KEY = "document-allocation-create-draft";

export const ALLOCATION_CREATE_DRAFT_STATE_KEY = "allocationCreateDraft";

export type DocumentAllocationCreateDraft = {
  selectedAccount: Record<string, unknown> | null;
  selectedSecondAccount: Record<string, unknown> | null;
  selectedDate: string | null;
  rows: unknown[];
  fetchedRows: unknown[];
  hasFetched: boolean;
  savedHeader: Record<string, unknown> | null;
  isViewMode: boolean;
};

const isDraft = (value: unknown): value is DocumentAllocationCreateDraft => {
  if (!value || typeof value !== "object") return false;
  const draft = value as DocumentAllocationCreateDraft;
  return Array.isArray(draft.rows) && Array.isArray(draft.fetchedRows);
};

export function peekDocumentAllocationCreateDraft(): DocumentAllocationCreateDraft | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isDraft(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeDocumentAllocationCreateDraft(
  draft: DocumentAllocationCreateDraft,
): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(draft));
  } catch {
    // Ignore quota / private-mode failures; in-memory page state still works.
  }
}

export function clearDocumentAllocationCreateDraft(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

export function readAllocationCreateDraftFromState(
  locationState: unknown,
): DocumentAllocationCreateDraft | null {
  if (!locationState || typeof locationState !== "object") return null;
  const draft = (locationState as Record<string, unknown>)[
    ALLOCATION_CREATE_DRAFT_STATE_KEY
  ];
  return isDraft(draft) ? draft : null;
}

const incomingAllocationId = (locationState: unknown): number | null => {
  if (!locationState || typeof locationState !== "object") return null;
  const row = (locationState as { allocationDocument?: { id?: unknown } })
    .allocationDocument;
  const id = row?.id != null ? Number(row.id) : NaN;
  return Number.isFinite(id) && id > 0 ? id : null;
};

const draftSavedId = (draft: DocumentAllocationCreateDraft): number | null => {
  const id =
    draft.savedHeader?.id != null ? Number(draft.savedHeader.id) : NaN;
  return Number.isFinite(id) && id > 0 ? id : null;
};

/** Restore only when the draft belongs to this create/edit visit. */
export function resolveDocumentAllocationDraftForPage(
  locationState: unknown,
): DocumentAllocationCreateDraft | null {
  const draft =
    readAllocationCreateDraftFromState(locationState) ??
    peekDocumentAllocationCreateDraft();
  if (!draft) return null;

  const incomingId = incomingAllocationId(locationState);
  if (incomingId == null) return draft;

  return draftSavedId(draft) === incomingId ? draft : null;
}

export function formatAllocationDraftDate(date: Date | null): string | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

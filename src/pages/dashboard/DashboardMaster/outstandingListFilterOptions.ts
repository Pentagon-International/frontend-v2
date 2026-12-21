export type BranchLike = {
  branch_code?: string | null;
  branch_name?: string | null;
  is_default?: boolean;
};

export const TRADE_FILTER_OPTIONS = [
  { value: "", label: "Trade: All" },
  { value: "IMPORT", label: "Import" },
  { value: "EXPORT", label: "Export" },
];

export const SERVICE_FILTER_OPTIONS = [
  { value: "", label: "Service: All" },
  { value: "OCEAN", label: "Ocean" },
  { value: "AIR", label: "Air" },
  { value: "INLAND", label: "Inland" },
  { value: "CHA", label: "CHA" },
  { value: "OTHERS", label: "Others" },
];

export function activeBranchCodeOf(branches?: BranchLike[] | null): string {
  const branch = branches?.find((b) => b.is_default) ?? branches?.[0];
  return (branch?.branch_code || "").trim().toUpperCase();
}

export function outstandingBranchFilterOptions(
  branches: BranchLike[] | null | undefined,
  isAdmin: boolean,
): { value: string; label: string }[] {
  const mapped = (branches || [])
    .map((b) => {
      const value = (b.branch_code || "").trim().toUpperCase();
      if (!value) return null;
      return { value, label: (b.branch_name || value).trim() || value };
    })
    .filter((row): row is { value: string; label: string } => !!row);
  const unique = Array.from(
    new Map(mapped.map((row) => [row.value, row])).values(),
  ).sort((a, b) => a.label.localeCompare(b.label));
  if (isAdmin) {
    return [{ value: "", label: "All branches" }, ...unique];
  }
  return unique.length ? unique : [{ value: "", label: "No branches" }];
}

export function branchLikesFromApi(raw: unknown): BranchLike[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((row) => {
      const rec = (row ?? {}) as Record<string, unknown>;
      const branch_code = String(rec.branch_code ?? "").trim();
      if (!branch_code) return null;
      const branch_name = String(rec.branch_name ?? branch_code).trim() || branch_code;
      return { branch_code, branch_name };
    })
    .filter((row): row is BranchLike => !!row);
}

export function availableBranchesFromResponse(raw: unknown): BranchLike[] {
  const root = (raw ?? {}) as Record<string, unknown>;
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null;
  return branchLikesFromApi(root.available_branches ?? nested?.available_branches);
}

export const FIT_CONTENT_SELECT_STYLE = {
  width: "max-content",
  flex: "0 0 auto",
} as const;

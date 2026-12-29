export type OutstandingSortDir = "asc" | "desc";

export type OutstandingSortState = {
  key: string;
  dir: OutstandingSortDir;
} | null;

/** One active column: first click desc, second click asc. */
export function nextOutstandingSort(
  current: OutstandingSortState,
  key: string,
): OutstandingSortState {
  if (!current || current.key !== key) return { key, dir: "desc" };
  return { key, dir: current.dir === "desc" ? "asc" : "desc" };
}

export function outstandingSortMark(
  current: OutstandingSortState,
  key: string,
): string {
  if (!current || current.key !== key) return "";
  return current.dir === "asc" ? " ↑" : " ↓";
}

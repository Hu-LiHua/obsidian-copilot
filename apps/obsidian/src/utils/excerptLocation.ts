import type { DiffRevision } from "@/utils/diffRevision";

export function formatExcerptLocationLabel(
  startLine: number,
  endLine: number,
  diffRevision?: DiffRevision
): string {
  const lines =
    startLine <= 0 ? "" : startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`;
  if (!diffRevision) return lines || "Selection";
  const revision = diffRevision === "before" ? "Before" : "After";
  return lines ? `${revision} ${lines}` : revision;
}

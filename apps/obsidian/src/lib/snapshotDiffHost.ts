import { getObsidianGitPlugin } from "@/lib/obsidianGitPlugin";

export interface SnapshotDiffRequest {
  key: string;
  path: string;
  before: string;
  after: string;
  title?: string;
}

export interface SnapshotDiffHost {
  openSnapshotDiff(request: SnapshotDiffRequest): Promise<void>;
}

export function findSnapshotDiffHost(app: unknown): SnapshotDiffHost | null {
  const plugin = getObsidianGitPlugin(app);
  if (!plugin || typeof plugin !== "object") return null;
  const host = plugin as Partial<SnapshotDiffHost>;
  return typeof host.openSnapshotDiff === "function" ? (host as SnapshotDiffHost) : null;
}

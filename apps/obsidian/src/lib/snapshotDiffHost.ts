const OBSIDIAN_GIT_PLUGIN_ID = "obsidian-git";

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

interface PluginRegistry {
  getPlugin?(id: string): unknown;
}

export function findSnapshotDiffHost(app: unknown): SnapshotDiffHost | null {
  const registry = (app as { plugins?: PluginRegistry } | null | undefined)?.plugins;
  const plugin = registry?.getPlugin?.(OBSIDIAN_GIT_PLUGIN_ID);
  if (!plugin || typeof plugin !== "object") return null;
  const host = plugin as Partial<SnapshotDiffHost>;
  return typeof host.openSnapshotDiff === "function" ? (host as SnapshotDiffHost) : null;
}

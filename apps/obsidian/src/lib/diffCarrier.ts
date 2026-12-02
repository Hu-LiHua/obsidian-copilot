import { getObsidianGitPlugin } from "@/lib/obsidianGitPlugin";
import type { DiffRevision } from "@/utils/diffRevision";

export interface DiffCarrierLocation {
  notePath: string;
  revision?: DiffRevision;
}

interface DiffCarrierHost {
  isDiffCarrier?(target: string): boolean;
  resolveDiffCarrier?(target: string): DiffCarrierLocation | null;
}

export type DiffCarrierLookup =
  | { type: "note" }
  | { type: "carrier"; location: DiffCarrierLocation }
  | { type: "unresolvedCarrier" };

// Only obsidian-git knows which files of a rendered diff view are temporary copies of a note and which note
// and revision each one shows. An older host can still name a carrier but not resolve it, so its selections
// stay ignored instead of leaking the carrier path. https://github.com/Hu-LiHua/obsidian-copilot/issues/17
export function lookupDiffCarrier(app: unknown, path: string): DiffCarrierLookup {
  const host = getObsidianGitPlugin(app) as DiffCarrierHost | null | undefined;
  if (typeof host?.resolveDiffCarrier === "function") {
    const location = host.resolveDiffCarrier(path);
    if (location?.notePath) {
      return { type: "carrier", location };
    }
  }
  if (typeof host?.isDiffCarrier === "function" && host.isDiffCarrier(path)) {
    return { type: "unresolvedCarrier" };
  }
  return { type: "note" };
}

// A carrier file is a real note in the vault, so an automatic Current note would hide which note the diff
// belongs to and send the temporary copy. https://github.com/Hu-LiHua/obsidian-copilot/issues/17
export function getActiveNoteForChat<TFileLike extends { path: string }>(app: {
  workspace: { getActiveFile(): TFileLike | null };
}): TFileLike | null {
  const file = app.workspace.getActiveFile();
  if (!file || lookupDiffCarrier(app, file.path).type !== "note") return null;
  return file;
}

export function noteTitleFromPath(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const extension = name.lastIndexOf(".");
  return extension > 0 ? name.slice(0, extension) : name;
}

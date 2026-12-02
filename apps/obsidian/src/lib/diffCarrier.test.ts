import { getActiveNoteForChat, lookupDiffCarrier, noteTitleFromPath } from "@/lib/diffCarrier";
import { mockTFile } from "@/__tests__/mockObsidian";
import type { App, TFile } from "obsidian";

const ISSUE_11 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/11";
const ISSUE_17 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/17";

const research = mockTFile({ path: "Projects/Research.md" });

function fakeApp(options: {
  activeFile?: TFile | null;
  obsidianGit?: unknown;
  hasPluginRegistry?: boolean;
}): App {
  return {
    workspace: { getActiveFile: () => options.activeFile ?? null },
    plugins:
      options.hasPluginRegistry === false
        ? undefined
        : { getPlugin: () => options.obsidianGit ?? null },
  } as unknown as App;
}

describe("diffCarrier", () => {
  describe("lookupDiffCarrier()", () => {
    it(`resolves a carrier to the real note path and its revision through obsidian-git (${ISSUE_17})`, () => {
      const app = fakeApp({
        obsidianGit: {
          resolveDiffCarrier: (path: string) =>
            path === "assets/temp/before.md"
              ? { notePath: "Projects/Research.md", revision: "before" }
              : null,
        },
      });

      expect(lookupDiffCarrier(app, "assets/temp/before.md")).toEqual({
        type: "carrier",
        location: { notePath: "Projects/Research.md", revision: "before" },
      });
    });

    it(`resolves a deleted note's carrier by path without looking the note up on disk (${ISSUE_17})`, () => {
      const app = fakeApp({
        obsidianGit: {
          resolveDiffCarrier: () => ({ notePath: "Archive/Deleted.md", revision: "before" }),
        },
      });

      expect(lookupDiffCarrier(app, "assets/temp/before.md")).toEqual({
        type: "carrier",
        location: { notePath: "Archive/Deleted.md", revision: "before" },
      });
    });

    it(`keeps a carrier without a determinable revision as a carrier with no revision (${ISSUE_17})`, () => {
      const app = fakeApp({
        obsidianGit: { resolveDiffCarrier: () => ({ notePath: "Projects/Research.md" }) },
      });

      expect(lookupDiffCarrier(app, "assets/temp/carrier.md")).toEqual({
        type: "carrier",
        location: { notePath: "Projects/Research.md" },
      });
    });

    it(`reports an ordinary note as a note (${ISSUE_17})`, () => {
      const app = fakeApp({ obsidianGit: { resolveDiffCarrier: () => null } });

      expect(lookupDiffCarrier(app, "Projects/Research.md")).toEqual({ type: "note" });
    });

    it(`reports an ordinary note as a note when obsidian-git is not enabled (${ISSUE_17})`, () => {
      expect(lookupDiffCarrier(fakeApp({ obsidianGit: null }), "Projects/Research.md")).toEqual({
        type: "note",
      });
    });

    it(`keeps a carrier unresolved when obsidian-git does not offer the resolver (${ISSUE_11})`, () => {
      const app = fakeApp({
        obsidianGit: { isDiffCarrier: (path: string) => path === "assets/temp/before.md" },
      });

      expect(lookupDiffCarrier(app, "assets/temp/before.md")).toEqual({
        type: "unresolvedCarrier",
      });
    });
  });

  describe("getActiveNoteForChat()", () => {
    it(`returns the ordinary active note as chat context (${ISSUE_17})`, () => {
      const app = fakeApp({
        activeFile: research,
        obsidianGit: { resolveDiffCarrier: () => null },
      });

      expect(getActiveNoteForChat(app)).toBe(research);
    });

    it(`returns no active note while a diff carrier is the active file (${ISSUE_17})`, () => {
      const carrier = mockTFile({ path: "assets/temp/after.md" });
      const app = fakeApp({
        activeFile: carrier,
        obsidianGit: {
          resolveDiffCarrier: () => ({ notePath: "Projects/Research.md", revision: "after" }),
        },
      });

      expect(getActiveNoteForChat(app)).toBeNull();
    });

    it(`returns no active note for a carrier the installed obsidian-git cannot resolve (${ISSUE_11})`, () => {
      const carrier = mockTFile({ path: "assets/temp/after.md" });
      const app = fakeApp({
        activeFile: carrier,
        obsidianGit: { isDiffCarrier: () => true },
      });

      expect(getActiveNoteForChat(app)).toBeNull();
    });

    it(`returns the active note when the plugin registry is unavailable (${ISSUE_17})`, () => {
      const app = fakeApp({ activeFile: research, hasPluginRegistry: false });

      expect(getActiveNoteForChat(app)).toBe(research);
    });
  });

  describe("noteTitleFromPath()", () => {
    it(`names a carrier's real note from its vault path, even when the note is not on disk (${ISSUE_17})`, () => {
      expect(noteTitleFromPath("Projects/Research.md")).toBe("Research");
      expect(noteTitleFromPath("Archive/draft.with.dots.md")).toBe("draft.with.dots");
      expect(noteTitleFromPath("Research.md")).toBe("Research");
    });
  });
});

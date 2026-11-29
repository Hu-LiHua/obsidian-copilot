import { getObsidianGitPlugin } from "@/lib/obsidianGitPlugin";

describe("obsidianGitPlugin", () => {
  describe("getObsidianGitPlugin()", () => {
    function appWithRegistry(getPlugin: unknown): unknown {
      return { plugins: { getPlugin } };
    }

    it("returns the enabled Obsidian Git plugin", () => {
      const plugin = { openSnapshotDiff: jest.fn() };

      expect(
        getObsidianGitPlugin(
          appWithRegistry((id: string) => (id === "obsidian-git" ? plugin : null))
        )
      ).toBe(plugin);
    });

    it("returns undefined when Obsidian Git is not installed or disabled", () => {
      expect(getObsidianGitPlugin(appWithRegistry(() => null))).toBeUndefined();
    });

    it("returns undefined when the app has no plugin registry or the registry is not callable", () => {
      expect(getObsidianGitPlugin({})).toBeUndefined();
      expect(getObsidianGitPlugin(null)).toBeUndefined();
      expect(getObsidianGitPlugin(undefined)).toBeUndefined();
      expect(getObsidianGitPlugin(appWithRegistry("unavailable"))).toBeUndefined();
    });
  });
});

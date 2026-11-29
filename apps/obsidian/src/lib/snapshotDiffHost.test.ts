import {
  findSnapshotDiffHost,
  type SnapshotDiffHost,
  type SnapshotDiffRequest,
} from "@/lib/snapshotDiffHost";

describe("snapshotDiffHost", () => {
  describe("findSnapshotDiffHost()", () => {
    const request: SnapshotDiffRequest = {
      key: "turn-1\nnotes/alpha.md",
      path: "notes/alpha.md",
      before: "old\n",
      after: "new\n",
      title: "Diff: alpha.md (Copilot)",
    };

    function appWithPlugin(plugin: unknown): unknown {
      return { plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? plugin : null) } };
    }

    it("returns the enabled Obsidian Git plugin as the snapshot diff host", () => {
      const plugin: SnapshotDiffHost = { openSnapshotDiff: jest.fn(async () => undefined) };

      expect(findSnapshotDiffHost(appWithPlugin(plugin))).toBe(plugin);
    });

    it("returns null when Obsidian Git is not installed or disabled", () => {
      expect(findSnapshotDiffHost(appWithPlugin(null))).toBeNull();
      expect(findSnapshotDiffHost({})).toBeNull();
    });

    it("returns null when the enabled plugin has no snapshot diff interface", () => {
      expect(findSnapshotDiffHost(appWithPlugin({}))).toBeNull();
      expect(findSnapshotDiffHost(appWithPlugin({ openSnapshotDiff: "unavailable" }))).toBeNull();
    });

    it("calls the plugin's method on the plugin, so the interface keeps the plugin's state", async () => {
      const plugin = {
        snapshotDiffs: new Map<string, SnapshotDiffRequest>(),
        async openSnapshotDiff(received: SnapshotDiffRequest): Promise<void> {
          this.snapshotDiffs.set(received.key, received);
        },
      };

      const host = findSnapshotDiffHost(appWithPlugin(plugin));
      await host?.openSnapshotDiff(request);

      expect(plugin.snapshotDiffs.get(request.key)).toEqual(request);
    });
  });
});

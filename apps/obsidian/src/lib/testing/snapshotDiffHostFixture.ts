import type { SnapshotDiffHost, SnapshotDiffRequest } from "@/lib/snapshotDiffHost";

export type FakeSnapshotDiffHost = jest.Mocked<SnapshotDiffHost>;

// A fake Obsidian Git that records the diff it was asked to show. The entry views and the routing
// tests share it, so a change to the registry lookup cannot pass one of them while breaking another.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/10
export function fakeSnapshotDiffHost(): FakeSnapshotDiffHost {
  return {
    openSnapshotDiff: jest.fn<Promise<void>, [SnapshotDiffRequest]>().mockResolvedValue(undefined),
  };
}

// An app that hands the fake out the way Obsidian's plugin registry does.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/10
export function appWithSnapshotDiffHost<T extends object>(
  app: T,
  host: SnapshotDiffHost | null
): T {
  return {
    ...app,
    plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? host : null) },
  };
}

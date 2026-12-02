import { mockTFile } from "@/__tests__/mockObsidian";
import { EVENT_NAMES } from "@/constants";
import { AppContext, EventTargetContext } from "@/context";
import { useActiveFile } from "@/hooks/useActiveFile";
import { act, renderHook } from "@testing-library/react";
import type { App, TFile } from "obsidian";
import React from "react";

const ISSUE_17 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/17";

const research = mockTFile({ path: "Projects/Research.md" });
const carrier = mockTFile({ path: "assets/temp/after.md" });

function fakeApp(activeFile: TFile | null): App {
  return {
    workspace: { getActiveFile: () => activeFile },
    plugins: {
      getPlugin: (id: string) =>
        id === "obsidian-git"
          ? {
              resolveDiffCarrier: (path: string) =>
                path === carrier.path
                  ? { notePath: "Projects/Research.md", revision: "after" }
                  : null,
            }
          : null,
    },
  } as unknown as App;
}

function renderActiveFile(app: App, eventTarget: EventTarget) {
  return renderHook(() => useActiveFile(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <AppContext.Provider value={app}>
        <EventTargetContext.Provider value={eventTarget}>{children}</EventTargetContext.Provider>
      </AppContext.Provider>
    ),
  });
}

describe("useActiveFile", () => {
  describe("useActiveFile()", () => {
    it(`reports an ordinary active note (${ISSUE_17})`, () => {
      const { result } = renderActiveFile(fakeApp(research), new EventTarget());

      expect(result.current).toBe(research);
    });

    it(`reports no Current note while a rendered diff carrier is active (${ISSUE_17})`, () => {
      const { result } = renderActiveFile(fakeApp(carrier), new EventTarget());

      expect(result.current).toBeNull();
    });

    it(`switches from no Current note to the note when focus leaves the diff pane (${ISSUE_17})`, () => {
      let activeFile: TFile | null = carrier;
      const app = {
        ...fakeApp(research),
        workspace: { getActiveFile: () => activeFile },
      } as unknown as App;
      const eventTarget = new EventTarget();
      const { result } = renderActiveFile(app, eventTarget);

      expect(result.current).toBeNull();

      activeFile = research;
      act(() => {
        eventTarget.dispatchEvent(new Event(EVENT_NAMES.ACTIVE_LEAF_CHANGE));
      });

      expect(result.current).toBe(research);
    });
  });
});

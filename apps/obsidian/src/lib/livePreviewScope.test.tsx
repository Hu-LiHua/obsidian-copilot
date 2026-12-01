import { LivePreviewAdapterProvider, type LivePreviewAdapter } from "@/lib/livePreview";
import {
  LivePreviewScopeProvider,
  useLivePreviewScope,
  useLivePreviewSwapSlot,
} from "@/lib/livePreviewScope";
import { getScrollableParent } from "@/utils/dom/scrollableParent";
import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";

const adapter: LivePreviewAdapter = {
  mount: () => ({ destroy: () => undefined, collapse: () => undefined }),
};

function ScopeProbe(): React.ReactElement {
  const scope = useLivePreviewScope();
  if (!scope) return <span>outside</span>;
  return (
    <button onClick={scope.toggle} type="button">
      {scope.livePreview ? "live" : "reading"}
    </button>
  );
}

function FailingScopeProbe(): React.ReactElement {
  const scope = useLivePreviewScope();
  return (
    <button onClick={() => scope?.reportError(new Error("no editor"))} type="button">
      fail
    </button>
  );
}

function renderScope(withAdapter: boolean) {
  return render(
    <LivePreviewAdapterProvider adapter={withAdapter ? adapter : null}>
      <LivePreviewScopeProvider>
        <ScopeProbe />
      </LivePreviewScopeProvider>
    </LivePreviewAdapterProvider>
  );
}

describe("livePreviewScope", () => {
  describe("useLivePreviewScope()", () => {
    it("reports no scope outside a response", () => {
      render(<ScopeProbe />);

      expect(screen.getByText("outside")).not.toBeNull();
    });

    it("starts the response in Reading View (https://github.com/Hu-LiHua/obsidian-copilot/issues/5)", () => {
      renderScope(true);

      expect(screen.getByRole("button").textContent).toBe("reading");
    });

    it("switches the response to Live Preview when the scope is toggled (https://github.com/Hu-LiHua/obsidian-copilot/issues/5)", () => {
      renderScope(true);

      act(() => screen.getByRole("button").click());

      expect(screen.getByRole("button").textContent).toBe("live");
    });

    it("keeps the response in Reading View when the host offers no Live Preview (https://github.com/Hu-LiHua/obsidian-copilot/issues/5)", () => {
      renderScope(false);

      act(() => screen.getByRole("button").click());

      expect(screen.getByRole("button").textContent).toBe("reading");
    });

    it("puts the response back in Reading View when the preview cannot be shown (https://github.com/Hu-LiHua/obsidian-copilot/issues/5)", () => {
      render(
        <LivePreviewAdapterProvider adapter={adapter}>
          <LivePreviewScopeProvider>
            <ScopeProbe />
            <FailingScopeProbe />
          </LivePreviewScopeProvider>
        </LivePreviewAdapterProvider>
      );

      fireEvent.click(screen.getByRole("button", { name: "reading" }));
      expect(screen.getByRole("button", { name: "live" })).not.toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "fail" }));

      expect(screen.getByRole("button", { name: "reading" })).not.toBeNull();
    });

    it("keeps a nested notice in Reading View while the response around it reads as Live Preview (https://github.com/Hu-LiHua/obsidian-copilot/issues/5)", () => {
      render(
        <LivePreviewAdapterProvider adapter={adapter}>
          <LivePreviewScopeProvider livePreview>
            <ScopeProbe />
            <LivePreviewScopeProvider livePreview={false}>
              <ScopeProbe />
            </LivePreviewScopeProvider>
          </LivePreviewScopeProvider>
        </LivePreviewAdapterProvider>
      );

      const [response, notice] = screen.getAllByRole("button");
      expect(response.textContent).toBe("live");
      expect(notice.textContent).toBe("reading");
    });
  });

  describe("LivePreviewScopeProvider()", () => {
    // The probe's stand-ins for the real swap: the preview's mount scrolls the scroller by
    // MOUNT_SCROLL_PX, and the commit leaves the clicked point COMMIT_DRIFT_PX lower than the
    // toggle captured it.
    // https://github.com/Hu-LiHua/obsidian-copilot/issues/13
    const MOUNT_SCROLL_PX = 7;
    const COMMIT_DRIFT_PX = 40;

    function AnchorProbe({ programmatic = false }: { programmatic?: boolean }): React.ReactElement {
      const scope = useLivePreviewScope();
      const hostRef = React.useRef<HTMLDivElement | null>(null);
      // A stand-in for the mounted editor, which scrolls the scroller as it mounts.
      // https://github.com/Hu-LiHua/obsidian-copilot/issues/13
      React.useLayoutEffect(() => {
        const host = hostRef.current;
        if (!host || !scope?.livePreview) return;
        const scroller = getScrollableParent(host);
        if (scroller) scroller.scrollTop += MOUNT_SCROLL_PX;
      }, [scope?.livePreview]);
      if (!scope) return <span>outside</span>;
      return (
        <div ref={hostRef}>
          {scope.livePreview ? <span data-live-preview="" /> : null}
          <button onClick={programmatic ? () => scope.toggle() : scope.toggle} type="button">
            {scope.livePreview ? "live" : "reading"}
          </button>
        </div>
      );
    }

    afterEach(() => {
      document.body.textContent = "";
    });

    interface ScrollerGeometry {
      scrollTop: number;
    }

    function scrollerFixture(overflowY: string): {
      scroller: HTMLDivElement;
      geometry: ScrollerGeometry;
    } {
      const scroller = document.createElement("div");
      scroller.style.overflowY = overflowY;
      document.body.appendChild(scroller);
      const geometry: ScrollerGeometry = { scrollTop: 0 };
      Object.defineProperty(scroller, "scrollTop", {
        get: () => geometry.scrollTop,
        set: (value: number) => {
          geometry.scrollTop = value;
        },
      });
      return { scroller, geometry };
    }

    function renderScrolledScope(programmatic = false): { geometry: ScrollerGeometry } {
      const { scroller, geometry } = scrollerFixture("auto");
      const view = render(
        <LivePreviewAdapterProvider adapter={adapter}>
          <LivePreviewScopeProvider>
            <AnchorProbe programmatic={programmatic} />
          </LivePreviewScopeProvider>
        </LivePreviewAdapterProvider>,
        { container: scroller }
      );
      const button = view.getByRole("button");
      jest.spyOn(button, "getBoundingClientRect").mockImplementation(
        () =>
          ({
            top: scroller.querySelector("[data-live-preview]") ? 100 + COMMIT_DRIFT_PX : 100,
          }) as DOMRect
      );
      return { geometry };
    }

    it("keeps the clicked point in place across the preview's commit, correcting after the preview's own mount scroll (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      const { geometry } = renderScrolledScope();

      fireEvent.click(screen.getByRole("button"));

      expect(geometry.scrollTop).toBe(MOUNT_SCROLL_PX + COMMIT_DRIFT_PX);
    });

    it("corrects the scroller back the same way when the response returns to Reading View (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      const { geometry } = renderScrolledScope();
      fireEvent.click(screen.getByRole("button"));

      fireEvent.click(screen.getByRole("button"));

      expect(geometry.scrollTop).toBe(MOUNT_SCROLL_PX);
    });

    it("leaves the scroller uncorrected when the toggle carries no click event (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      const { geometry } = renderScrolledScope(true);

      fireEvent.click(screen.getByRole("button"));

      expect(geometry.scrollTop).toBe(MOUNT_SCROLL_PX);
      expect(screen.getByRole("button").textContent).toBe("live");
    });

    it("keeps the toggle working where the click point has no scrollable ancestor (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      render(
        <LivePreviewAdapterProvider adapter={adapter}>
          <LivePreviewScopeProvider>
            <AnchorProbe />
          </LivePreviewScopeProvider>
        </LivePreviewAdapterProvider>
      );

      fireEvent.click(screen.getByRole("button"));

      expect(screen.getByRole("button").textContent).toBe("live");
    });

    it("keeps the clicked point anchored across asynchronous ResizeObserver layout shifts until settling completes (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      jest.useFakeTimers();
      const resizeCallbacks: ResizeObserverCallback[] = [];
      const prevObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
          resizeCallbacks.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      };

      try {
        const { scroller, geometry } = scrollerFixture("auto");
        let asyncExtraDrift = 0;
        render(
          <LivePreviewAdapterProvider adapter={adapter}>
            <LivePreviewScopeProvider>
              <AnchorProbe />
            </LivePreviewScopeProvider>
          </LivePreviewAdapterProvider>,
          { container: scroller }
        );
        const button = screen.getByRole("button");
        jest.spyOn(button, "getBoundingClientRect").mockImplementation(
          () =>
            ({
              top:
                (scroller.querySelector("[data-live-preview]") ? 100 + COMMIT_DRIFT_PX : 100) +
                asyncExtraDrift -
                geometry.scrollTop,
            }) as DOMRect
        );

        fireEvent.click(button);
        expect(geometry.scrollTop).toBe(COMMIT_DRIFT_PX);

        asyncExtraDrift = 180;
        act(() => {
          resizeCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
        });
        expect(geometry.scrollTop).toBe(COMMIT_DRIFT_PX + 180);

        act(() => {
          jest.advanceTimersByTime(600);
        });
        asyncExtraDrift = 250;
        act(() => {
          resizeCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
        });
        expect(geometry.scrollTop).toBe(COMMIT_DRIFT_PX + 180);
      } finally {
        window.ResizeObserver = prevObserver;
        jest.useRealTimers();
      }
    });

    it("cancels asynchronous scroll anchoring immediately when the user scrolls (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      jest.useFakeTimers();
      const resizeCallbacks: ResizeObserverCallback[] = [];
      const prevObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
          resizeCallbacks.push(callback);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      };

      try {
        const { scroller, geometry } = scrollerFixture("auto");
        let asyncExtraDrift = 0;
        render(
          <LivePreviewAdapterProvider adapter={adapter}>
            <LivePreviewScopeProvider>
              <AnchorProbe />
            </LivePreviewScopeProvider>
          </LivePreviewAdapterProvider>,
          { container: scroller }
        );
        const button = screen.getByRole("button");
        jest.spyOn(button, "getBoundingClientRect").mockImplementation(
          () =>
            ({
              top:
                (scroller.querySelector("[data-live-preview]") ? 100 + COMMIT_DRIFT_PX : 100) +
                asyncExtraDrift,
            }) as DOMRect
        );

        fireEvent.click(button);
        fireEvent.wheel(scroller);
        geometry.scrollTop = 12;
        asyncExtraDrift = 200;
        act(() => {
          resizeCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
        });

        expect(geometry.scrollTop).toBe(12);
      } finally {
        window.ResizeObserver = prevObserver;
        jest.useRealTimers();
      }
    });

    it("restores the scroll anchor if a programmatic scroll jumps during the settle window without user input (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      jest.useFakeTimers();
      const prevObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };

      try {
        const { scroller, geometry } = scrollerFixture("auto");
        render(
          <LivePreviewAdapterProvider adapter={adapter}>
            <LivePreviewScopeProvider>
              <AnchorProbe />
            </LivePreviewScopeProvider>
          </LivePreviewAdapterProvider>,
          { container: scroller }
        );
        const button = screen.getByRole("button");
        jest.spyOn(button, "getBoundingClientRect").mockImplementation(
          () =>
            ({
              top: (scroller.querySelector("[data-live-preview]") ? 500 : 100) - geometry.scrollTop,
            }) as DOMRect
        );

        fireEvent.click(button);
        expect(geometry.scrollTop).toBe(400);

        geometry.scrollTop = 0;
        fireEvent.scroll(scroller);

        expect(geometry.scrollTop).toBe(400);
      } finally {
        window.ResizeObserver = prevObserver;
        jest.useRealTimers();
      }
    });

    it("deduplicates nested scopes sharing the same click event without fighting over the scroller (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      jest.useFakeTimers();
      let activeObservers = 0;
      const resizeCallbacks: ResizeObserverCallback[] = [];
      const prevObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
          resizeCallbacks.push(callback);
          activeObservers += 1;
        }
        observe() {}
        unobserve() {}
        disconnect() {
          activeObservers -= 1;
        }
      };

      function NestedTrail({
        livePreview,
        onToggle,
      }: {
        livePreview: boolean;
        onToggle: (event?: React.MouseEvent) => void;
      }): React.ReactElement {
        return (
          <LivePreviewScopeProvider livePreview={livePreview} onToggle={onToggle}>
            <AnchorProbe />
          </LivePreviewScopeProvider>
        );
      }

      function OuterHost(): React.ReactElement {
        const [live, setLive] = React.useState(false);
        return (
          <LivePreviewScopeProvider livePreview={live} onToggle={() => setLive((v) => !v)}>
            <OuterConsumer />
          </LivePreviewScopeProvider>
        );
      }

      function OuterConsumer(): React.ReactElement {
        const outer = useLivePreviewScope()!;
        return <NestedTrail livePreview={outer.livePreview} onToggle={outer.toggle} />;
      }

      try {
        const { scroller, geometry } = scrollerFixture("auto");
        let asyncDrift = 0;
        render(
          <LivePreviewAdapterProvider adapter={adapter}>
            <OuterHost />
          </LivePreviewAdapterProvider>,
          { container: scroller }
        );
        const button = screen.getByRole("button");
        jest.spyOn(button, "getBoundingClientRect").mockImplementation(
          () =>
            ({
              top:
                (scroller.querySelector("[data-live-preview]") ? 100 + COMMIT_DRIFT_PX : 100) +
                asyncDrift -
                geometry.scrollTop,
            }) as DOMRect
        );

        fireEvent.click(button);
        expect(activeObservers).toBe(1);
        expect(geometry.scrollTop).toBe(COMMIT_DRIFT_PX);

        asyncDrift = 120;
        act(() => {
          resizeCallbacks.forEach((cb) => cb([], {} as ResizeObserver));
        });
        expect(geometry.scrollTop).toBe(COMMIT_DRIFT_PX + 120);
      } finally {
        window.ResizeObserver = prevObserver;
        jest.useRealTimers();
      }
    });
  });

  describe("useLivePreviewSwapSlot()", () => {
    afterEach(() => {
      document.body.textContent = "";
    });

    it("holds the swap slot height across the async transition and reconciles scrollTop once released (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      jest.useFakeTimers();
      const prevObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };

      function SwapSlotProbe(): React.ReactElement {
        const scope = useLivePreviewScope()!;
        const slotRef = useLivePreviewSwapSlot();
        return (
          <div>
            <div ref={slotRef} data-testid="swap-slot">
              {scope.livePreview ? "live" : "reading"}
            </div>
            <button onClick={scope.toggle} type="button">
              toggle
            </button>
          </div>
        );
      }

      try {
        const scroller = document.createElement("div");
        const overflowY = "auto";
        scroller.style.overflowY = overflowY;
        document.body.appendChild(scroller);
        let scrollTop = 2400;
        Object.defineProperty(scroller, "scrollTop", {
          get: () => scrollTop,
          set: (v: number) => {
            scrollTop = v;
          },
        });

        render(
          <LivePreviewAdapterProvider adapter={adapter}>
            <LivePreviewScopeProvider>
              <SwapSlotProbe />
            </LivePreviewScopeProvider>
          </LivePreviewAdapterProvider>,
          { container: scroller }
        );

        const slot = screen.getByTestId("swap-slot");
        const button = screen.getByRole("button");
        jest
          .spyOn(slot, "getBoundingClientRect")
          .mockImplementation(() => ({ height: 3000 }) as DOMRect);
        jest.spyOn(button, "getBoundingClientRect").mockImplementation(() => {
          const held = slot.style.minHeight === "3000px";
          return { top: (held ? 3000 : 2200) - scrollTop } as DOMRect;
        });

        fireEvent.click(button);

        expect(slot.style.minHeight).toBe("3000px");
        expect(scrollTop).toBe(2400);

        act(() => {
          jest.advanceTimersByTime(150);
        });

        expect(slot.style.minHeight).toBe("");
        expect(scrollTop).toBe(1600);
      } finally {
        window.ResizeObserver = prevObserver;
        jest.useRealTimers();
      }
    });
  });
});

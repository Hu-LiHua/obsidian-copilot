import { createLivePreviewAdapter } from "@/editor/livePreview/livePreviewHost";
import { logWarn } from "@/logger";
import { EditorSelection, EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { Component, Notice, Platform } from "obsidian";
import type { App } from "obsidian";

jest.mock("@/logger", () => ({
  ...jest.requireActual<typeof import("@/logger")>("@/logger"),
  logWarn: jest.fn(),
}));

describe("livePreviewHost", () => {
  describe("createLivePreviewAdapter()", () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it("offers no preview on a phone, so every reply stays in Reading View", () => {
      const wasMobile = Platform.isMobile;
      Platform.isMobile = true;
      try {
        expect(createLivePreviewAdapter({} as App)).toBeNull();
      } finally {
        Platform.isMobile = wasMobile;
      }
    });

    it("reports a preview Obsidian cannot mount and tells the user, so the reply is not left blank https://github.com/Hu-LiHua/obsidian-copilot/issues/6", () => {
      const adapter = createLivePreviewAdapter({} as App);
      const onError = jest.fn();
      const container = document.createElement("div");

      const handle = adapter?.mount({ container, text: "reply", sourcePath: "note.md", onError });

      expect(handle).toBeNull();
      expect(onError).toHaveBeenCalledTimes(1);
      expect(logWarn).toHaveBeenCalledWith(
        "[LivePreview] the reply could not be shown as Live Preview",
        expect.anything()
      );
      expect(Notice).toHaveBeenCalledWith(
        "Live Preview could not be shown for this response. It stays in Reading View."
      );
    });

    it("tells the user once when several text segments of one response fail https://github.com/Hu-LiHua/obsidian-copilot/issues/6", () => {
      const adapter = createLivePreviewAdapter({} as App);
      const onError = jest.fn();
      const container = document.createElement("div");

      adapter?.mount({ container, text: "answer", sourcePath: "note.md", onError });
      adapter?.mount({ container, text: "reasoning", sourcePath: "note.md", onError });

      expect(onError).toHaveBeenCalledTimes(2);
      expect(Notice).toHaveBeenCalledTimes(1);
    });

    it("blocks CodeMirror scrollIntoView from scrolling ancestor containers and restores stolen focus with preventScroll (https://github.com/Hu-LiHua/obsidian-copilot/issues/13)", () => {
      const prevResizeObserver = window.ResizeObserver;
      window.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
      const prevAddChild = (Component.prototype as { addChild?: unknown }).addChild;
      (Component.prototype as { addChild: (child: Component) => Component }).addChild = (child) => {
        child.load?.();
        return child;
      };

      const scroller = document.createElement("div");
      const overflowY = "auto";
      scroller.style.overflowY = overflowY;
      const container = document.createElement("div");
      const previousButton = document.createElement("button");
      scroller.appendChild(container);
      scroller.appendChild(previousButton);
      document.body.appendChild(scroller);

      const previousFocusSpy = jest.spyOn(previousButton, "focus");
      previousButton.focus();

      let capturedCm: EditorView | null = null;
      let stealFocusOnSet = true;

      class FakeMarkdownEditor {
        cm: EditorView;
        editor = {};
        constructor(_app: App, containerEl: HTMLElement) {
          this.cm = new EditorView({
            state: EditorState.create({
              doc: "",
              extensions: this.buildLocalExtensions() as Extension[],
            }),
            parent: containerEl,
          });
          capturedCm = this.cm;
        }
        buildLocalExtensions(): unknown[] {
          return [];
        }
        set(text: string): void {
          this.cm.dispatch({
            changes: { from: 0, to: this.cm.state.doc.length, insert: text },
            selection: EditorSelection.cursor(0),
            scrollIntoView: true,
          });
          if (stealFocusOnSet) {
            this.cm.contentDOM.tabIndex = 0;
            this.cm.contentDOM.focus();
          }
        }
        load(): void {}
        unload(): void {
          this.cm.destroy();
        }
      }

      class ProbeSubclass extends FakeMarkdownEditor {}

      const app = {
        embedRegistry: {
          embedByExtension: {
            md: () => ({
              load: () => undefined,
              unload: () => undefined,
              editable: false,
              showEditor: () => undefined,
              editMode: new ProbeSubclass({} as App, document.createElement("div")),
            }),
          },
        },
      } as unknown as App;

      try {
        const adapter = createLivePreviewAdapter(app);
        stealFocusOnSet = true;
        const handle = adapter?.mount({
          container,
          text: "line 1\nline 2",
          sourcePath: "note.md",
        });

        expect(handle).not.toBeNull();
        expect(capturedCm).not.toBeNull();
        const handlers = capturedCm!.state.facet(EditorView.scrollHandler);
        expect(handlers.length).toBeGreaterThan(0);
        expect(
          handlers[0](capturedCm!, EditorSelection.cursor(0), {
            x: "nearest",
            y: "nearest",
            xMargin: 0,
            yMargin: 0,
          })
        ).toBe(true);
        expect(previousFocusSpy).toHaveBeenCalledWith({ preventScroll: true });
        expect(document.activeElement).toBe(previousButton);

        handle?.destroy();
      } finally {
        scroller.remove();
        window.ResizeObserver = prevResizeObserver;
        if (prevAddChild === undefined) {
          delete (Component.prototype as { addChild?: unknown }).addChild;
        } else {
          (Component.prototype as { addChild?: unknown }).addChild = prevAddChild;
        }
      }
    });
  });
});

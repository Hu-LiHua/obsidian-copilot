jest.mock("obsidian", () => {
  const actual = jest.requireActual<Record<string, unknown>>("obsidian");
  const { StateField } =
    jest.requireActual<typeof import("@codemirror/state")>("@codemirror/state");
  return {
    ...actual,
    editorInfoField: StateField.define<unknown>({ create: () => null, update: (value) => value }),
    MarkdownView: class MarkdownView {},
  };
});

import {
  clearSelection,
  getSelectedTextContexts,
  type SelectionReport,
} from "@/selection/selectionStore";
import {
  editorSelectionReport,
  focusedEditorInfo,
  focusedEditorView,
  readingSelectionReport,
  watchSelections,
} from "@/selection/selectionWatcher";
import type { Extension, StateField } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { editorInfoField, type App, type MarkdownFileInfo, type Plugin } from "obsidian";

const ISSUE_597 = "https://github.com/Brevilabs/obsidian-copilot-private/issues/597";
const ISSUE_794 = "https://github.com/Brevilabs/obsidian-copilot-private/issues/794";
const ISSUE_7 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/7";
const ISSUE_11 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/11";
const ISSUE_14 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/14";
const ISSUE_17 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/17";
const ISSUE_18 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/18";

const research = { path: "Research.md", basename: "Research" };

function openNoteEditor(
  extension: Extension,
  text: string,
  file: { path: string; basename: string }
): EditorView {
  let cm: EditorView;
  const positionAt = (offset: number) => {
    const line = cm.state.doc.lineAt(offset);
    return { line: line.number - 1, ch: offset - line.from };
  };
  const info = {
    file,
    editor: {
      listSelections: () => [
        {
          anchor: positionAt(cm.state.selection.main.anchor),
          head: positionAt(cm.state.selection.main.head),
        },
      ],
      getSelection: () =>
        cm.state.sliceDoc(cm.state.selection.main.from, cm.state.selection.main.to),
    },
  } as unknown as MarkdownFileInfo;
  cm = new EditorView({
    doc: text,
    parent: document.body,
    extensions: [extension, (editorInfoField as unknown as StateField<unknown>).init(() => info)],
  });
  return cm;
}

function obsidianGitResolver(
  carriers: Record<string, { notePath: string; revision?: "before" | "after" }>
) {
  return {
    resolveDiffCarrier: jest.fn((path: string) => carriers[path] ?? null),
    isDiffCarrier: jest.fn((path: string) => path in carriers),
  };
}

function readingNote(
  text: string,
  options: {
    file?: { path: string; basename: string };
    plugins?: { getPlugin(id: string): unknown };
  } = {}
) {
  const preview = document.createElement("div");
  preview.textContent = text;
  document.body.append(preview);
  const view = {
    file: options.file ?? research,
    getMode: () => "preview",
    previewMode: { containerEl: preview },
  };
  const app = {
    workspace: { getActiveViewOfType: () => view, on: jest.fn() },
    plugins: options.plugins,
  } as unknown as App;
  return { preview, app };
}

function selectText(node: Node, end: number): void {
  const range = document.createRange();
  range.setStart(node, 0);
  range.setEnd(node, end);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
}

describe("selectionWatcher", () => {
  beforeEach(() => clearSelection());
  afterEach(() => {
    document.getSelection()!.removeAllRanges();
    document.body.replaceChildren();
  });

  describe("editorSelectionReport()", () => {
    it("reports the selected text with 1-based lines in order, whichever way it was dragged", () => {
      const report = editorSelectionReport({
        file: research,
        editor: {
          listSelections: () => [{ anchor: { line: 2, ch: 7 }, head: { line: 1, ch: 0 } }],
          getSelection: () => "An excerpt from the note.",
        },
      } as unknown as MarkdownFileInfo);

      expect(report).toMatchObject({
        location: "Research.md",
        key: "Research.md:1:0:2:7",
        context: {
          content: "An excerpt from the note.",
          sourceType: "note",
          notePath: "Research.md",
          startLine: 2,
          endLine: 3,
        },
      });
    });

    it(`gives a passage dragged upwards the same identity as the same passage dragged downwards (${ISSUE_7})`, () => {
      const draggedUp = editorSelectionReport({
        file: research,
        editor: {
          listSelections: () => [{ anchor: { line: 4, ch: 7 }, head: { line: 2, ch: 0 } }],
          getSelection: () => "An excerpt from the note.",
        },
      } as unknown as MarkdownFileInfo);
      const draggedDown = editorSelectionReport({
        file: research,
        editor: {
          listSelections: () => [{ anchor: { line: 2, ch: 0 }, head: { line: 4, ch: 7 } }],
          getSelection: () => "An excerpt from the note.",
        },
      } as unknown as MarkdownFileInfo);

      expect(draggedUp).toMatchObject({ key: "Research.md:2:0:4:7" });
      expect(draggedDown).toMatchObject({ key: "Research.md:2:0:4:7" });
    });

    it("reports nothing selected in the note for a bare cursor", () => {
      const report = editorSelectionReport({
        file: research,
        editor: {
          listSelections: () => [{ anchor: { line: 0, ch: 4 }, head: { line: 0, ch: 4 } }],
          getSelection: () => "",
        },
      } as unknown as MarkdownFileInfo);

      expect(report).toEqual({
        location: "Research.md",
        context: null,
      });
    });

    it(`reports a diff pane passage under the real note path, revision, and pane lines (${ISSUE_17})`, () => {
      const carrier = { path: "assets/temp/after.md", basename: "after" };
      const report = editorSelectionReport(
        {
          file: carrier,
          editor: {
            listSelections: () => [{ anchor: { line: 2, ch: 0 }, head: { line: 1, ch: 4 } }],
            getSelection: () => "**new words**",
          },
        } as unknown as MarkdownFileInfo,
        { notePath: "Projects/Research.md", revision: "after" }
      );

      expect(report).toMatchObject({
        location: "diff:after:Projects/Research.md",
        key: "diff:after:Projects/Research.md:1:4:2:0",
        context: {
          content: "**new words**",
          sourceType: "note",
          noteTitle: "Research",
          notePath: "Projects/Research.md",
          startLine: 2,
          endLine: 3,
          diffRevision: "after",
        },
      });
    });

    it(`keeps a diff pane without a revision apart from the live note without inventing a revision (${ISSUE_17})`, () => {
      const report = editorSelectionReport(
        {
          file: { path: "assets/temp/carrier.md", basename: "carrier" },
          editor: {
            listSelections: () => [{ anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 5 } }],
            getSelection: () => "words",
          },
        } as unknown as MarkdownFileInfo,
        { notePath: "Projects/Research.md" }
      );

      expect(report).toMatchObject({
        location: "diff:Projects/Research.md",
        key: "diff:Projects/Research.md:0:0:0:5",
        context: { noteTitle: "Research", notePath: "Projects/Research.md" },
      });
      expect(report?.context).not.toHaveProperty("diffRevision");
    });
  });

  describe("focusedEditorView()", () => {
    it(`finds the CodeMirror view that owns the focused editor (${ISSUE_18})`, () => {
      const cm = openNoteEditor([], "Research text", research);
      cm.focus();

      expect(focusedEditorView(document)).toBe(cm);
    });

    it(`reports no editor when focus is outside CodeMirror (${ISSUE_18})`, () => {
      const button = document.createElement("button");
      document.body.append(button);
      button.focus();

      expect(focusedEditorView(document)).toBeNull();
    });

    it(`finds the focused editor when the active element belongs to a popout window (${ISSUE_14})`, () => {
      const cm = openNoteEditor([], "Research text", research);
      const popoutActive = {
        instanceOf: (type: unknown) => type === Element,
        closest: (selector: string) => (selector === ".cm-editor" ? cm.dom : null),
      } as unknown as Element;
      const popoutDocument = { activeElement: popoutActive } as Document;

      expect(focusedEditorView(popoutDocument)).toBe(cm);
    });
  });

  describe("focusedEditorInfo()", () => {
    it(`reads the note behind the focused editor's own view (${ISSUE_18})`, () => {
      const cm = openNoteEditor([], "Research text", research);
      cm.focus();

      expect(focusedEditorInfo(document)).toMatchObject({ file: research });
    });
  });

  describe("readingSelectionReport()", () => {
    it(`reports rendered note text without source lines (${ISSUE_597})`, () => {
      const { preview, app } = readingNote("Excerpt from the note");
      selectText(preview.firstChild!, 7);

      expect(readingSelectionReport(app, document)).toMatchObject({
        location: "Research.md",
        key: "preview:Research.md:Excerpt",
        context: { content: "Excerpt", startLine: 0, endLine: 0 },
      });
    });

    it(`reports nothing for a selection outside the rendered note, such as in chat (${ISSUE_597})`, () => {
      const { app } = readingNote("Excerpt from the note");
      const chat = document.createElement("div");
      chat.textContent = "Chat input";
      document.body.append(chat);
      selectText(chat.firstChild!, 4);

      expect(readingSelectionReport(app, document)).toBeNull();
    });

    it(`reports nothing for a selection in an obsidian-git diff carrier rendered as text (${ISSUE_11})`, () => {
      const carrierPath = "snapshots/turn-7/before.md";
      const { preview, app } = readingNote("Temporary carrier text", {
        file: { path: carrierPath, basename: "before" },
        plugins: {
          getPlugin: (id: string) =>
            id === "obsidian-git"
              ? {
                  isDiffCarrier: (target: string) => target === carrierPath,
                  resolveDiffCarrier: () => ({
                    notePath: "Research.md",
                    revision: "before" as const,
                  }),
                }
              : null,
        },
      });
      selectText(preview.firstChild!, 9);

      expect(readingSelectionReport(app, document)).toBeNull();
    });
  });

  describe("watchSelections()", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    function fakePlugin(app: App) {
      let extension: Extension | undefined;
      const cleanups: Array<() => void> = [];
      const plugin = {
        app,
        register: (cleanup: () => void) => cleanups.push(cleanup),
        registerEditorExtension: (value: Extension) => {
          extension = value;
        },
        registerDomEvent: (doc: Document, event: string, handler: EventListener) => {
          doc.addEventListener(event, handler);
          cleanups.push(() => doc.removeEventListener(event, handler));
        },
        registerEvent: jest.fn(),
      } as unknown as Plugin;
      return { plugin, extension: () => extension!, unload: () => cleanups.forEach((c) => c()) };
    }

    it(`attaches Reading view text after the debounce even when chat takes the selection first, then clears it in the note (${ISSUE_597})`, () => {
      const { preview, app } = readingNote("Excerpt from the note");
      const chat = document.createElement("div");
      chat.textContent = "Chat input";
      document.body.append(chat);
      const { plugin, unload } = fakePlugin(app);

      watchSelections(plugin);
      selectText(preview.firstChild!, 7);
      selectText(chat.firstChild!, 0);
      expect(getSelectedTextContexts()).toEqual([]);
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "Excerpt", notePath: "Research.md" }),
      ]);

      selectText(preview.firstChild!, 0);
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([]);
      unload();
    });

    it(`attaches and clears a note excerpt from the focused editor's own note after the debounce (${ISSUE_597})`, () => {
      const { plugin, extension, unload } = fakePlugin({
        workspace: { on: jest.fn() },
      } as unknown as App);
      watchSelections(plugin);
      const cm = openNoteEditor(extension(), "Excerpt from the note", research);

      cm.focus();
      cm.dispatch({ selection: { anchor: 0, head: 3 } });
      cm.dispatch({ selection: { anchor: 0, head: 7 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "Excerpt", notePath: "Research.md" }),
      ]);

      cm.dispatch({ selection: { anchor: 7 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([]);
      cm.destroy();
      unload();
    });

    it(`attaches a live Before excerpt with the real note path, revision, and pane lines (${ISSUE_17})`, () => {
      const beforePath = "assets/temp/before.md";
      const obsidianGit = obsidianGitResolver({
        [beforePath]: { notePath: "Projects/Research.md", revision: "before" },
      });
      const { plugin, extension, unload } = fakePlugin({
        workspace: { on: jest.fn() },
        plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? obsidianGit : null) },
      } as unknown as App);
      watchSelections(plugin);
      const before = openNoteEditor(extension(), "Intro\n**old words** here\nlast", {
        path: beforePath,
        basename: "before",
      });

      before.focus();
      before.dispatch({ selection: { anchor: 0, head: 24 } });
      jest.advanceTimersByTime(500);

      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({
          content: "Intro\n**old words** here",
          sourceType: "note",
          noteTitle: "Research",
          notePath: "Projects/Research.md",
          startLine: 1,
          endLine: 2,
          diffRevision: "before",
        }),
      ]);
      before.destroy();
      unload();
    });

    it(`moves the live excerpt to the opposite pane but ignores an empty click there (${ISSUE_17})`, () => {
      const beforePath = "assets/temp/before.md";
      const afterPath = "assets/temp/after.md";
      const obsidianGit = obsidianGitResolver({
        [beforePath]: { notePath: "Projects/Research.md", revision: "before" },
        [afterPath]: { notePath: "Projects/Research.md", revision: "after" },
      });
      const { plugin, extension, unload } = fakePlugin({
        workspace: { on: jest.fn() },
        plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? obsidianGit : null) },
      } as unknown as App);
      watchSelections(plugin);
      const before = openNoteEditor(extension(), "Old passage", {
        path: beforePath,
        basename: "before",
      });
      const after = openNoteEditor(extension(), "New passage", {
        path: afterPath,
        basename: "after",
      });

      before.focus();
      before.dispatch({ selection: { anchor: 0, head: 3 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "Old", diffRevision: "before" }),
      ]);

      after.focus();
      after.dispatch({ selection: { anchor: 3 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "Old", diffRevision: "before" }),
      ]);

      after.dispatch({ selection: { anchor: 0, head: 3 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "New", diffRevision: "after" }),
      ]);

      after.destroy();
      before.destroy();
      unload();
    });

    it(`clears the live excerpt on an empty click in the pane that made it (${ISSUE_17})`, () => {
      const beforePath = "assets/temp/before.md";
      const obsidianGit = obsidianGitResolver({
        [beforePath]: { notePath: "Projects/Research.md", revision: "before" },
      });
      const { plugin, extension, unload } = fakePlugin({
        workspace: { on: jest.fn() },
        plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? obsidianGit : null) },
      } as unknown as App);
      watchSelections(plugin);
      const before = openNoteEditor(extension(), "Old passage", {
        path: beforePath,
        basename: "before",
      });

      before.focus();
      before.dispatch({ selection: { anchor: 0, head: 3 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toHaveLength(1);

      before.dispatch({ selection: { anchor: 3 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([]);
      before.destroy();
      unload();
    });

    it(`names a deleted note's carrier selection from its real vault path (${ISSUE_17})`, () => {
      const beforePath = "assets/temp/before.md";
      const obsidianGit = obsidianGitResolver({
        [beforePath]: { notePath: "Archive/Deleted draft.md", revision: "before" },
      });
      const { plugin, extension, unload } = fakePlugin({
        workspace: { on: jest.fn() },
        plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? obsidianGit : null) },
      } as unknown as App);
      watchSelections(plugin);
      const before = openNoteEditor(extension(), "Removed passage", {
        path: beforePath,
        basename: "before",
      });

      before.focus();
      before.dispatch({ selection: { anchor: 0, head: 7 } });
      jest.advanceTimersByTime(500);

      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({
          content: "Removed",
          noteTitle: "Deleted draft",
          notePath: "Archive/Deleted draft.md",
          diffRevision: "before",
        }),
      ]);
      before.destroy();
      unload();
    });

    it(`omits the revision when the carrier cannot say which side it is (${ISSUE_17})`, () => {
      const carrierPath = "assets/temp/carrier.md";
      const obsidianGit = obsidianGitResolver({
        [carrierPath]: { notePath: "Projects/Research.md" },
      });
      const { plugin, extension, unload } = fakePlugin({
        workspace: { on: jest.fn() },
        plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? obsidianGit : null) },
      } as unknown as App);
      watchSelections(plugin);
      const carrier = openNoteEditor(extension(), "Some passage", {
        path: carrierPath,
        basename: "carrier",
      });

      carrier.focus();
      carrier.dispatch({ selection: { anchor: 0, head: 4 } });
      jest.advanceTimersByTime(500);

      const [context] = getSelectedTextContexts();
      expect(context).toMatchObject({ content: "Some", notePath: "Projects/Research.md" });
      expect(context).not.toHaveProperty("diffRevision");
      carrier.destroy();
      unload();
    });

    it(`keeps a note excerpt attached when text is selected in an obsidian-git diff carrier (${ISSUE_11})`, () => {
      const carrierPath = "snapshots/turn-7/before.md";
      const obsidianGit = { isDiffCarrier: jest.fn((target: string) => target === carrierPath) };
      const { plugin, extension, unload } = fakePlugin({
        workspace: { on: jest.fn() },
        plugins: { getPlugin: (id: string) => (id === "obsidian-git" ? obsidianGit : null) },
      } as unknown as App);
      watchSelections(plugin);

      const note = openNoteEditor(extension(), "Excerpt from the note", research);
      note.focus();
      note.dispatch({ selection: { anchor: 0, head: 7 } });
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "Excerpt", notePath: "Research.md" }),
      ]);

      const carrier = openNoteEditor(extension(), "Temporary carrier text", {
        path: carrierPath,
        basename: "before",
      });
      carrier.focus();
      carrier.dispatch({ selection: { anchor: 0, head: 9 } });
      jest.advanceTimersByTime(500);

      expect(obsidianGit.isDiffCarrier).toHaveBeenCalled();
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "Excerpt", notePath: "Research.md" }),
      ]);
      carrier.destroy();
      note.destroy();
      unload();
    });

    it.each([
      ["is not enabled", () => null],
      ["does not offer carrier detection", () => ({})],
    ])(
      `still attaches and clears a note excerpt when obsidian-git %s (${ISSUE_11})`,
      (_state, getPlugin) => {
        const { plugin, extension, unload } = fakePlugin({
          workspace: { on: jest.fn() },
          plugins: { getPlugin },
        } as unknown as App);
        watchSelections(plugin);
        const note = openNoteEditor(extension(), "Excerpt from the note", research);

        note.focus();
        note.dispatch({ selection: { anchor: 0, head: 7 } });
        jest.advanceTimersByTime(500);
        expect(getSelectedTextContexts()).toEqual([
          expect.objectContaining({ content: "Excerpt", notePath: "Research.md" }),
        ]);

        note.dispatch({ selection: { anchor: 7 } });
        jest.advanceTimersByTime(500);
        expect(getSelectedTextContexts()).toEqual([]);
        note.destroy();
        unload();
      }
    );

    it(`reads an input source after a click or key press and attaches what it reports after the debounce (${ISSUE_794})`, () => {
      const { app } = readingNote("Unrelated");
      const { plugin, unload } = fakePlugin(app);
      const drawing = { path: "Flow.excalidraw.md", basename: "Flow.excalidraw" };
      let shapes = "box1 rectangle";
      const source = jest.fn(
        () => (): SelectionReport =>
          shapes
            ? {
                location: drawing.path,
                key: `excalidraw:${drawing.path}:${shapes}`,
                context: {
                  id: shapes,
                  content: shapes,
                  sourceType: "note",
                  noteTitle: drawing.basename,
                  notePath: drawing.path,
                  startLine: 0,
                  endLine: 0,
                },
              }
            : { location: drawing.path, context: null }
      );

      watchSelections(plugin, [source]);
      document.dispatchEvent(new Event("pointerup"));
      expect(getSelectedTextContexts()).toEqual([]);
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "box1 rectangle", notePath: drawing.path }),
      ]);

      shapes = "";
      document.dispatchEvent(new Event("keyup"));
      jest.advanceTimersByTime(500);
      expect(getSelectedTextContexts()).toEqual([]);
      expect(source).toHaveBeenCalledWith(app);
      unload();
    });

    it("ignores clicks and key presses while no input source has a selection to read", () => {
      const { app } = readingNote("Unrelated");
      const { plugin, unload } = fakePlugin(app);

      watchSelections(plugin, [() => null]);
      document.dispatchEvent(new Event("pointerup"));
      jest.advanceTimersByTime(500);

      expect(getSelectedTextContexts()).toEqual([]);
      unload();
    });

    it("drops a pending selection update when the plugin unloads", () => {
      const { preview, app } = readingNote("Excerpt from the note");
      const { plugin, unload } = fakePlugin(app);

      watchSelections(plugin);
      selectText(preview.firstChild!, 12);
      unload();
      jest.advanceTimersByTime(500);

      expect(getSelectedTextContexts()).toEqual([]);
    });
  });
});

import {
  addSelectionToChatContext,
  buildResolvedEditorSelectionReport,
  resolveEditorSelectionTarget,
  tryPinSelection,
} from "@/selection/selectionActions";
import {
  MAX_PINNED_SELECTIONS,
  clearSelection,
  getSelectedTextContexts,
} from "@/selection/selectionStore";
import type CopilotPlugin from "@/main";
import { Notice } from "obsidian";
import type { App, Editor } from "obsidian";
import { mockTFile } from "@/__tests__/mockObsidian";

const ISSUE_1 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/1";
const ISSUE_18 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/18";

const research = mockTFile({ path: "Research.md", basename: "Research" });
const afterCarrier = mockTFile({ path: "assets/temp/after.md", basename: "after" });

function editorWith(text: string, startLine = 2): Editor {
  return {
    listSelections: () => [
      { anchor: { line: startLine, ch: 0 }, head: { line: startLine + 2, ch: 0 } },
    ],
    getSelection: () => text,
  } as unknown as Editor;
}

function editorWithCarrierInfo(text: string, carrier: typeof afterCarrier): Editor {
  return {
    ...editorWith(text),
    cm: { state: { field: () => ({ editor: editorWith(text), file: carrier }) } },
  } as unknown as Editor;
}

function fakeApp(obsidianGit?: unknown): App {
  return {
    plugins: { getPlugin: () => obsidianGit ?? null },
  } as unknown as App;
}

function obsidianGitResolver(
  carriers: Record<string, { notePath: string; revision?: "before" | "after" }>
) {
  return {
    resolveDiffCarrier: (path: string) => carriers[path] ?? null,
    isDiffCarrier: (path: string) => path in carriers,
  };
}

function fakePlugin(): CopilotPlugin {
  return { activateChatViewForContext: jest.fn() } as unknown as CopilotPlugin;
}

describe("selectionActions", () => {
  beforeEach(() => {
    clearSelection();
    jest.mocked(Notice).mockClear();
  });

  describe("resolveEditorSelectionTarget()", () => {
    it("keeps an ordinary note editable from the file its editor reports", () => {
      const editor = editorWith("An excerpt");

      expect(resolveEditorSelectionTarget(fakeApp(), editor, research)).toEqual({
        editor,
        file: research,
      });
    });

    it(`resolves a diff carrier to the real note and revision without looking the note up (${ISSUE_18})`, () => {
      const editor = editorWith("An excerpt");
      const app = fakeApp(
        obsidianGitResolver({
          [afterCarrier.path]: { notePath: "Projects/Research.md", revision: "after" },
        })
      );

      expect(resolveEditorSelectionTarget(app, editor, afterCarrier)).toEqual({
        editor,
        file: afterCarrier,
        carrier: { notePath: "Projects/Research.md", revision: "after" },
      });
    });

    it(`reads the carrier from the focused editor's own view when no active file is passed (${ISSUE_18})`, () => {
      const app = fakeApp(
        obsidianGitResolver({
          [afterCarrier.path]: { notePath: "Projects/Research.md", revision: "after" },
        })
      );

      const target = resolveEditorSelectionTarget(
        app,
        editorWithCarrierInfo("An excerpt", afterCarrier)
      );

      expect(target?.editor).toBeDefined();
      expect(target).toMatchObject({
        file: afterCarrier,
        carrier: { notePath: "Projects/Research.md", revision: "after" },
      });
    });

    it(`leaves a carrier unresolved when the installed obsidian-git cannot name its note (${ISSUE_18})`, () => {
      const app = fakeApp({ isDiffCarrier: (path: string) => path === afterCarrier.path });

      expect(resolveEditorSelectionTarget(app, editorWith("An excerpt"), afterCarrier)).toBeNull();
    });
  });

  describe("buildResolvedEditorSelectionReport()", () => {
    it(`reports a diff carrier selection under its real note path, revision, and pane lines (${ISSUE_18})`, () => {
      const app = fakeApp(
        obsidianGitResolver({
          [afterCarrier.path]: { notePath: "Projects/Research.md", revision: "after" },
        })
      );

      expect(
        buildResolvedEditorSelectionReport(app, editorWith("New words"), afterCarrier)
      ).toMatchObject({
        location: "diff:after:Projects/Research.md",
        key: "diff:after:Projects/Research.md:2:0:4:0",
        context: {
          content: "New words",
          noteTitle: "Research",
          notePath: "Projects/Research.md",
          startLine: 3,
          endLine: 5,
          diffRevision: "after",
        },
      });
    });

    it("reports an ordinary note unchanged", () => {
      expect(
        buildResolvedEditorSelectionReport(fakeApp(), editorWith("An excerpt"), research)
      ).toMatchObject({
        location: "Research.md",
        context: { notePath: "Research.md" },
      });
    });

    it("reports nothing when the editor has no selection", () => {
      expect(buildResolvedEditorSelectionReport(fakeApp(), editorWith(""), research)).toBeNull();
    });
  });

  describe("addSelectionToChatContext()", () => {
    it("attaches the selection and opens the chat", async () => {
      const plugin = fakePlugin();
      const report = buildResolvedEditorSelectionReport(
        fakeApp(),
        editorWith("An excerpt"),
        research
      );

      await addSelectionToChatContext(plugin, report!);

      expect(getSelectedTextContexts()).toHaveLength(1);
      expect(plugin.activateChatViewForContext).toHaveBeenCalled();
    });

    it(`attaches a second selection beside the first one (${ISSUE_1})`, async () => {
      const plugin = fakePlugin();
      const first = buildResolvedEditorSelectionReport(
        fakeApp(),
        editorWith("First passage", 2),
        research
      );
      const second = buildResolvedEditorSelectionReport(
        fakeApp(),
        editorWith("Second passage", 8),
        research
      );

      await addSelectionToChatContext(plugin, first!);
      await addSelectionToChatContext(plugin, second!);

      expect(getSelectedTextContexts().map((context) => context.content)).toEqual([
        "First passage",
        "Second passage",
      ]);
    });

    it(`shows a notice and attaches nothing once the limit is reached (${ISSUE_1})`, async () => {
      const plugin = fakePlugin();
      for (let index = 0; index < MAX_PINNED_SELECTIONS; index++) {
        await addSelectionToChatContext(plugin, {
          location: "Research.md",
          key: `passage:${index}`,
          context: {
            id: `note-${index}`,
            content: `Passage ${index}`,
            sourceType: "note",
            noteTitle: "Research",
            notePath: "Research.md",
            startLine: 1,
            endLine: 1,
          },
        });
      }

      await addSelectionToChatContext(plugin, {
        location: "Research.md",
        key: "passage:overflow",
        context: {
          id: "note-overflow",
          content: "One too many",
          sourceType: "note",
          noteTitle: "Research",
          notePath: "Research.md",
          startLine: 1,
          endLine: 1,
        },
      });

      expect(getSelectedTextContexts()).toHaveLength(MAX_PINNED_SELECTIONS);
      expect(Notice).toHaveBeenCalledWith(
        `You can attach up to ${MAX_PINNED_SELECTIONS} selections. Remove one to add another.`
      );
    });
  });

  describe("tryPinSelection()", () => {
    it("pins an excerpt with an instruction without activating the chat view, and shows a notice when the limit is reached (https://github.com/Hu-LiHua/obsidian-copilot/issues/3)", () => {
      const report = buildResolvedEditorSelectionReport(
        fakeApp(),
        editorWith("Annotated excerpt"),
        research
      )!;
      if (report.context.sourceType !== "note") throw new Error("Expected note excerpt");
      expect(
        tryPinSelection({
          ...report,
          context: { ...report.context, instruction: "Verify this" },
        })
      ).toBe(true);
      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ content: "Annotated excerpt", instruction: "Verify this" }),
      ]);

      for (let index = 1; index < MAX_PINNED_SELECTIONS; index++) {
        expect(
          tryPinSelection({
            location: "Research.md",
            key: `passage:${index}`,
            context: {
              id: `note-${index}`,
              content: `Passage ${index}`,
              sourceType: "note",
              noteTitle: "Research",
              notePath: "Research.md",
              startLine: 1,
              endLine: 1,
            },
          })
        ).toBe(true);
      }

      expect(
        tryPinSelection({
          location: "Research.md",
          key: "passage:overflow",
          context: {
            id: "note-overflow",
            content: "Overflow",
            sourceType: "note",
            noteTitle: "Research",
            notePath: "Research.md",
            startLine: 1,
            endLine: 1,
          },
        })
      ).toBe(false);
      expect(Notice).toHaveBeenCalledWith(
        `You can attach up to ${MAX_PINNED_SELECTIONS} selections. Remove one to add another.`
      );
    });
  });
});

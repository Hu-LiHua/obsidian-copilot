jest.mock("obsidian", () => ({
  ...jest.requireActual<typeof import("obsidian")>("obsidian"),
  MarkdownView: class MarkdownView {},
}));

import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { MarkdownView, type WorkspaceLeaf } from "obsidian";

import { CHAT_AGENT_VIEWTYPE, CHAT_VIEWTYPE } from "@/constants";
import {
  ChatSelectionHighlightController,
  hideChatSelectionHighlight,
} from "@/editor/chatSelectionHighlightController";
import type CopilotPlugin from "@/main";
import type { SelectedTextContext } from "@/types/message";

const NOTE_TEXT = "Alpha beta gamma";
const BETA = { anchor: 6, head: 10 };

const DIFF_VIEW_TYPE = "rendered-diff-view";
const BEFORE_TEXT = "Before revision";
const AFTER_TEXT = "After revision";
const BEFORE_CHANGE = { anchor: 0, head: 6 };
const AFTER_CHANGE = { anchor: 0, head: 5 };

const NOTE_SELECTION_CONTEXT: SelectedTextContext = {
  id: "selection-1",
  content: "beta",
  sourceType: "note",
  noteTitle: "Note",
  notePath: "Note.md",
  startLine: 1,
  endLine: 1,
};

const DIFF_SELECTION_CONTEXT: SelectedTextContext = {
  ...NOTE_SELECTION_CONTEXT,
  id: "selection-2",
  content: "After",
  diffRevision: "after",
};

describe("chatSelectionHighlightController", () => {
  const editors: EditorView[] = [];
  const viewContainers: HTMLElement[] = [];
  let activeNote: MarkdownView | null;
  let chatLeaves: WorkspaceLeaf[];
  let registeredLeaves: WorkspaceLeaf[];
  let windowOpenHandler: ((win: { doc: Document }) => void) | null;
  let workspace: {
    getActiveViewOfType: () => unknown;
    getLeavesOfType: (type: string) => WorkspaceLeaf[];
    iterateAllLeaves: (callback: (leaf: WorkspaceLeaf) => void) => void;
    on: (name: string, callback: (win: { doc: Document }) => void) => unknown;
  };
  let controller: ChatSelectionHighlightController;

  function openNote(selection?: { anchor: number; head: number }): {
    leaf: WorkspaceLeaf;
    editor: EditorView;
  } {
    const editor = new EditorView({
      state: EditorState.create({ doc: NOTE_TEXT, selection }),
      parent: window.document.createElement("div"),
    });
    editors.push(editor);
    const view = Object.assign(Object.create(MarkdownView.prototype) as MarkdownView, {
      editor: { cm: editor },
    });
    const leaf = { view, getViewState: () => ({ type: "markdown" }) } as unknown as WorkspaceLeaf;
    view.leaf = leaf;
    return { leaf, editor };
  }

  function focus(leaf: WorkspaceLeaf): void {
    activeNote = leaf.view instanceof MarkdownView ? leaf.view : null;
    controller.handleActiveLeafChange(leaf);
  }

  function openDiffPanes(): {
    leaf: WorkspaceLeaf;
    before: EditorView;
    after: EditorView;
    containerEl: HTMLElement;
  } {
    const containerEl = document.createElement("div");
    document.body.appendChild(containerEl);
    viewContainers.push(containerEl);

    const before = new EditorView({
      state: EditorState.create({ doc: BEFORE_TEXT, selection: BEFORE_CHANGE }),
      parent: containerEl,
    });
    const after = new EditorView({
      state: EditorState.create({ doc: AFTER_TEXT, selection: AFTER_CHANGE }),
      parent: containerEl,
    });
    editors.push(before, after);

    const leaf = {
      view: { containerEl },
      getViewState: () => ({ type: DIFF_VIEW_TYPE }),
    } as unknown as WorkspaceLeaf;
    return { leaf, before, after, containerEl };
  }

  function openPopoutDiffPanes(): {
    leaf: WorkspaceLeaf;
    before: EditorView;
    after: EditorView;
    doc: Document;
  } {
    const doc = document.implementation.createHTMLDocument();
    const containerEl = doc.createElement("div");
    doc.body.appendChild(containerEl);

    const before = new EditorView({
      state: EditorState.create({ doc: BEFORE_TEXT, selection: BEFORE_CHANGE }),
      parent: containerEl,
    });
    const after = new EditorView({
      state: EditorState.create({ doc: AFTER_TEXT, selection: AFTER_CHANGE }),
      parent: containerEl,
    });
    editors.push(before, after);

    const leaf = {
      view: { containerEl },
      getViewState: () => ({ type: DIFF_VIEW_TYPE }),
    } as unknown as WorkspaceLeaf;
    registeredLeaves.push(leaf);
    return { leaf, before, after, doc };
  }

  function focusIn(editor: EditorView): void {
    editor.contentDOM.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  }

  function leafOfType(type: string): WorkspaceLeaf {
    return { view: {}, getViewState: () => ({ type }) } as unknown as WorkspaceLeaf;
  }

  function openChatLeaf(type: string): { leaf: WorkspaceLeaf; containerEl: HTMLElement } {
    const containerEl = document.createElement("div");
    document.body.appendChild(containerEl);
    viewContainers.push(containerEl);

    const leaf = {
      view: { containerEl },
      getViewState: () => ({ type }),
    } as unknown as WorkspaceLeaf;
    chatLeaves.push(leaf);
    return { leaf, containerEl };
  }

  function openChatEditor(containerEl: HTMLElement): EditorView {
    const editor = new EditorView({
      state: EditorState.create({ doc: "Reply text", selection: { anchor: 0, head: 5 } }),
      parent: containerEl,
    });
    editors.push(editor);
    return editor;
  }

  function highlightedText(editor: EditorView): string | null {
    return (
      editor.contentDOM.querySelector(".copilot-chat-selection-highlight")?.textContent ?? null
    );
  }

  beforeEach(() => {
    activeNote = null;
    chatLeaves = [];
    registeredLeaves = [];
    windowOpenHandler = null;
    workspace = {
      getActiveViewOfType: () => activeNote,
      getLeavesOfType: (type) => chatLeaves.filter((leaf) => leaf.getViewState().type === type),
      iterateAllLeaves: (callback) => registeredLeaves.forEach(callback),
      on: (name, callback) => {
        if (name === "window-open") windowOpenHandler = callback;
        return {};
      },
    };
    const plugin = {
      app: { workspace },
      registerEvent: jest.fn(),
    } as unknown as CopilotPlugin;
    controller = new ChatSelectionHighlightController(plugin);
  });

  afterEach(() => {
    controller.cleanup();
    editors.splice(0).forEach((editor) => editor.destroy());
    viewContainers.splice(0).forEach((container) => container.remove());
  });

  describe("ChatSelectionHighlightController", () => {
    describe("handleActiveLeafChange()", () => {
      it("keeps the After pane's selected text highlighted when focus moves from the diff view to Quick Chat (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.after.focus();
        focus(diff.leaf);

        focus(leafOfType(CHAT_VIEWTYPE));

        expect(highlightedText(diff.after)).toBe("After");
        expect(highlightedText(diff.before)).toBeNull();
      });

      it("keeps the Before pane's selected text highlighted when focus moves from the diff view to Copilot Chat (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.before.focus();
        focus(diff.leaf);

        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        expect(highlightedText(diff.before)).toBe("Before");
        expect(highlightedText(diff.after)).toBeNull();
      });

      it("moves the highlight to the opposite diff pane when the user selects there before clicking the chat (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.before.focus();
        focus(diff.leaf);

        diff.after.focus();
        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        expect(highlightedText(diff.after)).toBe("After");
        expect(highlightedText(diff.before)).toBeNull();
      });

      it("highlights the diff pane that was focused when the plugin loaded (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        diff.after.focus();
        controller.initialize();

        focus(leafOfType(CHAT_VIEWTYPE));

        expect(highlightedText(diff.after)).toBe("After");
      });

      it("removes the diff pane highlight when focus moves from the chat to a view that is not a chat (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.after.focus();
        focus(diff.leaf);
        focus(leafOfType(CHAT_VIEWTYPE));

        focus(leafOfType("file-explorer"));

        expect(highlightedText(diff.after)).toBeNull();
      });

      it("does not highlight a reply editor when focus moves between chat views (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const chat = openChatLeaf(CHAT_AGENT_VIEWTYPE);
        const chatEditor = openChatEditor(chat.containerEl);
        controller.initialize();
        chatEditor.focus();

        focus(chat.leaf);
        focus(leafOfType(CHAT_VIEWTYPE));

        expect(highlightedText(chatEditor)).toBeNull();
      });

      it("keeps the note's selected text highlighted when focus moves from the note to the chat view", () => {
        const note = openNote(BETA);
        focus(note.leaf);

        focus(leafOfType(CHAT_VIEWTYPE));

        expect(highlightedText(note.editor)).toBe("beta");
      });

      it("keeps the note's selected text highlighted when focus moves from the note to the agent chat view (https://github.com/Brevilabs/obsidian-copilot-private/issues/981)", () => {
        const note = openNote(BETA);
        focus(note.leaf);

        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        expect(highlightedText(note.editor)).toBe("beta");
      });

      it("highlights the note that was already active when the plugin loaded", () => {
        const note = openNote(BETA);
        activeNote = note.leaf.view as MarkdownView;
        controller.initialize();

        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        expect(highlightedText(note.editor)).toBe("beta");
      });

      it("leaves the note unhighlighted when it has no selected text", () => {
        const note = openNote();
        focus(note.leaf);

        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        expect(highlightedText(note.editor)).toBeNull();
      });

      it("keeps the highlight when focus moves from one chat view to the other", () => {
        const note = openNote(BETA);
        focus(note.leaf);
        focus(leafOfType(CHAT_VIEWTYPE));

        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        expect(highlightedText(note.editor)).toBe("beta");
      });

      it("removes the highlight when focus moves from the chat to a view that is not a chat", () => {
        const note = openNote(BETA);
        focus(note.leaf);
        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        focus(leafOfType("file-explorer"));

        expect(highlightedText(note.editor)).toBeNull();
      });

      it("keeps the popout diff pane's selected text highlighted when focus moves to the chat (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openPopoutDiffPanes();
        controller.initialize();
        focusIn(diff.after);

        focus(leafOfType(CHAT_VIEWTYPE));

        expect(highlightedText(diff.after)).toBe("After");
        expect(highlightedText(diff.before)).toBeNull();
      });

      it("tracks a popout window opened after the plugin loaded (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        controller.initialize();
        const diff = openPopoutDiffPanes();
        windowOpenHandler?.({ doc: diff.doc });
        focusIn(diff.before);

        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        expect(highlightedText(diff.before)).toBe("Before");
      });
    });

    describe("persistFromPointerDown()", () => {
      it("highlights the focused diff pane when the chat input is pressed (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.before.focus();

        controller.persistFromPointerDown();

        expect(highlightedText(diff.before)).toBe("Before");
      });

      it("prefers the focused diff pane over the active note when the chat input is pressed (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        const note = openNote(BETA);
        controller.initialize();
        activeNote = note.leaf.view as MarkdownView;
        diff.before.focus();

        controller.persistFromPointerDown();

        expect(highlightedText(diff.before)).toBe("Before");
        expect(highlightedText(note.editor)).toBeNull();
      });

      it("highlights the active note's selected text", () => {
        const note = openNote(BETA);
        activeNote = note.leaf.view as MarkdownView;

        controller.persistFromPointerDown();

        expect(highlightedText(note.editor)).toBe("beta");
      });

      it("leaves a note that is no longer active unhighlighted", () => {
        const note = openNote(BETA);
        focus(note.leaf);
        activeNote = null;

        controller.persistFromPointerDown();

        expect(highlightedText(note.editor)).toBeNull();
      });

      it("highlights the popout diff pane when the chat input in another window is pressed (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openPopoutDiffPanes();
        controller.initialize();
        focusIn(diff.before);

        controller.persistFromPointerDown();

        expect(highlightedText(diff.before)).toBe("Before");
        expect(highlightedText(diff.after)).toBeNull();
      });
    });

    describe("clearIfNoNoteContexts()", () => {
      it("keeps the diff pane highlight while the diff excerpt is attached to the chat (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.after.focus();
        focus(diff.leaf);
        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        controller.clearIfNoNoteContexts([DIFF_SELECTION_CONTEXT]);

        expect(highlightedText(diff.after)).toBe("After");
      });

      it("removes the diff pane highlight when the last diff excerpt is dismissed (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.after.focus();
        focus(diff.leaf);
        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        controller.clearIfNoNoteContexts([]);

        expect(highlightedText(diff.after)).toBeNull();
      });

      it("keeps the highlight while a note selection is attached to the chat", () => {
        const note = openNote(BETA);
        focus(note.leaf);
        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        controller.clearIfNoNoteContexts([NOTE_SELECTION_CONTEXT]);

        expect(highlightedText(note.editor)).toBe("beta");
      });

      it("removes the highlight when no note selection is attached to the chat", () => {
        const note = openNote(BETA);
        focus(note.leaf);
        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        controller.clearIfNoNoteContexts([]);

        expect(highlightedText(note.editor)).toBeNull();
      });
    });

    describe("cleanup()", () => {
      it("removes the diff pane highlight without errors (https://github.com/Hu-LiHua/obsidian-copilot/issues/19)", () => {
        const diff = openDiffPanes();
        controller.initialize();
        diff.after.focus();
        focus(diff.leaf);
        focus(leafOfType(CHAT_VIEWTYPE));

        expect(() => controller.cleanup()).not.toThrow();

        expect(highlightedText(diff.after)).toBeNull();
      });

      it("removes the highlight", () => {
        const note = openNote(BETA);
        focus(note.leaf);
        focus(leafOfType(CHAT_AGENT_VIEWTYPE));

        controller.cleanup();

        expect(highlightedText(note.editor)).toBeNull();
      });
    });
  });

  describe("hideChatSelectionHighlight()", () => {
    it("removes the highlight from the given editor", () => {
      const note = openNote(BETA);
      focus(note.leaf);
      focus(leafOfType(CHAT_AGENT_VIEWTYPE));

      hideChatSelectionHighlight(note.editor);

      expect(highlightedText(note.editor)).toBeNull();
    });
  });
});

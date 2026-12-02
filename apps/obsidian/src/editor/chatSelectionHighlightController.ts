import { EditorView } from "@codemirror/view";
import { MarkdownView, type Editor, type WorkspaceLeaf } from "obsidian";

import type CopilotPlugin from "@/main";
import { CHAT_AGENT_VIEWTYPE, CHAT_VIEWTYPE } from "@/constants";
import type { SelectedTextContext } from "@/types/message";
import { logError, logWarn } from "@/logger";
import {
  createPersistentHighlight,
  type PersistentHighlightRange,
} from "@/editor/persistentHighlight";
import { editorViewOf } from "@/selection/editorView";

const chatHighlight = createPersistentHighlight("copilot-chat-selection-highlight");
const CHAT_VIEW_TYPES = [CHAT_VIEWTYPE, CHAT_AGENT_VIEWTYPE] as const;

export function hideChatSelectionHighlight(view: EditorView): void {
  try {
    const effects = chatHighlight.buildEffects(view, null);
    if (effects.length > 0) {
      view.dispatch({ effects });
    }
  } catch (error) {
    logWarn("Could not hide the chat selection highlight", error);
  }
}

interface Snapshot {
  view: EditorView;
  from: number;
  to: number;
}

interface EditorHostView {
  editor?: Editor;
  containerEl?: HTMLElement;
}

export interface ChatSelectionHighlightControllerOptions {
  closeQuickAskOnChatFocus?: boolean;
}

export class ChatSelectionHighlightController {
  private readonly plugin: CopilotPlugin;
  private readonly closeQuickAskOnChatFocus: boolean;

  private lastFocusedEditor: EditorView | null = null;
  private lastActiveLeafHadEditor = false;
  private snapshot: Snapshot | null = null;
  private readonly focusDocuments = new Set<Document>();

  private readonly handleFocusIn = (event: FocusEvent): void => {
    const editor = this.editorIn(event.target);
    if (editor) {
      this.rememberFocusedEditor(editor);
    }
  };

  constructor(plugin: CopilotPlugin, options?: ChatSelectionHighlightControllerOptions) {
    this.plugin = plugin;
    this.closeQuickAskOnChatFocus = options?.closeQuickAskOnChatFocus ?? false;
  }

  initialize(): void {
    this.listenForEditorFocus();
    const markdownView = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
    const editor =
      this.editorIn(activeDocument.activeElement) ?? editorViewOf(markdownView?.editor);
    if (editor) {
      this.rememberFocusedEditor(editor);
    }
  }

  cleanup(): void {
    this.clear();
    for (const doc of this.focusDocuments) {
      doc.removeEventListener("focusin", this.handleFocusIn);
    }
    this.focusDocuments.clear();
    this.lastFocusedEditor = null;
    this.lastActiveLeafHadEditor = false;
  }

  handleActiveLeafChange(leaf: WorkspaceLeaf | null): void {
    const prevHadEditor = this.lastActiveLeafHadEditor;
    const nextType = leaf?.getViewState().type ?? null;
    const nextIsChat = nextType === CHAT_VIEWTYPE || nextType === CHAT_AGENT_VIEWTYPE;
    const nextEditor = nextIsChat ? null : this.editorOfLeaf(leaf);

    this.lastActiveLeafHadEditor = nextEditor !== null;
    if (nextEditor) {
      this.lastFocusedEditor = nextEditor;
    }

    if (this.snapshot && !nextIsChat) {
      this.clear();
    }

    if (nextIsChat && prevHadEditor) {
      if (this.closeQuickAskOnChatFocus) {
        this.plugin.quickAskController?.close(false);
      }

      this.persist(this.lastFocusedEditor);
    }
  }

  persistFromPointerDown(): void {
    // A pointerdown in the chat fires before the chat takes the focus, so the originating editor still holds it;
    // preferring that editor keeps a diff pane distinct from the stale active note its leaf reports.
    // https://github.com/Hu-LiHua/obsidian-copilot/issues/19
    const editor = this.focusedEditor() ?? this.activeMarkdownEditor();
    if (!editor || this.isChatEditor(editor)) {
      return;
    }

    this.persist(editor);
  }

  clearIfNoNoteContexts(nextContexts: ReadonlyArray<SelectedTextContext>): void {
    if (!nextContexts.some((ctx) => ctx.sourceType === "note")) {
      this.clear();
    }
  }

  // A rendered diff pane lives in a leaf that is not a MarkdownView, so its editor is only reachable through the
  // focus it holds or the focus it last held before the chat took over. https://github.com/Hu-LiHua/obsidian-copilot/issues/19
  private editorOfLeaf(leaf: WorkspaceLeaf | null): EditorView | null {
    const view = leaf?.view as EditorHostView | undefined;
    if (view instanceof MarkdownView) {
      return editorViewOf(view.editor);
    }

    const containerEl = view?.containerEl;
    const active = containerEl?.doc.activeElement;
    return containerEl && active && containerEl.contains(active) ? this.editorIn(active) : null;
  }

  private editorIn(target: EventTarget | null): EditorView | null {
    const element = target as HTMLElement | null;
    const editorEl = element?.closest?.(".cm-editor");
    return editorEl ? EditorView.findFromDOM(editorEl as HTMLElement) : null;
  }

  private activeMarkdownEditor(): EditorView | null {
    return editorViewOf(this.plugin.app.workspace.getActiveViewOfType(MarkdownView)?.editor);
  }

  private focusedEditor(): EditorView | null {
    const focused = this.editorIn(activeDocument.activeElement);
    if (focused) return focused;

    const lastFocused = this.lastFocusedEditor;
    return lastFocused && lastFocused.dom.doc !== activeDocument ? lastFocused : null;
  }

  private rememberFocusedEditor(view: EditorView): void {
    // A reply's Live Preview is also a CodeMirror editor, but a selection made there is not a note selection.
    // https://github.com/Hu-LiHua/obsidian-copilot/issues/19
    if (this.isChatEditor(view)) return;

    this.lastFocusedEditor = view;
    this.lastActiveLeafHadEditor = true;
  }

  private isChatEditor(view: EditorView): boolean {
    for (const type of CHAT_VIEW_TYPES) {
      for (const leaf of this.plugin.app.workspace.getLeavesOfType(type)) {
        if ((leaf.view as EditorHostView | undefined)?.containerEl?.contains(view.dom)) {
          return true;
        }
      }
    }
    return false;
  }

  private listenForEditorFocus(): void {
    this.trackFocusDocument(activeDocument);
    this.plugin.app.workspace.iterateAllLeaves((leaf) => {
      const containerEl = (leaf.view as EditorHostView | undefined)?.containerEl;
      if (containerEl) {
        this.trackFocusDocument(containerEl.doc);
      }
    });
    this.plugin.registerEvent(
      this.plugin.app.workspace.on("window-open", (win) => this.trackFocusDocument(win.doc))
    );
  }

  private trackFocusDocument(doc: Document): void {
    if (this.focusDocuments.has(doc)) return;
    this.focusDocuments.add(doc);
    doc.addEventListener("focusin", this.handleFocusIn);
  }

  private persist(cm: EditorView | null): void {
    if (!cm) return;

    const sel = cm.state.selection.main;
    if (sel.from === sel.to) return;

    const from = sel.from;
    const to = sel.to;

    const current = this.getHighlightRange(cm);
    if (
      this.snapshot?.view === cm &&
      this.snapshot.from === from &&
      this.snapshot.to === to &&
      current?.from === from &&
      current?.to === to
    ) {
      return;
    }

    if (this.snapshot && this.snapshot.view !== cm) {
      this.hideHighlight(this.snapshot.view);
      this.snapshot = null;
    }

    const success = this.showHighlight(cm, from, to);
    if (success) {
      this.snapshot = { view: cm, from, to };
    }
  }

  private clear(): void {
    if (!this.snapshot) return;

    this.hideHighlight(this.snapshot.view);
    this.snapshot = null;
  }

  private showHighlight(view: EditorView, from: number, to: number): boolean {
    try {
      const effects = chatHighlight.buildEffects(view, { from, to });
      if (effects.length === 0) {
        return false;
      }
      view.dispatch({ effects });
      return true;
    } catch (error) {
      logError("ChatSelectionHighlight show failed:", error);
      return false;
    }
  }

  private hideHighlight(view: EditorView): void {
    try {
      const effects = chatHighlight.buildEffects(view, null);
      if (effects.length > 0) {
        view.dispatch({ effects });
      }
    } catch (error) {
      logWarn("ChatSelectionHighlight hide failed (view may be destroyed):", error);
    }
  }

  private getHighlightRange(view: EditorView): PersistentHighlightRange | null {
    return chatHighlight.getRange(view);
  }
}

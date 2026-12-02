import { lookupDiffCarrier, noteTitleFromPath, type DiffCarrierLocation } from "@/lib/diffCarrier";
import {
  diffSelectionLocation,
  reportSelection,
  selectionKeyFor,
  type SelectionReport,
} from "@/selection/selectionStore";
import { EditorView } from "@codemirror/view";
import {
  editorInfoField,
  MarkdownView,
  type App,
  type MarkdownFileInfo,
  type Plugin,
} from "obsidian";
import { v4 as uuidv4 } from "uuid";

export function editorSelectionReport(
  { editor, file }: Pick<MarkdownFileInfo, "editor" | "file">,
  carrier?: DiffCarrierLocation
): SelectionReport | null {
  const range = editor?.listSelections()[0];
  if (!editor || !range || (!file && !carrier)) return null;

  const notePath = carrier?.notePath ?? file!.path;
  const location = carrier ? diffSelectionLocation(notePath, carrier.revision) : notePath;
  const content = editor.getSelection();
  if (!content.trim()) return { location, context: null };

  const [startLine, endLine] = [range.anchor.line + 1, range.head.line + 1].sort((a, b) => a - b);
  return {
    location,
    key: selectionKeyFor(location, range.anchor, range.head),
    context: {
      id: uuidv4(),
      content,
      sourceType: "note",
      noteTitle: carrier ? noteTitleFromPath(notePath) : file!.basename,
      notePath,
      startLine,
      endLine,
      ...(carrier?.revision ? { diffRevision: carrier.revision } : {}),
    },
  };
}

// Commands resolve their selection from the editor the user last focused instead of the workspace's active
// file, because a Rendered Diff View pane keeps its own CodeMirror view and reports a null or carrier file.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/18
export function focusedEditorView(doc: Document): EditorView | null {
  const active = doc.activeElement;
  const editorDom = active?.instanceOf(Element) ? active.closest(".cm-editor") : null;
  if (!editorDom) return null;
  try {
    return EditorView.findFromDOM(editorDom as HTMLElement);
  } catch {
    return null;
  }
}

export function focusedEditorInfo(doc: Document): MarkdownFileInfo | null {
  return focusedEditorView(doc)?.state.field(editorInfoField, false) ?? null;
}

export function readingSelectionReport(app: App, doc: Document): SelectionReport | null {
  const selection = doc.getSelection();
  const anchor = selection?.anchorNode;
  const focus = selection?.focusNode;
  const view = app.workspace.getActiveViewOfType(MarkdownView);
  const file = view?.file;
  if (!anchor || !focus || !file || view.getMode() !== "preview") return null;

  // Only rendered text inside the note is a note selection; a later chat
  // selection leaves the pending one attached. https://github.com/Brevilabs/obsidian-copilot-private/issues/597
  const readingEl = view.previewMode.containerEl;
  if (!readingEl.contains(anchor) || !readingEl.contains(focus)) return null;

  // Reading view inside a rendered diff pane is out of scope, so its carrier text stays out of chat.
  // https://github.com/Hu-LiHua/obsidian-copilot/issues/17
  if (lookupDiffCarrier(app, file.path).type !== "note") return null;

  const content = selection.toString();
  if (!content.trim()) return { location: file.path, context: null };

  // Rendered Markdown does not expose reliable source line numbers for every selection.
  // https://github.com/Brevilabs/obsidian-copilot-private/issues/597
  return {
    location: file.path,
    key: `preview:${file.path}:${content}`,
    context: {
      id: uuidv4(),
      content,
      sourceType: "note",
      noteTitle: file.basename,
      notePath: file.path,
      startLine: 0,
      endLine: 0,
    },
  };
}

export type InputSelectionSource = (app: App) => (() => SelectionReport) | null;

export function watchSelections(
  plugin: Plugin,
  inputSources: readonly InputSelectionSource[] = []
): void {
  let timer: number | undefined;
  const schedule = (read: () => SelectionReport | null) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const report = read();
      if (report) reportSelection(report);
    }, 500);
  };
  plugin.register(() => window.clearTimeout(timer));

  plugin.registerEditorExtension(
    EditorView.updateListener.of((update) => {
      if (!update.selectionSet || !update.view.hasFocus) return;

      // The originating editor identifies its note even in a popout, where
      // the active leaf may differ. https://github.com/Brevilabs/obsidian-copilot-private/issues/597
      const info = update.state.field(editorInfoField, false);
      if (!info) return;

      // A rendered diff pane reads as its carrier file, so its excerpt is built from the real note and the
      // revision obsidian-git reports; a carrier the host cannot resolve stays ignored as before.
      // https://github.com/Hu-LiHua/obsidian-copilot/issues/17
      schedule(() => {
        if (!info.file) return null;
        const lookup = lookupDiffCarrier(plugin.app, info.file.path);
        if (lookup.type === "unresolvedCarrier") return null;
        return editorSelectionReport(info, lookup.type === "carrier" ? lookup.location : undefined);
      });
    })
  );

  const readInputSources = () => {
    for (const source of inputSources) {
      const read = source(plugin.app);
      if (read) schedule(read);
    }
  };
  const watchDocument = (doc: Document) => {
    plugin.registerDomEvent(doc, "selectionchange", () => {
      const report = readingSelectionReport(plugin.app, doc);
      if (report) schedule(() => report);
    });
    // Canvas views such as Excalidraw select without a DOM selection, so they are read after each click or key.
    // https://github.com/Brevilabs/obsidian-copilot-private/issues/794
    plugin.registerDomEvent(doc, "pointerup", readInputSources);
    plugin.registerDomEvent(doc, "keyup", readInputSources);
  };
  watchDocument(activeDocument);
  plugin.registerEvent(plugin.app.workspace.on("window-open", (win) => watchDocument(win.doc)));
}

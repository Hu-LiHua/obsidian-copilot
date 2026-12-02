import { Notice, editorInfoField, type App, type Editor, type TFile } from "obsidian";
import type { EditorView } from "@codemirror/view";
import { lookupDiffCarrier, type DiffCarrierLocation } from "@/lib/diffCarrier";
import { editorSelectionReport } from "@/selection/selectionWatcher";
import {
  MAX_PINNED_SELECTIONS,
  pinSelection,
  type KeyedSelection,
} from "@/selection/selectionStore";

export interface ChatContextHost {
  app: App;
  activateChatViewForContext(): Promise<void>;
}

export interface EditorSelectionTarget {
  editor: Editor;
  file: TFile;
  carrier?: DiffCarrierLocation;
}

// A diff pane edits a temporary carrier file, so the note behind its selection is the one obsidian-git
// resolves, not the carrier path. Reading the file from the editor's own view keeps this working when the
// workspace's active file is null or the carrier itself. An older host that cannot resolve the carrier
// reports no target, so its temporary path never becomes a note excerpt.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/18
export function resolveEditorSelectionTarget(
  app: App,
  editor: Editor,
  file?: TFile | null
): EditorSelectionTarget | null {
  const info = (editor as { cm?: EditorView }).cm?.state.field(editorInfoField, false);
  const targetFile = file ?? info?.file ?? null;
  if (!targetFile) return null;

  const lookup = lookupDiffCarrier(app, targetFile.path);
  if (lookup.type === "unresolvedCarrier") return null;
  return {
    editor,
    file: targetFile,
    ...(lookup.type === "carrier" ? { carrier: lookup.location } : {}),
  };
}

export function buildResolvedEditorSelectionReport(
  app: App,
  editor: Editor,
  file?: TFile | null
): KeyedSelection | null {
  const target = resolveEditorSelectionTarget(app, editor, file);
  if (!target) return null;
  const report = editorSelectionReport(
    { editor: target.editor, file: target.file },
    target.carrier
  );
  return report?.context ? report : null;
}

export function tryPinSelection(selection: KeyedSelection): boolean {
  if (pinSelection(selection)) return true;
  new Notice(
    `You can attach up to ${MAX_PINNED_SELECTIONS} selections. Remove one to add another.`
  );
  return false;
}

// An explicitly added selection joins the ones already attached instead of replacing them, so a message can
// point at several passages of one note.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/1
export async function addSelectionToChatContext(
  plugin: ChatContextHost,
  selection: KeyedSelection
): Promise<void> {
  if (!tryPinSelection(selection)) return;
  await plugin.activateChatViewForContext();
}

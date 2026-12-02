import type { EditorView } from "@codemirror/view";
import type { Editor } from "obsidian";

export function editorViewOf(editor: Editor | null | undefined): EditorView | null {
  return editor?.cm ?? null;
}

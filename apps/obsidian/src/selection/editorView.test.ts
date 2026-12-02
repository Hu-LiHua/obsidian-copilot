import { editorViewOf } from "@/selection/editorView";
import type { EditorView } from "@codemirror/view";
import type { Editor } from "obsidian";

describe("editorView", () => {
  describe("editorViewOf()", () => {
    it("returns the CodeMirror view the editor hosts", () => {
      const view = { id: "view" } as unknown as EditorView;

      expect(editorViewOf({ cm: view } as Editor)).toBe(view);
    });

    it("returns null when the editor has no CodeMirror view", () => {
      expect(editorViewOf({} as Editor)).toBeNull();
    });

    it("returns null without an editor", () => {
      expect(editorViewOf(undefined)).toBeNull();
      expect(editorViewOf(null)).toBeNull();
    });
  });
});

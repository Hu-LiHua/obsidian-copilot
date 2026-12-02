---
status: accepted
---

# Delegate desktop Markdown Response Diffs to Obsidian Git's Rendered Diff View

**Copilot Chat** currently opens a single-column merged diff (`TurnDiffView` / `RenderedDiff`) when inspecting a **Response Diff**, which diverges from native side-by-side Live Preview diffing. We decided to delegate desktop Markdown **Response Diff** display at runtime to `obsidian-git`'s **Rendered Diff View** (`render-diff-view`) by passing `{ before, after }` snapshots, rather than porting `obsidian-git`'s dual-pane CodeMirror and Carrier File machinery into `obsidian-copilot` or keeping the single-column view as primary.

## Considered Options

- **Runtime delegation to `obsidian-git`'s `RenderDiffView` tab (chosen)**: `obsidian-copilot` only supplies `{ turnId, path, before, after }` snapshots, while `obsidian-git` computes the diff and owns the dual-pane display. Minimizes duplicate CodeMirror/Live Preview maintenance across both repositories.
- **Port and decouple `RenderDiffView` into `obsidian-copilot`**: Removes the runtime dependency on `obsidian-git`, but duplicates complex Live Preview hidden-range, spacer-alignment, and scroll-sync logic.
- **Extract a shared cross-repo package**: Avoids runtime plugin coupling and code drift, but adds multi-repo packaging and release coordination overhead.
- **Embed an `obsidian-git` mount API inside Copilot's `TurnDiffView`**: Preserves `TurnDiffHeader`, per-block `Revoke`, and `1 of N` stepping, but requires a wider cross-plugin UI/callback contract for v1.

## Consequences

- **Scope and platform**: Applies only to desktop Markdown **Response Diff**s in **Copilot Chat**; **Quick Chat**'s `ApplyView` stays unchanged, and the workspace is assumed to have `obsidian-git` installed and enabled inside a Git repository.
- **Plain Diff Fallback**: Non-Markdown files (such as `.canvas`, `.json`, or source code) still open Copilot's `TurnDiffView`; if `obsidian-git` is unexpectedly disabled or misses the snapshot API, Copilot shows a `Notice` and falls back to `TurnDiffView`.
- **Pure display in v1**: Opening a Markdown **Response Diff** switches to `obsidian-git`'s `RenderDiffView` tab (`Diff: <name> (Copilot)`), omitting `TurnDiffHeader`, per-block `Revoke`, `Revoke all`, and `1 of N` change stepping in v1 (users can still open the note directly from `FilesChangedCard`).
- **Selection watcher isolation** _(revised in [ADR-0003](0003-rendered-diff-selection-and-annotations.md))_: Copilot's `selectionWatcher` initially ignores selections inside `obsidian-git`'s diff carrier leaves (identified via `obsidian-git` without hardcoding carrier paths) so temporary carrier paths are never attached as **Copilot Chat** context.

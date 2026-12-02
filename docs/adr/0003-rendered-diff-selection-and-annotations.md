---
status: proposed
---

# Resolve Rendered Diff View carriers via cross-plugin metadata for revision-tagged excerpts

[ADR-0002](0002-obsidian-git-rendered-diff-for-response-diffs.md) delegates desktop Markdown **Response Diff** display to `obsidian-git`'s **Rendered Diff View** and suppresses selections inside its temporary Carrier Files via `isDiffCarrier(path)` so temporary paths never leak into **Copilot Chat**. We decided to extend `obsidian-git`'s cross-plugin host interface (and adjust `selection-toolbar` if needed) so `obsidian-copilot` resolves diff Carrier Files back to `{ notePath, revision }` (`before` | `after`) and attaches clean, revision-tagged **Excerpt**s and **Annotation**s across all **Rendered Diff View**s, rather than guessing carrier paths in Copilot alone or emitting `<del>`/`<ins>` markup.

## Considered Options

- **Cross-plugin carrier resolution contract (`obsidian-git` + `selection-toolbar`) with `Before` / `After` clean Markdown (chosen)**: Keeps carrier path layout encapsulated inside `obsidian-git`, covers both Copilot **Response Diff**s and regular Git diffs uniformly, and feeds directly into Copilot's live selection, multi-excerpt pinning, persistent highlight, and inline **Annotation** flows.
- **Copilot-only path or view-state heuristics**: Avoids edits outside `obsidian-copilot`, but reintroduces fragile assumptions about `obsidian-git`'s carrier paths and cannot reliably map deleted files or distinguish `Before` vs `After` across Git and snapshot diffs.
- **Synthetic `<del>`/`<ins>` tagging like `TurnDiffView`**: Necessary in Copilot's single-column merged fallback where old and new text share one DOM, but noisy and redundant in side-by-side **Rendered Diff View** where each pane holds a complete Markdown revision with line numbers.
- **Expose granular Git commit/ref labels (`HEAD`, `Staged`, SHA) in v1**: More descriptive for arbitrary Git comparisons, but adds cross-plugin metadata and UI formatting complexity; v1 standardizes on `Before` / `After` (omitting any prefix when unknown) while keeping the model extensible later.

## Consequences

- **Amends ADR-0002 selection isolation**: Replaces the blanket ignore of diff carrier selections in [ADR-0002](0002-obsidian-git-rendered-diff-for-response-diffs.md#L21) with carrier resolution for Live Preview selections, while continuing to exclude diff carriers from automatic `Current` (Active Note) attachment, Quick Ask / Quick Command edit flows, and Copilot's right-click edit submenu (`editor-menu`).
- **Scope, sides, and view mode**: Applies to **Live Preview** on both `Before` (older) and `After` (newer) panes across all `obsidian-git` **Rendered Diff View**s (Copilot **Response Diff**s and Git diffs), including deleted or newly created notes where the vault path may not currently exist on disk. Reading View inside diff panes is out of scope in v1.
- **Full selection-reference parity**: Supports live auto-selection (with persistent highlight tracking whichever diff editor originated the selection), multi-excerpt pinning (`Add to Copilot` and `Add selection to chat context`, focusing chat), and inline **Annotation** (`Annotate`, preserving focus inside the diff pane for multi-spot review).
- **Revision identity in UI, deduplication, and prompts**: Diff **Excerpt**s carry an optional `before` / `after` **Diff Revision** so deduplication keys isolate `Before`, `After`, and live-note selections at identical line ranges; badges and inline annotation boxes display `Before L<start>-<end>` / `After L<start>-<end>` (omitting the prefix if unknown), and `<excerpt>` blocks pass `revision="before" | "after"` with unmodified Markdown and line numbers from that pane.
- **Persistence unchanged in v1**: Chat note persistence (`AgentChatPersistenceManager` / `SavedExcerptData`) remains unchanged—neither diff snapshot text nor extra revision metadata is persisted to saved chat notes in v1, matching `TurnDiffView` fallback behavior.

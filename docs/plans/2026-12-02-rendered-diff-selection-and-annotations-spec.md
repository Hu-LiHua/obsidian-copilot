---
title: rendered-diff-selection-and-annotations-spec
status: ready-for-agent
created: 2026-12-02
adr: docs/adr/0003-rendered-diff-selection-and-annotations.md
---

# Spec: Selection Excerpts and Annotations in Rendered Diff View

## Problem Statement

When reviewing AI edits via a **Response Diff** on desktop (or inspecting Git changes in `obsidian-git`), Obsidian opens a side-by-side **Rendered Diff View** showing the older revision on the left and the newer revision on the right in **Live Preview**. Because those panes are backed by temporary Carrier Files managed by `obsidian-git`, Copilot currently ignores all selections inside them so temporary paths never leak into chat context. As a result, users can inspect diff formatting cleanly, yet cannot highlight a passage from either side to attach it as an **Excerpt**, collect multiple passages across the diff, or add inline **Annotation**s to send targeted revision instructions back to **Copilot Chat**—forcing manual copy-paste and losing exact revision and line context.

## Solution

Replace Copilot's blanket ignore of diff Carrier Files with a cross-plugin carrier-resolution contract in `obsidian-git` (and `selection-toolbar` adaptation where required) so every **Live Preview** selection in **Rendered Diff View** resolves to its real vault note path and **Diff Revision** (`Before` or `After`). Both **Response Diff** tabs and regular `obsidian-git` **Rendered Diff View** tabs gain full parity with normal note Live Preview selection workflows: automatic live selection with persistent highlight tracking across left and right panes, explicit multi-selection pinning via `Add to Copilot` and the `Add selection to chat context` command, and inline `Annotate` instructions for batch diff review. Quoted text stays clean Markdown with that pane's real line numbers, UI badges and prompts identify `Before` vs `After` without leaking temporary paths, and diff panes remain excluded from automatic `Current` note attachment and in-place note-editing flows.

## User Stories

1. As a Copilot user reviewing a **Response Diff** in **Rendered Diff View**, I want to select text in Live Preview and see it automatically attach as an **Excerpt** badge in the chat input, so that I can ask follow-up questions without copying and pasting.
2. As an Obsidian user inspecting any Git comparison in `obsidian-git`'s **Rendered Diff View**, I want the exact same selection, multi-pinning, and **Annotation** capabilities, so that asking Copilot about Git changes works identically to reviewing AI edits.
3. As a reviewer checking deleted or replaced content, I want to select text from the older (`Before`) pane, so that I can ask why something was removed or instruct Copilot to restore it.
4. As a reviewer checking newly written content, I want to select text from the newer (`After`) pane, so that I can ask for explanations or request further revisions to the new wording.
5. As a reviewer comparing both versions of a passage, I want to attach **Excerpt**s from both `Before` and `After` in the same message—even when both sit on the same line numbers—without one replacing or deduplicating the other.
6. As a reviewer who also opens the live note alongside the diff, I want a selection in the `After` pane and a selection at the same line range in the live note to keep distinct identities when pinned, so that neither silently drops the other.
7. As a reviewer, I want each diff **Excerpt** badge and inline **Annotation** header to show `Before L<start>-<end>` or `After L<start>-<end>` (or `Before L<line>` / `After L<line>` for a single line), so that I can tell at a glance which version each attached chip refers to.
8. As a reviewer, if a diff pane cannot report whether it represents `Before` or `After`, I want the badge to omit any spatial fallback label such as `Left` or `Right` and show only the line range, so that labels stay meaningful and uncluttered.
9. As a reviewer hovering over an attached diff **Excerpt** badge, I want the tooltip to display the full quoted text, real vault note path, and revision-qualified line location—never any internal temporary file path—so that I can verify what will be sent.
10. As a reviewer asking the AI about a diff selection, I want the prompt context sent to the model to contain the clean Markdown source and line numbers from the selected pane along with its explicit `before` or `after` **Diff Revision**, so that the model never confuses an old diff snapshot with the current file on disk and never has to strip synthetic `<del>` or `<ins>` markup.
11. As a reviewer using automatic live selection in **Rendered Diff View**, I want clicking into the chat input box to keep the selected text highlighted inside whichever diff pane (`Before` or `After`) I selected from, so that I keep visual reference while typing.
12. As a reviewer switching between panes in **Rendered Diff View**, I want selecting a new live passage in the opposite pane to move the live badge and persistent highlight to the new pane, while clicking an empty spot in the opposite pane does not erase my existing live selection from the first pane.
13. As a reviewer dismissing a live diff **Excerpt** badge from the chat input (or switching to another tab), I want the persistent highlight inside the diff pane to clear automatically.
14. As a reviewer collecting multiple diff passages for one question, I want to use `Add to Copilot` in Selection Toolbar or the `Add selection to chat context` command on either pane to pin up to 10 **Excerpt**s and move focus to the chat input ready to type.
15. As a reviewer invoking `Add selection to chat context` via command palette or hotkey while focused in a **Rendered Diff View** pane, I want it to work reliably even though the tab hosts side-by-side diff editors rather than a standard single-note view.
16. As a reviewer giving targeted feedback across a diff, I want to click `Annotate` in Selection Toolbar on either `Before` or `After` in **Live Preview**, write an instruction in the inline popover anchored beside the selection, and submit with Enter or `Done` while keeping focus inside the diff pane so I can annotate more spots in one pass.
17. As a reviewer using inline **Annotation**s in **Copilot Chat**, I want to submit my batch of annotated diff **Excerpt**s even when the main chat input box is empty, so that the AI executes every paired instruction directly.
18. As a reviewer revising an **Annotation** before sending, I want clicking `Annotate` again on the same pinned diff range to pre-fill and update that passage's instruction in place, while adding the bare selection keeps any existing instruction intact.
19. As a reviewer working on a file that Copilot deleted or newly created, I want selecting from the `Before` pane of a deleted note or the `After` pane of a created note to work using the original vault path even when no matching live file exists on disk in one state.
20. As a reviewer opening a **Rendered Diff View** tab, I want Copilot never to auto-attach the temporary Carrier File (or auto-attach the whole note) as the `Current` note badge, so that only the passages I explicitly select enter the prompt context.
21. As a reviewer inside a read-only **Rendered Diff View** pane, I want `Quick Ask`, `Trigger quick command`, and Copilot's right-click edit submenu (`editor-menu`) to stay hidden/disabled on diff panes so I never accidentally trigger in-place note edits against a temporary snapshot.
22. As a **Quick Chat** user, I want `Add to Copilot` and automatic live selection from **Rendered Diff View** to carry the same `Before` / `After` metadata cleanly into **Quick Chat** prompts while `Annotate` stays scoped to **Copilot Chat**.
23. As a user reviewing non-Markdown files or using an environment where **Rendered Diff View** is unavailable, I want **Plain Diff Fallback** (`TurnDiffView`) to continue functioning unchanged.

## Implementation Decisions

- **Cross-plugin carrier resolution contract (`obsidian-git` & `selection-toolbar`)**: Extend `obsidian-git`'s public plugin host contract alongside `openSnapshotDiff` and `isDiffCarrier` with a carrier-metadata lookup that maps any diff carrier path (and/or active diff editor reference) to the real vault note path and **Diff Revision** (`"before" | "after"`, or omitted when unavailable). Keep Copilot free of hardcoded carrier path conventions and free of direct edits to `obsidian-git` internals. Ensure `selection-toolbar` enables its `"editor"` selection surface and supplies the CodeMirror `EditorView` and offset range inside **Rendered Diff View** **Live Preview** editors.
- **Unified v1 revision vocabulary (`Before` / `After`)**: Standardize v1 across both **Response Diff** and regular Git **Rendered Diff View**s on two **Diff Revision** values: `"before"` (left/older revision) and `"after"` (right/newer revision). Omit revision labels and attributes when a carrier cannot resolve a revision rather than emitting `Left` or `Right`.
- **Excerpt data model & deduplication**: Add an optional `diffRevision?: "before" | "after"` field to the note **Excerpt** type (`NoteSelectedTextContext`). Keep `notePath`, `noteTitle` (derived from `notePath` even if the vault note was deleted), `startLine`, `endLine`, and clean Markdown `content`. Isolate diff selection `location` and deduplication `key` values by revision (e.g., keying `diff:<revision>:<path>:<range>` separately from live-note `<path>:<range>`) so `Before`, `After`, and live-note passages at identical coordinates never collide, and empty clicks in one diff pane never clear a live selection from the opposite pane.
- **Selection watcher, toolbar, commands, and context menu**:
  - Selection watcher: Instead of dropping every carrier unconditionally, resolve carriers via `obsidian-git` and report a `SelectionReport` for **Live Preview** (`EditorView`) selections mapped to the real note path and `diffRevision`.
  - Selection toolbar integration: When resolving the target of `"editor"` actions (`Add to Copilot` and `Annotate`), pass carrier paths through the same `obsidian-git` resolver so `notePath`, `noteTitle`, `key`, `diffRevision`, and the `AnnotationPanel` location chip (`Before L...` / `After L...`) resolve without requiring a live `TFile` on disk for deleted notes. Preserve normal **Copilot Chat** gating for `Annotate` and normal focus behavior (`Add to Copilot` focuses chat; `Annotate` keeps focus in the diff editor).
  - Command palette & right-click menu: Generalize the `Add selection to chat context` command so it checks the currently focused CodeMirror `EditorView` when Obsidian's active file/editor lookup is null or points to a carrier, resolving any carrier via `obsidian-git`. Keep `Quick Ask`, `Trigger quick command`, and Copilot's `editor-menu` submenu disabled/suppressed whenever the active editor is a diff carrier.
- **Persistent highlight across dual-pane editors**: Generalize the chat selection highlight controller beyond `MarkdownView`-only lookups so it tracks the most recently focused non-chat CodeMirror `EditorView` (including either pane of a **Rendered Diff View** tab) and dispatches/clears the persistent highlight mark in that editor when focus moves to and from chat or when note **Excerpt**s are cleared.
- **Active note (`Current`) isolation**: Filter diff carrier paths out of active-file tracking so focusing a **Rendered Diff View** tab never attaches a temporary Carrier File as the `Current` note badge.
- **UI badge formatting & prompt serialization**:
  - Extend the excerpt location formatter to accept optional `diffRevision` and format `"Before L12-15"` / `"After L12-15"` (or `"Before"` / `"After"` when line numbers are absent, and bare `"L12-15"` when `diffRevision` is absent). Both **Excerpt** badges and the inline `AnnotationPanel` header share this formatter; badges remain hover-preview only.
  - Include `revision="before"` or `revision="after"` on `<excerpt>` elements in **Copilot Chat** prompt envelopes, on `<selected_text>` blocks in **Quick Chat** context processing, and in reconstructed conversation-history context lines, clarifying to the model that revision-tagged **Excerpt**s come from that diff snapshot rather than necessarily matching the current disk file.
- **Persistence left unchanged in v1**: Do not extend `SavedExcerptData` or persist snapshot `content` / `diffRevision` in saved chat notes in v1; saved chats continue storing `{ path, startLine, endLine, instruction }` uniformly as in `TurnDiffView`.
- **Documentation & nomenclature**: Update the domain glossary, user-facing nomenclature table, ADR records (`ADR-0002` cross-reference and `ADR-0003`), and the chat-input / turn-diff feature maps to reflect **Rendered Diff View** selection support.

## Testing Decisions

- **Testing philosophy**: Test observable behavior (attached **Excerpt** metadata, UI badge text and tooltips, persistent DOM highlights, prompt block output, focus/suppression gates) through public component and module boundaries rather than asserting internal private calls. Follow executable-specification test structure with red-green verification.
- **Primary seam — Existing Obsidian Plugin Registry & Real CodeMirror `EditorView` Host Boundary**: Reuse the existing `app.plugins.getPlugin("obsidian-git")` and `app.plugins.plugins["selection-toolbar"]` host mocks combined with real CodeMirror 6 `EditorState`/`EditorView` instances carrying Obsidian's `editorInfoField`:
  - **Selection watcher**: Drive two live CodeMirror carrier editors (`Before` and `After`) alongside a live note editor to verify real-note path mapping, `diffRevision` attachment, clean Markdown extraction with accurate line numbers, deleted-note path resolution, cross-pane selection replacement vs opposite-pane empty-click preservation, and graceful fallback (ignore carrier) when `obsidian-git` lacks the new lookup method.
  - **Selection toolbar & commands & context menu**: Drive `Add to Copilot`, `Annotate`, `Add selection to chat context`, `Quick Ask`, `Trigger quick command`, and `editor-menu` over carrier `EditorView`s to verify `Before`/`After` pinning, distinct keys across `Before`/`After`/live note, inline `AnnotationPanel` location label and focus retention, `Add to Copilot` chat activation, and suppression of edit commands/submenus on diff carriers.
  - **Persistent highlight controller & active-note filter**: Drive leaf/focus transitions between dual-pane diff `EditorView`s inside a non-`MarkdownView` host and chat leaves to verify persistent highlight retention, migration, and clearance on badge dismissal, plus verifying carrier files never attach as the `Current` note badge.
- **Secondary boundary — UI & Prompt Contract Verification**:
  - Verify `ContextSelectedTextBadge` and `AnnotationPanel` render `Before L...` / `After L...` labels, omit prefixes when `diffRevision` is absent, and show real paths in tooltips.
  - Verify **Copilot Chat** prompt envelopes, **Quick Chat** context serialization, and conversation history rendering emit `revision="before" | "after"` with unmodified Markdown and leave persistence serialization unchanged.
- **Component Gallery & Live Vault E2E**: Add Component Gallery stories for `Before` / `After` selection badges and `AnnotationPanel` revision chips; verify live cross-plugin behavior across `obsidian-git`, `selection-toolbar`, and `obsidian-copilot` in a real desktop vault for both **Response Diff** and Git **Rendered Diff View** tabs.
- **Prior art in codebase**: Mirrors the existing real-CodeMirror `EditorView` + fake-plugin-registry Jest patterns in the selection watcher, selection toolbar integration, selection highlight controller, and prompt envelope test suites.

## Out of Scope

- Supporting selections inside **Reading View** mode of **Rendered Diff View** panes.
- Displaying granular Git revision labels (`HEAD`, `Staged`, commit hashes, branch names) in v1 (deferred; `Before` / `After` only).
- Persisting diff snapshot `content` or `diffRevision` metadata into saved chat note history (`AgentChatPersistenceManager` / `SavedExcerptData` remains unchanged in v1).
- Changing **Plain Diff Fallback** (`TurnDiffView` / `markedSelectionText`) behavior or adding `Annotate` to `TurnDiffView`.
- Adding click-to-jump navigation from **Excerpt** badges back into **Rendered Diff View** panes.
- Supporting `Quick Ask`, `Trigger quick command`, or in-place editing inside **Rendered Diff View**.
- Changing `obsidian-git`'s inline diff styling, scroll sync, or adding `Revoke` / `1 of N` stepping inside **Rendered Diff View**.

## Further Notes

- Domain terms follow `GLOSSARY.md` (`Copilot Chat`, `Quick Chat`, `Response`, `Live Preview`, `Response Diff`, `Rendered Diff View`, `Plain Diff Fallback`, `Diff Revision`, `Excerpt`, `Annotation`), and all user-facing strings adhere to `internal-docs/NOMENCLATURE.md`.
- Architectural rationale and the amendment to ADR-0002's selection-isolation boundary are documented in `docs/adr/0003-rendered-diff-selection-and-annotations.md`.
- Published as `Hu-LiHua/obsidian-copilot#14` (`https://github.com/Hu-LiHua/obsidian-copilot/issues/14`), with delivery sub-issues `#15` (`obsidian-git` carrier resolver), `#16` (`selection-toolbar` diff Live Preview support), `#17` (live selection excerpts in Copilot, blocked by `#15`), `#18` (`Add to Copilot` / `Annotate` / commands / edit-menu suppression, blocked by `#16` and `#17`), and `#19` (dual-pane persistent highlight, blocked by `#17`).
- Implementation spans three repositories under the cross-plugin contract: `obsidian-git` (carrier metadata resolver API), `selection-toolbar` (diff Live Preview editor surface/context propagation if gated), and `obsidian-copilot` (this spec's primary consumer).

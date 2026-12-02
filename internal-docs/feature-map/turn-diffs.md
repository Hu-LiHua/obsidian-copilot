# Turn diffs

The file changes an agent made in each turn, and Revoke.

## Sub-features

- diff-summary: a turn that changed files lists each file with lines added and removed, and `new` or `deleted`; more than one file shows `Files changed (N)` with the totals.
- diff-open: choose a file whose diff Obsidian Git cannot show — a non-Markdown file, or any file when not on the desktop app — to open its diff in a tab, showing the note with removed text struck through, added text highlighted, and a bar in the margin beside each change.
- diff-open-rendered: on the desktop app, choose a changed Markdown file to open its diff in Obsidian Git, with the old version on the left and the new version on the right in Live Preview.
- diff-open-rendered-unavailable: when Obsidian Git is not available on the desktop app, choosing a changed Markdown file shows a notice and opens the Copilot diff tab instead.
- diff-step: `Previous change` / `Next change` move between changes and show `N of M`, wrapping at the ends; the marks beside the diff show where each change is.
- diff-revoke: `Revoke` on one change undoes just that change in the note.
- diff-revoke-all: `Revoke all` puts the note back as it was before the turn.
- diff-revoke-blocked: Revoke is blocked when that text changed after the turn ("This text changed in the note after the turn."); Revoke all is blocked when anything in the note changed ("This note changed after the turn.").
- diff-open-note: `Open note` opens the changed note itself.
- diff-summary-open-note: choose a file's name in the list to open the note itself, skipping the diff; a deleted file's name is plain text.
- diff-selection: text selected in the Copilot diff tab is added to the [chat input](chat-input.md) as a `Selection` badge; text selected in either pane of a Rendered Diff View tab is added as a `Before L...` or `After L...` badge with the real note's name and lines, and stays highlighted in that pane while the chat has focus. `Add to Copilot`, `Add selection to chat context`, and `Annotate` collect passages from either pane, and a `Before` passage, an `After` passage, and the same lines in the live note stay separate badges or instructions.

## How to get to it

- The list of changed files at the end of a turn in the [agent's reply](replies.md); choose a file's row to open its diff, or its name to open the note.
- In an open diff, the `Go to next change in file diff` and `Go to previous change in file diff` commands step between changes.

## Driving it

- Summary: ask the agent to change two words in a note and create a new note. The reply ends with `Files changed (2)` and the totals, the new note marked `new`, and each file's added and removed lines.
- Open: choose the edited note's row, beside its name. On the desktop app, a Markdown note opens an Obsidian Git tab named `Diff: <file> (Copilot)` with both versions side by side in Live Preview. Any other file, or the phone, opens a Copilot tab named after the file with the note, the old words struck through and the new ones highlighted, and `1 of 2` in the header.
- Without Obsidian Git: disable Obsidian Git, then choose a changed Markdown note's row. "Obsidian Git is not available, so Copilot shows this diff instead." shows and the Copilot diff tab opens.
- Step: choose `Next change`. The header shows `2 of 2`; choose it again and it shows `1 of 2`.
- Revoke: choose `Revoke` on the first change. The note has the old word again, and the diff shows that change as unchanged and `1 of 1`.
- Blocked: edit the remaining changed text in the note. `Revoke` on that change and `Revoke all` stop working and show "This text changed in the note after the turn." and "This note changed after the turn." Undo the edit; both work again.
- Revoke all: choose `Revoke all`. The note is back as it was before the turn and the diff shows `+0 −0`.
- Open note: choose `Open note`. The note itself shows.
- Note from the list: choose the edited note's name in the reply's list. The note itself shows, with no diff tab opened.
- Selection: select a line in the Copilot diff. A `Selection` badge with that text shows in the chat input. Select a line in the old or new pane of the Rendered Diff tab instead: a `Before L...` or `After L...` badge shows, named after the note, and selecting in the other pane moves the badge. Click the chat input: the line stays highlighted in the pane; select in the other pane and the highlight moves there. Choose `Add to Copilot` on a passage in each pane and on the same lines in the note: three badges stay, and the chat opens. With Copilot Chat active, choose `Annotate` on a passage in one pane, type an instruction, and press Enter: the box closes, focus returns to that pane, and the badge carries the instruction; choosing `Annotate` again pre-fills it, while adding the bare passage keeps it. Running `Add selection to chat context` from either pane does the same as `Add to Copilot`.

## Gotchas

- A Markdown diff opened in Obsidian Git has no `Revoke`, `Revoke all`, `Open note`, or `1 of N` controls; choose the note's name in the list to open the note itself.
- A selection from a Rendered Diff pane names the real note and its `Before` or `After` side; the temporary file behind the pane never shows, and clicking empty space in the other pane keeps the attached selection.
- A Rendered Diff pane does not offer `Quick Ask`, `Trigger quick command`, or Copilot's right-click submenu, and `Annotate` is offered only when Copilot Chat is the active destination.
- Revoke changes only the note and the open Copilot diff tab. The list in the reply keeps the turn's original counts, and reopening a file from it shows the turn's changes again, with Revoke blocked because the note no longer matches.
- Copilot diff tabs last only while Copilot keeps running. Restarting Obsidian or reloading Copilot closes them, and a reopened chat no longer lists changed files for its earlier turns.

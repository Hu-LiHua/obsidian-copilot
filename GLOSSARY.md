# Copilot for Obsidian

Shared domain language for Copilot Chat, its reply rendering modes, and the surrounding assistant workspace inside Obsidian.

## Language

### Conversation & Surfaces

**Copilot Chat**:
The primary agent-backed chat workspace where a user works with Copilot or a **Teammate**.
_Avoid_: Agent Mode, Agent Chat (in user-facing copy)

**Quick Chat**:
The legacy single-pane chat experience that operates outside **Copilot Chat**.
_Avoid_: Classic chat

**Teammate**:
A user-configured assistant profile with its own instruction and memory that can participate in **Copilot Chat**.
_Avoid_: Custom agent, agent (when referring specifically to a user-made profile)

**Response**:
Everything an assistant produces between two user messages in **Copilot Chat**, including its text segments, tool activity, and replies from asked **Teammates**.
_Avoid_: Turn, run

### Reply Rendering

**Reply View**:
The display mode for the assistant text segments of a completed **Response** in **Copilot Chat**.
_Avoid_: Render mode, preview mode

**Reading View**:
The default static **Reply View** showing formatted, non-editable Markdown output with full link-badge and query support.
_Avoid_: Static view, HTML view

**Live Preview**:
An interactive **Reply View** in which rendered Markdown widgets unfold into their raw syntax when navigated into.
_Avoid_: Edit view, source mode

**Navigable Read-Only**:
The immutability contract of **Live Preview** in **Copilot Chat**: cursor navigation, widget unfolding, and source copying are permitted while document mutations are disallowed.
_Avoid_: Non-editable, locked view, transient editor

**Reading Fallback**:
Automatic use of **Reading View** when **Live Preview** is unsupported by the active platform, host environment, or Obsidian version.
_Avoid_: Silent failure, plain-text fallback

### Response Diffs

**Response Diff**:
A file comparison opened from a **Response** in **Copilot Chat** showing the before-and-after state of a modified, created, or deleted file.
_Avoid_: Turn diff, file diff

**Rendered Diff View**:
A side-by-side **Live Preview** comparison view showing two Markdown note revisions with synchronized scrolling and inline syntax differences.
_Avoid_: Renderview, render view

**Plain Diff Fallback**:
Automatic use of Copilot's built-in line-by-line diff view when **Rendered Diff View** is unavailable or the changed file is not Markdown.
_Avoid_: Silent failure

**Diff Revision**:
Which of the two compared states in a **Rendered Diff View** an **Excerpt** refers to: the older `Before` revision or the newer `After` revision.
_Avoid_: Left pane, right pane, side

### Selection & Excerpts

**Excerpt**:
A passage selected from a note or a **Diff Revision** in **Rendered Diff View** and attached as context to a chat message, either automatically as the active selection or explicitly pinned for multi-passage reference.
_Avoid_: Snippet, quote, selection context

**Annotation**:
A user-authored instruction bound to a specific **Excerpt** in **Live Preview** so the message carries targeted review or edit intent alongside the quoted passage.
_Avoid_: Comment, inline note

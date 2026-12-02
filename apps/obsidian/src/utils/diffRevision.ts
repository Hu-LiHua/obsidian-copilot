// The version of the note a rendered diff pane shows. `before` is the older side and `after` the newer
// one; the names are not spatial, so a caller never falls back to Left or Right.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/17
export type DiffRevision = "before" | "after";

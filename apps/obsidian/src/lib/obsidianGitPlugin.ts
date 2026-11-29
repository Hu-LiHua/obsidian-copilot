const OBSIDIAN_GIT_PLUGIN_ID = "obsidian-git";

// The plugin registry is how one plugin reaches another one's public interface. Obsidian does not
// document it for plugin-to-plugin use, so every caller has to check that the plugin is enabled and
// that it answers the call it needs.
// https://github.com/Hu-LiHua/obsidian-copilot/issues/10
export function getObsidianGitPlugin(app: unknown): unknown {
  const registry = (app as { plugins?: { getPlugin?(id: string): unknown } | null } | null)
    ?.plugins;
  if (!registry || typeof registry.getPlugin !== "function") return undefined;
  return registry.getPlugin(OBSIDIAN_GIT_PLUGIN_ID) ?? undefined;
}

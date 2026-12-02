import { openSessionsSidebar } from "@/agentMode";
import { registerCommands } from "@/commands";
import { CustomCommandChatModal } from "@/commands/CustomCommandChatModal";
import { COMMAND_ICONS, COMMAND_IDS, COMMAND_NAMES } from "@/constants";
import type CopilotPlugin from "@/main";
import { MiyoRequestError } from "@/miyo/MiyoClient";
import { getSettings } from "@/settings/model";
import { clearSelection, getSelectedTextContexts } from "@/selection/selectionStore";
import { isDesktopRuntime } from "@/utils/desktopRuntime";
import { waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { Notice, TFile, type Command, type Editor } from "obsidian";

const mockRequestMiyoIndexRefresh = jest.fn();

jest.mock("@/agentMode", () => ({ openSessionsSidebar: jest.fn() }));
jest.mock("@/commands/CustomCommandChatModal", () => ({
  CustomCommandChatModal: jest.fn(),
}));
jest.mock("@/utils/desktopRuntime", () => ({
  isDesktopRuntime: jest.fn(() => false),
}));
jest.mock("@/settings/model", () => ({
  ...jest.requireActual<typeof import("@/settings/model")>("@/settings/model"),
  getSettings: jest.fn(),
}));
jest.mock("@/miyo/miyoUtils", () => ({
  getMiyoCustomUrl: jest.fn((settings: { miyoServerUrl?: string }) => settings.miyoServerUrl ?? ""),
}));
jest.mock("@/miyo/miyoIndex", () => ({
  requestMiyoIndexRefresh: async (app: unknown): Promise<void> => {
    await mockRequestMiyoIndexRefresh(app);
  },
}));
jest.mock("@/miyo/MiyoClient", () => {
  class MockMiyoRequestError extends Error {
    public constructor(
      public readonly status: number,
      public readonly detail: string
    ) {
      super(detail);
    }
  }
  return {
    MiyoRequestError: MockMiyoRequestError,
  };
});

function markdownFile(path: string): TFile {
  const TFileConstructor = TFile as unknown as new (path: string) => TFile;
  return new TFileConstructor(path);
}

const ISSUE_18 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/18";

function selectionEditor(text = "Selected words"): Editor {
  return {
    listSelections: () => [{ anchor: { line: 2, ch: 0 }, head: { line: 4, ch: 0 } }],
    getSelection: () => text,
  } as unknown as Editor;
}

function editorViewWith(file: TFile, editor: Editor): EditorView {
  return {
    state: { field: () => ({ editor, file }) },
  } as unknown as EditorView;
}

function obsidianGitResolver(
  carriers: Record<string, { notePath: string; revision?: "before" | "after" }>
) {
  return {
    resolveDiffCarrier: (path: string) => carriers[path] ?? null,
    isDiffCarrier: (path: string) => path in carriers,
  };
}

function commandsPlugin(app: unknown, extra: Record<string, unknown> = {}) {
  const commands: Command[] = [];
  const plugin = {
    addCommand: jest.fn((command: Command) => commands.push(command)),
    app,
    activateChatViewForContext: jest.fn(),
    ...extra,
  } as unknown as CopilotPlugin;
  registerCommands(plugin, jest.fn());
  return { plugin, commands };
}

function fakeWorkspaceApp(options: {
  activeFile?: TFile | null;
  activeEditor?: { editor: Editor; file?: TFile | null } | null;
  activeView?: unknown;
  obsidianGit?: unknown;
}) {
  return {
    workspace: {
      getActiveFile: jest.fn(() => options.activeFile ?? null),
      getActiveViewOfType: jest.fn(() => options.activeView ?? null),
      activeEditor: options.activeEditor ?? null,
    },
    plugins: {
      getPlugin: (id: string) => (id === "obsidian-git" ? (options.obsidianGit ?? null) : null),
    },
  };
}

describe("commands", () => {
  describe("registerCommands()", () => {
    beforeEach(() => {
      jest.clearAllMocks();
      clearSelection();
      document.body.replaceChildren();
      jest.mocked(getSettings).mockReturnValue({
        enableMiyo: false,
        miyoServerUrl: "",
      } as ReturnType<typeof getSettings>);
      mockRequestMiyoIndexRefresh.mockResolvedValue(undefined);
    });

    afterEach(() => {
      jest.restoreAllMocks();
      document.body.replaceChildren();
    });

    it("registers the new Quick Chat command with a name distinct from Agent Chat", () => {
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: { workspace: { getActiveFile: jest.fn(() => null) } },
      } as unknown as CopilotPlugin;

      registerCommands(plugin, jest.fn());

      const command = commands.find(({ id }) => id === COMMAND_IDS.NEW_CHAT);
      expect(command?.name).toBe("New Copilot Quick Chat");
      expect(command?.name).not.toBe(COMMAND_NAMES[COMMAND_IDS.NEW_AGENT_CHAT]);
    });

    it("registers a command that opens the sessions sidebar on desktop only for https://github.com/Brevilabs/obsidian-copilot-private/issues/801", async () => {
      const register = (): { commands: Command[]; plugin: CopilotPlugin } => {
        const commands: Command[] = [];
        const plugin = {
          addCommand: jest.fn((command: Command) => commands.push(command)),
          app: { workspace: { getActiveFile: jest.fn(() => null) } },
        } as unknown as CopilotPlugin;
        registerCommands(plugin, jest.fn());
        return { commands, plugin };
      };
      const find = (commands: Command[]) =>
        commands.find(({ id }) => id === COMMAND_IDS.OPEN_AGENT_SESSIONS_SIDEBAR);

      jest.mocked(isDesktopRuntime).mockReturnValue(false);
      expect(find(register().commands)).toBeUndefined();

      jest.mocked(isDesktopRuntime).mockReturnValue(true);
      const { commands, plugin } = register();
      const command = find(commands);
      expect(command).toMatchObject({
        name: "Open Copilot Navigator",
        icon: COMMAND_ICONS[COMMAND_IDS.OPEN_AGENT_SESSIONS_SIDEBAR],
      });
      await command?.callback?.();
      expect(openSessionsSidebar).toHaveBeenCalledWith(plugin);
    });

    it("lists the Navigator command for every user so one without preview access reaches the upsell dialog for https://github.com/Brevilabs/obsidian-copilot-private/issues/819", () => {
      jest.mocked(isDesktopRuntime).mockReturnValue(true);
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: { workspace: { getActiveFile: jest.fn(() => null) } },
      } as unknown as CopilotPlugin;

      registerCommands(plugin, jest.fn());

      const command = commands.find(({ id }) => id === COMMAND_IDS.OPEN_AGENT_SESSIONS_SIDEBAR);
      expect(command?.callback).toBeDefined();
      expect(command?.checkCallback).toBeUndefined();
    });

    it("registers the OpenArtifacts palette command and publishes the active Markdown file", () => {
      const activeFile = markdownFile("Notes/Active.md");
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: {
          workspace: {
            getActiveFile: jest.fn(() => activeFile),
          },
        },
      } as unknown as CopilotPlugin;
      const publish = jest.fn().mockResolvedValue(undefined);

      registerCommands(plugin, publish);

      const command = commands.find(({ id }) => id === COMMAND_IDS.PUBLISH_FILE_TO_OPENARTIFACTS);
      expect(COMMAND_IDS.PUBLISH_FILE_TO_OPENARTIFACTS).toBe("publish-file-to-symposium");
      expect(command).toMatchObject({
        name: COMMAND_NAMES[COMMAND_IDS.PUBLISH_FILE_TO_OPENARTIFACTS],
        icon: COMMAND_ICONS[COMMAND_IDS.PUBLISH_FILE_TO_OPENARTIFACTS],
      });
      expect(command?.checkCallback?.(true)).toBe(true);
      expect(publish).not.toHaveBeenCalled();

      expect(command?.checkCallback?.(false)).toBe(true);
      expect(publish).toHaveBeenCalledWith(activeFile);
    });

    it.each([
      ["no active file", null],
      ["a non-Markdown active file", markdownFile("Notes/Diagram.canvas")],
    ])("hides the OpenArtifacts palette command for %s", (_case, activeFile) => {
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: {
          workspace: {
            getActiveFile: jest.fn(() => activeFile),
          },
        },
      } as unknown as CopilotPlugin;
      const publish = jest.fn().mockResolvedValue(undefined);

      registerCommands(plugin, publish);

      const command = commands.find(({ id }) => id === COMMAND_IDS.PUBLISH_FILE_TO_OPENARTIFACTS);
      expect(command?.checkCallback?.(true)).toBe(false);
      expect(command?.checkCallback?.(false)).toBe(false);
      expect(publish).not.toHaveBeenCalled();
    });

    it("registers no index command when Miyo is disabled (https://github.com/Brevilabs/obsidian-copilot-private/issues/282)", () => {
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: { workspace: { getActiveFile: jest.fn(() => null) } },
      } as unknown as CopilotPlugin;

      registerCommands(plugin, jest.fn());

      expect(commands.filter(({ id }) => id.includes("index"))).toEqual([]);
    });

    it("registers exactly one Miyo refresh command and starts a folder scan (https://github.com/Brevilabs/obsidian-copilot-private/issues/282)", async () => {
      jest.mocked(getSettings).mockReturnValue({
        enableMiyo: true,
        miyoServerUrl: "http://miyo.local",
        plusLicenseKey: "license",
      } as ReturnType<typeof getSettings>);
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: { workspace: { getActiveFile: jest.fn(() => null) } },
      } as unknown as CopilotPlugin;

      registerCommands(plugin, jest.fn());
      const indexCommands = commands.filter(({ id }) => id.includes("index"));
      expect(indexCommands).toHaveLength(1);
      expect(indexCommands[0]).toMatchObject({
        id: COMMAND_IDS.REFRESH_MIYO_INDEX,
        name: "Refresh Miyo index",
        icon: "refresh-cw",
      });
      expect(COMMAND_IDS.REFRESH_MIYO_INDEX).toBe("index-vault-to-copilot-index");

      indexCommands[0].callback?.();

      await waitFor(() => expect(mockRequestMiyoIndexRefresh).toHaveBeenCalledWith(plugin.app));
      expect(Notice).toHaveBeenCalledWith(
        "Miyo vault scan started. Open Miyo to check indexing progress."
      );
    });

    it("requires a remote Miyo connection before refreshing on mobile (https://github.com/Brevilabs/obsidian-copilot-private/issues/282)", async () => {
      jest.mocked(getSettings).mockReturnValue({
        enableMiyo: true,
        miyoServerUrl: "",
      } as ReturnType<typeof getSettings>);
      jest.mocked(isDesktopRuntime).mockReturnValue(false);
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: { workspace: { getActiveFile: jest.fn(() => null) } },
      } as unknown as CopilotPlugin;

      registerCommands(plugin, jest.fn());
      commands.find(({ id }) => id === COMMAND_IDS.REFRESH_MIYO_INDEX)?.callback?.();

      await waitFor(() =>
        expect(Notice).toHaveBeenCalledWith("A remote Miyo connection is required on mobile.")
      );
      expect(mockRequestMiyoIndexRefresh).not.toHaveBeenCalled();
    });

    it("refuses to scan after Miyo is disconnected while the palette entry survives (https://github.com/logancyang/obsidian-copilot/pull/3091#discussion_r3926747283)", async () => {
      jest.mocked(getSettings).mockReturnValue({
        enableMiyo: true,
        miyoServerUrl: "http://miyo.local",
      } as ReturnType<typeof getSettings>);
      const commands: Command[] = [];
      const plugin = {
        addCommand: jest.fn((command: Command) => commands.push(command)),
        app: { workspace: { getActiveFile: jest.fn(() => null) } },
      } as unknown as CopilotPlugin;

      registerCommands(plugin, jest.fn());
      jest.mocked(getSettings).mockReturnValue({
        enableMiyo: false,
        miyoServerUrl: "http://miyo.local",
      } as ReturnType<typeof getSettings>);
      commands.find(({ id }) => id === COMMAND_IDS.REFRESH_MIYO_INDEX)?.callback?.();

      await waitFor(() =>
        expect(Notice).toHaveBeenCalledWith(
          "Miyo is disconnected. Connect it in Copilot settings, then retry."
        )
      );
      expect(mockRequestMiyoIndexRefresh).not.toHaveBeenCalled();
    });

    it.each([
      [new Error("connection refused"), "Miyo is unavailable. Open Miyo, then retry the refresh."],
      [
        new MiyoRequestError(404, "folder not registered"),
        "This vault is not registered with Miyo. Register it in Miyo, then retry.",
      ],
    ])(
      "reports a failed Miyo refresh without silently succeeding (https://github.com/Brevilabs/obsidian-copilot-private/issues/282)",
      async (error, expectedNotice) => {
        jest.mocked(getSettings).mockReturnValue({
          enableMiyo: true,
          miyoServerUrl: "http://miyo.local",
        } as ReturnType<typeof getSettings>);
        mockRequestMiyoIndexRefresh.mockRejectedValue(error);
        const commands: Command[] = [];
        const plugin = {
          addCommand: jest.fn((command: Command) => commands.push(command)),
          app: { workspace: { getActiveFile: jest.fn(() => null) } },
        } as unknown as CopilotPlugin;

        registerCommands(plugin, jest.fn());
        commands.find(({ id }) => id === COMMAND_IDS.REFRESH_MIYO_INDEX)?.callback?.();

        await waitFor(() => expect(Notice).toHaveBeenCalledWith(expectedNotice));
      }
    );

    it(`adds a diff pane selection from the focused CodeMirror editor when the workspace reports no active file (${ISSUE_18})`, () => {
      const carrier = markdownFile("assets/temp/before.md");
      const editor = selectionEditor("Old words");
      const editorDom = document.createElement("div");
      editorDom.className = "cm-editor";
      editorDom.tabIndex = 0;
      document.body.append(editorDom);
      editorDom.focus();
      jest.spyOn(EditorView, "findFromDOM").mockReturnValue(editorViewWith(carrier, editor));

      const app = fakeWorkspaceApp({
        obsidianGit: obsidianGitResolver({
          [carrier.path]: { notePath: "Projects/Research.md", revision: "before" },
        }),
      });
      const { plugin, commands } = commandsPlugin(app);
      const command = commands.find(({ id }) => id === COMMAND_IDS.ADD_SELECTION_TO_CHAT_CONTEXT);

      expect(command?.checkCallback?.(true)).toBe(true);
      command?.checkCallback?.(false);

      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({
          content: "Old words",
          noteTitle: "Research",
          notePath: "Projects/Research.md",
          startLine: 3,
          endLine: 5,
          diffRevision: "before",
        }),
      ]);
      expect(plugin.activateChatViewForContext).toHaveBeenCalled();
    });

    it(`adds a diff pane selection when the active editor's file is its carrier (${ISSUE_18})`, () => {
      const carrier = markdownFile("assets/temp/after.md");
      const editor = selectionEditor("New words");
      const app = fakeWorkspaceApp({
        activeFile: carrier,
        activeEditor: { editor, file: carrier },
        obsidianGit: obsidianGitResolver({
          [carrier.path]: { notePath: "Projects/Research.md", revision: "after" },
        }),
      });
      const { commands } = commandsPlugin(app);
      const command = commands.find(({ id }) => id === COMMAND_IDS.ADD_SELECTION_TO_CHAT_CONTEXT);

      expect(command?.checkCallback?.(true)).toBe(true);
      command?.checkCallback?.(false);

      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ notePath: "Projects/Research.md", diffRevision: "after" }),
      ]);
    });

    it(`adds an ordinary note selection when the active-file lookup is null (${ISSUE_18})`, () => {
      const note = markdownFile("Notes/Research.md");
      const app = fakeWorkspaceApp({ activeEditor: { editor: selectionEditor(), file: note } });
      const { commands } = commandsPlugin(app);
      const command = commands.find(({ id }) => id === COMMAND_IDS.ADD_SELECTION_TO_CHAT_CONTEXT);

      expect(command?.checkCallback?.(true)).toBe(true);
      command?.checkCallback?.(false);

      expect(getSelectedTextContexts()).toEqual([
        expect.objectContaining({ notePath: "Notes/Research.md" }),
      ]);
      expect(getSelectedTextContexts()[0]).not.toHaveProperty("diffRevision");
    });

    it(`leaves the Add selection command unavailable for a carrier the installed obsidian-git cannot resolve (${ISSUE_18})`, () => {
      const carrier = markdownFile("assets/temp/before.md");
      const app = fakeWorkspaceApp({
        activeEditor: { editor: selectionEditor(), file: carrier },
        obsidianGit: { isDiffCarrier: (path: string) => path === carrier.path },
      });
      const { commands } = commandsPlugin(app);
      const command = commands.find(({ id }) => id === COMMAND_IDS.ADD_SELECTION_TO_CHAT_CONTEXT);

      expect(command?.checkCallback?.(true)).toBe(false);
      command?.checkCallback?.(false);

      expect(getSelectedTextContexts()).toEqual([]);
    });

    it(`suppresses Quick Ask and Trigger quick command when the active editor is a diff carrier (${ISSUE_18})`, () => {
      const carrier = markdownFile("assets/temp/after.md");
      const diffView = {
        file: carrier,
        editor: selectionEditor(),
        getState: () => ({ source: false }),
      };
      const showQuickAsk = jest.fn();
      const app = fakeWorkspaceApp({
        activeView: diffView,
        obsidianGit: obsidianGitResolver({
          [carrier.path]: { notePath: "Projects/Research.md", revision: "after" },
        }),
      });
      const { commands } = commandsPlugin(app, {
        quickAskController: { show: showQuickAsk },
      });

      for (const id of [COMMAND_IDS.TRIGGER_QUICK_ASK, COMMAND_IDS.TRIGGER_QUICK_COMMAND]) {
        const command = commands.find((command) => command.id === id);
        expect(command?.checkCallback?.(true)).toBe(false);
        expect(command?.checkCallback?.(false)).toBe(false);
      }
      expect(showQuickAsk).not.toHaveBeenCalled();
      expect(CustomCommandChatModal).not.toHaveBeenCalled();
    });

    it(`keeps Quick Ask and Trigger quick command available in an ordinary note (${ISSUE_18})`, () => {
      const note = markdownFile("Notes/Research.md");
      const noteView = {
        file: note,
        editor: selectionEditor(),
        getState: () => ({ source: false }),
      };
      const app = fakeWorkspaceApp({
        activeView: noteView,
        activeEditor: { editor: noteView.editor, file: note },
      });
      const { commands } = commandsPlugin(app);

      for (const id of [COMMAND_IDS.TRIGGER_QUICK_ASK, COMMAND_IDS.TRIGGER_QUICK_COMMAND]) {
        expect(commands.find((command) => command.id === id)?.checkCallback?.(true)).toBe(true);
      }
    });
  });
});

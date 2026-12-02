import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  ContextNoteBadge,
  ContextSelectedTextBadge,
} from "@/components/chat-components/ContextBadges";
import type { SelectedTextContext } from "@/types/message";
import { TFile } from "obsidian";

jest.mock("@/components/TruncatedText", () => ({
  TruncatedText: ({
    children,
    tooltipContent,
  }: {
    children: React.ReactNode;
    tooltipContent: React.ReactNode;
  }) => (
    <>
      <span data-testid="label">{children}</span>
      <div role="tooltip">{tooltipContent}</div>
    </>
  ),
}));

const note: SelectedTextContext = {
  id: "note-excerpt",
  sourceType: "note",
  content: "",
  noteTitle: "Research",
  notePath: "Projects/Research.md",
  startLine: 2,
  endLine: 3,
};
const diffSelection = (revision?: "before" | "after"): SelectedTextContext => ({
  ...note,
  id: `diff-${revision ?? "unknown"}`,
  content: "The revised passage.",
  diffRevision: revision,
});
const web: SelectedTextContext = {
  id: "web-excerpt",
  sourceType: "web",
  content: "",
  title: "Interview guide",
  url: "https://example.com/interviews",
};

describe("ContextBadges", () => {
  describe("ContextNoteBadge()", () => {
    const renderBadge = (path: string) =>
      render(
        <ContextNoteBadge
          note={new (TFile as unknown as new (path: string) => TFile)(path)}
          onRemove={jest.fn()}
        />
      );

    it.each([
      ["attachments/report.pdf", "report", "pdf"],
      ["attachments/sales q3.csv", "sales q3", "csv"],
    ])("labels %s by its name and its file type", (path, name, type) => {
      renderBadge(path);

      expect(screen.getByTestId("label").textContent).toBe(name);
      expect(screen.getByText(type)).toBeTruthy();
      expect(screen.getByRole("tooltip").textContent).toBe(path);
    });

    it("labels a Markdown note by its name alone", () => {
      renderBadge("Research/plan.md");

      expect(screen.getByTestId("label").textContent).toBe("plan");
      expect(screen.queryByText("md")).toBeNull();
    });
  });

  describe("ContextSelectedTextBadge()", () => {
    it.each([
      { source: note, content: "Interview findings", label: "Interview findings" },
      { source: note, content: "a".repeat(79) + "😀👩‍💻é", label: "a".repeat(79) + "😀👩‍💻é" },
      { source: web, content: "Interview findings", label: "Interview findings" },
      { source: note, content: "  First line\n\nsecond\tline  ", label: "First line second line" },
      { source: web, content: "  First line\n\nsecond\tline  ", label: "First line second line" },
      {
        source: note,
        content: "The selected passage starts here. ".repeat(4),
        label: "The selected passage starts here. ".repeat(4).trim(),
      },
      {
        source: web,
        content: "The selected passage starts here. ".repeat(4),
        label: "The selected passage starts here. ".repeat(4).trim(),
      },
    ])(
      "previews $source.sourceType excerpt '$label' instead of its source title - https://github.com/Brevilabs/obsidian-copilot-private/issues/465",
      ({ source, content, label }) => {
        render(<ContextSelectedTextBadge selectedText={{ ...source, content }} />);
        expect(screen.getByTestId("label").textContent).toBe(label);
        expect(screen.getByText(source.sourceType === "note" ? "L2-3" : "Selection")).toBeTruthy();
      }
    );

    it.each([note, web])(
      "keeps the full $sourceType excerpt and source in its tooltip - https://github.com/Brevilabs/obsidian-copilot-private/issues/465",
      (source) => {
        const content = "First paragraph.\n\n" + "Additional interview findings. ".repeat(5);
        render(<ContextSelectedTextBadge selectedText={{ ...source, content }} />);
        const tooltip = screen.getByRole("tooltip");
        expect(tooltip.textContent).toContain(content);
        expect(tooltip.textContent).toContain(
          source.sourceType === "note" ? source.notePath : source.url
        );
      }
    );

    it.each([
      ["before", "Before L2-3"],
      ["after", "After L2-3"],
      [undefined, "L2-3"],
    ] as const)(
      "labels a rendered-diff excerpt %s by its revision and line range, never by a spatial side (https://github.com/Hu-LiHua/obsidian-copilot/issues/17)",
      (revision, label) => {
        render(<ContextSelectedTextBadge selectedText={diffSelection(revision)} />);

        expect(screen.getByTestId("label").textContent).toBe("The revised passage.");
        expect(screen.getByText(label)).toBeTruthy();
        expect(screen.queryByText(/Left|Right/)).toBeNull();
        const tooltip = screen.getByRole("tooltip");
        expect(tooltip.textContent).toContain("The revised passage.");
        expect(tooltip.textContent).toContain("Projects/Research.md");
        expect(tooltip.textContent).toContain(label);
      }
    );

    it("shows a Reading view excerpt and note path without a false line number (https://github.com/Brevilabs/obsidian-copilot-private/issues/597)", () => {
      render(
        <ContextSelectedTextBadge
          selectedText={{
            id: "reading-excerpt",
            sourceType: "note",
            content: "Rendered note passage",
            noteTitle: "Research",
            notePath: "Projects/Research.md",
            startLine: 0,
            endLine: 0,
          }}
        />
      );
      expect(screen.getByTestId("label").textContent).toBe("Rendered note passage");
      expect(screen.getByText("Selection")).toBeTruthy();
      expect(screen.getByRole("tooltip").textContent).toContain("Projects/Research.md");
      expect(screen.getByRole("tooltip").textContent).not.toMatch(/L\d/);
    });

    it.each([note, web])("removes a $sourceType selection from its excerpt badge", (source) => {
      const onRemove = jest.fn();
      render(
        <ContextSelectedTextBadge
          selectedText={{ ...source, content: "Selected passage" }}
          onRemove={onRemove}
        />
      );
      fireEvent.keyDown(screen.getByTestId("label").parentElement!, { key: "Enter" });
      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it("renders an annotated excerpt badge identically without showing the instruction or reacting to clicks (https://github.com/Hu-LiHua/obsidian-copilot/issues/3)", () => {
      const onClick = jest.fn();
      render(
        <ContextSelectedTextBadge
          selectedText={{
            ...note,
            content: "Selected passage",
            instruction: "Do not reveal in badge",
          }}
          onClick={onClick}
        />
      );

      expect(screen.getByTestId("label").textContent).toBe("Selected passage");
      expect(screen.getByText("L2-3")).toBeTruthy();
      expect(screen.getByRole("tooltip").textContent).not.toContain("Do not reveal in badge");
      fireEvent.click(screen.getByTestId("label"));
      expect(onClick).not.toHaveBeenCalled();
    });

    it("falls back to the note title when a reopened chat excerpt omitted its text (https://github.com/Hu-LiHua/obsidian-copilot/issues/3)", () => {
      render(
        <ContextSelectedTextBadge
          selectedText={{
            ...note,
            content: "",
            instruction: "Saved instruction",
          }}
        />
      );

      expect(screen.getByTestId("label").textContent).toBe("Research");
      expect(screen.getByText("L2-3")).toBeTruthy();
      expect(screen.getByRole("tooltip").textContent).toBe("Projects/Research.md (L2-3)");
    });
  });
});

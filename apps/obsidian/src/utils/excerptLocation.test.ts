import { formatExcerptLocationLabel } from "@/utils/excerptLocation";

const ISSUE_3 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/3";
const ISSUE_17 = "https://github.com/Hu-LiHua/obsidian-copilot/issues/17";

describe("excerptLocation", () => {
  describe("formatExcerptLocationLabel()", () => {
    it(`formats single-line, multi-line, and zero-line excerpt locations (${ISSUE_3})`, () => {
      expect(formatExcerptLocationLabel(0, 0)).toBe("Selection");
      expect(formatExcerptLocationLabel(12, 12)).toBe("L12");
      expect(formatExcerptLocationLabel(225, 226)).toBe("L225-226");
    });

    it(`prefixes a diff excerpt with its Before or After revision and never with a spatial label (${ISSUE_17})`, () => {
      expect(formatExcerptLocationLabel(12, 12, "before")).toBe("Before L12");
      expect(formatExcerptLocationLabel(225, 226, "after")).toBe("After L225-226");
      expect(formatExcerptLocationLabel(0, 0, "before")).toBe("Before");
      expect(formatExcerptLocationLabel(0, 0)).toBe("Selection");
    });
  });
});

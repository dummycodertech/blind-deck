import { describe, expect, it } from "vitest";
import { formatPlayerLabel } from "../playerLabel.ts";

// >>> PLAYER LABEL TESTS
describe("formatPlayerLabel", () => {
  it("never duplicates (You) when the name is already You (case-insensitive)", () => {
    expect(formatPlayerLabel("You", true)).toBe("You");
    expect(formatPlayerLabel("YOU", true)).toBe("You");
    expect(formatPlayerLabel(" you ", true)).toBe("You");
    expect(formatPlayerLabel("", true)).toBe("You");
  });

  it("appends (You) for distinct custom nicknames", () => {
    expect(formatPlayerLabel("Alex", true)).toBe("Alex (You)");
    expect(formatPlayerLabel("Player 1", true)).toBe("Player 1 (You)");
  });

  it("returns the trimmed name unchanged for other players", () => {
    expect(formatPlayerLabel("AI Bidder", false)).toBe("AI Bidder");
    expect(formatPlayerLabel("  Rival  ", false)).toBe("Rival");
  });
});

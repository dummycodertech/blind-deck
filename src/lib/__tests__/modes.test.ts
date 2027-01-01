import { describe, expect, it } from "vitest";
import {
  getModeBySlug,
  getModeDef,
  isPackCompatibleWithMode,
  MODE_REGISTRY,
} from "../modes.ts";

// >>> TESTS
describe("MODE_REGISTRY", () => {
  it("contains all 9 unique kebab-case routes matching SPEC section 8", () => {
    expect(MODE_REGISTRY).toHaveLength(9);
    const slugs = new Set(MODE_REGISTRY.map((m) => m.slug));
    expect(slugs.size).toBe(9);
    expect(getModeBySlug("attack-defend")?.key).toBe("attack_defend");
    expect(getModeBySlug("tier-list-capped")?.compatibleKey).toBe("blind_tier");
    expect(getModeBySlug("nonexistent")).toBeNull();
    expect(getModeDef("budget").routePath).toBe("/play/budget");
  });

  it("filters packs by modeType and compatibleKey accurately", () => {
    const entityPack = {
      modeType: "entity_pool" as const,
      compatibleModes: ["keep_cut", "attack_defend", "blind_top", "blind_tier"],
    };
    const blueprintPack = {
      modeType: "slot_blueprint" as const,
      compatibleModes: ["briefcase", "budget"],
    };

    expect(isPackCompatibleWithMode(entityPack, "top_5")).toBe(true);
    expect(isPackCompatibleWithMode(entityPack, "budget")).toBe(false);
    expect(isPackCompatibleWithMode(blueprintPack, "briefcase")).toBe(true);
    expect(isPackCompatibleWithMode(blueprintPack, "keep_cut")).toBe(false);
  });
});

import {
  checkBlueprintObjectivePowerScores,
  checkEntityPoolTierMinimums,
} from "../../scripts/validate-packs.ts";
import { PackSchema, type Pack } from "../../src/schemas/pack.ts";

// >>> TYPES
export type AiValidationResult =
  | { ok: true; pack: Pack }
  | { ok: false; errors: string[] };

// >>> VALIDATOR
export function validateAiGeneratedPack(
  raw: unknown,
  expected: { slug: string; modeType: Pack["modeType"] },
): AiValidationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, errors: ["Model output must be a JSON object."] };
  }

  const normalized: Record<string, unknown> = {
    ...(raw as Record<string, unknown>),
    schema: 1,
    id: expected.slug,
    slug: expected.slug,
    version: 1,
    source: "ai_cached",
    modeType: expected.modeType,
  };

  if (expected.modeType === "entity_pool" && !Array.isArray(normalized["compatibleModes"])) {
    normalized["compatibleModes"] = [
      "keep_cut",
      "auction",
      "attack_defend",
      "blind_top",
      "blind_tier",
    ];
  } else if (
    expected.modeType === "slot_blueprint" &&
    !Array.isArray(normalized["compatibleModes"])
  ) {
    normalized["compatibleModes"] = ["briefcase", "budget"];
  }

  const parsed = PackSchema.safeParse(normalized);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message,
      ),
    };
  }

  const pack = parsed.data;
  if (pack.modeType === "entity_pool") {
    const tierErrors = checkEntityPoolTierMinimums(pack);
    if (tierErrors.length > 0) {
      return { ok: false, errors: tierErrors };
    }
  } else {
    const powerErrors = checkBlueprintObjectivePowerScores(pack);
    if (powerErrors.length > 0) {
      return { ok: false, errors: powerErrors };
    }
  }

  return { ok: true, pack };
}

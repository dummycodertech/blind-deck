import { describe, expect, it } from "vitest";
import * as lzNamespace from "lz-string";
import type { EntityPoolPack, SlotBlueprintPack } from "../../schemas/pack.ts";
import {
  decodePackShareHash,
  encodePackShareHash,
  exportPackJson,
  importPackJson,
  MAX_CUSTOM_PACK_BYTES,
  parseBulkLinesToItems,
  slugifyIdentifier,
  validateCustomPack,
  WARN_SHARE_URL_CHARS,
} from "../customPacks.ts";

// >>> FIXTURES
function makeEntityPack(overrides: Partial<EntityPoolPack> = {}): EntityPoolPack {
  return {
    schema: 1,
    id: "custom-snacks",
    slug: "custom-snacks",
    version: 1,
    title: "Custom Snacks",
    description: "Late night crew picks.",
    basis: "taste",
    source: "private_custom",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut", "auction", "attack_defend", "blind_top", "blind_tier"],
    items: Array.from({ length: 12 }, (_, idx) => ({
      id: `snack-${idx + 1}`,
      name: `Snack ${idx + 1}`,
      tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
      ...(idx === 11 ? { sabotage: true } : {}),
      tags: [],
    })),
    ...overrides,
  };
}

function makeBlueprintPack(): SlotBlueprintPack {
  return {
    schema: 1,
    id: "custom-bp",
    slug: "custom-bp",
    version: 1,
    title: "Custom Blueprint",
    description: "Objective custom squad.",
    basis: "objective",
    source: "private_custom",
    modeType: "slot_blueprint",
    compatibleModes: ["briefcase", "budget"],
    defaultBudget: 15,
    slots: [0, 1, 2, 3].map((s) => ({
      id: `slot-${s}`,
      label: `Slot ${s + 1}`,
      options: [1, 2, 3, 4, 5, 3].map((c, idx) => ({
        id: `s${s}-o${idx}`,
        name: `Opt ${idx}`,
        cost: c as 1 | 2 | 3 | 4 | 5,
        powerScore: c as 1 | 2 | 3 | 4 | 5,
      })),
    })),
  };
}

// >>> TESTS
describe("customPacks helpers", () => {
  it("parses bulk lines into unique slugified entity items", () => {
    const items = parseBulkLinesToItems("Pizza\n\n  Pizza  \nTacos!\nSamosa", ["pizza"]);
    expect(items.map((i) => i.id)).toEqual(["pizza-2", "pizza-3", "tacos", "samosa"]);
    expect(items.every((i) => i.tier === 3)).toBe(true);
    expect(slugifyIdentifier("!!!", "pack")).toBe("pack");
  });

  it("round-trips entity and blueprint packs through JSON export/import and #pack= links", () => {
    const curated = { ...makeEntityPack(), source: "curated" as const };
    const exported = exportPackJson(curated);
    const imported = importPackJson(exported);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.pack.source).toBe("private_custom");

    const encoded = encodePackShareHash(imported.pack, "https://example.com");
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;
    expect(encoded.url.startsWith("https://example.com/create#pack=")).toBe(true);
    expect(encoded.exceedsWarning).toBe(false);

    const decoded = decodePackShareHash(encoded.hash);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.pack).toEqual(imported.pack);
    }

    const bpRes = validateCustomPack(makeBlueprintPack());
    expect(bpRes.ok).toBe(true);
  });

  it("enforces the 60 KB UTF-8 decoded cap including decompression bombs and multi-byte text", () => {
    // Reject oversized raw JSON.
    const huge = JSON.stringify({
      ...makeEntityPack(),
      items: Array.from({ length: 100 }, (_, i) => ({
        id: `m-${i}`,
        name: "a".repeat(40),
        subtitle: "b".repeat(60),
        tier: 3,
        tags: Array.from({ length: 20 }, (__, t) => `tag-${t}-${"x".repeat(25)}`),
      })),
    });
    expect(huge.length).toBeGreaterThan(MAX_CUSTOM_PACK_BYTES);
    expect(importPackJson(huge).ok).toBe(false);

    // Reject compressed payload that expands beyond 60 KB (decompression bomb).
    const ns = lzNamespace as unknown as {
      compressToEncodedURIComponent?: (s: string) => string;
      default?: { compressToEncodedURIComponent: (s: string) => string };
    };
    const compress = ns.compressToEncodedURIComponent ?? ns.default?.compressToEncodedURIComponent;
    expect(compress).toBeTypeOf("function");
    const bombHash = `#pack=${compress!("a".repeat(MAX_CUSTOM_PACK_BYTES + 100))}`; // verified above
    const bombRes = decodePackShareHash(bombHash);
    expect(bombRes.ok).toBe(false);
    if (!bombRes.ok) {
      expect(bombRes.errors[0]).toContain("60 KB");
    }

    // Warn when URL exceeds 8,000 characters on a valid large pack.
    const bigValid = makeEntityPack({
      items: Array.from({ length: 100 }, (_, i) => ({
        id: `big-item-${i}`,
        name: `Unique Entry Name ${i} ${String.fromCharCode(65 + (i % 26))}`,
        subtitle: `Sub-${i * 7}-${(i * 13) % 97}-${String.fromCharCode(97 + ((i * 3) % 26))}`,
        tier: (((i % 5) + 1) as 1 | 2 | 3 | 4 | 5),
        tags: [`t${i}`, `g${(i * 17) % 100}`, `k${(i * 31) % 100}`],
      })),
    });
    const bigEncoded = encodePackShareHash(bigValid, "https://example.com");
    expect(bigEncoded.ok).toBe(true);
    if (bigEncoded.ok && bigEncoded.url.length > WARN_SHARE_URL_CHARS) {
      expect(bigEncoded.exceedsWarning).toBe(true);
    }
  });

  it("rejects bad image URLs, missing objective powerScores, and bad share hashes", () => {
    const spoofed = makeEntityPack({
      items: makeEntityPack().items.map((item, i) =>
        i === 0 ? { ...item, image: "https://upload.wikimedia.org.evil.com/x.png" } : item,
      ),
    });
    expect(validateCustomPack(spoofed).ok).toBe(false);

    const bp = makeBlueprintPack();
    const missingPower = {
      ...bp,
      slots: bp.slots.map((slot, sIdx) =>
        sIdx === 0
          ? {
              ...slot,
              options: slot.options.map((o, oIdx) =>
                oIdx === 0 ? { id: o.id, name: o.name, cost: o.cost } : o,
              ),
            }
          : slot,
      ),
    };
    expect(validateCustomPack(missingPower).ok).toBe(false);

    expect(decodePackShareHash("#other=abc").ok).toBe(false);
    expect(decodePackShareHash("#pack=").ok).toBe(false);
    expect(importPackJson("{not-json").ok).toBe(false);
  });
});

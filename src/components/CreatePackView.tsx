import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { reportAiPack, requestAiPack } from "../lib/aiPackClient.ts";
import {
  decodePackShareHash,
  encodePackShareHash,
  exportPackJson,
  importPackJson,
  parseBulkLinesToItems,
  slugifyIdentifier,
  validateCustomPack,
} from "../lib/customPacks.ts";
import {
  loadSavedCustomPacks,
  saveCustomPacks,
} from "../lib/customPackStorage.ts";
import { getRoomServerUrl } from "../lib/roomConfig.ts";
import type {
  BlueprintSlot,
  EntityItem,
  Level,
  Pack,
  PackBasis,
  SlotOption,
} from "../schemas/pack.ts";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface CreatePackViewProps {
  onPlaySolo: (pack: Pack) => void;
  onHome: () => void;
}

function makeBlankEntityDraft(): {
  title: string;
  description: string;
  basis: PackBasis;
  items: EntityItem[];
} {
  return {
    title: "My Custom Deck",
    description: "Private blind deck for friends.",
    basis: "taste",
    items: [],
  };
}

function makeDefaultSlots(basis: PackBasis): BlueprintSlot[] {
  return [0, 1, 2, 3].map((slotIdx) => ({
    id: `slot-${slotIdx + 1}`,
    label: `Slot ${slotIdx + 1}`,
    options: [1, 2, 3, 4, 5, 3].map((cost, optIdx) => ({
      id: `s${slotIdx + 1}-opt-${optIdx + 1}`,
      name: `Option ${optIdx + 1}`,
      cost: cost as Level,
      ...(basis === "objective" ? { powerScore: cost as Level } : {}),
    })),
  }));
}

function triggerJsonDownload(content: string, fileName: string): void {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

// >>> COMPONENT
export function CreatePackView({ onPlaySolo, onHome }: CreatePackViewProps) {
  const shareInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [modeType, setModeType] = useState<"entity_pool" | "slot_blueprint">("entity_pool");
  const [title, setTitle] = useState(() => makeBlankEntityDraft().title);
  const [description, setDescription] = useState(() => makeBlankEntityDraft().description);
  const [basis, setBasis] = useState<PackBasis>("taste");
  const [items, setItems] = useState<EntityItem[]>([]);
  const [bulkText, setBulkText] = useState("");
  const [defaultBudget, setDefaultBudget] = useState(15);
  const [slots, setSlots] = useState<BlueprintSlot[]>(() => makeDefaultSlots("taste"));
  const [savedPacks, setSavedPacks] = useState<Pack[]>(() => loadSavedCustomPacks());
  const [status, setStatus] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareWarning, setShareWarning] = useState(false);
  const [pasteJson, setPasteJson] = useState("");
  const [showPasteImport, setShowPasteImport] = useState(false);

  const serverUrl = getRoomServerUrl();
  const [aiTopic, setAiTopic] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPack, setAiPack] = useState<Pack | null>(null);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");

  async function handleGenerateAi(regenerate: boolean) {
    if (serverUrl === null) return;
    const topic = aiTopic.trim();
    if (topic.length === 0 || topic.length > 60) {
      setAiMessage("Enter a topic (1-60 characters).");
      return;
    }
    setAiLoading(true);
    setAiMessage(null);
    const res = await requestAiPack(serverUrl, {
      topic,
      modeType,
      ...(regenerate ? { regenerate: true } : {}),
    });
    setAiLoading(false);
    if (!res.ok) {
      setAiMessage(res.message);
      return;
    }
    setAiPack(res.pack);
    loadPackIntoEditor(
      res.pack,
      res.cached
        ? `Loaded cached AI pack "${res.pack.title}".`
        : res.regenerated
          ? `Regenerated AI pack "${res.pack.title}".`
          : `Generated AI pack "${res.pack.title}".`,
    );
    setAiMessage(res.cached ? "AI made (cached)" : "AI made");
  }

  async function handleReportAi() {
    if (serverUrl === null || aiPack === null) return;
    const reason = reportReason.trim() || "Quality issue reported by player";
    const res = await reportAiPack(serverUrl, { slug: aiPack.slug, reason });
    if (res.ok) {
      setReportReason("");
      setAiMessage(`Report logged for "${aiPack.title}".`);
    } else {
      setAiMessage(res.message);
    }
  }

  // Build candidate pack object from editor state.
  const candidatePack = useMemo<unknown>(() => {
    const slug = slugifyIdentifier(title, "custom-pack");
    if (modeType === "entity_pool") {
      return {
        schema: 1,
        id: slug,
        slug,
        version: 1,
        title: title.trim(),
        description: description.trim() || "Private custom deck.",
        basis,
        source: "private_custom",
        modeType: "entity_pool",
        compatibleModes: ["keep_cut", "auction", "attack_defend", "blind_top", "blind_tier"],
        items,
      };
    }

    const sanitizedSlots = slots.map((slot) => ({
      ...slot,
      options: slot.options.map((opt) => {
        const clean: SlotOption = {
          id: opt.id,
          name: opt.name.trim(),
          cost: opt.cost,
        };
        if (opt.subtitle !== undefined && opt.subtitle.trim().length > 0) {
          clean.subtitle = opt.subtitle.trim();
        }
        if (basis === "objective") {
          clean.powerScore = opt.powerScore ?? opt.cost;
        }
        if (opt.sabotage === true) {
          clean.sabotage = true;
        }
        return clean;
      }),
    }));

    return {
      schema: 1,
      id: slug,
      slug,
      version: 1,
      title: title.trim(),
      description: description.trim() || "Private custom blueprint.",
      basis,
      source: "private_custom",
      modeType: "slot_blueprint",
      compatibleModes: ["briefcase", "budget"],
      defaultBudget,
      slots: sanitizedSlots,
    };
  }, [modeType, title, description, basis, items, slots, defaultBudget]);

  const validation = useMemo(() => validateCustomPack(candidatePack), [candidatePack]);

  function loadPackIntoEditor(pack: Pack, notice: string) {
    setModeType(pack.modeType);
    setTitle(pack.title);
    setDescription(pack.description);
    setBasis(pack.basis);
    if (pack.modeType === "entity_pool") {
      setItems(pack.items.map((item) => ({ ...item, tags: item.tags.slice() })));
    } else {
      setDefaultBudget(pack.defaultBudget);
      setSlots(
        pack.slots.map((slot) => ({
          ...slot,
          options: slot.options.map((opt) => ({ ...opt })),
        })),
      );
    }
    setShareUrl(null);
    setShareWarning(false);
    setStatus(notice);
  }

  // Hydrate #pack= share link automatically when landing on /create#pack=...
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.location.hash.startsWith("#pack=")) return;
    const decoded = decodePackShareHash(window.location.hash);
    if (!decoded.ok) {
      setStatus(`Share link error: ${decoded.errors[0] ?? "invalid link"}`);
      return;
    }
    loadPackIntoEditor(decoded.pack, `Loaded shared pack "${decoded.pack.title}" (untrusted text).`);
  }, []);

  function handleBulkAdd() {
    const added = parseBulkLinesToItems(
      bulkText,
      items.map((item) => item.id),
    );
    if (added.length === 0) {
      setStatus("Paste at least one non-empty line.");
      return;
    }
    setItems((prev) => [...prev, ...added].slice(0, 100));
    setBulkText("");
    setStatus(`Added ${added.length} item(s). Tap T1-T5 or TRAP on each row.`);
  }

  function handleSaveLocal() {
    if (!validation.ok) {
      setStatus("Fix validation errors before saving.");
      return;
    }
    const next = [
      validation.pack,
      ...savedPacks.filter((p) => p.slug !== validation.pack.slug),
    ];
    const ok = saveCustomPacks(next);
    setSavedPacks(next);
    setStatus(
      ok
        ? `Saved "${validation.pack.title}" locally (${validation.byteLength} bytes).`
        : "Browser storage blocked; export JSON instead.",
    );
  }

  function handleDeleteSaved(slug: string) {
    const next = savedPacks.filter((p) => p.slug !== slug);
    saveCustomPacks(next);
    setSavedPacks(next);
    setStatus(`Deleted saved pack "${slug}".`);
  }

  function handleExportJson() {
    if (!validation.ok) {
      setStatus("Fix validation errors before exporting JSON.");
      return;
    }
    const json = exportPackJson(validation.pack);
    triggerJsonDownload(json, `${validation.pack.slug}.json`);
    setStatus(`Exported ${validation.pack.slug}.json (${validation.byteLength} bytes).`);
  }

  async function handleFileImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;
    try {
      const text = await file.text();
      const imported = importPackJson(text);
      if (!imported.ok) {
        setStatus(`Import failed: ${imported.errors[0] ?? "invalid JSON"}`);
        return;
      }
      loadPackIntoEditor(imported.pack, `Imported "${imported.pack.title}".`);
    } catch {
      setStatus("Could not read JSON file.");
    }
  }

  function handlePasteImport() {
    const imported = importPackJson(pasteJson);
    if (!imported.ok) {
      setStatus(`Import failed: ${imported.errors[0] ?? "invalid JSON"}`);
      return;
    }
    setPasteJson("");
    setShowPasteImport(false);
    loadPackIntoEditor(imported.pack, `Imported "${imported.pack.title}".`);
  }

  async function handleShareLink() {
    if (!validation.ok) {
      setStatus("Fix validation errors before generating a share link.");
      return;
    }
    const origin = typeof window !== "undefined" ? window.location.origin : undefined;
    const encoded = encodePackShareHash(validation.pack, origin);
    if (!encoded.ok) {
      setStatus(`Share failed: ${encoded.errors[0] ?? "pack too large"}`);
      return;
    }
    setShareUrl(encoded.url);
    setShareWarning(encoded.exceedsWarning);
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard !== undefined &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      try {
        await navigator.clipboard.writeText(encoded.url);
        setStatus(
          encoded.exceedsWarning
            ? "Share link copied, but it exceeds 8,000 chars. Export JSON is safer."
            : "Share link copied.",
        );
        return;
      } catch {
        // Fall back to selectable input.
      }
    }
    setStatus("Select and copy the share link below.");
    window.setTimeout(() => shareInputRef.current?.select(), 0);
  }

  function addBlueprintSlot() {
    if (slots.length >= 5) return;
    const n = slots.length + 1;
    setSlots((prev) => [
      ...prev,
      {
        id: `slot-${n}`,
        label: `Slot ${n}`,
        options: [1, 2, 3, 4, 5, 3].map((cost, optIdx) => ({
          id: `s${n}-opt-${optIdx + 1}`,
          name: `Option ${optIdx + 1}`,
          cost: cost as Level,
          ...(basis === "objective" ? { powerScore: cost as Level } : {}),
        })),
      },
    ]);
  }

  function addSlotOption(slotIndex: number) {
    setSlots((prev) =>
      prev.map((slot, sIdx) => {
        if (sIdx !== slotIndex || slot.options.length >= 10) return slot;
        const nextNum = slot.options.length + 1;
        const id = slugifyIdentifier(
          `${slot.id}-opt-${nextNum}`,
          "opt",
          slot.options.map((o) => o.id),
        );
        return {
          ...slot,
          options: [
            ...slot.options,
            {
              id,
              name: `Option ${nextNum}`,
              cost: 3 as Level,
              ...(basis === "objective" ? { powerScore: 3 as Level } : {}),
            },
          ],
        };
      }),
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-10 pt-4">
      {/* >>> HEADER */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onHome}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card"
        >
          &lt; Hub
        </button>
        <div className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
            Private Creative Mode
          </div>
          <h1 className="font-display text-xl font-extrabold text-card">
            Create Pack
          </h1>
        </div>
        <SoundToggle />
      </header>

      {/* >>> AI PACK GENERATOR (SERVER-CONFIGURED ONLY) */}
      {serverUrl !== null && (
        <section className="flex flex-col gap-2.5 rounded-2xl border border-gold/60 bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-gold">
              Generate with AI
            </h2>
            <span className="rounded bg-canvas px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-400">
              AI made
            </span>
          </div>
          <input
            type="text"
            maxLength={60}
            aria-label="AI pack topic"
            value={aiTopic}
            onChange={(e) => setAiTopic(e.target.value)}
            placeholder="Topic (max 60 chars, e.g. 90s Cartoons)"
            className="min-h-12 w-full rounded-xl border border-zinc-700 bg-canvas px-3 text-sm text-card placeholder:text-zinc-600"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void handleGenerateAi(false)}
              className="min-h-11 rounded-xl bg-gold px-3 font-display text-sm font-extrabold uppercase text-canvas disabled:opacity-40"
            >
              {aiLoading ? "Generating..." : "Generate"}
            </button>
            <button
              type="button"
              disabled={aiLoading || aiTopic.trim().length === 0}
              onClick={() => void handleGenerateAi(true)}
              className="min-h-11 rounded-xl border border-gold bg-canvas px-3 font-display text-sm font-bold text-gold disabled:opacity-40"
            >
              Regenerate
            </button>
          </div>
          {aiPack !== null && (
            <div className="flex flex-col gap-1.5 border-t border-zinc-800 pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-gold px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-canvas">
                  AI made
                </span>
                <button
                  type="button"
                  onClick={() => onPlaySolo(aiPack)}
                  className="min-h-9 rounded-lg bg-accent px-3 font-mono text-[10px] font-bold uppercase text-canvas"
                >
                  Play AI Pack
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  maxLength={200}
                  aria-label="Report reason"
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Optional reason to report..."
                  className="min-h-10 flex-1 rounded-lg border border-zinc-700 bg-canvas px-2 text-xs text-card"
                />
                <button
                  type="button"
                  onClick={() => void handleReportAi()}
                  className="min-h-10 rounded-lg border border-crimson px-3 font-mono text-[10px] font-bold uppercase text-crimson"
                >
                  Report
                </button>
              </div>
            </div>
          )}
          {aiMessage !== null && (
            <p aria-live="polite" className="font-mono text-xs text-gold">
              {aiMessage}
            </p>
          )}
        </section>
      )}

      {/* >>> MODE TYPE + METADATA */}
      <section className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-surface p-4">
        <div className="grid grid-cols-2 gap-2">
          {(["entity_pool", "slot_blueprint"] as const).map((mt) => (
            <button
              key={mt}
              type="button"
              onClick={() => setModeType(mt)}
              className={`min-h-12 rounded-xl border font-display text-xs font-extrabold uppercase ${
                modeType === mt
                  ? "border-accent bg-accent text-canvas"
                  : "border-zinc-700 bg-canvas text-card"
              }`}
            >
              {mt === "entity_pool" ? "Entity Pool" : "Slot Blueprint"}
            </button>
          ))}
        </div>

        <input
          type="text"
          maxLength={60}
          aria-label="Pack title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Pack title (max 60 chars)"
          className="min-h-12 w-full rounded-xl border border-zinc-700 bg-canvas px-3 font-display text-base font-bold text-card"
        />

        <input
          type="text"
          maxLength={140}
          aria-label="Pack description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description (max 140 chars)"
          className="min-h-12 w-full rounded-xl border border-zinc-700 bg-canvas px-3 text-sm text-card"
        />

        <div className="grid grid-cols-2 gap-2">
          {(["taste", "objective"] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBasis(b)}
              className={`min-h-11 rounded-xl border font-mono text-xs font-bold uppercase ${
                basis === b
                  ? "border-gold bg-gold text-canvas"
                  : "border-zinc-700 bg-canvas text-zinc-300"
              }`}
            >
              {b === "taste" ? "Taste (Opinion)" : "Objective"}
            </button>
          ))}
        </div>

        {modeType === "slot_blueprint" && (
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs text-zinc-400">Default Budget</span>
            <input
              type="number"
              min={4}
              max={50}
              aria-label="Default budget"
              value={defaultBudget}
              onChange={(e) => setDefaultBudget(Math.max(4, Math.min(50, Number(e.target.value) || 15)))}
              className="font-tabular min-h-11 w-24 rounded-xl border border-zinc-700 bg-canvas px-3 text-center font-mono text-sm font-bold text-gold"
            />
          </div>
        )}
      </section>

      {/* >>> ENTITY POOL BUILDER */}
      {modeType === "entity_pool" && (
        <section className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
              Bulk Paste Items (10-100)
            </h2>
            <span className="font-tabular font-mono text-xs font-bold text-gold">
              {items.length} / 100
            </span>
          </div>
          <textarea
            rows={4}
            aria-label="Bulk paste items, one per line"
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={"One item per line...\nItem One\nItem Two"}
            className="w-full rounded-xl border border-zinc-700 bg-canvas p-3 text-sm text-card placeholder:text-zinc-600"
          />
          <button
            type="button"
            onClick={handleBulkAdd}
            className="min-h-12 w-full rounded-xl bg-emerald px-4 font-display text-sm font-extrabold uppercase text-canvas"
          >
            Add Lines to Pool
          </button>

          <div className="flex flex-col gap-2">
            {items.map((item, idx) => (
              <div
                key={item.id}
                className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-canvas p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-display text-sm font-bold text-card">
                    {item.name}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="min-h-9 rounded-lg border border-zinc-700 px-2 font-mono text-[10px] font-bold text-crimson"
                  >
                    DEL
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {([1, 2, 3, 4, 5] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() =>
                        setItems((prev) =>
                          prev.map((entry, i) => (i === idx ? { ...entry, tier } : entry)),
                        )
                      }
                      className={`font-tabular min-h-9 min-w-10 rounded-lg border font-mono text-xs font-bold ${
                        item.tier === tier
                          ? "border-gold bg-gold text-canvas"
                          : "border-zinc-700 bg-surface text-zinc-300"
                      }`}
                    >
                      T{tier}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) =>
                        prev.map((entry, i) =>
                          i === idx
                            ? {
                                ...entry,
                                sabotage: entry.sabotage !== true,
                                ...(entry.sabotage !== true ? { tier: 1 as Level } : {}),
                              }
                            : entry,
                        ),
                      )
                    }
                    className={`min-h-9 rounded-lg border px-2.5 font-mono text-[10px] font-bold uppercase ${
                      item.sabotage === true
                        ? "border-crimson bg-crimson text-white"
                        : "border-zinc-700 bg-surface text-zinc-400"
                    }`}
                  >
                    TRAP
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* >>> SLOT BLUEPRINT BUILDER */}
      {modeType === "slot_blueprint" && (
        <section className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
              Slots (4-5, costs 1-5 each)
            </h2>
            {slots.length < 5 && (
              <button
                type="button"
                onClick={addBlueprintSlot}
                className="min-h-10 rounded-lg border border-gold bg-canvas px-2.5 font-mono text-[10px] font-bold uppercase text-gold"
              >
                + Slot
              </button>
            )}
          </div>

          {slots.map((slot, sIdx) => (
            <div
              key={slot.id}
              className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-canvas p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={40}
                  aria-label={`Slot ${sIdx + 1} label`}
                  value={slot.label}
                  onChange={(e) =>
                    setSlots((prev) =>
                      prev.map((sl, i) => (i === sIdx ? { ...sl, label: e.target.value } : sl)),
                    )
                  }
                  className="min-h-10 flex-1 rounded-lg border border-zinc-700 bg-surface px-2.5 font-display text-sm font-bold text-card"
                />
                {slots.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setSlots((prev) => prev.filter((_, i) => i !== sIdx))}
                    className="min-h-10 rounded-lg border border-zinc-700 px-2 font-mono text-[10px] text-crimson"
                  >
                    DEL
                  </button>
                )}
              </div>

              {slot.options.map((opt, oIdx) => (
                <div key={opt.id} className="flex flex-col gap-1 rounded-lg border border-zinc-800 bg-surface p-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={40}
                      value={opt.name}
                      onChange={(e) =>
                        setSlots((prev) =>
                          prev.map((sl, i) =>
                            i === sIdx
                              ? {
                                  ...sl,
                                  options: sl.options.map((o, j) =>
                                    j === oIdx ? { ...o, name: e.target.value } : o,
                                  ),
                                }
                              : sl,
                          ),
                        )
                      }
                      className="min-h-9 flex-1 rounded-lg border border-zinc-700 bg-canvas px-2 text-xs text-card"
                    />
                    {slot.options.length > 6 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSlots((prev) =>
                            prev.map((sl, i) =>
                              i === sIdx
                                ? { ...sl, options: sl.options.filter((_, j) => j !== oIdx) }
                                : sl,
                            ),
                          )
                        }
                        className="min-h-9 rounded-lg border border-zinc-700 px-2 font-mono text-[10px] text-crimson"
                      >
                        X
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="font-mono text-[10px] text-zinc-500">Cost:</span>
                    {([1, 2, 3, 4, 5] as const).map((cost) => (
                      <button
                        key={cost}
                        type="button"
                        onClick={() =>
                          setSlots((prev) =>
                            prev.map((sl, i) =>
                              i === sIdx
                                ? {
                                    ...sl,
                                    options: sl.options.map((o, j) =>
                                      j === oIdx ? { ...o, cost } : o,
                                    ),
                                  }
                                : sl,
                            ),
                          )
                        }
                        className={`font-tabular min-h-8 min-w-8 rounded border font-mono text-[11px] font-bold ${
                          opt.cost === cost
                            ? "border-gold bg-gold text-canvas"
                            : "border-zinc-700 bg-canvas text-zinc-300"
                        }`}
                      >
                        ${cost}
                      </button>
                    ))}
                    {basis === "objective" && (
                      <>
                        <span className="ml-1 font-mono text-[10px] text-zinc-500">Pwr:</span>
                        {([1, 2, 3, 4, 5] as const).map((pwr) => (
                          <button
                            key={pwr}
                            type="button"
                            onClick={() =>
                              setSlots((prev) =>
                                prev.map((sl, i) =>
                                  i === sIdx
                                    ? {
                                        ...sl,
                                        options: sl.options.map((o, j) =>
                                          j === oIdx ? { ...o, powerScore: pwr } : o,
                                        ),
                                      }
                                    : sl,
                                ),
                              )
                            }
                            className={`font-tabular min-h-8 min-w-8 rounded border font-mono text-[11px] font-bold ${
                              (opt.powerScore ?? opt.cost) === pwr
                                ? "border-emerald bg-emerald text-canvas"
                                : "border-zinc-700 bg-canvas text-zinc-300"
                            }`}
                          >
                            {pwr}
                          </button>
                        ))}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setSlots((prev) =>
                          prev.map((sl, i) =>
                            i === sIdx
                              ? {
                                  ...sl,
                                  options: sl.options.map((o, j) =>
                                    j === oIdx ? { ...o, sabotage: o.sabotage !== true } : o,
                                  ),
                                }
                              : sl,
                          ),
                        )
                      }
                      className={`ml-auto min-h-8 rounded border px-2 font-mono text-[10px] font-bold ${
                        opt.sabotage === true
                          ? "border-crimson bg-crimson text-white"
                          : "border-zinc-700 bg-canvas text-zinc-400"
                      }`}
                    >
                      TRAP
                    </button>
                  </div>
                </div>
              ))}

              {slot.options.length < 10 && (
                <button
                  type="button"
                  onClick={() => addSlotOption(sIdx)}
                  className="min-h-10 rounded-lg border border-zinc-700 bg-surface font-mono text-[10px] font-bold uppercase text-zinc-300"
                >
                  + Add Option
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {/* >>> LIVE VALIDATION */}
      <section className={`rounded-2xl border p-4 ${validation.ok ? "border-emerald/60 bg-surface" : "border-crimson/60 bg-surface"}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-300">
            Live Validation
          </h2>
          <span className={`font-mono text-xs font-bold ${validation.ok ? "text-emerald" : "text-crimson"}`}>
            {validation.ok ? `VALID (${validation.byteLength} B)` : `${validation.errors.length} ISSUE(S)`}
          </span>
        </div>
        {!validation.ok && (
          <ul className="mt-2 flex flex-col gap-1 text-xs text-crimson">
            {validation.errors.slice(0, 6).map((err, i) => (
              <li key={i}>- {err}</li>
            ))}
          </ul>
        )}
      </section>

      {/* >>> ACTIONS */}
      <section className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!validation.ok}
            onClick={() => {
              if (validation.ok) onPlaySolo(validation.pack);
            }}
            className="min-h-12 rounded-xl bg-accent px-3 font-display text-sm font-extrabold uppercase text-canvas disabled:opacity-40"
          >
            Play Solo
          </button>
          <button
            type="button"
            disabled={!validation.ok}
            onClick={handleSaveLocal}
            className="min-h-12 rounded-xl bg-emerald px-3 font-display text-sm font-extrabold uppercase text-canvas disabled:opacity-40"
          >
            Save Locally
          </button>
          <button
            type="button"
            disabled={!validation.ok}
            onClick={handleExportJson}
            className="min-h-12 rounded-xl border border-gold bg-surface px-3 font-display text-sm font-bold text-gold disabled:opacity-40"
          >
            Export JSON
          </button>
          <button
            type="button"
            disabled={!validation.ok}
            onClick={() => void handleShareLink()}
            className="min-h-12 rounded-xl border border-accent bg-surface px-3 font-display text-sm font-bold text-accent disabled:opacity-40"
          >
            Share #pack= Link
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card"
          >
            Import JSON File
          </button>
          <button
            type="button"
            onClick={() => setShowPasteImport((v) => !v)}
            className="min-h-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase text-card"
          >
            Paste JSON
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleFileImport(e)}
        />

        {showPasteImport && (
          <div className="flex flex-col gap-2 rounded-xl border border-zinc-700 bg-surface p-3">
            <textarea
              rows={4}
              value={pasteJson}
              onChange={(e) => setPasteJson(e.target.value)}
              placeholder="Paste pack JSON here..."
              className="w-full rounded-lg border border-zinc-700 bg-canvas p-2 font-mono text-xs text-card"
            />
            <button
              type="button"
              onClick={handlePasteImport}
              className="min-h-11 rounded-lg bg-gold font-display text-sm font-bold text-canvas"
            >
              Load JSON
            </button>
          </div>
        )}

        {shareUrl !== null && (
          <div className="flex flex-col gap-1 rounded-xl border border-gold/60 bg-surface p-3">
            {shareWarning && (
              <p className="font-mono text-xs font-bold text-crimson">
                Warning: URL exceeds 8,000 characters ({shareUrl.length}). Use Export JSON for reliable sharing.
              </p>
            )}
            <input
              ref={shareInputRef}
              type="text"
              readOnly
              value={shareUrl}
              aria-label="Private pack share link"
              onFocus={(e) => e.currentTarget.select()}
              className="min-h-11 w-full rounded-lg border border-zinc-700 bg-canvas px-2 font-mono text-xs text-card"
            />
          </div>
        )}

        {status !== null && (
          <p aria-live="polite" className="text-center font-mono text-xs text-gold">
            {status}
          </p>
        )}
      </section>

      {/* >>> SAVED LOCAL PACKS */}
      {savedPacks.length > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border border-zinc-800 bg-surface p-4">
          <h2 className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            Saved on This Device ({savedPacks.length})
          </h2>
          {savedPacks.map((pack) => (
            <div
              key={pack.slug}
              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-canvas px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-sm font-bold text-card">
                  {pack.title}
                </div>
                <div className="font-mono text-[10px] text-zinc-500">
                  {pack.modeType === "entity_pool"
                    ? `${pack.items.length} items`
                    : `${pack.slots.length} slots`}{" "}
                  | {pack.basis}
                </div>
              </div>
              <button
                type="button"
                onClick={() => loadPackIntoEditor(pack, `Loaded "${pack.title}".`)}
                className="min-h-10 rounded-lg border border-gold px-2.5 font-mono text-[10px] font-bold uppercase text-gold"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => onPlaySolo(pack)}
                className="min-h-10 rounded-lg bg-accent px-2.5 font-mono text-[10px] font-bold uppercase text-canvas"
              >
                Play
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSaved(pack.slug)}
                className="min-h-10 rounded-lg border border-zinc-700 px-2 font-mono text-[10px] text-crimson"
              >
                Del
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

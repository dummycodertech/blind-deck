import { PackSchema, type Pack } from "../schemas/pack.ts";

// >>> TYPES
export type AiGenerateClientResult =
  | {
      ok: true;
      pack: Pack;
      cached: boolean;
      regenerated: boolean;
    }
  | {
      ok: false;
      status: number;
      message: string;
    };

export type AiReportClientResult =
  | { ok: true; count: number }
  | { ok: false; message: string };

// >>> CLIENT HELPERS
export async function requestAiPack(
  serverUrl: string,
  params: {
    topic: string;
    modeType: Pack["modeType"];
    regenerate?: boolean;
  },
): Promise<AiGenerateClientResult> {
  const endpoint = `${serverUrl.replace(/\/+$/, "")}/api/generate-pack`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Could not reach pack generator server. Try a ready-made pack.",
    };
  }

  let body: unknown = null;
  try {
    body = (await response.json()) as unknown;
  } catch {
    // Handled below via status checks.
  }

  if (response.status === 429) {
    return { ok: false, status: 429, message: "Try a ready-made pack" };
  }

  if (!response.ok) {
    const errMsg =
      typeof body === "object" &&
      body !== null &&
      typeof (body as Record<string, unknown>)["message"] === "string"
        ? ((body as Record<string, unknown>)["message"] as string)
        : `Server returned HTTP ${response.status}`;
    return { ok: false, status: response.status, message: errMsg };
  }

  if (typeof body !== "object" || body === null) {
    return { ok: false, status: response.status, message: "Invalid server response." };
  }

  const record = body as Record<string, unknown>;
  const parsedPack = PackSchema.safeParse(record["pack"]);
  if (!parsedPack.success) {
    return {
      ok: false,
      status: response.status,
      message: "Server returned an invalid pack payload.",
    };
  }

  return {
    ok: true,
    pack: parsedPack.data,
    cached: record["cached"] === true,
    regenerated: record["regenerated"] === true,
  };
}

export async function reportAiPack(
  serverUrl: string,
  params: { slug: string; reason: string },
): Promise<AiReportClientResult> {
  const endpoint = `${serverUrl.replace(/\/+$/, "")}/api/report-pack`;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    if (!response.ok) {
      return { ok: false, message: `Report failed (HTTP ${response.status}).` };
    }
    const json = (await response.json()) as { count?: number };
    return { ok: true, count: typeof json.count === "number" ? json.count : 1 };
  } catch {
    return { ok: false, message: "Could not send report." };
  }
}

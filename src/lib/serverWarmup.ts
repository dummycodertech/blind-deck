import { deriveServerUrls } from "../adapters/wsClient.ts";

// >>> TYPES
export type ServerWarmupStatus = "idle" | "waking" | "ready" | "error";

export interface PingServerHealthOptions {
  fetchFn?: typeof fetch;
  onStatus?: (status: ServerWarmupStatus) => void;
  wakeDelayMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  setTimer?: (cb: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

const DEFAULT_WAKE_DELAY_MS = 1_500;
const DEFAULT_HEALTH_TIMEOUT_MS = 60_000;

// >>> HEALTH PRE-WARM
export async function pingServerHealth(
  serverUrl: string,
  options: PingServerHealthOptions = {},
): Promise<ServerWarmupStatus> {
  const trimmed = serverUrl.trim();
  if (trimmed.length === 0) {
    return "idle";
  }

  const { httpBase } = deriveServerUrls(trimmed);
  const fetchFn = options.fetchFn ?? fetch;
  const wakeDelayMs = options.wakeDelayMs ?? DEFAULT_WAKE_DELAY_MS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_HEALTH_TIMEOUT_MS;
  const setTimer = options.setTimer ?? ((cb, ms) => setTimeout(cb, ms));
  const clearTimer =
    options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let settled = false;
  const wakeTimer = setTimer(() => {
    if (!settled && !options.signal?.aborted) {
      options.onStatus?.("waking");
    }
  }, wakeDelayMs);

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combinedSignal =
    options.signal !== undefined
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

  try {
    const response = await fetchFn(`${httpBase}/health`, {
      method: "GET",
      signal: combinedSignal,
    });
    settled = true;
    if (options.signal?.aborted) {
      return "idle";
    }
    const next: ServerWarmupStatus = response.ok ? "ready" : "error";
    options.onStatus?.(next);
    return next;
  } catch {
    settled = true;
    if (options.signal?.aborted) {
      return "idle";
    }
    options.onStatus?.("error");
    return "error";
  } finally {
    clearTimer(wakeTimer);
  }
}

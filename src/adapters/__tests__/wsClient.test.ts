import { describe, expect, it, vi } from "vitest";
import type { RoomConnectionStatus } from "../transport.ts";
import {
  createWsRoomTransport,
  deriveServerUrls,
  type WebSocketLike,
} from "../wsClient.ts";

// >>> MOCK HELPERS
class FakeSocket implements WebSocketLike {
  readyState = 0;
  sent: string[] = [];
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  url: string;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
    this.onclose?.({});
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
}

async function flushMicrotasks() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

// >>> TESTS
describe("deriveServerUrls", () => {
  it("derives httpBase and wsBase from ws, wss, http, https, or bare host", () => {
    expect(deriveServerUrls("ws://192.168.1.5:8787/")).toEqual({
      wsBase: "ws://192.168.1.5:8787",
      httpBase: "http://192.168.1.5:8787",
    });
    expect(deriveServerUrls("https://rooms.example.com")).toEqual({
      wsBase: "wss://rooms.example.com",
      httpBase: "https://rooms.example.com",
    });
  });
});

describe("createWsRoomTransport", () => {
  it("emits waking on slow /health, reconnects immediately on visibilitychange, and resends rejoinToken", async () => {
    const sockets: FakeSocket[] = [];
    const statuses: RoomConnectionStatus[] = [];
    const timers: Array<{ id: number; ms: number; cb: () => void; cleared: boolean }> = [];
    let nextTimerId = 1;
    let triggerVisible: () => void = () => {};
    let resolveHealth!: () => void;
    let storedToken: string | null = "0123456789abcdef0123456789abcdef";

    const transport = createWsRoomTransport({
      serverUrl: "ws://192.168.1.50:8787",
      code: "ab234",
      getRejoinToken: () => storedToken,
      wakeDelayMs: 1_500,
      fetchFn: (async () =>
        await new Promise<Response>((resolve) => {
          resolveHealth = () => resolve(new Response("{}", { status: 200 }));
        })) as typeof fetch,
      createWebSocket: (url) => {
        const sock = new FakeSocket(url);
        sockets.push(sock);
        return sock;
      },
      setTimer: (cb, ms) => {
        const entry = { id: nextTimerId++, ms, cb, cleared: false };
        timers.push(entry);
        return entry.id;
      },
      clearTimer: (handle) => {
        const entry = timers.find((t) => t.id === handle);
        if (entry !== undefined) entry.cleared = true;
      },
      listenVisibility: (onVisible) => {
        triggerVisible = onVisible;
        return () => {};
      },
      listenOnline: () => () => {},
    });

    transport.onStatus((s) => statuses.push(s));
    transport.connect();

    // Trigger slow /health wake timer.
    expect(statuses).toEqual(["connecting"]);
    timers[0]!.cb(); // wakeTimer created on connect
    expect(statuses).toEqual(["connecting", "waking"]);

    resolveHealth();
    await flushMicrotasks();

    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.url).toBe("ws://192.168.1.50:8787/ws?code=AB234");
    sockets[0]!.open();
    expect(statuses.at(-1)).toBe("connected");
    expect(JSON.parse(sockets[0]!.sent[0]!)).toEqual({
      type: "join",
      rejoinToken: storedToken,
    });

    // Simulate phone locking and dropping socket silently.
    sockets[0]!.close();
    expect(statuses.at(-1)).toBe("reconnecting");

    // Unlock phone (visibilitychange) triggers immediate reconnect and resends rejoinToken!
    triggerVisible();
    await flushMicrotasks();
    expect(sockets).toHaveLength(2);
    sockets[1]!.open();
    expect(JSON.parse(sockets[1]!.sent[0]!)).toEqual({
      type: "join",
      rejoinToken: storedToken,
    });

    // Intentional disconnect stops reconnects cleanly.
    const spy = vi.fn();
    transport.onStatus(spy);
    storedToken = null;
    transport.disconnect();
    expect(spy).toHaveBeenCalledWith("closed");
  });
});

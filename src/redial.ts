/**
 * Snowflake proxy pooling + turbotunnel redial, mirroring the Go client's
 * `client/lib/peers.go` + `common/turbotunnel/redialpacketconn.go`.
 *
 * A pool of pre-connected WebRTC DataChannels is kept warm; a "redial packet
 * conn" carries KCP datagrams over whichever DataChannel is currently active,
 * and when that channel dies it dials a fresh one, re-sending the same turbotunnel
 * `ClientID` so the bridge routes the new connection to the same KCP session.
 */
import { TURBOTUNNEL_TOKEN, writeData, EncapsulationReader } from "./encoding";
import type { RawDuplex } from "./snowflake";

export interface PacketTransport {
  /** Incoming de-encapsulated KCP packets (bytes). */
  readable: ReadableStream<Uint8Array>;
  /** Outgoing KCP packets (bytes) to encapsulate and send. */
  writable: WritableStream<Uint8Array>;
  close(): void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let REDIAL_DEBUG = false;

export function setRedialDebug(v: boolean) {
  REDIAL_DEBUG = v;
}

function closeRaw(raw: RawDuplex): void {
  try {
    raw.readable.cancel();
  } catch {
    /* ignore */
  }
  try {
    raw.writable.close();
  } catch {
    /* ignore */
  }
}

/** A FIFO pool of connected Snowflake proxies. */
export class SnowflakePool {
  private queue: RawDuplex[] = [];
  private waiters: ((d: RawDuplex | null) => void)[] = [];
  private stopped = false;

  constructor(public readonly max: number = 2) {}

  get size(): number {
    return this.queue.length;
  }

  /** Add a freshly-connected proxy. Wakes any pending pop(). */
  add(d: RawDuplex): void {
    if (this.stopped) {
      closeRaw(d);
      return;
    }
    const w = this.waiters.shift();
    if (w) w(d);
    else this.queue.push(d);
  }

  /** Return the next available proxy, or wait for one. */
  pop(): Promise<RawDuplex | null> {
    const d = this.queue.shift();
    if (d) return Promise.resolve(d);
    if (this.stopped) return Promise.resolve(null);
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  stop(): void {
    this.stopped = true;
    for (const w of this.waiters) w(null);
    this.waiters = [];
    for (const d of this.queue) closeRaw(d);
    this.queue = [];
  }
}

/**
 * A long-lived packet transport over a sequence of transient raw duplexes.
 * When the active connection errors, it redials via `dialContext` and continues,
 * so the KCP session (which owns its own state) survives proxy churn.
 */
export function redialPacketConn(
  clientID: Uint8Array,
  dialContext: () => Promise<RawDuplex | null>,
): PacketTransport {
  let stopped = false;
  let enqueueIncoming!: (p: Uint8Array) => void;

  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      enqueueIncoming = (p: Uint8Array) => {
        if (REDIAL_DEBUG) console.log(`[sf-redial] kcp-in: ${p.byteLength} bytes`);
        try {
          controller.enqueue(p);
        } catch {
          /* reader already torn down */
        }
      };
    },
    cancel() {
      stopped = true;
    },
  });

  const sendQueue: Uint8Array[] = [];
  const MAX_QUEUE = 512;
  let wakeWriter: (() => void) | null = null;

  const writable = new WritableStream<Uint8Array>({
    write(packet) {
      if (sendQueue.length < MAX_QUEUE) {
        if (REDIAL_DEBUG) console.log(`[sf-redial] kcp-out: ${packet.byteLength} bytes`);
        sendQueue.push(packet);
        wakeWriter?.();
        wakeWriter = null;
      }
      // else: drop, like the Go sendQueue.
    },
  });

  const sendTokenClientID = async (raw: RawDuplex) => {
    const w = raw.writable.getWriter();
    try {
      await w.write(TURBOTUNNEL_TOKEN);
      await w.write(clientID);
    } finally {
      w.releaseLock();
    }
  };

  // Pump one raw duplex until it dies. Returns when the connection is gone.
  const pump = async (raw: RawDuplex): Promise<void> => {
    // Encapsulation framing is per-connection: each new DataChannel is a fresh
    // byte stream (token + client id + encapsulated packets).
    const encReader = new EncapsulationReader();

    await sendTokenClientID(raw).catch(() => {});
    if (stopped) return;

    const reader = raw.readable.getReader();
    const writer = raw.writable.getWriter();
    let alive = true;

    const stop = () => {
      if (!alive) return;
      alive = false;
      wakeWriter?.();
      wakeWriter = null;
      try {
        reader.cancel();
      } catch {
        /* ignore */
      }
      try {
        writer.abort();
      } catch {
        /* ignore */
      }
    };

    const readLoop = (async () => {
      try {
        while (alive) {
          const { value, done } = await reader.read();
          if (done) {
            stop();
            return;
          }
          for (const pkt of encReader.push(value)) enqueueIncoming(pkt);
        }
      } catch {
        stop();
      }
    })();

    const writeLoop = (async () => {
      try {
        while (alive) {
          if (sendQueue.length > 0) {
            const pkt = sendQueue.shift()!;
            await writer.write(writeData(pkt));
          } else {
            await new Promise<void>((resolve) => {
              wakeWriter = resolve;
            });
          }
        }
      } catch {
        stop();
      }
    })();

    await Promise.all([readLoop, writeLoop]);
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
    try {
      writer.releaseLock();
    } catch {
      /* ignore */
    }
  };

  const run = async () => {
    let n = 0;
    while (!stopped) {
      const raw = await dialContext().catch(() => null);
      if (raw == null) {
        if (stopped) break;
        await sleep(1000);
        continue;
      }
      n++;
      if (REDIAL_DEBUG) console.log(`[sf-redial] connection #${n} active`);
      await pump(raw);
      if (REDIAL_DEBUG) console.log(`[sf-redial] connection #${n} dead`);
    }
  };
  void run();

  return {
    readable,
    writable,
    close() {
      stopped = true;
      wakeWriter?.();
      wakeWriter = null;
    },
  };
}

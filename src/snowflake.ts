/**
 * Snowflake client transport: turbotunnel + KCP + smux over a pool of WebRTC
 * DataChannels, with redial. Reproduces the Go client's stack:
 *
 *   smux stream  (reliable byte stream handed to Tor/Arti)
 *     over KCP   (reliable transport, kcp-go compatible wire format)
 *     over redial packet conn (survives individual proxy disconnects)
 *     over turbotunnel encapsulation framing
 *     over a pool of raw byte duplexes (WebRTC DataChannels).
 */
import { KcpDuplex } from "@hazae41/kcp";
import { SmuxDuplex } from "@hazae41/smux";
import { Opaque, Writable } from "@hazae41/binary";
import { newClientID } from "./encoding";
import { redialPacketConn } from "./redial";

export interface RawDuplex {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
}

export interface SnowflakeStream {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  close(): Promise<void>;
}

function chunkToBytes(chunk: unknown): Uint8Array {
  if (chunk instanceof Opaque) return chunk.bytes;
  return Writable.writeToBytesOrThrow(chunk as Writable);
}

let DEBUG = false;

export function setSnowflakeDebug(v: boolean) {
  DEBUG = v;
}

/**
 * Open a Snowflake stream. `dialContext` returns a freshly-connected raw byte
 * duplex (a WebRTC DataChannel) each time it is called; the redial layer sends
 * the turbotunnel token + a fixed client id over each, and layers KCP and smux
 * on top, returning the top-level smux stream.
 */
export function openSnowflakeStream(
  dialContext: () => Promise<RawDuplex | null>,
): SnowflakeStream {
  const clientID = newClientID();

  const transport = redialPacketConn(clientID, dialContext);

  const kcp = new KcpDuplex({
    conversation: crypto.getRandomValues(new Uint32Array(1))[0],
    // Retransmit in-flight segments for up to a minute: the redial layer can
    // take several seconds to dial a fresh proxy, and the default 3s give-up
    // is too short to survive a proxy handoff.
    lowDelay: 1000,
    highDelay: 60_000,
  });

  const smux = new SmuxDuplex({ stream: 3 });

  // smux <-> kcp
  smux.inner.readable.pipeTo(kcp.outer.writable).catch((e) => {
    if (DEBUG) console.log("[sf] pipe smux->kcp error:", e);
  });
  kcp.outer.readable.pipeTo(smux.inner.writable).catch((e) => {
    if (DEBUG) console.log("[sf] pipe kcp->smux error:", e);
  });

  // kcp <-> transport (serialize KCP segments to bytes / wrap bytes as Opaque;
  // the encapsulation framing happens inside the redial packet conn).
  const serialize = new TransformStream<Writable, Uint8Array>({
    transform(chunk, controller) {
      controller.enqueue(Writable.writeToBytesOrThrow(chunk));
    },
  });
  const deserialize = new TransformStream<Uint8Array, Opaque>({
    transform(chunk, controller) {
      controller.enqueue(new Opaque(chunk as Uint8Array));
    },
  });

  kcp.inner.readable
    .pipeThrough(serialize)
    .pipeTo(transport.writable)
    .catch((e) => {
      if (DEBUG) console.log("[sf] pipe kcp->transport error:", e);
    });
  transport.readable
    .pipeThrough(deserialize)
    .pipeTo(kcp.inner.writable)
    .catch((e) => {
      if (DEBUG) console.log("[sf] pipe transport->kcp error:", e);
    });

  // Expose the smux stream as a plain byte duplex.
  const readable = smux.outer.readable.pipeThrough(
    new TransformStream<Writable, Uint8Array>({
      transform(chunk, controller) {
        const bytes = chunkToBytes(chunk);
        if (DEBUG) console.log(`[sf] smux->app: chunk ${bytes.byteLength}`);
        controller.enqueue(bytes);
      },
    }),
  );

  const toOpaque = new TransformStream<Uint8Array, Opaque>({
    transform(chunk, controller) {
      if (DEBUG) console.log(`[sf] smux<-app: chunk ${chunk.byteLength}`);
      controller.enqueue(new Opaque(chunk as Uint8Array));
    },
  });
  toOpaque.readable.pipeTo(smux.outer.writable).catch((e) => {
    if (DEBUG) console.log("[sf] pipe app->smux error:", e);
  });

  return {
    readable,
    writable: toOpaque.writable,
    close: async () => {
      smux.close();
      kcp.close();
      transport.close();
    },
  };
}

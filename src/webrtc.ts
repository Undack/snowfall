/**
 * WebRTC connection to a Snowflake volunteer proxy, via the broker.
 * Returns the ordered reliable DataChannel bridged to WHATWG byte streams.
 */
import type { RawDuplex } from "./snowflake";
import { rendezvous, type BrokerConfig } from "./broker";

export interface WebrtcConfig extends BrokerConfig {
  /** STUN server URLs, e.g. ["stun:stun.l.google.com:19302"]. */
  iceServers?: string[];
  /** Timeout for the whole rendezvous + datachannel-open, in ms. */
  timeoutMs?: number;
  /** Number of rendezvous attempts (broker poll matching is racy). */
  maxAttempts?: number;
  /** Delay between rendezvous attempts, in ms. */
  retryDelayMs?: number;
  /** Number of Snowflake proxies to keep warm (for redial resilience). */
  poolSize?: number;
}

function waitForIceGatheringComplete(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    pc.addEventListener("icegatheringstatechange", () => {
      if (pc.iceGatheringState === "complete") resolve();
    });
  });
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export async function openWebrtcDataChannel(cfg: WebrtcConfig): Promise<RawDuplex> {
  const timeoutMs = cfg.timeoutMs ?? 30_000;

  const pc = new RTCPeerConnection({
    iceServers: (cfg.iceServers ?? []).map((urls) => ({ urls })),
  });

  const label = "snowflake-" +
    Array.from(crypto.getRandomValues(new Uint8Array(8)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  const dc = pc.createDataChannel(label, { ordered: true });

  const dcOpen = new Promise<void>((resolve, reject) => {
    dc.onopen = () => resolve();
    dc.onerror = () => reject(new Error("DataChannel error"));
  });

  // Non-trickle ICE: gather all candidates before offering (matches Go client).
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await withTimeout(
    waitForIceGatheringComplete(pc),
    timeoutMs,
    "ICE gathering",
  );

  const fullOffer = pc.localDescription;
  if (!fullOffer) throw new Error("no local description after ICE gathering");

  const answerSdp = await withTimeout(
    rendezvous(cfg, fullOffer.sdp),
    timeoutMs,
    "broker rendezvous",
  );
  await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });

  await withTimeout(dcOpen, timeoutMs, "DataChannel open");

  const readable = new ReadableStream<Uint8Array>({
    start(controller) {
      let done = false;
      dc.onmessage = (e) => {
        if (done) return;
        try {
          controller.enqueue(new Uint8Array(e.data as ArrayBuffer));
        } catch {
          /* stream already torn down */
        }
      };
      dc.onclose = () => {
        if (done) return;
        done = true;
        try {
          controller.close();
        } catch {
          /* already closed/errored */
        }
      };
      dc.onerror = () => {
        if (done) return;
        done = true;
        // Treat a DataChannel error as a clean disconnect (the redial layer
        // just dials a fresh proxy), not a fatal stream error.
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
    },
    cancel() {
      dc.close();
      pc.close();
    },
  });

  const writable = new WritableStream<Uint8Array>({
    write(chunk) {
      dc.send(chunk as Uint8Array<ArrayBuffer>);
    },
    close() {
      dc.close();
    },
  });

  return { readable, writable };
}

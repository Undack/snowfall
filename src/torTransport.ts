import { getTorClient } from "./torClient";
import type {
  ProxyTransport,
  RawHeaders,
  TransferrableResponse,
  WebSocketDataType,
} from "@mercuryworkshop/proxy-transports";

const ATTEMPT_TIMEOUT_MS = 60_000;

function withTimeout<T>(p: Promise<T>, ms: number, message = "Tor request timed out"): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Scramjet `ProxyTransport` that routes every request through the in-page
 * Tor/WASM client instead of a Wisp/bare server. Idempotent requests retry on
 * transient failures (slow Snowflake circuit establishment).
 */
export class TorTransport implements ProxyTransport {
  ready = true;
  private inFlight = 0;

  constructor(
    private onActivity?: (inFlight: number) => void,
    private onStatus?: (message: string) => void,
  ) {}

  async init() {}

  async request(
    remote: URL,
    method: string,
    body: BodyInit | null,
    headers: RawHeaders,
    signal: AbortSignal | undefined,
  ): Promise<TransferrableResponse> {
    this.inFlight++;
    this.onActivity?.(this.inFlight);
    const host = remote.hostname;
    try {
      const client = await getTorClient();
      const h = new Headers();
      for (const [k, v] of headers) h.append(k, v);

      const idempotent = method === "GET" || method === "HEAD";
      const maxAttempts = idempotent ? 3 : 1;
      let lastError: unknown;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await withTimeout(
            (async () => {
              const resp = await client.fetch(remote.href, { method, headers: h, body, signal });
              const arr = await resp.arrayBuffer();
              const rawHeaders: RawHeaders = [];
              resp.headers.forEach((v, k) => rawHeaders.push([k, v]));
              return {
                body: arr,
                headers: rawHeaders,
                status: resp.status,
                statusText: resp.statusText,
              } as TransferrableResponse;
            })(),
            ATTEMPT_TIMEOUT_MS,
          );
        } catch (e) {
          lastError = e;
          if (attempt < maxAttempts) {
            this.onStatus?.(`Retrying ${host} (${attempt + 1}/${maxAttempts})…`);
            await sleep(1500 * attempt);
          }
        }
      }
      this.onStatus?.(`Failed to load ${host}: ${(lastError as Error)?.message ?? lastError}`);
      throw lastError;
    } finally {
      this.inFlight--;
      this.onActivity?.(this.inFlight);
    }
  }

  connect(
    _url: URL,
    _protocols: string[],
    _requestHeaders: RawHeaders,
    _onopen: (protocol: string, extensions: string) => void,
    _onmessage: (data: WebSocketDataType) => void,
    _onclose: (code: number, reason: string) => void,
    _onerror: (error: string) => void,
  ): [(data: WebSocketDataType) => void, (code: number, reason: string) => void] {
    throw new Error("WebSocket not supported");
  }
}

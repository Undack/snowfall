/**
 * Tor-over-Snowflake client wrapper. Loads the WASM once, configures the
 * Snowflake bridge + IndexedDB storage, bootstraps (with progress), and exposes
 * a singleton `fetch()`.
 */
import initWasm, {
  init,
  TorClient as WasmTorClient,
  TorClientOptions,
  setLogCallback,
  type TorStorage,
} from "../vendor/tor-js/tor_js.js";
import { dial } from "./index";
import { createIndexedDbStorage } from "./storage";
import {
  SNOWFLAKE_BRIDGE_LINE,
  SNOWFLAKE_POOL_SIZE,
  WEBRTC_TIMEOUT_MS,
} from "./config";

export interface BootstrapStatus {
  /** 0..1 fraction of bootstrap progress. */
  percent: number;
  /** Human-readable status, e.g. "15%: connecting successfully…". */
  description: string;
}

export type StatusListener = (status: BootstrapStatus) => void;

/** The subset of the WASM TorClient API the app uses (fetch is hidden from the
 * generated .d.ts via skip_typescript, so we declare it here). */
export interface TorClientLike {
  fetch(url: string, init?: unknown): Promise<Response>;
  ready(): Promise<void>;
  close(): Promise<void>;
}

let clientPromise: Promise<TorClientLike> | null = null;
let wasmReady = false;

const MAX_BOOTSTRAP_ATTEMPTS = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Return the shared Tor client, bootstrapping on first call. */
export function getTorClient(onStatus?: StatusListener): Promise<TorClientLike> {
  if (!clientPromise) {
    clientPromise = bootstrap(onStatus).catch((e) => {
      // Reset so a later call (or the Retry button) starts a fresh bootstrap.
      clientPromise = null;
      throw e;
    });
  }
  return clientPromise;
}

async function bootstrap(onStatus?: StatusListener): Promise<TorClientLike> {
  if (!wasmReady) {
    await initWasm();
    init("info");
    setLogCallback((level: string, target: string, message: string) => {
      if (level === "error" || level === "warn") console.warn(`[${level}] ${target}: ${message}`);
      else console.log(`[${level}] ${target}: ${message}`);
    });
    wasmReady = true;
  }

  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_BOOTSTRAP_ATTEMPTS; attempt++) {
    try {
      return await createClient(onStatus);
    } catch (e) {
      lastError = e;
      console.error(`[tor] bootstrap attempt ${attempt}/${MAX_BOOTSTRAP_ATTEMPTS} failed:`, e);
      if (attempt < MAX_BOOTSTRAP_ATTEMPTS) {
        onStatus?.({
          percent: 0,
          description: `Connection failed — retrying (${attempt}/${MAX_BOOTSTRAP_ATTEMPTS})…`,
        });
        await sleep(2000 * attempt);
      }
    }
  }
  throw lastError;
}

async function createClient(onStatus?: StatusListener): Promise<TorClientLike> {
  const connect = () => {
    throw new Error("direct TCP should not be used in bridge mode");
  };

  const storage = createIndexedDbStorage();

  const options = new TorClientOptions(connect)
    .withStorage(storage as unknown as TorStorage)
    .withOnBootstrapStatus((percent: number, description: string) => {
      onStatus?.({ percent, description });
    })
    .withSnowflake(
      async (settingsJson: string) => {
        const s = JSON.parse(settingsJson) as {
          url: string;
          ice: string[];
          fingerprint: string;
        };
        console.log(`[snowflake] dialing broker ${s.url}`);
        try {
          const stream = await dial({
            url: s.url,
            fingerprint: s.fingerprint,
            iceServers: s.ice,
            timeoutMs: WEBRTC_TIMEOUT_MS,
            maxAttempts: 10,
            poolSize: SNOWFLAKE_POOL_SIZE,
          });
          console.log("[snowflake] connected to a proxy");
          return stream;
        } catch (e) {
          console.error("[snowflake] dial failed:", e);
          throw e;
        }
      },
      SNOWFLAKE_BRIDGE_LINE,
    );

  const client = await WasmTorClient.create(options);
  return client as unknown as TorClientLike;
}

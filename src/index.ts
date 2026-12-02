import { openWebrtcDataChannel, type WebrtcConfig } from "./webrtc";
import { openSnowflakeStream, type SnowflakeStream } from "./snowflake";
import { SnowflakePool } from "./redial";

export { type SnowflakeStream } from "./snowflake";
export { type WebrtcConfig } from "./webrtc";
export { type BrokerConfig } from "./broker";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Establish a Snowflake connection end to end: broker rendezvous, a pool of
 * WebRTC connections to volunteer proxies, and turbotunnel + KCP + smux on top
 * (with redial when a proxy disconnects). Returns the reliable byte stream
 * (the smux stream) that Tor/Arti would speak over.
 */
export async function dial(cfg: WebrtcConfig): Promise<SnowflakeStream> {
  const pool = new SnowflakePool(cfg.poolSize ?? 2);
  let stopped = false;
  let inFlight = 0;

  // Background collector: keep the pool topped up to `poolSize`. Collecting
  // concurrently so the pool fills quickly and redial latency stays low.
  const collectOne = async () => {
    while (!stopped) {
      if (pool.size + inFlight < pool.max) {
        inFlight++;
        try {
          const raw = await openWebrtcDataChannel(cfg);
          if (!stopped) pool.add(raw);
        } catch {
          // broker had no proxy / rendezvous failed; retry shortly.
          await sleep(1000);
        } finally {
          inFlight--;
        }
      } else {
        await sleep(200);
      }
    }
  };
  for (let i = 0; i < pool.max; i++) void collectOne();

  const stream = openSnowflakeStream(() => pool.pop());

  const originalClose = stream.close.bind(stream);
  stream.close = async () => {
    stopped = true;
    pool.stop();
    await originalClose();
  };

  return stream;
}

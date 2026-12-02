// Browser polyfill: @hazae41/cursor@2.0.7 (pinned via override) references the
// Node `Buffer` global, which is absent in browsers. Provide it from `buffer`.
// Must be imported first (before anything that touches the KCP/smux code).
import { Buffer } from "buffer";

(globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;

export {};

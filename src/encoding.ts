/**
 * Snowflake turbotunnel encoding primitives, ported byte-for-byte from
 * `common/turbotunnel/consts.go` and `common/encapsulation/encapsulation.go`.
 */

/** Magic prefix that opts a connection into turbotunnel mode. */
export const TURBOTUNNEL_TOKEN = new Uint8Array([
  0x12, 0x93, 0x60, 0x5d, 0x27, 0x81, 0x75, 0xf5,
]);

/** A client session identifier (8 random bytes), as in turbotunnel.ClientID. */
export function newClientID(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(8));
}

/** Maximum length that fits in a 3-byte encapsulation length prefix. */
export const MAX_ENCAPSULATION_LENGTH = 0xfffff; // 1048575

/**
 * Build the length prefix for a data chunk. The "d" bit (0x80) is set for data,
 * the "c" bit (0x40) marks a continuation byte.
 */
export function dataPrefixForLength(n: number): Uint8Array {
  if ((n & 0x3f) === n) {
    return Uint8Array.of(0x80 | (n & 0x3f));
  }
  if (((n >> 7) & 0x3f) === n >> 7) {
    return Uint8Array.of(0xc0 | ((n >> 7) & 0x3f), n & 0x7f);
  }
  if (((n >> 14) & 0x3f) === n >> 14) {
    return Uint8Array.of(
      0xc0 | ((n >> 14) & 0x3f),
      0x80 | ((n >> 7) & 0x7f),
      n & 0x7f,
    );
  }
  throw new Error("length prefix is too long");
}

/** Encode a data chunk: length prefix followed by the raw bytes. */
export function writeData(data: Uint8Array): Uint8Array {
  const prefix = dataPrefixForLength(data.length);
  const out = new Uint8Array(prefix.length + data.length);
  out.set(prefix, 0);
  out.set(data, prefix.length);
  return out;
}

/**
 * Streaming decoder for the encapsulation format. Feed it arbitrary byte chunks
 * (e.g. WebRTC DataChannel messages); it emits the de-encapsulated data chunks,
 * skipping over any padding chunks.
 */
export class EncapsulationReader {
  private buffer: Uint8Array = new Uint8Array(0);
  private offset = 0;

  /** Append incoming bytes and return any complete data chunks. */
  push(chunk: Uint8Array): Uint8Array[] {
    this.#compact();
    const next = new Uint8Array(this.buffer.length - this.offset + chunk.length);
    next.set(this.buffer.subarray(this.offset), 0);
    next.set(chunk, this.buffer.length - this.offset);
    this.buffer = next;
    this.offset = 0;

    const out: Uint8Array[] = [];
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const parsed = this.#tryReadOne();
      if (parsed === null) break;
      if (parsed !== undefined) out.push(parsed);
    }
    this.#compact();
    return out;
  }

  /**
   * Try to read one chunk. Returns:
   *  - Uint8Array for a complete data chunk,
   *  - undefined for a complete padding chunk (skipped),
   *  - null when more input is needed.
   */
  #tryReadOne(): Uint8Array | undefined | null {
    const buf = this.buffer;
    const off = this.offset;
    if (buf.length - off < 1) return null;

    let i = 0;
    let b = buf[off + i];
    const isData = (b & 0x80) !== 0;
    let more = (b & 0x40) !== 0;
    let n = b & 0x3f;
    i += 1;
    while (more) {
      if (i >= 3) throw new Error("length prefix is too long");
      if (buf.length - off < i + 1) return null;
      b = buf[off + i];
      more = (b & 0x80) !== 0;
      n = (n << 7) | (b & 0x7f);
      i += 1;
    }
    if (buf.length - off < i + n) return null;

    if (isData) {
      const data = buf.slice(off + i, off + i + n);
      this.offset = off + i + n;
      return data;
    }
    this.offset = off + i + n;
    return undefined;
  }

  #compact(): void {
    if (this.offset > 0) {
      this.buffer = this.buffer.subarray(this.offset);
      this.offset = 0;
    }
  }
}

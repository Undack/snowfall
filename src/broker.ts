/**
 * Snowflake broker rendezvous (client side).
 *
 * Matches `client/lib/rendezvous_http.go` + `common/messages/client.go`:
 *   POST {broker}/client  body: "1.0\n" + JSON({offer, nat, fingerprint})
 *   response: JSON({answer, error})
 */

export interface BrokerConfig {
  /** Broker base URL, e.g. "http://127.0.0.1:8080/". */
  url: string;
  /** Bridge fingerprint to route to, e.g. "2B280B23...". */
  fingerprint: string;
}

export async function rendezvous(
  cfg: BrokerConfig,
  offerSdp: string,
  // The Go client spoofs "unrestricted" on first attempt when its real NAT is
  // unknown (client/lib/rendezvous.go NATPolicy). We do the same, since a
  // browser cannot run the RFC 5780 NAT probe.
  nat = "unrestricted",
): Promise<string> {
  // The "offer"/"answer" fields are JSON-encoded SessionDescriptions
  // ({type, sdp}), matching util.SerializeSessionDescription in the Go client.
  const offer = JSON.stringify({ type: "offer", sdp: offerSdp });
  const body = "1.0\n" + JSON.stringify({ offer, nat, fingerprint: cfg.fingerprint });

  const resp = await fetch(new URL("client", cfg.url), {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body,
  });
  if (!resp.ok) {
    throw new Error(`broker HTTP ${resp.status}`);
  }

  const text = await resp.text();
  let msg: { answer?: string; error?: string };
  try {
    msg = JSON.parse(text);
  } catch {
    throw new Error(`broker malformed response: ${text.slice(0, 200)}`);
  }
  if (msg.error) throw new Error(`broker error: ${msg.error}`);
  if (!msg.answer) throw new Error("broker response missing answer");

  const answer = JSON.parse(msg.answer) as { sdp?: string };
  if (!answer.sdp) throw new Error("broker answer missing sdp");
  return answer.sdp;
}

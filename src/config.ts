/** App configuration. */

/** Public Snowflake bridge line (Tor Project's default bridge). */
export const SNOWFLAKE_BRIDGE_LINE =
  "Bridge snowflake 192.0.2.3:80 2B280B23E1107BB62ABFC40DDCC8824814F80A72 " +
  "fingerprint=2B280B23E1107BB62ABFC40DDCC8824814F80A72 " +
  "url=https://snowflake-broker.torproject.net/ " +
  "ice=stun:stun.l.google.com:19302,stun:stun.antisip.com:3478,stun:stun.bluesip.net:3478,stun:stun.dus.net:3478,stun:stun.epygi.com:3478,stun:stun.sonetel.com:3478,stun:stun.uls.co.za:3478,stun:stun.voipgate.com:3478,stun:stun.voys.nl:3478";

/** Number of Snowflake proxies to keep warm. */
export const SNOWFLAKE_POOL_SIZE = 2;

/** Timeout for a single WebRTC rendezvous, in ms. */
export const WEBRTC_TIMEOUT_MS = 90_000;

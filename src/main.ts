import "./polyfill";
import { getTorClient } from "./torClient";
import { TorTransport } from "./torTransport";
import { Controller, ManagedPlugin, type Frame } from "@mercuryworkshop/scramjet-controller";
import { UrlWatcherPlugin } from "@mercuryworkshop/scramjet-utils";

// Base path (with trailing slash), resolved at runtime so the same build works
// at any deployment path: "/" locally, "/snowfall/" (or any repo name) on
// GitHub Pages, or a custom-domain root. GitHub Pages serves project sites with
// a trailing slash, so `new URL(".", …)` yields the correct directory.
const BASE = new URL(".", location.href).pathname;

const statusEl = document.getElementById("status")!;
const pctEl = document.getElementById("pct")!;
const barFill = document.getElementById("bar-fill")!;
const stateDot = document.getElementById("state-dot")!;
const loadEl = document.getElementById("load")!;
const loadTextEl = document.getElementById("load-text")!;
const urlInput = document.getElementById("url") as HTMLInputElement;
const goBtn = document.getElementById("go") as HTMLButtonElement;
const jsToggleBtn = document.getElementById("js-toggle") as HTMLButtonElement;
const retryBtn = document.getElementById("retry") as HTMLButtonElement;
const installBtn = document.getElementById("install") as HTMLButtonElement;
const content = document.getElementById("content")!;

let ready = false;
let lastUrl: string | null = null;
let jsEnabled = false;
let frame: Frame | null = null;

function setStatus(text: string, pct?: number) {
  statusEl.textContent = text;
  if (pct != null) {
    const p = Math.round(pct * 100);
    pctEl.textContent = `${p}%`;
    barFill.style.width = `${p}%`;
  }
}

function setState(s: "boot" | "ready" | "error") {
  stateDot.className = s === "ready" ? "ready" : s === "error" ? "error" : "";
}

function showRetry(show: boolean) {
  retryBtn.hidden = !show;
}

// --- Load-progress indicator -------------------------------------------------

let inFlight = 0;
let loadStart = 0;
let loadTimer: number | undefined;

function updateLoad() {
  if (inFlight > 0) {
    loadEl.hidden = false;
    loadTextEl.textContent = `${inFlight} req · ${((performance.now() - loadStart) / 1000).toFixed(1)}s`;
    if (loadTimer === undefined) {
      loadTimer = window.setInterval(() => {
        if (inFlight === 0) return;
        loadTextEl.textContent = `${inFlight} req · ${((performance.now() - loadStart) / 1000).toFixed(1)}s`;
      }, 200);
    }
  } else {
    loadEl.hidden = true;
    if (loadTimer !== undefined) {
      clearInterval(loadTimer);
      loadTimer = undefined;
    }
  }
}

function onTransportActivity(n: number) {
  if (n > 0 && inFlight === 0) loadStart = performance.now();
  inFlight = n;
  updateLoad();
}

// --- JS-off plugin -----------------------------------------------------------
// With JS disabled we strip <script> and inline handlers from HTML documents so
// no code (including Scramjet's injected runtime) executes.

function stripScripts(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<script\b[^>]*\/>/gi, "")
    .replace(/\son[a-z][\w-]*\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, "");
}

class NoScriptPlugin extends ManagedPlugin {
  constructor() {
    super("tor-noscript", []);
  }
  install(f: Frame) {
    super.install(f);
    this.tap(f.hooks.fetch.response, (context: { parsed?: { destination?: string } }, props: { response?: { body?: unknown } }) => {
      if (jsEnabled) return;
      const dest = context?.parsed?.destination;
      if (dest !== "document" && dest !== "iframe") return;
      const body = props?.response?.body;
      if (typeof body === "string") props.response!.body = stripScripts(body);
    });
  }
}

/** Normalize user input into an absolute URL. `.onion` defaults to http://. */
function normalizeUrl(raw: string): string | null {
  const r = raw.trim();
  if (!r) return null;
  if (/^https?:\/\//i.test(r)) return r;
  if (/\.onion($|[/:])/i.test(r)) return `http://${r}`;
  return `https://${r}`;
}

/** Parse a deep-link target from the URL (`#<url>`, `#url=<url>`, or `?url=<url>`). */
function parseDeepLink(): string | null {
  const hash = location.hash;
  if (hash && hash.length > 1) {
    let h = hash.slice(1);
    if (h.startsWith("url=")) h = h.slice(4);
    try {
      const decoded = decodeURIComponent(h);
      if (normalizeUrl(decoded)) return decoded;
    } catch {
      /* ignore malformed fragment */
    }
  }
  const q = new URLSearchParams(location.search).get("url");
  if (q && normalizeUrl(q)) return q;
  return null;
}

function setJs(enabled: boolean) {
  jsEnabled = enabled;
  jsToggleBtn.textContent = enabled ? "JS: On" : "JS: Off";
  jsToggleBtn.classList.toggle("js-on", enabled);
}

async function getServiceWorker(): Promise<ServiceWorker> {
  const registration = await navigator.serviceWorker.register(BASE + "sw.js");
  await navigator.serviceWorker.ready;
  return navigator.serviceWorker.controller ?? registration.active!;
}

async function clearCookieDb() {
  try {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase("__scramjet_controller");
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  } catch {
    /* ignore */
  }
}

function navigate(url: string) {
  lastUrl = url;
  urlInput.value = url;
  setStatus(`Loading ${url}…`);
  frame?.go(url);
}

async function doFetch(urlOverride?: string) {
  const url = normalizeUrl(urlOverride ?? urlInput.value);
  if (!url) {
    setStatus("Invalid URL");
    return;
  }
  try {
    new URL(url);
  } catch {
    setStatus("Invalid URL");
    return;
  }
  showRetry(false);
  navigate(url);
}

const deepLink = parseDeepLink();
if (deepLink) urlInput.value = deepLink;

// Bootstrap immediately, then build the Scramjet controller + frame.
getTorClient((s) => setStatus(s.description, s.percent)).then(
  async () => {
    await clearCookieDb();
    const sw = await getServiceWorker();
    const controller = new Controller({
      serviceworker: sw,
      transport: new TorTransport(onTransportActivity, (msg) => setStatus(msg)),
      config: {
        prefix: BASE + "~/sj/",
        scramjetPath: BASE + "scramjet/scramjet.js",
        wasmPath: BASE + "scramjet/scramjet.wasm",
        injectPath: BASE + "controller/controller.inject.js",
      },
    });
    await controller.wait();

    content.innerHTML = "";
    const frameEl = document.createElement("iframe");
    content.appendChild(frameEl);
    frame = controller.createFrame(frameEl, {
      plugins: [new NoScriptPlugin(), new UrlWatcherPlugin((url) => {
        lastUrl = url;
        urlInput.value = url;
        setStatus(`Loaded ${url}`);
      })],
    });

    ready = true;
    setState("ready");
    setStatus("Ready — enter a URL to browse through Tor.", 1);
    if (deepLink) void doFetch(deepLink);
  },
  (e) => {
    setState("error");
    setStatus(`Connection failed: ${(e as Error)?.message ?? e}`);
    showRetry(true);
  },
);

goBtn.addEventListener("click", () => void doFetch());
urlInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") void doFetch();
});
retryBtn.addEventListener("click", () => {
  if (!ready) {
    setState("boot");
    setStatus("Reconnecting…", 0);
    getTorClient((s) => setStatus(s.description, s.percent)).then(
      () => {
        ready = true;
        setState("ready");
        setStatus("Ready.", 1);
        if (lastUrl) navigate(lastUrl);
      },
      (err) => {
        setState("error");
        setStatus(`Connection failed: ${(err as Error)?.message ?? err}`);
        showRetry(true);
      },
    );
  } else if (lastUrl) {
    navigate(lastUrl);
  }
});

jsToggleBtn.addEventListener("click", () => {
  if (jsEnabled) {
    setJs(false);
    frame?.reload();
  } else {
    const ok = confirm(
      "Enabling JavaScript runs code from the site you're browsing, which can deanonymize you. Enable anyway?",
    );
    if (!ok) return;
    setJs(true);
    frame?.reload();
  }
});

// --- PWA -------------------------------------------------------------------
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register(BASE + "sw.js").catch((e) => {
    console.warn("[pwa] service worker registration skipped:", e);
  });
}

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e as BeforeInstallPromptEvent;
  installBtn.hidden = false;
});
installBtn.addEventListener("click", async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  installBtn.hidden = true;
});
window.addEventListener("appinstalled", () => {
  installBtn.hidden = true;
});

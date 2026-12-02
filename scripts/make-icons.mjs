// One-off: rasterize public/icons/icon.svg into icon-192.png + icon-512.png.
import { chromium } from "playwright";
import fs from "node:fs";

const svg = fs.readFileSync(new URL("../public/icons/icon.svg", import.meta.url), "utf8");
const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
const html = `<!doctype html><html><body style="margin:0"><img src="${dataUrl}" style="width:100vw;height:100vh;display:block"/></body></html>`;

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  for (const size of [512, 192]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(html);
    const buf = await page.screenshot({ type: "png" });
    fs.writeFileSync(new URL(`../public/icons/icon-${size}.png`, import.meta.url), buf);
    console.log(`icon-${size}.png written (${buf.length} bytes)`);
  }
} finally {
  await browser.close();
}

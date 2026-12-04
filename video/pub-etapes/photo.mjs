// Visuel « grande photo » (4 déc. 2026, test décidé par Tao) : la maison en plein cadre, sans prix ni bouton,
// seulement « Visitez wooplans.com » en bas à gauche, comme les pubs de mi-novembre (9 % de clics sur V3-017).
// Le prix, le -50 % et le bonus sont dans le texte de la pub, pas sur l'image.
// Usage : node photo.mjs <CODE> [CODE…]  →  out-photo/<CODE>.jpg (1200 × 675), à partir de rendus/<CODE>.webp
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname);
const fonts = path.resolve(here, "../../src/app/fonts");
const codes = process.argv.slice(2);
if (!codes.length) throw new Error("usage : node photo.mjs <CODE>…");
const out = path.join(here, "out-photo");
fs.mkdirSync(out, { recursive: true });

const b64 = (f) => fs.readFileSync(f).toString("base64");
const font = (w) => `@font-face{font-family:M;font-weight:${w};src:url(data:font/woff2;base64,${b64(path.join(fonts, `montserrat-latin-${w}-normal.woff2`))}) format("woff2")}`;
const maison = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></svg>`;

const html = (code) => `<!doctype html><html><head><meta charset="utf-8"><style>
${font(700)}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:675px;overflow:hidden;position:relative;font-family:M,sans-serif;background:#000}
img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.badge{position:absolute;left:28px;bottom:28px;display:flex;align-items:center;gap:10px;background:rgba(13,59,58,.92);color:#fff;
  border:2px solid rgba(255,255,255,.35);border-radius:999px;padding:12px 26px 12px 18px;font-weight:700;font-size:30px;box-shadow:0 4px 14px rgba(0,0,0,.35)}
</style></head><body><img src="data:image/webp;base64,${b64(path.join(here, "rendus", `${code}.webp`))}">
<span class="badge">${maison}Visitez wooplans.com</span></body></html>`;

const browser = await chromium.launch();
for (const code of codes) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 675 }, deviceScaleFactor: 1 });
  await page.setContent(html(code), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(out, `${code}.jpg`), type: "jpeg", quality: 92 });
  await page.close();
  console.log(`out-photo/${code}.jpg`);
}
await browser.close();

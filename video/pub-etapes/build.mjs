// Visuels de la campagne « fiche en 2 étapes » (4:5, 1080 × 1350) : rendu du modèle, sans prix, bouton « Télécharger son plan et devis ».
// Usage : node build.mjs  →  out/<code>.jpg
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const fonts = path.resolve(here, "../../src/app/fonts");
// « node build.mjs prix » : variante avec le prix (19 000 FCFA) au-dessus du bouton, sortie dans out-prix/.
const PRIX = process.argv.includes("prix");
// « node build.mjs leger » : visuel allégé (1er déc. 2026, campagne par pays) : grande photo, badge -50 %, prix barré, gros bouton.
const LEGER = process.argv.includes("leger");
const OUT = LEGER ? "out-leger" : PRIX ? "out-prix" : "out";
const MODELES = [
  ["V3-037", "Villa", 3, 164, "Plain-pied"],
  ["V4-005", "Villa", 4, 201, "Plain-pied"],
  ["D4-040", "Duplex", 4, 155, "R+1"],
  ["V3-018", "Villa", 3, 127, "Plain-pied"],
  ["V3-017", "Villa", 3, 120, "Plain-pied"],
  ["D4-034", "Duplex", 4, 143, "R+1"],
  ["D5-012", "Duplex", 5, 234, "R+1"],
  ["V4-036", "Villa", 4, 233, "Plain-pied"],
  ["V3-014", "Villa", 3, 201, "Plain-pied"],
  ["V4-032", "Villa", 4, 177, "Plain-pied"],
  ["V3-025", "Villa", 3, 108, "Plain-pied"],
  ["V3-009", "Villa", 3, 127, "Plain-pied"],
  ["D4-043", "Duplex", 4, 318, "R+1"],
  ["D4-019", "Duplex", 4, 338, "R+1"],
];
const b64 = (f) => fs.readFileSync(f).toString("base64");
const logo = `data:image/png;base64,${b64(path.join(here, "wooplans-logo-white.png"))}`;
const font = (w) => `@font-face{font-family:M;font-weight:${w};src:url(data:font/woff2;base64,${b64(path.join(fonts, `montserrat-latin-${w}-normal.woff2`))}) format("woff2")}`;
const page = ([code, type, ch, m2, niv]) => `<!doctype html><html><head><meta charset="utf-8"><style>
${font(600)}${font(700)}${font(800)}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1350px;background:#0d3b3a;font-family:M,Inter,sans-serif;color:#fff;display:flex;flex-direction:column;overflow:hidden}
.top{padding:34px 60px 26px;text-align:center}
.logo{height:34px;opacity:.95}
h1{font-weight:800;font-size:64px;white-space:nowrap;line-height:1.02;color:#E7C36C;letter-spacing:-1px;margin-top:14px}
.sub{font-weight:700;font-size:38px;margin-top:12px}
.photo{position:relative;height:610px;background:#000 url(data:image/webp;base64,${b64(path.join(here, "rendus", code + ".webp"))}) center/cover}
.pill{position:absolute;left:32px;top:26px;background:rgba(13,59,58,.92);border-radius:16px;padding:12px 22px;font-weight:700;font-size:32px}
.bas{flex:1;padding:30px 60px 34px;display:flex;flex-direction:column;align-items:center}
.etape{font-weight:700;font-size:26px;letter-spacing:3px;text-transform:uppercase;color:#E7C36C}
ul{list-style:none;margin-top:16px;align-self:stretch;padding-left:70px}
li{font-family:Inter,sans-serif;font-weight:500;font-size:34px;line-height:1.5}
li b{color:#E7C36C;margin-right:16px}
.cta{margin-top:26px;width:100%;background:#F08A2E;color:#1E2933;border-radius:999px;text-align:center;font-weight:800;font-size:48px;padding:30px 20px;box-shadow:0 10px 0 #b8611a}
.prix{margin-top:18px;font-weight:800;font-size:30px;color:#E7C36C}.prix small{font-size:28px;font-weight:700;color:#fff;opacity:.85;margin-right:6px}.prix span{font-size:64px;color:#fff;letter-spacing:-1px}
.note{margin-top:22px;font-family:Inter,sans-serif;font-size:27px;color:rgba(255,255,255,.75)}
</style></head><body>
<div class="top"><img class="logo" src="${logo}"><h1>VOUS AVEZ UN TERRAIN ?</h1><p class="sub">Commencez par le plan et le devis</p></div>
<div class="photo"><span class="pill">${type} · ${ch} chambres · ${m2} m² · ${niv}</span></div>
<div class="bas"><p class="etape">Modèle ${code}</p>
<ul><li><b>✓</b>Le plan coté de chaque pièce</li><li><b>✓</b>Le coût de construction, poste par poste</li><li><b>✓</b>La taille de terrain qu'il vous faut</li></ul>
${PRIX ? `<p class="prix"><small>à partir de</small> <span>19 000</span> FCFA</p>` : ""}<div class="cta">Télécharger son plan et devis</div>
<p class="note">PDF sur votre téléphone · Mobile Money · wooplans.com</p></div>
</body></html>`;
const leger = ([code, type, ch, m2, niv]) => `<!doctype html><html><head><meta charset="utf-8"><style>
${font(600)}${font(700)}${font(800)}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1350px;background:#0d3b3a;font-family:M,Inter,sans-serif;color:#fff;display:flex;flex-direction:column;overflow:hidden}
.photo{position:relative;height:800px;background:#000 url(data:image/webp;base64,${b64(path.join(here, "rendus", code + ".webp"))}) left center/cover}
.logo{position:absolute;left:36px;top:34px;height:48px;filter:drop-shadow(0 2px 6px rgba(0,0,0,.6))}
.badge{position:absolute;right:36px;top:28px;background:#E53935;color:#fff;border-radius:999px;padding:14px 30px;font-weight:800;font-size:46px;box-shadow:0 6px 18px rgba(0,0,0,.35)}
.pill{position:absolute;right:36px;bottom:30px;background:rgba(13,59,58,.92);border-radius:16px;padding:12px 24px;font-weight:700;font-size:34px}
.bas{flex:1;padding:34px 60px 40px;display:flex;flex-direction:column;align-items:center;justify-content:space-between}
h1{font-weight:800;font-size:58px;line-height:1.05;text-align:center;letter-spacing:-1px}
.prix{display:flex;align-items:baseline;gap:22px}
.barre{font-weight:700;font-size:40px;color:rgba(255,255,255,.6);text-decoration:line-through}
.vrai{font-weight:800;font-size:84px;color:#E7C36C;letter-spacing:-2px}.vrai small{font-size:40px;letter-spacing:0}
.cta{width:100%;background:linear-gradient(180deg,#FF8A1F,#FF5A00);color:#fff;border:5px solid #FFE08A;border-radius:999px;text-align:center;font-weight:800;font-size:45px;white-space:nowrap;padding:34px 16px;box-shadow:0 10px 0 #a33a00,0 0 40px rgba(255,138,31,.55);text-shadow:0 3px 0 rgba(0,0,0,.25);letter-spacing:-.5px}.cta b{display:inline-block;margin-left:14px}
</style></head><body>
<div class="photo"><img class="logo" src="${logo}"><span class="badge">-50 %</span><span class="pill">${type} · ${ch} chambres · ${m2} m²</span></div>
<div class="bas"><h1>Le plan et le devis<br>${type === "Duplex" ? "de ce duplex" : "de cette villa"}</h1>
<p class="prix"><span class="barre">38 000</span><span class="vrai">19 000 <small>FCFA</small></span></p>
<div class="cta">TÉLÉCHARGER LE PLAN ET DEVIS<b>➜</b></div></div>
</body></html>`;
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
fs.mkdirSync(path.join(here, OUT), { recursive: true });
for (const m of MODELES) {
  await p.setContent(LEGER ? leger(m) : page(m), { waitUntil: "load" });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(here, OUT, `${m[0]}.jpg`), type: "jpeg", quality: 90 });
  console.log(m[0]);
}
await browser.close();

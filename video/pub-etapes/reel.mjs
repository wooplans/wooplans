// Reels 9:16 (1080 × 1920) de la campagne « fiche en 2 étapes » : même habillage que le visuel allégé
// (-50 %, 38 000 barré, 19 000 FCFA, bouton orange), avec les rendus du modèle qui défilent au rythme de la musique.
// Décision de Tao du 2 déc. 2026 : une vidéo seulement pour les modèles gagnants de la revue par pays.
// Mise en page (2 déc. 2026, demande de Tao) : titre, prix et bouton entre 870 et 1260 px, hors des zones
// que Facebook et Instagram recouvrent dans les Reels (nom du compte, légende, boutons en bas).
// Usage : node reel.mjs <dossier des rendus> <CODE> [CODE…]  →  out-reels/<CODE>.mp4
//   <dossier des rendus>/<CODE>/01.jpg, 02.jpg… (01 = couverture). Musique : Mixkit (licence libre), voir MUSIQUE.
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const here = path.dirname(new URL(import.meta.url).pathname);
const fonts = path.resolve(here, "../../src/app/fonts");
const [rendusDir, ...codes] = process.argv.slice(2);
if (!rendusDir || !codes.length) throw new Error("usage : node reel.mjs <dossier des rendus> <CODE>…");

// Musique Mixkit « Africa » (Arulo), 124 bpm ; à partir de 31,479 s, un temps tombe tous les 0,484 s.
const MUSIQUE = process.env.MUSIQUE || path.resolve(here, "../../../wooplans-studio/assets/music/Africa_Arulo_mixkit-218.mp3");
const DEBUT = 31.479;
const BEAT = 0.484;
const FPS = 30;

const MODELES = {
  "V3-037": ["Villa", 3, 164], "V4-005": ["Villa", 4, 201], "D4-040": ["Duplex", 4, 155], "V3-018": ["Villa", 3, 127],
  "V3-017": ["Villa", 3, 120], "D4-034": ["Duplex", 4, 143], "D5-012": ["Duplex", 5, 234], "V4-036": ["Villa", 4, 233],
  "V4-032": ["Villa", 4, 177], "V3-025": ["Villa", 3, 108], "V3-009": ["Villa", 3, 127], "D4-043": ["Duplex", 4, 318],
  "D4-019": ["Duplex", 4, 338], "D4-033": ["Duplex", 4, 226],
};

// Découpage en temps : 7 vues de 4 temps (une mesure, environ 2 s : Tao trouvait 1 s trop rapide), puis carte de fin de 8 temps.
const PLAN = Array(7).fill(4);
const FIN = 8;
const TOTAL_BEATS = PLAN.reduce((a, b) => a + b, 0) + FIN;
const DUREE = TOTAL_BEATS * BEAT;

const b64 = (f) => fs.readFileSync(f).toString("base64");
const logo = `data:image/png;base64,${b64(path.join(here, "wooplans-logo-white.png"))}`;
const font = (w) => `@font-face{font-family:M;font-weight:${w};src:url(data:font/woff2;base64,${b64(path.join(fonts, `montserrat-latin-${w}-normal.woff2`))}) format("woff2")}`;

const html = (code, images) => {
  const [type, ch, m2] = MODELES[code];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${font(600)}${font(700)}${font(800)}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1920px;background:#0d3b3a;font-family:M,Inter,sans-serif;color:#fff;overflow:hidden;position:relative}
.photo{position:absolute;left:0;top:0;width:1080px;height:840px;overflow:hidden;background:#000}
.slide{position:absolute;inset:0;overflow:hidden;will-change:transform}
.slide img{position:absolute;top:0;height:100%;width:auto;max-width:none}
.ombre{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35) 0,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 78%,rgba(13,59,58,.9) 100%)}
.flash{position:absolute;inset:0;background:#fff;opacity:0}
.logo{position:absolute;left:40px;top:200px;height:56px;filter:drop-shadow(0 2px 6px rgba(0,0,0,.6))}
.badge{position:absolute;right:40px;top:190px;background:#E53935;color:#fff;border-radius:999px;padding:16px 34px;font-weight:800;font-size:54px;box-shadow:0 6px 18px rgba(0,0,0,.35)}
.pill{position:absolute;right:40px;top:755px;background:rgba(13,59,58,.92);border-radius:16px;padding:12px 26px;font-weight:700;font-size:38px}
.bas{position:absolute;left:0;right:0;top:868px;padding:0 60px;display:flex;flex-direction:column;align-items:center;gap:22px}
h1{font-weight:800;font-size:58px;line-height:1.05;text-align:center;letter-spacing:-1px}
.prix{display:flex;align-items:baseline;gap:24px}
.barre{font-weight:700;font-size:46px;color:rgba(255,255,255,.6);text-decoration:line-through}
.vrai{font-weight:800;font-size:88px;color:#E7C36C;letter-spacing:-2px}.vrai small{font-size:44px;letter-spacing:0}
.cta{width:100%;background:linear-gradient(180deg,#FF8A1F,#FF5A00);color:#fff;border:5px solid #FFE08A;border-radius:999px;text-align:center;font-weight:800;font-size:47px;white-space:nowrap;padding:32px 16px;box-shadow:0 10px 0 #a33a00,0 0 40px rgba(255,138,31,.55);text-shadow:0 3px 0 rgba(0,0,0,.25);letter-spacing:-.5px}.cta b{display:inline-block;margin-left:14px}
.note{font-family:Inter,sans-serif;font-weight:500;font-size:32px;color:rgba(255,255,255,.8)}
.plus{list-style:none;margin-top:26px;align-self:stretch;padding-left:90px}.plus li{font-family:Inter,sans-serif;font-weight:500;font-size:34px;line-height:1.55;color:rgba(255,255,255,.85)}.plus b{color:#E7C36C;margin-right:16px}
.wm{position:absolute;height:64px;opacity:.22;pointer-events:none}
</style></head><body>
<div class="photo" id="photo"><div class="ombre"></div><div class="flash" id="flash"></div>
<img class="logo" src="${logo}"><span class="badge" id="badge">-50 %</span><span class="pill">${type} · ${ch} chambres · ${m2} m²</span></div>
<div class="bas"><h1>Le plan et le devis<br>${type === "Duplex" ? "de ce duplex" : "de cette villa"}</h1>
<p class="prix"><span class="barre">38 000</span><span class="vrai">19 000 <small>FCFA</small></span></p>
<div class="cta" id="cta">TÉLÉCHARGER LE PLAN ET DEVIS<b>➜</b></div>
<p class="note">PDF sur votre téléphone · Mobile Money · wooplans.com</p>
<ul class="plus"><li><b>✓</b>Le plan coté de chaque pièce</li><li><b>✓</b>Le coût de construction, poste par poste</li><li><b>✓</b>La taille de terrain qu'il vous faut</li></ul></div>
<img class="wm" id="wm1" src="${logo}"><img class="wm" id="wm2" src="${logo}">
<script>
const IMGS=${JSON.stringify(images)};
const BEAT=${BEAT}, PLAN=${JSON.stringify(PLAN)}, FIN=${FIN};
const W=1080,H=840;
// Vues : liste {debut, fin, image, sens}
const vues=[];let t=0;
PLAN.forEach((n,i)=>{vues.push({d:t*BEAT,f:(t+n)*BEAT,img:i%IMGS.length,sens:i%2?-1:1});t+=n;});
vues.push({d:t*BEAT,f:(t+FIN)*BEAT,img:0,sens:1,fin:true});
const photo=document.getElementById('photo');
// Vues insérées dans l'ordre sous l'ombre : la plus récente passe au-dessus.
const els=vues.map(v=>{const s=document.createElement('div');s.className='slide';const im=new Image();im.src=IMGS[v.img];s.appendChild(im);s.style.display='none';photo.insertBefore(s,photo.querySelector('.ombre'));return {s,im};});
const ease=x=>1-Math.pow(1-Math.min(Math.max(x,0),1),3);
window.ready=Promise.all(els.map(e=>e.im.decode()));
window.setT=(T)=>{
  const k=T/BEAT, ph=k-Math.floor(k);
  const punch=Math.exp(-ph*7);
  vues.forEach((v,i)=>{const e=els[i];
    const visible=T>=v.d-1e-6 && T<(vues[i+1]?vues[i+1].d+0.2:1e9);
    e.s.style.display=visible?'block':'none'; if(!visible)return;
    const iw=e.im.naturalWidth*H/e.im.naturalHeight, scaleFit=Math.max(1,W/iw);
    const w=iw*scaleFit, marge=Math.max(0,w-W);
    const p=Math.min(Math.max((T-v.d)/(v.f-v.d),0),1);
    // panoramique lent dans la marge disponible (centré, amplitude 20 %)
    const c=marge/2, amp=marge*0.2;
    const x=-(c+(v.sens>0?-amp+2*amp*p:amp-2*amp*p));
    e.im.style.width=w+'px';e.im.style.height=(H*scaleFit)+'px';e.im.style.left=x+'px';e.im.style.top=(-(H*scaleFit-H)/2)+'px';
    const entree=i===0?1:ease((T-v.d)/0.35);
    const zoom=(v.fin?1+0.04*p:1.03-0.03*p)+0.012*punch;
    e.s.style.transform='translateX('+((1-entree)*W*(v.sens>0?1:-1))+'px) scale('+zoom+')';
  });
  document.getElementById('flash').style.opacity=(vues.some((v,i)=>i>0&&T>=v.d&&T<v.d+0.12)?0.18*(1-((T%BEAT)/0.12)):0).toFixed(3);
  document.getElementById('cta').style.transform='scale('+(1+0.045*punch)+')';
  document.getElementById('badge').style.transform='scale('+(1+0.08*punch)+') rotate('+(-4+4*punch)+'deg)';
  // Filigranes anti-piratage : 2 logos semi-transparents qui se promènent du début à la fin
  const a=document.getElementById('wm1'),b=document.getElementById('wm2');
  a.style.left=(80+380*(1+Math.sin(T*0.55)))+'px';a.style.top=(260+230*(1+Math.sin(T*0.37+1)))+'px';
  b.style.left=(80+380*(1+Math.cos(T*0.43+2)))+'px';b.style.top=(880+260*(1+Math.sin(T*0.29+4)))+'px';
};
</script></body></html>`;
};

const browser = await chromium.launch();
const OUT = path.join(here, "out-reels");
fs.mkdirSync(OUT, { recursive: true });
for (const code of codes) {
  if (!MODELES[code]) throw new Error(`modèle inconnu : ${code}`);
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  const dir = path.join(rendusDir, code);
  const images = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort()
    .map((f) => `data:image/${f.endsWith("png") ? "png" : f.endsWith("webp") ? "webp" : "jpeg"};base64,${b64(path.join(dir, f))}`);
  await page.setContent(html(code, images), { waitUntil: "load" });
  await page.evaluate(() => Promise.all([document.fonts.ready, window.ready]));
  const mp4 = path.join(OUT, `${code}.mp4`);
  const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-",
    "-ss", String(DEBUT), "-t", DUREE.toFixed(3), "-i", MUSIQUE,
    "-af", `afade=t=in:d=0.05,afade=t=out:st=${(DUREE - 0.9).toFixed(3)}:d=0.9`,
    "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", mp4], { stdio: ["pipe", "inherit", "inherit"] });
  const n = Math.round(DUREE * FPS);
  for (let i = 0; i < n; i++) {
    await page.evaluate((t) => window.setT(t), i / FPS);
    const buf = await page.screenshot({ type: "jpeg", quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r, j) => ff.on("close", (c) => (c ? j(new Error(`ffmpeg ${c}`)) : r())));
  // Vignette (première image) pour la pub
  await page.evaluate(() => window.setT(0));
  await page.screenshot({ path: path.join(OUT, `${code}.jpg`), type: "jpeg", quality: 90 });
  await page.close();
  console.log(code, `${DUREE.toFixed(1)} s`);
}
await browser.close();

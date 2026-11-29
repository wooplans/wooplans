"""Témoignages pour le plan et devis : coupe les vidéos d'après le texte gardé et ajoute les sous-titres.

Entrées (dans ce dossier) :
  transcriptions.md  texte complet, corrigé, de chaque témoignage ;
  coupes.md          même texte après retrait des passages (mots supprimés seulement, rien de réécrit) ;
  mots/<id>.json     transcription Whisper avec l'horodatage de chaque mot ;
  source/<id>.mp4    vidéo d'origine (https://wooplans.com/videos/testimonials/<id>.mp4).
Sortie : out/<id>.mp4 (540 × 960, sous-titres incrustés) et out/<id>.ass.

Usage : python build.py [id ...]
"""

import difflib
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
IDS = {"Ibrahim": "ibrahim", "Mamadou": "bassirou", "Renaud": "renaud", "Francis": "francis"}
# Vidéos sans image (son seul) : la photo du client sert de fond.
POSTERS = {"renaud": "source/renaud-poster.webp"}
W, H = 540, 960
PAD_START, PAD_END, MERGE_GAP = 0.10, 0.22, 0.35
FADE = 0.03


def sections(path: Path) -> dict[str, str]:
    out, current = {}, None
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            current = next((v for k, v in IDS.items() if k in line), None)
            out[current] = ""
        elif current and line.strip():
            out[current] += line.strip() + "\n"
    return out


def norm_tokens(text: str) -> list[str]:
    text = unicodedata.normalize("NFD", text.lower())
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = text.replace("wooplans", " wooplans ")
    return re.findall(r"[a-z0-9]+", text)


def display_words(text: str):
    """Mots affichés (avec ponctuation) et leurs jetons normalisés."""
    words = []
    for raw in text.split():
        toks = norm_tokens(raw)
        if toks or words:
            if toks:
                words.append((raw, toks))
            else:  # ponctuation isolée (« : ») collée au mot précédent
                words[-1] = (words[-1][0] + " " + raw, words[-1][1])
    return words


def build(vid: str, full: str, kept: str) -> None:
    whisper = json.loads((HERE / "mots" / f"{vid}.json").read_text(encoding="utf-8"))
    wwords = [w for seg in whisper for w in seg["words"]]
    w_tok, w_idx = [], []
    for i, w in enumerate(wwords):
        for t in norm_tokens(w["w"]):
            w_tok.append(t)
            w_idx.append(i)

    full_words = display_words(full)
    c_tok, c_word = [], []
    for j, (_, toks) in enumerate(full_words):
        for t in toks:
            c_tok.append(t)
            c_word.append(j)
    kept_words = display_words(kept)
    e_tok = [t for _, toks in kept_words for t in toks]

    # 1) Jetons du texte complet gardés dans le texte coupé (suppressions seulement).
    c_kept = [False] * len(c_tok)
    e_to_c = [None] * len(e_tok)
    sm = difflib.SequenceMatcher(None, c_tok, e_tok, autojunk=False)
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            c_kept[a + k] = True
            e_to_c[b + k] = a + k
    missing = sum(1 for x in e_to_c if x is None)
    if missing:
        print(f"  ! {vid} : {missing} mot(s) du texte coupé absents du texte complet")

    # 2) Jetons du texte complet → mots Whisper (blocs identiques, sinon répartition proportionnelle).
    c_to_w = [None] * len(c_tok)
    sm = difflib.SequenceMatcher(None, w_tok, c_tok, autojunk=False)
    for op, a1, a2, b1, b2 in sm.get_opcodes():
        for k in range(b1, b2):
            if op == "equal":
                c_to_w[k] = w_idx[a1 + (k - b1)]
            elif a2 > a1:
                c_to_w[k] = w_idx[min(a2 - 1, a1 + (k - b1) * (a2 - a1) // max(1, b2 - b1))]
    for k in range(len(c_to_w)):  # jetons sans correspondance : voisin le plus proche
        if c_to_w[k] is None:
            c_to_w[k] = next((c_to_w[j] for j in range(k - 1, -1, -1) if c_to_w[j] is not None), 0)

    # 3) Mots Whisper gardés : la majorité de leurs jetons correspondent à des jetons gardés.
    votes: dict[int, list[bool]] = {}
    for k, wi in enumerate(c_to_w):
        votes.setdefault(wi, []).append(c_kept[k])
    keep = [bool(votes.get(i)) and sum(votes[i]) * 2 >= len(votes[i]) for i in range(len(wwords))]
    # Mot Whisper sans jeton correspondant (« Woo Plants » pour WOOPLANS) : gardé s'il suit de près un mot gardé.
    for i in range(len(wwords)):
        near = wwords[i]["s"] - wwords[i - 1]["e"] < 0.3 if i > 0 else False
        next_kept = any(keep[j] for j in range(i + 1, min(i + 3, len(wwords))) if j in votes)
        if i not in votes and i > 0 and keep[i - 1] and (near or next_kept):
            keep[i] = True

    # 4) Passages gardés, avec une marge bornée au milieu du silence voisin.
    segs = []
    i = 0
    while i < len(wwords):
        if not keep[i]:
            i += 1
            continue
        j = i
        while j + 1 < len(wwords) and keep[j + 1]:
            j += 1
        prev_end = wwords[i - 1]["e"] if i > 0 else 0.0
        next_start = wwords[j + 1]["s"] if j + 1 < len(wwords) else wwords[j]["e"] + 1.0
        start = max(wwords[i]["s"] - PAD_START, (prev_end + wwords[i]["s"]) / 2 if i > 0 else 0.0)
        end = min(wwords[j]["e"] + PAD_END, (wwords[j]["e"] + next_start) / 2)
        segs.append([start, end])
        i = j + 1
    merged = []
    for s in segs:
        if merged and s[0] - merged[-1][1] < MERGE_GAP:
            merged[-1][1] = s[1]
        else:
            merged.append(s)

    def remap(t: float) -> float:
        acc = 0.0
        for s, e in merged:
            if t < s:
                return acc
            if t <= e:
                return acc + t - s
            acc += e - s
        return acc

    # 5) Sous-titres : mots affichés du texte coupé, par groupes courts, coupés à la ponctuation.
    timed = []
    pos = 0
    for raw, toks in kept_words:
        idx = [e_to_c[pos + k] for k in range(len(toks)) if e_to_c[pos + k] is not None]
        pos += len(toks)
        if not idx:
            continue
        ws = [wwords[c_to_w[c]] for c in idx]
        timed.append((raw, remap(ws[0]["s"]), remap(ws[-1]["e"])))
    cues, cur = [], []
    for k, (raw, s, e) in enumerate(timed):
        cur.append((raw, s, e))
        text = " ".join(w for w, _, _ in cur)
        last = k == len(timed) - 1
        gap = (timed[k + 1][1] - e) if not last else 0
        if last or len(cur) >= 6 or len(text) >= 30 or re.search(r"[.,!?:]$", raw) or gap > 0.6:
            cues.append([cur[0][1], cur[-1][2], text])
            cur = []
    for k in range(len(cues) - 1):  # chaque sous-titre reste affiché jusqu'au suivant (si proche)
        if cues[k + 1][0] - cues[k][1] < 0.8:
            cues[k][1] = cues[k + 1][0]

    def ts(t: float) -> str:
        cs = int(round(t * 100))
        return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"

    ass = HERE / "out" / f"{vid}.ass"
    ass.parent.mkdir(exist_ok=True)
    lines = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 0", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Sous,Inter,38,&H00FFFFFF,&H00FFFFFF,&H55000000,&H55000000,-1,0,0,0,100,100,0,0,3,9,0,2,48,48,250,1",
        "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    for s, e, text in cues:
        lines.append(f"Dialogue: 0,{ts(s)},{ts(e)},Sous,,0,0,0,,{text}")
    ass.write_text("\n".join(lines) + "\n", encoding="utf-8")

    # 6) Montage : passages gardés bout à bout (fondus de 30 ms sur le son), image 540 × 960, sous-titres.
    src = HERE / "source" / f"{vid}.mp4"
    total = sum(e - s for s, e in merged)
    parts, labels = [], []
    poster = POSTERS.get(vid)
    for k, (s, e) in enumerate(merged):
        d = e - s
        parts.append(f"[0:a]atrim={s:.3f}:{e:.3f},asetpts=PTS-STARTPTS,afade=t=in:d={FADE},afade=t=out:st={max(0, d - FADE):.3f}:d={FADE}[a{k}]")
        if not poster:
            parts.append(f"[0:v]trim={s:.3f}:{e:.3f},setpts=PTS-STARTPTS[v{k}]")
            labels.append(f"[v{k}][a{k}]")
        else:
            labels.append(f"[a{k}]")
    n = len(merged)
    sub = f"subtitles={ass.as_posix()}"
    if poster:
        parts.append(f"{''.join(labels)}concat=n={n}:v=0:a=1[a]")
        # La photo porte déjà une citation (y ≈ 555-640) : recouverte par la bande de fond juste au-dessus, étirée.
        parts.append(
            f"[1:v]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},split[bg][pk];"
            f"[pk]crop={W}:24:0:518,scale={W}:116[patch];[bg][patch]overlay=0:542,format=yuv420p,{sub}[v]"
        )
        inputs = ["-i", str(src), "-loop", "1", "-framerate", "25", "-t", f"{total:.3f}", "-i", str(HERE / poster)]
    else:
        parts.append(f"{''.join(labels)}concat=n={n}:v=1:a=1[vc][a]")
        parts.append(f"[vc]scale={W}:{H}:flags=lanczos,format=yuv420p,{sub}[v]")
        inputs = ["-i", str(src)]
    out = HERE / "out" / f"{vid}.mp4"
    cmd = ["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(parts), "-map", "[v]", "-map", "[a]",
           "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-r", "25", "-c:a", "aac", "-b:a", "64k", "-ac", "1",
           "-movflags", "+faststart", "-shortest", str(out)]
    subprocess.run(cmd, check=True)
    print(f"{vid} : {len(merged)} passage(s), {total:.1f} s, {out.stat().st_size / 1e6:.2f} Mo")
    for s, e in merged:
        print(f"    garde {s:6.2f} → {e:6.2f}")


def main() -> None:
    full = sections(HERE / "transcriptions.md")
    kept = sections(HERE / "coupes.md")
    wanted = sys.argv[1:] or [v for v in kept if v]
    for vid in wanted:
        build(vid, full[vid], kept[vid])


if __name__ == "__main__":
    main()

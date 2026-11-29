# Témoignages pour le plan et devis

1. `transcriptions.md` : texte complet de chaque témoignage (Whisper, horodatage des mots dans `mots/`).
2. `coupes.md` : même texte, passages retirés (suppressions seulement).
3. Vidéos d'origine dans `source/` (non versionné) : `https://wooplans.com/videos/testimonials/<id>.mp4`,
   et pour Renaud (son seul) la photo `https://wooplans.com/assets/digital/temoignage-renaud.webp` → `source/renaud-poster.webp`.
4. `python build.py` → `out/<id>.mp4` (540 × 960, sous-titres incrustés).
5. Pousser `out/*.mp4` : le workflow « Témoignages du plan et devis » les dépose dans R2 (`testimonials/plan-devis/`).
   Liste du site : `TESTIMONIALS_PLAN_DEVIS` dans `src/lib/testimonials.ts` (fiche en 2 étapes).

"""Bonus de la fiche en 2 étapes (décision de Tao du 2 déc. 2026) : extrait des catalogues A3 (une page par modèle)
les 5 plans et devis offerts de chaque catégorie, plus une variante par modèle du bonus où la réserve le remplace.
Usage : python3 build-bonus-pdfs.py <etapes.json> <catalogue-villas.pdf> <catalogue-duplex.pdf> <dossier de sortie>
Sortie : villa.pdf, villa-sans-<CODE>.pdf, duplex.pdf, duplex-sans-<CODE>.pdf (clés R2 : bonus.dossier/<fichier>)."""
import json, re, subprocess, sys, os
from pypdf import PdfReader, PdfWriter

conf_path, villas_pdf, duplex_pdf, out = sys.argv[1:5]
conf = json.load(open(conf_path))["bonus"]
os.makedirs(out, exist_ok=True)

def pages_by_code(pdf):
    n = int(re.search(r"Pages:\s+(\d+)", subprocess.check_output(["pdfinfo", pdf], text=True)).group(1))
    found = {}
    for i in range(1, n + 1):
        text = subprocess.check_output(["pdftotext", "-f", str(i), "-l", str(i), pdf, "-"], text=True)
        codes = set(re.findall(r"\b[VD]\d-\d{3}\b", text))
        if len(codes) == 1:  # les pages de sommaire listent plusieurs modèles
            found.setdefault(codes.pop(), i)
    return found

for cat, pdf in (("villa", villas_pdf), ("duplex", duplex_pdf)):
    c = conf[cat]
    pages = pages_by_code(pdf)
    reader = PdfReader(pdf)
    missing = [m for m in c["modeles"] + [c["reserve"]] if m not in pages]
    if missing:
        sys.exit(f"{cat} : modèles absents du catalogue : {missing}")
    def build(codes, name):
        dest = os.path.join(out, name)
        writer = PdfWriter()
        for m in codes:
            writer.add_page(reader.pages[pages[m] - 1])
        writer.compress_identical_objects()
        with open(dest, "wb") as f:
            writer.write(f)
        print(name, codes, os.path.getsize(dest) // 1024, "Ko")
    build(c["modeles"], f"{cat}.pdf")
    for m in c["modeles"]:
        build([x for x in c["modeles"] if x != m] + [c["reserve"]], f"{cat}-sans-{m}.pdf")

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getEnv } from "@/lib/env";
import { GUIDE } from "@/lib/guide";
import { kitEnabled, kitFiche } from "@/lib/kit";
import { leadOfferByCta } from "@/lib/lead-offers";

/**
 * Kit après achat (guide des maisons + 3 fiches démo fixes), réservé aux acheteurs du guide et de l'extrait :
 * le lien personnel est l'identifiant de l'achat, comme /api/guide/<achat>. Les fiches sont déposées dans R2 par le
 * workflow « Fiches démo (PDF) ».
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  if (!kitEnabled()) return new Response("Introuvable.", { status: 404 });
  const db = getDb();
  const intent = await db.query.checkoutIntents.findFirst({ where: eq(schema.checkoutIntents.id, id), columns: { ctaId: true, status: true } });
  if (!intent || !leadOfferByCta(intent.ctaId) || intent.status !== "paid") {
    return new Response("Lien invalide ou paiement non confirmé.", { status: 404 });
  }
  const fiche = file === "guide" ? null : kitFiche(file);
  if (file !== "guide" && !fiche) return new Response("Introuvable.", { status: 404 });
  const key = fiche ? fiche.r2Key : GUIDE.pdfKey;
  const fileName = fiche ? fiche.fileName : GUIDE.pdfFileName;
  const object = await getEnv().MEDIA.get(key);
  if (!object) return new Response("Le fichier est en cours de mise à jour. Réessayez dans quelques minutes ou écrivez-nous sur WhatsApp.", { status: 503 });
  return new Response(object.body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(object.size),
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}

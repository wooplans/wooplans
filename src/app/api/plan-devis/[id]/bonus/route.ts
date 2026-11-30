import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getEnv } from "@/lib/env";
import { etape1Bonus } from "@/lib/etapes";
import { getPremiumPlan } from "@/lib/plans";
import { serveR2Object } from "@/lib/r2-response";

/**
 * Bonus de la fiche en 2 étapes (30 nov. 2026) : le catalogue PDF de la catégorie du modèle acheté (villas ou duplex),
 * offert avec le plan et devis. Même lien personnel que le plan et devis (identifiant de l'achat), suivi de /bonus.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const intent = await getDb().query.checkoutIntents.findFirst({ where: eq(schema.checkoutIntents.id, (await params).id) });
  if (!intent?.planSlug || (intent.status !== "paid" && intent.status !== "gift")) return new Response("Lien invalide ou paiement non confirmé.", { status: 404 });
  const plan = await getPremiumPlan(intent.planSlug);
  const bonus = plan ? etape1Bonus(plan.category) : null;
  if (!bonus?.pdfKey) return new Response("Bonus bientôt disponible : écrivez-nous sur WhatsApp pour le recevoir.", { status: 404 });
  return serveR2Object(getEnv().MEDIA, bonus.pdfKey, request, {
    cacheControl: "private, no-store",
    contentType: "application/pdf",
    download: `Catalogue-WOOPLANS-${bonus.label}.pdf`,
  });
}

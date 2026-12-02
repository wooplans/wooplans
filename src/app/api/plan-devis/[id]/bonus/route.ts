import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getEnv } from "@/lib/env";
import { etape1Bonus } from "@/lib/etapes";
import { getPremiumPlan } from "@/lib/plans";
import { serveR2Object } from "@/lib/r2-response";

/**
 * Bonus de la fiche en 2 étapes : 5 plans et devis complets de la catégorie du modèle acheté (décision de Tao du 2 déc. 2026),
 * offerts avec le plan et devis, sans le modèle acheté. Même lien personnel que le plan et devis (identifiant de l'achat), suivi de /bonus.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const intent = await getDb().query.checkoutIntents.findFirst({ where: eq(schema.checkoutIntents.id, (await params).id) });
  if (!intent?.planSlug || (intent.status !== "paid" && intent.status !== "gift")) return new Response("Lien invalide ou paiement non confirmé.", { status: 404 });
  const plan = await getPremiumPlan(intent.planSlug);
  const bonus = plan ? etape1Bonus(plan.category) : null;
  if (!plan || !bonus) return new Response("Bonus bientôt disponible : écrivez-nous sur WhatsApp pour le recevoir.", { status: 404 });
  return serveR2Object(getEnv().MEDIA, bonus.pdfKey(plan.code), request, {
    cacheControl: "private, no-store",
    contentType: "application/pdf",
    download: `WOOPLANS-bonus-${bonus.count}-plans-${bonus.label}.pdf`,
  });
}

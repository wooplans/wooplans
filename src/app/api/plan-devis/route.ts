import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { createChariowCheckout, planProductId } from "@/lib/chariow";
import { randomId } from "@/lib/crypto";
import { customPlanOffer, projectStartPrice } from "@/lib/custom-plans";
import { getEnv } from "@/lib/env";
import { normalizeEmail } from "@/lib/members";
import { isOwnerEmail } from "@/lib/owner-emails";
import { browserContext, metaAllowedForRequest, metaEventId, sendMetaEventInBackground } from "@/lib/meta-capi";
import { internationalPhone } from "@/lib/phone";
import { getPublicPlan } from "@/lib/plans";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { INTENT_COOKIE, VISITOR_COOKIE } from "@/lib/session";
import { recordServerEvent } from "@/lib/tracking";
import { UPSELL_CTA_ID, isUpsellCode } from "@/lib/upsell";
import { PAY_COOKIE, createWajubCheckout, paymentProvider } from "@/lib/wajub";
import { resolveOffre } from "@/lib/offres";
import { etape1ProductId } from "@/lib/etapes";
import { fallbackEmail } from "@/lib/fallback-email";

type Body = { etape?: number; slug?: string; name?: string; email?: string; phone?: string; countryCode?: string; discountCode?: string; provider?: string; offre?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Achat du plan et devis d'un modèle : enregistre l'intention (modèle choisi, visiteur, email)
 * puis renvoie l'URL de paiement (Chariow ou Wajub). Le modèle est relu à la confirmation du paiement.
 * Offre active (src/config/offres.json, selon la pub ou le pays) : paiement du produit Chariow de l'offre
 * (plan et devis + Catalogue Premium offert), qui ouvre l'Espace Premium avec ce modèle dans « Fiches PDF ».
 */
export async function POST(request: NextRequest) {
  const env = getEnv();
  const body = (await request.json().catch(() => ({}))) as Body;
  // Fiche en 2 étapes : produit Chariow de l'étape 1 (19 000), sans offre ni code de l'offre aux clients.
  const etape1 = body.etape === 1 && Boolean(etape1ProductId());
  const productId = etape1 ? etape1ProductId() : planProductId();
  if (!etape1 && (env.OFFRE_PROJET !== "1" || !productId)) {
    return NextResponse.json({ error: "Le paiement en ligne n'est pas encore disponible. Écrivez-nous sur WhatsApp." }, { status: 503 });
  }

  const name = (body.name || "").trim().replace(/\s+/g, " ").slice(0, 100);
  const phone = (body.phone || "").replace(/\D/g, "");
  // Email facultatif (décision de Tao, 30 nov. 2026) : sans email, adresse de repli propre au numéro (voir fallback-email).
  const email = normalizeEmail(body.email || "") || fallbackEmail(phone);
  const countryCode = (body.countryCode || "CM").toUpperCase().slice(0, 2);
  const discountCode = (body.discountCode || "").trim().slice(0, 100) || undefined;
  if (name.length < 2 || !EMAIL_RE.test(email) || phone.length < 6) {
    return NextResponse.json({ error: "Merci de renseigner votre nom et votre numéro WhatsApp (et un email valide si vous en donnez un)." }, { status: 400 });
  }
  const plan = await getPublicPlan((body.slug || "").slice(0, 120));
  if (!plan || !customPlanOffer(plan.category)) return NextResponse.json({ error: "Modèle introuvable." }, { status: 404 });
  if (!(await rateLimit(`plan-devis:${clientIp(request.headers)}`, 15, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Trop de tentatives. Réessayez dans quelques minutes." }, { status: 429 });
  }
  // Même règle que l'affichage de la fiche : offre du lien de la pub (envoyée par le bouton), sinon du pays.
  const offre = etape1 ? null : resolveOffre(body.offre, request.headers.get("cf-ipcountry"));

  const db = getDb();
  const visitorId = request.cookies.get(VISITOR_COOKIE)?.value || null;
  const intentId = randomId();

  // Adresses du propriétaire : téléchargement direct (contrôle des documents), sans paiement,
  // sans évènement de tunnel ni Meta ; l'intention est exclue des statistiques (notOwnerIntent).
  if (isOwnerEmail(email)) {
    await db.insert(schema.checkoutIntents).values({ id: intentId, visitorId, email, ctaId: "proprietaire", planSlug: plan.slug, status: "gift" });
    return NextResponse.json({ url: `/api/plan-devis/${intentId}`, mode: "owner", intentId, metaEventId: null });
  }

  // Code de l'offre aux clients : achat repéré (mesure de l'offre, aucune déduction sur les plans complets).
  const ctaId = etape1 ? "plan_etape1" : isUpsellCode(discountCode) ? UPSELL_CTA_ID : "plan_devis";
  const metaBrowser = metaAllowedForRequest(request) ? browserContext(request) : null;
  await db.insert(schema.checkoutIntents).values({
    id: intentId,
    visitorId,
    email,
    ctaId,
    planSlug: plan.slug,
    offer: offre?.id ?? null,
    metaContext: metaBrowser ? JSON.stringify(metaBrowser) : null,
  });
  if (visitorId) {
    await recordServerEvent({ visitorId, type: "checkout_start", path: `/catalogue/${plan.slug}`, ctaId }).catch(() => {});
  }

  const visitor = visitorId ? await db.query.visitors.findFirst({ where: eq(schema.visitors.id, visitorId) }) : null;
  const metadata: Record<string, string> = { cta_id: ctaId, plan_slug: plan.slug, plan_code: plan.code, ...(offre ? { offre: offre.id } : {}) };
  if (visitor?.utmSource) metadata.utm_source = visitor.utmSource;
  if (visitor?.utmCampaign) metadata.utm_campaign = visitor.utmCampaign;

  const [firstName, ...rest] = name.split(" ");
  // Retour sur le site d'où vient l'acheteur (le site public, ou l'aperçu pendant les essais).
  // Les codes promo sont ceux de Chariow : un achat avec code passe toujours par Chariow.
  // Offres avec catalogue : produits Chariow uniquement (Wajub ne connaît que le prix du plan et devis seul).
  // Étape 1 : Chariow seulement (Wajub ne connaît que le prix du plan et devis seul, 14 900).
  const provider = etape1 || discountCode || offre ? "chariow" : paymentProvider(body.provider || request.cookies.get(PAY_COOKIE)?.value);
  const checkout =
    provider === "wajub"
      ? await createWajubCheckout({
          offer: "plan_devis",
          intentId,
          description: `Plan et devis du modèle ${plan.code}`,
          customer: { name, email, phone: internationalPhone(phone, countryCode) },
          callbackUrl: `${request.nextUrl.origin}/merci?i=${intentId}`,
          metadata: { ...metadata, country: countryCode },
        }).then((r) => ("error" in r ? r : { url: r.url, mode: "wajub" as const }))
      : await createChariowCheckout({
          productId: offre?.chariowProductId ?? productId,
          customer: { email, firstName, lastName: rest.join(" "), phoneNumber: phone, countryCode },
          intentId,
          redirectUrl: `${request.nextUrl.origin}/merci?i=${intentId}`,
          metadata,
          customerIp: clientIp(request.headers),
          discountCode,
        });
  if ("error" in checkout) return NextResponse.json({ error: checkout.error }, { status: 400 });

  // API de conversion Meta : même event_id que le Pixel de la fiche modèle (déduplication).
  const metaEventIdValue = metaBrowser ? metaEventId("ic") : null;
  if (metaBrowser && metaEventIdValue) {
    sendMetaEventInBackground({
      eventName: "InitiateCheckout",
      eventId: metaEventIdValue,
      eventSourceUrl: `${request.nextUrl.origin}/catalogue/${plan.slug}`,
      user: { email, phone: internationalPhone(phone, countryCode), name, country: countryCode, externalId: visitorId },
      browser: metaBrowser,
      customData: {
        content_name: `Plan et devis ${plan.code}`,
        content_ids: [plan.code],
        content_type: "product",
        value: offre?.price ?? projectStartPrice(),
        currency: "XAF",
      },
    });
  }
  const response = NextResponse.json({ url: checkout.url, mode: checkout.mode, intentId, metaEventId: metaEventIdValue });
  response.cookies.set(INTENT_COOKIE, intentId, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 48 });
  return response;
}

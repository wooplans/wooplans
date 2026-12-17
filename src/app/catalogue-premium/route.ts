import { and, asc, count, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getEnv } from "@/lib/env";
import { cataloguePrice } from "@/lib/site";
import { offerFor, RESERVED_COOKIE } from "@/lib/catalogue-offer";
import { PAY_COOKIE, paymentProvider } from "@/lib/wajub";
import { galleryHtml, perModelLabel, previewHtml, promoSalesPageHtml, SHOWCASE_CODE, type GalleryPlan } from "@/lib/sales-page";
import { deadlineLabel } from "@/lib/catalogue-offer-rules";
import catalogueConfig from "@/config/catalogue.json";

const GALLERY_SIZE = 20;
/** Les maisons préférées des clients en tête (les plus achetées puis les plus vues, comme le guide), puis les modèles en vedette. */
const TOP_SLUGS = ["villa-v3-017", "villa-v4-005", "duplex-d5-012", "villa-v4-036", "villa-v4-032", "duplex-d4-034"];
const DATA_TTL_MS = 5 * 60_000;
let cached: { at: number; count: number; gallery: string; preview: string } | null = null;

/** Nombre de modèles publiés, galerie et aperçu (modèles en vedette d'abord), gardés 5 min en mémoire. */
async function salesPageData() {
  if (cached && Date.now() - cached.at < DATA_TTL_MS) return cached;
  const db = getDb();
  const published = eq(schema.plans.status, "published");
  const columns = {
    slug: true, name: true, category: true, coverImage: true, levels: true, surfaceTotal: true, bedrooms: true, bathrooms: true,
    budgetMin: true, budgetMax: true, rooms: true, floorPlans: true, estimateLots: true,
  } as const;
  const [[total], plans, demo] = await Promise.all([
    db.select({ n: count() }).from(schema.plans).where(published),
    db.query.plans.findMany({
      columns,
      where: and(published),
      orderBy: [desc(schema.plans.featured), asc(schema.plans.sortOrder), desc(schema.plans.publishedAt)],
      limit: 200,
    }),
    db.query.plans.findFirst({ columns, where: and(published, eq(schema.plans.code, SHOWCASE_CODE)) }),
  ]);
  const rank = (slug: string) => (TOP_SLUGS.includes(slug) ? TOP_SLUGS.indexOf(slug) : TOP_SLUGS.length);
  const withCover = plans.filter((p) => p.coverImage).sort((a, b) => rank(a.slug) - rank(b.slug));
  // Aperçu : le modèle de démonstration de la VSL (SHOWCASE_CODE), montré en entier : plans cotés
  // (servis filigranés par /api/apercu/plan/<n>) et devis avec ses montants. Sans lui, pas d'aperçu.
  const complete = (p: typeof demo) => Boolean(p?.coverImage && p.floorPlans.length > 0 && p.estimateLots.length > 0);
  const showcase = complete(demo) ? demo! : null;
  const preview = previewHtml(
    showcase && {
      ...showcase,
      roomsCount: showcase.rooms.length,
      floorPlanUrls: showcase.floorPlans.map((_, i) => `/api/apercu/plan/${i + 1}`),
      lots: showcase.estimateLots,
      modelsCount: total?.n ?? 0,
    },
  );
  cached = { at: Date.now(), count: total?.n ?? 0, gallery: galleryHtml(withCover.slice(0, GALLERY_SIZE) as GalleryPlan[], total?.n ?? 0), preview };
  return cached;
}

/**
 * Page de vente : HTML statique optimisé (public/lp/catalogue-premium.html), servi sous l'URL canonique
 * /catalogue-premium et complété ici par HTMLRewriter, en flux : nombre de modèles publiés, galerie et aperçu.
 */
export async function GET(request: Request) {
  const env = getEnv();
  const url = new URL(request.url);
  // Acheteurs de l'extrait (lien du PDF, page merci) : page de suite, sans la présentation complète (19 nov. 2026).
  if (url.searchParams.get("utm_source") === "extrait") {
    return new Response(null, { status: 302, headers: { Location: `/extrait-catalogue-premium/catalogue${url.search}`, "Cache-Control": "no-store" } });
  }
  // Prix réservé (acheteur reconnu par son cookie) : page qui affiche son prix et sa date (22 nov. 2026).
  // Promo datée (?promo=, lien des pubs) : cette page de vente d'origine, au prix de la promo (décision de Tao, 11 déc. 2026).
  const token = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${RESERVED_COOKIE}=([^;]+)`))?.[1];
  let promo: Awaited<ReturnType<typeof offerFor>>["offer"] | null = null;
  if (token || url.searchParams.get("promo")) {
    const { offer } = await offerFor({ token, promo: url.searchParams.get("promo") }).catch(() => ({ offer: null }));
    if (offer?.tier === "reserved" || offer?.tier === "upsell") {
      return new Response(null, { status: 302, headers: { Location: `/extrait-catalogue-premium/catalogue${url.search}`, "Cache-Control": "no-store" } });
    }
    if (offer?.tier === "promo" && offer.until) promo = offer;
  }

  let asset = await env.ASSETS!.fetch(new URL("/lp/catalogue-premium", request.url));
  if (!asset.ok) return new Response("Page indisponible", { status: 502 });
  if (promo?.until) {
    const window = catalogueConfig.promos.find((p) => url.searchParams.get("promo")?.toLowerCase() === p.id.toLowerCase());
    const days = window ? Math.round((Date.parse(`${window.to}T00:00:00Z`) - Date.parse(`${window.from}T00:00:00Z`)) / 86_400_000) + 1 : 7;
    const html = promoSalesPageHtml(await asset.text(), {
      price: promo.price,
      publicPrice: cataloguePrice(),
      anchorPrice: catalogueConfig.anchorPrice,
      until: promo.until,
      days,
      label: deadlineLabel(promo.until),
    });
    asset = new Response(html, { status: 200 });
  }

  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=300, s-maxage=300",
    "X-Content-Type-Options": "nosniff",
  });

  // Prestataire de paiement : PAYMENT_PROVIDER, ou l'aperçu ?paiement=wajub|chariow gardé 7 jours.
  const payQuery = url.searchParams.get("paiement");
  const payCookie = request.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${PAY_COOKIE}=(wajub|chariow)`))?.[1];
  if (payQuery === "wajub" || payQuery === "chariow") {
    headers.append("Set-Cookie", `${PAY_COOKIE}=${payQuery}; Path=/; Max-Age=604800; SameSite=Lax; Secure`);
  }
  const wajub = paymentProvider(payQuery || payCookie) === "wajub";
  if (wajub || payQuery || payCookie || promo) headers.set("Cache-Control", "private, no-store");
  const payRewriter = new HTMLRewriter().on("html", { element: (el) => void (wajub && el.setAttribute("data-pay", "wajub")) });

  const data = await salesPageData().catch((error) => {
    console.error("Page de vente : données indisponibles", error);
    return null;
  });
  if (!data || data.count === 0) return payRewriter.transform(new Response(asset.body, { status: 200, headers }));
  const count = String(data.count);
  const rewriter = new HTMLRewriter()
    .on("[data-wp-count]", { element: (el) => void el.setInnerContent(count) })
    .on("[data-wp-gallery]", { element: (el) => void el.setInnerContent(data.gallery, { html: true }) })
    .on("[data-wp-preview]", { element: (el) => void el.setInnerContent(data.preview, { html: true }) })
    .on("[data-wp-per-model]", { element: (el) => void el.setInnerContent(perModelLabel(data.count, cataloguePrice())) });
  return payRewriter.transform(rewriter.transform(new Response(asset.body, { status: 200, headers })));
}

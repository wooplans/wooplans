import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CatalogueBonus } from "@/components/CatalogueBonus";
import { CtaCatalogue } from "@/components/CtaCatalogue";
import { PlanGrid } from "@/components/PlanCard";
import { PlanGallery } from "@/components/PlanGallery";
import { MasonryGallery } from "@/components/MasonryGallery";
import { PlanSpecs } from "@/components/PlanSpecs";
import { Faq, FaqJsonLd } from "@/components/Faq";
import { Testimonials } from "@/components/Testimonials";
import { TESTIMONIALS_PLAN_DEVIS } from "@/lib/testimonials";
import { StickyOfferBar } from "@/components/StickyOfferBar";
import { PlanDescription } from "@/components/PlanDescription";
import { GiftPlanButton } from "@/components/GiftPlanButton";
import { PlanDevisButton } from "@/components/PlanDevisButton";
import { PlanDevisTeaser } from "@/components/PlanDevisTeaser";
import { Etape1Button, OfferReassurance, TwoStepOffer, TwoStepTimeline, TwoStepValue, twoStepFaq } from "@/components/TwoStepOffer";
import { DailyOfferBanner } from "@/components/DailyOffer";
import { etape1AnchorPrice, etape1Bonus, etape1Discount, etape1Price } from "@/lib/etapes";
import { FOCUS_STORAGE_KEY } from "@/lib/focus-mode";
import { LocalAnchor, LocalPriceText } from "@/components/LocalPrice";
import { ProjectOffer, projectFaq, projectStartLink } from "@/components/ProjectOffer";
import { planProductId } from "@/lib/chariow";
import { countPlanDevisDownloads } from "@/lib/plan-devis-stats";
import { customPlanOffer, planGiftEnabled } from "@/lib/custom-plans";
import { getEnv, siteUrl } from "@/lib/env";
import {
  CATEGORY_LABELS,
  countPublishedPlans,
  formatBudgetRange,
  formatFcfa,
  getPlanTeaser,
  getPublicPlan,
  getPublicPlansByCodes,
  getSimilarPublicPlans,
  levelsLabel,
} from "@/lib/plans";
import { landingPagesFor, planFallbackDescription, planImageAlt, planSeoDescription, planSeoTitle } from "@/lib/plan-seo";
import { SHARE_IMAGE, shareImagePath } from "@/lib/share-image";
import { cataloguePrice, SITE } from "@/lib/site";
import { cataloguePath } from "../view";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<{ apercu?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const plan = await getPublicPlan((await params).slug);
  if (!plan) return { title: "Modèle introuvable", robots: { index: false } };
  // Espaces multiples retirés des titres et descriptions saisis à la main (« Duplex  D4-033 »).
  const tidy = (v: string) => v.replace(/\s+/g, " ").trim();
  const title = tidy(plan.seoTitle || planSeoTitle(plan));
  const description = tidy(plan.seoDescription || planSeoDescription(plan));
  // Vignette JPEG légère (WhatsApp ignore le WebP et les images lourdes) ; couverture d'origine si elle n'est pas dans R2.
  const sharePath = shareImagePath(plan.coverImage);
  const image = sharePath
    ? { url: sharePath, width: SHARE_IMAGE.width, height: SHARE_IMAGE.height, type: "image/jpeg", alt: planImageAlt(plan) }
    : plan.coverImage
      ? { url: plan.coverImage, alt: planImageAlt(plan) }
      : null;
  return {
    title,
    description,
    alternates: { canonical: `/catalogue/${plan.slug}` },
    // openGraph remplace celui du layout racine : type, nom du site et langue sont repris ici.
    openGraph: {
      type: "website",
      locale: SITE.locale,
      siteName: SITE.name,
      url: `/catalogue/${plan.slug}`,
      title,
      description,
      images: image ? [image] : undefined,
    },
    twitter: { card: "summary_large_image", title, description, images: image ? [image.url] : undefined },
  };
}

const PREMIUM_CONTENT = [
  "Plans de distribution cotés de tous les modèles",
  "Tableau des pièces et de leurs surfaces",
  "Devis estimatif détaillé par lot (fondation, élévation, etc.)",
];

export default async function PlanPage({ params, searchParams }: Props) {
  // Aperçu de la nouvelle présentation (sans offre « plan et devis ») : ?apercu=fiche2, à valider par Tao.
  const apercu = (await searchParams)?.apercu;
  const fiche2 = apercu === "fiche2";
  const plan = await getPublicPlan((await params).slug);
  if (!plan) notFound();
  const bonusCodes = etape1Bonus(plan.category, plan.code)?.codes ?? [];
  const [similar, planCount, downloads, teaser, bonusPlans] = await Promise.all([
    getSimilarPublicPlans(plan),
    countPublishedPlans(),
    countPlanDevisDownloads(),
    getPlanTeaser(plan.slug).catch(() => null),
    getPublicPlansByCodes(bonusCodes).catch(() => []),
  ]);
  const budget = formatBudgetRange(plan.budgetMin, plan.budgetMax);
  const offer = customPlanOffer(plan.category);
  // Offre « plan et devis » du modèle, puis plans complets : visible seulement si OFFRE_PROJET = "1" (aperçu), et pour une villa ou un duplex.
  // Fiche en 2 étapes (mise en ligne par Tao le 29 nov. 2026) pour toute villa et tout duplex : plan et devis à 19 000,
  // puis plans complets à prix réservé. L'ancienne fiche reste visible avec ?apercu=ancienne (comparaison).
  const etapes = apercu !== "ancienne" && !fiche2 && offer ? offer : null;
  const project = !fiche2 && !etapes && getEnv().OFFRE_PROJET === "1" && offer ? offer : null;
  const faq = etapes ? twoStepFaq({ plan, offer: etapes }) : project ? projectFaq({ plan, offer: project, planCount }) : null;
  const online = Boolean(project && planProductId());
  const images = [plan.coverImage, ...plan.renders.filter((r) => r !== plan.coverImage)].filter(Boolean);
  const categoryPath = cataloguePath(plan.category);
  const categoryLabel = plan.category === "villa" ? "Villas" : plan.category === "duplex" ? "Duplex" : "Modèles";
  const themes = landingPagesFor(plan.category, plan.bedrooms).filter((p) => !p.select.maxSurface || plan.surfaceTotal <= p.select.maxSurface);
  const description = plan.description || planFallbackDescription(plan);

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Accueil", item: siteUrl("/") },
      { "@type": "ListItem", position: 2, name: categoryLabel, item: siteUrl(categoryPath) },
      { "@type": "ListItem", position: 3, name: plan.name, item: siteUrl(`/catalogue/${plan.slug}`) },
    ],
  };

  /*
    Fiche en 2 étapes : page d'atterrissage d'une pub Facebook, lue sur mobile par un visiteur
    qui ne connaît pas WOOPLANS. Une seule décision (le plan et devis), dans l'ordre : la maison, son coût, l'offre,
    la preuve (témoignages), le déroulé, le détail, les questions. Pas de fil d'Ariane ni de bandeau du catalogue.
  */
  if (etapes) {
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
        {/* Mode « sans distraction » (menu sans Espace Premium ni Catalogue Premium), comme pour les pubs plan_devis. */}
        <script dangerouslySetInnerHTML={{ __html: `try{sessionStorage.setItem(${JSON.stringify(FOCUS_STORAGE_KEY)},"1");document.documentElement.setAttribute("data-focus","1")}catch(e){}` }} />
        {/* Offre du jour (structure de l'ancienne page shop.wooplans.com, décision de Tao du 30 nov. 2026). */}
        <DailyOfferBanner bonusCount={etape1Bonus(plan.category)?.count ?? 0} discount={etape1Discount()} />
        <div className="container-page pb-10 pt-3 md:py-10">
          <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr] lg:gap-10">
            <div className="relative">
              <MasonryGallery images={images} alt={planImageAlt(plan)} slug={plan.slug} />
              <span className="pointer-events-none absolute right-0 top-3 rounded-l-full bg-secondary px-3 py-1 text-sm font-extrabold text-white shadow sm:right-3 sm:rounded-full">
                -{etape1Discount()} %
              </span>
            </div>
            <div>
              <h1 className="text-[25px] font-extrabold leading-tight tracking-tight md:text-4xl">
                Obtenez le plan et devis {plan.category === "duplex" ? "du duplex" : "de la villa"} {plan.code}
              </h1>
              <p className="mt-1.5 text-[15px] text-foreground/75">
                Téléchargez-le maintenant et commencez à préparer la construction de votre maison.
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-2">
                {[
                  { label: "Surface", value: `${plan.surfaceTotal} m²` },
                  { label: "Chambres", value: `${plan.bedrooms}${plan.bathrooms ? ` · ${plan.bathrooms} sdb` : ""}` },
                  {
                    label: "Terrain",
                    value:
                      plan.landWidth && plan.landDepth
                        ? `${String(plan.landWidth).replace(".", ",")} × ${String(plan.landDepth).replace(".", ",")} m`
                        : levelsLabel(plan.levels),
                  },
                  { label: "Coût estimé", value: budget ?? levelsLabel(plan.levels) },
                ].map((f) => (
                  <div key={f.label} className="rounded-xl bg-highlight/20 px-3 py-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-foreground/60">{f.label}</dt>
                    <dd className="font-heading text-[15px] font-extrabold leading-tight">{f.value}</dd>
                  </div>
                ))}
              </dl>
              <TwoStepOffer plan={plan} />
            </div>
          </div>

          <section className="mt-10">
            <h2 className="text-xl font-bold tracking-tight">Ils ont choisi leur maison avec WOOPLANS</h2>
            <p className="mb-3 mt-0.5 text-sm text-muted">Des clients au Sénégal, au Mali et en Côte d&apos;Ivoire</p>
            <Testimonials variant="row" source="plan_etapes" items={TESTIMONIALS_PLAN_DEVIS} />
          </section>

          <TwoStepValue plan={plan} bonusPlans={bonusPlans} />

          <TwoStepTimeline plan={plan} offer={etapes} />

          <section className="mt-10 max-w-3xl">
            <h2 className="mb-3 text-xl font-bold tracking-tight">La maison en détail</h2>
            <PlanSpecs plan={plan} />
            <div className="mt-5">
              <Etape1Button plan={plan} ctaId="plan_etape1_details" className="btn-cta w-full py-3.5 text-base" />
              <OfferReassurance className="mt-2.5" />
            </div>
          </section>

          {faq ? (
            <section className="mt-10 max-w-3xl">
              <h2 className="mb-3 text-xl font-bold tracking-tight">Vos questions</h2>
              <Faq items={faq} />
              <FaqJsonLd items={faq} />
            </section>
          ) : null}

          <section className="mt-10 max-w-3xl">
            <details className="group rounded-2xl border border-outline bg-surface p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                Description complète du modèle
                <span className="text-xl text-primary transition-transform group-open:rotate-45" aria-hidden>+</span>
              </summary>
              {plan.summary ? <p className="mt-3 leading-relaxed text-foreground/80">{plan.summary}</p> : null}
              <PlanDescription description={description} />
            </details>
          </section>

          <div className="mt-10 rounded-2xl bg-primary p-5 text-center text-white">
            <p className="font-heading text-lg font-extrabold">Je démarre mon projet maintenant</p>
            <p className="mt-1 text-sm text-white/85">
              {formatFcfa(etape1Price())} au lieu de <span className="line-through">{formatFcfa(etape1AnchorPrice())}</span>
              {etape1Bonus(plan.category) ? <> · 🎁 + {etape1Bonus(plan.category)?.count} plans offerts aujourd&apos;hui</> : <> · aujourd&apos;hui seulement</>}
            </p>
            <Etape1Button plan={plan} ctaId="plan_etape1_bas" className="btn-cta mt-4 w-full py-3.5 text-base" />
            <OfferReassurance dark className="mt-3" />
          </div>

          {similar.length > 0 ? (
            <section className="mt-14">
              <h2 className="mb-5 text-xl font-bold tracking-tight">D&apos;autres maisons qui pourraient vous plaire</h2>
              <PlanGrid plans={similar} eagerFirst={0} />
            </section>
          ) : null}
        </div>

        {/* Barre visible dès que le bouton de la carte n'est pas à l'écran : la mosaïque le pousse sous le premier écran. */}
        <StickyOfferBar whenButtonHidden>
          <div className="flex items-center gap-3">
            <p className="shrink-0 leading-tight">
              <span className="block font-heading text-lg font-extrabold tabular-nums">{formatFcfa(etape1Price())}</span>
              <span className="block text-[11px] text-muted">
                au lieu de <span className="line-through">{formatFcfa(etape1AnchorPrice())}</span>
              </span>
            </p>
            <Etape1Button plan={plan} ctaId="plan_etape1_sticky" label="Télécharger" className="btn-cta w-full py-3 text-base" />
          </div>
        </StickyOfferBar>
      </>
    );
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      <div className="container-page py-8 md:py-12">
        <nav className="mb-6 text-sm text-muted" aria-label="Fil d'Ariane">
          <Link href="/" className="hover:text-primary">Accueil</Link> /{" "}
          <Link href={categoryPath} className="hover:text-primary">{categoryLabel}</Link> / <span className="text-foreground">{plan.name}</span>
        </nav>

        <div className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
          <PlanGallery images={images} alt={planImageAlt(plan)} />

          <div>
            <p className="eyebrow">{CATEGORY_LABELS[plan.category]} · Réf. {plan.code}</p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight md:text-4xl">
              {plan.name}
              <span className="mt-1 block text-base font-medium text-foreground/70 md:text-lg">
                Plan de {CATEGORY_LABELS[plan.category].toLowerCase()} moderne {plan.bedrooms} chambres · {plan.surfaceTotal} m² · {levelsLabel(plan.levels)}
              </span>
            </h1>

            {/*
              Ordre de la fiche (visiteurs mobiles venus d'une pub) : la maison, puis tout de suite l'offre.
              Avant : budget, résumé et 7 caractéristiques passaient avant l'offre (carte à ~2,4 écrans, bouton à ~3,3) ;
              5,5 % des visiteurs ouvraient le formulaire (PostHog, 7-9 nov.). Le détail technique vient après.
            */}
            {project ? (
              <ProjectOffer
                plan={plan}
                offer={project}
                planCount={planCount}
                online={online}
                downloads={downloads}
              />
            ) : (
            <>
            {budget ? (
              <div className="mt-6 rounded-2xl bg-primary/5 p-5">
                <p className="text-sm text-muted">Budget de construction indicatif</p>
                <p className="mt-1 text-2xl font-bold text-primary">{budget}</p>
                <p className="mt-1 text-xs text-muted">Hors terrain et honoraires. Le devis détaillé par lot est dans le Catalogue Premium.</p>
              </div>
            ) : null}
            {/*
              Une seule offre sur la fiche (décision de Tao, 16 nov. 2026) : le Catalogue Premium, qui contient le plan coté et le
              devis de ce modèle. Le guide à 1 900 FCFA reste l'entrée des pubs ; les plans complets sont proposés après le
              catalogue, sur WhatsApp. Plus d'offre « plan et devis » : le visiteur croyait acheter de quoi construire.
            */}
            <div className="mt-6 rounded-2xl border-2 border-highlight/70 bg-highlight/10 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">Catalogue Premium</p>
              <p className="mt-1 font-semibold">Le plan coté et le devis de ce modèle sont dans le Catalogue Premium</p>
              <p className="mt-1 text-sm text-foreground/75">{planCount && planCount > 1 ? `Avec ${planCount - 1} autres modèles de villas et duplex à comparer.` : "Avec tous nos autres modèles de villas et duplex à comparer."}</p>
              <ul className="mt-3 space-y-1.5 text-sm text-foreground/80">
                {PREMIUM_CONTENT.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="text-primary" aria-hidden>✓</span>
                    {item}
                  </li>
                ))}
              </ul>
              <Link href={SITE.catalogueUrl} data-cta="plan_detail" data-plan={plan.slug} className="btn-cta mt-5 w-full py-4 text-base">
                {SITE.catalogueCta}
              </Link>
              <p className="mt-2 text-center text-xs text-muted">
                <strong className="text-foreground">{formatFcfa(cataloguePrice())}</strong> · paiement unique · version numérique · accès à vie
              </p>
            </div>
            </>
            )}
          </div>
        </div>


        {project ? (
          <section className="mt-12">
            <h2 className="mb-1 text-xl font-semibold">Ils ont choisi leur maison avec WOOPLANS</h2>
            <p className="mb-4 text-sm text-muted">Nos clients parlent du Catalogue Premium, offert avec votre plan et devis</p>
            <Testimonials variant="row" source="plan" />
          </section>
        ) : null}

        {/* Juste après les témoignages (qui parlent du catalogue) : le bonus offert avec le plan et devis. */}
        {project && !planGiftEnabled() ? (
          <CatalogueBonus
            plan={plan}
            planCount={planCount}
            covers={similar.map((p) => p.coverImage).filter((c): c is string => Boolean(c))}
            online={online}
          />
        ) : null}

        <section className="mt-12 max-w-3xl">
          <h2 className="mb-4 text-xl font-semibold">Caractéristiques</h2>
          <PlanSpecs plan={plan} />
          {budget ? (
            <p className="mt-3 text-sm text-foreground/75">
              Budget de construction indicatif : <strong className="text-foreground">{budget}</strong> (hors terrain et honoraires).
            </p>
          ) : null}
        </section>

        {faq ? (
          <section className="mt-12 max-w-3xl">
            <h2 className="mb-4 text-xl font-semibold">Questions fréquentes</h2>
            <Faq items={faq} />
            <FaqJsonLd items={faq} />
          </section>
        ) : null}

        <section className="mt-12 max-w-3xl">
          <h2 className="text-xl font-semibold">À propos de ce modèle</h2>
          {plan.summary ? <p className="mt-3 leading-relaxed text-foreground/80">{plan.summary}</p> : null}
          <PlanDescription description={description} />
          {themes.length > 0 ? (
            <p data-focus-hide className="mt-4 text-sm text-foreground/75">
              Voir aussi :{" "}
              {themes.map((t, i) => (
                <span key={t.path}>
                  {i > 0 ? " · " : null}
                  <Link href={t.path} className="font-medium text-primary hover:underline">{t.h1.replace(/^./, (c) => c.toLowerCase())}</Link>
                </span>
              ))}
            </p>
          ) : null}
        </section>

        {!faq && teaser ? <PlanDevisTeaser slug={plan.slug} code={plan.code} teaser={teaser} /> : null}

        {similar.length > 0 ? (
          <section className="mt-16">
            <h2 className="mb-6 text-2xl font-semibold tracking-tight">Modèles similaires</h2>
            <PlanGrid plans={similar} eagerFirst={0} />
          </section>
        ) : null}
      </div>

      <StickyOfferBar>
        {project && planGiftEnabled() ? (
          <GiftPlanButton plan={plan} label="Recevoir gratuitement le plan et devis" ctaId="plan_cadeau_sticky" className="btn-cta w-full py-3.5" />
        ) : project ? (
          <>
            {/* Prix au-dessus du bouton : un bouton d'une seule ligne, plus net sur mobile. */}
            <p className="mb-1.5 flex items-baseline justify-center gap-2 whitespace-nowrap text-center leading-tight">
              <LocalAnchor className="text-sm font-medium text-foreground/50" />
              <span className="text-lg font-bold">
                <LocalPriceText part="amount" /> <span className="text-sm font-medium"><LocalPriceText part="currency" /></span>
              </span>
            </p>
            <div className="cta-pulse">
              <PlanDevisButton
                plan={plan}
                label="Recevoir mon plan et devis"
                ctaId="plan_projet_sticky"
                className="btn-cta w-full py-3 text-base"
                fallbackHref={online ? undefined : projectStartLink(plan)}
              />
            </div>
          </>
        ) : (
          <Link href={SITE.catalogueUrl} data-cta="plan_sticky" data-plan={plan.slug} className="btn-cta w-full py-3.5">
            {SITE.catalogueCta}
          </Link>
        )}
      </StickyOfferBar>
      {/* Offre à l'unité : la fiche est la page de vente du modèle, sans bandeau du catalogue en bas. */}
      {project && !planGiftEnabled() ? null : (
        <div className="mt-16">
          <CtaCatalogue ctaId="plan_band" title={project ? "Vous hésitez encore entre plusieurs modèles ?" : undefined} />
        </div>
      )}
    </>
  );
}

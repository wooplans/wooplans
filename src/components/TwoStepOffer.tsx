import type { FaqItem } from "@/components/Faq";
import { PaymentMethods } from "@/components/ProjectOffer";
import { CUSTOM_PLAN_DELIVERY, type CustomPlanOffer } from "@/lib/custom-plans";
import { PlanDevisButton } from "@/components/PlanDevisButton";
import { BonusDeadline, DailyOfferCountdown } from "@/components/DailyOffer";
import { responsiveImage, SIZES } from "@/lib/media-size";
import { etape1AnchorPrice, etape1Bonus, etape1Discount, etape1Price, etape1ProductId, etape2Offer, guaranteeDays } from "@/lib/etapes";
import { formatFcfa } from "@/lib/plans";
import { whatsappLink } from "@/lib/site";

/**
 * Fiche modèle en 2 étapes (idée de Tao du 28 nov. 2026, en ligne le 29 nov.), pour un visiteur froid venu d'une
 * pub Facebook, sur mobile. Une seule décision sur la page : télécharger le plan et devis (étape 1). L'étape 2
 * (plans complets, prix réduit pour les acheteurs de l'étape 1) est annoncée en une ligne, facultative, pour que
 * l'acheteur sache dès l'achat qu'il y a une suite (sur 90 jours, aucun acheteur du plan et devis seul n'était revenu)
 * et qu'il ne croie pas acheter de quoi construire (raison de l'arrêt de l'offre plan et devis, 16 nov. 2026).
 */

type Plan = { slug: string; code: string; name: string; category: string };

function amount(value: number) {
  return new Intl.NumberFormat("fr-FR").format(value).replace(/ | /g, " ");
}

/** Lien de l'étape 1 tant que le produit Chariow à 19 000 n'existe pas : la commande passe par WhatsApp. */
export function etape1Link(plan: Plan) {
  return whatsappLink(`Bonjour WOOPLANS, je veux télécharger le plan et devis du modèle ${plan.code} (${plan.name}) à ${formatFcfa(etape1Price())}.`);
}

/**
 * Bouton d'achat de l'étape 1 : formulaire court puis paiement Chariow (produit de src/config/etapes.json) ;
 * WhatsApp si aucun produit n'est renseigné.
 */
export function Etape1Button({ plan, ctaId, className, label = "Télécharger le plan et devis", wrapperClassName = "w-full" }: { plan: Plan; ctaId: string; className: string; label?: string; wrapperClassName?: string }) {
  // Pulsation + reflet qui balaie le bouton (demande de Tao du 30 nov. 2026 : des boutons qui appellent le clic).
  return (
    <div className={`cta-pulse cta-flash rounded-full ${wrapperClassName}`}>
      {etape1ProductId() ? (
        <PlanDevisButton plan={plan} label={label} ctaId={ctaId} className={className} etape1Price={etape1Price()} etape1Bonus={bonusText(plan)} />
      ) : (
        <a href={etape1Link(plan)} target="_blank" rel="noopener" data-cta={ctaId} data-plan={plan.slug} className={className}>
          {label}
        </a>
      )}
    </div>
  );
}

function bonusText(plan: Plan) {
  const b = etape1Bonus(plan.category);
  return b ? `+ ${b.count} plans et devis offerts aujourd'hui` : undefined;
}

/** Rassurance sous chaque bouton d'achat : garantie et livraison immédiate. */
export function OfferReassurance({ className = "", dark = false }: { className?: string; dark?: boolean }) {
  return (
    <p className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[13px] font-semibold ${dark ? "text-white/85" : "text-foreground/75"} ${className}`}>
      <span>✅ Satisfait ou remboursé</span>
      <span>⚡ PDF tout de suite</span>
    </p>
  );
}

/** Prix de l'offre du jour : « 19 000 FCFA » et « au lieu de 38 000 FCFA » barré. */
function OfferPrice({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-center gap-x-2.5 gap-y-0.5 text-center">
      <p className="font-heading text-[32px] font-extrabold leading-none tabular-nums">
        {amount(etape1Price())} <span className="text-base font-bold">FCFA</span>
      </p>
      <p className={`text-[15px] ${dark ? "text-white/60" : "text-foreground/55"}`}>
        au lieu de <span className="line-through tabular-nums">{amount(etape1AnchorPrice())} FCFA</span>
      </p>
    </div>
  );
}

/**
 * Carte d'achat du haut de la fiche (structure de l'ancienne page shop.wooplans.com, qui vendait bien) :
 * le prix du jour barré, le bonus du jour, le bouton, la garantie. Le compte à rebours est sur le bonus (décision de Tao
 * du 2 déc. 2026 : la réduction reste, l'urgence porte sur les plans offerts).
 */
export function TwoStepOffer({ plan }: { plan: Plan }) {
  const bonus = etape1Bonus(plan.category);
  return (
    <div id="offre" className="mt-4 scroll-mt-20 rounded-2xl border-2 border-primary/25 bg-surface p-4 text-center shadow-sm sm:p-5">
      <p className="flex items-center justify-center gap-2 text-sm font-bold text-primary">
        Plan coté + devis détaillé, en PDF
        <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-extrabold text-white">-{etape1Discount()} %</span>
      </p>
      <div className="mt-2.5">
        <OfferPrice />
      </div>
      {bonus ? (
        <a href="#bonus" className="mt-3 block rounded-xl border-2 border-dashed border-secondary/60 bg-secondary/10 px-3 py-2 text-[14px] font-extrabold leading-snug text-secondary">
          🎁 + {bonus.count} plans et devis offerts aujourd&apos;hui seulement
          <span className="block text-[12px] font-semibold text-foreground/65">d&apos;une valeur de {amount(bonus.value)} FCFA · voir les modèles ↓</span>
        </a>
      ) : (
        <DailyOfferCountdown className="mt-3" />
      )}
      {/* Repère de la barre fixe du bas. */}
      <div id="offre-bouton" className="mt-3">
        <Etape1Button plan={plan} ctaId="plan_etape1" className="btn-cta w-full px-4 py-3.5 text-base" />
      </div>
      <OfferReassurance className="mt-2.5" />
      <PaymentMethods className="mt-2 justify-center" />
    </div>
  );
}

/**
 * Bloc « Ce que vous recevez tout de suite » (bloc sombre de l'ancienne page) : le contenu, le bonus PDF,
 * le compte à rebours du jour et le bouton.
 */
type BonusPlan = { slug: string; code: string; name: string; bedrooms: number; surfaceTotal: number; coverImage: string | null };

export function TwoStepValue({ plan, bonusPlans = [] }: { plan: Plan; bonusPlans?: BonusPlan[] }) {
  const bonus = etape1Bonus(plan.category, plan.code);
  const items = [
    "Le plan de distribution avec toutes les dimensions",
    "Le devis détaillé, de la fondation aux finitions",
    "La taille de terrain qu'il vous faut",
    "Un échange avec un architecte sur WhatsApp",
  ];
  return (
    <section className="mt-10 overflow-hidden rounded-2xl bg-foreground text-white">
      <div className="p-5 sm:p-6">
        <p className="text-center text-xs font-bold uppercase tracking-wide text-highlight">🔥 Offre du jour : -{etape1Discount()} %</p>
        <h2 className="mt-1 text-center text-xl font-extrabold leading-tight tracking-tight">Ce que vous recevez tout de suite</h2>
        <ul className="mt-4 space-y-2.5">
          {items.map((item) => (
            <li key={item} className="flex gap-2.5 text-[15px] leading-snug">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-highlight text-xs font-black text-foreground" aria-hidden>
                ✓
              </span>
              {item}
            </li>
          ))}
        </ul>
        {bonus ? (
          <div id="bonus" className="mt-5 scroll-mt-14 rounded-xl border-2 border-dashed border-highlight/70 p-4">
            <span className="rounded-md bg-highlight px-2 py-0.5 text-xs font-extrabold text-foreground">🎁 Bonus du jour</span>
            <p className="mt-2 text-[17px] font-extrabold leading-snug">
              + {bonus.count} plans et devis de {bonus.label} offerts
            </p>
            <p className="mt-1 text-sm text-white/80">
              Plan de distribution, devis détaillé et taille de terrain, comme votre plan : d&apos;une valeur de{" "}
              <span className="font-bold text-highlight">{amount(bonus.value)} FCFA</span>, pour comparer avant de choisir.
            </p>
            {bonusPlans.length > 0 ? (
              <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {bonusPlans.map((p) => (
                  <li key={p.code} className="overflow-hidden rounded-lg bg-white/10">
                    <div className="relative aspect-[4/3] bg-white/10">
                      {p.coverImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img {...responsiveImage(p.coverImage, [160, 320], SIZES.card)} alt={p.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      ) : null}
                      <span className="absolute left-1 top-1 rounded bg-highlight px-1 text-[10px] font-extrabold text-foreground">OFFERT</span>
                    </div>
                    <p className="px-1.5 py-1 text-[11px] font-semibold leading-tight">
                      {p.code}
                      <span className="block font-normal text-white/70">
                        {p.bedrooms} ch. · {p.surfaceTotal} m²
                      </span>
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-4 rounded-xl bg-white px-3 py-3 text-foreground">
              <DailyOfferCountdown label="Bonus offert encore pendant" />
              <BonusDeadline className="mt-1 text-center text-[12px] font-semibold text-foreground/65" />
            </div>
          </div>
        ) : null}
        <div className="mt-5 text-center">
          <OfferPrice dark />
          {bonus ? null : (
            <div className="mt-3 rounded-xl bg-white px-3 py-3 text-foreground">
              <DailyOfferCountdown />
            </div>
          )}
          <Etape1Button plan={plan} ctaId="plan_etape1_offre" label="Profiter de l'offre maintenant" className="btn-cta mt-3 w-full px-4 py-3.5 text-base" />
          <OfferReassurance dark className="mt-3" />
        </div>
      </div>
    </section>
  );
}

/** Comment ça marche, en 3 temps : de l'achat aux plans complets. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function TwoStepTimeline(_props: { plan: Plan; offer: CustomPlanOffer }) {
  const steps = [
    { title: "Vous téléchargez le plan et devis", text: `${formatFcfa(etape1Price())}, payé par Mobile Money. Le PDF arrive sur votre téléphone.` },
    { title: "Vous l'étudiez en famille", text: "Vous comparez le coût à votre budget et la maison à votre terrain. Vous notez ce que vous voulez changer." },
    {
      title: "Vous passez aux plans complets, si vous le souhaitez",
      // Prix de l'étape 2 dans la FAQ seulement (décision de Tao du 30 nov. 2026 : un frein en haut de page).
      text: `Nous adaptons la maison à votre terrain : fondation, façades, coupes, toiture. Livrés en ${CUSTOM_PLAN_DELIVERY}, à un prix réservé aux acheteurs du plan et devis.`,
    },
  ];
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold tracking-tight">Comment ça marche</h2>
      <ol className="mt-4 space-y-0">
        {steps.map((s, i) => (
          <li key={s.title} className="relative grid grid-cols-[32px_1fr] gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 ? <span className="absolute bottom-0 left-[15px] top-8 w-0.5 bg-outline" aria-hidden /> : null}
            <span
              className={`relative grid h-8 w-8 place-items-center rounded-full font-heading text-sm font-extrabold ${
                i === 0 ? "bg-primary text-white" : "border-2 border-outline bg-surface text-muted"
              }`}
              aria-hidden
            >
              {i + 1}
            </span>
            <div className="pt-1">
              <p className="font-semibold leading-snug">{s.title}</p>
              <p className="mt-0.5 text-sm text-foreground/70">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** FAQ de la fiche en 2 étapes : les questions d'un visiteur qui ne connaît pas WOOPLANS. */
export function twoStepFaq({ plan, offer }: { plan: Plan; offer: CustomPlanOffer }): FaqItem[] {
  const step2 = etape2Offer(plan.category, offer.price);
  const bonus = etape1Bonus(plan.category);
  const deliverables = offer.deliverables.map((d) => d.charAt(0).toLowerCase() + d.slice(1)).join(", ");
  return [
    {
      question: "Et si le plan et devis ne me convient pas ?",
      answer: `Vous êtes remboursé. Écrivez-nous sur WhatsApp dans les ${guaranteeDays()} jours qui suivent votre achat : nous vous remboursons, sans discussion.`,
    },
    ...(bonus
      ? [
          {
            question: "Comment je reçois les plans offerts ?",
            answer: `Les ${bonus.count} plans et devis de ${bonus.label} offerts aujourd'hui vous sont envoyés en PDF avec votre plan et devis, dès le paiement validé. C'est un cadeau : ils sont inclus dans le prix.`,
          },
        ]
      : []),
    {
      question: "Comment je reçois le plan et devis ?",
      answer: "En PDF sur votre téléphone, dès que votre paiement Mobile Money est validé. Nous vous l'envoyons aussi sur WhatsApp.",
    },
    {
      question: "Puis-je construire avec le plan et devis ?",
      answer: `Non. Il sert à choisir votre maison et à connaître son coût. Pour construire, il faut les plans complets (${deliverables}).`,
    },
    ...(step2
      ? [
          {
            question: "Combien coûtent les plans complets ?",
            answer: `${formatFcfa(step2.fullPrice)} au prix normal, ${formatFcfa(step2.price)} si vous avez déjà le plan et devis de ce modèle. Vous n'êtes pas obligé de les commander. Livraison en ${CUSTOM_PLAN_DELIVERY}.`,
          },
        ]
      : []),
    {
      question: "Puis-je modifier la maison ?",
      answer: "Oui, c'est le but des plans complets : une chambre en plus, un salon plus grand, un garage… Notez vos changements en lisant le plan et devis, puis envoyez-les-nous sur WhatsApp.",
    },
    {
      question: "Le coût de construction est-il le même dans mon pays ?",
      answer: "C'est une estimation pour vous donner un ordre d'idée par poste (fondation, murs, toiture…). Les prix varient selon la ville et les matériaux choisis.",
    },
  ];
}

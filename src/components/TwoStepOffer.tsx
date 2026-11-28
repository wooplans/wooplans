import type { FaqItem } from "@/components/Faq";
import { PaymentMethods } from "@/components/ProjectOffer";
import { CUSTOM_PLAN_DELIVERY, type CustomPlanOffer } from "@/lib/custom-plans";
import { etape1Price, etape2Offer } from "@/lib/etapes";
import { formatFcfa } from "@/lib/plans";
import { whatsappLink } from "@/lib/site";

/**
 * Fiche modèle en 2 étapes (aperçu ?apercu=etapes, idée de Tao du 28 nov. 2026).
 * Le visiteur achète le plan et devis du modèle (étape 1) en sachant dès la fiche ce qui suit : les plans complets
 * personnalisés (étape 2), dont le prix réduit pour les acheteurs de l'étape 1 est affiché. But : que l'acheteur
 * revienne pour l'étape 2 (sur 90 jours, aucun acheteur du plan et devis seul n'était revenu) et qu'il ne croie pas
 * acheter de quoi construire (raison de l'arrêt de l'offre plan et devis, 16 nov. 2026).
 */

type Plan = { slug: string; code: string; name: string; category: string };

/** Ce que contient le PDF de l'étape 1 (même document que le plan et devis vendu jusqu'ici). */
const ETAPE1_ITEMS = [
  "Plan de distribution avec les dimensions de chaque pièce",
  "Devis estimatif de construction, poste par poste",
  "Terrain minimum conseillé pour ce modèle",
];

/** Lien de l'étape 1 tant que le produit Chariow à 19 000 n'existe pas : la commande passe par WhatsApp. */
export function etape1Link(plan: Plan) {
  return whatsappLink(
    `Bonjour WOOPLANS, je veux télécharger le plan et devis du modèle ${plan.code} (${plan.name}) à ${formatFcfa(etape1Price())}.`,
  );
}

/** Lien de l'étape 2 (plans complets), pour qui a déjà le plan et devis. */
function etape2Link(plan: Plan) {
  return whatsappLink(`Bonjour WOOPLANS, j'ai le plan et devis du modèle ${plan.code}. Je veux passer aux plans complets. Voici mes modifications :`);
}

export function Etape1Button({ plan, ctaId, className }: { plan: Plan; ctaId: string; className: string }) {
  return (
    <a href={etape1Link(plan)} target="_blank" rel="noopener" data-cta={ctaId} data-plan={plan.slug} className={className}>
      Télécharger le plan et devis
    </a>
  );
}

/** Carte du haut de la fiche : les 2 étapes, l'étape 1 mise en avant avec le seul bouton d'achat. */
export function TwoStepOffer({ plan, offer }: { plan: Plan; offer: CustomPlanOffer }) {
  const step2 = etape2Offer(plan.category, offer.price);
  return (
    <div id="offre" className="mt-5 scroll-mt-20 overflow-hidden rounded-2xl border border-outline bg-surface">
      <div className="px-4 pb-1 pt-4 sm:px-5">
        <h2 className="text-xl font-extrabold leading-tight tracking-tight">Votre projet en 2 étapes</h2>
        <p className="mt-0.5 text-sm text-muted">Commencez petit. Vous décidez de la suite une fois le plan en main.</p>
      </div>

      {/* Étape 1 : mise en avant. */}
      <div className="grid grid-cols-[34px_1fr] gap-3 border-y-2 border-highlight bg-highlight/15 px-4 py-4 sm:px-5">
        <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-primary font-heading text-[15px] font-extrabold text-white" aria-hidden>
          1
        </span>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-primary">Aujourd&apos;hui · téléchargement immédiat</p>
          <h3 className="mt-0.5 text-lg font-extrabold leading-snug">Le plan et le devis du modèle {plan.code}</h3>
          <ul className="mt-2 space-y-1 text-sm text-foreground/80">
            {ETAPE1_ITEMS.map((item) => (
              <li key={item} className="flex gap-2">
                <span className="font-bold text-primary" aria-hidden>✓</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 font-heading text-3xl font-extrabold tabular-nums">
            {new Intl.NumberFormat("fr-FR").format(etape1Price()).replace(/ | /g, " ")} <span className="text-base font-bold">FCFA</span>
          </p>
          {/* Repère de la barre fixe du bas : elle n'apparaît qu'une fois ce bouton dépassé (StickyOfferBar). */}
          <div id="offre-bouton" className="mt-3">
            <Etape1Button plan={plan} ctaId="plan_etape1" className="btn-cta w-full px-4 py-3.5 text-base" />
          </div>
          <PaymentMethods className="mt-2.5 justify-center" />
          <p className="mt-2 text-center text-sm text-foreground/75">PDF envoyé dès le paiement validé, aussi sur WhatsApp</p>
        </div>
      </div>

      {/* Étape 2 : visible, prix affiché, sans bouton d'achat. */}
      {step2 ? (
        <div className="grid grid-cols-[34px_1fr] gap-3 bg-background px-4 py-4 sm:px-5">
          <span className="grid h-[34px] w-[34px] place-items-center rounded-full border-2 border-dashed border-muted font-heading text-[15px] font-extrabold text-muted" aria-hidden>
            2
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">Plus tard · quand vous êtes prêt</p>
            <h3 className="mt-0.5 text-lg font-extrabold leading-snug">Vos plans complets personnalisés</h3>
            <p className="mt-1 text-sm text-foreground/75">
              Nous adaptons le modèle à vos modifications et à votre terrain : fondation, façades, coupes, toiture, fosse septique. Livrés en{" "}
              {CUSTOM_PLAN_DELIVERY}.
            </p>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
              <span className="text-base font-semibold text-foreground/50 line-through tabular-nums">{formatFcfa(step2.fullPrice)}</span>
              <span className="font-heading text-xl font-extrabold tabular-nums">{formatFcfa(step2.price)}</span>
            </p>
            <p className="mt-1 text-[13px] text-foreground/75">Prix réservé aux clients qui ont déjà le plan et devis du modèle.</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Déroulé après l'achat : ce que fait l'acheteur entre l'étape 1 et l'étape 2. */
export function TwoStepTimeline() {
  const steps = [
    { when: "Jour 0", title: "Vous téléchargez le plan et devis", text: "Sur votre téléphone, juste après le paiement Mobile Money.", next: false },
    {
      when: "Les jours suivants",
      title: "Vous étudiez le modèle en famille",
      text: "Vous comparez le devis à votre budget et les dimensions à votre terrain. Vous notez ce que vous voulez changer.",
      next: false,
    },
    {
      when: "Quand vous êtes prêt",
      title: "Vous nous envoyez vos modifications sur WhatsApp",
      text: "Une chambre de plus, une cuisine ouverte, un garage… Nous vous confirmons ce qui est faisable sur votre terrain.",
      next: true,
    },
    { when: `+ ${CUSTOM_PLAN_DELIVERY}`, title: "Vous recevez vos plans complets", text: "Le dossier pour lancer votre chantier, à vos mesures.", next: true },
  ];
  return (
    <section className="mt-12 max-w-3xl">
      <h2 className="text-xl font-semibold">Comment ça se passe après l&apos;achat</h2>
      <ol className="mt-4 divide-y divide-dashed divide-outline">
        {steps.map((s) => (
          <li key={s.title} className="grid grid-cols-[96px_1fr] gap-3 py-3">
            <span className={`font-heading text-sm font-extrabold ${s.next ? "text-muted" : "text-primary"}`}>{s.when}</span>
            <div>
              <p className="font-semibold">{s.title}</p>
              <p className="text-sm text-foreground/70">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Détail de l'étape 2 : contenu du dossier complet et calcul du prix. */
export function TwoStepDetails({ plan, offer }: { plan: Plan; offer: CustomPlanOffer }) {
  const step2 = etape2Offer(plan.category, offer.price);
  if (!step2) return null;
  return (
    <section className="mt-12">
      <h2 className="text-xl font-semibold">Étape 2 : vos plans complets personnalisés</h2>
      <p className="mt-1 max-w-2xl text-sm text-foreground/70">
        Le prix est affiché dès maintenant pour que vous sachiez où vous allez. Pas de surprise après le téléchargement.
      </p>
      <div className="mt-4 grid gap-5 rounded-2xl border border-outline bg-surface p-5 md:grid-cols-[1.1fr_1fr]">
        <div>
          <h3 className="font-semibold">Ce que contient le dossier complet</h3>
          <ul className="mt-2 space-y-1.5 text-sm text-foreground/80">
            {offer.deliverables.map((d) => (
              <li key={d} className="flex gap-2">
                <span className="font-bold text-primary" aria-hidden>✓</span>
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl bg-background p-4 text-sm tabular-nums">
          <p className="flex justify-between gap-3 py-1">
            <span>Plans complets ({offer.title.toLowerCase()})</span>
            <span>{formatFcfa(step2.fullPrice)}</span>
          </p>
          <p className="flex justify-between gap-3 py-1 text-primary">
            <span>Réduction client plan et devis</span>
            <span>− {formatFcfa(step2.saving)}</span>
          </p>
          <p className="mt-1 flex justify-between gap-3 border-t border-outline pt-2 text-base font-extrabold">
            <span>Votre prix</span>
            <span>{formatFcfa(step2.price)}</span>
          </p>
          <p className="mt-2 text-xs text-muted">Livraison en {CUSTOM_PLAN_DELIVERY} après validation de vos modifications.</p>
          <a
            href={etape2Link(plan)}
            target="_blank"
            rel="noopener"
            data-cta="plan_etape2"
            data-plan={plan.slug}
            className="mt-3 inline-block text-sm font-semibold text-primary hover:underline"
          >
            J&apos;ai déjà le plan et devis : passer à l&apos;étape 2 →
          </a>
        </div>
      </div>
    </section>
  );
}

/** FAQ de la fiche en 2 étapes (seulement des réponses décidées par Tao). */
export function twoStepFaq({ plan, offer }: { plan: Plan; offer: CustomPlanOffer }): FaqItem[] {
  const step2 = etape2Offer(plan.category, offer.price);
  const step1 = formatFcfa(etape1Price());
  const deliverables = offer.deliverables.map((d) => d.charAt(0).toLowerCase() + d.slice(1)).join(", ");
  return [
    {
      question: "Puis-je construire avec le plan et devis ?",
      answer: `Non. Il sert à choisir le modèle et à estimer votre budget. Pour construire, il faut les plans complets (${deliverables}) : c'est l'étape 2.`,
    },
    ...(step2
      ? [
          {
            question: "Combien coûtent ensuite les plans complets ?",
            answer: `${formatFcfa(step2.fullPrice)} au prix normal. Si vous avez déjà le plan et devis du modèle ${plan.code}, vous les payez ${formatFcfa(step2.price)}. Livraison en ${CUSTOM_PLAN_DELIVERY}.`,
          },
          {
            question: "Pourquoi ne pas commander directement les plans complets ?",
            answer: `Vous pouvez. Mais la plupart de nos clients préfèrent d'abord étudier le plan et le devis avant de s'engager. Pour ${step1}, vous vérifiez que le modèle vous convient, et vous gardez le prix réduit pour la suite.`,
          },
        ]
      : []),
    {
      question: "Comment je reçois le plan et devis ?",
      answer: "En PDF, dès que votre paiement Mobile Money est validé. Nous vous l'envoyons aussi sur WhatsApp.",
    },
  ];
}

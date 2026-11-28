import type { FaqItem } from "@/components/Faq";
import { PaymentMethods } from "@/components/ProjectOffer";
import { CUSTOM_PLAN_DELIVERY, type CustomPlanOffer } from "@/lib/custom-plans";
import { etape1Price, etape2Offer } from "@/lib/etapes";
import { formatFcfa } from "@/lib/plans";
import { whatsappLink } from "@/lib/site";

/**
 * Fiche modèle en 2 étapes (aperçu ?apercu=etapes, idée de Tao du 28 nov. 2026), pour un visiteur froid venu d'une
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

export function Etape1Button({ plan, ctaId, className, label = "Télécharger le plan et devis" }: { plan: Plan; ctaId: string; className: string; label?: string }) {
  return (
    <a href={etape1Link(plan)} target="_blank" rel="noopener" data-cta={ctaId} data-plan={plan.slug} className={className}>
      {label}
    </a>
  );
}

/** Carte d'achat du haut de la fiche, allégée : ce qu'on reçoit en une ligne, le prix, le bouton ; l'étape 2 en une ligne. */
export function TwoStepOffer({ plan, offer }: { plan: Plan; offer: CustomPlanOffer }) {
  const step2 = etape2Offer(plan.category, offer.price);
  return (
    <div id="offre" className="mt-4 scroll-mt-20 rounded-2xl border border-outline bg-surface p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold leading-tight tracking-tight">Plan et devis de cette maison</h2>
          <p className="mt-0.5 text-sm text-foreground/70">Plan coté et coût de construction poste par poste, en PDF.</p>
        </div>
        <span className="shrink-0 rounded-full bg-highlight/25 px-2.5 py-1 text-[11px] font-bold text-primary">Étape 1</span>
      </div>
      <p className="mt-3 font-heading text-[30px] font-extrabold leading-none tabular-nums">
        {amount(etape1Price())} <span className="text-base font-bold">FCFA</span>
      </p>
      {/* Repère de la barre fixe du bas. */}
      <div id="offre-bouton" className="mt-3">
        <Etape1Button plan={plan} ctaId="plan_etape1" className="btn-cta w-full px-4 py-3.5 text-base" />
      </div>
      <PaymentMethods className="mt-2.5 justify-center" />
      {step2 ? (
        <p className="mt-3 border-t border-outline pt-3 text-[13px] leading-snug text-foreground/75">
          <span className="font-semibold text-foreground">Étape 2, si vous voulez :</span> plans complets adaptés à votre terrain,{" "}
          <strong className="whitespace-nowrap text-foreground">{formatFcfa(step2.price)}</strong>{" "}
          <span className="whitespace-nowrap text-foreground/45 line-through">{formatFcfa(step2.fullPrice)}</span>
        </p>
      ) : null}
    </div>
  );
}

/** Comment ça marche, en 3 temps : de l'achat aux plans complets. */
export function TwoStepTimeline({ plan, offer }: { plan: Plan; offer: CustomPlanOffer }) {
  const step2 = etape2Offer(plan.category, offer.price);
  const steps = [
    { title: "Vous téléchargez le plan et devis", text: `${formatFcfa(etape1Price())}, payé par Mobile Money. Le PDF arrive sur votre téléphone.` },
    { title: "Vous l'étudiez en famille", text: "Vous comparez le coût à votre budget et la maison à votre terrain. Vous notez ce que vous voulez changer." },
    {
      title: "Vous passez aux plans complets, si vous le souhaitez",
      text: step2
        ? `Nous adaptons la maison à votre terrain : fondation, façades, coupes, toiture. ${formatFcfa(step2.price)}, livrés en ${CUSTOM_PLAN_DELIVERY}.`
        : `Nous adaptons la maison à votre terrain : fondation, façades, coupes, toiture. Livrés en ${CUSTOM_PLAN_DELIVERY}.`,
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
  const deliverables = offer.deliverables.map((d) => d.charAt(0).toLowerCase() + d.slice(1)).join(", ");
  return [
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

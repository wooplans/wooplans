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

/** Ce que contient le PDF de l'étape 1 (même document que le plan et devis vendu jusqu'ici). */
const ETAPE1_ITEMS = ["Le plan avec les dimensions de chaque pièce", "Le coût de construction, poste par poste", "La taille de terrain qu'il vous faut"];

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

/** Carte d'achat du haut de la fiche : l'étape 1 (prix, bouton), l'étape 2 en une ligne. */
export function TwoStepOffer({ plan, offer }: { plan: Plan; offer: CustomPlanOffer }) {
  const step2 = etape2Offer(plan.category, offer.price);
  return (
    <div id="offre" className="mt-4 scroll-mt-20 rounded-2xl border-2 border-highlight bg-highlight/10 p-4 sm:p-5">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">Étape 1 · disponible tout de suite</p>
      <h2 className="mt-1 text-xl font-extrabold leading-tight tracking-tight">Recevez le plan et le devis de cette maison</h2>

      <ul className="mt-3 space-y-2 text-[15px] leading-snug">
        {ETAPE1_ITEMS.map((item) => (
          <li key={item} className="flex gap-2.5">
            <span className="mt-px grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary text-[11px] font-bold text-white" aria-hidden>
              ✓
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 text-center">
        <p className="font-heading text-[34px] font-extrabold leading-none tabular-nums">
          {amount(etape1Price())} <span className="text-base font-bold">FCFA</span>
        </p>
        <p className="mt-1 text-xs text-muted">Paiement unique · PDF sur votre téléphone</p>
        {/* Repère de la barre fixe du bas : elle n'apparaît qu'une fois ce bouton dépassé (StickyOfferBar). */}
        <div id="offre-bouton" className="mt-3">
          <Etape1Button plan={plan} ctaId="plan_etape1" className="btn-cta w-full px-4 py-4 text-[17px]" />
        </div>
        <PaymentMethods className="mt-2.5 justify-center" />
        <p className="mt-2 text-[13px] text-foreground/75">Envoyé aussi sur votre WhatsApp</p>
      </div>

      {/* Étape 2 : annoncée en une ligne, facultative, prix connu d'avance. */}
      {step2 ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-dashed border-muted/60 bg-surface px-3 py-2.5">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-dashed border-muted text-xs font-bold text-muted" aria-hidden>
            2
          </span>
          <p className="text-[13px] leading-snug text-foreground/80">
            <strong className="text-foreground">Ensuite, si vous voulez :</strong> nous adaptons cette maison à votre terrain et à vos envies. Plans
            complets pour <strong className="whitespace-nowrap text-foreground">{formatFcfa(step2.price)}</strong>{" "}
            <span className="whitespace-nowrap text-foreground/50 line-through">{formatFcfa(step2.fullPrice)}</span>
          </p>
        </div>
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

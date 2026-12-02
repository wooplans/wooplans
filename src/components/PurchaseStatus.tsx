"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import catalogue from "@/config/catalogue.json";
import projet from "@/config/projet.json";
import { pixelPurchase } from "@/lib/pixel";
import { confirmBuyer } from "@/components/PromoCode";
import { UpsellOffer, type UpsellData } from "@/components/UpsellOffer";
import { etape1Price } from "@/lib/etapes";

type Status = {
  status: "unknown" | "started" | "paid" | "failed" | "abandoned";
  email: string | null;
  code: string | null;
  /** Achat du plan et devis d'un seul modèle (sinon Catalogue Premium). */
  plan?: { slug: string; code: string; name: string } | null;
  download?: string | null;
  /** Acheté avec le code de l'offre aux clients : prix non déduit des plans complets. */
  promo?: boolean;
  /** Offre aux clients (24 h après le paiement). */
  upsell?: UpsellData | null;
  /** Offre « plan et devis + Catalogue Premium offert » : accès Premium, le modèle est dans les fiches PDF. */
  offre?: { id: string; price: number } | null;
  /** Fiche en 2 étapes : prix réservé des plans complets pour cet acheteur de l'étape 1. */
  etape2?: { price: number; fullPrice: number; saving: number } | null;
  /** Bonus de l'étape 1 : 5 plans et devis de la catégorie. */
  bonus?: { url: string; label: string; count: number; codes?: string[] } | null;
};

const fcfa = (n: number) => `${n.toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} FCFA`;

/** Après l'étape 1 : ce qui suit (plans complets au prix réservé), pour information, sans bouton (décision de Tao). */
function Etape2Next({ etape2 }: { etape2: NonNullable<Status["etape2"]> }) {
  return (
    <div className="mt-10 rounded-2xl border border-outline bg-background p-5 text-left">
      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">Étape 2 · quand vous êtes prêt</p>
      <h2 className="mt-1 text-lg font-extrabold leading-snug">Vos plans complets, adaptés à votre terrain</h2>
      <ol className="mt-3 space-y-1.5 text-sm text-foreground/80">
        <li>1. Étudiez le plan et le devis en famille.</li>
        <li>2. Notez ce que vous voulez changer : une chambre en plus, un garage, la taille de votre terrain…</li>
        <li>3. Envoyez vos modifications à nos architectes : ils réalisent vos plans complets.</li>
      </ol>
      <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
        <span className="font-heading text-2xl font-extrabold">{fcfa(etape2.price)}</span>
        <span className="text-sm text-foreground/50 line-through">{fcfa(etape2.fullPrice)}</span>
        <span className="text-sm font-semibold text-primary">prix réservé aux acheteurs du plan et devis</span>
      </p>
    </div>
  );
}

/** Lien de connexion qui mène aux fiches PDF (email pré-rempli). */
function loginToDownloads(email: string | null) {
  return `/connexion?${email ? `email=${encodeURIComponent(email)}&` : ""}suite=${encodeURIComponent("/espace-premium/telechargements")}`;
}

/** Interroge le serveur jusqu'à la confirmation du paiement (notification Chariow). */
export function PurchaseStatus({ intentId, pixelId }: { intentId?: string; pixelId?: string }) {
  const [data, setData] = useState<Status | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async (n: number) => {
      const qs = intentId ? `?i=${encodeURIComponent(intentId)}` : "";
      const res = await fetch(`/api/achat/statut${qs}`, { cache: "no-store" }).catch(() => null);
      const json = (await res?.json().catch(() => null)) as Status | null;
      if (cancelled) return;
      if (json) setData(json);
      setAttempts(n);
      if (json?.status === "paid" && json.offre) {
        confirmBuyer();
        const key = `wp_purchase_${intentId ?? "x"}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          const code = json.plan?.code;
          pixelPurchase(pixelId, key, {
            value: json.offre.price,
            currency: "XAF",
            content_name: code ? `Plan et devis ${code} + Catalogue Premium offert` : "Plan et devis + Catalogue Premium offert",
            ...(code ? { content_ids: [code], content_type: "product" } : {}),
          });
        }
        return;
      }
      if (json?.status === "paid" && json.download) {
        // Paiement confirmé : les achats suivants sur cet appareil partent directement au paiement.
        confirmBuyer();
        const key = `wp_purchase_${intentId ?? "x"}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          // content_ids = code du modèle : Meta voit quel modèle se vend, campagne par campagne.
          const code = json.plan?.code;
          pixelPurchase(pixelId, key, {
            value: json.etape2 ? etape1Price() : projet.price,
            currency: "XAF",
            content_name: `Plan et devis ${code ?? ""}`.trim(),
            ...(code ? { content_ids: [code], content_type: "product" } : {}),
          });
        }
        return;
      }
      if (json?.status === "paid" && json.code) {
        const key = `wp_purchase_${intentId ?? "x"}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          pixelPurchase(pixelId, key, { value: catalogue.price, currency: "XAF", content_name: "Catalogue Premium Wooplans" });
        }
        return;
      }
      if (n < 40 && json?.status !== "failed") timer = setTimeout(() => poll(n + 1), n < 10 ? 3000 : 6000);
    };
    void poll(1);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [intentId, pixelId]);

  if (data?.status === "paid" && data.offre) {
    return <OffreConfirmed data={data} />;
  }

  if (data?.status === "paid" && data.plan && data.download) {
    return (
      <div className="card p-6 text-center md:p-10">
        <p className="text-4xl" aria-hidden>🎉</p>
        <h1 className="mt-3 text-2xl font-bold md:text-3xl">Paiement confirmé, votre plan et devis est prêt</h1>
        <p className="mt-3 text-foreground/75">
          {data.plan.name} (réf. {data.plan.code}) : plan de distribution avec les dimensions, surfaces des pièces et devis détaillé. Le lien vous
          est aussi envoyé par email.
        </p>
        <a href={data.download} className="btn-cta mt-8 px-8 py-4 text-base">Télécharger mon plan et devis</a>
        {data.bonus ? (
          <div className="mt-6 rounded-2xl border-2 border-dashed border-primary/40 p-4">
            <p className="font-bold">🎁 Votre bonus : {data.bonus.count} plans et devis de {data.bonus.label} offerts</p>
            {data.bonus.codes?.length ? <p className="mt-1 text-sm text-foreground/70">Modèles {data.bonus.codes.join(", ")}</p> : null}
            <a href={data.bonus.url} className="mt-3 inline-block rounded-full border-2 border-primary px-6 py-2.5 text-sm font-bold text-primary">Télécharger mon bonus</a>
          </div>
        ) : null}
        {data.etape2 ? <Etape2Next etape2={data.etape2} /> : data.upsell ? <UpsellOffer upsell={data.upsell} /> : null}
      </div>
    );
  }

  if (data?.status === "paid") {
    return (
      <div className="card p-6 text-center md:p-10">
        <p className="text-4xl" aria-hidden>🎉</p>
        <h1 className="mt-3 text-2xl font-bold md:text-3xl">Paiement confirmé, bienvenue !</h1>
        <p className="mt-3 text-foreground/75">
          Votre Catalogue Premium vous est envoyé par email{data.email ? ` à ${data.email}` : ""}. Voici votre code d&apos;accès personnel à l&apos;espace Premium :
        </p>
        {data.code ? (
          <div className="mx-auto mt-6 max-w-xs rounded-2xl border-2 border-dashed border-primary bg-primary/5 p-5">
            <p className="font-mono text-3xl font-extrabold tracking-[0.2em] text-primary">{data.code}</p>
            <button
              type="button"
              className="mt-3 text-sm font-semibold text-primary hover:underline"
              onClick={() => {
                void navigator.clipboard?.writeText(data.code!);
                setCopied(true);
              }}
            >
              {copied ? "Code copié ✓" : "Copier le code"}
            </button>
          </div>
        ) : (
          <p className="mt-6 text-sm text-muted">Votre code vient de vous être envoyé par email.</p>
        )}
        <p className="mt-4 text-sm text-muted">Notez-le : il vous servira à vous connecter depuis n&apos;importe quel téléphone.</p>
        <Link href={`/connexion${data.email ? `?email=${encodeURIComponent(data.email)}` : ""}`} className="btn-cta mt-8 px-8 py-4 text-base">
          Accéder à mon espace Premium
        </Link>
      </div>
    );
  }

  if (data?.status === "failed") {
    return (
      <div className="card p-8 text-center">
        <h1 className="text-2xl font-bold">Le paiement n&apos;a pas abouti</h1>
        <p className="mt-3 text-foreground/75">Aucun montant n&apos;a été débité. Vous pouvez réessayer quand vous voulez.</p>
        <Link href={data.plan ? `/catalogue/${data.plan.slug}` : "/catalogue-premium"} className="btn-cta mt-6">Réessayer</Link>
      </div>
    );
  }

  const waiting = attempts < 40;
  return (
    <div className="card p-8 text-center">
      {waiting ? <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-primary/20 border-t-primary" /> : null}
      <h1 className="mt-5 text-2xl font-bold">{waiting ? "Nous confirmons votre paiement…" : "Confirmation en cours"}</h1>
      <p className="mt-3 text-foreground/75">
        {waiting
          ? "Cela prend généralement moins d'une minute. Ne fermez pas cette page."
          : data?.plan
            ? "La confirmation prend plus de temps que prévu. Dès qu'elle arrive, vous recevez votre plan et devis par email."
            : "La confirmation prend plus de temps que prévu. Dès qu'elle arrive, vous recevez votre catalogue et votre code d'accès par email."}
      </p>
      {!waiting && !data?.plan ? (
        <p className="mt-4 text-sm text-muted">
          Déjà reçu votre code ? <Link href="/connexion" className="font-semibold text-primary">Connectez-vous</Link>
        </p>
      ) : null}
    </div>
  );
}

/**
 * Offre payée : un bouton connecte l'acheteur (navigateur de l'achat) et ouvre ses fiches PDF, où le modèle l'attend.
 * Autre navigateur ou délai dépassé : page de connexion avec le code reçu par email.
 */
function OffreConfirmed({ data }: { data: Status }) {
  const [opening, setOpening] = useState(false);
  async function open() {
    setOpening(true);
    const res = await fetch("/api/achat/acces", { method: "POST" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { url?: string } | null;
    window.location.href = res?.ok && body?.url ? body.url : loginToDownloads(data.email);
  }
  return (
    <div className="card p-6 text-center md:p-10">
      <p className="text-4xl" aria-hidden>🎉</p>
      <h1 className="mt-3 text-2xl font-bold md:text-3xl">Paiement confirmé, votre plan et devis est prêt</h1>
      <p className="mt-3 text-foreground/75">
        {data.plan ? `${data.plan.name} (réf. ${data.plan.code}) vous attend` : "Votre plan et devis vous attend"} dans votre espace Premium, rubrique
        « Fiches PDF ». <strong>Bonus :</strong> le Catalogue Premium vous est offert.
      </p>
      <button type="button" onClick={open} disabled={opening} className="btn-cta mt-8 px-8 py-4 text-base">
        {opening ? "Ouverture…" : "Accéder à mon plan et devis"}
      </button>
    </div>
  );
}

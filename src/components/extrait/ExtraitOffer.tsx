import { Countdown } from "@/components/offre/Countdown";
import { TrackedLink } from "@/components/extrait/ExtraitTracker";
import { deadlineLabel, type Offer } from "@/lib/catalogue-offer";
import { EXTRAIT_SUITE_PATH } from "@/lib/lead-offers";
import { formatFcfa } from "@/lib/plans";
import { catalogueStrikePrice } from "@/lib/site";

/** Offre du Catalogue Premium sur l'extrait en ligne : prix réservé et vraie date de fin, sinon prix public. */
export function ExtraitOffer({
  id,
  offer,
  publicPrice,
  total,
  compact = false,
  guide = false,
}: {
  id: string;
  offer: Offer;
  publicPrice: number;
  total: number;
  compact?: boolean;
  /** Acheteur du guide (/mon-guide) : texte plus doux, page du catalogue « de=guide ». */
  guide?: boolean;
}) {
  const reserved = offer.tier !== "public";
  // Prix réservé égal au prix public (29 000 depuis le 28 nov.) : l'ancien prix 39 000 barré, pas « au lieu de 29 000 ».
  const strike = publicPrice > offer.price ? `${formatFcfa(publicPrice)} (prix public)` : formatFcfa(catalogueStrikePrice());
  const href = guide
    ? `${EXTRAIT_SUITE_PATH}?de=guide&utm_source=mon_guide&utm_medium=page&utm_campaign=guide_web`
    : `${EXTRAIT_SUITE_PATH}?utm_source=mon_extrait&utm_medium=page&utm_campaign=extrait_web`;
  return (
    <div className={`rounded-2xl bg-primary text-white ${compact ? "p-4" : "p-5 md:p-6"}`}>
      <p className="text-xs font-bold uppercase tracking-wide text-highlight">{offer.tier === "reserved" ? "⚡ Promo flash, aujourd&apos;hui seulement" : offer.tier === "upsell" ? "⚡ Offre de bienvenue" : reserved ? "⚡ Promo spéciale" : "Catalogue Premium"}</p>
      <p className="mt-1 font-semibold">{guide ? `Le plan coté et le devis poste par poste de chacune des ${total} maisons` : `Débloquez les plans et devis des ${total} maisons`}</p>
      <p className="mt-2 flex flex-wrap items-end gap-x-3">
        <span className="text-3xl font-bold">{formatFcfa(offer.price)}</span>
        {reserved ? <span className="pb-1 text-sm text-white/75">au lieu de <s>{strike}</s></span> : <span className="pb-1 text-sm text-white/75">paiement unique</span>}
      </p>
      {reserved && offer.until ? (
        <div className="mt-2 text-sm text-white/85">
          Jusqu&apos;au <strong className="text-white">{deadlineLabel(offer.until)}</strong>
          {compact ? null : <Countdown until={offer.until.toISOString()} className="mt-2 flex text-base" />}
        </div>
      ) : null}
      <div className="cta-pulse mt-4">
        <TrackedLink id={id} type="offer" href={href} className="btn-cta w-full py-3.5 text-base">
          {guide ? "Découvrir le Catalogue Premium →" : `Débloquer les ${total} maisons →`}
        </TrackedLink>
      </div>
    </div>
  );
}

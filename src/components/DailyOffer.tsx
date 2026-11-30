"use client";

import { useEffect, useState } from "react";
import { formatCountdown, msUntilDayEnd } from "@/lib/daily-deadline";

/**
 * Offre du jour de la fiche en 2 étapes (décision de Tao du 30 nov. 2026, reprise de l'ancienne page shop.wooplans.com) :
 * la réduction est annoncée « valable ce <jour> », avec la date du visiteur, et se renouvelle chaque jour à minuit.
 * Rendu côté client (page en cache, date et heure du visiteur) ; l'espace est réservé pour éviter les sauts.
 */

function useToday(): string | null {
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    const d = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    setToday(d.charAt(0).toUpperCase() + d.slice(1));
  }, []);
  return today;
}

/** Bandeau du haut de la fiche : « 🔥 -50 % · Offre valable ce Lundi 30 novembre ». */
export function DailyOfferBanner({ discount }: { discount: number }) {
  const today = useToday();
  return (
    <div className="bg-foreground px-4 py-2 text-center text-[13px] font-bold leading-snug text-highlight">
      <span className="min-h-[1.25rem]">
        🔥 -{discount} % · Offre valable ce {today ?? "jour"}, avant 23h59
      </span>
    </div>
  );
}

/** « Valable ce lundi 30 novembre avant 23h59 », sous le prix. */
export function DailyOfferDate({ className = "" }: { className?: string }) {
  const today = useToday();
  return <p className={`min-h-[1.25rem] ${className}`}>Valable ce {today ? today.toLowerCase() : "jour"} avant 23h59</p>;
}

/** Compte à rebours jusqu'à 23h59 (heure du visiteur), qui repart chaque jour. */
export function DailyOfferCountdown({ className = "", label = "Fin de l'offre dans" }: { className?: string; label?: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(msUntilDayEnd(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <p className={`min-h-[1.5rem] ${className}`} role="timer" aria-live="off">
      {left === null ? null : (
        <>
          {label} <span className="inline-block font-mono font-bold tabular-nums">{formatCountdown(left)}</span>
        </>
      )}
    </p>
  );
}

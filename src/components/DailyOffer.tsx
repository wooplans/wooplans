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
        🔥 -{discount} % · Offre valable ce {today ?? "jour"} · <span className="alarm-ring" aria-hidden>⏰</span> <DailyOfferMiniCountdown />
      </span>
    </div>
  );
}

/** « Valable ce lundi 30 novembre avant 23h59 », sous le prix. */
export function DailyOfferDate({ className = "" }: { className?: string }) {
  const today = useToday();
  return <p className={`min-h-[1.25rem] ${className}`}>Valable ce {today ? today.toLowerCase() : "jour"} avant 23h59</p>;
}

/** Heures, minutes, secondes restantes avant 23h59 (heure du visiteur), mises à jour chaque seconde. */
function useCountdown(): [string, string, string] | null {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(msUntilDayEnd(new Date()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  if (left === null) return null;
  const [h, m, sec] = formatCountdown(left).split(":");
  return [h, m, sec];
}

/**
 * Chrono de l'offre du jour, bien visible (demande de Tao du 30 nov. 2026) : réveil ⏰ qui sonne,
 * heures / minutes / secondes dans des cases rouges qui battent.
 */
export function DailyOfferCountdown({ className = "", label = "L'offre se termine dans" }: { className?: string; label?: string }) {
  const parts = useCountdown();
  return (
    <div className={`text-center ${className}`} role="timer" aria-live="off">
      <p className="text-sm font-extrabold uppercase tracking-wide text-red-600">
        <span className="alarm-ring mr-1 text-lg" aria-hidden>
          ⏰
        </span>
        {label}
      </p>
      <div className="timer-beat mt-1.5 flex min-h-[3.25rem] items-start justify-center gap-1.5">
        {parts
          ? parts.map((v, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <span className="flex flex-col items-center">
                  <span className="min-w-[3rem] rounded-lg bg-red-600 px-2 py-1 font-mono text-2xl font-extrabold tabular-nums text-white shadow">{v}</span>
                  <span className="mt-0.5 text-[10px] font-semibold uppercase text-foreground/60">{["heures", "min", "sec"][i]}</span>
                </span>
                {i < 2 ? <span className="pt-1 text-2xl font-extrabold text-red-600">:</span> : null}
              </div>
            ))
          : null}
      </div>
    </div>
  );
}

/** Chrono compact, dans le bandeau du haut. */
export function DailyOfferMiniCountdown() {
  const parts = useCountdown();
  return <span className="inline-block min-w-[4.5rem] font-mono tabular-nums">{parts ? parts.join(":") : ""}</span>;
}

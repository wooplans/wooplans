/**
 * Calendrier des 4 messages WhatsApp (décision de Tao du 8 déc. 2026 : la décision se prend surtout le premier jour,
 * puis une promo flash d'un jour), calé sur la date d'achat de l'extrait ou du guide (J0). Règles pures, testées dans
 * tests/catalogue-offer.test.ts.
 *  1. J0 : livraison, avec le lien des 100 plans ;
 *  2. J1 : la vidéo de 45 s ;
 *  3. jour de la promo flash (J2 depuis le 10 déc. 2026, src/config/catalogue.json « reserved.days »), le matin : catalogue à 19 000 aujourd'hui ;
 *  4. le même jour vers 18 h : rappel, la promo se termine à minuit.
 */
export const RELANCE_STEP_COUNT = 4;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Jour de la promo flash après l'achat (J0 = jour de l'achat). */
export const FLASH_DAY = 2;

function dayStart(d: Date) {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Moment où le message `step` (0 à 3) devient à envoyer. step 4 = fin de la séquence (minuit du jour de la promo). */
export function relanceDueAt(boughtAt: Date, step: number): Date {
  const j0 = dayStart(boughtAt);
  switch (step) {
    case 0:
      return boughtAt;
    case 1:
      return new Date(boughtAt.getTime() + DAY);
    case 2:
      // Promo flash : dès minuit du jour J (le message du matin, quelle que soit l'heure où Tao ouvre la page).
      return new Date(j0 + FLASH_DAY * DAY);
    case 3:
      return new Date(j0 + FLASH_DAY * DAY + 17 * HOUR);
    default:
      return new Date(j0 + (FLASH_DAY + 1) * DAY);
  }
}

/**
 * Les messages de la promo flash (3 et 4) ne partent plus une fois la promo terminée
 * (la personne sort de la séquence et passe à l'accompagnement).
 */
export function offerMessagesOver(step: number, reservedUntil: Date | null, now = new Date()) {
  return step >= 2 && (!reservedUntil || reservedUntil.getTime() <= now.getTime());
}

/** « ce soir à minuit » si la date de fin est ce soir, sinon la date en clair (offre rouverte 24 h, envoi en retard). */
export function endsText(until: Date, label: string, now = new Date()) {
  const tonight = dayStart(now) + DAY;
  return until.getTime() === tonight ? "ce soir à minuit" : `le ${label}`;
}

/**
 * Étape à envoyer maintenant : on avance la personne jusqu'au message qui correspond à sa date de promo, même si les
 * messages précédents n'ont pas été envoyés.
 *  - message 3 (promo flash, matin) le jour de la promo, dès minuit ;
 *  - message 4 (rappel du soir) 7 h avant la fin ;
 *  - après la fin : 4 = séquence terminée.
 * La livraison (message 1) n'est jamais sautée. `until` = vraie date de fin (réouverture de 24 h comprise).
 */
export function currentStep(waStep: number, boughtAt: Date, until: Date | null, now = new Date()): number {
  if (waStep <= 0) return 0;
  const end = until ?? relanceDueAt(boughtAt, 4);
  const t = now.getTime();
  let due = 1;
  if (t >= end.getTime() - DAY) due = 2;
  if (t >= end.getTime() - 7 * HOUR) due = 3;
  if (t >= end.getTime()) due = 4;
  return Math.max(waStep, due);
}

/** Pays à l'heure UTC+1 (Afrique centrale, Bénin, Niger, Nigeria) ; les autres (Côte d'Ivoire, Guinée, Sénégal…) à UTC. */
const UTC_PLUS_1 = new Set(["CM", "GA", "CG", "CD", "CF", "TD", "GQ", "BJ", "NE", "NG", "AO"]);

/** « Bonsoir » à partir de 16 h (heure du pays de la personne), sinon « Bonjour ». */
export function greeting(country: string | null | undefined, now = new Date()) {
  const hour = (now.getUTCHours() + (UTC_PLUS_1.has((country || "").toUpperCase()) ? 1 : 0)) % 24;
  return hour >= 16 ? "Bonsoir" : "Bonjour";
}

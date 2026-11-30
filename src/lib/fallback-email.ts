/**
 * Email facultatif (décisions de Tao des 26 et 30 nov. 2026) : sans email, l'achat est rattaché à la boîte de WOOPLANS
 * avec une adresse « + » propre à l'acheteur (un compte distinct par numéro) ; Tao lui envoie ses accès sur WhatsApp.
 */
export const fallbackEmail = (phone: string) => `romualdtwk+wa${phone}@gmail.com`;

/** Adresse de repli (acheteur sans email) : jamais destinataire des emails de relance. */
export function isFallbackEmail(email: string | null | undefined) {
  return Boolean(email) && /^romualdtwk\+wa\d+@gmail\.com$/i.test(email!.trim());
}

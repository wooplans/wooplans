import catalogue from "@/config/catalogue.json";

export const SITE = {
  name: "WOOPLANS",
  tagline: "Plans de villas et duplex pour l'Afrique",
  description:
    "Des modèles de villas et duplex conçus pour l'Afrique francophone, avec rendus 3D, distributions cotées et devis estimatifs. Choisissez la maison adaptée à votre famille, votre terrain et votre budget.",
  locale: "fr_FR",
  email: "info@wooplans.com",
  catalogueUrl: "/catalogue-premium",
  catalogueCta: "Obtenir le Catalogue Premium",
  social: [
    { label: "Facebook", href: "https://web.facebook.com/woohouseplans" },
    { label: "YouTube", href: "https://www.youtube.com/@wooplans" },
    { label: "TikTok", href: "https://www.tiktok.com/@wooplans" },
  ],
};

export function whatsappLink(message: string, number: string = process.env.WHATSAPP_NUMBER || "237653769998") {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * Prix public du Catalogue Premium en FCFA. Source unique : src/config/catalogue.json, lue aussi par
 * scripts/build-sales-page.py (pages de vente) et video/vsl (VSL). Le prix Chariow se change à part.
 */
export function cataloguePrice(): number {
  return catalogue.price;
}

/** Les trois prix du catalogue (public, réservé aux acheteurs de l'extrait ou du guide, promo datée). */
export function catalogueOfferPrices(): number[] {
  return [catalogue.price, catalogue.reserved.price, catalogue.promo.price, ...(catalogue.upsell?.productId.trim() ? [catalogue.upsell.price] : [])];
}

/** Prix réservé aux acheteurs de l'extrait ou du guide (promo flash, J2 après leur achat). */
export function catalogueReservedPrice(): number {
  return catalogue.reserved.price;
}

/**
 * Le prix réservé est-il vraiment plus bas que le prix public ? Non depuis le 28 nov. 2026 (29 000 = 29 000) : les
 * messages ne disent alors ni « 29 000 au lieu de 29 000 » ni « ensuite, ce sera 29 000 ».
 */
export function catalogueReservedIsDiscount(): boolean {
  return catalogue.reserved.price < catalogue.price;
}

/** Prix barré à côté du prix réservé : le prix public s'il est plus élevé, sinon l'ancien prix (39 000, « anchorPrice »). */
export function catalogueStrikePrice(): number {
  return catalogueReservedIsDiscount() ? catalogue.price : catalogue.anchorPrice;
}

/** poster : image du témoignage quand le fichier n'a pas de piste vidéo (témoignage audio). */
export type Testimonial = { id: string; name: string; location: string; quote: string; video: string; poster?: string };

/** Vidéos hébergées dans le bucket R2 « cpbook-videos ». */
export const TESTIMONIALS: Testimonial[] = [
  { id: "bassirou", name: "M. Mamadou Bassirou", location: "Sénégal", quote: "Très satisfait !", video: "/videos/testimonials/bassirou.mp4" },
  { id: "ibrahim", name: "M. Ibrahim Sako", location: "Mali", quote: "Je recommande à 100 %", video: "/videos/testimonials/ibrahim.mp4" },
  { id: "francis", name: "M. Francis Bilong", location: "Cameroun", quote: "Je recommande à 100 % !", video: "/videos/testimonials/francis.mp4" },
  { id: "renaud", name: "M. Renaud Traoré", location: "Côte d'Ivoire", quote: "Très satisfait du Catalogue Premium", video: "/videos/testimonials/renaud.mp4", poster: "/assets/digital/temoignage-renaud.webp" },
];

/**
 * Témoignages pour le plan et devis (fiche en 2 étapes, décision de Tao du 29 nov. 2026) : mêmes clients, vidéos coupées
 * des passages sur le Catalogue Premium et sous-titrées (video/temoignages). Les vidéos ci-dessus restent inchangées.
 * Francis n'est pas repris : son témoignage ne parle que du Catalogue Premium.
 */
export const TESTIMONIALS_PLAN_DEVIS: Testimonial[] = [
  { id: "bassirou-pd", name: "M. Mamadou Bassirou", location: "Sénégal", quote: "De beaux plans faits par de véritables professionnels", video: "/videos/testimonials/plan-devis/bassirou.mp4" },
  { id: "ibrahim-pd", name: "M. Ibrahim Sako", location: "Mali", quote: "Vous avez désormais la bonne adresse", video: "/videos/testimonials/plan-devis/ibrahim.mp4" },
  { id: "renaud-pd", name: "M. Renaud Traoré", location: "Côte d'Ivoire", quote: "Je vous le recommande fortement", video: "/videos/testimonials/plan-devis/renaud.mp4", poster: "/assets/digital/temoignage-renaud-plan-devis.webp" },
];

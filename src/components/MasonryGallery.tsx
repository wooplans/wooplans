"use client";

import { useEffect, useRef, useState } from "react";
import { responsiveImage } from "@/lib/media-size";
import { phCapture } from "@/lib/posthog-browser";

/**
 * Galerie en mosaïque (masonry) de la fiche en 2 étapes : la vue principale en grand, puis quelques vues en deux
 * colonnes de hauteurs différentes, pour montrer la maison sous plusieurs angles dès l'arrivée. Un toucher ouvre la
 * visionneuse plein écran, où l'on fait défiler toutes les vues au doigt.
 */

/** Hauteurs des tuiles de la mosaïque (rendus 16:9 recadrés au centre) : le décalage des colonnes fait l'effet masonry. */
const TILE_RATIOS = ["aspect-[4/5]", "aspect-square", "aspect-square", "aspect-[4/5]"];
const TILES = TILE_RATIOS.length;

export function MasonryGallery({ images, alt, slug }: { images: string[]; alt: string; slug: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const tiles = images.slice(1, 1 + TILES);
  const hidden = images.length - 1 - tiles.length;

  const show = (i: number) => {
    setOpen(i);
    phCapture("gallery_open", { plan: slug, index: i, layout: "masonry" });
  };

  if (images.length === 0) return null;
  return (
    <>
      <div className="-mx-4 sm:mx-0">
        <button type="button" onClick={() => show(0)} className="block w-full overflow-hidden sm:rounded-2xl" aria-label={`Agrandir : ${alt}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            {...responsiveImage(images[0], [480, 640, 828], "(min-width: 1024px) 56vw, 50vw")}
            alt={alt}
            fetchPriority="high"
            decoding="async"
            className="aspect-[16/10] w-full object-cover"
          />
        </button>
        {tiles.length > 0 ? (
          <div className="mt-1.5 columns-2 gap-1.5 px-0 sm:mt-2 sm:gap-2">
            {tiles.map((src, i) => {
              const last = i === tiles.length - 1 && hidden > 0;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => show(i + 1)}
                  className="relative mb-1.5 block w-full break-inside-avoid overflow-hidden sm:mb-2 sm:rounded-xl"
                  aria-label={last ? `Voir les ${images.length} vues` : `Agrandir la vue ${i + 2}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    {...responsiveImage(src, [320, 480], "50vw")}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className={`${TILE_RATIOS[i]} w-full object-cover`}
                  />
                  {last ? (
                    <span className="absolute inset-0 grid place-items-center bg-black/45 font-heading text-lg font-extrabold text-white">
                      +{hidden} vues
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      {open !== null ? <Viewer images={images} alt={alt} start={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

/** Visionneuse plein écran : toutes les vues côte à côte, défilement au doigt, fermeture par la croix ou Échap. */
function Viewer({ images, alt, start, onClose }: { images: string[]; alt: string; start: number; onClose: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(start);

  useEffect(() => {
    const el = track.current;
    if (el) el.scrollLeft = start * el.clientWidth;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [start, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Vues de la maison">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <span className="text-sm tabular-nums">
          {index + 1} / {images.length}
        </span>
        <button type="button" onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-2xl leading-none" aria-label="Fermer">
          ×
        </button>
      </div>
      <div
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(el.clientWidth, 1)));
        }}
        className="no-scrollbar flex flex-1 snap-x snap-mandatory overflow-x-auto"
      >
        {images.map((src, i) => (
          <div key={src} className="flex w-full shrink-0 snap-center items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img {...responsiveImage(src, [640, 828], "100vw")} alt={`${alt} (vue ${i + 1})`} loading={i === start ? "eager" : "lazy"} decoding="async" className="max-h-full w-full object-contain" />
          </div>
        ))}
      </div>
      <p className="py-3 text-center text-xs text-white/60">Glissez pour voir les autres vues</p>
    </div>
  );
}

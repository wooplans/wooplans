"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Au retour de WhatsApp (l'onglet redevient visible, ou la page revient du cache du navigateur), la file est relue :
 * les cartes envoyées disparaissent, sans attendre le minuteur de 4 s (suspendu pendant que WhatsApp est au premier plan).
 */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let last = 0;
    const refresh = () => {
      const now = Date.now();
      if (document.visibilityState !== "visible" || now - last < 1500) return;
      last = now;
      router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [router]);
  return null;
}

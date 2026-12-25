"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { markNoel } from "@/lib/promo-noel";

/** « Retirer » : la personne sort de la liste (pas de WhatsApp, ne pas contacter). */
export async function skipNoel(form: FormData) {
  await requireAdmin();
  await markNoel(String(form.get("id") || ""), "skip");
  revalidatePath("/admin/promo-noel");
}

/** « Pas envoyé » : la personne revient dans la liste. */
export async function undoNoel(form: FormData) {
  await requireAdmin();
  await markNoel(String(form.get("id") || ""), null);
  revalidatePath("/admin/promo-noel");
}

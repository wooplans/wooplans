import { getCurrentAdmin } from "@/lib/auth";
import { markNoel } from "@/lib/promo-noel";

export const dynamic = "force-dynamic";

/** Note l'envoi en arrière-plan pendant que WhatsApp s'ouvre (bouton vert de /admin/promo-noel). */
export async function POST(request: Request) {
  if (!(await getCurrentAdmin())) return Response.json({ ok: false }, { status: 401 });
  const key = new URL(request.url).searchParams.get("id") || "";
  const ok = await markNoel(key, "sent");
  return Response.json({ ok }, { status: ok ? 200 : 400, headers: { "Cache-Control": "no-store" } });
}

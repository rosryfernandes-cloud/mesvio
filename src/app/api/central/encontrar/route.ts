import { z } from "zod";
import { getDb } from "@/server/db/client";
import { guardPlatform } from "@/server/platform/admin-auth";
import { findRestaurantsInArea } from "@/server/prospects/find-prospects";
import { knownReason, loadKnown } from "@/server/prospects/known";
import { hitRateLimit } from "@/server/security/rate-limit";
import { json } from "@/server/staff/http";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

/** Restaurantes com site numa zona (OpenStreetMap), sem os que já têm link, são clientes ou não querem contacto. */
export async function POST(request: Request) {
  const admin = await guardPlatform(request, { mutating: true });
  if (admin instanceof Response) return admin;
  const parsed = z.object({ area: z.string().trim().min(2).max(80) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ message: "Escreva o nome da zona, por exemplo Cascais ou Almada." }, 400);
  const db = await getDb();
  if (!(await hitRateLimit(db, `central-find:${admin.userId}`, { limit: 30, windowSeconds: 60 * 60 })).allowed) {
    return json({ message: "Já fez muitas procuras na última hora. Tente mais tarde." }, 429);
  }
  let found;
  try {
    found = await findRestaurantsInArea(parsed.data.area);
  } catch (error) {
    console.error("[encontrar] OpenStreetMap", error instanceof Error ? error.message : error);
    return json({ message: "O mapa não respondeu agora. Tente de novo daqui a um minuto." }, 503);
  }
  const known = await loadKnown(db);
  const restaurants = found.map((r) => ({ ...r, skip: knownReason(r, known) }));
  return json({ restaurants });
}

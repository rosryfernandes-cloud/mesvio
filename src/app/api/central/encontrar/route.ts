import { z } from "zod";
import { getDb } from "@/server/db/client";
import { guardPlatform } from "@/server/platform/admin-auth";
import { findRestaurantsInArea, parseAreaRestaurants } from "@/server/prospects/find-prospects";
import { knownReason, loadKnown } from "@/server/prospects/known";
import { hitRateLimit } from "@/server/security/rate-limit";
import { json } from "@/server/staff/http";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Restaurantes com site numa zona (OpenStreetMap), sem os que já têm link, são clientes ou não querem contacto. */
export async function POST(request: Request) {
  const admin = await guardPlatform(request, { mutating: true });
  if (admin instanceof Response) return admin;
  const body = z
    .object({
      area: z.string().trim().min(2).max(80),
      // O browser já perguntou ao mapa: vem a resposta (só as etiquetas de cada lugar).
      elements: z.array(z.object({ tags: z.record(z.string(), z.string()).optional() })).max(2000).optional(),
    })
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return json({ message: "Escreva o nome da zona, por exemplo Cascais ou Almada." }, 400);
  const db = await getDb();
  if (!(await hitRateLimit(db, `central-find:${admin.userId}`, { limit: 60, windowSeconds: 60 * 60 })).allowed) {
    return json({ message: "Já fez muitas procuras na última hora. Tente mais tarde." }, 429);
  }
  let found;
  if (body.data.elements) found = parseAreaRestaurants(body.data.elements);
  else {
    try {
      found = await findRestaurantsInArea(body.data.area);
    } catch (error) {
      console.error("[encontrar] OpenStreetMap", error instanceof Error ? error.message : error);
      return json({ message: "O mapa está ocupado. Tente de novo daqui a uns minutos." }, 503);
    }
  }
  const known = await loadKnown(db);
  const restaurants = found.map((r) => ({ ...r, skip: knownReason(r, known) }));
  return json({ restaurants });
}

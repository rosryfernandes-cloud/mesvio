import { z } from "zod";
import { getDb } from "@/server/db/client";
import { guardPlatform } from "@/server/platform/admin-auth";
import { checkRestaurantSite } from "@/server/prospects/find-prospects";
import { hitRateLimit } from "@/server/security/rate-limit";
import { json } from "@/server/staff/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Abre o site de um restaurante e diz se tem email e ementa online (a Central chama um a um). */
export async function POST(request: Request) {
  const admin = await guardPlatform(request, { mutating: true });
  if (admin instanceof Response) return admin;
  const parsed = z
    .object({ website: z.string().trim().url().max(500), email: z.string().trim().max(200).nullable().optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ message: "Site inválido." }, 400);
  const db = await getDb();
  if (!(await hitRateLimit(db, `central-find-site:${admin.userId}`, { limit: 1500, windowSeconds: 60 * 60 })).allowed) {
    return json({ message: "Já verificou muitos sites na última hora." }, 429);
  }
  const check = await checkRestaurantSite(parsed.data.website, parsed.data.email ?? null).catch(() => ({ ok: false as const, reason: "NO_SITE" as const }));
  return json(check);
}

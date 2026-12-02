import "server-only";
import type { Db } from "@/server/db/client";
import { doNotContact, establishments, menuPreviews } from "@/server/db/schema";
import { nameKey } from "@/server/platform/menu-previews";
import { hostOf, type AreaRestaurant } from "./find-prospects";

/** O que já conhecemos: links já criados, clientes e quem pediu para não ser contactado. */
export async function loadKnown(db: Db) {
  const [previews, blocked, clients] = await Promise.all([
    db.select({ name: menuPreviews.restaurantName, email: menuPreviews.contactEmail, sourceUrl: menuPreviews.sourceUrl }).from(menuPreviews),
    db.select({ nameKey: doNotContact.nameKey, email: doNotContact.email }).from(doNotContact),
    db.select({ name: establishments.name }).from(establishments),
  ]);
  const names = new Set<string>();
  const emails = new Set<string>();
  const hosts = new Set<string>();
  const blockedNames = new Set(blocked.map((b) => b.nameKey));
  const blockedEmails = new Set(blocked.flatMap((b) => (b.email ? [b.email] : [])));
  for (const p of previews) {
    names.add(nameKey(p.name));
    if (p.email) emails.add(p.email.toLowerCase());
    const h = p.sourceUrl ? hostOf(p.sourceUrl) : null;
    if (h) hosts.add(h);
  }
  for (const c of clients) names.add(nameKey(c.name));
  return { names, emails, hosts, blockedNames, blockedEmails };
}

export type Known = Awaited<ReturnType<typeof loadKnown>>;

/** Porque é que este restaurante fica de fora (já tem link, é cliente ou não quer contacto), ou null. */
export function knownReason(r: AreaRestaurant, known: Known): "BLOCKED" | "ALREADY" | null {
  const key = nameKey(r.name);
  if (known.blockedNames.has(key) || (r.email && known.blockedEmails.has(r.email))) return "BLOCKED";
  if (known.names.has(key) || (r.email && known.emails.has(r.email)) || known.hosts.has(hostOf(r.website) ?? "")) return "ALREADY";
  return null;
}

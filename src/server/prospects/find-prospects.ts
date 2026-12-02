import "server-only";
import { safeFetch, type SafeFetchResult } from "@/server/security/safe-fetch";
import { extractWebPage } from "@/server/menu/web-menu";
import { buildAreaQuery, OVERPASS_URLS } from "@/lib/osm-area";

/**
 * "Encontrar restaurantes": a partir de uma zona (ex.: "Cascais"), procura no OpenStreetMap os
 * restaurantes com site, abre cada site e confirma se tem email e ementa online. O resultado é a
 * lista pronta para colar em "Criar links em lote". Não usa IA: só pedidos a páginas públicas.
 */

export type AreaRestaurant = {
  name: string;
  website: string;
  /** Email que o OpenStreetMap já tem (às vezes desatualizado: o do site tem prioridade). */
  email: string | null;
  kind: string;
};

export type SiteCheck =
  | { ok: true; email: string; menuUrl: string; menuKind: "pdf" | "page"; prices: number }
  | { ok: false; reason: "NO_SITE" | "NO_EMAIL" | "NO_MENU"; email?: string | null; menuUrl?: string | null };

export type Fetcher = (url: string, opts: { maxBytes: number; timeoutMs?: number; accept?: string }) => Promise<SafeFetchResult>;

/** Pergunta ao OpenStreetMap pelos restaurantes, cafés e bares com site dentro da zona indicada. */
export async function findRestaurantsInArea(area: string, fetchImpl: typeof fetch = fetch): Promise<AreaRestaurant[]> {
  const query = buildAreaQuery(area);
  let lastError: unknown = null;
  for (const url of OVERPASS_URLS) {
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "MESVIO/1.0 (restaurant finder)" },
        body: new URLSearchParams({ data: query }).toString(),
        signal: AbortSignal.timeout(80_000),
      });
      if (!res.ok) throw new Error(`overpass ${res.status} em ${new URL(url).host}`);
      const data = (await res.json()) as { elements?: { tags?: Record<string, string> }[] };
      return parseAreaRestaurants(data.elements ?? []);
    } catch (error) {
      lastError = error;
      console.warn("[encontrar] mapa ocupado, a tentar outro servidor", error instanceof Error ? error.message : error);
    }
  }
  throw lastError ?? new Error("overpass");
}

/** Sites que não são do restaurante: redes sociais, reservas, entregas, agregadores. */
const NOT_OWN_SITE =
  /(^|\.)(facebook|instagram|tripadvisor|thefork|zomato|ubereats|glovo|bolt|google|goo|linktr|linktree|sandwiche|wixsite|blogspot|wordpress|booking|yelp|wanderlog|restaurantguru|menu|cardapio|umai|zenchef|covermanager|sevenrooms|opentable|tiktok|youtube|twitter|x)\.[a-z.]+$/i;
/** Cadeias grandes: não são o cliente da MESVIO. */
const CHAINS =
  /(^|\.)(starbucks|mcdonalds|burgerking|kfc|telepizza|pizzahut|dominos|vitaminas|h3|padariaportuguesa|apadariaportuguesa|olivier|tacobell|subway|costa-coffee|costacoffee|honoratohamburgueres|cafe-delta|delta|portugalia|sushicorner|noori|pans|amorino|santini|nood|wok-to-walk|grupocapricciosa)\.[a-z.]+$/i;

/** Resposta do OpenStreetMap → restaurantes com site próprio, sem cadeias nem repetidos. */
export function parseAreaRestaurants(elements: { tags?: Record<string, string> }[]): AreaRestaurant[] {
  const rows: AreaRestaurant[] = [];
  for (const el of elements) {
    const t = el.tags ?? {};
    const website = normalizeWebsite(t.website ?? t["contact:website"] ?? t.url ?? "");
    if (!t.name || !website) continue;
    const host = hostOf(website);
    if (!host || NOT_OWN_SITE.test(host) || CHAINS.test(host)) continue;
    const email = (t.email ?? t["contact:email"] ?? "").split(";")[0].trim().toLowerCase();
    rows.push({ name: t.name.trim(), website, email: isUsefulEmail(email) ? email : null, kind: t.amenity ?? "restaurant" });
  }
  // O mesmo site em 3 ou mais sítios é uma cadeia; repetidos (nó e edifício) ficam um só.
  const count = new Map<string, number>();
  for (const r of rows) count.set(hostOf(r.website)!, (count.get(hostOf(r.website)!) ?? 0) + 1);
  const seen = new Set<string>();
  return rows.filter((r) => {
    const host = hostOf(r.website)!;
    if ((count.get(host) ?? 0) >= 3 || seen.has(host)) return false;
    seen.add(host);
    return true;
  });
}

export function normalizeWebsite(raw: string): string | null {
  const v = raw.split(";")[0].trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
};

/** Emails que não servem para contactar o restaurante (exemplos, imagens, serviços do site). */
export function isUsefulEmail(email: string): boolean {
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return false;
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(email)) return false;
  const [local, domain] = email.split("@");
  // Emails escondidos contra spam ficam como texto aleatório ("ddprytbyt…@-zc7p….sqhlr"): não servem.
  if (domain.split(".").some((label) => !label || label.startsWith("-") || label.endsWith("-"))) return false;
  if (local.length > 24 && !/[._-]/.test(local)) return false;
  return !/(example|domain|sentry|wixpress|godaddy|noreply|no-reply|nome@|email@|seu@|your@|privacy|privacidade|rgpd|dpo@|webmaster|wordpress|cloudflare)/i.test(email);
}

/** Emails numa página: os mailto primeiro, depois os que aparecem no texto. */
export function extractEmails(html: string): string[] {
  const found: string[] = [];
  const add = (e: string) => {
    const v = decodeURIComponent(e).trim().toLowerCase().replace(/^mailto:/, "").split("?")[0];
    if (isUsefulEmail(v) && !found.includes(v)) found.push(v);
  };
  for (const m of html.matchAll(/mailto:([^"'?\s>]+)/gi)) add(m[1]);
  for (const m of html.replace(/&#64;|\[at\]|\(at\)/gi, "@").matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) add(m[0]);
  return found;
}

/** O email mais provável de ser do restaurante: o do próprio domínio, senão o primeiro. */
export function pickEmail(emails: string[], website: string): string | null {
  const host = hostOf(website) ?? "";
  const base = host.split(".").slice(-2).join(".");
  return emails.find((e) => e.endsWith(`@${host}`) || e.endsWith(`.${base}`) || e.endsWith(`@${base}`)) ?? emails[0] ?? null;
}

type Link = { url: string; text: string };

export function extractLinks(html: string, baseUrl: string): Link[] {
  const out: Link[] = [];
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].match(/\shref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(2).find((v) => v !== undefined);
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) continue;
    try {
      const url = new URL(href.replace(/&amp;/g, "&"), baseUrl);
      if (!/^https?:$/.test(url.protocol)) continue;
      url.hash = "";
      out.push({ url: url.toString(), text: m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().toLowerCase() });
    } catch {
      /* link inválido */
    }
  }
  return out;
}

const MENU_WORD = /ementa|menu|carta|cardapio|cardápio|food|comida|pratos/i;
const NOT_MAIN_MENU = /vinho|wine|bebida|drink|cocktail|natal|christmas|reveillon|passagem|grupo|group|evento|event|kids|infantil|sobremesa|dessert|allerg|alerg|brunch|takeaway|take-away|delivery/i;

/** Links que parecem ser a ementa, do mais provável para o menos. */
export function rankMenuLinks(links: Link[], website: string): Link[] {
  const host = hostOf(website);
  const scored = links
    .map((l) => {
      const hay = `${l.url} ${l.text}`;
      const pdf = /\.pdf(\?|$)/i.test(l.url);
      const own = hostOf(l.url) === host || /drive\.google|dropbox|wp-content/i.test(l.url);
      let score = 0;
      if (MENU_WORD.test(hay)) score += 4;
      if (pdf) score += 2;
      if (!own) score -= 3;
      // Menus de grupo, de Natal ou só de vinhos não são a ementa do dia a dia: ficam de fora.
      if (NOT_MAIN_MENU.test(hay)) score -= 5;
      if (/\/(en|es|fr|de)\//i.test(l.url) || /-(en|es|fr|de)\.pdf/i.test(l.url)) score -= 1;
      return { l, score };
    })
    .filter((s) => s.score >= 3);
  const unique = new Map<string, { l: Link; score: number }>();
  for (const s of scored) if (!unique.has(s.l.url) || unique.get(s.l.url)!.score < s.score) unique.set(s.l.url, s);
  return [...unique.values()].sort((a, b) => b.score - a.score).map((s) => s.l);
}

/** Quantos preços parece haver numa página (ex.: "12,50 €", "€ 9"). */
export function countPrices(text: string): number {
  return (text.match(/\d{1,3}[.,]\d{2}\s?€|€\s?\d{1,3}([.,]\d{2})?|\b\d{1,3}[.,]\d{2}\b/g) ?? []).length;
}

const MIN_PRICES = 6;
const PAGE_BYTES = 3 * 1024 * 1024;
const PDF_BYTES = 25 * 1024 * 1024;

const isPdf = (r: SafeFetchResult) => r.ok && (r.contentType.includes("pdf") || r.bytes.subarray(0, 5).toString("latin1") === "%PDF-");

/** Abre o site do restaurante e procura o email e a ementa (PDF ou página com preços). */
export async function checkRestaurantSite(website: string, osmEmail: string | null, fetcher: Fetcher = safeFetch): Promise<SiteCheck> {
  const home = await fetcher(website, { maxBytes: PAGE_BYTES, timeoutMs: 12_000, accept: "text/html,*/*;q=0.5" });
  if (!home.ok || isPdf(home)) return { ok: false, reason: "NO_SITE" };
  const html = home.bytes.toString("utf8");
  const links = extractLinks(html, home.url);
  let emails = extractEmails(html);

  if (emails.length === 0) {
    const contact = links.find((l) => /contact|contacto|reserv|sobre|about/i.test(`${l.url} ${l.text}`) && hostOf(l.url) === hostOf(home.url));
    if (contact) {
      const page = await fetcher(contact.url, { maxBytes: PAGE_BYTES, timeoutMs: 10_000, accept: "text/html" });
      if (page.ok && !isPdf(page)) emails = extractEmails(page.bytes.toString("utf8"));
    }
  }
  const email = pickEmail(emails, home.url) ?? osmEmail;

  let menu: { url: string; kind: "pdf" | "page"; prices: number } | null = null;
  for (const link of rankMenuLinks(links, home.url).slice(0, 3)) {
    const page = await fetcher(link.url, { maxBytes: PDF_BYTES, timeoutMs: 15_000 });
    if (!page.ok) continue;
    if (isPdf(page)) {
      menu = { url: link.url, kind: "pdf", prices: 0 };
      break;
    }
    const prices = countPrices(extractWebPage(page.bytes.toString("utf8"), page.url).text);
    if (prices >= MIN_PRICES) {
      menu = { url: page.url, kind: "page", prices };
      break;
    }
  }
  if (!menu) {
    const prices = countPrices(extractWebPage(html, home.url).text);
    if (prices >= MIN_PRICES * 2) menu = { url: home.url, kind: "page", prices };
  }

  if (!email) return { ok: false, reason: "NO_EMAIL", menuUrl: menu?.url ?? null };
  if (!menu) return { ok: false, reason: "NO_MENU", email };
  return { ok: true, email, menuUrl: menu.url, menuKind: menu.kind, prices: menu.prices };
}

/** Uma linha para o lote: "nome;link_ementa;email" (sem ";" dentro dos campos). */
export const batchLine = (name: string, menuUrl: string, email: string) => [name, menuUrl, email].map((v) => v.replace(/[;\r\n]/g, " ").trim()).join(";");

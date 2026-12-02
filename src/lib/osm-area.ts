/**
 * Pergunta ao OpenStreetMap pelos restaurantes de uma zona. Usado no browser (o mapa recusa muitas
 * vezes os pedidos vindos da Vercel, que partilha endereços com muitos sites) e no servidor, como
 * recurso. Os servidores do mapa estão muitas vezes ocupados: tenta-se mais do que um.
 */
export const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];
export const MAX_AREA_RESULTS = 400;

/** Nomes como estão no mapa, para quem escreve sem acentos. */
const AREA_NAMES: Record<string, string> = {
  setubal: "Setúbal",
  grandola: "Grândola",
  "alcacer do sal": "Alcácer do Sal",
  misericordia: "Misericórdia",
  belem: "Belém",
  "parque das nacoes": "Parque das Nações",
  "sao vicente": "São Vicente",
  "santo antonio": "Santo António",
  "sao domingos de benfica": "São Domingos de Benfica",
  alcantara: "Alcântara",
};
const SMALL_WORDS = new Set(["de", "da", "do", "das", "dos", "e"]);
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");

/** O que se escreveu → os nomes a perguntar ao mapa (o mapa só encontra o nome exato). */
export function areaNameVariants(area: string): string[] {
  const typed = area.trim().replace(/["\\]/g, "").replace(/\s+/g, " ");
  const titled = typed
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
  const known = AREA_NAMES[plain(typed)];
  return [...new Set([known, titled, typed].filter((v): v is string => !!v))];
}

/**
 * Restaurantes, cafés e bares com site dentro do concelho ou freguesia (níveis 7 a 9: o distrito de
 * Setúbal, nível 6, apanhava a península toda).
 */
export function buildAreaQuery(area: string): string {
  const areas = areaNameVariants(area)
    .map((n) => `area["name"="${n}"]["boundary"="administrative"]["admin_level"~"^(7|8|9|10)$"];`)
    .join("");
  return `[out:json][timeout:90];
(${areas})->.a;
nwr(area.a)["amenity"~"^(restaurant|cafe|bar|pub|biergarten)$"]["name"][~"^(website|contact:website|url)$"~"."];
out tags center ${MAX_AREA_RESULTS};`;
}

export type OsmElement = { tags?: Record<string, string> };

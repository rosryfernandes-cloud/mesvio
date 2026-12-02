import { describe, expect, it } from "vitest";
import type { SafeFetchResult } from "@/server/security/safe-fetch";
import { checkRestaurantSite, countPrices, extractEmails, parseAreaRestaurants, pickEmail, rankMenuLinks, type Fetcher } from "./find-prospects";

const page = (url: string, html: string): SafeFetchResult => ({ ok: true, url, contentType: "text/html", bytes: Buffer.from(html) });
const pdf = (url: string): SafeFetchResult => ({ ok: true, url, contentType: "application/pdf", bytes: Buffer.from("%PDF-1.7 ...") });
const fakeFetch =
  (pages: Record<string, SafeFetchResult>): Fetcher =>
  async (url) =>
    pages[url] ?? { ok: false, reason: "HTTP_ERROR", status: 404 };

describe("encontrar restaurantes", () => {
  it("fica só com sites próprios: sem redes sociais, cadeias nem repetidos", () => {
    const rows = parseAreaRestaurants([
      { tags: { name: "Entráguas", website: "https://www.entraguas.com/", email: "entraguasrestaurante@hotmail.com", amenity: "restaurant" } },
      { tags: { name: "Lambretta", website: "https://www.facebook.com/Lambretta" } },
      { tags: { name: "Starbucks", website: "https://www.starbucks.pt/" } },
      { tags: { name: "Di Casa", "contact:website": "dicasa.pt" } },
      { tags: { name: "Di Casa (edifício)", website: "https://dicasa.pt/" } },
      { tags: { website: "https://semnome.pt" } },
    ]);
    expect(rows.map((r) => [r.name, r.website, r.email])).toEqual([
      ["Entráguas", "https://www.entraguas.com/", "entraguasrestaurante@hotmail.com"],
      ["Di Casa", "https://dicasa.pt/", null],
    ]);
  });

  it("um site em 3 ou mais sítios é uma cadeia e fica de fora", () => {
    const tags = (n: number) => ({ tags: { name: `Loja ${n}`, website: "https://cadeia.pt" } });
    expect(parseAreaRestaurants([tags(1), tags(2), tags(3)])).toEqual([]);
  });

  it("apanha emails úteis e prefere o do próprio domínio", () => {
    const emails = extractEmails('<a href="mailto:reservas@casa.pt">x</a> geral@gmail.com logo@2x.png info@wixpress.com reservas&#64;casa.pt');
    expect(emails).toEqual(["reservas@casa.pt", "geral@gmail.com"]);
    expect(extractEmails("ddprytbytnoswgf845gexejnku@-zc7pzlmwqu0bch1.sqhlr")).toEqual([]);
    expect(pickEmail(["geral@gmail.com", "info@casa.pt"], "https://www.casa.pt/")).toBe("info@casa.pt");
  });

  it("ordena os links da ementa: a carta principal antes dos vinhos e do Natal", () => {
    const ranked = rankMenuLinks(
      [
        { url: "https://casa.pt/natal-2026.pdf", text: "menu de natal" },
        { url: "https://casa.pt/carta-vinhos.pdf", text: "carta de vinhos" },
        { url: "https://casa.pt/ementa.pdf", text: "ementa" },
        { url: "https://outro.pt/menu", text: "menu" },
        { url: "https://casa.pt/sobre", text: "sobre nós" },
      ],
      "https://casa.pt/",
    );
    expect(ranked[0].url).toBe("https://casa.pt/ementa.pdf");
    expect(ranked.map((l) => l.url)).toEqual(["https://casa.pt/ementa.pdf"]);
    expect(rankMenuLinks([{ url: "https://casa.pt/menu-de-grupo.pdf", text: "menus de grupo" }], "https://casa.pt/")).toEqual([]);
  });

  it("conta preços", () => {
    expect(countPrices("Bacalhau 14,50 € · Polvo €18 · Imperial 2.00")).toBe(3);
  });

  it("confirma um site com email e ementa em PDF", async () => {
    const check = await checkRestaurantSite(
      "https://casa.pt/",
      null,
      fakeFetch({
        "https://casa.pt/": page("https://casa.pt/", '<a href="/ementa.pdf">Ementa</a> <a href="mailto:info@casa.pt">email</a>'),
        "https://casa.pt/ementa.pdf": pdf("https://casa.pt/ementa.pdf"),
      }),
    );
    expect(check).toEqual({ ok: true, email: "info@casa.pt", menuUrl: "https://casa.pt/ementa.pdf", menuKind: "pdf", prices: 0 });
  });

  it("procura o email na página de contactos e aceita uma ementa em página com preços", async () => {
    const menu = Array.from({ length: 8 }, (_, i) => `<p>Prato ${i} 1${i},50 €</p>`).join("");
    const check = await checkRestaurantSite(
      "https://casa.pt/",
      null,
      fakeFetch({
        "https://casa.pt/": page("https://casa.pt/", '<a href="/menu">Menu</a> <a href="/contactos">Contactos</a>'),
        "https://casa.pt/menu": page("https://casa.pt/menu", menu),
        "https://casa.pt/contactos": page("https://casa.pt/contactos", "Escreva para reservas@casa.pt"),
      }),
    );
    expect(check).toMatchObject({ ok: true, email: "reservas@casa.pt", menuKind: "page", menuUrl: "https://casa.pt/menu" });
  });

  it("diz o que falta: sem email, ou sem ementa", async () => {
    const noEmail = await checkRestaurantSite("https://a.pt/", null, fakeFetch({ "https://a.pt/": page("https://a.pt/", '<a href="/e.pdf">ementa</a>'), "https://a.pt/e.pdf": pdf("https://a.pt/e.pdf") }));
    expect(noEmail).toMatchObject({ ok: false, reason: "NO_EMAIL" });
    const noMenu = await checkRestaurantSite("https://b.pt/", "geral@b.pt", fakeFetch({ "https://b.pt/": page("https://b.pt/", "Bem-vindo") }));
    expect(noMenu).toEqual({ ok: false, reason: "NO_MENU", email: "geral@b.pt" });
    expect(await checkRestaurantSite("https://c.pt/", null, fakeFetch({}))).toEqual({ ok: false, reason: "NO_SITE" });
  });
});

describe("nome da zona", () => {
  it("aceita minúsculas e sem acentos", async () => {
    const { areaNameVariants } = await import("@/lib/osm-area");
    expect(areaNameVariants("setúbal")).toEqual(["Setúbal", "setúbal"]);
    expect(areaNameVariants("setubal")).toContain("Setúbal");
    expect(areaNameVariants("santa maria maior")).toEqual(["Santa Maria Maior", "santa maria maior"]);
    expect(areaNameVariants("Vila Franca de Xira")).toEqual(["Vila Franca de Xira"]);
  });

  it("se o mapa estiver ocupado, tenta outro servidor", async () => {
    const { findRestaurantsInArea } = await import("./find-prospects");
    let calls = 0;
    const fakeFetch = (async () => {
      calls += 1;
      if (calls === 1) return new Response("busy", { status: 504 });
      return Response.json({ elements: [{ tags: { name: "Casa", website: "https://casa.pt" } }] });
    }) as unknown as typeof fetch;
    expect((await findRestaurantsInArea("Cascais", fakeFetch)).map((r) => r.name)).toEqual(["Casa"]);
    expect(calls).toBe(2);
  });
});

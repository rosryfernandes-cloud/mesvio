import { describe, expect, it } from "vitest";
import {
  type MenuReading,
  type MenuSource,
  mergeReadings,
  readMenu,
  splitWebText,
  WEB_PART_CHARS,
} from "./menu-import";

const item = (name: string, priceEuros: number) => ({
  name,
  description: null,
  priceEuros,
  kind: "food" as const,
  unsure: false,
  photoId: null,
});
const reading = (categories: MenuReading["categories"]): MenuReading => ({
  readable: true,
  categories,
});

describe("ementas longas lidas às partes", () => {
  it("corta o texto no fim das linhas, sem passar do limite", () => {
    const text = Array.from(
      { length: 100 },
      (_, i) => `Prato ${i} ........ 9,50`,
    ).join("\n");
    const parts = splitWebText(text, 500);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= 500)).toBe(true);
    expect(parts.join("\n")).toBe(text);
  });

  it("junta a mesma categoria de duas partes e não repete pratos", () => {
    const merged = mergeReadings([
      reading([
        {
          name: "Mariscos",
          section: null,
          items: [item("Gambas", 18), item("Amêijoas", 14)],
        },
      ]),
      reading([
        {
          name: "mariscos ",
          section: null,
          items: [item("Amêijoas", 14), item("Lagosta", 60)],
        },
        {
          name: "Bifes",
          section: null,
          items: [item("Bife à Trindade", 17.9)],
        },
      ]),
    ]);
    expect(
      merged.categories.map((c) => [c.name, c.items.map((i) => i.name)]),
    ).toEqual([
      ["Mariscos", ["Gambas", "Amêijoas", "Lagosta"]],
      ["Bifes", ["Bife à Trindade"]],
    ]);
  });

  it("uma página web grande é lida em várias partes e devolve a ementa toda", async () => {
    const text = Array.from(
      { length: 2_000 },
      (_, i) => `Prato ${i} 10,00`,
    ).join("\n");
    expect(text.length).toBeGreaterThan(WEB_PART_CHARS);
    let calls = 0;
    const result = await readMenu(
      { webText: { url: "https://r.pt", text } },
      async (source: MenuSource) => {
        calls += 1;
        expect(source.webText!.text.length).toBeLessThanOrEqual(WEB_PART_CHARS);
        return {
          stopReason: "end_turn",
          reading: reading([
            {
              name: "Pratos",
              section: null,
              items: [item(`Parte ${calls}`, 10)],
            },
          ]),
        };
      },
    );
    expect(calls).toBeGreaterThan(1);
    expect(result).toMatchObject({ ok: true });
    if (result.ok)
      expect(result.draft.categories[0].products).toHaveLength(calls);
  });

  it("se a resposta não coube, divide as fotos ao meio e tenta de novo", async () => {
    const photo = {
      mediaType: "image/jpeg" as const,
      data: Buffer.from([0xff, 0xd8, 0xff]),
    };
    const result = await readMenu(
      { pages: [photo, photo, photo, photo] },
      async (source) =>
        source.pages!.length > 2
          ? { stopReason: "max_tokens", reading: null }
          : {
              stopReason: "end_turn",
              reading: reading([
                {
                  name: "Pratos",
                  section: null,
                  items: [item(`Foto ${source.pages!.length}`, 5)],
                },
              ]),
            },
    );
    expect(result).toMatchObject({ ok: true });
  });

  it("uma só foto que não cabe continua a dar o aviso de ementa longa", async () => {
    const photo = {
      mediaType: "image/jpeg" as const,
      data: Buffer.from([0xff, 0xd8, 0xff]),
    };
    expect(
      await readMenu({ pages: [photo] }, async () => ({
        stopReason: "max_tokens",
        reading: null,
      })),
    ).toMatchObject({ ok: false, code: "TOO_LONG" });
  });
});

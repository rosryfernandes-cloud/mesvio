import "server-only";
import { planAllowsOrdering, type Plan } from "@/lib/plan";
import { getHouseSuggestions } from "./house-suggestions";
import { isWellFormedTableToken } from "@/server/tables/table-token";
import { getDb, type Db } from "@/server/db/client";
import { cache } from "react";
import { cachedPosCatalog, withLocalAvailability } from "@/server/catalog/availability";
import { type DailyMenuView, loadDailyMenuForTable } from "@/server/menu/daily-menu";
import { createDbTableDirectory, type TableDirectory } from "@/server/tables/table-directory";
import type { PosModifierGroup } from "@/server/pos/types";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/messages";
import { translateAllergen, translateTag } from "@/lib/i18n/food-terms";
import { loadMenuTranslations, type MenuTranslator } from "./menu-translations";
import { productImageUrls, menuPhotosEnabled } from "./menu-images";
import { loadPairings } from "./pairings";

/** Forma da ementa enviada ao cliente: só o necessário, sem dados internos. */
export interface MenuProductView {
  ref: string;
  name: string;
  description?: string;
  imageUrl?: string;
  priceCents: number;
  available: boolean;
  allergens: string[];
  tags: string[];
  modifierGroups: PosModifierGroup[];
}

export interface TableMenuView {
  establishment: { name: string; address?: string };
  table: { label: string; zone: string | null; orderingMode: "pay_later" | "pay_first" | "menu_only" };
  /** `section`: nome mostrado (traduzido); `sectionKey`: nome original, estável entre línguas. */
  /**
   * `infoOnly`: só para ver (ex.: menus de grupo), sem "Adicionar" e com "Para marcar, fale com um funcionário".
   */
  categories: { ref: string; name: string; section?: string; sectionKey?: string; infoOnly?: boolean; products: MenuProductView[] }[];
  ordering: { enabled: boolean; reason?: string };
  /** Plano "menu": só a ementa (sem pedir, sem chamar o empregado). */
  plan: Plan;
  /** Sugestões da casa: referências dos pratos em destaque (só os que estão na ementa), ou vazio. */
  suggestions: string[];
  /** Para cada artigo, os que os clientes mais pedem com ele (pedidos reais do restaurante). */
  pairings: Record<string, string[]>;
  /** Avaliações ligadas no painel: botão "Avaliar" na ementa (em todos os planos). */
  reviews: { enabled: boolean; googleUrl: string | null };
  /** Menu do dia de hoje (pop-up no topo da ementa), se o restaurante o tiver ligado e preenchido. */
  dailyMenu: DailyMenuView | null;
}

export async function getTableMenu(
  token: string,
  deps: { db?: Db; directory?: TableDirectory; locale?: Locale } = {},
): Promise<TableMenuView | null> {
  if (!isWellFormedTableToken(token)) return null;
  const db = deps.db ?? (await getDb());
  const found = await (deps.directory ?? createDbTableDirectory(db)).findActiveByToken(token);
  if (!found) return null;

  // Esgotados do painel já vieram na transação do diretório; o catálogo do POS vem da cache.
  const catalog = withLocalAvailability(await cachedPosCatalog(found.pos, found.establishmentId), found.locallyUnavailable);
  const locale = deps.locale ?? DEFAULT_LOCALE;
  // Só fora do português há traduções a ler (uma consulta, no tenant do restaurante).
  const menuOnlyTable = found.orderingMode === "menu_only";
  const canOrder = planAllowsOrdering(found.plan) && found.pos.capabilities.createOrder && !menuOnlyTable;
  const [tr, photos, showPhotos, pairings, dailyMenu]: [MenuTranslator, Map<string, string>, boolean, Record<string, string[]>, DailyMenuView | null] = await Promise.all([
    loadMenuTranslations(db, found.organizationId, found.establishmentId, locale),
    productImageUrls(db, found.organizationId, found.establishmentId),
    menuPhotosEnabled(db, found.organizationId, found.establishmentId),
    // Só serve a quem pode pedir pela app; uma falha aqui nunca impede a ementa de abrir.
    canOrder ? loadPairings(db, found.organizationId, found.establishmentId).catch(() => ({})) : Promise.resolve({}),
    // O menu do dia nunca impede a ementa de abrir.
    loadDailyMenuForTable(db, found.organizationId, found.establishmentId, found.timezone).catch(() => null),
  ]);
  // As sugestões também nunca impedem a ementa de abrir.
  // Sugestões da casa: vêm na mesma consulta da mesa; nos diretórios de teste, lê-se à parte. Um erro
  // nunca impede a ementa de abrir, mas fica no registo (antes era engolido em silêncio).
  const picks =
    found.houseSuggestions ??
    (await getHouseSuggestions(db, found.organizationId, found.establishmentId).catch((error) => {
      console.error("[sugestões] leitura falhou", error instanceof Error ? error.message : error);
      return null;
    }));
  const categories = [...catalog.categories]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((c) => ({
      ref: c.posCategoryRef,
      name: tr("category", c.posCategoryRef, c.name).name,
      section: c.section && tr("section", c.section, c.section).name,
      sectionKey: c.section,
      ...(c.infoOnly && { infoOnly: true }),
      products: catalog.products
        .filter((p) => p.posCategoryRef === c.posCategoryRef)
        .map<MenuProductView>((p) => {
          const t = tr("product", p.posProductRef, p.name, p.description);
          return {
            ref: p.posProductRef,
            name: t.name,
            description: t.description,
            // A foto enviada pelo restaurante no painel tem prioridade sobre a do POS.
            imageUrl: showPhotos ? (photos.get(p.posProductRef) ?? p.imageUrl) : undefined,
            priceCents: p.priceCents,
            available: p.available,
            allergens: p.allergens.map((a) => translateAllergen(a, locale)),
            tags: p.tags.map((tag) => translateTag(tag, locale)),
            modifierGroups: p.modifierGroups.map((g) => ({
              ...g,
              name: tr("group", g.posGroupRef, g.name).name,
              modifiers: g.modifiers.map((m) => ({ ...m, name: tr("modifier", m.posModifierRef, m.name).name })),
            })),
          };
        }),
    }))
    .filter((c) => c.products.length > 0);

  return {
    establishment: { name: found.establishmentName, address: found.establishmentAddress },
    table: { label: found.tableLabel, zone: found.zone, orderingMode: found.orderingMode },
    categories,
    ordering: !planAllowsOrdering(found.plan)
      ? { enabled: false, reason: "Ementa digital: peça ao empregado." }
      : menuOnlyTable
        ? { enabled: false, reason: "Ementa digital: peça ao empregado." }
      : found.pos.capabilities.createOrder
        ? { enabled: true }
        : { enabled: false, reason: "Este restaurante ainda não recebe pedidos pela app." },
    plan: found.plan,
    suggestions: picks?.enabled ? picks.refs.filter((ref) => categories.some((c) => !c.infoOnly && c.products.some((p) => p.ref === ref))) : [],
    pairings,
    reviews: found.reviews ?? { enabled: false, googleUrl: null },
    dailyMenu,
  };
}

/**
 * Mesma ementa partilhada entre `generateMetadata` e a página no mesmo pedido HTTP (React.cache):
 * antes, cada visita lia a BD duas vezes.
 */
export const getTableMenuForRequest = cache((token: string, locale: Locale) => getTableMenu(token, { locale }));

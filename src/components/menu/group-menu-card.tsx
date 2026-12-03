"use client";

import { formatEur } from "@/lib/money";
import type { MenuProductView } from "@/server/menu/get-table-menu";
import { useI18n } from "../i18n/i18n-provider";

/** "Entradas: pão, broa…" → rótulo a negrito e o resto normal. Linhas sem rótulo ficam como estão. */
const LABELLED = /^([^:]{2,32}):\s*(.+)$/;

/**
 * Menu de grupo (categoria só para ver): nome, preço por pessoa e tudo o que inclui, linha a linha,
 * sem cortar o texto e sem "Adicionar" (marca-se com a equipa).
 */
export function GroupMenuCard({ product }: { product: MenuProductView }) {
  const { t } = useI18n();
  const lines = (product.description ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <article aria-labelledby={`p-${product.ref}`} className={`rounded-2xl border border-line bg-card p-4 shadow-[0_1px_2px_rgba(28,25,23,0.04)] ${product.available ? "" : "opacity-60"}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 id={`p-${product.ref}`} className="pt-0.5 text-lg leading-snug font-bold">
          {product.name}
        </h3>
        <p className="shrink-0 text-right">
          <span className="block text-xl font-extrabold tabular-nums">{formatEur(product.priceCents)}</span>
          <span className="block text-xs text-ink-soft">{t.menu.perPerson}</span>
        </p>
      </div>
      {lines.length > 0 && (
        <div className="mt-3 grid gap-1.5 border-t border-line pt-3 text-sm">
          {lines.map((line, i) => {
            const m = LABELLED.exec(line);
            return (
              <p key={i} className="text-ink-soft">
                {m ? (
                  <>
                    <span className="font-semibold text-ink">{m[1]}:</span> {m[2]}
                  </>
                ) : (
                  line
                )}
              </p>
            );
          })}
        </div>
      )}
      {product.allergens.length > 0 && (
        <p className="mt-2 text-xs text-ink-soft">
          <span className="font-medium">{t.product.allergens}</span> {product.allergens.join(", ")}
        </p>
      )}
      {!product.available && <span className="mt-2 inline-block rounded-md bg-ink px-1.5 py-0.5 text-xs font-medium text-paper">{t.product.soldOut}</span>}
    </article>
  );
}

/** Caixa no fim de uma categoria só para ver: os menus marcam-se com a equipa (o cliente já está no restaurante). */
export function GroupBooking() {
  const { t } = useI18n();
  return (
    <div className="mt-3 rounded-2xl bg-brand-soft p-4">
      <p className="font-bold text-brand">
        <span aria-hidden="true">📅 </span>
        {t.menu.groupBookTitle}
      </p>
      <p className="mt-1 text-sm text-ink-soft">{t.menu.groupBookBody}</p>
    </div>
  );
}

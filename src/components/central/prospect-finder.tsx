"use client";

import { useState } from "react";
import { buildAreaQuery, OVERPASS_URLS, type OsmElement } from "@/lib/osm-area";

type Found = { name: string; website: string; email: string | null; kind: string; skip: "BLOCKED" | "ALREADY" | null };
type Check =
  | { state: "working" }
  | { state: "ok"; email: string; menuUrl: string; menuKind: "pdf" | "page"; prices: number }
  | { state: "no"; reason: "NO_SITE" | "NO_EMAIL" | "NO_MENU" | "ERROR" };

const PARALLEL = 4;

/** O browser pergunta ao mapa (o mapa recusa muitas vezes a Vercel). Tenta os vários servidores, com pausas. */
async function askMap(area: string, onRetry: (n: number) => void): Promise<OsmElement[] | null> {
  const query = buildAreaQuery(area);
  for (let attempt = 0; attempt < OVERPASS_URLS.length * 2; attempt++) {
    if (attempt > 0) {
      onRetry(attempt);
      await new Promise((r) => setTimeout(r, Math.min(15_000, 3_000 * attempt)));
    }
    const url = OVERPASS_URLS[attempt % OVERPASS_URLS.length];
    try {
      const res = await fetch(url, { method: "POST", body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(90_000) });
      if (!res.ok) continue;
      const data = (await res.json()) as { elements?: OsmElement[] };
      return (data.elements ?? []).map((e) => ({ tags: e.tags }));
    } catch {
      /* servidor ocupado ou sem ligação: tenta o seguinte */
    }
  }
  return null;
}
const REASON: Record<Extract<Check, { state: "no" }>["reason"], string> = {
  NO_SITE: "site não abre",
  NO_EMAIL: "sem email",
  NO_MENU: "sem ementa online",
  ERROR: "sem ligação",
};

/** Linha para o lote: nome;link_ementa;email. */
const line = (name: string, url: string, email: string) => [name, url, email].map((v) => v.replace(/[;\r\n]/g, " ").trim()).join(";");

/**
 * Encontrar restaurantes: escreve-se a zona, a Central procura no mapa os restaurantes com site,
 * abre cada site e guarda os que têm email e ementa online, prontos a passar para o lote.
 */
export function ProspectFinder() {
  const [area, setArea] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [checks, setChecks] = useState<Record<number, Check>>({});
  const [busy, setBusy] = useState<"search" | "check" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (area.trim().length < 2 || busy) return;
    setBusy("search");
    setError(null);
    setFound(null);
    setChecks({});
    setRetry(0);
    const elements = await askMap(area, setRetry);
    // Se o browser não conseguiu, a Central tenta pelo servidor.
    const res = await fetch("/api/central/encontrar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(elements ? { area, elements } : { area }),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) {
      setBusy(null);
      setError(d.message ?? "Sem ligação. Tente de novo.");
      return;
    }
    const list: Found[] = d.restaurants ?? [];
    setFound(list);
    if (list.length === 0) {
      setBusy(null);
      setError(`Não encontrámos restaurantes com site em "${area.trim()}". Confirme o nome do concelho ou da freguesia (ex.: Cascais, Almada, Seixal).`);
      return;
    }
    setBusy("check");
    const queue = list.map((r, i) => ({ r, i })).filter(({ r }) => !r.skip);
    const work = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { r, i } = job;
        setChecks((c) => ({ ...c, [i]: { state: "working" } }));
        const res = await fetch("/api/central/encontrar/site", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ website: r.website, email: r.email }),
        }).catch(() => null);
        const d = res?.ok ? await res.json().catch(() => null) : null;
        setChecks((c) => ({
          ...c,
          [i]: d?.ok ? { state: "ok", email: d.email, menuUrl: d.menuUrl, menuKind: d.menuKind, prices: d.prices } : { state: "no", reason: d?.reason ?? "ERROR" },
        }));
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
    setBusy(null);
  }

  const good = (found ?? []).flatMap((r, i) => {
    const c = checks[i];
    return c?.state === "ok" ? [{ r, c }] : [];
  });
  const text = ["nome;link_ementa;email", ...good.map(({ r, c }) => line(r.name, c.menuUrl, c.email))].join("\n");
  const toCheck = (found ?? []).filter((r) => !r.skip).length;
  const checked = Object.values(checks).filter((c) => c.state !== "working").length;
  const skipped = (found ?? []).filter((r) => r.skip).length;

  function sendToBatch() {
    window.dispatchEvent(new CustomEvent("mesvio:batch-fill", { detail: text }));
    document.getElementById("lote")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section aria-labelledby="encontrar" className="mt-10 rounded-3xl border border-line bg-card p-5">
      <h2 id="encontrar" className="text-xl">
        Encontrar restaurantes
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-ink-soft">
        Escreva o concelho ou a freguesia. A Central procura no mapa os restaurantes, cafés e bares com site, abre cada site e fica com os que
        têm email e ementa online. Os que já têm link, já são clientes ou pediram para não ser contactados ficam de fora. Não custa nada.
      </p>
      <form onSubmit={search} className="mt-3 flex flex-wrap gap-2">
        <input
          id="prospect-area"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          placeholder="Ex.: Cascais"
          aria-label="Zona"
          maxLength={80}
          className="min-h-11 w-64 max-w-full rounded-xl border border-line bg-paper px-3"
        />
        <button type="submit" disabled={!!busy || area.trim().length < 2} className="min-h-11 rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-50">
          {busy === "search" ? (retry > 0 ? `O mapa está ocupado, a tentar de novo (${retry})…` : "A procurar no mapa…") : busy === "check" ? `A abrir os sites… (${checked} de ${toCheck})` : "Procurar"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      {found && found.length > 0 && (
        <div className="mt-4 grid gap-3">
          <p className="text-sm text-ink-soft">
            {found.length} com site no mapa{skipped > 0 && ` (${skipped} já conhecidos, ficam de fora)`}.{" "}
            <strong className="text-ink">
              {good.length} {good.length === 1 ? "tem" : "têm"} email e ementa online.
            </strong>
          </p>
          <ul className="grid max-h-[24rem] gap-1 overflow-y-auto">
            {found.map((r, i) => {
              const c = checks[i];
              return (
                <li key={r.website} className={`flex items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm ${c?.state === "ok" ? "bg-[#ecfdf3]" : "bg-paper"}`}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{r.name}</span>
                    <a href={r.website} target="_blank" rel="noreferrer" className="block truncate text-xs text-ink-soft underline">
                      {r.website}
                    </a>
                    {c?.state === "ok" && (
                      <span className="block truncate text-xs text-ok">
                        {c.menuKind === "pdf" ? "Ementa em PDF" : `Ementa na página (${c.prices} preços)`} · {c.email}
                      </span>
                    )}
                  </span>
                  <span className={`shrink-0 text-xs ${c?.state === "ok" ? "font-semibold text-ok" : "text-ink-soft"}`}>
                    {r.skip === "ALREADY"
                      ? "já tem link ou é cliente"
                      : r.skip === "BLOCKED"
                        ? "não contactar"
                        : !c
                          ? "na fila"
                          : c.state === "working"
                            ? "⏳ a abrir…"
                            : c.state === "ok"
                              ? "✓ pronto"
                              : `✗ ${REASON[c.reason]}`}
                  </span>
                </li>
              );
            })}
          </ul>
          {good.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={sendToBatch} disabled={busy === "check"} className="min-h-11 rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-50">
                Passar {good.length} para o lote
              </button>
              <button type="button" onClick={copy} className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold">
                {copied ? "Copiado ✓" : "Copiar a lista"}
              </button>
              <span className="text-xs text-ink-soft">Confirme os nomes antes de criar os links: vêm do mapa e podem estar desatualizados.</span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

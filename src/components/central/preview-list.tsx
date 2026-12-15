"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  outreachEmail,
  outreachFollowUp,
  outreachNewYear,
  outreachShortText,
  outreachSubject,
} from "@/lib/outreach-email";
import { ProposalDialog } from "./proposal-dialog";

export type PreviewRow = {
  id: string;
  token: string;
  restaurantName: string;
  notes: string | null;
  contactEmail: string | null;
  emailedAt: string | null;
  followedUpAt: string | null;
  createdAt: string;
  expiresAt: string;
  viewCount: number;
  lastViewedAt: string | null;
  activationRequestedAt: string | null;
  activationContact: string | null;
};

/** O seguimento aparece 3 dias depois do primeiro email (a quem não respondeu nem pediu para ativar). */
const FOLLOW_UP_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/** O botão do email de 2027 só existe até ao fim de janeiro de 2027. */
const NEW_YEAR_UNTIL = Date.parse("2027-02-01T00:00:00Z");

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-PT", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  });

/** Pré-visualizações enviadas: quem abriu, quem quer ativar, copiar o link ou apagar. */
export function PreviewList({
  rows,
  baseUrl,
  sender,
  senderFull,
}: {
  rows: PreviewRow[];
  baseUrl: string;
  sender: string;
  /** Nome completo para assinar as propostas (ex.: "Rodrigo Fernandes"). */
  senderFull?: string;
}) {
  const router = useRouter();
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [proposal, setProposal] = useState<PreviewRow | null>(null);
  const now = Date.now();

  const flash = (key: string) => {
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      flash(key);
    } catch {
      window.prompt("Copie o texto:", text);
    }
  }

  /** Copia o email já formatado (com as imagens), para colar no Gmail. */
  async function copyEmail(r: PreviewRow) {
    const { html, text } = outreachEmail({
      restaurant: r.restaurantName,
      url: `${baseUrl}/p/${r.token}`,
      sender,
      baseUrl,
    });
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
      flash(`email-${r.id}`);
    } catch {
      await copyText(`email-${r.id}`, text);
    }
  }

  /**
   * Abre um email novo no Gmail, já com o destinatário e o assunto, e copia o texto formatado (com as
   * imagens e o link): no Gmail basta colar (Cmd+V), confirmar o remetente e enviar.
   */
  async function sendWithGmail(r: PreviewRow, kind: "first" | "followUp" | "newYear" = "first") {
    const url = `${baseUrl}/p/${r.token}`;
    const followUp = kind === "followUp";
    const { html, text, subject } =
      kind === "followUp"
        ? outreachFollowUp({ restaurant: r.restaurantName, url, sender })
        : kind === "newYear"
          ? outreachNewYear({ restaurant: r.restaurantName, url, sender })
          : outreachEmail({ restaurant: r.restaurantName, url, sender, baseUrl });
    // Copiar primeiro (com a página em foco) e só depois abrir o Gmail: assim o email formatado, com as
    // imagens, fica mesmo na área de transferência.
    let rich = true;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" }),
        }),
      ]);
    } catch {
      rich = false;
      await navigator.clipboard.writeText(text).catch(() => undefined);
    }
    setNotice(
      rich
        ? `${followUp ? "Seguimento" : kind === "newYear" ? "Email de 2027" : "Email"} do ${r.restaurantName} copiado${kind === "first" ? " com as imagens" : ""}. No Gmail, clique no texto da mensagem e cole com Cmd+V.`
        : "Este navegador só copiou o texto simples. Use o Chrome para copiar o email com as imagens.",
    );
    const compose = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(r.contactEmail ?? "")}&su=${encodeURIComponent(subject)}`;
    window.open(compose, "_blank", "noopener");
    void fetch(
      `/api/central/previsualizacoes?id=${r.id}&acao=${followUp ? "seguimento" : "email"}`,
      { method: "PATCH" },
    )
      .then(() => router.refresh())
      .catch(() => undefined);
  }

  /** "Não contactar": entra na lista (nunca mais em lotes) e o link é apagado. */
  async function markDoNotContact(r: PreviewRow) {
    if (
      !window.confirm(
        `${r.restaurantName} pediu para não ser contactado? Entra na lista de não contactar e o link é apagado.`,
      )
    )
      return;
    setBusy(r.id);
    await fetch(`/api/central/previsualizacoes?id=${r.id}&acao=nao-contactar`, {
      method: "PATCH",
    }).catch(() => null);
    setBusy(null);
    setNotice(
      `${r.restaurantName} não volta a ser contactado nem entra em novos lotes.`,
    );
    router.refresh();
  }

  async function remove(id: string) {
    if (
      !window.confirm(
        "Apagar esta pré-visualização? O link deixa de funcionar.",
      )
    )
      return;
    setBusy(id);
    await fetch(`/api/central/previsualizacoes?id=${id}`, {
      method: "DELETE",
    }).catch(() => null);
    setBusy(null);
    router.refresh();
  }

  if (rows.length === 0)
    return (
      <p className="mt-3 text-sm text-ink-soft">
        Ainda não enviou nenhuma. Crie a primeira acima.
      </p>
    );

  // Emails a quem já se escreveu noutra pré-visualização (para o email de 2027) e a quem já se mandou
  // o seguimento (esse dizia que era o último email: não se volta a escrever).
  const key = (e: string | null) => (e ?? "").trim().toLowerCase();
  const emailedBefore = new Set(rows.filter((x) => x.emailedAt).map((x) => key(x.contactEmail)));
  const emailedCount = new Map<string, number>();
  for (const x of rows) if (x.emailedAt) emailedCount.set(key(x.contactEmail), (emailedCount.get(key(x.contactEmail)) ?? 0) + 1);
  const followedUpBefore = new Set(rows.filter((x) => x.followedUpAt).map((x) => key(x.contactEmail)));

  // Primeiro quem quer ativar, depois quem abriu (mais recente primeiro), depois o resto.
  const sorted = [...rows].sort(
    (a, b) =>
      Number(!!b.activationRequestedAt) - Number(!!a.activationRequestedAt) ||
      (b.lastViewedAt ?? "").localeCompare(a.lastViewedAt ?? "") ||
      b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <>
      {notice && (
        <p
          role="status"
          className="mt-3 rounded-xl bg-[#ecfdf3] px-4 py-3 text-sm text-ok"
        >
          {notice}
        </p>
      )}
      <ul className="mt-3 grid gap-2">
        {sorted.map((r) => {
          const expired = new Date(r.expiresAt).getTime() <= now;
          return (
            <li
              key={r.id}
              className={`rounded-2xl border p-4 ${r.activationRequestedAt ? "border-ok bg-[#ecfdf3]" : "border-line bg-card"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {r.restaurantName}
                    {r.activationRequestedAt && (
                      <span className="ml-2 rounded-full bg-ok px-2 py-0.5 text-xs text-white">
                        Quer ativar
                      </span>
                    )}
                    {expired && (
                      <span className="ml-2 rounded-full bg-line px-2 py-0.5 text-xs">
                        Expirou
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-ink-soft">
                    Criada {when(r.createdAt)} ·{" "}
                    {r.viewCount > 0
                      ? `Aberta ${r.viewCount}× (última ${when(r.lastViewedAt!)})`
                      : "Ainda não abriu"}
                  </p>
                  {r.contactEmail && (
                    <p className="text-sm text-ink-soft">
                      {r.contactEmail}
                      {r.emailedAt && (
                        <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand">
                          Email aberto {when(r.emailedAt)}
                        </span>
                      )}
                      {r.followedUpAt && (
                        <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-xs text-brand">
                          Seguimento {when(r.followedUpAt)}
                        </span>
                      )}
                    </p>
                  )}
                  {r.activationContact && (
                    <p className="text-sm font-semibold">
                      Contacto: {r.activationContact}
                    </p>
                  )}
                  {r.notes && (
                    <p className="text-sm text-ink-soft italic">{r.notes}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!expired && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(r.token, `${baseUrl}/p/${r.token}`)
                        }
                        className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm font-semibold"
                      >
                        {copied === r.token ? "Copiado ✓" : "Copiar link"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `subj-${r.id}`,
                            outreachSubject(r.restaurantName),
                          )
                        }
                        className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm font-semibold"
                      >
                        {copied === `subj-${r.id}` ? "Copiado ✓" : "Assunto"}
                      </button>
                      {r.contactEmail && !emailedBefore.has(key(r.contactEmail)) && (
                        <button
                          type="button"
                          onClick={() => sendWithGmail(r)}
                          className="min-h-10 rounded-xl bg-brand px-3 text-sm font-semibold text-white"
                        >
                          Enviar pelo Gmail
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => copyEmail(r)}
                        className={`min-h-10 rounded-xl px-3 text-sm font-semibold ${r.contactEmail ? "border border-line bg-paper" : "bg-brand text-white"}`}
                      >
                        {copied === `email-${r.id}`
                          ? "Copiado ✓"
                          : "Copiar email"}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            `wa-${r.id}`,
                            outreachShortText({
                              restaurant: r.restaurantName,
                              url: `${baseUrl}/p/${r.token}`,
                              sender,
                            }),
                          )
                        }
                        className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm font-semibold"
                      >
                        {copied === `wa-${r.id}`
                          ? "Copiado ✓"
                          : "WhatsApp / Instagram"}
                      </button>
                      <a
                        href={`/p/${r.token}`}
                        target="_blank"
                        rel="noopener"
                        className="flex min-h-10 items-center rounded-xl border border-line bg-paper px-3 text-sm font-semibold"
                      >
                        Abrir
                      </a>
                      <button
                        type="button"
                        onClick={() => setProposal(r)}
                        className="min-h-10 rounded-xl border border-brand bg-paper px-3 text-sm font-semibold text-brand"
                      >
                        📄 Proposta
                      </button>
                    </>
                  )}
                  {!expired &&
                    r.contactEmail &&
                    r.emailedAt &&
                    !r.followedUpAt &&
                    !followedUpBefore.has(key(r.contactEmail)) &&
                    (emailedCount.get(key(r.contactEmail)) ?? 0) < 2 &&
                    !r.activationRequestedAt &&
                    now - new Date(r.emailedAt).getTime() >=
                      FOLLOW_UP_AFTER_MS && (
                      <button
                        type="button"
                        onClick={() => sendWithGmail(r, "followUp")}
                        className="min-h-10 rounded-xl border border-brand bg-paper px-3 text-sm font-semibold text-brand"
                      >
                        Enviar seguimento
                      </button>
                    )}
                  {!expired &&
                    r.contactEmail &&
                    !r.emailedAt &&
                    !r.activationRequestedAt &&
                    now < NEW_YEAR_UNTIL &&
                    emailedBefore.has(key(r.contactEmail)) &&
                    (followedUpBefore.has(key(r.contactEmail)) ? (
                      <span className="flex min-h-10 items-center text-sm text-ink-soft">
                        Já recebeu o seguimento (o último email): não enviar mais.
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => sendWithGmail(r, "newYear")}
                        className="min-h-10 rounded-xl bg-[#F5B700] px-3 text-sm font-semibold text-ink"
                      >
                        Enviar email de 2027
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => markDoNotContact(r)}
                    disabled={busy === r.id}
                    className="min-h-10 rounded-xl px-3 text-sm text-ink-soft underline"
                  >
                    Não contactar
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(r.id)}
                    disabled={busy === r.id}
                    className="min-h-10 rounded-xl px-3 text-sm text-danger underline"
                  >
                    Apagar
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {proposal && (
        <ProposalDialog
          restaurant={proposal.restaurantName}
          url={`${baseUrl}/p/${proposal.token}`}
          email={proposal.contactEmail}
          sender={senderFull ?? sender}
          baseUrl={baseUrl}
          onClose={() => setProposal(null)}
        />
      )}
    </>
  );
}

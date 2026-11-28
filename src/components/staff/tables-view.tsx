"use client";

import { useCallback, useEffect, useState } from "react";
import { formatEur } from "@/lib/money";
import { ConfirmInline } from "./confirm-inline";
import { usePolling } from "../use-polling";
import { SubscriptionCard } from "./subscription-card";
import { InvoicingCard } from "./invoicing-card";
import { StripeConnectCard } from "./stripe-connect-card";
import { AssignmentsCard } from "./assignments-card";
import { SplitBill } from "./split-bill";
import type { TableOverview } from "@/server/tables/table-sessions";

const POLL_MS = 5000;

function since(iso: string, now: number) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  return m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/** Mesas do restaurante: livres e ocupadas, a conta de cada uma, e fechar a mesa. */
export function TablesView({ canEditSettings, menuOnly = false }: { canEditSettings: boolean; menuOnly?: boolean }) {
  const [tables, setTables] = useState<TableOverview[] | null>(null);
  const [paymentsEnabled, setPaymentsEnabled] = useState<boolean | null>(null);
  /** Motivo de a caixa dos pagamentos ter voltado atrás, mostrado junto à própria caixa. */
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [paymentsInPlan, setPaymentsInPlan] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessageState] = useState<{ text: string; error: boolean } | null>(null);
  const setMessage = (text: string | null, error = false) => setMessageState(text ? { text, error } : null);
  const [now, setNow] = useState(() => Date.now());
  /**
   * Mesa à espera de confirmação para fechar. `force`: há pedidos por resolver; `override`: é a mesa
   * de um colega; `askPaidWith`: falta pagar e é preciso dizer como foi pago (mesas por empregado).
   */
  const [confirming, setConfirming] = useState<{ tableId: string; force: boolean; override: boolean; askPaidWith: boolean; message: string } | null>(null);
  /** Mesa com a calculadora de dividir a conta aberta, ou a escolher a mesa para onde juntar. */
  const [splitting, setSplitting] = useState<string | null>(null);
  const [joining, setJoining] = useState<{ tableId: string; intoId: string } | null>(null);
  /** Mesas por empregado (em teste): eu e os nomes da equipa; null = desligado. */
  const [assignments, setAssignments] = useState<{ me: string; staff: { userId: string; name: string }[] } | null>(null);
  /** "Só as minhas": esconde as mesas dos colegas neste aparelho (fica guardado no browser). */
  const [onlyMine, setOnlyMine] = useState(false);
  useEffect(() => {
    try {
      setOnlyMine(localStorage.getItem("mesvio:so-as-minhas") === "1");
    } catch {}
  }, []);
  function toggleOnlyMine(value: boolean) {
    setOnlyMine(value);
    try {
      localStorage.setItem("mesvio:so-as-minhas", value ? "1" : "0");
    } catch {}
  }

  const load = useCallback(async () => {
    const res = await fetch("/api/painel/mesas", { cache: "no-store" }).catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      setTables(data.tables);
      setPaymentsEnabled(data.paymentsEnabled);
      setPaymentsInPlan(data.paymentsInPlan !== false);
      setAssignments(data.assignments ?? null);
    }
    setNow(Date.now());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  usePolling(load, { enabled: true, intervalFor: () => POLL_MS });

  function askClose(t: TableOverview) {
    setMessage(null);
    setConfirming({
      tableId: t.tableId,
      force: false,
      override: false,
      askPaidWith: false,
      message: `Fechar a ${t.label}? A conta (${formatEur(t.bill!.totalCents)}) fica fechada e a mesa fica livre para os próximos clientes.`,
    });
  }

  async function close(t: TableOverview, opts: { force: boolean; override: boolean; paidWith?: string }): Promise<void> {
    const { force, override } = opts;
    setBusy(t.tableId);
    setMessage(null);
    const res = await fetch(`/api/painel/mesas/${t.tableId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "close", force, override, paidWith: opts.paidWith }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (res?.ok) {
      const cancelled: string[] = data.cancelled ?? [];
      const checkInPos: string[] = data.checkInPos ?? [];
      setMessage(
        `${t.label} fechada.` +
          (cancelled.length ? ` Pedidos cancelados: ${cancelled.map((c) => `#${c}`).join(", ")}.` : "") +
          (checkInPos.length ? ` Atenção: ${checkInPos.map((c) => `#${c}`).join(", ")} podem já estar no POS — anule-os lá.` : ""),
      );
      setOpenId(null);
      setConfirming(null);
    } else if (data.code === "NOT_YOURS") {
      setConfirming({ tableId: t.tableId, force, override: true, askPaidWith: false, message: `${data.message} Fechar mesmo assim? Fica registado que foi fechada por si.` });
    } else if (data.code === "PENDING_ORDERS") {
      setConfirming({
        tableId: t.tableId,
        force: true,
        override,
        askPaidWith: false,
        message: `${data.message} Esses pedidos podem ainda não ter chegado à cozinha. Fechar a mesa mesmo assim?`,
      });
    } else if (data.code === "PAID_WITH_REQUIRED") {
      setConfirming({
        tableId: t.tableId,
        force,
        override,
        askPaidWith: true,
        message: `Faltam ${formatEur(data.dueCents)} que não foram pagos pela app. Como pagaram?`,
      });
    } else {
      // Inclui PENDING_PAYMENT: com dinheiro a caminho a mesa não fecha, nem forçada.
      setConfirming(null);
      setMessage(data.message ?? (res ? "Não foi possível fechar a mesa." : "Sem ligação. Tente de novo."), true);
    }
    await load();
  }

  async function join(t: TableOverview, intoId: string) {
    setBusy(t.tableId);
    setMessage(null);
    const res = await fetch(`/api/painel/mesas/${t.tableId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "join", intoTableId: intoId }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (res?.ok) {
      setMessage(`Conta da ${data.from} juntada à ${data.into}. A ${data.from} ficou livre.`);
      setJoining(null);
      setOpenId(intoId);
    } else {
      setMessage(data.message ?? (res ? "Não foi possível juntar as mesas." : "Sem ligação. Tente de novo."), true);
    }
    await load();
  }

  async function assign(t: TableOverview, userId: string | null) {
    setBusy(t.tableId);
    setMessage(null);
    const res = await fetch(`/api/painel/mesas/${t.tableId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "assign", userId }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (!res?.ok) setMessage(data.message ?? "Não foi possível mudar o responsável.", true);
    await load();
  }

  async function refund(t: TableOverview) {
    setBusy(t.tableId);
    setMessage(null);
    const res = await fetch(`/api/painel/mesas/${t.tableId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "refund_overpaid" }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    setBusy(null);
    if (res?.ok) setMessage(`${t.label}: devolvidos ${formatEur(data.refundedCents)} ao cliente.`);
    else setMessage(data.message ?? "Não foi possível devolver. Tente de novo.", true);
    await load();
  }

  async function togglePayments(enabled: boolean) {
    setPaymentsEnabled(enabled);
    setPaymentsError(null);
    const res = await fetch("/api/painel/definicoes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentsEnabled: enabled }),
    }).catch(() => null);
    setPaymentsError(
      !res ? "Sem ligação. Tente de novo." : res.ok ? null : ((await res.json().catch(() => ({}))).message ?? "Não foi possível mudar."),
    );
    await load();
  }

  // Plano só ementa: sem contas nem pagamentos. Fica o plano, os QR e acrescentar lugares.
  if (menuOnly) {
    return (
      <div className="grid gap-4">
        {canEditSettings && <SubscriptionCard />}
        {canEditSettings && (
          <a href="/painel/qr" className="flex items-center justify-between rounded-2xl border border-line bg-card p-4 hover:border-brand">
            <span>
              <span className="block font-semibold">QR Codes dos lugares</span>
              <span className="block text-sm text-ink-soft">Ver e imprimir o QR de cada lugar. Para trocar um QR, fale com a MESVIO.</span>
            </span>
            <span aria-hidden="true">→</span>
          </a>
        )}
        {canEditSettings && <AddPlacesCard paymentsInPlan={false} onAdded={() => void load()} />}
      </div>
    );
  }
  if (!tables) return <p className="text-ink-soft">A carregar as mesas…</p>;
  const occupied = tables.filter((t) => t.bill);
  const nameOf = (userId: string | null) => (userId ? (assignments?.staff.find((m) => m.userId === userId)?.name ?? "outro empregado") : null);
  // Mesas por empregado: as minhas primeiro, numa secção própria; as dos colegas continuam visíveis.
  const mine = assignments ? tables.filter((t) => t.assignedUserId === assignments.me) : [];
  const groups: { title: string; list: TableOverview[]; payFirst: boolean }[] = [
    ...(assignments ? [{ title: "As minhas mesas", list: mine, payFirst: false }] : []),
    ...[...new Set(tables.map((t) => t.zone ?? "Sem zona"))].map((zone) => {
      const inZone = tables.filter((t) => (t.zone ?? "Sem zona") === zone);
      return { title: zone, list: inZone.filter((t) => !mine.includes(t)), payFirst: inZone.some((t) => t.orderingMode === "pay_first") };
    }),
  ]
    .filter((g) => g.list.length > 0 || g.title === "As minhas mesas")
    .filter((g) => !(assignments && onlyMine) || g.title === "As minhas mesas");

  /** Responsável da mesa: o gerente escolhe quem; um empregado fica com mesas livres ou larga as suas. */
  function ownerControl(t: TableOverview) {
    if (!assignments) return null;
    const name = nameOf(t.assignedUserId);
    const isMine = t.assignedUserId === assignments.me;
    if (canEditSettings) {
      return (
        <label className="mt-2 flex items-center gap-2 text-xs text-ink-soft">
          Responsável
          <select
            value={t.assignedUserId ?? ""}
            disabled={busy === t.tableId}
            onChange={(e) => assign(t, e.target.value || null)}
            className="min-h-9 min-w-0 flex-1 truncate rounded-lg border border-line bg-paper px-2 text-sm text-ink"
          >
            <option value="">Ninguém</option>
            {assignments.staff.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      );
    }
    if (isMine) {
      return (
        <button type="button" disabled={busy === t.tableId} onClick={() => assign(t, null)} className="mt-2 min-h-9 text-left text-xs font-semibold text-ink-soft underline">
          A minha mesa · largar
        </button>
      );
    }
    if (!t.assignedUserId) {
      return (
        <button
          type="button"
          disabled={busy === t.tableId}
          onClick={() => assign(t, assignments.me)}
          className="mt-2 min-h-9 rounded-lg border border-brand px-2 text-xs font-semibold text-brand"
        >
          Ficar com esta mesa
        </button>
      );
    }
    return <span className="mt-2 block text-xs text-ink-soft">Mesa de {name}</span>;
  }

  return (
    <div className="grid gap-4">
      {!paymentsInPlan ? (
        <p className="rounded-2xl border border-dashed border-line p-4 text-sm text-ink-soft">
          <span className="block font-semibold text-ink">Pagamentos no telemóvel</span>
          O plano do restaurante não inclui pagamentos pela app: os clientes pagam no restaurante. Para os ativar (Apple Pay, MB WAY,
          cartão, gorjetas), fale com a MESVIO.
        </p>
      ) : (
      <label className="flex items-start gap-3 rounded-2xl border border-line bg-card p-4">
        <input
          type="checkbox"
          checked={paymentsEnabled ?? false}
          disabled={!canEditSettings || paymentsEnabled === null}
          onChange={(e) => togglePayments(e.target.checked)}
          className="mt-1 size-5 accent-[var(--color-brand)]"
        />
        <span>
          <span className="font-semibold">Clientes podem pagar a conta no telemóvel</span>
          {!canEditSettings && <span className="ml-2 text-xs text-ink-soft">(só o dono ou o gerente podem mudar)</span>}
          <span className="block text-sm text-ink-soft">Apple Pay, MB WAY e cartão. As mesas pagas aparecem a verde; depois é só fechar a mesa.</span>
          {paymentsError && (
            <span role="alert" className="mt-1 block text-sm font-semibold text-danger">
              {paymentsError}
            </span>
          )}
        </span>
      </label>
      )}
      {canEditSettings && <SubscriptionCard />}
      {canEditSettings && paymentsInPlan && <StripeConnectCard />}
      {canEditSettings && paymentsInPlan && <InvoicingCard />}
      {canEditSettings && <AssignmentsCard onChange={() => void load()} />}
      {canEditSettings && (
        <a href="/painel/qr" className="flex items-center justify-between rounded-2xl border border-line bg-card p-4 hover:border-brand">
          <span>
            <span className="block font-semibold">QR Codes dos lugares</span>
            <span className="block text-sm text-ink-soft">Imprimir, ou gerar um QR novo se um for fotografado e usado de fora.</span>
          </span>
          <span aria-hidden="true">→</span>
        </a>
      )}
      {canEditSettings && <AddPlacesCard paymentsInPlan={paymentsInPlan} onAdded={() => void load()} />}
      <p className="text-sm text-ink-soft">
        {occupied.length === 0 ? "Todas as mesas estão livres." : `${occupied.length} de ${tables.length} mesas com conta aberta.`} Quando os clientes
        pagarem, feche a mesa para a limpar para os próximos.
      </p>
      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={`rounded-xl px-4 py-3 text-sm ${message.error ? "bg-red-50 text-red-800" : "bg-[#ecfdf3] text-ok"}`}
        >
          {message.text}
        </p>
      )}

      {assignments && (
        <div role="group" aria-label="Que mesas mostrar" className="flex gap-2">
          {[
            [false, "Todas as mesas"],
            [true, `Só as minhas (${mine.length})`],
          ].map(([value, label]) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={onlyMine === value}
              onClick={() => toggleOnlyMine(value as boolean)}
              className={`min-h-10 rounded-xl border px-3 text-sm font-semibold ${onlyMine === value ? "border-brand bg-brand text-white" : "border-line bg-card"}`}
            >
              {label as string}
            </button>
          ))}
        </div>
      )}
      {groups.map(({ title: zone, list, payFirst }) => (
      <section key={zone} aria-label={zone} className="grid gap-2">
        <h2 className="text-sm font-semibold tracking-wide text-ink-soft uppercase">
          {zone}
          {payFirst && <span className="ml-2 font-normal normal-case">· pagam ao pedir</span>}
        </h2>
      {list.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-ink-soft">
          Ainda não tem mesas. {canEditSettings ? "Escolha o responsável de cada mesa abaixo." : "Toque em “Ficar com esta mesa” nas mesas que vai atender."}
        </p>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {list.map((t) => {
          const selected = openId === t.tableId;
          const colleagues = Boolean(assignments && t.assignedUserId && t.assignedUserId !== assignments.me);
          return (
            <li key={t.tableId} className={selected ? "col-span-2 sm:col-span-3 lg:col-span-5" : ""}>
              {!t.bill ? (
                <div className="flex h-full min-h-24 flex-col justify-between rounded-2xl border border-dashed border-line px-4 py-3 text-ink-soft">
                  <span className="font-semibold">{t.label}</span>
                  <span className="text-sm">Livre</span>
                  <CallBadges calls={t.calls} />
                  {ownerControl(t)}
                </div>
              ) : (
                <div
                  className={`rounded-2xl border bg-card ${colleagues && !selected ? "opacity-75 " : ""}${
                    t.bill.totalCents > 0 && t.bill.dueCents === 0
                      ? "border-ok ring-2 ring-ok/20"
                      : t.pendingCount > 0
                        ? "border-amber-500"
                        : "border-brand"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpenId(selected ? null : t.tableId);
                      setConfirming(null);
                      setSplitting(null);
                      setJoining(null);
                    }}
                    aria-expanded={selected}
                    className="flex min-h-24 w-full flex-col justify-between px-4 py-3 text-left"
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="font-semibold">{t.label}</span>
                      {t.bill.overpaidCents > 0 ? (
                        <span className="rounded-full bg-red-700 px-2 py-0.5 text-xs font-semibold text-white">Pago a mais {formatEur(t.bill.overpaidCents)}</span>
                      ) : t.bill.pendingPaymentCents > 0 ? (
                        <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-ink">A pagar…</span>
                      ) : t.bill.totalCents > 0 && t.bill.dueCents === 0 ? (
                        <span className="rounded-full bg-ok px-2 py-0.5 text-xs font-semibold text-white">✓ Paga</span>
                      ) : t.bill.paidCents > 0 ? (
                        <span className="rounded-full bg-[#ecfdf3] px-2 py-0.5 text-xs font-semibold text-ok">Falta {formatEur(t.bill.dueCents)}</span>
                      ) : (
                        t.pendingCount > 0 && (
                          <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-ink">{t.pendingCount} por resolver</span>
                        )
                      )}
                    </span>
                    <span className="text-xl font-semibold tabular-nums">{formatEur(t.bill.totalCents)}</span>
                    <span className="text-xs text-ink-soft">
                      {t.bill.orders.length} {t.bill.orders.length === 1 ? "pedido" : "pedidos"} · aberta {since(t.bill.openedAt!, now)}
                      {colleagues && ` · ${nameOf(t.assignedUserId)}`}
                    </span>
                    <CallBadges calls={t.calls} />
                  </button>

                  {selected && (
                    <div className="border-t border-line px-4 py-3">
                      {ownerControl(t)}
                      <ul className="grid gap-2 text-sm">
                        {t.bill.orders.map((o) => (
                          <li key={o.id} className={o.void ? "text-ink-soft line-through" : ""}>
                            <p className="font-semibold">
                              #{o.shortCode} · {formatEur(o.totalCents)}
                              {o.pending && <span className="ml-2 text-xs font-normal text-brand">por resolver</span>}
                              {o.void && <span className="ml-2 text-xs font-normal">cancelado</span>}
                              {o.awaitingPayment && <span className="ml-2 text-xs font-normal text-ink-soft">por pagar</span>}
                            </p>
                            <p className="text-ink-soft">
                              {o.lines.map((l) => `${l.quantity}× ${l.name}${l.modifierNames.length ? ` (${l.modifierNames.join(", ")})` : ""}`).join(" · ")}
                            </p>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          aria-expanded={splitting === t.tableId}
                          onClick={() => {
                            setSplitting(splitting === t.tableId ? null : t.tableId);
                            setJoining(null);
                          }}
                          className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm font-semibold"
                        >
                          Dividir conta
                        </button>
                        <button
                          type="button"
                          aria-expanded={joining?.tableId === t.tableId}
                          onClick={() => {
                            setJoining(joining?.tableId === t.tableId ? null : { tableId: t.tableId, intoId: "" });
                            setSplitting(null);
                          }}
                          className="min-h-10 rounded-xl border border-line bg-paper px-3 text-sm font-semibold"
                        >
                          Juntar com outra mesa
                        </button>
                      </div>
                      {splitting === t.tableId && <SplitBill bill={t.bill} onClose={() => setSplitting(null)} />}
                      {joining?.tableId === t.tableId && (
                        <div className="mt-3 rounded-xl border border-brand bg-brand-soft p-3 text-sm">
                          <label className="block font-semibold">
                            Passar a conta da {t.label} para:
                            <select
                              value={joining.intoId}
                              onChange={(e) => setJoining({ tableId: t.tableId, intoId: e.target.value })}
                              className="mt-1 block min-h-11 w-full rounded-xl border border-line bg-card px-3 font-normal"
                            >
                              <option value="">Escolha a mesa…</option>
                              {(tables ?? [])
                                .filter((x) => x.tableId !== t.tableId && x.orderingMode === t.orderingMode)
                                .map((x) => (
                                  <option key={x.tableId} value={x.tableId}>
                                    {x.label}
                                    {x.zone ? ` · ${x.zone}` : ""}
                                    {x.bill ? ` · conta aberta ${formatEur(x.bill.totalCents)}` : " · livre"}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <p className="mt-2 text-ink-soft">
                            Os pedidos e o que já foi pago passam para essa mesa, e a {t.label} fica livre. Se voltarem a pedir pelo QR da {t.label}, abre-se
                            uma conta nova.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={!joining.intoId || busy === t.tableId}
                              onClick={() => join(t, joining.intoId)}
                              className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-50"
                            >
                              Juntar contas
                            </button>
                            <button
                              type="button"
                              onClick={() => setJoining(null)}
                              className="min-h-11 rounded-xl border border-line bg-card px-4 font-semibold"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                        <span className="font-semibold">
                          Total <span className="tabular-nums">{formatEur(t.bill.totalCents)}</span>
                          {t.bill.paidCents > 0 && (
                            <span className="block text-sm font-normal text-ok">Pago no telemóvel: {formatEur(t.bill.paidCents)}</span>
                          )}
                          {t.bill.pendingPaymentCents > 0 && (
                            <span className="block text-sm font-normal text-amber-700">
                              Pagamento em curso: {formatEur(t.bill.pendingPaymentCents)} (não cobrar ao balcão)
                            </span>
                          )}
                          {t.bill.overpaidCents > 0 && (
                            <span className="block text-sm font-normal text-red-700">
                              Pago a mais: {formatEur(t.bill.overpaidCents)}
                              {canEditSettings && (
                                <button
                                  type="button"
                                  disabled={busy === t.tableId}
                                  onClick={() => refund(t)}
                                  className="ml-2 rounded-lg border border-red-700 px-2 py-0.5 text-xs font-semibold"
                                >
                                  Devolver ao cliente
                                </button>
                              )}
                            </span>
                          )}
                        </span>
                        {confirming?.tableId !== t.tableId && (
                          <button
                            type="button"
                            onClick={() => askClose(t)}
                            className="min-h-11 rounded-xl bg-brand px-5 font-semibold text-white"
                          >
                            Fechar mesa
                          </button>
                        )}
                      </div>
                      {confirming?.tableId === t.tableId &&
                        (confirming.askPaidWith ? (
                          <div role="alertdialog" aria-label={confirming.message} className="mt-3 rounded-xl border border-brand bg-brand-soft p-3">
                            <p className="text-sm">{confirming.message}</p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              {[
                                ["cash", "Dinheiro"],
                                ["card", "Multibanco"],
                                ["other", "Outro"],
                              ].map(([value, label]) => (
                                <button
                                  key={value}
                                  type="button"
                                  disabled={busy === t.tableId}
                                  onClick={() => close(t, { force: confirming.force, override: confirming.override, paidWith: value })}
                                  className="min-h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50"
                                >
                                  {label}
                                </button>
                              ))}
                              <button
                                type="button"
                                disabled={busy === t.tableId}
                                onClick={() => setConfirming(null)}
                                className="min-h-11 rounded-xl border border-line bg-card px-4 text-sm font-semibold disabled:opacity-50"
                              >
                                Voltar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <ConfirmInline
                            message={confirming.message}
                            confirmLabel={confirming.force || confirming.override ? "Fechar mesmo assim" : "Sim, fechar mesa"}
                            busy={busy === t.tableId}
                            onConfirm={() => close(t, { force: confirming.force, override: confirming.override })}
                            onCancel={() => setConfirming(null)}
                          />
                        ))}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      </section>
      ))}
    </div>
  );
}

/** Chamadas abertas do cliente nesta mesa (o painel também as mostra no topo, com som). */
function CallBadges({ calls }: { calls: TableOverview["calls"] }) {
  if (!calls?.length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {calls.includes("bill") && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-ink">🧾 Pede a conta</span>}
      {calls.includes("waiter") && <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-ink">🙋 Chama</span>}
      {calls.includes("paid") && <span className="rounded-full bg-ok px-2 py-0.5 text-xs font-semibold text-white">💳 Pagou no telemóvel</span>}
    </span>
  );
}

/** Acrescentar mesas ou espreguiçadeiras pelo painel (dono/gerente), numeradas a seguir às que existem. */
function AddPlacesCard({ paymentsInPlan, onAdded }: { paymentsInPlan: boolean; onAdded: () => void }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"pay_later" | "pay_first" | "menu_only">("pay_later");
  const [count, setCount] = useState("5");
  const [prefix, setPrefix] = useState("Mesa");
  const [zone, setZone] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const field = "mt-1 block min-h-11 w-full rounded-xl border border-line bg-paper px-3";

  async function submit() {
    setBusy(true);
    setNote(null);
    const res = await fetch("/api/painel/mesas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count: Number(count), prefix: prefix.trim(), zone: zone.trim() || undefined, orderingMode: mode }),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) return setNote({ text: d.message ?? "Sem ligação. Tente de novo.", error: true });
    setNote({ text: `${d.created} ${d.created === 1 ? "lugar criado" : "lugares criados"}. Imprima os QR novos em "QR Codes dos lugares".`, error: false });
    onAdded();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex items-center justify-between rounded-2xl border border-line bg-card p-4 text-left hover:border-brand">
        <span>
          <span className="block font-semibold">Acrescentar mesas ou espreguiçadeiras</span>
          <span className="block text-sm text-ink-soft">Ficam numeradas a seguir às que já existem, cada uma com o seu QR.</span>
        </span>
        <span aria-hidden="true">+</span>
      </button>
    );
  }

  return (
    <form
      className="grid gap-3 rounded-2xl border border-line bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="font-semibold">Acrescentar lugares</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="text-sm font-semibold">
          Quantos
          <input type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} required className={field} />
        </label>
        <label className="text-sm font-semibold">
          Tipo
          <select
            value={mode}
            onChange={(e) => {
              const next = e.target.value as "pay_later" | "pay_first" | "menu_only";
              setMode(next);
              setPrefix(next === "pay_first" ? "Cama" : "Mesa");
            }}
            className={field}
          >
            <option value="pay_later">Mesas (pagam no fim)</option>
            <option value="pay_first">{paymentsInPlan ? "Espreguiçadeiras (pagam ao pedir)" : "Espreguiçadeiras"}</option>
            <option value="menu_only">Só ementa (sem pedidos pela app)</option>
          </select>
        </label>
        <label className="text-sm font-semibold">
          Nome
          <input value={prefix} onChange={(e) => setPrefix(e.target.value)} maxLength={30} required className={field} />
        </label>
        <label className="text-sm font-semibold">
          Zona <span className="font-normal text-ink-soft">(opcional)</span>
          <input value={zone} onChange={(e) => setZone(e.target.value)} maxLength={40} placeholder={mode === "pay_first" ? "Praia" : mode === "menu_only" ? "Sala" : "Esplanada"} className={field} />
        </label>
      </div>
      {note && <p className={`text-sm ${note.error ? "text-danger" : "text-ok"}`}>{note.text}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="min-h-11 rounded-xl bg-brand px-5 font-semibold text-white disabled:opacity-50">
          {busy ? "A criar…" : "Criar lugares"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-xl px-4 text-sm text-ink-soft underline">
          Fechar
        </button>
      </div>
    </form>
  );
}

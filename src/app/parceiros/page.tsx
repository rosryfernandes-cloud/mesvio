import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LEGAL } from "@/lib/legal";
import { PLAN_LABEL, PLAN_MONTHLY_CENTS, PLANS, type Plan } from "@/lib/plan";

export const metadata: Metadata = {
  title: "Parceiros",
  description: "Comerciais, gráficas e contabilistas: indica restaurantes à MESVIO e ganha uma mensalidade do plano por cada um que fica cliente.",
};

/** Telefone e WhatsApp do Rodrigo, para os parceiros indicarem restaurantes. */
const PHONE = "920 636 605";
const WHATSAPP_HREF = `https://wa.me/351${PHONE.replace(/\s/g, "")}?text=${encodeURIComponent("Olá Rodrigo, quero indicar um restaurante à MESVIO.")}`;

const PLAN_HINT: Record<Plan, string> = {
  menu: "Só ver a ementa pelo QR",
  orders: "Pedem na mesa, talão na cozinha",
  payments: "Bares de praia e esplanadas",
};

const euros = (cents: number) => `${cents / 100} €`;

const FEATURES = [
  { title: "Ementa em 5 línguas", text: "Fotos, alergénios e esgotados mudados num minuto." },
  { title: "Pedidos na mesa e nas camas", text: "Menos espera e menos voltas dos empregados." },
  { title: "Pagar no telemóvel", text: "MB WAY, Apple Pay e cartão. O dinheiro cai na conta do restaurante." },
];

const WHO = ["Bares e apoios de praia", "Esplanadas grandes", "Muitos turistas", "Filas à hora de almoço", "Ementa em papel gasta", "Vão abrir ou remodelar"];

const STEPS = [
  { title: "Manda-nos o nome e o contacto", text: "Por WhatsApp: nome do restaurante, quem é o dono ou gerente e o teu nome." },
  { title: "Nós vamos lá", text: "Mostramos a ementa do próprio restaurante já pronta no telemóvel, sem compromisso." },
  { title: "Fecha e tu recebes", text: "Dizemos-te quando assina e pagamos depois da 2.ª mensalidade." },
];

/** Página para parceiros (comerciais de bebidas e café, gráficas, contabilistas): o que é, quanto ganham, como indicam. */
export default function PartnersPage() {
  const example = 5 * PLAN_MONTHLY_CENTS.payments;
  return (
    <div className="min-h-dvh">
      <header className="on-dark bg-brand text-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="MESVIO — início" className="rounded-md">
            <Logo variant="dark" className="h-6 w-auto" />
          </Link>
          <a href={WHATSAPP_HREF} className="rounded-full bg-mint px-4 py-2 text-sm font-semibold text-brand hover:bg-white">
            Indicar um restaurante
          </a>
        </div>
        <div className="mx-auto max-w-3xl px-4 pt-8 pb-14 sm:px-6 sm:pt-12">
          <p className="text-xs font-semibold tracking-widest text-mint uppercase">Parceiros</p>
          <h1 className="mt-4 text-4xl leading-tight font-extrabold tracking-tight text-balance sm:text-5xl">
            Conheces restaurantes? <span className="text-mint">Indica-os e ganha.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80">
            Para comerciais de bebidas e café, gráficas e contabilistas da Margem Sul. Passas o contacto, nós tratamos do resto e
            tu recebes quando o restaurante fica cliente.
          </p>
        </div>
      </header>

      <main className="mx-auto grid max-w-3xl gap-14 px-4 py-12 sm:px-6">
        <section className="grid gap-4">
          <p className="text-xs font-bold tracking-widest text-ink-soft uppercase">O que é a MESVIO</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-balance">Ementa, pedidos e pagamentos pelo QR da mesa</h2>
          <p className="text-ink-soft">
            O cliente aponta o telemóvel ao QR, vê a ementa, pede e paga. O talão sai na cozinha e no bar. Feito em Almada, com apoio
            em português.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="grid content-start gap-1 rounded-2xl border border-line bg-card p-4">
                <strong>{f.title}</strong>
                <span className="text-sm text-ink-soft">{f.text}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="grid gap-4">
          <p className="text-xs font-bold tracking-widest text-ink-soft uppercase">Quanto ganhas</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-balance">Uma mensalidade do plano, por cada restaurante que fecha</h2>
          <div className="overflow-x-auto">
            <table className="w-full overflow-hidden rounded-2xl border border-line bg-card text-left tabular-nums">
              <thead>
                <tr className="border-b border-line text-xs tracking-wider text-ink-soft uppercase">
                  <th className="px-4 py-3 font-bold">Plano do restaurante</th>
                  <th className="px-4 py-3 font-bold">Mensalidade</th>
                  <th className="px-4 py-3 text-right font-bold">Tu recebes</th>
                </tr>
              </thead>
              <tbody>
                {PLANS.map((p) => (
                  <tr key={p} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      {PLAN_LABEL[p]}
                      <span className="block text-sm text-ink-soft">{PLAN_HINT[p]}</span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{euros(PLAN_MONTHLY_CENTS[p])}/mês</td>
                    <td className="px-4 py-3 text-right font-extrabold whitespace-nowrap">{euros(PLAN_MONTHLY_CENTS[p])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl bg-brand-soft px-5 py-4 text-brand">
            <span>Exemplo: 5 bares de praia indicados por ti que fecham</span>
            <b className="text-2xl font-extrabold tabular-nums">{euros(example)}</b>
          </div>
          <ul className="grid list-disc gap-1 pl-5 text-sm text-ink-soft">
            <li>Pagamos depois de o restaurante pagar a 2.ª mensalidade.</li>
            <li>Conta quem indicou primeiro. Avisamos-te logo se o restaurante já estava a falar connosco.</li>
            <li>Não tens de vender nada: basta apresentar e passar o contacto.</li>
          </ul>
        </section>

        <section className="grid gap-4">
          <p className="text-xs font-bold tracking-widest text-ink-soft uppercase">Que restaurantes indicar</p>
          <h2 className="text-2xl font-extrabold tracking-tight text-balance">Os que têm movimento e pouca gente para servir</h2>
          <ul className="flex flex-wrap gap-2">
            {WHO.map((w) => (
              <li key={w} className="rounded-full border border-line bg-card px-3 py-1.5 text-sm">
                {w}
              </li>
            ))}
          </ul>
        </section>

        <section className="grid gap-4">
          <p className="text-xs font-bold tracking-widest text-ink-soft uppercase">Como indicas</p>
          <h2 className="text-2xl font-extrabold tracking-tight">Três passos</h2>
          <ol className="grid gap-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[2.25rem_1fr] items-start gap-4">
                <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-brand font-extrabold text-mint">
                  {i + 1}
                </span>
                <div className="grid min-w-0 gap-0.5 pt-1">
                  <strong>{s.title}</strong>
                  <span className="text-sm text-ink-soft">{s.text}</span>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="contacto" className="on-dark grid gap-4 rounded-3xl bg-brand p-6 text-white">
          <h2 id="contacto" className="text-2xl font-extrabold tracking-tight">
            Fala com o Rodrigo
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <a href={WHATSAPP_HREF} className="grid gap-0.5 rounded-2xl bg-white/10 p-4 hover:bg-white/15">
              <span className="text-xs text-white/70">WhatsApp e telefone</span>
              <strong className="text-lg">{PHONE}</strong>
            </a>
            <a href={`mailto:${LEGAL.email}`} className="grid gap-0.5 rounded-2xl bg-white/10 p-4 hover:bg-white/15">
              <span className="text-xs text-white/70">Email</span>
              <strong className="text-lg break-words">{LEGAL.email}</strong>
            </a>
          </div>
          <a href={WHATSAPP_HREF} className="inline-flex min-h-12 items-center justify-center rounded-full bg-mint px-6 font-semibold text-brand hover:bg-white">
            Indicar um restaurante pelo WhatsApp
          </a>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-3xl flex-wrap justify-between gap-4 px-4 py-8 text-sm text-ink-soft sm:px-6">
          <Logo className="h-5 w-auto" />
          <nav aria-label="Rodapé" className="flex gap-5">
            <Link href="/" className="hover:text-ink">
              Site
            </Link>
            <Link href="/privacidade" className="hover:text-ink">
              Privacidade
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

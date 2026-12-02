import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
// HSTS e "upgrade-insecure-requests" só com o domínio público em https: em testes locais (http no
// IP da rede, teste de carga em localhost) partiam o site.
const httpsSite = (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://");

/**
 * Content-Security-Policy: o browser só executa e liga ao próprio site (e à Stripe, para o
 * formulário de pagamento). Imagens podem vir de
 * qualquer endereço https (fotografias do POS, logótipos dos restaurantes). Sem iframes de
 * terceiros a embeber o site (clickjacking), sem <object>, sem formulários para fora.
 * 'unsafe-inline' nos scripts é exigido pelo Next sem nonces; passar a nonces obriga a render
 * dinâmico de todas as páginas (fica como melhoria: docs/15).
 */
// Stripe (formulário de pagamento): script, iframes do Payment Element / 3-D Secure e a API.
const STRIPE = { script: "https://js.stripe.com https://*.js.stripe.com", frame: "https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com", connect: "https://api.stripe.com" };

// OpenStreetMap ("Encontrar restaurantes" na Central): o browser pergunta ao mapa diretamente.
const OVERPASS = "https://overpass-api.de https://maps.mail.ru https://overpass.kumi.systems";

const csp = (frameAncestors: string) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${STRIPE.script}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  `connect-src 'self' ${STRIPE.connect} ${OVERPASS}${isDev ? " ws: wss:" : ""}`,
  `frame-src 'self' ${STRIPE.frame}`,
  `frame-ancestors ${frameAncestors}`,
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(httpsSite ? ["upgrade-insecure-requests"] : []),
].join("; ");

// Por omissão nenhuma página pode ser embebida (clickjacking). Exceção: o talão do painel, que o
// próprio painel abre num iframe escondido para imprimir ("Talão" e impressão automática).
// Só o tablet de picar ponto (/ponto/…) e o painel (registar caras) podem usar a câmara.
const securityHeaders = (embeddableBySelf = false, camera = false) => [
  { key: "Content-Security-Policy", value: csp(embeddableBySelf ? "'self'" : "'none'") },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: embeddableBySelf ? "SAMEORIGIN" : "DENY" },
  { key: "Permissions-Policy", value: `camera=${camera ? "(self)" : "()"}, microphone=(), geolocation=(), payment=(self)` },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // 2 anos; sem "preload" por agora (difícil de desfazer se o domínio mudar).
  ...(httpsSite && !isDev ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // PGlite carrega ficheiros .wasm/.data a partir do pacote: não o empacotar.
  serverExternalPackages: ["@electric-sql/pglite"],
  async headers() {
    return [
      { source: "/((?!painel(?:/|$)|ponto/).*)", headers: securityHeaders() },
      // Painel: câmara para registar a cara dos funcionários no picar ponto (o talão a seguir sobrepõe-se).
      { source: "/painel", headers: securityHeaders(false, true) },
      { source: "/painel/:path*", headers: securityHeaders(false, true) },
      { source: "/painel/talao/:path*", headers: securityHeaders(true) },
      { source: "/ponto/:path*", headers: securityHeaders(false, true) },
    ];
  },
};

export default nextConfig;

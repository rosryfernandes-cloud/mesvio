/**
 * Mensagens para enviar a um restaurante o link da pré-visualização da ementa dele: email (HTML,
 * para colar no Gmail com as imagens) e texto curto para WhatsApp ou Instagram. A pessoa da MESVIO
 * cola e envia ela própria, do seu email ou telemóvel.
 */
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function outreachSubject(restaurant: string): string {
  return `${restaurant}: a sua ementa digital em 5 línguas (já feita)`;
}

export function outreachShortText({ restaurant, url, sender }: { restaurant: string; url: string; sender: string }): string {
  return `Olá! Sou o ${sender}, da MESVIO. Peguei na ementa do restaurante ${restaurant} e fiz uma versão digital por QR Code, em 5 línguas e com alergénios. Veja no telemóvel: ${url}\nSe gostar, ativamos em poucos minutos. Posso passar aí 10 minutos esta semana?`;
}

export function outreachEmail({ restaurant, url, sender, baseUrl }: { restaurant: string; url: string; sender: string; baseUrl: string }): { subject: string; html: string; text: string } {
  const r = escapeHtml(restaurant);
  const s = escapeHtml(sender);
  const link = escapeHtml(url);
  const img = (file: string, alt: string) =>
    `<img src="${escapeHtml(baseUrl.replace(/\/+$/, ""))}/email/${file}" width="560" alt="${escapeHtml(alt)}" style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:16px">`;
  const bullet = (icon: string, title: string, body: string) =>
    `<tr><td style="padding:6px 10px 6px 0;font-size:20px;vertical-align:top">${icon}</td><td style="padding:6px 0;font-size:15px;line-height:1.5"><strong>${title}</strong> ${body}</td></tr>`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#10211D;max-width:560px">
<p style="font-size:15px;line-height:1.6;margin:0 0 14px">Olá,</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 14px">Sou o ${s}, da MESVIO. Peguei na ementa do restaurante <strong>${r}</strong> e transformei-a numa ementa digital por QR Code. Pode vê-la aqui, no telemóvel:</p>
<p style="margin:0 0 22px"><a href="${link}" style="display:inline-block;background:#062D25;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:999px;font-size:15px">Ver a ementa no telemóvel</a></p>
${img("linguas.png", "A ementa em português, inglês, espanhol, francês e alemão")}
<p style="font-size:15px;line-height:1.6;margin:22px 0 8px">O que já está feito:</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px">
${bullet("🌍", "Em 5 línguas.", "Cada turista vê a ementa na língua do telemóvel.")}
${bullet("⚠️", "Alergénios.", "Os 14 alergénios sugeridos, para confirmar com a cozinha.")}
${bullet("🛒", "Pedidos pelo telemóvel.", "O cliente pede e chama o empregado; a cozinha recebe logo.")}
${bullet("📊", "Resumo da semana.", "O que vende, as horas de mais movimento e o que esgota.")}
</table>
${img("painel.png", "O painel: pedidos a chegar e resumo da semana")}
<p style="font-size:15px;line-height:1.6;margin:22px 0 14px">Mudar preços, fotos ou tirar um prato esgotado faz-se num minuto, no telemóvel. Se gostar, ativamos tudo em poucos minutos. Posso passar aí 10 minutos esta semana para lhe mostrar?</p>
<p style="font-size:15px;line-height:1.6;margin:0 0 22px">Obrigado,<br><strong>${s}</strong><br>MESVIO · <a href="https://mesvio.pt" style="color:#0f7a5c">mesvio.pt</a></p>
<p style="font-size:12px;line-height:1.5;color:#5b6b66;margin:0">Se não quiser receber mais mensagens nossas, responda &ldquo;não&rdquo; e não voltamos a escrever.</p>
</div>`;

  const text = `Olá,

Sou o ${sender}, da MESVIO. Peguei na ementa do restaurante ${restaurant} e transformei-a numa ementa digital por QR Code. Pode vê-la aqui, no telemóvel: ${url}

O que já está feito:
• Em 5 línguas: cada turista vê a ementa na língua do telemóvel.
• Alergénios: os 14 alergénios sugeridos, para confirmar com a cozinha.
• Pedidos pelo telemóvel: o cliente pede e chama o empregado; a cozinha recebe logo.
• Resumo da semana: o que vende, as horas de mais movimento e o que esgota.

Mudar preços, fotos ou tirar um prato esgotado faz-se num minuto, no telemóvel. Se gostar, ativamos tudo em poucos minutos. Posso passar aí 10 minutos esta semana para lhe mostrar?

Obrigado,
${sender}
MESVIO · mesvio.pt

Se não quiser receber mais mensagens nossas, responda "não" e não voltamos a escrever.`;

  return { subject: outreachSubject(restaurant), html, text };
}

/** Email de seguimento (um só, uns dias depois do primeiro, a quem não respondeu). Curto e sem imagens. */
export function outreachFollowUp({ restaurant, url, sender }: { restaurant: string; url: string; sender: string }): { subject: string; html: string; text: string } {
  const r = escapeHtml(restaurant);
  const link = escapeHtml(url);
  const s = escapeHtml(sender);
  const subject = `Re: ${outreachSubject(restaurant)}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#10211D;max-width:560px;font-size:15px;line-height:1.6">
<p style="margin:0 0 14px">Olá,</p>
<p style="margin:0 0 14px">Escrevo só para saber se chegou a ver a ementa digital do <strong>restaurante ${r}</strong> que preparámos: <a href="${link}" style="color:#0f7a5c;font-weight:bold">${link}</a></p>
<p style="margin:0 0 14px">Fica em português, inglês, espanhol, francês e alemão, e os clientes podem pedir pelo telemóvel. Se quiser, passo aí 10 minutos esta semana para lhe mostrar, sem compromisso.</p>
<p style="margin:0 0 22px">Obrigado,<br><strong>${s}</strong><br>MESVIO · <a href="https://mesvio.pt" style="color:#0f7a5c">mesvio.pt</a></p>
<p style="font-size:12px;color:#5b6b66;margin:0">Este é o último email que lhe envio sobre isto. Se não tiver interesse, não precisa de responder.</p>
</div>`;
  const text = `Olá,

Escrevo só para saber se chegou a ver a ementa digital do restaurante ${restaurant} que preparámos: ${url}

Fica em português, inglês, espanhol, francês e alemão, e os clientes podem pedir pelo telemóvel. Se quiser, passo aí 10 minutos esta semana para lhe mostrar, sem compromisso.

Obrigado,
${sender}
MESVIO · mesvio.pt

Este é o último email que lhe envio sobre isto. Se não tiver interesse, não precisa de responder.`;
  return { subject, html, text };
}

/**
 * Email de ano novo (dezembro de 2026), para voltar a escrever a quem recebeu a ementa em novembro e
 * não respondeu. Vai num link novo (os de novembro já expiraram). Curto e sem imagens. Não se envia a
 * quem já recebeu o seguimento, porque esse dizia que era o último email.
 */
export function outreachNewYear({ restaurant, url, sender }: { restaurant: string; url: string; sender: string }): { subject: string; html: string; text: string } {
  const r = escapeHtml(restaurant);
  const link = escapeHtml(url);
  const s = escapeHtml(sender);
  const subject = `${restaurant}: e se 2027 começasse de forma diferente?`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#10211D;max-width:560px;font-size:15px;line-height:1.6">
<p style="margin:0 0 14px">Olá, boa tarde!</p>
<p style="margin:0 0 14px">Há umas semanas enviei-lhe a ementa do restaurante <strong>${r}</strong> em versão digital. Com o ano novo à porta, deixo-a de novo, atualizada:</p>
<p style="margin:0 0 18px"><a href="${link}" style="display:inline-block;background:#062D25;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:999px;font-size:15px">Ver a ementa no telemóvel</a></p>
<p style="margin:0 0 14px">A ideia é simples: começar 2027 com os clientes a ver a ementa no telemóvel, em 5 línguas, a chamar o empregado e a pedir a conta com um toque. Menos espera para eles, menos correria para a equipa.</p>
<p style="margin:0 0 14px">Se fizer sentido, passo aí 15 minutos em janeiro para mostrar ao vivo, sem compromisso.</p>
<p style="margin:0 0 22px">Boas festas e bom trabalho,<br><strong>${s}</strong><br>MESVIO · <a href="https://mesvio.pt" style="color:#0f7a5c">mesvio.pt</a></p>
<p style="font-size:12px;color:#5b6b66;margin:0">Se não for o momento, responda só &ldquo;não&rdquo; e não volto a escrever.</p>
</div>`;
  const text = `Olá, boa tarde!

Há umas semanas enviei-lhe a ementa do restaurante ${restaurant} em versão digital. Com o ano novo à porta, deixo-a de novo, atualizada: ${url}

A ideia é simples: começar 2027 com os clientes a ver a ementa no telemóvel, em 5 línguas, a chamar o empregado e a pedir a conta com um toque. Menos espera para eles, menos correria para a equipa.

Se fizer sentido, passo aí 15 minutos em janeiro para mostrar ao vivo, sem compromisso.

Boas festas e bom trabalho,
${sender}
MESVIO · mesvio.pt

Se não for o momento, responda só "não" e não volto a escrever.`;
  return { subject, html, text };
}

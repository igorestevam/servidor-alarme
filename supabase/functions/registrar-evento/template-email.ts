// Template do e-mail de alerta do Olho de Sauron
// E-mails exigem tabelas e estilos inline para funcionar no Gmail/Outlook

import type { Evento, Sensor } from "./notificacoes.ts";

const FUSO = "America/Sao_Paulo";

function esc(texto: string) {
  return texto.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function capitalizar(texto: string) {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function linhaDetalhe(rotulo: string, valor: string) {
  return `
    <tr>
      <td style="padding:12px 0;border-bottom:1px solid #2a1d14;color:#a08a7a;font-size:13px;text-transform:uppercase;letter-spacing:1px;">${rotulo}</td>
      <td style="padding:12px 0;border-bottom:1px solid #2a1d14;color:#f5ece4;font-size:15px;font-weight:600;text-align:right;">${valor}</td>
    </tr>`;
}

export function montarEmail(
  evento: Evento,
  sensor: Sensor,
  intervaloSegundos: number,
  urlPainel?: string,
) {
  const momento = new Date(evento.created_at);
  const data = momento.toLocaleDateString("pt-BR", { timeZone: FUSO });
  const hora = momento.toLocaleTimeString("pt-BR", { timeZone: FUSO });
  const tipo = capitalizar(evento.tipo);
  const local = esc(sensor.local);

  const assunto = `👁 ${tipo} detectado em ${sensor.local} · ${hora}`;

  const botao = urlPainel
    ? `
      <tr>
        <td align="center" style="padding:8px 32px 32px;">
          <a href="${esc(urlPainel)}" style="display:inline-block;padding:14px 32px;border-radius:10px;background:#ff6a00;color:#140a03;font-size:15px;font-weight:700;text-decoration:none;">Abrir painel</a>
        </td>
      </tr>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="dark">
  <title>${esc(assunto)}</title>
</head>
<body style="margin:0;padding:0;background:#0a0705;font-family:Segoe UI,Helvetica,Arial,sans-serif;">
  <!-- Texto de previa mostrado na caixa de entrada -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    ${tipo} em ${local} às ${hora}. O Olho que tudo vê.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0a0705;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#140d09;border:1px solid #3a2416;border-radius:16px;overflow:hidden;">

          <!-- Cabecalho -->
          <tr>
            <td align="center" style="padding:36px 32px 28px;background:#1c0f06;background-image:radial-gradient(circle at 50% 0%,#5a2300 0%,#1c0f06 70%);">
              <table role="presentation" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center" width="76" height="76" style="width:76px;height:76px;border-radius:50%;background:#2a1405;border:2px solid #ff6a00;font-size:38px;line-height:76px;">👁</td>
                </tr>
              </table>
              <p style="margin:18px 0 0;color:#ff8a2a;font-size:22px;font-weight:800;letter-spacing:6px;">OLHO DE SAURON</p>
              <p style="margin:6px 0 0;color:#a08a7a;font-size:13px;font-style:italic;">O Olho que tudo vê</p>
            </td>
          </tr>

          <!-- Alerta -->
          <tr>
            <td style="padding:32px 32px 8px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#2a0f08;border-left:4px solid #ef4444;border-radius:10px;">
                <tr>
                  <td style="padding:18px 20px;">
                    <p style="margin:0;color:#ef4444;font-size:12px;font-weight:700;letter-spacing:2px;">● ALARME DISPARADO</p>
                    <p style="margin:8px 0 0;color:#f5ece4;font-size:24px;font-weight:800;">${tipo} em ${local}</p>
                    <p style="margin:6px 0 0;color:#c9b6a8;font-size:14px;">Detectado às <strong style="color:#f5ece4;">${hora}</strong> de ${data}.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Detalhes -->
          <tr>
            <td style="padding:16px 32px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                ${linhaDetalhe("Local", local)}
                ${linhaDetalhe("Sensor", esc(sensor.nome))}
                ${linhaDetalhe("Evento", esc(tipo))}
                ${linhaDetalhe("Data", data)}
                ${linhaDetalhe("Hora", hora)}
              </table>
            </td>
          </tr>
          ${botao}

          <!-- Rodape -->
          <tr>
            <td style="padding:20px 32px 28px;border-top:1px solid #2a1d14;">
              <p style="margin:0;color:#7a6658;font-size:12px;line-height:1.6;text-align:center;">
                Você recebeu este aviso porque o sistema está <strong style="color:#a08a7a;">armado</strong>.<br>
                Novos avisos são enviados no máximo a cada ${intervaloSegundos} segundos.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  // Versao em texto puro, para leitores de e-mail sem HTML
  const texto =
    `OLHO DE SAURON - ALARME DISPARADO\n\n` +
    `${tipo} em ${sensor.local}\n\n` +
    `Local: ${sensor.local}\n` +
    `Sensor: ${sensor.nome}\n` +
    `Data: ${data}\n` +
    `Hora: ${hora}\n` +
    (urlPainel ? `\nPainel: ${urlPainel}\n` : "") +
    `\nNovos avisos são enviados no máximo a cada ${intervaloSegundos} segundos.`;

  return { assunto, html, texto };
}

// Envia e-mail quando o alarme esta armado (no maximo 1 por minuto)

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { montarEmail } from "./template-email.ts";

const INTERVALO_MINIMO_SEGUNDOS = 60;

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
// Sem dominio proprio, o Resend exige este remetente
const EMAIL_REMETENTE = Deno.env.get("EMAIL_REMETENTE") ?? "Olho de Sauron <onboarding@resend.dev>";
// Link do site (opcional); se definido, o e-mail mostra o botao "Abrir painel"
const URL_PAINEL = Deno.env.get("URL_PAINEL");
// Logo do e-mail: PNG publicado junto com o site na Vercel
const URL_LOGO = Deno.env.get("URL_LOGO") ?? "https://servidor-alarme.vercel.app/logo-email.png";

export type Evento = {
  id: number;
  sensor_codigo: string;
  tipo: string;
  created_at: string;
};

export type Sensor = {
  codigo: string;
  nome: string;
  local: string;
};

export async function aoRegistrarEvento(
  supabase: SupabaseClient,
  evento: Evento,
  sensor: Sensor,
): Promise<void> {
  // So atualiza (e envia) se estiver armado e o ultimo e-mail tiver mais de 60 s
  const limite = new Date(Date.now() - INTERVALO_MINIMO_SEGUNDOS * 1000).toISOString();

  const { data: config, error } = await supabase
    .from("configuracao")
    .update({ ultimo_email_em: new Date().toISOString() })
    .eq("id", 1)
    .eq("armado", true)
    .or(`ultimo_email_em.is.null,ultimo_email_em.lt."${limite}"`)
    .select("email_destino")
    .maybeSingle();

  if (error) throw error;
  if (!config) return; // desarmado ou e-mail enviado ha pouco tempo

  await enviarEmail(config.email_destino, evento, sensor);
}

async function enviarEmail(destino: string, evento: Evento, sensor: Sensor) {
  if (!RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY nao configurada");
  }

  const email = montarEmail(evento, sensor, INTERVALO_MINIMO_SEGUNDOS, URL_LOGO, URL_PAINEL);

  const resposta = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: EMAIL_REMETENTE,
      to: [destino],
      subject: email.assunto,
      html: email.html,
      text: email.texto,
    }),
  });

  if (!resposta.ok) {
    throw new Error(`Resend respondeu ${resposta.status}: ${await resposta.text()}`);
  }
}

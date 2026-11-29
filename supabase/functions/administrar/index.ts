// Acoes administrativas do painel, protegidas pela senha do alarme (ADMIN_KEY)
//   { "acao": "adicionar-sensor", "local": "Sala", "codigo": "sala" }  (codigo opcional)
//   { "acao": "editar-sensor", "codigo": "sala", "local": "Sala", "nome": "...", "ativo": true }

import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
const ADMIN_KEY = Deno.env.get("ADMIN_KEY");

// Necessario para o navegador poder chamar a API
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Admin-Key",
};

const REGEX_CODIGO = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function responder(status: number, corpo: Record<string, unknown>) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// "Sala de Estar" -> "sala-de-estar"
function gerarCodigo(texto: string) {
  return texto
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function adicionarSensor(local: unknown, codigoInformado: unknown) {
  if (typeof local !== "string" || local.trim() === "" || local.trim().length > 60) {
    return responder(400, { ok: false, mensagem: "Informe o local (ate 60 caracteres)" });
  }
  const nomeLocal = local.trim();
  const codigo = typeof codigoInformado === "string" && codigoInformado.trim() !== ""
    ? codigoInformado.trim()
    : gerarCodigo(nomeLocal);

  if (codigo.length < 2 || codigo.length > 40 || !REGEX_CODIGO.test(codigo)) {
    return responder(400, {
      ok: false,
      mensagem: "Codigo invalido: use letras minusculas, numeros e hifens (ex.: sala-1)",
    });
  }

  const { data, error } = await supabase
    .from("sensores")
    .insert({ codigo, nome: `Sensor ${nomeLocal}`, local: nomeLocal })
    .select("codigo, nome, local")
    .single();

  if (error) {
    // 23505 = violacao de UNIQUE (codigo ja existe)
    if (error.code === "23505") {
      return responder(409, { ok: false, mensagem: `Ja existe um sensor com o codigo "${codigo}"` });
    }
    throw error;
  }
  return responder(201, { ok: true, mensagem: `Sensor ${nomeLocal} adicionado`, sensor: data });
}

// O codigo nao muda: os eventos antigos apontam para ele e ele esta gravado na ESP32
async function editarSensor(codigo: unknown, local: unknown, nome: unknown, ativo: unknown) {
  if (typeof codigo !== "string" || codigo === "") {
    return responder(400, { ok: false, mensagem: "Informe o codigo do sensor" });
  }
  if (typeof local !== "string" || local.trim() === "" || local.trim().length > 60) {
    return responder(400, { ok: false, mensagem: "Informe o local (ate 60 caracteres)" });
  }
  if (nome !== undefined && (typeof nome !== "string" || nome.trim().length > 80)) {
    return responder(400, { ok: false, mensagem: "Nome invalido (ate 80 caracteres)" });
  }
  if (typeof ativo !== "boolean") {
    return responder(400, { ok: false, mensagem: "Campo 'ativo' deve ser true ou false" });
  }

  const nomeLocal = local.trim();
  const nomeSensor = typeof nome === "string" && nome.trim() !== "" ? nome.trim() : `Sensor ${nomeLocal}`;

  const { data, error } = await supabase
    .from("sensores")
    .update({ local: nomeLocal, nome: nomeSensor, ativo })
    .eq("codigo", codigo)
    .select("codigo, nome, local, ativo")
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    return responder(404, { ok: false, mensagem: "Sensor nao encontrado" });
  }
  return responder(200, { ok: true, mensagem: `Sensor ${nomeLocal} atualizado`, sensor: data });
}

Deno.serve(async (req) => {
  // Pre-requisicao que o navegador faz antes do POST
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (req.method !== "POST") {
    return responder(405, { ok: false, mensagem: "Use o metodo POST" });
  }

  if (!ADMIN_KEY) {
    console.error("ADMIN_KEY nao configurada no servidor");
    return responder(500, { ok: false, mensagem: "Servidor sem senha configurada" });
  }
  if (req.headers.get("X-Admin-Key") !== ADMIN_KEY) {
    return responder(401, { ok: false, mensagem: "Senha incorreta" });
  }

  let corpo: {
    acao?: unknown;
    local?: unknown;
    codigo?: unknown;
    nome?: unknown;
    ativo?: unknown;
  };
  try {
    corpo = await req.json();
  } catch {
    return responder(400, { ok: false, mensagem: "JSON invalido" });
  }

  try {
    switch (corpo.acao) {
      case "adicionar-sensor":
        return await adicionarSensor(corpo.local, corpo.codigo);
      case "editar-sensor":
        return await editarSensor(corpo.codigo, corpo.local, corpo.nome, corpo.ativo);
      default:
        return responder(400, { ok: false, mensagem: "Acao desconhecida" });
    }
  } catch (erro) {
    console.error(erro);
    return responder(500, { ok: false, mensagem: "Erro no servidor" });
  }
});

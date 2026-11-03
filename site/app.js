const INTERVALO_MS = 3000;
const LIMITE_EVENTOS = 50;
// Por quanto tempo um sensor aparece como "detectando" apos um movimento
const JANELA_DETECCAO_MS = 30000;
// Tempo sem atualizar com sucesso ate mostrar "Sem conexao"
const LIMITE_OFFLINE_MS = 20000;
const INICIO = Date.now();
const URL_ALTERNAR = CONFIG.SUPABASE_URL + "/functions/v1/alternar-alarme";
const FUSO = "America/Sao_Paulo";

const cliente = supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);

const $ = (id) => document.getElementById(id);

const estado = {
  sensores: [],
  eventos: [],     // ultimos 50, com dados do sensor
  eventos24h: [],  // so horarios, para o grafico
  armado: null,
  ultimoIdVisto: null,
  ultimaAtualizacao: null,
};

// ---------- Formatacao ----------

function esc(texto) {
  return String(texto).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function formatarHora(ts) {
  return new Date(ts).toLocaleTimeString("pt-BR", { timeZone: FUSO });
}

function formatarData(ts) {
  return new Date(ts).toLocaleDateString("pt-BR", { timeZone: FUSO });
}

function relativo(ts) {
  const s = Math.max(0, Math.round((Date.now() - new Date(ts)) / 1000));
  if (s < 5) return "agora";
  if (s < 60) return `há ${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

function formatarTipo(tipo) {
  return tipo.charAt(0).toUpperCase() + tipo.slice(1);
}

// ---------- Busca de dados ----------

async function carregarSensores() {
  const { data, error } = await cliente
    .from("sensores")
    .select("codigo, nome, local, ativo")
    .order("nome");
  if (error) throw error;
  estado.sensores = data;
}

async function carregarEventos() {
  // "sensores(nome, local)" faz o JOIN com a tabela de sensores
  const { data, error } = await cliente
    .from("eventos")
    .select("id, tipo, created_at, sensor_codigo, sensores(nome, local)")
    .order("created_at", { ascending: false })
    .limit(LIMITE_EVENTOS);
  if (error) throw error;
  return data;
}

async function carregarEventos24h() {
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await cliente
    .from("eventos")
    .select("created_at")
    .gte("created_at", desde)
    .limit(1000);
  if (error) throw error;
  return data;
}

async function carregarAlarme() {
  const { data, error } = await cliente
    .from("configuracao")
    .select("armado")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return data ? data.armado : null;
}

let atualizando = false;

async function atualizar() {
  if (atualizando) return; // evita requisicoes sobrepostas se a rede estiver lenta
  atualizando = true;
  try {
    if (estado.sensores.length === 0) await carregarSensores();
    const [eventos, eventos24h, armado] = await Promise.all([
      carregarEventos(),
      carregarEventos24h(),
      carregarAlarme(),
    ]);

    const novos = detectarNovos(eventos);
    estado.eventos = eventos;
    estado.eventos24h = eventos24h;
    estado.ultimaAtualizacao = Date.now();

    mostrarAlarme(armado);
    mostrarEventos(novos);
    mostrarGrafico();
    mostrarSensores();
    mostrarIndicadores();
    novos.forEach(avisarMovimento);
  } catch (erro) {
    console.error(erro);
  } finally {
    atualizando = false;
    mostrarConexao();
  }
}

// Ids que chegaram desde a ultima atualizacao (vazio na primeira carga)
function detectarNovos(eventos) {
  const maiorId = eventos.length ? eventos[0].id : 0;
  if (estado.ultimoIdVisto === null) {
    estado.ultimoIdVisto = maiorId;
    return [];
  }
  const novos = eventos.filter((e) => e.id > estado.ultimoIdVisto);
  estado.ultimoIdVisto = Math.max(estado.ultimoIdVisto, maiorId);
  return novos;
}

// ---------- Desenho da tela ----------

function mostrarConexao() {
  const referencia = estado.ultimaAtualizacao ?? INICIO;
  const offline = Date.now() - referencia > LIMITE_OFFLINE_MS;
  const conectando = !offline && !estado.ultimaAtualizacao;
  const el = $("conexao");
  el.classList.toggle("online", !offline && !conectando);
  el.classList.toggle("offline", offline);
  $("conexao-texto").textContent = offline ? "Sem conexão" : conectando ? "Conectando..." : "Online";
}

function mostrarAlarme(armado) {
  if (armado === null) return;
  estado.armado = armado;
  document.body.classList.toggle("armado", armado);
  $("cartao-alarme").classList.remove("carregando");
  $("status-alarme").textContent = armado ? "ARMADO" : "DESARMADO";
  $("descricao-alarme").textContent = armado
    ? "O Olho está vigiando: qualquer movimento gera um e-mail de aviso (no máximo 1 por minuto)."
    : "O Olho está descansando: os movimentos são registrados no log, sem enviar e-mail.";
  // Simbolo dentro do escudo: exclamacao quando armado, check quando desarmado
  $("escudo-simbolo").setAttribute("d", armado ? "M12 8v4M12 16h.01" : "M9 12l2 2 4-4");
  const botao = $("botao-alarme");
  botao.textContent = armado ? "Desarmar sistema" : "Armar sistema";
  botao.disabled = false;
}

function ultimoEventoDoSensor(codigo) {
  return estado.eventos.find((e) => e.sensor_codigo === codigo);
}

function sensorDetectando(codigo) {
  const ev = ultimoEventoDoSensor(codigo);
  return ev && Date.now() - new Date(ev.created_at) < JANELA_DETECCAO_MS;
}

const ICONE_SENSOR =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M5 12.5a7 7 0 0 1 14 0"/><path d="M8.5 12.5a3.5 3.5 0 0 1 7 0"/><circle cx="12" cy="13" r="1"/><path d="M12 17v4"/></svg>';

function mostrarSensores() {
  const html = estado.sensores.map((s) => {
    const ev = ultimoEventoDoSensor(s.codigo);
    const detectando = s.ativo && sensorDetectando(s.codigo);
    const classe = !s.ativo ? "inativo" : detectando ? "detectando" : "";
    const selo = !s.ativo
      ? '<span class="selo desativado">Desativado</span>'
      : detectando
        ? '<span class="selo">Movimento</span>'
        : '<span class="selo monitorando">Monitorando</span>';
    const detalhe = ev
      ? `Último movimento <span data-ts="${esc(ev.created_at)}">${relativo(ev.created_at)}</span>`
      : "Nenhum movimento recente";
    return `
      <div class="cartao sensor ${classe}">
        <div class="sensor-icone">${ICONE_SENSOR}</div>
        <div class="sensor-info">
          <div class="sensor-topo">
            <p class="sensor-nome">${esc(s.local)}</p>
            ${selo}
          </div>
          <p class="sensor-detalhe">${detalhe}</p>
        </div>
      </div>`;
  }).join("");
  $("lista-sensores").innerHTML = html || '<p class="eventos-vazio">Nenhum sensor cadastrado</p>';
}

function mostrarIndicadores() {
  const total = estado.eventos24h.length;
  $("ind-eventos").textContent = total >= 1000 ? "1000+" : total;

  const ultimo = estado.eventos[0];
  if (ultimo) {
    $("ind-ultimo").innerHTML = `<span data-ts="${esc(ultimo.created_at)}">${relativo(ultimo.created_at)}</span>`;
    $("ind-ultimo-local").textContent =
      `${ultimo.sensores ? ultimo.sensores.local : "?"} · ${formatarHora(ultimo.created_at)}`;
  } else {
    $("ind-ultimo").textContent = "--";
    $("ind-ultimo-local").textContent = "Nenhum evento ainda";
  }

  const ativos = estado.sensores.filter((s) => s.ativo).length;
  $("ind-sensores").textContent = `${ativos} / ${estado.sensores.length}`;
}

function mostrarEventos(novos) {
  const lista = $("lista-eventos");
  if (estado.eventos.length === 0) {
    lista.innerHTML = '<li class="eventos-vazio">Nenhum evento registrado</li>';
    return;
  }
  const idsNovos = new Set(novos.map((e) => e.id));
  lista.innerHTML = estado.eventos.map((e) => `
    <li class="evento ${idsNovos.has(e.id) ? "novo" : ""}">
      <span class="evento-ponto"></span>
      <div>
        <span class="evento-local">${esc(e.sensores ? e.sensores.local : "?")}</span>
        <span class="evento-tipo">${esc(formatarTipo(e.tipo))}</span>
      </div>
      <div class="evento-tempo">
        ${formatarHora(e.created_at)}
        <small><span data-ts="${esc(e.created_at)}">${relativo(e.created_at)}</span> · ${formatarData(e.created_at)}</small>
      </div>
    </li>`).join("");
}

// Grafico de barras: uma barra por hora, da mais antiga (esquerda) ate a atual
function mostrarGrafico() {
  const HORA = 3600 * 1000;
  const agora = Date.now();
  const inicioHoraAtual = Math.floor(agora / HORA) * HORA;
  const contagem = new Array(24).fill(0);

  for (const e of estado.eventos24h) {
    const i = 23 - Math.floor((inicioHoraAtual - Math.floor(new Date(e.created_at) / HORA) * HORA) / HORA);
    if (i >= 0 && i < 24) contagem[i]++;
  }

  const maximo = Math.max(1, ...contagem);
  const horaDe = (i) => new Date(inicioHoraAtual - (23 - i) * HORA);
  const rotuloHora = (d) =>
    d.toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit" }).replace(/\D/g, "") + "h";

  $("grafico-barras").innerHTML = contagem.map((n, i) => `
    <div class="barra ${n === 0 ? "vazia" : ""}" data-i="${i}" data-n="${n}">
      <div class="barra-preenchimento" style="height:${(n / maximo) * 100}%"></div>
    </div>`).join("");

  // Rotulos do eixo a cada 6 horas
  $("grafico-eixo").innerHTML = [0, 6, 12, 18, 23].map((i) =>
    `<span style="left:${((i + 0.5) / 24) * 100}%">${i === 23 ? "agora" : rotuloHora(horaDe(i))}</span>`
  ).join("");

  estado.rotuloBarra = (i) => {
    const d = horaDe(i);
    return `${rotuloHora(d)}–${rotuloHora(new Date(+d + HORA))}`;
  };
}

// Dica ao passar o mouse sobre uma barra
$("grafico-barras").addEventListener("mousemove", (ev) => {
  const barra = ev.target.closest(".barra");
  const dica = $("grafico-dica");
  if (!barra) { dica.hidden = true; return; }
  const n = Number(barra.dataset.n);
  dica.innerHTML = `${estado.rotuloBarra(Number(barra.dataset.i))} · <strong>${n}</strong> ${n === 1 ? "evento" : "eventos"}`;
  const caixa = $("grafico-barras").getBoundingClientRect();
  const b = barra.getBoundingClientRect();
  dica.style.left = `${Math.min(Math.max(b.left - caixa.left + b.width / 2, 70), caixa.width - 70)}px`;
  dica.hidden = false;
});
$("grafico-barras").addEventListener("mouseleave", () => { $("grafico-dica").hidden = true; });

// Atualiza a cada segundo os textos "ha X s", o relogio e os sensores "detectando"
function tique() {
  $("relogio").textContent = new Date().toLocaleTimeString("pt-BR", { timeZone: FUSO });
  document.querySelectorAll("[data-ts]").forEach((el) => {
    el.textContent = relativo(el.dataset.ts);
  });
  mostrarConexao();
  if (estado.ultimaAtualizacao) mostrarSensores();
}

// ---------- Avisos ----------

function aviso(texto, tipo = "") {
  const el = document.createElement("div");
  el.className = `aviso ${tipo}`;
  el.textContent = texto;
  $("avisos").appendChild(el);
  setTimeout(() => {
    el.classList.add("saindo");
    setTimeout(() => el.remove(), 300);
  }, 4000);
}

function avisarMovimento(e) {
  const local = e.sensores ? e.sensores.local : e.sensor_codigo;
  aviso(`Movimento detectado em ${local}`, estado.armado ? "perigo" : "movimento");
}

// ---------- Armar / desarmar ----------

function abrirModal() {
  $("modal-titulo").textContent = estado.armado ? "Desarmar sistema" : "Armar sistema";
  $("modal-erro").textContent = "";
  $("modal-senha").value = "";
  $("modal").hidden = false;
  $("modal-senha").focus();
}

function fecharModal() {
  $("modal").hidden = true;
}

async function confirmarModal(ev) {
  ev.preventDefault();
  const senha = $("modal-senha").value;
  const confirmar = $("modal-confirmar");
  confirmar.disabled = true;
  confirmar.textContent = "Enviando...";

  try {
    const resposta = await fetch(URL_ALTERNAR, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Key": senha },
      body: JSON.stringify({ armado: !estado.armado }),
    });
    const json = await resposta.json();
    if (!resposta.ok) {
      $("modal-erro").textContent = json.mensagem || "Erro ao alterar o alarme";
      const caixa = $("modal-form");
      caixa.classList.remove("tremer");
      void caixa.offsetWidth; // reinicia a animacao
      caixa.classList.add("tremer");
      $("modal-senha").select();
      return;
    }
    fecharModal();
    aviso(json.mensagem, json.armado ? "perigo" : "sucesso");
    mostrarAlarme(json.armado);
  } catch (erro) {
    console.error(erro);
    $("modal-erro").textContent = "Não foi possível falar com o servidor";
  } finally {
    confirmar.disabled = false;
    confirmar.textContent = "Confirmar";
  }
}

$("botao-alarme").addEventListener("click", abrirModal);
$("modal-cancelar").addEventListener("click", fecharModal);
$("modal-form").addEventListener("submit", confirmarModal);
$("modal").addEventListener("click", (ev) => { if (ev.target.id === "modal") fecharModal(); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape") fecharModal(); });

// ---------- Inicio ----------

atualizar();
setInterval(atualizar, INTERVALO_MS);
tique();
setInterval(tique, 1000);

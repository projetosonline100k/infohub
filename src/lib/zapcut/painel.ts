// Regras do modo adm do ZapCut, sem tela nem banco (testadas em tests/zapcutPainel.test.mjs).

export type Andamento = {
  estado: string; etapa: string | null; progresso: number | null; versao: number;
  iniciado_em: string | null; atualizado_em: string;
};
export type Evento = { id: number; video_id: string | null; tipo: "info" | "ok" | "erro" | "ajuste"; texto: string; detalhe: string | null; etapa: string | null; criado_em: string };
export type Grupo = "bug" | "ajuste" | "andamento" | "esperando" | "entregue";

const MINUTO = 60000;
// a transcrição de um vídeo de 5 minutos pode ficar um bom tempo sem dar notícia
export const TRAVA_EDITANDO = 20 * MINUTO;
export const TRAVA_FILA = 30 * MINUTO;

export const rodando = (estado: string) => ["na_fila", "editando", "enviando"].includes(estado);

/** Por que está parado ("" = não está). `editando` = há algum vídeo sendo editado agora (a fila espera a vez). */
export function travado(v: Andamento, agora: number, semServico: boolean, editando = false): string {
  if (!rodando(v.estado)) return "";
  if (semServico) return "o serviço no servidor está sem sinal";
  const parado = agora - new Date(v.atualizado_em).getTime();
  if (v.estado !== "na_fila" && parado > TRAVA_EDITANDO) return `sem andamento há ${Math.round(parado / MINUTO)} min`;
  if (v.estado === "na_fila" && !editando && parado > TRAVA_FILA) return `na fila há ${Math.round(parado / MINUTO)} min e nada sendo editado`;
  return "";
}

/** Em qual coluna da visão geral o vídeo aparece (uma só: o problema vem primeiro, depois o ajuste). */
export function grupoDe(v: Andamento, agora: number, semServico: boolean, editando = false): Grupo {
  if (v.estado === "erro" || travado(v, agora, semServico, editando)) return "bug";
  if (v.estado === "pronto") return "entregue";
  if (v.versao > 1) return "ajuste";
  return rodando(v.estado) ? "andamento" : "esperando";
}

export function textoDoMomento(v: Pick<Andamento, "estado" | "etapa" | "progresso">): string {
  if (v.estado === "editando") {
    if (v.etapa === "renderizando") return `Montando o vídeo${v.progresso ? ` (${v.progresso}%)` : ""}`;
    return v.etapa === "editando" ? "Decidindo os cortes" : "Analisando a fala";
  }
  return {
    na_fila: "Na fila", enviando: "Enviando", pronto: "Entregue", erro: "Deu erro", cancelado: "Cancelado", expirado: "Expirou",
    repetido: "Repetido", aguardando_estilo: "Esperando escolher o formato", aguardando_claude: "Esperando conectar o Claude",
  }[v.estado] ?? v.estado;
}

export const ETAPAS = [["recebido", "Recebido"], ["analisando", "Analisando"], ["editando", "Editando"], ["renderizando", "Renderizando"], ["enviando", "Enviando"]] as const;
export type Passo = { chave: string; nome: string; situacao: "feito" | "agora" | "erro" | "falta"; quando: string | null };

/** Os cinco passos da rodada atual de um vídeo (uma rodada começa quando ele chega ou quando é pedido um ajuste). */
export function passos(v: Pick<Andamento, "estado" | "etapa">, eventos: Evento[], video: string): Passo[] {
  const dele = eventos.filter((e) => e.video_id === video).sort((a, b) => a.id - b.id);
  const inicio = dele.map((e) => e.etapa).lastIndexOf("recebido");
  const rodada = dele.slice(Math.max(inicio, 0));
  // se o serviço recomeçou a edição, vale a última passagem por cada etapa
  const quando = (chave: string) => [...rodada].reverse().find((e) => e.etapa === chave)?.criado_em ?? null;
  const chaves: string[] = ETAPAS.map(([c]) => c);
  let atual = 0;       // índice do passo em curso; tudo antes está feito
  let falhou = false;
  if (v.estado === "editando") atual = Math.max(1, chaves.indexOf(v.etapa ?? "analisando"));
  else if (v.estado === "enviando") atual = 4;
  else if (v.estado === "pronto") atual = 5;
  else if (v.estado === "erro") {
    falhou = true;
    atual = Math.max(1, ...rodada.map((e) => chaves.indexOf(e.etapa ?? "")));
  } else atual = 1;    // recebido, esperando a vez
  const espera = !["editando", "enviando", "pronto", "erro"].includes(v.estado);
  return ETAPAS.map(([chave, nome], i) => ({
    chave, nome,
    situacao: i < atual ? "feito" : i === atual && !espera ? (falhou ? "erro" : "agora") : "falta",
    quando: i <= atual ? quando(chave) : null,
  }));
}

/** Segundos que faltam para montar o vídeo, pelo ritmo até aqui. */
export function faltam(v: Pick<Andamento, "estado" | "etapa" | "progresso">, passosDaRodada: Passo[], agora: number): number | null {
  const desde = passosDaRodada.find((p) => p.chave === "renderizando")?.quando;
  if (v.estado !== "editando" || v.etapa !== "renderizando" || !desde || !v.progresso || v.progresso < 8) return null;
  return Math.max(1, Math.round(((agora - new Date(desde).getTime()) / 1000) * (100 - v.progresso) / v.progresso));
}

export const relogio = (segundos: number) => {
  const s = Math.max(0, Math.floor(segundos));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export type Filtro = "todos" | "ativos" | "fila" | "concluidos";
export function passaNoFiltro(p: { id: string; ultima_atividade: string; ultimo_estado: string | null }, filtro: Filtro, agora: number, comVideoVivo: Set<string>): boolean {
  if (filtro === "ativos") return agora - new Date(p.ultima_atividade).getTime() < 24 * 60 * MINUTO;
  if (filtro === "fila") return comVideoVivo.has(p.id);
  if (filtro === "concluidos") return p.ultimo_estado === "pronto" && !comVideoVivo.has(p.id);
  return true;
}

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Clock, Contact, Copy, Home, ListChecks, Monitor, Plus, Smartphone, Sparkles, Trash2, Trophy, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { laminasDoQuiz, montarPassos, type EstruturaQuiz, type Lamina, type OpcaoQuiz } from "@/lib/quiz/quiz";
import type { FaltaQuiz } from "@/lib/quiz/faltas";
import { MolduraCelular } from "./MolduraCelular";
import { QuizPlayer } from "./QuizPlayer";
import { PedidoDaLamina } from "./FileiraQuiz";

// Editor do quiz (02/11, Davi: "preciso deixar o quiz mais fácil de usar, ver como está ficando e em qual etapa é
// cada coisa"): à esquerda o mapa das telas, no centro a tela selecionada grande e à direita os ajustes dela.

const ICONE: Record<Lamina["tipo"], LucideIcon> = { intro: Home, pergunta: ListChecks, tela: Clock, captura: Contact, nome: Contact, fim: Trophy };
const TIPO: Record<Lamina["tipo"], string> = { intro: "Abertura", pergunta: "Múltipla escolha", tela: "Tela de respiro", captura: "Contato", nome: "Nome", fim: "Resultado e oferta" };

/** Pendências (imagem/áudio esperando) de uma tela. */
export function faltasDaLamina(l: Lamina, e: EstruturaQuiz, faltas: FaltaQuiz[]) {
  const comeca = (p: string) => faltas.filter((f) => f.caminho === p || f.caminho.startsWith(`${p}.`));
  if (l.tipo === "intro") return comeca("intro");
  if (l.tipo === "pergunta") return comeca(`perguntas.${l.indice}`);
  if (l.tipo === "tela") return comeca(`telas.${l.indice}`);
  if (l.tipo === "captura") return comeca("captura");
  if (l.tipo === "nome") return comeca("nome");
  const perfil = l.perfil ? e.perfis.findIndex((p) => p.id === l.perfil) : 0;
  return [...comeca(`perfis.${perfil}`), ...comeca("oferta"), ...comeca("resultado")];
}

const idNovo = () => `p${Date.now().toString(36)}`;

/** Pergunta nova depois da tela `l`. Devolve o quiz e a chave da tela criada, para já abrir nela. */
export function adicionarPergunta(e: EstruturaQuiz, l: Lamina | undefined) {
  const n = structuredClone(e);
  const onde = l?.tipo === "pergunta" ? l.indice! + 1 : l?.tipo === "intro" ? 0 : n.perguntas.length;
  const perfil = n.perfis[0]?.id ?? null;
  n.perguntas.splice(onde, 0, { id: idNovo(), texto: "Nova pergunta", opcoes: [{ texto: "Opção 1", perfil }, { texto: "Opção 2", perfil }] });
  return { estrutura: n, chave: laminasDoQuiz(n).find((x) => x.tipo === "pergunta" && x.indice === onde)?.chave };
}

export function duplicarPergunta(e: EstruturaQuiz, indice: number) {
  const n = structuredClone(e);
  n.perguntas.splice(indice + 1, 0, { ...structuredClone(n.perguntas[indice]), id: idNovo() });
  return { estrutura: n, chave: laminasDoQuiz(n).find((x) => x.tipo === "pergunta" && x.indice === indice + 1)?.chave };
}

/**
 * Religa o fluxo (Davi, 10/11: "clicar na linha, cortar e conectar outro bloco"): tira `origem` de onde está e
 * coloca logo depois de `depoisDe`. Trabalha sobre a sequência real do quiz (perguntas e telas, na ordem em que
 * aparecem) e depois refaz a ordem das perguntas e a "tela que segue a pergunta X" de cada tela de respiro.
 * Devolve null se não dá para fazer ou se nada mudaria.
 */
export function moverBloco(e: EstruturaQuiz, origem: Lamina, depoisDe: Lamina) {
  if ((origem.tipo !== "pergunta" && origem.tipo !== "tela") || (depoisDe.tipo !== "intro" && depoisDe.tipo !== "pergunta" && depoisDe.tipo !== "tela")) return null;
  const n = structuredClone(e);
  const pedir = n.captura?.ativa === false ? [] : (n.captura?.pedir ?? []);
  type Item = { tipo: "pergunta" | "tela"; indice: number };
  const seq: Item[] = montarPassos(n, pedir.length > 0).flatMap((p): Item[] => (p.tipo === "pergunta" || p.tipo === "tela" ? [{ tipo: p.tipo, indice: p.indice }] : []));
  const igual = (a: Item, l: Lamina) => a.tipo === l.tipo && a.indice === l.indice;
  const de = seq.findIndex((x) => igual(x, origem));
  if (de < 0 || (depoisDe.tipo !== "intro" && igual(seq[de], depoisDe))) return null;
  const [item] = seq.splice(de, 1);
  const ref = depoisDe.tipo === "intro" ? -1 : seq.findIndex((x) => igual(x, depoisDe));
  if (depoisDe.tipo !== "intro" && ref < 0) return null;
  seq.splice(ref + 1, 0, item);
  const perguntas = n.perguntas, telas = n.telas ?? [];
  const novasPerguntas = seq.filter((x) => x.tipo === "pergunta").map((x) => perguntas[x.indice]);
  const novasTelas: typeof telas = [];
  let ultima = "intro";
  for (const x of seq) {
    if (x.tipo === "pergunta") { ultima = perguntas[x.indice].id; continue; }
    const t = telas[x.indice]; t.depois_de = ultima; novasTelas.push(t);
  }
  const usadas = new Set(seq.filter((x) => x.tipo === "tela").map((x) => x.indice));
  n.perguntas = novasPerguntas;
  n.telas = [...novasTelas, ...telas.filter((_, i) => !usadas.has(i))];
  if (JSON.stringify(n.perguntas) === JSON.stringify(e.perguntas) && JSON.stringify(n.telas) === JSON.stringify(e.telas)) return null;
  const novoIndice = item.tipo === "pergunta" ? seq.filter((x) => x.tipo === "pergunta").indexOf(item) : seq.filter((x) => x.tipo === "tela").indexOf(item);
  return { estrutura: n, chave: laminasDoQuiz(n).find((x) => x.tipo === item.tipo && x.indice === novoIndice)?.chave };
}

/** Tira a pergunta; o que vinha depois dela passa a vir depois da anterior. */
export function excluirPergunta(e: EstruturaQuiz, indice: number) {
  const n = structuredClone(e);
  const [fora] = n.perguntas.splice(indice, 1);
  const anterior = n.perguntas[indice - 1]?.id ?? "intro";
  for (const t of n.telas ?? []) if (t.depois_de === fora.id) t.depois_de = anterior;
  if (n.captura?.depois_de === fora.id) n.captura.depois_de = anterior;
  return n;
}

/** Tira uma tela de respiro/especialista/carregando; o que vinha depois dela passa a vir depois da que ela seguia. */
export function excluirTelaExtra(e: EstruturaQuiz, indice: number) {
  const n = structuredClone(e);
  const [fora] = (n.telas ?? []).splice(indice, 1);
  for (const t of n.telas ?? []) if (t.depois_de === fora.id) t.depois_de = fora.depois_de;
  if (n.captura?.depois_de === fora.id) n.captura.depois_de = fora.depois_de;
  return n;
}

/** Tira o pedido de contato (nome/WhatsApp): a captura fica desligada. */
export function desligarCaptura(e: EstruturaQuiz) {
  const n = structuredClone(e);
  if (n.captura) n.captura.ativa = false;
  return n;
}

export function EstruturaDoQuiz({ laminas, estrutura, faltas, selecionada, onEscolher }: {
  laminas: Lamina[]; estrutura: EstruturaQuiz; faltas: FaltaQuiz[]; selecionada: string; onEscolher: (chave: string) => void;
}) {
  return (
    <div className="flex min-h-0 flex-col">
      <h3 className="px-1 font-semibold">Estrutura do quiz</h3>
      <p className="mb-2 px-1 text-xs text-muted-foreground">{laminas.length} telas · clique para abrir</p>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
        {laminas.map((l, n) => {
          const Icone = ICONE[l.tipo];
          const pend = faltasDaLamina(l, estrutura, faltas);
          return (
            <button key={l.chave} type="button" onClick={() => onEscolher(l.chave)} title={l.rotulo}
              className={cn("flex w-full items-center gap-2 rounded-lg border px-2 py-2 text-left text-sm transition-colors",
                l.chave === selecionada ? "border-primary bg-primary/10" : "border-transparent hover:bg-muted")}>
              <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-muted px-1 text-xs font-semibold tabular-nums">{n + 1}</span>
              <Icone className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{l.rotulo}</span>
              {pend.length
                ? <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400" title={pend.map((f) => f.nota).join(" · ")}><AlertTriangle className="h-3.5 w-3.5" />{pend.length}</span>
                : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A tela selecionada, grande: texto e imagem editáveis no lugar. */
export function PreviaDaTela({ titulo, estrutura, lamina, numero, total, onAnterior, onProxima, onMudar, onImagem, onDuplicar, onExcluir, respostas, caminho, laminas, onEscolher }: {
  titulo: string; estrutura: EstruturaQuiz; lamina: Lamina; numero: number; total: number; onAnterior: () => void; onProxima: () => void;
  onMudar: (e: EstruturaQuiz) => void; onImagem: (arquivo: File) => Promise<string>; onDuplicar?: () => void; onExcluir?: () => void;
  respostas?: Record<string, number>; caminho?: string;   // caminho escolhido no mapa (ex.: gênero Mulher): mostra as imagens daquele caminho
  /** Para o modo Testar dentro da mesma tela (19/11): as lâminas e como escolher uma (o mapa acompanha o teste). */
  laminas?: Lamina[]; onEscolher?: (chave: string) => void;
}) {
  const [modo, setModo] = useState<"celular" | "computador">("celular");
  // Editar e Testar numa tela só (19/11, Davi: "é praticamente a mesma coisa"): Testar roda o quiz de verdade a partir da tela escolhida e o mapa acompanha.
  const [rodar, setRodar] = useState(false);
  const [salto, setSalto] = useState<{ n: number; passo: number; perfil?: string | null }>({ n: 0, passo: lamina.passo, perfil: lamina.perfil });
  const noPasso = useRef<{ pos: number; perfil: string | null } | null>(null);
  useEffect(() => {
    if (!rodar) return;
    const p = noPasso.current;
    if (p && p.pos === lamina.passo) return;   // a escolha veio do próprio teste: não salta de volta
    setSalto((x) => ({ n: x.n + 1, passo: lamina.passo, perfil: lamina.perfil }));
  }, [lamina.chave, rodar]); // eslint-disable-line react-hooks/exhaustive-deps
  const passoRodando = (pos: number, perfil: string | null) => {
    noPasso.current = { pos, perfil };
    const l = laminas?.find((x) => x.passo === pos && (!x.perfil || x.perfil === perfil)) ?? laminas?.find((x) => x.passo === pos);
    if (l && l.chave !== lamina.chave) onEscolher?.(l.chave);
  };
  const jogador = (extra: { telaCheia?: boolean }) => rodar
    ? <QuizPlayer key="rodando" titulo={titulo} estrutura={estrutura} teste {...extra} irPara={salto} onPasso={passoRodando} />
    : <QuizPlayer key={lamina.chave} titulo={titulo} estrutura={estrutura} teste {...extra} passoFixo={lamina.passo} perfilFixo={lamina.perfil} editar onMudar={onMudar} onImagem={onImagem} respostas={respostas} />;
  const caixa = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.8);
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => setEscala(Math.min(1, Math.max(0.4, Math.min((el.clientHeight - 8) / 820, (el.clientWidth - 4) / 395))));
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  const botao = "flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs hover:bg-muted disabled:opacity-40";
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_50%_40%,#0f1c33,#0a1019_70%)] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex gap-0.5 rounded-lg bg-white/5 p-0.5 text-xs">
          {([[false, "Editar"], [true, "Testar"]] as const).map(([v, rotulo]) => (
            <button key={rotulo} type="button" onClick={() => setRodar(v)} className={cn("rounded-md px-2.5 py-1", rodar === v ? "bg-cyan-400/20 font-medium text-cyan-100" : "text-white/60 hover:text-white")}>{rotulo}</button>
          ))}
        </span>
        {caminho && <span className="rounded-full bg-fuchsia-500/20 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-300">Caminho: {caminho}</span>}
        <button type="button" className={botao} onClick={onAnterior} disabled={numero <= 1}><ChevronLeft className="h-3.5 w-3.5" />Anterior</button>
        <span className="text-sm font-medium tabular-nums">Tela {numero} de {total}</span>
        <span className="flex items-center gap-1">
          {onDuplicar && <button type="button" className={botao} onClick={onDuplicar} title="Duplicar esta pergunta"><Copy className="h-3.5 w-3.5" /></button>}
          {onExcluir && <button type="button" className={botao} onClick={onExcluir} title="Excluir esta pergunta"><Trash2 className="h-3.5 w-3.5" /></button>}
          <button type="button" className={botao} onClick={onProxima} disabled={numero >= total}>Próxima<ChevronRight className="h-3.5 w-3.5" /></button>
        </span>
      </div>
      <div ref={caixa} className="flex min-h-0 flex-1 justify-center overflow-hidden">
        {modo === "celular" ? (
          // transform em vez de zoom: no app do Mac o zoom encolhia o iframe duas vezes.
          <div className="shrink-0" style={{ width: 395 * escala, height: 820 * escala, filter: "drop-shadow(0 0 2px rgba(34,211,238,.9)) drop-shadow(0 0 28px rgba(34,211,238,.35))" }}>
            <div className="flex h-[820px] w-[395px] origin-top-left flex-col" style={{ transform: `scale(${escala})` }}>
              <MolduraCelular escuro={estrutura.tema === "escuro"} visual={estrutura.visual}>
                {jogador({ telaCheia: true })}
              </MolduraCelular>
            </div>
          </div>
        ) : (
          <div className="min-h-0 w-full overflow-y-auto rounded-lg border">
            {jogador({})}
          </div>
        )}
      </div>
      <div className="flex justify-center gap-1">
        {([["celular", Smartphone, "Prévia mobile"], ["computador", Monitor, "Prévia desktop"]] as const).map(([m, Icone, rotulo]) => (
          <button key={m} type="button" onClick={() => setModo(m)}
            className={cn("flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs", modo === m ? "border-cyan-300/70 bg-cyan-400/10 font-medium text-cyan-200" : "border-white/10 text-white/60 hover:bg-white/5")}><Icone className="h-3.5 w-3.5" />{rotulo}</button>
        ))}
      </div>
    </div>
  );
}

// Campo que só salva ao sair dele: digitar não grava no banco a cada letra.
function Campo({ rotulo, valor, onSalvar, linhas = 1 }: { rotulo: string; valor: string | undefined; onSalvar: (v: string) => void; linhas?: number }) {
  const [texto, setTexto] = useState(valor ?? "");
  useEffect(() => setTexto(valor ?? ""), [valor]);
  const salvar = () => { if (texto !== (valor ?? "")) onSalvar(texto); };
  return (
    <label className="block text-xs font-medium text-muted-foreground">
      {rotulo}
      <textarea value={texto} rows={linhas} onChange={(e) => setTexto(e.target.value)} onBlur={salvar}
        className="mt-1 w-full resize-y rounded-lg border bg-background px-2.5 py-1.5 text-sm font-normal text-foreground outline-none focus:border-primary/50" />
    </label>
  );
}

export function AjustesDaTela({ estrutura, lamina, numero, chavePedido, agente, faltas, onMudar, onPedir, restrito = false }: {
  estrutura: EstruturaQuiz; lamina: Lamina; numero: number; chavePedido: string; agente: string; faltas: FaltaQuiz[];
  onMudar: (e: EstruturaQuiz) => void; onPedir: (texto: string) => void;
  /** Embaixador editando a cópia dele: sem campos de link e sem pedido de ajuste ao Roy. */
  restrito?: boolean;
}) {
  const mudar = (f: (e: EstruturaQuiz) => void) => { const n = structuredClone(estrutura); f(n); onMudar(n); };
  const p = lamina.tipo === "pergunta" ? estrutura.perguntas[lamina.indice!] : null;
  const t = lamina.tipo === "tela" ? estrutura.telas?.[lamina.indice!] : null;
  const iPerfil = lamina.tipo === "fim" ? Math.max(0, estrutura.perfis.findIndex((x) => x.id === lamina.perfil)) : -1;
  const perfil = iPerfil >= 0 ? estrutura.perfis[iPerfil] : null;
  const opcao = (i: number, f: (o: OpcaoQuiz) => void) => mudar((e) => f(e.perguntas[lamina.indice!].opcoes[i]));
  const pend = faltasDaLamina(lamina, estrutura, faltas);
  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      <div>
        <p className="text-xs font-medium text-muted-foreground">Tipo de tela</p>
        <p className="text-sm font-semibold">{TIPO[lamina.tipo]}</p>
      </div>
      {pend.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs">
          <p className="mb-1 flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" />Falta nesta tela</p>
          {pend.map((f) => <p key={f.caminho} className="text-muted-foreground">{f.nota}</p>)}
        </div>
      )}
      {lamina.tipo === "intro" && <>
        <Campo rotulo="Título" linhas={2} valor={estrutura.intro?.titulo} onSalvar={(v) => mudar((e) => { e.intro = { ...e.intro, titulo: v }; })} />
        <Campo rotulo="Subtítulo" linhas={3} valor={estrutura.intro?.subtitulo} onSalvar={(v) => mudar((e) => { e.intro = { ...e.intro, subtitulo: v }; })} />
        <Campo rotulo="Botão" valor={estrutura.intro?.botao} onSalvar={(v) => mudar((e) => { e.intro = { ...e.intro, botao: v }; })} />
      </>}
      {p && <>
        <Campo rotulo="Título da pergunta" linhas={2} valor={p.texto} onSalvar={(v) => mudar((e) => { e.perguntas[lamina.indice!].texto = v; })} />
        <Campo rotulo="Subtítulo (opcional)" linhas={2} valor={p.subtitulo} onSalvar={(v) => mudar((e) => { e.perguntas[lamina.indice!].subtitulo = v; })} />
        <div>
          <p className="mb-1 text-xs font-medium text-muted-foreground">Opções de resposta</p>
          <div className="space-y-1.5">
            {p.opcoes.map((o, i) => (
              <div key={i} className="rounded-lg border p-1.5">
                <div className="flex items-center gap-1">
                  <input defaultValue={o.emoji ?? ""} key={`e${i}${o.emoji}`} onBlur={(ev) => { if (ev.target.value !== (o.emoji ?? "")) opcao(i, (x) => { x.emoji = ev.target.value; }); }} title="Emoji" className="w-9 rounded border bg-background px-1 py-1 text-center text-sm outline-none" />
                  <input defaultValue={o.texto} key={`t${i}${o.texto}`} onBlur={(ev) => { if (ev.target.value !== o.texto) opcao(i, (x) => { x.texto = ev.target.value; }); }} className="min-w-0 flex-1 rounded border bg-background px-2 py-1 text-sm outline-none focus:border-primary/50" />
                  <button type="button" disabled={p.opcoes.length <= 2} title="Tirar esta opção" onClick={() => mudar((e) => { e.perguntas[lamina.indice!].opcoes.splice(i, 1); })} className="rounded p-1 text-muted-foreground hover:text-rose-500 disabled:opacity-30"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                {estrutura.perfis.length > 1 && (
                  <select value={o.perfil ?? ""} onChange={(ev) => opcao(i, (x) => { x.perfil = ev.target.value || null; })} title="Esta resposta soma ponto para qual perfil" className="mt-1 w-full rounded border bg-background px-1 py-0.5 text-[11px] text-muted-foreground outline-none">
                    <option value="">Não conta para nenhum perfil</option>
                    {estrutura.perfis.map((pf) => <option key={pf.id} value={pf.id}>Conta para: {pf.nome}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
          <button type="button" onClick={() => mudar((e) => { e.perguntas[lamina.indice!].opcoes.push({ texto: "Nova opção", perfil: e.perfis[0]?.id ?? null }); })}
            className="mt-1.5 flex items-center gap-1 rounded-lg border px-2 py-1 text-xs hover:bg-muted"><Plus className="h-3.5 w-3.5" />Adicionar opção</button>
        </div>
      </>}
      {t && <>
        <Campo rotulo="Título" linhas={2} valor={t.titulo} onSalvar={(v) => mudar((e) => { e.telas![lamina.indice!].titulo = v; })} />
        <Campo rotulo="Texto" linhas={4} valor={t.texto} onSalvar={(v) => mudar((e) => { e.telas![lamina.indice!].texto = v; })} />
        <Campo rotulo="Botão" valor={t.botao} onSalvar={(v) => mudar((e) => { e.telas![lamina.indice!].botao = v; })} />
      </>}
      {lamina.tipo === "captura" && <>
        <Campo rotulo="Título" linhas={2} valor={estrutura.captura?.titulo} onSalvar={(v) => mudar((e) => { e.captura = { ...e.captura, titulo: v }; })} />
        <Campo rotulo="Texto" linhas={3} valor={estrutura.captura?.texto} onSalvar={(v) => mudar((e) => { e.captura = { ...e.captura, texto: v }; })} />
        <Campo rotulo="Botão" valor={estrutura.captura?.botao} onSalvar={(v) => mudar((e) => { e.captura = { ...e.captura, botao: v }; })} />
      </>}
      {perfil && <>
        <Campo rotulo="Nome do perfil" valor={perfil.nome} onSalvar={(v) => mudar((e) => { e.perfis[iPerfil].nome = v; })} />
        <Campo rotulo="Descrição" linhas={4} valor={perfil.descricao} onSalvar={(v) => mudar((e) => { e.perfis[iPerfil].descricao = v; })} />
      </>}
      {lamina.tipo === "fim" && estrutura.oferta && <>
        <Campo rotulo="Oferta: título" linhas={2} valor={estrutura.oferta.titulo} onSalvar={(v) => mudar((e) => { e.oferta!.titulo = v; })} />
        <Campo rotulo="Preço" valor={estrutura.oferta.preco} onSalvar={(v) => mudar((e) => { e.oferta!.preco = v; })} />
        <Campo rotulo="Botão da oferta" valor={estrutura.oferta.cta_texto} onSalvar={(v) => mudar((e) => { e.oferta!.cta_texto = v; })} />
        {!restrito && <Campo rotulo="Link do botão" valor={estrutura.oferta.cta_url} onSalvar={(v) => mudar((e) => { e.oferta!.cta_url = v; })} />}
        {estrutura.oferta.planos?.map((p, i) => <div key={p.id} className="space-y-2 rounded-lg border p-2">
          <p className="text-xs font-semibold">Plano {i + 1}{p.oculto ? " (oculto no público)" : ""}</p>
          <Campo rotulo="Nome" valor={p.nome} onSalvar={(v) => mudar((e) => { e.oferta!.planos![i].nome = v; })} />
          <Campo rotulo="Preço" valor={p.preco} onSalvar={(v) => mudar((e) => { e.oferta!.planos![i].preco = v; })} />
          <Campo rotulo="Selo" valor={p.selo} onSalvar={(v) => mudar((e) => { e.oferta!.planos![i].selo = v || undefined; })} />
          {!restrito && <Campo rotulo="Link do plano" valor={p.cta_url} onSalvar={(v) => mudar((e) => { e.oferta!.planos![i].cta_url = v; })} />}
        </div>)}
      </>}
      {!restrito && <div className="border-t pt-3">
        <p className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground"><Sparkles className="h-3.5 w-3.5" />Pedir ajuste desta tela</p>
        <PedidoDaLamina chave={chavePedido} rotulo={lamina.rotulo} numero={numero} agente={agente} onPedir={onPedir} />
      </div>}
    </div>
  );
}

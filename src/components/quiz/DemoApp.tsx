// Demonstração do Instalingo dentro do quiz (30/11): as telas reproduzem o app no celular
// (Reels → Legenda → Conectar → Escolher → Palavras), com um trecho curto de um Reel real.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Check, ChevronDown, Clapperboard, EyeOff, Film, Flame, Languages, LifeBuoy, Turtle, TrendingUp, User, Volume2 } from "lucide-react";
import { MODOS, embaralhar, linhaNoTempo, pecaCerta, pecasDoModo, type ConfigDemoApp, type Modo } from "@/lib/quiz/demoApp";
import { tocarSomDeAcerto } from "@/lib/quiz/somAcerto";
import { ConquistaDemo, CorteDemo, DiagnosticoDemo, Nota, PlanoDemo, TrilhaDemo } from "./JornadaDemo";
import "./demoApp.css";

type Etapa = "diagnostico" | "trilha" | "corte" | "plano" | "ver" | "entender" | "conectar" | "montar" | "denovo" | "conquista" | "trilha_feita";
const TREINO: Etapa[] = ["ver", "entender", "conectar", "montar", "denovo"];
const NOMES = ["Ver", "Entender", "Conectar", "Montar", "Desafio"];
const GUIAS = ["Assista e perceba quanto você pega", "Acompanhe com a legenda", "Ligue cada palavra ao significado", "Monte a frase em português", "Sem legenda: quanto você entende?"];

export function DemoApp({ c, telaCheia, onFim, onEtapa }: { c: ConfigDemoApp; telaCheia?: boolean; onFim: () => void; onEtapa?: (e: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const parada = useRef<number | null>(null);
  const aoParar = useRef<(() => void) | null>(null);
  const [etapa, setEtapa] = useState<Etapa>(c.jornada.sem_diagnostico ? "trilha" : "diagnostico");
  const [modo, setModo] = useState<Modo>(c.modos_liberados?.[0] ?? "normal");
  const [tempo, setTempo] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [terminou, setTerminou] = useState(false);   // o trecho acabou: libera a pergunta ou o botão de seguir
  const [antes, setAntes] = useState(1);
  const [depois, setDepois] = useState(1);
  const [traducao, setTraducao] = useState(false);
  const [palavras, setPalavras] = useState(0);
  const [xp, setXp] = useState(0);
  // Tela cheia vai para o corpo do documento onde o quiz está: no celular do "Testar" do Hub ele vive num iframe,
  // e usar o `document` da janela fazia a demonstração escapar da moldura e ficar com o topo coberto.
  const ancora = useRef<HTMLSpanElement>(null);
  const [corpo, setCorpo] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setCorpo(ancora.current?.ownerDocument.body ?? null); }, []);
  const avisar = useRef(onEtapa);
  avisar.current = onEtapa;
  useEffect(() => { avisar.current?.(etapa); }, [etapa]);

  const tocar = useCallback((ini: number, fim: number, depoisDeTocar?: () => void, velocidade = 1) => {
    const v = video.current;
    if (!v) return;
    parada.current = fim; aoParar.current = depoisDeTocar ?? null;
    v.loop = false; v.muted = false; v.playbackRate = velocidade; v.currentTime = ini;
    void v.play().catch(() => { v.muted = true; void v.play().catch(() => { depoisDeTocar?.(); }); });
  }, []);
  const parar = useCallback(() => {
    const feito = aoParar.current;
    parada.current = null; aoParar.current = null;
    video.current?.pause();
    feito?.();
  }, []);
  // O fim do trecho é conferido por quadro: o evento de tempo do vídeo é espaçado demais.
  useEffect(() => {
    let id = 0;
    const janela = corpo?.ownerDocument.defaultView ?? window;
    const olhar = () => {
      const v = video.current;
      if (v) { setTempo(v.currentTime); if (parada.current != null && (v.currentTime >= parada.current || v.ended)) parar(); }
      id = janela.requestAnimationFrame(olhar);
    };
    id = janela.requestAnimationFrame(olhar);
    return () => janela.cancelAnimationFrame(id);
  }, [parar, corpo]);

  const inicio = c.frases[0].ini, final = c.frases[c.frases.length - 1].fim;
  const trechoInteiro = (velocidade = 1) => { setTerminou(false); tocar(inicio, final, () => setTerminou(true), velocidade); };
  const assistir = (qual: "ver" | "entender" | "denovo") => { setEtapa(qual); setTraducao(false); trechoInteiro(); };
  const irMontar = () => { setEtapa("montar"); const f = c.frases[c.montar.frase]; tocar(f.ini, f.fim); };

  const treino = TREINO.indexOf(etapa);
  const m = MODOS[modo];
  const linha = etapa === "entender" && !terminou ? linhaNoTempo(c.frases, tempo) : null;
  const mostraPt = m.legendaPt === "sempre" || (m.legendaPt === "ao_tocar" && traducao);
  const assistindo = etapa === "ver" || etapa === "entender" || etapa === "denovo";

  const tela = (
    <div className={telaCheia ? "dm dm-cheia" : "dm dm-caixa"} style={{ ["--dm-cor" as string]: m.cor }}>
      <div className="dm-palco" data-etapa={etapa}>
        <video ref={video} src={c.video} poster={c.poster} playsInline preload="auto" onPlay={() => setTocando(true)} onPause={() => setTocando(false)} />
        <div className="dm-topo">
          <span className="dm-chip"><span className="dm-avatares" aria-hidden><i /><i /><i /></span>Todos<ChevronDown /></span>
          <span className="dm-chip dm-fogo"><Flame />{xp ? 1 : 0}</span>
          <span className="dm-chip dm-palavras"><BookOpen /><b>{palavras}</b> palavras</span>
        </div>
        <div className="dm-anel"><b>0</b><small>/10 min</small></div>
        {!c.termina_aqui && etapa !== "diagnostico" && etapa !== "conquista" && etapa !== "trilha_feita" && <button type="button" className="dm-selo" onClick={onFim}>{c.selo || "Demonstração · pular"}</button>}

        {linha && (
          <div className="dm-legenda">
            {linha.en}
            {mostraPt && <small>{linha.pt}</small>}
          </div>
        )}
        {etapa === "entender" && !terminou && m.legendaPt === "ao_tocar" && <button type="button" className="dm-traduzir" onClick={() => setTraducao((x) => !x)}><Languages />{traducao ? "Esconder tradução" : "Ver tradução"}</button>}
        {assistindo && !tocando && !terminou && <button type="button" className="dm-play" onClick={() => { void video.current?.play(); }}>▶<small>Pausado · toque para continuar</small></button>}
        {etapa === "ver" && terminou && <Nota pergunta="Quanto você entendeu?" onResposta={(n) => { setAntes(n); assistir("entender"); }} onRepetir={() => trechoInteiro()} />}
        {etapa === "denovo" && terminou && <Nota pergunta="E agora, quanto você entendeu?" onResposta={(n) => { setDepois(n); tocarSomDeAcerto(); setEtapa("conquista"); }} onRepetir={() => trechoInteiro()} />}
        {etapa === "entender" && terminou && (
          <div className="dm-folha">
            <h3>Agora você já viu o que ele disse</h3>
            <ul className="dm-frases">{c.frases.map((f) => <li key={f.ini}><b>{f.en}</b>{m.legendaPt !== "nunca" && <small>{f.pt}</small>}</li>)}</ul>
            <div className="dm-botoes"><button type="button" onClick={() => trechoInteiro()}><Volume2 />Ouvir de novo</button><button type="button" onClick={() => trechoInteiro(0.7)}><Turtle />Devagar</button></div>
            <button type="button" className="dm-principal" onClick={() => { video.current?.pause(); setEtapa("conectar"); }}>Conectar as palavras</button>
          </div>
        )}

        {treino >= 0 && (
          <div className="dm-trajeto" aria-live="polite">
            <p><small>Passo {treino + 1} de {TREINO.length}</small><b>{GUIAS[treino]}</b></p>
            <div>{NOMES.map((n, i) => <span key={n} data-estado={i < treino ? "feito" : i === treino ? "atual" : "falta"}><i />{n}</span>)}</div>
          </div>
        )}

        {etapa === "conectar" && <Conectar c={c} figuras={m.figuras} onFim={() => { setPalavras(c.pares.length); setXp((x) => x + 5); irMontar(); }} />}
        {etapa === "montar" && <Palavras c={c} modo={modo} onOuvir={(vel) => { const f = c.frases[c.montar.frase]; tocar(f.ini, f.fim, undefined, vel); }}
          onAcerto={() => setXp((x) => x + 5)} onFim={() => assistir("denovo")} />}

        {etapa === "diagnostico" && <DiagnosticoDemo j={c.jornada} onSeguir={() => setEtapa("trilha")} />}
        {(etapa === "trilha" || etapa === "trilha_feita") && <TrilhaDemo c={c} modo={modo} feito={etapa === "trilha_feita"} onAbrir={() => setEtapa("corte")} onSeguir={onFim} />}
        {etapa === "corte" && <CorteDemo c={c} onSeguir={() => setEtapa("plano")} />}
        {etapa === "plano" && <PlanoDemo c={c} modo={modo} onModo={setModo} onComecar={() => assistir("ver")} />}
        {etapa === "conquista" && <ConquistaDemo c={c} modo={modo} antes={antes} depois={depois} onSeguir={() => setEtapa("trilha_feita")} />}
      </div>
      <nav className="dm-nav" aria-hidden>
        <span data-on="true"><Clapperboard />Reels</span><span><Film />Meus vídeos</span><span><BookOpen />Vocabulário</span><span><TrendingUp />Progresso</span><span><User />Perfil</span>
      </nav>
    </div>
  );
  return telaCheia ? <><span ref={ancora} hidden />{corpo && createPortal(tela, corpo)}</> : tela;
}

function Conectar({ c, figuras, onFim }: { c: ConfigDemoApp; figuras: boolean; onFim: () => void }) {
  const direita = useMemo(() => embaralhar(c.pares.map((p) => p.pt)), [c.pares]);
  const [sel, setSel] = useState<string | null>(null);
  const [feitos, setFeitos] = useState<string[]>([]);
  const [errado, setErrado] = useState<string | null>(null);
  const acabou = feitos.length === c.pares.length;
  const ligar = (pt: string) => {
    if (!sel) return;
    const par = c.pares.find((p) => p.en === sel);
    if (par?.pt === pt) { setFeitos((f) => [...f, sel]); setSel(null); setErrado(null); if (feitos.length + 1 === c.pares.length) tocarSomDeAcerto(); }
    else setErrado(pt);
  };
  useEffect(() => { if (!acabou) return; const t = window.setTimeout(onFim, 1600); return () => window.clearTimeout(t); }, [acabou]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="dm-cartao">
      <header><h3>Conecte as palavras</h3><span>Rodada 1/1 · {feitos.length}/{c.pares.length}</span></header>
      <p>Toque numa palavra em inglês e no significado dela.</p>
      <div className="dm-progresso"><i style={{ width: `${(feitos.length / c.pares.length) * 100}%` }} /></div>
      <div className="dm-pares">
        <div>{c.pares.map((p) => <button key={p.en} type="button" disabled={feitos.includes(p.en)} data-sel={sel === p.en} data-ok={feitos.includes(p.en)} data-figura={figuras && !!(p.imagem || p.icone)} onClick={() => { setSel(p.en); setErrado(null); }}>{!figuras ? null : p.imagem ? <img src={p.imagem} alt="" draggable={false} /> : p.icone && <span className="dm-figura" aria-hidden>{p.icone}</span>}<span>{feitos.includes(p.en) && <Check />}{p.en}</span></button>)}</div>
        <div>{direita.map((pt) => { const ok = c.pares.some((p) => p.pt === pt && feitos.includes(p.en)); return <button key={pt} type="button" disabled={ok} data-ok={ok} data-erro={errado === pt} onClick={() => ligar(pt)}>{ok && <Check />}{pt}</button>; })}</div>
      </div>
      <p className="dm-aviso" data-ok={acabou} aria-live="polite">{acabou ? "Muito bem! 🎉" : errado ? "Não combina. Tente outro par." : ""}</p>
    </div>
  );
}

function Palavras({ c, modo, onOuvir, onAcerto, onFim }: { c: ConfigDemoApp; modo: Modo; onOuvir: (velocidade: number) => void; onAcerto: () => void; onFim: () => void }) {
  const q = c.montar, frase = c.frases[q.frase];
  const { certas, todas } = useMemo(() => pecasDoModo(q, modo), [q, modo]);
  const ordem = useMemo(() => embaralhar(todas), [todas]);
  const [postas, setPostas] = useState(0);
  const [errada, setErrada] = useState<string | null>(null);
  const [palavra, setPalavra] = useState<string | null>(null);
  const pronto = postas === certas.length;
  const chave = (w: string) => w.replace(/[^\p{L}\p{N}']/gu, "");
  const tocarPeca = (p: string) => {
    if (!pecaCerta(certas, postas, p)) { setErrada(p); window.setTimeout(() => setErrada(null), 600); return; }
    setPostas((n) => n + 1);
    if (postas + 1 === certas.length) { tocarSomDeAcerto(); onAcerto(); onOuvir(1); }
  };
  const ajuda = () => { if (!pronto) tocarPeca(certas[postas]); };
  return (
    <div className="dm-vidro">
      <header><h3>Monte a tradução da frase</h3><span className="dm-redondo"><EyeOff /></span></header>
      {modo === "dificil" ? <p className="dm-frase-escondida">🎧 Ouça e monte, sem ler a frase</p> : <div className="dm-frase">{frase.en.split(" ").map((w, i) => <button key={i} type="button" data-sel={palavra === w} onClick={() => setPalavra(w)}>{w}</button>)}</div>}
      {modo !== "dificil" && <p className="dm-glosa">{palavra && q.glossario[chave(palavra)] ? <><b>{chave(palavra)}</b> pode ser: <strong>{q.glossario[chave(palavra)]}</strong></> : "💡 Toque numa palavra em inglês para ver as traduções"}</p>}
      <div className="dm-resposta" data-ok={pronto}>{postas ? certas.slice(0, postas).join(" ") : "Toque nas partes abaixo, na ordem"}{postas > 0 && !pronto && <i />}</div>
      {pronto ? (
        <>
          <p className="dm-certo">Tudo certo! 🎉</p>
          <button type="button" className="dm-verde" onClick={onFim}>Agora sem legenda 🎧</button>
        </>
      ) : (
        <div className="dm-pecas">{ordem.filter((p) => !certas.slice(0, postas).includes(p)).map((p) => <button key={p} type="button" data-erro={errada === p} onClick={() => tocarPeca(p)}>{p}</button>)}</div>
      )}
      <div className="dm-botoes"><button type="button" onClick={() => onOuvir(1)}><Volume2 />Ouvir de novo</button><button type="button" aria-label="Ouvir devagar" onClick={() => onOuvir(0.7)}><Turtle /></button>{!pronto && MODOS[modo].ajuda && <button type="button" onClick={ajuda}><LifeBuoy />Me ajuda</button>}</div>
    </div>
  );
}

// Telas em volta do treino da demonstração: diagnóstico, trilha, chegada e corte do Reel, plano com os modos e conquista.
import { useEffect, useState } from "react";
import { Check, Lock, Mic, Play, Scissors, Star } from "lucide-react";
import { ENTENDEU, MODOS, emMinutos, evolucao, noDaTrilha, type ConfigDemoApp, type JornadaDemo as Jornada, type Modo } from "@/lib/quiz/demoApp";

export function DiagnosticoDemo({ j, onSeguir }: { j: Jornada; onSeguir: () => void }) {
  const d = j.diagnostico;
  return (
    <div className="dm-jornada">
      <span className="dm-j-selo">✓ Diagnóstico pronto</span>
      <h2>{d.titulo}</h2>
      {d.nivel && <div className="dm-j-nivel"><small>{d.nivel_rotulo}</small><strong>{d.nivel}</strong></div>}
      <ul>{d.linhas.filter((l) => l.texto.trim()).map((l, k) => <li key={k} style={{ animationDelay: `${0.25 + k * 0.22}s` }}><span aria-hidden>{l.icone}</span><div><small>{l.rotulo}</small><b>{l.texto}</b></div></li>)}</ul>
      {d.foco && <p className="dm-j-foco"><small>🏁 Sua primeira meta</small>{d.foco}</p>}
      <button type="button" className="dm-verde" onClick={onSeguir}>{d.botao}</button>
    </div>
  );
}

/** Anel em volta da primeira bolinha: quanto do Reel já foi treinado. */
function Anel({ fracao, cor }: { fracao: number; cor: string }) {
  const volta = 2 * Math.PI * 46;
  return (
    <svg className="dm-anel-no" viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="46" stroke="#e3e6ee" />
      <circle cx="50" cy="50" r="46" stroke={cor} strokeDasharray={`${Math.max(0.04, fracao) * volta} ${volta}`} className="dm-anel-enche" />
    </svg>
  );
}

export function TrilhaDemo({ c, modo, feito, onAbrir, onSeguir }: { c: ConfigDemoApp; modo: Modo; feito: boolean; onAbrir: () => void; onSeguir: () => void }) {
  const t = c.jornada.trilha, cor = MODOS[modo].cor, frases = c.frases.length;
  return (
    <div className="dm-jornada dm-trilha">
      <h2>{feito ? t.titulo_feito : t.titulo}</h2>
      <p>{feito ? t.texto_feito : t.texto}</p>
      <ol>
        {t.nos.map((n, k) => {
          const estado = noDaTrilha(k, 0);
          const primeiro = k === 0;
          return (
            <li key={k} data-estado={primeiro && feito ? "feito" : estado} style={{ transform: `translateX(${[0, 52, 70, 28, -34, -64, -30][k % 7]}px)` }}>
              {primeiro && !feito && <span className="dm-balao">Toque pra começar</span>}
              <span className="dm-no">
                {primeiro && feito && <Anel fracao={frases / c.total_frases} cor={cor} />}
                <button type="button" disabled={!primeiro || feito} onClick={onAbrir} aria-label={n.titulo} style={primeiro && feito ? { background: cor, boxShadow: `0 7px 0 color-mix(in srgb, ${cor} 70%, #000)`, color: "#fff" } : undefined}>
                  {primeiro ? (feito ? <Check /> : <Play />) : n.chegada ? <Star /> : <Lock />}
                </button>
              </span>
              <b>{n.titulo}</b>
              {primeiro && feito ? <small style={{ color: cor, fontWeight: 800 }}>Parte 1 ✓ · {frases} de {c.total_frases} frases · {MODOS[modo].nome}</small> : n.texto && <small>{n.texto}</small>}
              {primeiro && feito && c.proximo_nivel && (
                <div className="dm-spoiler"><span><Mic /></span><div><b>{c.proximo_nivel.titulo}</b><em>{c.proximo_nivel.selo}</em></div><Lock /></div>
              )}
            </li>
          );
        })}
      </ol>
      {feito && !c.termina_aqui && <div className="dm-j-rodape"><button type="button" className="dm-verde" onClick={onSeguir}>{t.botao}</button></div>}
    </div>
  );
}

/** O Reel chega flutuando e a tesoura separa o primeiro trecho. */
export function CorteDemo({ c, onSeguir }: { c: ConfigDemoApp; onSeguir: () => void }) {
  const [passo, setPasso] = useState(0);   // 0 chega · 1 mostra a barra · 2 corta
  useEffect(() => {
    const a = window.setTimeout(() => setPasso(1), 1500), b = window.setTimeout(() => setPasso(2), 3000);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, []);
  const trecho = c.frases[c.frases.length - 1].fim - c.frases[0].ini;
  const largura = Math.max(16, (trecho / c.duracao_total) * 100);
  return (
    <div className="dm-jornada dm-corte" data-passo={passo}>
      <h2>{passo < 2 ? "Seu primeiro Reel" : "Hoje o foco é só este pedaço"}</h2>
      <div className="dm-reel"><img src={c.poster} alt="" draggable={false} /><span>{c.criador.arroba}</span></div>
      <p className="dm-corte-frase" aria-live="polite">{passo === 0 ? "" : passo === 1 ? <>Este Reel tem <b>{emMinutos(c.duracao_total)}</b>. Parece muito?</> : <>Só os primeiros <b>{emMinutos(trecho)}</b>.</>}</p>
      <div className="dm-fita" aria-hidden>
        <i className="dm-pedaco" style={{ width: `${largura}%` }} />
        <i className="dm-resto" />
        <Scissors style={{ left: `${largura}%` }} />
      </div>
      <div className="dm-corte-rodape">
        {passo === 2 && <><p>No final, você assiste a ele de novo, <b>sem legenda</b>.</p><button type="button" className="dm-verde" onClick={onSeguir}>Ver meu treino</button></>}
      </div>
    </div>
  );
}

const PASSOS = [["👀", "Ver", "em inglês, sem legenda"], ["📖", "Entender", "com a legenda"], ["🔗", "Conectar", "as palavras"], ["🧩", "Montar", "a tradução"], ["🏆", "Desafio final", "assista sem legenda"]];
export function PlanoDemo({ c, modo, onModo, onComecar }: { c: ConfigDemoApp; modo: Modo; onModo: (m: Modo) => void; onComecar: () => void }) {
  const trecho = c.frases[c.frases.length - 1].fim - c.frases[0].ini;
  return (
    <div className="dm-jornada dm-plano">
      <span className="dm-j-selo">Parte 1</span>
      <h2>{emMinutos(trecho)} · {c.frases.length} frases · 5 passos</h2>
      <ol>{PASSOS.map(([i, n, d], k) => <li key={n} style={{ animationDelay: `${0.15 + k * 0.16}s` }}><span aria-hidden>{i}</span><div><b>{n}</b><small>{d}</small></div></li>)}</ol>
      <h3>Escolha o modo</h3>
      <div className="dm-modos" role="radiogroup" aria-label="Modo do treino">
        {(Object.keys(MODOS) as Modo[]).map((m) => {
          const preso = !!c.modos_liberados?.length && !c.modos_liberados.includes(m);
          return <button key={m} type="button" role="radio" aria-checked={m === modo} disabled={preso} aria-label={preso ? `${MODOS[m].nome}, bloqueado` : MODOS[m].nome} onClick={() => onModo(m)} style={{ ["--m" as string]: MODOS[m].cor }}>{preso && <Lock />}{MODOS[m].nome}</button>;
        })}
      </div>
      <p className="dm-modo-resumo">{MODOS[modo].resumo}</p>
      <button type="button" className="dm-principal" onClick={onComecar}>Avançar</button>
    </div>
  );
}

/** "Quanto você entendeu?" — perguntado antes e depois do treino. */
export function Nota({ pergunta, onResposta, onRepetir }: { pergunta: string; onResposta: (n: number) => void; onRepetir: () => void }) {
  return (
    <div className="dm-folha dm-nota">
      <h3>{pergunta}</h3>
      <div>{ENTENDEU.map((t, k) => <button key={t} type="button" onClick={() => onResposta(k)}><span aria-hidden>{["🌫️", "🌤️", "☀️"][k]}</span>{t}</button>)}</div>
      <button type="button" className="dm-link" onClick={onRepetir}>Ouvir de novo</button>
    </div>
  );
}

export function ConquistaDemo({ c, modo, antes, depois, onSeguir }: { c: ConfigDemoApp; modo: Modo; antes: number; depois: number; onSeguir: () => void }) {
  return (
    <div className="dm-jornada dm-conquista">
      <div className="dm-medalha">🏆</div>
      <h2>{c.fim.titulo}</h2>
      <span className="dm-j-selo" style={{ background: MODOS[modo].cor, color: "#fff" }}>Modo {MODOS[modo].nome}</span>
      <div className="dm-antes-depois">
        <div><small>Antes</small><b>{ENTENDEU[antes]}</b></div><span aria-hidden>➜</span><div data-depois><small>Agora</small><b>{ENTENDEU[depois]}</b></div>
      </div>
      <p>{evolucao(antes, depois)}</p>
      <p>{c.fim.texto}</p>
      <button type="button" className="dm-verde" onClick={onSeguir}>{c.fim.botao}</button>
    </div>
  );
}

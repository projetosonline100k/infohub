// Estilo "claudia" (19/12/2026): teste de fala ("Agora repete comigo") e a oferta de teste (preço de, desconto e plano).
// O teste usa o reconhecimento de voz do navegador (Chrome/Safari recentes); sem ele, a pessoa pode seguir pelo "agora não dá pra falar".
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Mic, Square } from "lucide-react";
import type { TelaQuiz } from "@/lib/quiz/quiz";

type Reconhecedor = { lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null; start: () => void; stop: () => void };
const criarReconhecedor = (): Reconhecedor | null => {
  const W = window as unknown as { SpeechRecognition?: new () => Reconhecedor; webkitSpeechRecognition?: new () => Reconhecedor };
  const C = W.SpeechRecognition ?? W.webkitSpeechRecognition;
  return C ? new C() : null;
};
const limpar = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]/g, " ").split(/\s+/).filter(Boolean);
/** Quanto da frase foi dita: palavras da frase que apareceram na fala (0 a 1). */
export const acertoDaFala = (frase: string, dito: string) => {
  const alvo = limpar(frase), falou = new Set(limpar(dito));
  return alvo.length ? alvo.filter((w) => falou.has(w)).length / alvo.length : 0;
};

type Fase = "parado" | "ouvindo" | "bom" | "quase" | "semvoz";

export function TelaFala({ t, f, editar, continuar }: { t: TelaQuiz; f: (s?: string) => string; editar: boolean; continuar: ReactNode }) {
  const c = t.fala_cl!, avatares = c.avatares;
  const [fase, setFase] = useState<Fase>("parado");
  const [dito, setDito] = useState("");
  const rec = useRef<Reconhecedor | null>(null);
  const ouvido = useRef("");
  useEffect(() => () => { try { rec.current?.stop(); } catch { /* já parou */ } }, []);
  const gravar = () => {
    if (fase === "ouvindo") { try { rec.current?.stop(); } catch { /* já parou */ } return; }
    const r = criarReconhecedor();
    if (!r) { setFase("semvoz"); return; }
    rec.current = r; ouvido.current = "";
    r.lang = "en-US"; r.interimResults = true; r.continuous = true;
    r.onresult = (e) => { ouvido.current = Array.from(e.results).map((x) => x[0]?.transcript ?? "").join(" "); setDito(ouvido.current); };
    r.onerror = (e) => { if (e.error === "not-allowed" || e.error === "service-not-allowed") setFase("semvoz"); };
    r.onend = () => setFase((atual) => atual === "semvoz" ? atual : acertoDaFala(c.frase, ouvido.current) >= 0.6 ? "bom" : "quase");
    try { r.start(); setFase("ouvindo"); } catch { setFase("semvoz"); }
  };
  const foto = fase === "ouvindo" ? avatares.ouvindo : fase === "bom" ? avatares.feliz : fase === "quase" ? avatares.pensando : avatares.falando;
  const fala = fase === "parado" ? c.intro : fase === "ouvindo" ? "tô escutando você…" : fase === "bom" ? c.bom : fase === "quase" ? c.quase : c.semvoz;
  const pronto = fase === "bom" || fase === "quase" || fase === "semvoz" || editar;
  return (
    <div className="qp-pergunta cl-fala">
      <p className="cl-fala-bolha">{f(fala)}</p>
      <div className="cl-fala-card"><small>AGORA REPETE COMIGO</small><b>{c.frase}</b></div>
      <img className="cl-fala-foto" data-fase={fase} src={foto} alt="" draggable={false} />
      {fase === "ouvindo" && <div className="cl-ondas" aria-hidden><i /><i /><i /><i /><i /></div>}
      {dito && fase !== "parado" && <p className="cl-dito">“{dito}”</p>}
      {!pronto || fase === "ouvindo" ? (
        <>
          <p className="cl-dica">{fase === "ouvindo" ? "acabou de falar? clique mais uma vez" : "clique pra falar"}</p>
          <button type="button" className="cl-mic" data-on={fase === "ouvindo"} onClick={gravar} aria-label={fase === "ouvindo" ? "Parar de gravar" : "Gravar sua fala"}>{fase === "ouvindo" ? <Square /> : <Mic />}</button>
          {fase === "parado" && <button type="button" className="cl-pular" onClick={() => setFase("semvoz")}>{c.pular ?? "agora não dá pra falar"}</button>}
        </>
      ) : (
        <>
          {fase === "quase" && <button type="button" className="cl-pular" onClick={() => { setDito(""); setFase("parado"); }}>tentar de novo</button>}
          {fase === "bom" && <p className="cl-ok"><Check aria-hidden /> você falou</p>}
          {continuar}
        </>
      )}
    </div>
  );
}

export function OfertaTesteCl({ t, aoRecusar }: { t: TelaQuiz; aoRecusar: () => void }) {
  const o = t.oferta_cl!;
  return (
    <div className="qp-pergunta cl-oferta">
      <p className="cl-oferta-tag">{o.presente}</p>
      <div className="cl-oferta-hero">
        <img src={o.foto} alt="" draggable={false} />
        <div className="cl-oferta-selo"><b>{o.pct}</b><span>MAIS BARATO</span></div>
      </div>
      <h2 className="qp-titulo">{o.titulo}</h2>
      <p className="qp-sub">{o.texto}</p>
      <section className="cl-plano-card">
        <p className="cl-plano-nome">{o.plano}</p>
        <p className="cl-plano-de">De <s>{o.de}</s> <em>{o.pct} mais barato</em></p>
        <p className="cl-plano-por">Por <b>{o.por}</b> <span>à vista</span></p>
        <p className="cl-plano-parc">ou {o.parcelas}</p>
        <ul>{o.itens.map((i) => <li key={i}><Check aria-hidden />{i}</li>)}</ul>
        <a className="qs-cta cl-plano-cta" href={o.url}>{o.cta}</a>
      </section>
      <p className="cl-teste">Oferta de teste: valores para a gente avaliar o visual.</p>
      <button type="button" className="cl-pular" onClick={aoRecusar}>{o.recusar}</button>
    </div>
  );
}

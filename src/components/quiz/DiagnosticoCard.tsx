import type { ReactNode } from "react";
import { AudioLines, BookOpen, CheckCircle2, Clapperboard, Clock, Headphones, Repeat, Sparkles, Target } from "lucide-react";
import type { EstruturaQuiz, PerfilQuiz, TelaQuiz } from "@/lib/quiz/quiz";
import "./diagnosticoCard.css";

const ICONES_LINHA = { livro: BookOpen, som: AudioLines, alvo: Target };
const ICONES_PASSO = { cena: Clapperboard, ouvido: Headphones, revisar: Repeat };

// **negrito** simples nos textos
function rico(s: string): ReactNode[] {
  return s.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));
}

/** Tela de diagnóstico no formato de cartões: nível, o que descobrimos e plano para começar. */
export function DiagnosticoCard({ e, t, perfil, iPerfil, escolhas, continuar }: {
  e: EstruturaQuiz; t: TelaQuiz; perfil: PerfilQuiz | null; iPerfil: number; escolhas: Record<string, number>; continuar: ReactNode;
}) {
  const d = t.diag!;
  const total = Math.max(1, e.perfis.length);
  const nivel = Math.min(total, Math.max(1, iPerfil + 1));
  const valorDe = (pergunta: string, valores: string[]) => {
    const i = escolhas[pergunta];
    return i === undefined ? undefined : valores[i];
  };
  const linhas = d.linhas.map((l) => ({ ...l, valor: valorDe(l.pergunta, l.valores) })).filter((l) => l.valor);
  const versaoIdx = escolhas[d.plano.pergunta];
  const versao = d.plano.versoes[versaoIdx ?? 0] ?? d.plano.versoes[0];
  const aviso = d.plano.avisos[Math.max(0, iPerfil)] ?? d.plano.avisos[0];
  return (
    <div className="dg">
      <div className="dg-selo"><CheckCircle2 aria-hidden /> {d.selo ?? "Diagnóstico concluído"}</div>

      <section className="dg-hero">
        <div className="dg-hero-topo">
          <div>
            <p className="dg-rotulo">{d.rotulo ?? "Seu ponto de partida"}</p>
            <h2>{perfil?.nome ?? "Seu diagnóstico"}</h2>
            {perfil?.frase && <p className="dg-frase">{perfil.frase}</p>}
          </div>
          <span className="dg-icone"><Headphones aria-hidden /><Sparkles className="dg-brilho" aria-hidden /></span>
        </div>
        <div className="dg-nivel">
          <span>{d.nivel_rotulo ?? "Seu nível atual"}</span>
          <b>{nivel} de {total}</b>
        </div>
        <div className="dg-barra" aria-hidden>
          {Array.from({ length: total }, (_, i) => <i key={i} className={i < nivel ? "on" : ""} />)}
        </div>
      </section>

      {linhas.length > 0 && (
        <section>
          <h3 className="dg-titulo">{d.descobertas_titulo ?? "O que descobrimos sobre você"}</h3>
          <ul className="dg-lista">
            {linhas.map((l, i) => {
              const Icone = ICONES_LINHA[l.icone] ?? Target;
              return (
                <li key={i} className={l.destaque ? "dg-destaque" : ""}>
                  <span className="dg-ico"><Icone aria-hidden /></span>
                  <div><small>{l.rotulo}</small><b>{l.valor}</b></div>
                  {l.destaque && <em>{l.destaque}</em>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="dg-plano">
        <div className="dg-plano-topo">
          <h3 className="dg-titulo">{d.plano.titulo}</h3>
          {d.plano.tempo && <span className="dg-tempo"><Clock aria-hidden /> {d.plano.tempo}</span>}
        </div>
        <ol className="dg-passos">
          {versao.passos.map((p, i) => {
            const Icone = ICONES_PASSO[p.icone] ?? Clapperboard;
            return (
              <li key={i}>
                <span className="dg-ico"><Icone aria-hidden /></span>
                <div><b>{p.titulo}</b><p>{p.texto}</p></div>
              </li>
            );
          })}
        </ol>
        {aviso && <p className="dg-aviso"><Sparkles aria-hidden /><span>{rico(aviso)}</span></p>}
      </section>

      <div className="dg-botao">{continuar}</div>
    </div>
  );
}


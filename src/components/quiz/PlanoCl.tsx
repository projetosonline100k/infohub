// Telas de resultado do estilo "claudia": balão com a Mariah, gráfico que se desenha e plano semana a semana (ver lib/quiz/planoCl.ts).
import type { ElementType, ReactNode } from "react";
import { Clock, Flag, Target } from "lucide-react";
import type { TelaQuiz } from "@/lib/quiz/quiz";
import { comPlano, type CalculoPlano } from "@/lib/quiz/planoCl";

type Texto = (p: { caminho: string; valor?: string; mostrar?: string; as?: ElementType; className?: string }) => ReactNode;

/** Curva de 0 a 100 em 300×110. `ate` = quanto ela sobe (0 a 1); `tracejada` desenha a linha cinza de comparação. */
function Curva({ ate, esq, dir, marcador, tracejada, flag }: { ate: number; esq: string; dir: string; marcador?: string; tracejada?: number; flag?: boolean }) {
  const y = (v: number) => 98 - v * 82;
  const caminho = (v: number, x1 = 290) => `M10 ${y(0.02)} C ${x1 * 0.45} ${y(0.04)}, ${x1 * 0.7} ${y(v * 0.55)}, ${x1} ${y(v)}`;
  return (
    <figure className="cl-grafico">
      <svg viewBox="0 0 300 116" role="img" aria-label={`${esq} até ${dir}`}>
        <line x1="10" y1="98" x2="290" y2="98" className="cl-eixo" />
        {tracejada !== undefined && <path d={caminho(ate * 0.78, 272)} className="cl-curva-fraca" />}
        <path d={`${caminho(ate)} L 290 98 L 10 98 Z`} className="cl-area" />
        <path d={caminho(ate)} className="cl-curva" pathLength={1} />
        <circle cx="10" cy={y(0.02)} r="5" className="cl-ponto-ini" />
        <circle cx="290" cy={y(ate)} r="6.5" className="cl-ponto-fim" />
        {flag && <g transform={`translate(290 ${y(ate) - 20})`}><line x1="0" y1="0" x2="0" y2="16" className="cl-haste" /><path d="M0 0 L14 4 L0 9 Z" className="cl-bandeira" /></g>}
      </svg>
      {marcador && <span className="cl-marcador">{marcador}</span>}
      <figcaption><span>{esq}</span><span>{dir}</span></figcaption>
    </figure>
  );
}

function Fala({ avatar, children }: { avatar?: string; children: ReactNode }) {
  return (
    <div className="qp-fala">
      {avatar && <img src={avatar} alt="" draggable={false} />}
      <div className="qp-balao">{children}</div>
    </div>
  );
}

export function TelaPlanoCl({ t, base, T, f, editar, avatar, calc, continuar }: {
  t: TelaQuiz; base: string; T: Texto; f: (s?: string) => string; editar: boolean; avatar?: string; calc: CalculoPlano; continuar: ReactNode;
}) {
  const c = t.plano_cl!;
  const dizer = (s?: string) => f(comPlano(s, calc));
  const titulo = <T caminho={`${base}.plano_cl.titulo`} valor={c.titulo} mostrar={dizer(c.titulo)} as="h2" className="qp-titulo" />;
  const texto = (c.texto || editar) && <T caminho={`${base}.plano_cl.texto`} valor={c.texto} mostrar={dizer(c.texto)} as="p" className="qp-sub" />;
  const aviso = (c.aviso || editar) && <T caminho={`${base}.plano_cl.aviso`} valor={c.aviso} mostrar={dizer(c.aviso)} as="p" className="cl-aviso" />;

  if (c.modo === "plano") {
    return (
      <div className="qp-pergunta cl-plano">
        <Fala avatar={avatar}>{titulo}{texto}</Fala>
        <ul className="cl-infos">
          <li><Clock aria-hidden /><small>Tempo diário</small><b>{calc.minutos} min</b></li>
          <li><Target aria-hidden /><small>Seu alvo</small><b>{dizer(c.alvo)}</b></li>
          <li><Flag aria-hidden /><small>Prazo previsto</small><b>perto de {calc.semanas} semanas</b></li>
        </ul>
        <section className="cl-cartao">
          <p className="cl-cartao-t">{dizer(c.rotulo)}</p>
          <Curva ate={0.92} esq={`Agora · ${calc.nivel}`} dir={`Chegada · ${calc.data}`} flag />
        </section>
        {!!c.passos?.length && (
          <section className="cl-dia">
            <p className="cl-cartao-t">o seu dia a dia</p>
            <ol>{c.passos.map((p, i) => <li key={i}><span aria-hidden>{p.icone}</span><b>{dizer(p.titulo)}</b><small>{dizer(p.texto)}</small></li>)}</ol>
          </section>
        )}
        {aviso}
        {continuar}
      </div>
    );
  }

  return (
    <div className="qp-pergunta cl-resultado">
      <Fala avatar={avatar}>{titulo}{texto}</Fala>
      <section className="cl-cartao">
        {c.rotulo && <p className="cl-cartao-t">{dizer(c.rotulo)}</p>}
        {c.modo === "semanas2" && <Curva ate={0.3} esq="hoje" dir="2ª semana" />}
        {c.modo === "data" && <Curva ate={0.9} esq="hoje" dir={calc.data} flag marcador={`${calc.minutos} min por dia`} />}
        {c.modo === "antecipou" && <Curva ate={0.9} esq="hoje" dir={calc.data} tracejada={1} marcador={`${calc.diasAntes} dias antes`} />}
      </section>
      {aviso}
      {continuar}
    </div>
  );
}

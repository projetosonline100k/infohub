// Cadastro na hora de comprar: a pessoa toca no botão da oferta, preenche nome e WhatsApp (etapa 1) e segue para o checkout (etapa 2).
// Fica no lugar da tela de captura no meio do quiz (`oferta.cadastro` com `captura.ativa: false`).
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowRight, Loader2, Lock, X } from "lucide-react";
import "../landpage/popupPlanos.css";
import "./cadastroCheckout.css";

export interface TextosDoCadastro { titulo?: string; texto?: string; botao?: string; nota?: string; passos?: string[] }
export interface DadosDoCadastro { nome: string; whatsapp: string }

export function CadastroCheckout({ textos, estilo, formatarFone, foneValido, fechar, concluir }: {
  textos: TextosDoCadastro; estilo?: CSSProperties; formatarFone: (v: string) => string; foneValido: (v: string) => boolean;
  fechar: () => void; /** Grava o contato e leva ao checkout. */ concluir: (d: DadosDoCadastro) => Promise<void>;
}) {
  const [dados, setDados] = useState<DadosDoCadastro>({ nome: "", whatsapp: "" });
  const [erro, setErro] = useState("");
  const [indo, setIndo] = useState(false);
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => { if (ev.key === "Escape") fechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [fechar]);
  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    if (indo) return;
    const problema = dados.nome.trim().length < 2 ? "Escreva o seu nome." : !foneValido(dados.whatsapp) ? "Confira o WhatsApp: digite o DDD e o número." : "";
    setErro(problema);
    if (problema) return;
    setIndo(true);
    void concluir({ nome: dados.nome.trim(), whatsapp: dados.whatsapp.trim() }).finally(() => setIndo(false));
  };
  const [um = "Seu usuário", dois = "Checkout"] = textos.passos ?? [];
  return (
    <>
      <div className="pp-fundo cc-fundo" onClick={fechar} />
      <div className="pp cc" style={estilo} role="dialog" aria-modal="true" aria-labelledby="cc-titulo">
        <button type="button" className="pp-fechar" aria-label="Fechar" onClick={fechar}><X /></button>
        <ol className="cc-passos" aria-label="Etapas">
          <li aria-current="step"><span>1</span>{um}</li>
          <li><span>2</span>{dois}</li>
        </ol>
        <form onSubmit={enviar} noValidate>
          <h2 id="cc-titulo">{textos.titulo || "Crie o seu usuário"}</h2>
          <p className="pp-sub">{textos.texto || "Para criar o seu usuário, preencha seu nome e WhatsApp."}</p>
          <label>Seu nome<input type="text" autoComplete="name" autoFocus placeholder="Como você se chama?" value={dados.nome} onChange={(ev) => setDados({ ...dados, nome: ev.target.value })} /></label>
          <label>WhatsApp<input type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 99999-9999" value={dados.whatsapp} onChange={(ev) => setDados({ ...dados, whatsapp: formatarFone(ev.target.value) })} /></label>
          {erro && <p className="pp-erro" role="alert">{erro}</p>}
          <button type="submit" className="pp-cta" disabled={indo}>{indo ? <Loader2 className="cc-gira" /> : null}{textos.botao || "Ir para o checkout"}{!indo && <ArrowRight />}</button>
          <p className="pp-nota"><Lock className="cc-cadeado" />{textos.nota || "Seus dados ficam seguros."}</p>
        </form>
      </div>
    </>
  );
}

import { useCallback, useEffect, useState } from "react";
import { conectar, desconectar, painel, publico, type Painel, type Video } from "./api";

const CHAVE_LINK = "zapcut-link";
const MODELOS = [
  { id: "claude-opus-5-5", nome: "Opus 5.5", nota: "recomendado" },
  { id: "claude-sonnet-5-5", nome: "Sonnet 5.5", nota: "gasta menos" },
  { id: "claude-haiku-5-5", nome: "Haiku 5.5", nota: "o mais barato" },
];
const ESTADOS: Record<string, string> = {
  aguardando_claude: "Esperando o Claude", aguardando_estilo: "Escolha o formato no WhatsApp", na_fila: "Na fila", editando: "Editando",
  enviando: "Enviando", pronto: "Entregue", erro: "Não deu", cancelado: "Cancelado", expirado: "Expirado", repetido: "Repetido",
};
const ESTILOS: Record<string, string> = { destaque: "Destaque", limpo: "Limpo", impacto: "Impacto", cortes: "Só cortes" };

/** O segredo vem depois do # (não vai para o servidor da página) e fica guardado só neste navegador. */
function lerToken(): string | null {
  const doLink = /[#&]c=([a-f0-9]{48})/.exec(window.location.hash)?.[1];
  try {
    if (doLink) localStorage.setItem(CHAVE_LINK, doLink);
    const t = doLink || localStorage.getItem(CHAVE_LINK);
    if (doLink) history.replaceState(null, "", window.location.pathname);
    return t;
  } catch { return doLink ?? null; }
}

const zap = (numero: string) => `https://wa.me/${numero}?text=${encodeURIComponent("Oi, ZapCut")}`;
const mmss = (s: number | null) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

const cartao = "rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:p-6";
const botao = "inline-flex items-center justify-center rounded-xl bg-emerald-400 px-5 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50";

function BotaoZap({ numero, texto }: { numero: string | null; texto: string }) {
  if (!numero) return <p className="text-sm text-emerald-100/60">O número do ZapCut ainda está sendo ligado.</p>;
  return <a className={botao} href={zap(numero)} target="_blank" rel="noreferrer">{texto}</a>;
}

function Entrada() {
  const [numero, setNumero] = useState<string | null>(null);
  useEffect(() => { publico().then((p) => setNumero(p.numero)).catch(() => setNumero(null)); }, []);
  return (
    <>
      <h1 className="text-3xl font-bold leading-tight sm:text-5xl">Mande o vídeo no WhatsApp.<br /><span className="text-emerald-300">Receba editado.</span></h1>
      <p className="mt-4 max-w-xl text-base text-emerald-50/70">O ZapCut tira as pausas e as tomadas repetidas, edita no formato que você escolher e devolve o vídeo na mesma conversa, usando o seu Claude.</p>
      <div className="mt-8"><BotaoZap numero={numero} texto="Começar no WhatsApp" /></div>
      <ol className="mt-12 grid gap-3 sm:grid-cols-3">
        {[["Conecte o seu Claude", "O ZapCut manda um link só seu para você ligar a conta."],
          ["Mande o vídeo", "Um vídeo falando, de até 5 minutos."],
          ["Escolha o formato", "Pode mandar vários vídeos de uma vez. Depois é só pedir ajustes."]].map(([t, d], i) => (
          <li key={t} className={cartao}>
            <span className="text-sm font-semibold text-emerald-300">{i + 1}</span>
            <h2 className="mt-2 font-semibold">{t}</h2>
            <p className="mt-1 text-sm text-emerald-50/60">{d}</p>
          </li>
        ))}
      </ol>
    </>
  );
}

function Claude({ token, dados, recarregar }: { token: string; dados: Painel; recarregar: () => Promise<void> }) {
  const [chave, setChave] = useState("");
  const [modelo, setModelo] = useState(dados.modelo);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const { claude } = dados;
  const ligado = claude.ligado && !claude.erro;
  const agir = async (fn: () => Promise<void>, certo: string) => {
    setOcupado(true); setAviso(null);
    try { await fn(); setChave(""); await recarregar(); setAviso({ ok: true, texto: certo }); }
    catch (e) { setAviso({ ok: false, texto: e instanceof Error ? e.message : "não deu certo" }); }
    finally { setOcupado(false); }
  };
  return (
    <section className={cartao}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">O seu Claude</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${ligado ? "bg-emerald-400/20 text-emerald-200" : "bg-amber-400/20 text-amber-200"}`}>{ligado ? "Conectado" : "Falta conectar"}</span>
      </div>
      {claude.erro && <p className="mt-3 text-sm text-amber-200">Não consegui usar o seu Claude: {claude.erro}.</p>}
      {claude.casa && <p className="mt-3 text-sm text-emerald-50/60">Esta conta de teste está usando o Claude do servidor.</p>}
      {claude.final && <p className="mt-3 text-sm text-emerald-50/60">Chave terminada em <b className="text-emerald-50">{claude.final}</b>.</p>}
      <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void agir(() => conectar(token, chave, modelo), chave ? "Claude conectado. Pode voltar para o WhatsApp." : "Modelo salvo."); }}>
        <label className="block text-sm">
          <span className="text-emerald-50/70">Chave da API da Anthropic</span>
          <input type="password" autoComplete="off" spellCheck={false} value={chave} onChange={(e) => setChave(e.target.value)} placeholder="sk-ant-api…"
            className="mt-1 w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm outline-none focus:border-emerald-300" />
        </label>
        <label className="block text-sm">
          <span className="text-emerald-50/70">Modelo</span>
          <select value={modelo} onChange={(e) => setModelo(e.target.value)} className="mt-1 w-full rounded-xl border border-white/15 bg-[#0b1913] px-4 py-3 text-sm outline-none focus:border-emerald-300">
            {MODELOS.map((m) => <option key={m.id} value={m.id}>{m.nome}: {m.nota}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button className={botao} disabled={ocupado || (!chave.trim() && modelo === dados.modelo)}>{chave.trim() || !claude.final ? "Conectar" : "Salvar"}</button>
          {claude.final && <button type="button" disabled={ocupado} className="text-sm text-emerald-50/60 underline" onClick={() => void agir(() => desconectar(token), "Claude desconectado e chave apagada.")}>Desconectar</button>}
        </div>
        {aviso && <p role="status" className={`text-sm ${aviso.ok ? "text-emerald-200" : "text-rose-300"}`}>{aviso.texto}</p>}
      </form>
      <details className="mt-4 text-sm text-emerald-50/60">
        <summary className="cursor-pointer">Onde pego a chave?</summary>
        <p className="mt-2">Entre em <a className="underline" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">console.anthropic.com</a>, coloque crédito, crie uma chave e cole aqui. O uso é cobrado pela Anthropic na sua conta. A chave fica guardada em um cofre e não aparece de novo.</p>
      </details>
    </section>
  );
}

function Videos({ videos }: { videos: Video[] }) {
  return (
    <section className={cartao}>
      <h2 className="text-lg font-semibold">Seus vídeos</h2>
      {videos.length === 0 && <p className="mt-3 text-sm text-emerald-50/60">Nenhum ainda. Mande o primeiro pelo WhatsApp.</p>}
      <ul className="mt-3 divide-y divide-white/10">
        {videos.map((v) => (
          <li key={v.criado_em} className="py-3">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span>{new Date(v.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{v.estilo ? ` · ${v.formato_nome ?? ESTILOS[v.estilo] ?? v.estilo}` : ""}{v.versao > 1 ? ` · versão ${v.versao}` : ""}</span>
              <span className="font-semibold text-emerald-200">{ESTADOS[v.estado] ?? v.estado}</span>
            </div>
            <p className="mt-1 text-xs text-emerald-50/50">{mmss(v.duracao)}{v.duracao_final != null ? ` → ${mmss(v.duracao_final)}` : ""}{v.mensagem ? ` · ${v.mensagem}` : ""}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function ZapCut() {
  const [token, setToken] = useState<string | null>(lerToken);
  const [dados, setDados] = useState<Painel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = useCallback(async () => {
    if (!token) return;
    try {
      const p = await painel(token);
      setDados(p); setErro(p ? null : "Esse link não vale mais. Mande \"link\" para o ZapCut no WhatsApp.");
    } catch { setErro("Não consegui carregar agora. Tente de novo em instantes."); }
  }, [token]);
  useEffect(() => {
    void recarregar();
    const t = window.setInterval(() => { if (!document.hidden) void recarregar(); }, 15000);
    const novoLink = () => setToken(lerToken());
    window.addEventListener("hashchange", novoLink);
    return () => { window.clearInterval(t); window.removeEventListener("hashchange", novoLink); };
  }, [recarregar]);
  const sair = () => { try { localStorage.removeItem(CHAVE_LINK); } catch { /* sem armazenamento */ } setToken(null); setDados(null); setErro(null); };

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8 sm:py-12">
      <header className="mb-10 flex items-center justify-between">
        <span className="text-xl font-bold">Zap<span className="text-emerald-300">Cut</span> ✂️</span>
        {token && <button className="text-sm text-emerald-50/60 underline" onClick={sair}>Sair</button>}
      </header>
      {!token && <Entrada />}
      {token && erro && <p className="mb-4 text-sm text-amber-200">{erro}</p>}
      {token && !dados && !erro && <p className="text-sm text-emerald-50/60">Carregando…</p>}
      {token && dados && (
        <div className="space-y-4">
          <div>
            <h1 className="text-2xl font-bold">{dados.nome ? `Oi, ${dados.nome.split(" ")[0]}` : "Seu painel"}</h1>
            <p className="mb-4 mt-1 text-sm text-emerald-50/60">WhatsApp terminado em {dados.telefone_final}</p>
            <BotaoZap numero={dados.numero} texto="Abrir a conversa no WhatsApp" />
          </div>
          <Claude token={token} dados={dados} recarregar={recarregar} />
          <Videos videos={dados.videos} />
        </div>
      )}
    </main>
  );
}

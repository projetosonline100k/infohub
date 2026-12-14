import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BarChart3, Filter, ListChecks, Loader2, LogOut, Trophy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FormAcesso, Moldura } from "@/pages/Embaixador";
import { TrafegoExpert, type AbaTrafego } from "@/components/expert/TrafegoExpert";
import { AtividadesExpert } from "@/components/expert/AtividadesExpert";

const db = supabase as unknown as SupabaseClient;
interface Eu { nome: string; projeto: string }
type Aba = AbaTrafego | "atividades";
const ABAS: [Aba, string, typeof BarChart3][] = [["resultados", "Resultados", BarChart3], ["criativos", "Criativos", Trophy], ["paginas", "Páginas", Filter], ["atividades", "Atividades", ListChecks]];

/** Convite da expert (13/12/2026): cria a senha com o e-mail cadastrado pelo dono e liga a conta ao painel. */
export function ExpertConvite() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const [info, setInfo] = useState<{ nome: string; email: string; projeto: string } | null | undefined>(undefined);
  const [erro, setErro] = useState("");
  useEffect(() => { let vivo = true; void db.rpc("expert_convite_info", { p_token: token }).then(({ data }) => { if (vivo) setInfo((data as typeof info) ?? null); }); return () => { vivo = false; }; }, [token]);
  const aceitar = useCallback(async () => {
    const { error } = await db.rpc("expert_aceitar_convite", { p_token: token });
    if (error) { setErro(error.message); return; }
    navigate("/painel", { replace: true });
  }, [token, navigate]);

  if (info === undefined) return <Moldura><Loader2 className="mx-auto h-5 w-5 animate-spin" /></Moldura>;
  if (!info) return <Moldura><h1 className="text-xl font-bold">Convite não encontrado</h1><p className="mt-2 text-sm text-muted-foreground">Ele já foi usado ou foi cancelado. Se já criou sua conta, <Link className="underline" to="/painel">entre aqui</Link>.</p></Moldura>;
  if (session) return (
    <Moldura>
      <h1 className="text-xl font-bold">Olá, {info.nome.split(" ")[0]}!</h1>
      <p className="mt-2 text-sm text-muted-foreground">Você já está com uma conta aberta. Ative o convite nela para ver o painel de {info.projeto}.</p>
      {erro && <p className="mt-3 text-sm text-destructive">{erro}</p>}
      <Button className="mt-5 w-full" onClick={() => void aceitar()}>Ativar meu acesso</Button>
      <button className="mt-3 w-full text-xs text-muted-foreground underline" onClick={() => void supabase.auth.signOut()}>Usar outro e-mail</button>
    </Moldura>);
  return <FormAcesso emailFixo={info.email} permiteCriar titulo={`Olá, ${info.nome.split(" ")[0]}!`} texto={`Este é o painel de ${info.projeto}: vendas, anúncios, páginas e atividades. Crie sua senha para entrar.`} onEntrou={aceitar} />;
}

/** Painel da expert (rota /painel): resultados do tráfego, criativos, páginas (funil do quiz) e o quadro de atividades. */
export default function Expert() {
  const { session, loading } = useAuth();
  const [eu, setEu] = useState<Eu | null | undefined>(undefined);
  const [aba, setAba] = useState<Aba>(() => (localStorage.getItem("expert:aba") as Aba | null) ?? "resultados");
  const [previa, setPrevia] = useState<string | null>(null);   // dono vendo como a expert vê
  const carregar = useCallback(async () => {
    const { data } = await db.rpc("expert_eu");
    if (data) { setPrevia(null); setEu(data as Eu); return; }
    // Não é expert: se for dono de algum painel, abre a prévia do primeiro (mesma tela, com aviso).
    const { data: meus } = await db.from("painel_expert").select("id").eq("ativo", true).order("criado_em").limit(1);
    const id = (meus as { id: string }[] | null)?.[0]?.id;
    if (!id) { setEu(null); return; }
    const { data: dele } = await db.rpc("expert_eu", { p_expert: id });
    setPrevia(dele ? id : null); setEu((dele as Eu | null) ?? null);
  }, []);
  useEffect(() => { if (session) void carregar(); else setEu(undefined); }, [session, carregar]);
  const escolher = (a: Aba) => { setAba(a); localStorage.setItem("expert:aba", a); };

  if (loading) return <div className="min-h-screen bg-background" />;
  if (!session) return <FormAcesso titulo="Painel do projeto" texto="Entre com o e-mail e a senha que você criou pelo convite." onEntrou={carregar} />;
  if (eu === undefined) return <Moldura><Loader2 className="mx-auto h-5 w-5 animate-spin" /></Moldura>;
  if (!eu) return <Moldura><h1 className="text-xl font-bold">Esta conta não tem painel</h1><p className="mt-2 text-sm text-muted-foreground">Use o link de convite que você recebeu para ativar seu acesso.</p><Button variant="outline" className="mt-5 w-full" onClick={() => void supabase.auth.signOut()}>Sair</Button></Moldura>;

  return (
    <div className="dark min-h-screen bg-[#070b14] text-white">
      <div className="mx-auto max-w-[1400px] space-y-5 p-4 sm:p-6">
        <header className="flex flex-wrap items-center gap-3">
          <div className="mr-auto"><h1 className="text-2xl font-bold">{eu.projeto}</h1><p className="text-sm text-white/50">{previa ? `Painel da ${eu.nome.split(" ")[0]}` : `Olá, ${eu.nome.split(" ")[0]}! Aqui estão os números e as tarefas do projeto.`}</p></div>
          {previa ? <Link to="/" className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10">Voltar ao Hub</Link>
            : <button type="button" onClick={() => void supabase.auth.signOut()} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10"><LogOut className="h-3.5 w-3.5" />Sair</button>}
        </header>
        {previa && <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-100">Você está vendo o painel como a {eu.nome.split(" ")[0]} vê. O que mudar nas atividades muda para ela também.</p>}
        <nav className="flex flex-wrap gap-2">
          {ABAS.map(([id, r, I]) => (
            <button key={id} type="button" onClick={() => escolher(id)} className={cn("inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold", aba === id ? "bg-sky-500 text-white" : "border border-white/15 text-white/70 hover:bg-white/10")}><I className="h-4 w-4" />{r}</button>))}
        </nav>
        {aba === "atividades" ? <AtividadesExpert previa={previa ?? undefined} /> : <TrafegoExpert aba={aba} previa={previa ?? undefined} />}
      </div>
    </div>
  );
}

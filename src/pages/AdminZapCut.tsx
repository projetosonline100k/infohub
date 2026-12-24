import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, HardDrive, PlaySquare, Users, XCircle } from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { ehAdmin } from "@/lib/admin";
import { rpc, type Formato, type PainelAdm, type Processo } from "@/components/zapcut/api";
import { Barra, nomeDe, telefone } from "@/components/zapcut/comum";
import Conversas from "@/components/zapcut/Conversas";
import Formatos from "@/components/zapcut/Formatos";
import VisaoGeral from "@/components/zapcut/VisaoGeral";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import "@/components/zapcut/tema.css";

function Cartao({ titulo, valor, Icone, destaque, onClick }: { titulo: string; valor: number; Icone: typeof Users; destaque?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-left">
      <Card className={cn("flex h-full items-center gap-3 p-3", destaque && "border-primary bg-primary/10")}>
        <Icone className={cn("h-6 w-6 shrink-0", destaque ? "text-violet-300" : "text-muted-foreground")} />
        <div><p className="text-xs text-muted-foreground">{titulo}</p><p className="text-2xl font-semibold text-foreground">{valor}</p></div>
      </Card>
    </button>
  );
}

export default function AdminZapCut() {
  const { user } = useAuth();
  const admin = ehAdmin(user?.email);
  const fila = useQueryClient();
  const [aba, setAba] = useState("geral");
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const consulta = useQuery({ queryKey: ["zapcut-adm", "painel"], queryFn: () => rpc<PainelAdm>("zapcut_admin_painel"), enabled: admin, refetchInterval: 8000 });
  const processos = useQuery({ queryKey: ["zapcut-adm", "processos"], queryFn: () => rpc<Processo[]>("zapcut_admin_processos"), enabled: admin, refetchInterval: 5000 });
  const formatos = useQuery({ queryKey: ["zapcut-formatos"], queryFn: () => rpc<Formato[]>("zapcut_admin_formatos"), enabled: admin, refetchInterval: 8000 });
  const d = consulta.data;

  if (!admin) return <p className="mt-24 text-center text-muted-foreground">Esta área é restrita ao administrador da conta.</p>;

  const semServico = !!d && (!d.servico || new Date(d.agora).getTime() - new Date(d.servico.quando).getTime() > 4 * 60000);
  const noAr = !!d && !semServico && d.servico?.whatsapp === "WORKING";
  const disco = d?.servico;
  const ativas = d?.pessoas.filter((p) => Date.now() - new Date(p.ultima_atividade).getTime() < 24 * 3600000).length ?? 0;
  const atualizar = () => { fila.invalidateQueries({ queryKey: ["zapcut-adm"] }); formatos.refetch(); };
  const abrir = (conta: string) => { setEscolhida(conta); setAba("conversas"); };
  const erro = consulta.error ?? processos.error ?? formatos.error;

  return (
    <div className="zapcut-adm dark -m-2 space-y-4 rounded-2xl bg-background p-4 text-foreground">
      <div>
        <Link to="/admin" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-3.5 w-3.5" />Administração</Link>
        <h1 className="text-3xl font-bold text-foreground">ZapCut</h1>
        {d?.numero && <p className="text-sm text-muted-foreground">Número {telefone(d.numero)} · {d.resumo.hoje} vídeo{d.resumo.hoje === 1 ? "" : "s"} em 24 h · {d.resumo.semana} em 7 dias</p>}
      </div>

      {erro && <Card className="border-red-500/50 p-4 text-sm text-red-300">{erro.message}</Card>}
      {!d && !consulta.error && <p className="text-muted-foreground">Carregando...</p>}

      {d && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-[repeat(4,1fr)_1.6fr]">
            <Cartao titulo="Pessoas ativas (24 h)" valor={ativas} Icone={Users} onClick={() => setAba("conversas")} />
            <Cartao titulo="Edições em andamento" valor={d.resumo.andando} Icone={PlaySquare} destaque={d.resumo.andando > 0} onClick={() => setAba("geral")} />
            <Cartao titulo="Concluídas (24 h)" valor={d.resumo.prontos_24h} Icone={CheckCircle2} onClick={() => setAba("geral")} />
            <Cartao titulo="Erros (7 dias)" valor={d.resumo.erros} Icone={XCircle} onClick={() => setAba("geral")} />
            <Card className="col-span-2 flex items-center gap-3 p-3 lg:col-span-1">
              <HardDrive className="h-6 w-6 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap justify-between gap-x-3 text-sm">
                  <span className={cn("flex items-center gap-1.5 font-semibold", noAr ? "text-emerald-300" : "text-red-300")}>
                    <span className={cn("h-2 w-2 rounded-full", noAr ? "bg-emerald-400" : "bg-red-400")} />
                    {noAr ? "Servidor online" : semServico ? "Serviço sem sinal" : "WhatsApp desconectado"}
                  </span>
                  {disco && <span className="text-foreground">{disco.disco_livre_gb} GB livres</span>}
                </div>
                {disco?.disco_total_gb && <Barra valor={(disco.disco_livre_gb / disco.disco_total_gb) * 100} cor={disco.disco_livre_gb < 8 ? "bg-red-400" : "bg-emerald-400"} />}
              </div>
            </Card>
          </div>

          <Tabs value={aba} onValueChange={setAba}>
            <TabsList>
              <TabsTrigger value="geral">Visão geral</TabsTrigger>
              <TabsTrigger value="conversas">Conversas ({d.pessoas.length})</TabsTrigger>
              <TabsTrigger value="formatos">Formatos</TabsTrigger>
            </TabsList>
            <TabsContent value="geral"><VisaoGeral processos={processos.data ?? []} semServico={semServico} aoAbrir={abrir} /></TabsContent>
            <TabsContent value="conversas">
              <Conversas pessoas={d.pessoas} processos={processos.data ?? []} formatos={formatos.data ?? []} escolhida={escolhida} aoEscolher={setEscolhida} aoMudar={atualizar} />
            </TabsContent>
            <TabsContent value="formatos">
              <Formatos formatos={formatos.data ?? []} pessoas={d.pessoas.map((p) => ({ id: p.id, nome: nomeDe(p) }))} aoMudar={atualizar} />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}

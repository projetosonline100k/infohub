import { AlertTriangle, CheckCircle2, Hourglass, Loader2, Wrench } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { grupoDe, textoDoMomento, travado, type Grupo } from "@/lib/zapcut/painel";
import type { Processo } from "./api";
import { Barra, Selo, ha, mmss, nomeDe, nomeEstilo, useAgora } from "./comum";

const COLUNAS: { grupo: Grupo; titulo: string; vazio: string; Icone: typeof Wrench; cor: string }[] = [
  { grupo: "bug", titulo: "Bug ou travado", vazio: "Nada quebrado.", Icone: AlertTriangle, cor: "text-red-300" },
  { grupo: "andamento", titulo: "Em andamento", vazio: "Nada sendo editado.", Icone: Loader2, cor: "text-violet-300" },
  { grupo: "ajuste", titulo: "Em ajuste", vazio: "Nenhum ajuste aberto.", Icone: Wrench, cor: "text-sky-300" },
  { grupo: "esperando", titulo: "Esperando", vazio: "Ninguém esperando.", Icone: Hourglass, cor: "text-amber-300" },
  { grupo: "entregue", titulo: "Entregues em 24 h", vazio: "Nada entregue hoje.", Icone: CheckCircle2, cor: "text-emerald-300" },
];

export default function VisaoGeral({ processos, semServico, aoAbrir }: { processos: Processo[]; semServico: boolean; aoAbrir: (conta: string) => void }) {
  const agora = useAgora(15000);
  const editando = processos.some((p) => p.estado === "editando" || p.estado === "enviando");
  return (
    <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
      {COLUNAS.map(({ grupo, titulo, vazio, Icone, cor }) => {
        const itens = processos.filter((p) => grupoDe(p, agora, semServico, editando) === grupo);
        return (
          <Card key={grupo} className={cn("space-y-2 p-3", grupo === "bug" && itens.length > 0 && "border-red-500/50")}>
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Icone className={cn("h-4 w-4", cor)} />{titulo}<span className="ml-auto text-muted-foreground">{itens.length}</span>
            </p>
            {!itens.length && <p className="text-xs text-muted-foreground">{vazio}</p>}
            <div className="max-h-[65vh] space-y-2 overflow-y-auto">
              {itens.map((p) => {
                const parado = travado(p, agora, semServico, editando);
                return (
                  <button key={p.id} onClick={() => aoAbrir(p.conta_id)} className="w-full space-y-1.5 rounded-xl border border-border bg-background/60 p-2.5 text-left hover:border-primary">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-foreground">{nomeDe(p)}</span>
                      <Selo estado={p.estado} />
                    </span>
                    <span className="block text-xs text-muted-foreground">{nomeEstilo(p)} · {mmss(p.duracao)}{p.versao > 1 && ` · versão ${p.versao}`}</span>
                    {p.estado === "editando" && (
                      <span className="block space-y-1">
                        <span className="block text-xs text-violet-300">{textoDoMomento(p)}</span>
                        <Barra valor={p.etapa === "renderizando" ? p.progresso ?? 0 : 100} pulsa={p.etapa !== "renderizando"} />
                      </span>
                    )}
                    {p.estado === "erro" && <span className="block text-xs text-red-300">{p.mensagem || "Deu erro"}</span>}
                    {parado && <span className="block text-xs text-red-300">Travado: {parado}</span>}
                    {grupo === "ajuste" && p.pedido && <span className="line-clamp-2 block text-xs text-foreground">Pedido: {p.pedido}</span>}
                    {grupo === "entregue" && !!p.nao_deu?.length && <span className="line-clamp-2 block text-xs text-amber-300">Não soube fazer: {p.nao_deu.join("; ")}</span>}
                    <span className="block text-[11px] text-muted-foreground">{ha(p.atualizado_em)}</span>
                  </button>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KeyRound, RotateCcw } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { confirmar } from "@/components/DialogosGlobais";
import { format, parseISO } from "date-fns";

// Quem comprou e o que aconteceu com o envio do acesso pelo WhatsApp (robô scripts/entrega_acesso.py).
// Só aparece em produto que já tem alguma entrega.

type Entrega = {
  id: string;
  email: string;
  nome: string | null;
  estado: "pendente" | "enviando" | "enviado" | "falhou" | "cancelado";
  erro: string | null;
  teste: boolean;
  criado_em: string;
};

const ROTULO: Record<Entrega["estado"], string> = {
  pendente: "Na fila", enviando: "Enviando", enviado: "Enviado", falhou: "Falhou", cancelado: "Cancelado",
};
const COR: Record<Entrega["estado"], string> = {
  pendente: "text-muted-foreground", enviando: "text-muted-foreground", enviado: "text-green-600", falhou: "text-red-500", cancelado: "text-muted-foreground",
};

export function EntregaAcesso({ produtoId }: { produtoId: string }) {
  const [entregas, setEntregas] = useState<Entrega[]>([]);

  const carregar = useCallback(async () => {
    // tabela nova, ainda fora dos tipos gerados
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase as any)
      .from("entregas_acesso")
      .select("id, email, nome, estado, erro, teste, criado_em")
      .eq("produto_id", produtoId)
      .order("criado_em", { ascending: false })
      .limit(30);
    setEntregas((data as Entrega[]) || []);
  }, [produtoId]);

  useEffect(() => {
    carregar();
    const t = setInterval(() => { if (!document.hidden) carregar(); }, 15000);
    return () => clearInterval(t);
  }, [carregar]);

  async function tentar(e: Entrega) {
    const ok = await confirmar(`Enviar o acesso de novo para ${e.nome || e.email}? Confira antes se a mensagem já não chegou na conversa.`, { botao: "Enviar de novo" });
    if (!ok) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).rpc("entrega_acesso_tentar_de_novo", { p_id: e.id });
    if (error) toast({ title: "Não deu para reenviar", variant: "destructive" });
    carregar();
  }

  if (entregas.length === 0) return null;
  const falhas = entregas.filter((e) => e.estado === "falhou").length;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-primary" />
          Acesso enviado no WhatsApp
          {falhas > 0 && <span className="text-sm font-normal text-red-500">{falhas} com falha</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        {entregas.map((e) => (
          <div key={e.id} className="flex flex-wrap items-center gap-x-3 text-sm py-1 border-b last:border-0">
            <span className="w-24 text-muted-foreground">{format(parseISO(e.criado_em), "dd/MM HH:mm")}</span>
            <span className={`w-20 ${COR[e.estado]}`}>{ROTULO[e.estado]}</span>
            <span className="flex-1 min-w-0 truncate">{e.nome || e.email}{e.teste ? " (teste)" : ""}</span>
            {e.estado === "falhou" && (
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" title="Enviar de novo" onClick={() => tentar(e)}>
                <RotateCcw className="h-4 w-4" />
              </Button>
            )}
            {e.erro && e.estado !== "enviado" && <p className="w-full text-xs text-muted-foreground">{e.erro}</p>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// Abas Vídeos e Dark do Escritório (02/12/2026, Davi: "abaixo de Roteiros, Vídeos, com todo o fluxo de edição, igual o do
// Danilo; e o Dark, o que o Lauro cuida"). São os mesmos painéis dos agentes, abertos como página.
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog } from "@/components/ui/dialog";
import { DashDanilo } from "@/components/empresa/DashDanilo";
import { DashDark } from "@/components/empresa/DashDark";
import { EditorVideo, type EdicaoResumo } from "@/components/empresa/EditorVideo";
import { EscolherFormato } from "@/components/empresa/EscolherFormato";
import { ehDark, type MembroResumo } from "@/lib/empresa/visaoGeral";

const db = supabase as unknown as SupabaseClient;

function useIas(clienteId: string) {
  const [ias, setIas] = useState<MembroResumo[] | null>(null);
  useEffect(() => {
    let vivo = true;
    setIas(null);
    void db.from("membros").select("id, nome, funcao, setor_id, conta_id, eh_ia, link_ia").eq("cliente_id", clienteId).eq("eh_ia", true).eq("ativo", true)
      .then(({ data }) => { if (vivo) setIas((data ?? []) as MembroResumo[]); });
    return () => { vivo = false; };
  }, [clienteId]);
  return ias;
}
const carregando = <Loader2 className="mx-auto my-16 h-6 w-6 animate-spin text-muted-foreground" />;
const aviso = (t: string) => <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">{t}</p>;

export function VideosDoProjeto({ clienteId }: { clienteId: string }) {
  const ias = useIas(clienteId);
  const navigate = useNavigate();
  const [edicao, setEdicao] = useState<EdicaoResumo | null>(null);
  const fechar = useCallback(() => setEdicao(null), []);
  if (!ias) return carregando;
  const danilo = ias.find((m) => m.nome.trim().toLowerCase() === "danilo");
  if (!danilo) return aviso("Este escritório ainda não tem o Danilo (editor de vídeos). Adicione na equipe do Escritório.");
  return (
    <>
      {/* O painel usa título de janela: fica dentro de um Dialog que nunca abre nada. */}
      <Dialog>
        <DashDanilo key={clienteId} embutido aberto membro={danilo} escritorioId={clienteId} onFechar={() => {}}
          onConversar={() => navigate(`/clientes/${clienteId}?conversa=${danilo.id}`)}
          onAbrirEdicao={(e) => setEdicao(e)} />
      </Dialog>
      <EditorVideo edicao={edicao?.status === "escolher_formato" ? null : edicao} onFechar={fechar} />
      <EscolherFormato edicao={edicao?.status === "escolher_formato" ? edicao : null} onFechar={fechar} />
    </>
  );
}

export function DarkDoProjeto({ clienteId }: { clienteId: string }) {
  const ias = useIas(clienteId);
  const navigate = useNavigate();
  if (!ias) return carregando;
  const lauro = ias.find(ehDark);
  if (!lauro) return aviso("Este escritório ainda não tem o Lauro (vídeos dark). Adicione na equipe do Escritório.");
  return (
    <Dialog>
      <DashDark key={clienteId} embutido aberto membro={lauro} escritorioId={clienteId} onFechar={() => {}}
        onConversar={() => navigate(`/clientes/${clienteId}?conversa=${lauro.id}`)} />
    </Dialog>
  );
}

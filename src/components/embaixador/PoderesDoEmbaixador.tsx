// Na ficha do embaixador (30/11/2026): comissão, o que ele pode fazer e a cópia do quiz. Só o dono do projeto liga poder.
import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { confirmar } from "@/components/DialogosGlobais";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

const db = supabase as unknown as SupabaseClient;
interface Poderes { pode_ver_contatos: boolean; pode_editar_quiz: boolean; pode_whatsapp: boolean }
interface QuizOpc { id: string; slug: string; status: string; embaixador_id: string | null }

const ITENS: [keyof Poderes, string, string][] = [
  ["pode_ver_contatos", "Ver o contato dos leads dele", "WhatsApp, e-mail, @ e respostas do quiz de quem ele trouxe."],
  ["pode_editar_quiz", "Editar o quiz dele", "Só a cópia. Pagamento, links, cupom, WhatsApp e visual continuam seus."],
  ["pode_whatsapp", "Usar o WhatsApp do projeto", "Lê e responde só quem chegou primeiro pelo link dele. A mensagem sai pelo número do projeto."],
];

export function PoderesDoEmbaixador({ id, clienteId, nome, comissao, onMudou }: { id: string; clienteId: string; nome: string; comissao: number; onMudou: () => void }) {
  const [poderes, setPoderes] = useState<Poderes | null>(null);
  const [quizzes, setQuizzes] = useState<QuizOpc[]>([]);
  const [origem, setOrigem] = useState("");
  const [pct, setPct] = useState(String(comissao));
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    const [{ data: p }, { data: qs }] = await Promise.all([
      db.from("embaixadores").select("pode_ver_contatos, pode_editar_quiz, pode_whatsapp").eq("id", id).maybeSingle(),
      db.from("quizzes").select("id, slug, status, embaixador_id").eq("cliente_id", clienteId).neq("status", "cancelado").order("slug"),
    ]);
    setPoderes(p as Poderes | null);
    setQuizzes((qs ?? []) as QuizOpc[]);
  }, [id, clienteId]);
  useEffect(() => { void carregar(); }, [carregar]);
  useEffect(() => setPct(String(comissao)), [comissao]);

  const dele = quizzes.find((q) => q.embaixador_id === id);
  const origens = quizzes.filter((q) => !q.embaixador_id && q.status === "publicado");
  const escolhida = origem || origens[0]?.id || "";

  async function ligar(chave: keyof Poderes, valor: boolean) {
    if (!poderes) return;
    if (valor && chave === "pode_whatsapp" && !(await confirmar(`${nome} vai poder ler e enviar mensagens pelo WhatsApp do projeto para os contatos que trouxer. Liberar?`, { botao: "Liberar" }))) return;
    const n = { ...poderes, [chave]: valor };
    const { error } = await db.rpc("embaixador_permissoes", { p_id: id, p_contatos: n.pode_ver_contatos, p_quiz: n.pode_editar_quiz, p_whatsapp: n.pode_whatsapp });
    if (error) { toast.error(error.message); return; }
    setPoderes(n);
  }
  async function criarCopia() {
    setOcupado(true);
    const { data, error } = await db.rpc("embaixador_quiz_criar", { p_id: id, p_origem: escolhida });
    setOcupado(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Cópia criada em /quiz/${data as string}. O link já está na área dele.`);
    await carregar(); onMudou();
  }
  async function salvarComissao() {
    const v = Number(pct.replace(",", "."));
    if (!Number.isFinite(v) || v < 0 || v > 100) { toast.error("A comissão vai de 0 a 100%."); return; }
    if (!(await confirmar(`Mudar a comissão de ${nome} para ${v}%? O novo valor vale também para o cálculo das vendas antigas.`, { botao: "Mudar" }))) return;
    const { error } = await db.from("embaixadores").update({ comissao_pct: v }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Comissão atualizada"); onMudou();
  }

  if (!poderes) return <Loader2 className="h-4 w-4 animate-spin" />;
  return (
    <div className="space-y-3 rounded-lg border border-white/10 bg-white/5 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-white/70">Comissão (%)</span>
        <Input className="h-8 w-24" type="number" min={0} max={100} step="0.5" value={pct} onChange={(e) => setPct(e.target.value)} />
        <Button size="sm" variant="outline" disabled={Number(pct) === comissao} onClick={() => void salvarComissao()}>Salvar</Button>
      </div>
      {ITENS.map(([chave, titulo, texto]) => (
        <label key={chave} className="flex items-start gap-3 text-sm">
          <Switch checked={poderes[chave]} onCheckedChange={(v) => void ligar(chave, v)} />
          <span><span className="font-medium">{titulo}</span><span className="block text-xs text-white/60">{texto}</span></span>
        </label>
      ))}
      <div className="border-t border-white/10 pt-3 text-sm">
        {dele ? <p className="text-white/70">Quiz dele: <a className="font-mono text-violet-200 underline" href={`/quiz/${dele.slug}`} target="_blank" rel="noreferrer">/quiz/{dele.slug}</a>. Visitas e leads dessa cópia já ficam no nome dele.</p> : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-white/70">Criar a cópia a partir de</span>
            <select className="h-8 rounded-md border border-white/10 bg-white/5 px-2 text-sm text-white" value={escolhida} onChange={(e) => setOrigem(e.target.value)}>
              {origens.map((q) => <option key={q.id} value={q.id} className="text-black">{q.slug}</option>)}
            </select>
            <Button size="sm" disabled={!escolhida || ocupado} onClick={() => void criarCopia()}>{ocupado && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Criar cópia</Button>
          </div>
        )}
      </div>
    </div>
  );
}

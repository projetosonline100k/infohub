import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { Formato } from "./api";
import { CAMPOS, ESTILOS, type Campo } from "./campos";

export const ha = (d: string) => formatDistanceToNow(new Date(d), { locale: ptBR, addSuffix: true });
export const hora = (d: string, segundos = false) =>
  new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", ...(segundos && { second: "2-digit" }) });
export const mmss = (s: number | null) => (s == null ? "—" : `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`);
export const telefone = (t: string) => t.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
export const nomeDe = (p: { nome: string | null; telefone: string }) => p.nome || telefone(p.telefone);
export const nomeEstilo = (v: { estilo: string | null; pedido: string; formato_nome: string | null }) =>
  v.formato_nome ?? ESTILOS.find(([k]) => k === v.estilo)?.[1] ?? (/^1[.,]1/.test(v.pedido) ? "Edição 1.1 (sem fundo)" : "Formato a escolher");

// o formato e o estilo padrão da pessoa, junto dos outros ajustes
export const camposDa = (formatos: Formato[], prefs: Record<string, string>): Campo[] => [
  { chave: "formato", rotulo: "Formato padrão", opcoes: [["", "Perguntar a cada envio"], ...formatos.map((f): [string, string] => [f.id, f.nome])] },
  // só aparece quando a pessoa pediu um estilo na conversa, para dar para tirar
  ...(prefs.estilo ? [{ chave: "estilo", rotulo: "Estilo que ela pediu", opcoes: [["", "Nenhum"], ...ESTILOS] } as Campo] : []),
  ...CAMPOS,
];
// o que está guardado, em palavras
export const resumoPrefs = (p: Record<string, string>, formatos: Formato[]) => [
  ...camposDa(formatos, p).filter((c) => p[c.chave]).map((c) => `${c.rotulo}: ${c.opcoes.find(([v]) => v === p[c.chave])?.[1] ?? "não existe mais"}`),
  ...(p.instrucoes ? ["Tem regras fixas"] : []),
];
export const ajustesDe = (f: Formato) => [
  `Legenda: ${ESTILOS.find(([k]) => k === f.estilo)?.[1] ?? f.estilo}`,
  ...CAMPOS.filter((c) => f.preferencias[c.chave]).map((c) => `${c.rotulo}: ${c.opcoes.find(([v]) => v === f.preferencias[c.chave])?.[1]}`),
];
// os que aparecem para essa pessoa no WhatsApp
export const formatosDe = (todos: Formato[], conta: string) => todos.filter((f) => f.ativo && (!f.conta_id || f.conta_id === conta));

const ESTADOS: Record<string, { texto: string; cor: string }> = {
  aguardando_claude: { texto: "Esperando o Claude", cor: "bg-amber-500/15 text-amber-300" },
  aguardando_estilo: { texto: "Escolhendo formato", cor: "bg-amber-500/15 text-amber-300" },
  na_fila: { texto: "Na fila", cor: "bg-sky-500/15 text-sky-300" },
  editando: { texto: "Editando", cor: "bg-primary/20 text-violet-200" },
  enviando: { texto: "Enviando", cor: "bg-primary/20 text-violet-200" },
  pronto: { texto: "Entregue", cor: "bg-emerald-500/15 text-emerald-300" },
  erro: { texto: "Deu erro", cor: "bg-red-500/15 text-red-300" },
  cancelado: { texto: "Cancelado", cor: "bg-muted text-muted-foreground" },
  expirado: { texto: "Expirou", cor: "bg-muted text-muted-foreground" },
  repetido: { texto: "Repetido", cor: "bg-muted text-muted-foreground" },
};

export function Selo({ estado }: { estado: string }) {
  const e = ESTADOS[estado] ?? { texto: estado, cor: "bg-muted text-muted-foreground" };
  return <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", e.cor)}>{e.texto}</span>;
}

export function Barra({ valor, cor = "bg-primary", pulsa }: { valor: number; cor?: string; pulsa?: boolean }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full transition-[width] duration-700", cor, pulsa && "animate-pulse")} style={{ width: `${Math.min(100, Math.max(0, valor))}%` }} />
    </div>
  );
}

/** A hora de agora, atualizada de tempos em tempos (cronômetro do processo e "travou"). */
export function useAgora(cadaMs = 1000) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), cadaMs);
    return () => clearInterval(t);
  }, [cadaMs]);
  return agora;
}

export const falhou = (e: unknown, padrao = "Não deu certo") => toast.error(e instanceof Error ? e.message : padrao);

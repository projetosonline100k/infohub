// Avisos na área do embaixador (30/11/2026): gente nova no quiz, lead, venda e mensagem no WhatsApp, com os mesmos sons que o
// dono ouve. Vale com a página aberta (pode estar em outra aba); com a página fechada não há aviso.
import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { destravarSom, playConclusaoSound, playEntrouNoQuizSound, playMensagemWhatsappSound, playVendaSound } from "@/lib/assistant/sound";
import { leadsNovos, mensagensNovas, nadaVisto, quemComecou, vendasNovas, type ConversaAviso, type Evento, type VendaAviso } from "@/lib/embaixadorAvisos";
import { brl } from "@/lib/embaixador";

const db = supabase as unknown as SupabaseClient;
const DE_QUANTO_EM_QUANTO = 8_000;
type Tipo = "quiz" | "lead" | "venda" | "mensagem";
const TIPOS: [Tipo, string][] = [["quiz", "Alguém começou o quiz"], ["lead", "Lead novo"], ["venda", "Venda"], ["mensagem", "Mensagem no WhatsApp"]];
const SOM: Record<Tipo, () => void> = { quiz: playEntrouNoQuizSound, lead: playConclusaoSound, venda: playVendaSound, mensagem: () => void playMensagemWhatsappSound("passarinho") };
const CHAVE = "embaixador:avisos";
const ler = (): Record<Tipo, boolean> => {
  const tudo = { quiz: true, lead: true, venda: true, mensagem: true };
  try { return { ...tudo, ...(JSON.parse(localStorage.getItem(CHAVE) || "{}") as Partial<Record<Tipo, boolean>>) }; } catch { return tudo; }
};
const permissaoAtual = () => (typeof Notification === "undefined" ? "sem-suporte" : Notification.permission);

export function AvisosDoParceiro({ temQuiz, temWhatsapp }: { temQuiz: boolean; temWhatsapp: boolean }) {
  const [ligados, setLigados] = useState(ler);
  const [permissao, setPermissao] = useState<string>(permissaoAtual);
  const ligadosAgora = useRef(ligados);
  ligadosAgora.current = ligados;
  const visiveis = TIPOS.filter(([t]) => (t !== "quiz" && t !== "lead" ? true : temQuiz) && (t !== "mensagem" || temWhatsapp));

  // O navegador só deixa tocar som depois de um clique na página.
  useEffect(() => {
    const destravar = () => destravarSom();
    window.addEventListener("pointerdown", destravar, { once: true });
    window.addEventListener("keydown", destravar, { once: true });
    return () => { window.removeEventListener("pointerdown", destravar); window.removeEventListener("keydown", destravar); };
  }, []);

  useEffect(() => {
    let vivo = true, buscando = false, passoMinimo = 0;
    const visto = nadaVisto();
    const avisar = (tipo: Tipo, titulo: string, texto?: string) => {
      if (!ligadosAgora.current[tipo]) return;
      SOM[tipo]();
      toast.info(titulo, { description: texto, duration: 8_000 });
      if (document.hidden && permissaoAtual() === "granted") {
        try { new Notification(titulo, { body: texto, tag: `embaixador-${tipo}` }); } catch { /* celular: fica o aviso na página */ }
      }
    };
    const buscar = async () => {
      if (buscando) return;
      buscando = true;
      try {
        if (temQuiz) {
          if (!passoMinimo) {
            const { data } = await db.rpc("embaixador_quiz");
            passoMinimo = (data as { estrutura?: { intro?: { pular?: boolean } } } | null)?.estrutura?.intro?.pular ? 2 : 1;
          }
          const { data, error } = await db.rpc("embaixador_funil", { p_desde: new Date(Date.now() - 15 * 60_000).toISOString() });
          const d = data as { eventos: Evento[]; leads: { id: string; nome: string | null }[] } | null;
          if (vivo && !error && d) {
            const n = quemComecou(visto, d.eventos, passoMinimo);
            if (n) avisar("quiz", n === 1 ? "Alguém começou o seu quiz!" : `${n} pessoas começaram o seu quiz!`);
            for (const l of leadsNovos(visto, d.leads).slice(0, 3)) avisar("lead", "Lead novo!", l.nome || "Sem nome");
          }
        }
        const v = await db.rpc("embaixador_vendas", { p_limite: 100 });
        if (vivo && !v.error) for (const x of vendasNovas(visto, (v.data ?? []) as VendaAviso[]).slice(0, 3)) avisar("venda", `Venda! ${brl(Number(x.valor))}`, `Sua comissão: ${brl(Number(x.comissao))}`);
        if (temWhatsapp) {
          const w = await db.rpc("embaixador_wa_conversas");
          if (vivo && !w.error) for (const c of mensagensNovas(visto, (w.data ?? []) as ConversaAviso[]).slice(0, 3)) avisar("mensagem", `Mensagem de ${c.nome}`, c.ultima_texto || "Abra o WhatsApp para ver");
        }
      } catch { /* sem internet: tenta na próxima volta */ } finally { buscando = false; }
    };
    void buscar();
    const t = window.setInterval(() => void buscar(), DE_QUANTO_EM_QUANTO);
    return () => { vivo = false; window.clearInterval(t); };
  }, [temQuiz, temWhatsapp]);

  const mudar = (t: Tipo, v: boolean) => {
    const n = { ...ligados, [t]: v };
    setLigados(n);
    try { localStorage.setItem(CHAVE, JSON.stringify(n)); } catch { /* vale até recarregar */ }
    if (v) { destravarSom(); SOM[t](); }
  };
  const algum = visiveis.some(([t]) => ligados[t]);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 hover:text-white">{algum ? <Bell className="mr-1.5 h-4 w-4" /> : <BellOff className="mr-1.5 h-4 w-4" />}Avisos</Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        {visiveis.map(([t, r]) => <label key={t} className="flex items-center justify-between gap-3 text-sm">{r}<Switch checked={ligados[t]} onCheckedChange={(v) => mudar(t, v)} /></label>)}
        {permissao === "default" && <Button size="sm" className="w-full" onClick={() => { destravarSom(); void Notification.requestPermission().then(setPermissao); }}>Avisar também fora desta aba</Button>}
        <p className="text-xs text-muted-foreground">{permissao === "denied" ? "O navegador está bloqueando as notificações deste site. " : ""}Deixe esta página aberta: com ela fechada não chega aviso. Ao ligar um item você ouve o som dele.</p>
      </PopoverContent>
    </Popover>
  );
}

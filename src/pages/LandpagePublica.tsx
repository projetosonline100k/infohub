import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { LandpageRender, type EventoLandpage } from "@/components/landpage/LandpageRender";
import type { LeadLandpage } from "@/components/landpage/PopupPlanos";
import { separarAfiliado, utmDoLinkDeAfiliado } from "@/lib/landpage/linkAfiliado";
import { utmDaUrl } from "@/lib/quiz/utm";
import { eventoPixel, iniciarPixels } from "@/lib/quiz/pixels";
import type { ConfigLandpage } from "@/lib/landpage/landpage";

// /p/<slug> — a land page publicada, aberta para qualquer pessoa (sem login). Visita, play do vídeo e clique no botão entram por RPC.
export default function LandpagePublica() {
  const { slug = "" } = useParams();
  // (21/12, velocidade) o servidor já entrega a página dentro do HTML (api/p.js): desenha sem esperar a ida ao banco
  const pre = (window as unknown as { __lpPre?: { slug?: string; dados?: { nome: string; config: ConfigLandpage } } }).__lpPre;
  const dadosPre = pre && pre.slug === slug && pre.dados?.config?.blocos?.length ? pre.dados : null;
  const [pagina, setPagina] = useState<{ nome: string; config: ConfigLandpage } | null>(dadosPre);
  const [carregando, setCarregando] = useState(!dadosPre);
  const sessao = useRef(crypto.randomUUID());
  const utm = useRef(utmDaUrl(window.location.search));
  const pagina_slug = useRef(slug);   // no link de afiliado, é o endereço da página sem o nome dele

  const evento = useCallback((tipo: "visita" | EventoLandpage) => {
    // .then(): o builder do Supabase só envia a chamada quando alguém consome o resultado
    void supabase.rpc("landpage_evento" as never, { p_slug: pagina_slug.current, p_sessao: sessao.current, p_tipo: tipo, p_utm: utm.current } as never).then(() => undefined);
  }, [slug]);

  // Pixel da Meta (e os outros, se houver): ids em `config.pixels`. Visita = PageView, contato = Lead, ida ao checkout = InitiateCheckout.
  const pixels = pagina?.config.pixels;
  useEffect(() => { if (pixels) iniciarPixels(pixels); }, [pixels]);
  const checkout = useCallback(() => eventoPixel(pixels, "cta"), [pixels]);

  // Contato do "Ver planos": grava no primeiro passo e de novo com o plano escolhido (mesma sessão, mesma linha).
  const contato = useCallback((l: LeadLandpage) => {
    if (!l.plano) eventoPixel(pixels, "lead");
    void supabase.rpc("landpage_lead" as never, { p_slug: pagina_slug.current, p_sessao: sessao.current, p_nome: l.nome, p_email: l.email, p_whatsapp: l.whatsapp, p_plano: l.plano ?? null, p_utm: utm.current } as never)
      .then(({ error }) => { if (error) console.error("Contato da land page não foi gravado", error.message); });
  }, [slug, pixels]);

  useEffect(() => {
    const buscar = async (endereco: string) => {
      if (dadosPre && endereco === slug) return dadosPre;
      const { data } = await supabase.rpc("landpage_publica" as never, { p_slug: endereco } as never);
      return data as { nome: string; config: ConfigLandpage } | null;
    };
    void (async () => {
      let p = await buscar(slug);
      pagina_slug.current = slug;
      const link = p ? null : separarAfiliado(slug);
      if (link) {
        p = await buscar(link.pagina);
        if (p) { pagina_slug.current = link.pagina; utm.current = utmDoLinkDeAfiliado(utmDaUrl(window.location.search), link.codigo); }
      }
      setPagina(p?.config?.blocos?.length ? p : null);
      setCarregando(false);
      if (p?.nome) document.title = p.nome;
      if (p?.config?.blocos?.length) evento("visita");
    })();
  }, [slug, evento]);

  if (carregando) return <div className="flex min-h-[100dvh] items-center justify-center bg-[#0b0b0f]"><Loader2 className="h-5 w-5 animate-spin text-white/50" /></div>;
  if (!pagina) return <div className="flex min-h-[100dvh] items-center justify-center bg-[#0b0b0f] p-6 text-center text-sm text-white/60">Esta página não está disponível.</div>;
  return <div className={pagina.config.escuro === false ? "min-h-[100dvh] bg-white" : "min-h-[100dvh] bg-[#0b0b0f]"}><LandpageRender config={pagina.config} utm={utm.current} onEvento={evento} onLead={contato} onCheckout={checkout} className="max-w-5xl" /></div>;
}

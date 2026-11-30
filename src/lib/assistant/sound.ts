// Som de conclusão (item 7) — não existe nenhum arquivo de áudio no
// projeto, então sintetizo um "chime" curto (duas notas, sine, com
// envelope de volume) via Web Audio API em vez de depender de um asset
// binário. Fica isolado nesta função só — trocar por um .mp3 de verdade
// depois é uma troca pequena e local, sem mexer em quem chama isso.
let audioContext: AudioContext | null = null;

function obterAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!audioContext) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioContext = new Ctor();
    }
    if (audioContext.state === "suspended") void audioContext.resume();
    return audioContext;
  } catch {
    return null;
  }
}

function tocarNota(ctx: AudioContext, frequenciaHz: number, inicioSegundos: number, duracaoSegundos: number, volume: number) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = frequenciaHz;
  gain.gain.setValueAtTime(0, inicioSegundos);
  gain.gain.linearRampToValueAtTime(volume, inicioSegundos + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, inicioSegundos + duracaoSegundos);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(inicioSegundos);
  osc.stop(inicioSegundos + duracaoSegundos + 0.05);
}

// Discreto de propósito: duas notas curtas (A5 → E6), ~0.3s no total,
// volume baixo. Chamado só se "Sons do Atlas" estiver ligado (ver
// useJarvisConfig.ts).
export function playConclusaoSound(): void {
  const ctx = obterAudioContext();
  if (!ctx) return;
  const agora = ctx.currentTime;
  tocarNota(ctx, 880, agora, 0.18, 0.08);
  tocarNota(ctx, 1318.5, agora + 0.09, 0.22, 0.07);
}

// Venda (20/11, Davi: "como fez essa venda, preciso que saia um som no sistema" e "quero a venda da Kiwify que uma vez eu subi"):
// toca a gravação dele (public/sons/venda.wav, o "vendaaa.WAV" dos Downloads). Se não carregar, cai na "caixa registradora" sintetizada.
export function playVendaSound(): void {
  try {
    const audio = new Audio("/sons/venda.wav");
    audio.volume = 0.9;
    void audio.play().catch(() => vendaSintetizada());
  } catch {
    vendaSintetizada();
  }
}

// Reserva: um toque de sino curto e um arpejo subindo (C6 → E6 → G6 → C7).
function vendaSintetizada(): void {
  const ctx = obterAudioContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  tocarNota(ctx, 2093, t, 0.12, 0.12);
  tocarNota(ctx, 1046.5, t + 0.1, 0.35, 0.16);
  tocarNota(ctx, 1318.5, t + 0.2, 0.35, 0.16);
  tocarNota(ctx, 1568, t + 0.3, 0.35, 0.16);
  tocarNota(ctx, 2093, t + 0.42, 0.7, 0.18);
}

/** Libera o áudio: o navegador só toca depois que a pessoa clica ou digita na página. */
export function destravarSom(): void {
  obterAudioContext();
}

// Gente nova no quiz (27/11): "plim-plim" de campainha, bem diferente do som de venda.
export function playEntrouNoQuizSound(): void {
  const ctx = obterAudioContext();
  if (!ctx) return;
  const t = ctx.currentTime;
  tocarNota(ctx, 987.8, t, 0.22, 0.22);
  tocarNota(ctx, 1480, t + 0.16, 0.45, 0.24);
}

// Mensagem no WhatsApp do projeto (30/11, Davi: "o som tem que ser específico só dele" e depois "3 opções, uma do próprio
// WhatsApp"). A escolha fica neste navegador.
// `assovio`: o volume se mantém durante a subida/descida (um assovio não some no meio como um sino).
type Nota = readonly [inicio: number, duracao: number, de: number, ate: number, volume: number, onda: "sine" | "triangle", assovio?: boolean];
const SINTETIZADOS: Record<"passarinho" | "bolhas" | "marimba", readonly Nota[]> = {
  // passarinho assoviando: dois pios curtos, um assovio que sobe e a cauda que desce
  passarinho: [[0, 0.075, 2300, 3500, 0.2, "sine", true], [0.12, 0.075, 2300, 3500, 0.2, "sine", true],
               [0.26, 0.17, 1900, 3800, 0.24, "sine", true], [0.43, 0.16, 3800, 2500, 0.22, "sine", true]],
  // duas "bolhas" que sobem e um brilho agudo no fim
  bolhas: [[0, 0.09, 380, 920, 0.32, "sine"], [0.12, 0.09, 470, 1150, 0.32, "sine"], [0.27, 0.38, 1760, 1760, 0.2, "triangle"]],
  // três toques de madeira subindo
  marimba: [[0, 0.22, 523.25, 523.25, 0.34, "triangle"], [0.13, 0.22, 783.99, 783.99, 0.32, "triangle"], [0.26, 0.45, 1046.5, 1046.5, 0.34, "triangle"],
            [0, 0.07, 2093, 2093, 0.06, "sine"], [0.13, 0.07, 3136, 3136, 0.05, "sine"], [0.26, 0.09, 4186, 4186, 0.05, "sine"]],
};
export type SomDoWhatsapp = "passarinho" | "whatsapp" | "bolhas" | "marimba";
export const SONS_DO_WHATSAPP: { id: SomDoWhatsapp; nome: string; descricao: string }[] = [
  { id: "passarinho", nome: "Passarinho", descricao: "Um passarinho assoviando." },
  { id: "whatsapp", nome: "Do próprio WhatsApp", descricao: "O toque de mensagem do WhatsApp deste Mac." },
  { id: "bolhas", nome: "Bolhas", descricao: "Duas bolhas subindo e um brilho no fim." },
  { id: "marimba", nome: "Marimba", descricao: "Três toques de madeira subindo." },
];
const CHAVE_SOM = "hub:som-whatsapp";
export function somEscolhido(): SomDoWhatsapp {
  try { const v = localStorage.getItem(CHAVE_SOM); if (SONS_DO_WHATSAPP.some((s) => s.id === v)) return v as SomDoWhatsapp; } catch { /* sem storage */ }
  return "passarinho";   // escolha do Davi (30/11)
}
export function escolherSom(id: SomDoWhatsapp): void {
  try { localStorage.setItem(CHAVE_SOM, id); } catch { /* sem storage: vale até recarregar */ }
}

// O toque do WhatsApp é um arquivo copiado do app instalado, que só existe neste Mac (public/sons/local, fora do git).
let toqueOriginal: AudioBuffer | null = null;
let carregando: Promise<boolean> | null = null;
export function carregarToqueDoWhatsapp(): Promise<boolean> {
  if (toqueOriginal) return Promise.resolve(true);
  carregando ??= (async () => {
    const ctx = obterAudioContext();
    if (!ctx) return false;
    const r = await fetch("/sons/local/whatsapp-original.m4a");
    if (!r.ok || (r.headers.get("content-type") ?? "").includes("text/html")) return false;   // no site publicado o arquivo não existe
    toqueOriginal = await ctx.decodeAudioData(await r.arrayBuffer());
    return true;
  })().catch(() => false).then((ok) => { if (!ok) carregando = null; return ok; });
  return carregando;
}

/** Toca o som escolhido (ou o pedido). Devolve false quando o navegador ainda não liberou o áudio: aí vale o som do computador. */
export function playMensagemWhatsappSound(qual: SomDoWhatsapp = somEscolhido()): boolean {
  const ctx = obterAudioContext();
  if (!ctx || ctx.state !== "running") return false;
  if (qual === "whatsapp") {
    if (toqueOriginal) {
      const fonte = ctx.createBufferSource();
      fonte.buffer = toqueOriginal;
      fonte.connect(ctx.destination);
      fonte.start();
      return true;
    }
    void carregarToqueDoWhatsapp();   // fica pronto para a próxima; esta sai com as bolhas
  }
  const agora = ctx.currentTime;
  for (const [inicio, duracao, de, ate, volume, onda, assovio] of SINTETIZADOS[qual === "whatsapp" ? "bolhas" : qual]) {
    const t = agora + inicio;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = onda;
    osc.frequency.setValueAtTime(de, t);
    if (ate !== de) osc.frequency.exponentialRampToValueAtTime(ate, t + duracao);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    if (assovio) gain.gain.setValueAtTime(volume, t + duracao * 0.75);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duracao);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duracao + 0.05);
  }
  return true;
}

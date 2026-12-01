import { MessageCircle, X } from "lucide-react";

/** Cartão de notificação de mensagem do WhatsApp, no alto da tela: clicar abre a conversa, o X só fecha. */
export function CartaoAvisoWhatsapp({ quem, corpo, aoAbrir, aoFechar }: { quem: string; corpo: string; aoAbrir: () => void; aoFechar: () => void }) {
  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-2xl sm:w-[356px]">
      <button type="button" onClick={aoAbrir} aria-label={`Abrir a conversa com ${quem}`}
        className="flex w-full items-start gap-3 p-3 pr-9 text-left transition-colors hover:bg-muted/50">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#25D366] text-white">
          <MessageCircle className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium text-muted-foreground">WhatsApp · agora</span>
          <span className="block truncate text-sm font-semibold">{quem}</span>
          <span className="line-clamp-2 break-words text-[13px] leading-snug text-muted-foreground">{corpo}</span>
        </span>
      </button>
      <button type="button" onClick={aoFechar} aria-label="Fechar aviso"
        className="absolute right-2 top-2 rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

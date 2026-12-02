import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import fs from "fs";

// O Davi perdeu o que estava escrevendo porque a página recarregou sozinha (30/11). O Hub aberto neste Mac é este servidor:
// ele recarregava quando o servidor reiniciava, quando mudava o tsconfig de uma cópia de outra sessão (.claude/worktrees) ou
// quando o código mudava. Agora nada recarrega sozinho; o código novo entra com ⌘R. Para voltar: HUB_RECARREGAR=1 npm run dev.
const recargaAutomatica = process.env.HUB_RECARREGAR === "1";
const semRecargaSozinha = {
  name: "sem-recarga-sozinha",
  apply: "serve" as const,
  transform(code: string, id: string) {
    if (!id.includes("vite/dist/client/client.mjs")) return null;
    return code.replaceAll("location.reload()", 'console.info("[hub] a página não recarrega sozinha; use ⌘R")');
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: recargaAutomatica ? undefined : false,
    watch: { ignored: ["**/.claude/**"] },
  },
  plugins: [
    react(),
    // no `npm run dev`, /zapcut abre a mesma página que a Vercel entrega nesse endereço
    { name: "zapcut-local", apply: "serve" as const, configureServer(srv) { srv.middlewares.use((req, _res, next) => { if (/^\/zapcut\/?(\?.*)?$/.test(req.url || "")) req.url = "/zapcut.html"; next(); }); } },
    mode === "development" && componentTagger(),
    !recargaAutomatica && semRecargaSozinha,
    // Os sprites gratuitos do protótipo em pixel art (public/escritorio-pixel) têm licença não comercial:
    // servem só no `npm run dev` e nunca entram no build (web ou app).
    {
      name: "sem-sprites-do-prototipo",
      apply: "build" as const,
      closeBundle() {
        fs.rmSync(path.resolve(__dirname, "dist/escritorio-pixel"), { recursive: true, force: true });
      },
    },
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));

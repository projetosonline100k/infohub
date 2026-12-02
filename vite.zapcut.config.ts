import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// ZapCut é um produto à parte: build próprio (zapcut.html), depois do Hub e na mesma pasta dist.
// Separado também porque os dois juntos num build só estouravam a memória.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: { emptyOutDir: false, assetsDir: "zapcut-assets", rollupOptions: { input: path.resolve(__dirname, "zapcut.html") } },
});

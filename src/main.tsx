import { createRoot } from "react-dom/client";
import "./index.css";
import { ErroNaTela, registrarErroTela } from "./components/ErroNaTela";
import { CHAVES_APARENCIA, aplicarAparencia, lerAparencia } from "./lib/aparencia/aparencia";

const raiz = createRoot(document.getElementById("root")!);

// Aparência (claro/escuro, tema visual e cor de destaque) em todas as janelas (23/10: a janela da Agenda/Notas
// não seguia o app). Aplica a salva antes de desenhar (sem piscar) e acompanha quando muda em outra janela.
aplicarAparencia(lerAparencia());
window.addEventListener("storage", (e) => { if (e.key && CHAVES_APARENCIA.includes(e.key)) aplicarAparencia(lerAparencia()); });

// Aviso do Atlas (janelinha que abre e fecha a cada aviso): só a página dele, sem o app, o login
// nem o cliente do Supabase — várias abrindo juntas disputavam a renovação do login com as outras
// janelas e o Escritório ficava carregando para sempre (20/10).
if (/^\/quiz(-previa)?\//.test(window.location.pathname)) {
  // Quiz público: entrada enxuta, sem o app (nem canais ao vivo, login ou janelas do desktop).
  void import("./QuizApp").then(({ default: QuizApp }) => raiz.render(<QuizApp />));
} else if (/^\/p\/[^/]+\/?$/.test(window.location.pathname)) {
  // Página aberta (landpage) publicada: mesma entrada enxuta do quiz, sem o app (login, painel, janelas do desktop).
  void import("./LandpageApp").then(({ default: LandpageApp }) => raiz.render(<LandpageApp />));
} else if (window.location.pathname === "/aviso") {
  void import("./pages/AvisoWindow").then(({ default: AvisoWindow }) => raiz.render(<AvisoWindow />));
} else {
  void import("./lib/realtimeCanais");
  void Promise.all([import("./App.tsx"), import("./lib/desktop/desfazer"), import("./lib/workspace/sessao")])
    .then(([{ default: App }, { ligarDesfazerDoMenu }, { restaurarRotaInicial }]) => {
      void ligarDesfazerDoMenu();
      // Reabre na guia em que o Davi estava (só a janela principal do app do Mac).
      restaurarRotaInicial();
      window.addEventListener("error", (e) => registrarErroTela("erro-js", e.error ?? e.message));
      window.addEventListener("unhandledrejection", (e) => registrarErroTela("erro-promessa", e.reason));
      raiz.render(<ErroNaTela><App /></ErroNaTela>);
    });
}

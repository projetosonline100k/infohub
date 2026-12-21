import { BrowserRouter, Route, Routes } from "react-router-dom";
import LandpagePublica from "./pages/LandpagePublica";

/** Só a página aberta (/p/...): quem abre não baixa o app inteiro (login, painel, editores), igual ao quiz. */
export default function LandpageApp() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/p/:slug" element={<LandpagePublica />} />
      </Routes>
    </BrowserRouter>
  );
}

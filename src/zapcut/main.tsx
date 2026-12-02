import { createRoot } from "react-dom/client";
import ZapCut from "./ZapCut";
import "./zapcut.css";

// Entrada própria (zapcut.html): o ZapCut é um produto à parte e não carrega nada do Hub (nem login, nem telas).
createRoot(document.getElementById("zapcut")!).render(<ZapCut />);

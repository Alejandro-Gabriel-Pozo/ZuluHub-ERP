import type { ReactNode } from "react";
import "../../../ui/tokens.css";

// Superficie SITIO (dominio propio de una empresa): pública, sin sesión y sin cookies. Sin metadatos estáticos: los arma la página.
export default function LayoutDelSitio({ children }: { children: ReactNode }) {
  return children;
}

"use client";

import { useEffect } from "react";
import { Aviso, type PropsDeAviso } from "../componentes/Aviso";

/**
 * Un aviso que llegó marcado en la dirección (`?marca=…`). Al mostrarse saca la marca sin navegar, así que se ve UNA vez por visita: recargar o volver a la pantalla ya no lo repite. El texto llega resuelto: la UI no
 * inventa textos.
 */
export function AvisoDeUnaVez({
  texto,
  marca,
  tono,
}: Readonly<{ texto: string; marca: string; tono: PropsDeAviso["tono"] }>) {
  useEffect(() => {
    const direccion = new URL(window.location.href);
    if (!direccion.searchParams.has(marca)) return;
    direccion.searchParams.delete(marca);
    window.history.replaceState(
      null,
      "",
      `${direccion.pathname}${direccion.search}${direccion.hash}`,
    );
  }, [marca]);
  return <Aviso tono={tono}>{texto}</Aviso>;
}

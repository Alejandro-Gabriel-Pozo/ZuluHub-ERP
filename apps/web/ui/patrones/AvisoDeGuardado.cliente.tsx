"use client";

import { useEffect } from "react";
import { Aviso } from "../componentes/Aviso";
import { PARAMETRO_DE_GUARDADO } from "./guardado";

/**
 * «Guardado», con el aviso de éxito de siempre (`role="status"`: se anuncia sin robar el foco). Al mostrarse saca la marca `?guardado=1` de la dirección sin navegar, así que se ve UNA vez por visita:
 * recargar o volver a la pantalla ya no lo repite. El texto llega resuelto: la UI no inventa textos.
 */
export function AvisoDeGuardado({ texto }: Readonly<{ texto: string }>) {
  useEffect(() => {
    const direccion = new URL(window.location.href);
    if (!direccion.searchParams.has(PARAMETRO_DE_GUARDADO)) return;
    direccion.searchParams.delete(PARAMETRO_DE_GUARDADO);
    window.history.replaceState(
      null,
      "",
      `${direccion.pathname}${direccion.search}${direccion.hash}`,
    );
  }, []);
  return <Aviso tono="exito">{texto}</Aviso>;
}

"use client";

import { useEffect, useState } from "react";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { FORMA_DEL_ANCLA } from "./ancla-del-movimiento";

/**
 * Al llegar a la ficha apuntando a un movimiento (`#mov-…`): la fila queda a la vista y recibe el foco (no alcanza con un color), y aparece «Volver», que regresa a donde se estaba.
 * Si esa fila no está, la ficha queda como siempre, sin aviso.
 */
export function LlegadaAlMovimiento() {
  const [hayAdondeVolver, setHayAdondeVolver] = useState(false);
  useEffect(() => {
    const ancla = FORMA_DEL_ANCLA.exec(window.location.hash)?.[1];
    const fila = ancla === undefined ? null : document.getElementById(ancla);
    if (fila === null) return;
    fila.scrollIntoView({ block: "center" });
    fila.focus({ preventScroll: true });
    // La dirección del navegador solo se conoce acá, después de dibujar.
    setHayAdondeVolver(window.history.length > 1);
  }, []);
  return hayAdondeVolver ? (
    <VolverConPalabra
      alTocar={() => {
        window.history.back();
      }}
    />
  ) : null;
}

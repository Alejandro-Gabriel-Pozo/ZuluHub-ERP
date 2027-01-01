"use client";

import { useEffect } from "react";
import { FORMA_DEL_ANCLA } from "./ancla-del-movimiento";

/**
 * Al llegar a la ficha apuntando a un movimiento (`#mov-…`): la fila queda a la vista y recibe el foco (no alcanza con un color). Si esa fila no está, la ficha queda como siempre, sin aviso.
 * Volver a la factura lo hace el «Volver» del título (`ui/navegacion/volver.ts`, con `?factura=`): uno solo.
 */
export function LlegadaAlMovimiento() {
  useEffect(() => {
    const ancla = FORMA_DEL_ANCLA.exec(window.location.hash)?.[1];
    const fila = ancla === undefined ? null : document.getElementById(ancla);
    if (fila === null) return;
    fila.scrollIntoView({ block: "center" });
    fila.focus({ preventScroll: true });
  }, []);
  return null;
}

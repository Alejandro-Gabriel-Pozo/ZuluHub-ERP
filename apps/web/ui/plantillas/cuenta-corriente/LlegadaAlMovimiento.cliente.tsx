"use client";

import { useEffect, useSyncExternalStore } from "react";
import { VolverConPalabra } from "../../componentes/VolverConPalabra";
import { FORMA_DEL_ANCLA } from "./ancla-del-movimiento";

/** La fila a la que apunta la dirección, o `null`. */
const filaApuntada = (): HTMLElement | null => {
  const ancla = FORMA_DEL_ANCLA.exec(window.location.hash)?.[1];
  return ancla === undefined ? null : document.getElementById(ancla);
};

const sinCambios = () => () => undefined;

/**
 * Al llegar a la ficha apuntando a un movimiento (`#mov-…`): la fila queda a la vista y recibe el foco (no alcanza con un color), y aparece «Volver», que regresa a donde se estaba.
 * Si esa fila no está, la ficha queda como siempre, sin aviso.
 */
export function LlegadaAlMovimiento() {
  // La dirección del navegador solo se conoce en él: el servidor nunca dibuja «Volver».
  const hayAdondeVolver = useSyncExternalStore(
    sinCambios,
    () => filaApuntada() !== null && window.history.length > 1,
    () => false,
  );
  useEffect(() => {
    const fila = filaApuntada();
    if (fila === null) return;
    fila.scrollIntoView({ block: "center" });
    fila.focus({ preventScroll: true });
  }, []);
  return hayAdondeVolver ? (
    <VolverConPalabra
      alTocar={() => {
        window.history.back();
      }}
    />
  ) : null;
}

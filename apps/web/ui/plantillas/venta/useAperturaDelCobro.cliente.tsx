"use client";

import { useEffect, useRef } from "react";
import {
  ESPERA_ANTES_DE_CONFIRMAR_MS,
  useEsperaDeConfirmacion,
} from "../../patrones/useEsperaTrasElAviso";

/** Tras abrir el cobro, un toque en «Cobrar» se ignora este rato: el segundo toque de un doble toque no cobra solo (decisión 171, `venta-rapida-v4.html:478`). */
export const ESPERA_AL_ABRIR_EL_COBRO_MS = ESPERA_ANTES_DE_CONFIRMAR_MS;

/**
 * Lo que la venta necesita al abrir y cerrar la vista de cobro: la espera de apertura (una guarda síncrona, no estado) y el foco, que vuelve al botón «Cobrar» de la barra al volver a la cuenta.
 * Previene: que un doble toque en «Cobrar» de la barra cobre solo. Chequeo: `PantallaDeVentaRapida.cobrar.test.tsx` (doble toque).
 */
export function useAperturaDelCobro(cobrando: boolean, abrir: () => void) {
  const { enEspera: esperaAlAbrirElCobro, empezar } = useEsperaDeConfirmacion();
  const envolturaDeCobrar = useRef<HTMLDivElement>(null);
  const yaCobro = useRef(false);

  useEffect(() => {
    if (cobrando) {
      yaCobro.current = true;
      return;
    }
    if (yaCobro.current) envolturaDeCobrar.current?.querySelector("button")?.focus();
  }, [cobrando]);

  const abrirElCobro = () => {
    empezar();
    abrir();
  };

  return { esperaAlAbrirElCobro, envolturaDeCobrar, abrirElCobro };
}

"use client";

import { useEffect, useRef, useState } from "react";
import type { ProductoDeLaVenta } from "./modelo-de-venta-rapida";

/** Tras cerrar la hoja se ignora un segundo toque sobre un producto: evita abrirla dos veces con un doble toque (decisión 171 y maqueta v4). */
const ESPERA_TRAS_CERRAR_LA_HOJA_MS = 500;

/** La hoja del producto de la venta rápida: cuál está abierta y la espera tras cerrarla (vive aparte para que la pantalla no pase el tope de líneas por archivo). */
export function useHojaDelProducto() {
  const [abierto, setAbierto] = useState<ProductoDeLaVenta | null>(null);
  const hojaBloqueada = useRef(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (temporizador.current !== null) clearTimeout(temporizador.current);
    },
    [],
  );

  return {
    abierto,
    abrirHoja: (producto: ProductoDeLaVenta) => {
      if (hojaBloqueada.current) return;
      setAbierto(producto);
    },
    cerrarHoja: () => {
      hojaBloqueada.current = true;
      if (temporizador.current !== null) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => {
        hojaBloqueada.current = false;
      }, ESPERA_TRAS_CERRAR_LA_HOJA_MS);
      setAbierto(null);
    },
  };
}

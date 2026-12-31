"use client";

import { useRef } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { LineaElegida } from "../venta/HojaDeProducto.cliente";
import {
  agregarALaCuenta,
  CONFIRMACION_VENTA_A_CERO,
  pedidoDeCotizacion,
} from "../venta/modelo-de-la-cuenta";

const nuevoId = (): string => crypto.randomUUID();

/** Corre una acción de la pantalla con su guarda de «un pedido a la vez» (la de `PantallaDeLaMesa`). */
type Ejecutar = <R>(
  accion: (pedido: unknown) => Promise<Respuesta<R>>,
  pedido: unknown,
  alTerminar: (dato: R) => void,
) => Promise<void>;

/**
 * «Agregar» un producto a la cuenta de la mesa (extraído de `PantallaDeLaMesa` por el tope de líneas). El intento de agregar: repetir exactamente lo mismo (tras un corte de red, por ejemplo) reutiliza el
 * id de la línea, así el servidor no la duplica; otra elección, o la misma con otra nota, es otro intento (otro id de línea).
 */
export function useAgregarAlPedido(
  cuentaId: string | null,
  agregarAccion: (pedido: unknown) => Promise<Respuesta<unknown>>,
  ejecutar: Ejecutar,
  recargar: () => void,
) {
  const intento = useRef<Readonly<{ para: string; lineaId: string }> | null>(null);
  return (linea: LineaElegida) => {
    if (cuentaId === null) return;
    const [pedido] = pedidoDeCotizacion(agregarALaCuenta([], linea)).lineas;
    if (pedido === undefined) return;
    // La nota (si la hay) viaja con la línea.
    const nota = linea.nota === undefined ? {} : { nota: linea.nota };
    // Una línea a $ 0 solo entra confirmada (la mesa la preguntó antes de llegar acá).
    const cero = linea.confirmaCero ? { confirmaciones: [CONFIRMACION_VENTA_A_CERO] } : {};
    const para = JSON.stringify([cuentaId, pedido, nota]);
    if (intento.current === null || intento.current.para !== para) {
      intento.current = { para, lineaId: nuevoId() };
    }
    const lineaId = intento.current.lineaId;
    void ejecutar(agregarAccion, { ...pedido, ...nota, ...cero, cuentaId, lineaId }, () => {
      intento.current = null;
      recargar();
    });
  };
}

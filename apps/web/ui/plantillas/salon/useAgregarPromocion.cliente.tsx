"use client";

import { useRef } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { PromocionElegida, PromocionParaLaVenta } from "../venta/modelo-de-venta-de-promocion";
import type { TextosDeVentaDePromocion } from "../venta/textos-de-venta-de-promocion";

type Ejecutar = <R>(
  accion: (pedido: unknown) => Promise<Respuesta<R>>,
  pedido: unknown,
  alTerminar: (dato: R) => void,
) => Promise<void>;

/** Las promociones que ofrece la mesa: lo que el servidor deja vender hoy, sus textos y la acción de servidor que las agrega. */
export type PromocionesDeLaMesa = Readonly<{
  lista: readonly PromocionParaLaVenta[];
  textos: TextosDeVentaDePromocion;
  accion: (pedido: unknown) => Promise<Respuesta<unknown>>;
}>;

/**
 * «Agregar» una promoción a la cuenta de la mesa (E8-T10, PR-E1b), con el mismo cuidado que un producto: repetir exactamente lo mismo (tras un corte de red) reutiliza el id de la línea, así el servidor
 * no la duplica; otra elección es otro intento (otro id de línea). El precio no viaja: es el del combo en el catálogo. Devuelve lo que necesita la lista de la mesa, o `undefined` si no hay promociones.
 */
export function useAgregarPromocion(
  cuentaId: string | null,
  promociones: PromocionesDeLaMesa | undefined,
  ejecutar: Ejecutar,
  recargar: () => void,
) {
  const intento = useRef<Readonly<{ para: string; lineaId: string }> | null>(null);
  if (promociones === undefined) return undefined;
  const alAgregar = (elegida: PromocionElegida) => {
    if (cuentaId === null) return;
    const pedido = {
      cuentaId,
      productoId: elegida.promocionId,
      elecciones: elegida.elecciones,
    };
    const para = JSON.stringify(pedido);
    if (intento.current === null || intento.current.para !== para) {
      intento.current = { para, lineaId: crypto.randomUUID() };
    }
    void ejecutar(promociones.accion, { ...pedido, lineaId: intento.current.lineaId }, () => {
      intento.current = null;
      recargar();
    });
  };
  return { lista: promociones.lista, textos: promociones.textos, alAgregar };
}

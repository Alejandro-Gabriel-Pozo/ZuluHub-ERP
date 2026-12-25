"use client";

import { useEffect, useState } from "react";
import type { Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";

/**
 * Al abrirse la pantalla de cobro, avisa al servidor que la cuenta se mostró (dueño, 25/12/2026; DEC-VEN-143): nadie tiene que acordarse de tocar nada. Es una acción y no parte de la lectura de la página
 * (una lectura no escribe); repetirla no cambia la primera fecha. Devuelve `true` si la cuenta cambió desde que se imprimió. Si el aviso no llega, cobrar no se traba: el cobro mismo deja su marca.
 */
export function useCuentaMostrada(
  cuentaId: string,
  registrar: (
    pedido: unknown,
  ) => Promise<Respuesta<Readonly<{ cambioDesdeQueSeImprimio: boolean }>>>,
): boolean {
  const [cambio, setCambio] = useState(false);
  useEffect(() => {
    let vigente = true;
    registrar({ cuentaId }).then(
      (r) => {
        if (vigente && r.ok) setCambio(r.dato.cambioDesdeQueSeImprimio);
      },
      () => undefined,
    );
    return () => {
      vigente = false;
    };
  }, [cuentaId, registrar]);
  return cambio;
}

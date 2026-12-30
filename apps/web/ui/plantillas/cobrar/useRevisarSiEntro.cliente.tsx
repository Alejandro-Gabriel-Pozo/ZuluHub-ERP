"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { resolverPendiente } from "../../patrones/pendientes-de-confirmar";
import type { ResultadoDeRevisar } from "../../patrones/revisar-si-entro";
import { rotuloDeCargado } from "./textos-de-cargar-a-la-habitacion";
import type { CobroRecuperado, PreguntarPorLaVenta } from "./useCobroRegistrado.cliente";

const Consulta = createContext<PreguntarPorLaVenta | undefined>(undefined);

/** La página declara acá cómo preguntar por la venta de una cuenta; el cobro la toma sin que cada pantalla del medio la pase. */
export function ProveedorDeLaConsultaDeLaVenta({
  preguntar,
  children,
}: Readonly<{ preguntar: PreguntarPorLaVenta; children: ReactNode }>) {
  return <Consulta value={preguntar}>{children}</Consulta>;
}

/**
 * «Ver si entró» (DEC-VEN-170): pregunta por la venta de lo que se mandó, sin reenviar nada. Si está registrada, la entrega para mostrar el resultado; el vuelto es el de ESTE envío (si la cobró otro, ninguno).
 */
export function useRevisarSiEntro(
  enviado: () => Readonly<{ cuentaId: string; ejemplarId: string; vuelto: string }> | null,
  alEntrar: () => void,
  /** La cuenta, cuando no hace falta mostrar el resultado acá (la hoja «Sin confirmar»): alcanza con saber que entró. */
  soloLaCuenta?: string,
) {
  const preguntar = useContext(Consulta);
  const [encontrada, setEncontrada] = useState<CobroRecuperado | undefined>(undefined);
  const revisar = async (): Promise<ResultadoDeRevisar> => {
    const mandado =
      soloLaCuenta === undefined
        ? enviado()
        : { cuentaId: soloLaCuenta, ejemplarId: "", vuelto: "0.00" };
    if (preguntar === undefined || mandado === null) return { tipo: "SIN_RESPUESTA" };
    let respuesta;
    try {
      respuesta = await preguntar({ cuentaId: mandado.cuentaId });
    } catch {
      return { tipo: "SIN_RESPUESTA" };
    }
    if (!respuesta.ok) {
      return respuesta.error.presentacion === "INESPERADO"
        ? { tipo: "SIN_RESPUESTA" }
        : { tipo: "RECHAZADA", error: respuesta.error };
    }
    const venta = respuesta.dato;
    if (venta === null) return { tipo: "NO_FIGURA" };
    alEntrar();
    // También lo que mandó una hoja (vender a cuenta, habitación) queda resuelto: si no, «Sin confirmar» taparía el resultado.
    resolverPendiente(mandado.cuentaId, "HECHO");
    setEncontrada({
      cuentaId: mandado.cuentaId,
      venta,
      vuelto: venta.ejemplarId === mandado.ejemplarId ? mandado.vuelto : "0.00",
      cargadoA: venta.habitacion === null ? undefined : rotuloDeCargado(venta.habitacion),
    });
    return { tipo: "ENTRO" };
  };
  return { revisar: preguntar === undefined ? undefined : revisar, encontrada };
}

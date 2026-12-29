import { useRef } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import { formatearImporte } from "../../patrones/formato-fiscal";

/**
 * El aviso que se confirma con un segundo toque al cargar un comprobante del proveedor: la diferencia con el total del papel (DEC-COM-287). La pantalla no decide nada: devuelve al servidor el importe que él avisó, y el servidor lo compara contra
 * lo que se manda ahora (si cambió, vuelve a avisar).
 */
export type Confirmado = Readonly<{ diferencia?: string }>;

const CODIGO_DE_LA_DIFERENCIA = "COMPRAS_DIFERENCIA_SIN_CONFIRMAR";

export const esAvisoConfirmable = (error: Readonly<{ codigo: string }>): boolean =>
  error.codigo === CODIGO_DE_LA_DIFERENCIA;

/** Lo que confirma quien vuelve a tocar el botón con este aviso a la vista. */
export function confirmadoDe(error: ErrorPublico | null): Confirmado {
  const importe = error?.parametros?.["importe"];
  return error !== null && esAvisoConfirmable(error) && importe !== undefined
    ? { diferencia: importe }
    : {};
}

/** Lo que la pantalla sabe del último envío. */
type EstadoDelEnvio = Readonly<{ tipo: string; rechazo?: ErrorPublico }>;

/**
 * Junta lo confirmado de un aviso tras otro. `deQuien` es el proveedor o el comprobante: con otro, lo anterior no vale. Se llama en el toque del botón: `enviar` recibe lo confirmado, y no se llama si el aviso recién apareció.
 */
export function useConfirmaciones(estado: EstadoDelEnvio) {
  const juntado = useRef<Readonly<{ deQuien: string; confirmado: Confirmado }>>({
    deQuien: "",
    confirmado: {},
  });
  const rechazo = estado.tipo === "rechazado" ? (estado.rechazo ?? null) : null;
  const aviso = rechazo !== null && esAvisoConfirmable(rechazo) ? rechazo : null;
  const enEspera = useEsperaTrasElAviso(aviso);
  return (deQuien: string, enviar: (confirmado: Confirmado) => void): void => {
    if (aviso !== null && enEspera()) return;
    const anterior = juntado.current.deQuien === deQuien ? juntado.current.confirmado : {};
    const confirmado = { ...anterior, ...confirmadoDe(aviso) };
    juntado.current = { deQuien, confirmado };
    enviar(confirmado);
  };
}

/** El pedido con lo confirmado dentro de su parte (`factura`, `gasto` o `nota`); sin nada confirmado sale igual que antes. */
export function conConfirmado<P extends Readonly<Record<string, unknown>>>(
  pedido: P,
  parte: keyof P & string,
  confirmado: Confirmado,
): P {
  const actual = pedido[parte];
  return Object.keys(confirmado).length === 0 || typeof actual !== "object" || actual === null
    ? pedido
    : { ...pedido, [parte]: { ...actual, confirmado } };
}

/** El importe de un rechazo llega como texto decimal («1234.50»): se muestra «1.234,50», sin símbolo porque el texto ya lo trae. Sin importe, el error queda igual. */
export function conElImporteEnPesos(error: ErrorPublico): ErrorPublico {
  const importe = error.parametros?.["importe"];
  return importe === undefined
    ? error
    : {
        ...error,
        parametros: {
          ...error.parametros,
          importe: formatearImporte(importe).slice("$ ".length),
        },
      };
}

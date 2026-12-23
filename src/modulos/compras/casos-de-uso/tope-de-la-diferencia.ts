import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ComprobanteCalculado } from "../dominio/comprobante";
import {
  evaluarDiferenciaDelTotal,
  resolverLaDiferencia,
  type DiferenciaDelTotal,
} from "../dominio/diferencia-del-total";
import {
  auditoriaDelControl,
  columnasDelControl,
  type CondicionDelCredito,
} from "./condicion-del-credito";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

/** Lo que decidió el tope de la diferencia (COM-02): la diferencia evaluada y el motivo a guardar (`null` si no hizo falta). */
export type TopeDeLaDiferencia = Readonly<{
  diferencia: DiferenciaDelTotal;
  motivoDeLaDiferencia: string | null;
}>;

/**
 * La regla ÚNICA del tope de la diferencia entre el total del papel y el calculado (COM-02, decisión del dueño del 05/12/2026), la misma para todos los caminos de carga: la factura (compra y factura sola), el gasto y las notas. Se evalúa sobre lo que
 * ya calculó `calcularComprobante` con las líneas validadas por el servidor (las alícuotas y los totales no vienen de la pantalla) y corre ANTES de escribir nada: el rechazo no deja rastro ni consume la clave.
 */
export function resolverElTopeDeLaDiferencia(
  calculado: ComprobanteCalculado,
  motivo: string | null,
  /** `true`: el comprobante se reparte entre dos o más sucursales (DEC-COM-232): fuera del tope no entra, ni con motivo. */
  seReparte = false,
): R<TopeDeLaDiferencia> {
  const diferencia = evaluarDiferenciaDelTotal(calculado);
  if (seReparte && diferencia.estado === "FUERA_DEL_TOPE") {
    return err({ error: "DIFERENCIA_DEL_TOTAL_NO_SE_REPARTE", importe: diferencia.diferencia });
  }
  const resuelta = resolverLaDiferencia(diferencia, motivo);
  return resuelta.ok ? ok({ diferencia, motivoDeLaDiferencia: resuelta.valor }) : resuelta;
}

type ConControl = Readonly<{ credito: CondicionDelCredito; tope: TopeDeLaDiferencia }>;

/** Las columnas del comprobante que guardan los dos controles (la condición de IVA y el tope de la diferencia): una regla, un lugar para la factura, el gasto y la nota al insertar. */
export const columnasDeLosControles = (p: ConControl) => ({
  ...columnasDelControl(p.credito),
  motivoDeDiferenciaDeTotal: p.tope.motivoDeLaDiferencia,
});

/** Lo que los dos controles suman al `despues` de la auditoría: solo lo que hubo (el motivo de la condición y el de la diferencia con la diferencia evaluada). */
export const auditoriaDeLosControles = (p: ConControl) => ({
  ...auditoriaDelControl(p.credito),
  ...(p.tope.motivoDeLaDiferencia === null
    ? {}
    : {
        diferenciaDelTotal: p.tope.diferencia.diferencia,
        motivoDeLaDiferencia: p.tope.motivoDeLaDiferencia,
      }),
});

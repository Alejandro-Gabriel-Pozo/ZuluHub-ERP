import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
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
  /** El motivo del IVA impreso fuera de su tolerancia (lo decide `calcularComprobante`). */
  motivoDeIvaImpreso: string | null;
}>;

/**
 * La regla ÚNICA del tope de la diferencia entre el total del papel y el calculado (COM-02, decisión del dueño del 05/12/2026), la misma para todos los caminos de carga: la factura (compra y factura sola), el gasto y las notas. Se evalúa sobre lo que
 * ya calculó `calcularComprobante` con las líneas validadas por el servidor (las alícuotas y los totales no vienen de la pantalla) y corre ANTES de escribir nada: el rechazo no deja rastro ni consume la clave.
 */
export function resolverElTopeDeLaDiferencia(
  calculado: Parameters<typeof evaluarDiferenciaDelTotal>[0] &
    Readonly<{ motivoDeIvaImpreso?: string }>,
  motivo: string | null,
  confirmada?: string,
): R<TopeDeLaDiferencia> {
  const diferencia = evaluarDiferenciaDelTotal(calculado);
  const resuelta = resolverLaDiferencia(diferencia, motivo, confirmada);
  const motivoDeIvaImpreso = calculado.motivoDeIvaImpreso ?? null;
  return resuelta.ok
    ? ok({ diferencia, motivoDeLaDiferencia: resuelta.valor, motivoDeIvaImpreso })
    : resuelta;
}

type ConControl = Readonly<{ credito: CondicionDelCredito; tope: TopeDeLaDiferencia }>;

/** Las columnas del comprobante que guardan los dos controles (la condición de IVA y el tope de la diferencia): una regla, un lugar para la factura, el gasto y la nota al insertar. */
export const columnasDeLosControles = (p: ConControl) => ({
  ...columnasDelControl(p.credito),
  motivoDeDiferenciaDeTotal: p.tope.motivoDeLaDiferencia,
  motivoDeIvaImpreso: p.tope.motivoDeIvaImpreso,
});

/** Lo que los controles suman al `despues` de la auditoría: solo lo que hubo (el motivo de la condición y la diferencia fuera del tope con su motivo si lo dieron). */
export const auditoriaDeLosControles = (p: ConControl) => ({
  ...auditoriaDelControl(p.credito),
  ...(p.tope.motivoDeIvaImpreso === null ? {} : { motivoDeIvaImpreso: p.tope.motivoDeIvaImpreso }),
  ...(p.tope.diferencia.estado === "FUERA_DEL_TOPE"
    ? {
        diferenciaDelTotal: p.tope.diferencia.diferencia,
        ...(p.tope.motivoDeLaDiferencia === null
          ? {}
          : { motivoDeLaDiferencia: p.tope.motivoDeLaDiferencia }),
      }
    : {}),
});

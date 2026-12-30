import { formatearCantidad } from "../../../patrones/formato-fiscal";
import { rutaDeLaFichaDelTicket } from "../../venta/rutas-de-venta";
import { RUTAS_DE_STOCK } from "../rutas-de-stock";

/**
 * El modelo de vista de «Excepciones» (DEC-STK-025), solo lectura: el día que se mira y una fila por artículo que quedó en negativo, en el orden del servidor. La existencia llega como texto
 * decimal exacto y se muestra tal cual (con su signo: es lo que quedó); nunca pasa por `Number` (ADR-006). Sin reglas: lo permitido y el día por defecto los decide el servidor. Puro.
 */

type ExcepcionDeLaComposicion = Readonly<{
  movimientoId: string;
  nombre: string | null;
  deposito: string | null;
  existenciaResultante: string;
}>;

export type ExcepcionesDeLaComposicion = Readonly<{
  fecha: string;
  filas: readonly ExcepcionDeLaComposicion[];
  platosCompartidos: readonly Readonly<{
    id: string;
    ticketId: string;
    numero: number;
    producto: string;
  }>[];
}>;

type FilaDeExcepcion = Readonly<{
  id: string;
  nombre: string;
  deposito: string;
  existencia: string;
}>;

export type VistaDeExcepciones = Readonly<{
  accion: string;
  fecha: string;
  filas: readonly FilaDeExcepcion[];
  platosCompartidos: readonly Readonly<{
    id: string;
    producto: string;
    ticket: string;
    /** La ficha del ticket; `null` si quien mira no puede verla. */
    href: string | null;
  }>[];
}>;

/** Lo que vino en la dirección: solo `fecha`, y solo si es un texto (el servidor valida su forma). */
export function leerLasExcepciones(
  params: Readonly<Record<string, string | string[] | undefined>>,
): Readonly<{ fecha?: string }> {
  const fecha = params["fecha"];
  return typeof fecha === "string" && fecha !== "" ? { fecha } : {};
}

/** `rotuloDelTicket` es el texto aprobado con su marcador `{numero}`. `conEnlaceAlTicket`: quien mira puede ver ventas (la ficha igual lo comprueba en el servidor). */
export function armarLasExcepciones(
  dato: ExcepcionesDeLaComposicion,
  rotuloDelTicket: (numero: number) => string,
  conEnlaceAlTicket: boolean,
): VistaDeExcepciones {
  return {
    accion: RUTAS_DE_STOCK.excepciones,
    fecha: dato.fecha,
    filas: dato.filas.map((f, indice) => ({
      id: `${f.movimientoId}-${indice}`,
      nombre: f.nombre ?? "",
      deposito: f.deposito ?? "",
      existencia: formatearCantidad(f.existenciaResultante),
    })),
    platosCompartidos: dato.platosCompartidos.map((p) => ({
      id: p.id,
      producto: p.producto,
      ticket: rotuloDelTicket(p.numero),
      href: conEnlaceAlTicket ? rutaDeLaFichaDelTicket(p.ticketId) : null,
    })),
  };
}

import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { TxDeConsultasDeStock } from "../casos-de-uso/contrato";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { fechaCivilDesdeTexto, type FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { jornadasDe } from "../casos-de-uso/lectura-de-lotes";
import type { ExcepcionLeida } from "../persistencia/lecturas-de-excepciones-de-negativo";
import { esUuid } from "../persistencia/filas";
import { type Lector, type RDeConsulta } from "./comun";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/**
 * EL CONTRATO de las excepciones de existencia negativa (DEC-STK-025), declarado UNA vez: la pantalla, el aviso del cierre y las pruebas leen estos tipos.
 * Cada fila es un artículo que quedó en negativo porque el control lo permitió o la persona lo confirmó (la venta nunca se frenó por esto). La cantidad es
 * la existencia resultante, texto decimal exacto, SIN valorizar: no lleva costo, así que no pide `costos.ver`.
 */
export type ExcepcionDeNegativo = ExcepcionLeida;

export type EntradaDeExcepcionesDelDia = Readonly<{
  sucursalId: string;
  /**
   * La fecha de negocio (AAAA-MM-DD) del movimiento: el día de la sucursal, no la hora en que se registró. Sin ella, la jornada de HOY de esa sucursal (su zona, Argentina, y su hora de
   * corte): entre la medianoche y la hora de corte todavía rige la jornada anterior.
   */
  fecha?: string | undefined;
}>;

export type ExcepcionesDelDia =
  | Readonly<{ estado: "LISTA"; fecha: string; filas: readonly ExcepcionDeNegativo[] }>
  | Readonly<{ estado: "RECHAZADA"; motivo: "ENTRADA_INVALIDA" }>;

export type EntradaDeExcepcionesDeUnaVenta = Readonly<{
  /** El ejemplar ORIGINAL del ticket (el origen de la salida de stock de la venta). */
  ejemplarId: string;
}>;

export const ORIGEN_DE_LA_VENTA = "EJEMPLAR_DE_TICKET";

async function jornadaDeHoy(
  tx: TxDeConsultasDeStock,
  sucursal: string,
  ahora: Date,
): Promise<Resultado<FechaCivil, "SIN_JORNADA">> {
  const jornadas = await jornadasDe(tx, [sucursalId(sucursal)], ahora);
  const hoy = jornadas.get(sucursal);
  if (hoy === undefined) return err("SIN_JORNADA");
  const fecha = fechaCivilDesdeTexto(hoy);
  return fecha.ok ? ok(fecha.valor) : err("SIN_JORNADA");
}

export function armarConsultasDeExcepcionesDeNegativo(leer: Lector) {
  return {
    /**
     * El reporte diario de excepciones (Stock): guard `stock.ver` y alcance de sucursales del actor. Una sucursal fuera del alcance da la lista vacía
     * (indistinguible de un día sin excepciones). SOLO LEE: repetirla sin cambios da lo mismo.
     */
    excepcionesDeNegativoDelDia: (
      contexto: ContextoOperativo,
      entrada: EntradaDeExcepcionesDelDia,
    ): Promise<RDeConsulta<ExcepcionesDelDia>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.excepcionesDeNegativoDelDia.accion,
        async (tx, alcance): Promise<ExcepcionesDelDia> => {
          if (typeof entrada.sucursalId !== "string" || !esUuid(entrada.sucursalId)) {
            return { estado: "RECHAZADA", motivo: "ENTRADA_INVALIDA" };
          }
          const enAlcance = alcance === "TODAS" || alcance.some((s) => s === entrada.sucursalId);
          if (entrada.fecha !== undefined && typeof entrada.fecha !== "string") {
            return { estado: "RECHAZADA", motivo: "ENTRADA_INVALIDA" };
          }
          // Sin día pedido rige la jornada de hoy de la sucursal; sin datos de jornada (no existe o es de otra empresa) no se adivina nada.
          const fecha =
            entrada.fecha !== undefined
              ? fechaCivilDesdeTexto(entrada.fecha)
              : await jornadaDeHoy(tx, entrada.sucursalId, contexto.ahora);
          if (!fecha.ok) return { estado: "RECHAZADA", motivo: "ENTRADA_INVALIDA" };
          if (!enAlcance) return { estado: "LISTA", fecha: fecha.valor, filas: [] };
          const filas = await tx.excepcionesDeNegativoDeStock.delDia(contexto.empresaId, {
            alcance,
            fecha: fecha.valor,
          });
          return {
            estado: "LISTA",
            fecha: fecha.valor,
            filas: filas.filter((f) => f.sucursalId === entrada.sucursalId),
          };
        },
      ),
    /**
     * Lo que quedó en negativo al cerrar UNA venta (el aviso del cierre): las excepciones del movimiento de ese ejemplar, solo con `stock.ver` y en las
     * sucursales del alcance. Sin permiso devuelve el motivo y el cierre ya hecho no cambia. SOLO LEE.
     */
    excepcionesDeNegativoDeUnaVenta: (
      contexto: ContextoOperativo,
      entrada: EntradaDeExcepcionesDeUnaVenta,
    ): Promise<RDeConsulta<readonly ExcepcionDeNegativo[]>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.excepcionesDeNegativoDeUnaVenta.accion,
        (tx, alcance) =>
          tx.excepcionesDeNegativoDeStock.deUnOrigen(contexto.empresaId, {
            alcance,
            origenTipo: ORIGEN_DE_LA_VENTA,
            origenId: entrada.ejemplarId,
          }),
      ),
  };
}

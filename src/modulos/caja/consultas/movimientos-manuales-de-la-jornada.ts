import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeAJson, type ImporteJson } from "../../../primitivas/dinero/importe";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import type { ClaseDeMovimiento } from "../estados";
import { nombreDelMovimiento, type NombreDeMovimiento } from "../nombre-del-movimiento";
import type { MedioYCuentaConNombre } from "../persistencia/base-de-la-jornada";
import { exigirPermisoDeConsulta } from "./comun";
import type { DependenciasDeConsultasDeCaja, TxDeConsultasDeCaja } from "./contrato";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";
import {
  jornadaParaMirar,
  type EntradaDeJornadaDeCaja,
  type ErrorDeConsultaDeJornada,
  type JornadaElegida,
} from "./jornada-comun";

export type EntradaDeMovimientosManualesDeLaJornada = EntradaDeJornadaDeCaja;

/** Tope de movimientos por pedido: una jornada tiene unos pocos ingresos, egresos, ajustes y anulaciones; si hubiera más, `hayMas`. */
export const MAXIMO_DE_MOVIMIENTOS_MANUALES_POR_PEDIDO = 500;

export type MovimientoManualVisto = MedioYCuentaConNombre &
  Readonly<{
    id: string;
    sesionId: string;
    clase: ClaseDeMovimiento;
    /** Cómo se llama en una lista (la misma regla que la de la sesión). */
    nombre: NombreDeMovimiento;
    rubroId: string | null;
    anulado: boolean;
    /** Con signo: entra > 0, sale < 0. */
    importe: ImporteJson;
    motivo: string | null;
    /** La anulación lleva el id del movimiento que anula. */
    anulaA: string | null;
    /** `YYYY-MM-DD`: el ajuste que explica una jornada ya cerrada (e3 §3.11.3). */
    corrigeJornada: string | null;
    registradoEn: string;
    registradoPor: string;
  }>;

export type MovimientosManualesDeLaJornada = Readonly<{
  movimientos: readonly MovimientoManualVisto[];
  /** Σ de los egresos no anulados de TODA la jornada (sale < 0), aunque `hayMas`. */
  totalDeEgresos: ImporteJson;
  hayMas: boolean;
}>;

export type ErrorAlVerLosMovimientosManuales = ErrorDeConsultaDeJornada | ErrorDePersistencia;

/**
 * Los movimientos manuales de una jornada ya elegida, leídos en la transacción de quien llama (que ya pidió el permiso y validó el alcance), hasta `limite`; `hayMas` si había más.
 * La comparten la consulta del Cierre del día y la exportación de la caja del día.
 */
export async function leerLosMovimientosManualesEnTx(
  tx: TxDeConsultasDeCaja,
  contexto: ContextoOperativo,
  jornada: JornadaElegida,
  limite: number,
): Promise<MovimientosManualesDeLaJornada> {
  // Una fila de más: si vuelve, hay más de las que se devuelven.
  const filas = await tx.laJornada.movimientosManuales(
    contexto.empresaId,
    jornada.sucursal,
    jornada.fecha,
    limite + 1,
  );
  const totalDeEgresos = await tx.laJornada.totalDeEgresos(
    contexto.empresaId,
    jornada.sucursal,
    jornada.fecha,
  );
  return {
    totalDeEgresos: importeAJson(totalDeEgresos),
    movimientos: filas.slice(0, limite).map((m) => ({
      id: m.id,
      sesionId: m.sesionId,
      clase: m.clase,
      nombre: nombreDelMovimiento(m.clase, m.origen),
      medioDePagoId: m.medioDePagoId,
      medioTipo: m.medioTipo,
      medioNombre: m.medioNombre,
      cuentaDeCobroId: m.cuentaDeCobroId,
      cuentaNombre: m.cuentaNombre,
      motivo: m.motivo,
      anulaA: m.anulaA,
      corrigeJornada: m.corrigeJornada,
      registradoPor: m.registradoPor,
      rubroId: m.rubroId,
      anulado: m.anulado,
      importe: importeAJson(m.importe),
      registradoEn: m.registradoEn.toISOString(),
    })),
    hayMas: filas.length > limite,
  };
}

/**
 * Los ingresos, egresos, ajustes y anulaciones de la jornada (e3b §4.5), con su motivo, quién y `corrigeJornada`: el detalle de
 * `caja.ajustes_a_jornadas_cerradas`. `cajas.ver`, `read committed`, alcance de la sucursal.
 */
export function armarMovimientosManualesDeLaJornada({
  transacciones,
  reglas,
}: DependenciasDeConsultasDeCaja) {
  return async function movimientosManualesDeLaJornada(
    contexto: ContextoOperativo,
    entrada: EntradaDeMovimientosManualesDeLaJornada,
  ): Promise<Resultado<MovimientosManualesDeLaJornada, ErrorAlVerLosMovimientosManuales>> {
    return transacciones.ejecutar(
      { contexto, aislamiento: "read committed", soloLectura: true },
      async (tx): Promise<Resultado<MovimientosManualesDeLaJornada, ErrorDeConsultaDeJornada>> => {
        const permiso = await exigirPermisoDeConsulta(
          tx,
          contexto,
          reglas,
          DECLARACIONES_DE_CONSULTAS.movimientosManualesDeLaJornada.accion,
        );
        if (!permiso.ok) return permiso;
        const jornada = await jornadaParaMirar(tx, contexto, entrada);
        if (!jornada.ok) return jornada;
        return ok(
          await leerLosMovimientosManualesEnTx(
            tx,
            contexto,
            jornada.valor,
            MAXIMO_DE_MOVIMIENTOS_MANUALES_POR_PEDIDO,
          ),
        );
      },
    );
  };
}

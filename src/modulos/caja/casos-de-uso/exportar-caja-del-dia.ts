import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { exigirAcciones } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { FILAS_MAXIMAS_DE_LA_EXPORTACION } from "../../../primitivas/planilla/filas-maximas";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import {
  leerLaConciliacionEnTx,
  type ConciliacionDeLaJornada,
  type ErrorAlVerLaConciliacion,
} from "../consultas/conciliacion-de-la-jornada";
import type { TxDeConsultasDeCaja } from "../consultas/contrato";
import { jornadaParaMirar, type EntradaDeJornadaDeCaja } from "../consultas/jornada-comun";
import {
  leerLosMovimientosManualesEnTx,
  type MovimientoManualVisto,
} from "../consultas/movimientos-manuales-de-la-jornada";
import type { ErrorPrevio } from "./comun";
import type { TicketsPorCobranza } from "../aporte/tickets-por-cobranza";
import type { VentaDeUnCobro, VentasDeLosCobros } from "../aporte/ventas-de-los-cobros";
import type { CobroDeLaJornada } from "../persistencia/repositorio-de-cobros-de-la-jornada";
import type { DependenciasDeCaja, TxDeCaja } from "./contrato";
import { DECLARACIONES } from "./declaraciones";

/**
 * Lo que caja entrega para bajar a Excel la caja de UN día de UNA sucursal: la conciliación por medio y los movimientos manuales, leídos con las MISMAS funciones que el Cierre del día.
 * SOLO LECTURA: todo dentro de una transacción `serializable` (una foto: un cobro que entra a mitad no deja un archivo que mezcla antes y después), que deja en la misma transacción el
 * registro de auditoría (quién, cuándo, sucursal, fecha y cantidad de filas, SIN los datos). Si la auditoría falla, no sale nada. Nunca un archivo cortado.
 */
export type EntradaDeExportarCajaDelDia = EntradaDeJornadaDeCaja;

export type SalidaDeExportarCajaDelDia = Readonly<{
  fechaDeNegocio: string;
  conciliacion: ConciliacionDeLaJornada;
  movimientos: readonly MovimientoManualVisto[];
  cobros: readonly CobroParaExportar[];
}>;

/** Un cobro de la jornada (también el anulado) con la caja donde entró y, si la tiene, la venta que lo identifica. */
export type CobroParaExportar = Readonly<{
  cobro: CobroDeLaJornada;
  caja: string | null;
  venta: VentaDeUnCobro | null;
}>;

export type ErrorAlExportarLaCajaDelDia =
  | ErrorPrevio
  | ErrorAlVerLaConciliacion
  | ErrorDePersistencia
  | "EXPORTACION_DE_CAJA_DEMASIADO_GRANDE";

/** La transacción de la app trae además las lecturas de las consultas; una que no las trae falla cerrado. */
const conLecturas = (tx: TxDeCaja): tx is TxDeCaja & TxDeConsultasDeCaja =>
  "laJornada" in tx && "cobrosDeLaJornada" in tx && "fotos" in tx;

/**
 * Lo que la exportación pide además de lo común de caja: el total vigente del ticket de cada cobranza (lo implementa la composición con
 * ventas). Va acá y no en `contrato.ts` porque allá armaba un ciclo de imports. Sin él, falla cerrado.
 */
export type DependenciasDeExportarLaCaja = DependenciasDeCaja &
  Readonly<{
    tickets?: TicketsPorCobranza | undefined;
    /** A qué venta y factura corresponde cada cobro (lo implementa la composición). Sin él, falla cerrado. */
    ventasDeLosCobros?: VentasDeLosCobros | undefined;
  }>;

export function armarExportarCajaDelDia(
  { transacciones, reglas, tickets, ventasDeLosCobros }: DependenciasDeExportarLaCaja,
  /** El tope de filas; solo las pruebas lo cambian. */
  filasMaximas: number = FILAS_MAXIMAS_DE_LA_EXPORTACION,
) {
  return async function exportarCajaDelDia(
    contexto: ContextoOperativo,
    entrada: EntradaDeExportarCajaDelDia,
  ): Promise<Resultado<SalidaDeExportarCajaDelDia, ErrorAlExportarLaCajaDelDia>> {
    const persona = contexto.personaId;
    if (persona === null) return err("SIN_PERMISO");
    return transacciones.ejecutar(
      { contexto, aislamiento: "serializable" },
      async (tx): Promise<Resultado<SalidaDeExportarCajaDelDia, ErrorAlExportarLaCajaDelDia>> => {
        const permiso = await exigirAcciones(
          reglas,
          accionesDeCaso(DECLARACIONES.exportarCajaDelDia),
          () => tx.autorizacion.delActor(contexto),
        );
        if (!permiso.ok) return permiso;
        const opera = comprobarQueOpera(
          contexto.empresaId,
          await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
        );
        if (!opera.ok) return opera;
        if (!conLecturas(tx) || tickets === undefined || ventasDeLosCobros === undefined) {
          return err("APORTE_NO_DISPONIBLE");
        }
        const jornada = await jornadaParaMirar(tx, contexto, entrada);
        if (!jornada.ok) return jornada;
        const conciliacion = await leerLaConciliacionEnTx(tx, contexto, jornada.valor, tickets);
        if (!conciliacion.ok) return conciliacion;
        const manuales = await leerLosMovimientosManualesEnTx(
          tx,
          contexto,
          jornada.valor,
          filasMaximas,
        );
        // Una fila de más: si vuelve, no entra todo y no sale nada.
        const filas = await tx.cobrosDeLaJornada.cobros(
          contexto.empresaId,
          jornada.valor.sucursal,
          jornada.valor.fecha,
          { medioDePagoId: null, despuesDe: null, limite: filasMaximas + 1 },
        );
        if (
          manuales.hayMas ||
          filas.length > filasMaximas ||
          conciliacion.valor.lineas.length > filasMaximas
        ) {
          return err("EXPORTACION_DE_CAJA_DEMASIADO_GRANDE");
        }
        const cajas = new Map<string, string | null>();
        for (const sesion of await tx.sesiones.deLaJornada(
          contexto.empresaId,
          jornada.valor.sucursal,
          jornada.valor.fecha,
        )) {
          const caja = await tx.cajas.obtener(contexto.empresaId, sesion.cajaId);
          cajas.set(sesion.id, caja?.nombre ?? null);
        }
        const ventas = await ventasDeLosCobros.deLosCobros(
          tx,
          contexto.empresaId,
          filas.map((c) => ({ cobroId: c.cobroId, origen: c.origen })),
        );
        await tx.auditoria.registrar({
          empresaId: contexto.empresaId,
          actorPersonaId: persona,
          accion: "CAJA_DEL_DIA_EXPORTADA",
          entidad: "exportacion_de_caja",
          entidadId: `${jornada.valor.sucursal}|${jornada.valor.fecha}`,
          despues: {
            sucursal: jornada.valor.sucursal,
            fechaDeNegocio: jornada.valor.fecha,
            filasDeResumen: conciliacion.valor.lineas.length,
            filasDeMovimientos: manuales.movimientos.length,
            filasDeCobros: filas.length,
          },
        });
        return ok({
          fechaDeNegocio: jornada.valor.fecha,
          conciliacion: conciliacion.valor,
          movimientos: manuales.movimientos,
          cobros: filas.map((cobro) => ({
            cobro,
            caja: cajas.get(cobro.sesionId) ?? null,
            venta: ventas.get(cobro.cobroId) ?? null,
          })),
        });
      },
    );
  };
}

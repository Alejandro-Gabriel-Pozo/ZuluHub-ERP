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
import type { DependenciasDeCaja, TxDeCaja } from "./contrato";
import {
  conciliacionQueSePuedeExportar,
  type ConciliacionExportada,
} from "./importes-que-se-pueden-exportar";
import { DECLARACIONES } from "./declaraciones";

/**
 * Lo que caja entrega para bajar a Excel la caja de UN día de UNA sucursal: la conciliación por medio y los movimientos manuales, leídos con las MISMAS funciones que el Cierre del día.
 * SOLO LECTURA: todo dentro de una transacción `serializable` (una foto: un cobro que entra a mitad no deja un archivo que mezcla antes y después), que deja en la misma transacción el
 * registro de auditoría (quién, cuándo, sucursal, fecha y cantidad de filas, SIN los datos). Si la auditoría falla, no sale nada. Nunca un archivo cortado.
 */
export type EntradaDeExportarCajaDelDia = EntradaDeJornadaDeCaja;

export type SalidaDeExportarCajaDelDia = Readonly<{
  fechaDeNegocio: string;
  conciliacion: ConciliacionExportada;
  movimientos: readonly MovimientoManualVisto[];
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
  Readonly<{ tickets?: TicketsPorCobranza | undefined }>;

export function armarExportarCajaDelDia(
  { transacciones, reglas, tickets }: DependenciasDeExportarLaCaja,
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
        if (!conLecturas(tx) || tickets === undefined) return err("APORTE_NO_DISPONIBLE");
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
        if (manuales.hayMas || conciliacion.valor.lineas.length > filasMaximas) {
          return err("EXPORTACION_DE_CAJA_DEMASIADO_GRANDE");
        }
        const exportable = await conciliacionQueSePuedeExportar(
          tx,
          contexto,
          jornada.valor,
          conciliacion.valor,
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
          },
        });
        return ok({
          fechaDeNegocio: jornada.valor.fecha,
          conciliacion: exportable.conciliacion,
          movimientos: manuales.movimientos,
        });
      },
    );
  };
}

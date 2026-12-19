import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import {
  aLaLista,
  entrar,
  laSucursalDeLaPersona,
  type ComprobanteDeLaLista,
  type SucursalDeLaLista,
} from "../consultas/comprobantes";
import { dejarConstancia } from "./comun";
import type { DependenciasDeVentaSinEmision } from "./contrato";
import { ES_UUID } from "./pedido-de-comprobante";
import type { R } from "./registrar-comprobante";
import { FILAS_MAXIMAS_DE_LA_EXPORTACION } from "../../../primitivas/planilla/filas-maximas";

/** Cuántos comprobantes entran en un archivo como máximo (el de la exportación de compras y la de cuenta corriente): por encima se rechaza el pedido entero, nunca se corta en silencio. */
export { FILAS_MAXIMAS_DE_LA_EXPORTACION };
/** De a cuántas filas se lee de la base (memoria acotada). */
const FILAS_POR_TANDA = 1_000;

export type EntradaDeExportarComprobantes = Readonly<{
  /** La sucursal que la persona dice tener elegida (o ninguna): el servidor la valida contra su alcance; nunca se asume «todas». */
  sucursalElegida?: string | null | undefined;
  /** `YYYY-MM-DD`, inclusive: la fecha del comprobante. Las dos son obligatorias (sin período no hay archivo). */
  desde: string;
  hasta: string;
}>;

export type SalidaDeExportarComprobantes = Readonly<{
  sucursal: SucursalDeLaLista;
  desde: string;
  hasta: string;
  /** Todos los comprobantes del período en el orden de la lista (fecha, tipo, letra, punto, número): los anulados también, con su estado. Ya con el importe firmado (la nota de crédito en negativo). */
  filas: readonly ComprobanteDeLaLista[];
}>;

/**
 * Exportar el subdiario de los comprobantes cargados de UNA sucursal y un período (CVC-5; guard `ventas_cargadas.exportar`: gerente y administrador). Es de LECTURA: no cambia ningún comprobante,
 * ni dinero, ni stock. Lee todas las filas dentro de UNA transacción `serializable` (una foto: un comprobante que se carga a mitad no deja un archivo que mezcla antes y después) y deja el registro de
 * auditoría en esa misma transacción: quién, cuándo (lo fija la base), la sucursal, el período y cuántas filas, SIN los datos de los clientes ni el archivo. Si el registro falla, no sale nada. La sucursal
 * es la UNA que resuelve el servidor contra el alcance (`laSucursalDeLaPersona`): la elegida si es del alcance, la única abierta si no eligió, y si no `SUCURSAL_NO_ELEGIDA`; nunca «todas», y un alcance
 * vacío no exporta nada. Por encima de `FILAS_MAXIMAS_DE_LA_EXPORTACION` rechaza el pedido entero (`EXPORTACION_DEMASIADO_GRANDE`). El archivo se arma DESPUÉS, fuera de la transacción.
 * Repetición: exportar dos veces el mismo período da las mismas filas y deja dos registros de auditoría (cada descarga es un hecho).
 */
export function armarExportarComprobantes(
  dependencias: DependenciasDeVentaSinEmision,
  /** El tope de filas; solo las pruebas lo cambian. */
  filasMaximas: number = FILAS_MAXIMAS_DE_LA_EXPORTACION,
) {
  return async function exportarComprobantes(
    contexto: ContextoOperativo,
    entrada: EntradaDeExportarComprobantes,
  ): Promise<R<SalidaDeExportarComprobantes>> {
    const desde = fechaCivilDesdeTexto(entrada.desde);
    const hasta = fechaCivilDesdeTexto(entrada.hasta);
    if (!desde.ok || !hasta.ok || desde.valor > hasta.valor) return err("FILTRO_INVALIDO");
    const elegida = entrada.sucursalElegida;
    if (elegida !== undefined && elegida !== null && !ES_UUID.test(elegida)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    return dependencias.transacciones.ejecutar(
      { contexto, aislamiento: "serializable" },
      async (tx): Promise<R<SalidaDeExportarComprobantes>> => {
        const elegibles = await entrar(tx, contexto, dependencias, "ventas_cargadas.exportar");
        if (!elegibles.ok) return elegibles;
        // Sin persona no hay quién deje constancia (la auditoría exige un actor).
        if (contexto.personaId === null) return err("SIN_PERMISO");
        const resuelta = laSucursalDeLaPersona(elegibles.valor, elegida);
        if (!resuelta.ok) return resuelta;
        const sucursal = resuelta.valor;

        const filas: ComprobanteDeLaLista[] = [];
        let despuesDe: string | null = null;
        for (;;) {
          const tanda = await tx.lecturasDeComprobantes.lista(
            contexto.empresaId,
            { sucursalId: sucursal.id, desde: desde.valor, hasta: hasta.valor },
            despuesDe,
            FILAS_POR_TANDA,
          );
          // El cursor sale de esta misma lectura, así que no puede ser ajeno: si lo fuera, cierra.
          if (tanda === null) return err("CURSOR_INVALIDO");
          for (const fila of tanda) {
            const armada = aLaLista(fila);
            if (!armada.ok) return armada;
            filas.push(armada.valor);
          }
          if (filas.length > filasMaximas) return err("EXPORTACION_DEMASIADO_GRANDE");
          if (tanda.length < FILAS_POR_TANDA) break;
          despuesDe = tanda[tanda.length - 1]?.id ?? null;
          if (despuesDe === null) break;
        }

        await dejarConstancia(tx, contexto, contexto.personaId, {
          accion: "COMPROBANTES_DE_VENTA_CARGADOS_EXPORTADOS",
          entidad: "exportacion_de_comprobantes_de_venta_cargados",
          entidadId: sucursal.id,
          despues: { desde: desde.valor, hasta: hasta.valor, filas: filas.length },
        });
        return ok({ sucursal, desde: desde.valor, hasta: hasta.valor, filas });
      },
    );
  };
}

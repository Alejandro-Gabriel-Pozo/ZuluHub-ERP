import {
  resolverSucursal,
  sucursalesEnAlcance,
  type ErrorDeSucursalElegida,
} from "../../../capacidades/permisos/alcance";
import { exigirAccion } from "../../../capacidades/permisos/exigir";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { comprobarQueOpera } from "../../../contexto/estados";
import { sucursalId, type SucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import type { ErrorDePersistencia } from "../../../puertos/transacciones";
import { cargarEstadosDeLaEmpresa } from "../../empresas/publico";
import type { DependenciasDeVentaSinEmision, TxDeVentaSinEmision } from "../casos-de-uso/contrato";
import type { ErrorDeVentaSinEmision } from "../casos-de-uso/errores";
import { ES_UUID } from "../casos-de-uso/pedido-de-comprobante";
import {
  importeConSigno,
  letraDelTipo,
  tratamientoDelTipo,
  type TratamientoDelTipo,
} from "../../../primitivas/comprobante-fiscal/presentacion-de-venta-cargada";
import type {
  DetalleDeComprobante,
  EstadoDeFiltro,
  FilaDeLaListaDeComprobantes,
  LineaDelDetalle,
} from "../persistencia/lecturas-de-comprobantes";
import type { CobroVinculado } from "../persistencia/lecturas-de-controles";

type R<S> = Resultado<S, ErrorDeVentaSinEmision | ErrorDePersistencia>;

/** Una tanda de la lista: la convención del resto de las listas del módulo (50 por omisión, hasta 100). */
const LIMITE_POR_OMISION = 50;
const LIMITE_MAXIMO = 100;
/** Lectura de un solo snapshot: lo que se ve de la lista y del detalle sale de una misma foto aunque otra persona cargue un comprobante a la vez. */
const LECTURA = { aislamiento: "serializable", soloLectura: true } as const;

export type EntradaDeLaListaDeComprobantes = Readonly<{
  /** La sucursal que la persona dice tener elegida (o ninguna): el servidor la valida contra su alcance; nunca se asume «todas». */
  sucursalElegida?: string | null | undefined;
  estado?: EstadoDeFiltro | undefined;
  puntoDeVentaExternoId?: string | undefined;
  /** `YYYY-MM-DD`, inclusive: la fecha del comprobante. */
  desde?: string | undefined;
  hasta?: string | undefined;
  /** Ascendente (por omisión, el del Excel) o descendente (el más nuevo primero): el mismo orden total, invertido. La página que sigue lleva el mismo sentido. */
  orden?: "ASCENDENTE" | "DESCENDENTE" | undefined;
  limite?: number | undefined;
  /** El id del último comprobante visto: la página que sigue empieza después de él en el orden de la lista. */
  despuesDe?: string | undefined;
}>;

export type SucursalDeLaLista = Readonly<{ id: SucursalId; nombre: string; activa: boolean }>;

/** Una fila lista para mostrar: el importe ya lleva el signo de la nota de crédito y la letra sale del tipo. */
export type ComprobanteDeLaLista = Omit<FilaDeLaListaDeComprobantes, "total"> &
  Readonly<{
    letra: string | null;
    /** El total tal como se muestra: decimal exacto, con el signo menos de una nota de crédito. */
    importe: string;
    tratamiento: TratamientoDelTipo;
  }>;

export type ListaDeComprobantes = Readonly<{
  /** La UNA sucursal en la que se mira. */
  sucursal: SucursalDeLaLista;
  /** Las sucursales del alcance entre las que la persona puede elegir (sin «todas»): la pantalla ofrece el filtro solo si hay más de una. */
  sucursalesParaElegir: readonly SucursalDeLaLista[];
  filas: readonly ComprobanteDeLaLista[];
  /** Con qué comprobante se pide la página que sigue; `null` si no hay más. */
  siguiente: string | null;
}>;

/** El detalle listo para mostrar. De un tipo SIN tratamiento de libro IVA (tique factura A, tique y factura T) solo sale el total: ni neto, ni IVA, ni no gravado, ni exento, ni líneas con alícuota. */
export type DetalleDelComprobante = Omit<
  DetalleDeComprobante,
  "total" | "netoGravado" | "noGravado" | "exento" | "iva" | "lineas" | "notas"
> &
  Readonly<{
    letra: string | null;
    importe: string;
    tratamiento: TratamientoDelTipo;
    netoGravado: string | null;
    noGravado: string | null;
    exento: string | null;
    iva: string | null;
    lineas: readonly LineaDelDetalle[];
    notas: readonly (DetalleDeComprobante["notas"][number] & Readonly<{ importe: string }>)[];
    /** Los cobros de caja vinculados hoy (leídos en la misma foto que el resto). */
    cobrosVinculados: readonly CobroVinculado[];
    /** La factura está en la cuenta corriente del cliente: se cobra por ahí. */
    enCuentaCorriente: boolean;
  }>;

function limiteValido(limite: number | undefined): Resultado<number, "LIMITE_INVALIDO"> {
  if (limite === undefined) return ok(LIMITE_POR_OMISION);
  return Number.isInteger(limite) && limite >= 1 && limite <= LIMITE_MAXIMO
    ? ok(limite)
    : err("LIMITE_INVALIDO");
}

/** La fecha de un filtro: `YYYY-MM-DD` válida (calendario real) o se rechaza. */
function fechaDeFiltro(
  texto: string | undefined,
): Resultado<string | undefined, "FILTRO_INVALIDO"> {
  if (texto === undefined) return ok(undefined);
  const fecha = fechaCivilDesdeTexto(texto);
  return fecha.ok ? ok(fecha.valor) : err("FILTRO_INVALIDO");
}

/**
 * Lo previo de la lista y del detalle: el guard (`ventas_cargadas.ver`: los tres roles, sin permiso nuevo), que la empresa opere y las sucursales que el alcance deja ELEGIR para mirar (abiertas y cerradas: de una
 * cerrada se ve su historial). Cierra por defecto: sin persona, sin permiso o sin alcance no hay lectura.
 */
export async function entrar(
  tx: TxDeVentaSinEmision,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeVentaSinEmision,
  accion:
    | "ventas_cargadas.ver"
    | "ventas_cargadas.cargar"
    | "ventas_cargadas.exportar" = "ventas_cargadas.ver",
): Promise<R<readonly SucursalDeLaLista[]>> {
  const permiso = await exigirAccion(dependencias.reglas, accion, () =>
    tx.autorizacion.delActor(contexto),
  );
  if (!permiso.ok) return permiso;
  const opera = comprobarQueOpera(
    contexto.empresaId,
    await cargarEstadosDeLaEmpresa(tx, contexto.empresaId),
  );
  if (!opera.ok) return opera;
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto, {
    incluirDesactivadas: true,
  });
  const todas = await tx.sucursales.listar(contexto.empresaId);
  return ok(
    sucursalesEnAlcance(alcance, todas).map((s) => ({
      id: s.id,
      nombre: s.nombre,
      activa: s.activa,
    })),
  );
}

/** La UNA sucursal en la que trabaja la persona (`resolverSucursal`): la elegida si es del alcance, la única abierta si no eligió; si no, `SUCURSAL_NO_ELEGIDA` o `SUCURSAL_FUERA_DE_ALCANCE`. Nunca «todas». */
export function laSucursalDeLaPersona(
  elegibles: readonly SucursalDeLaLista[],
  elegidaTexto: string | null | undefined,
): R<SucursalDeLaLista> {
  const elegida =
    elegidaTexto === undefined || elegidaTexto === null ? null : sucursalId(elegidaTexto);
  const resuelta: Resultado<SucursalId, ErrorDeSucursalElegida> = resolverSucursal(
    elegida,
    elegibles,
  );
  if (!resuelta.ok) return resuelta;
  const sucursal = elegibles.find((s) => s.id === resuelta.valor);
  // Siempre está (`resolverSucursal` devuelve una de las elegibles); si no, cierra: ninguna sucursal.
  return sucursal === undefined ? err("SUCURSAL_FUERA_DE_ALCANCE") : ok(sucursal);
}

export const aLaLista = (f: FilaDeLaListaDeComprobantes): R<ComprobanteDeLaLista> => {
  const tratamiento = tratamientoDelTipo(f.tipo);
  const letra = letraDelTipo(f.tipo);
  const importe = importeConSigno(f.clase, f.total);
  // Un tipo desconocido o un importe que no es un decimal exacto no se inventan: la lectura cierra.
  if (tratamiento === null || letra === undefined || importe === null) {
    return err("COMPROBANTE_ILEGIBLE");
  }
  const { total: _total, ...resto } = f;
  void _total;
  return ok({ ...resto, letra, importe, tratamiento });
};

/**
 * La LISTA y el DETALLE de los comprobantes cargados (CVC-3b-1; solo lectura, `ventas_cargadas.ver`: los tres roles, sin permiso nuevo). Dentro de UNA transacción de solo lectura (un solo snapshot).
 *  - Lista: la UNA sucursal en la que mira la persona, que valida el servidor (`resolverSucursal`, como el listado del facturador): la elegida si es del alcance, la única abierta si no eligió, y si no `SUCURSAL_NO_ELEGIDA`;
 *    nunca «todas»; sin sucursales en el alcance no ve nada. Filtros: estado, punto de venta externo y fechas del comprobante. Orden total (fecha, tipo, letra, punto, número, id) y páginas por la clave del
 *    último comprobante visto: una carga en el medio no salta ni repite filas. Un cursor que no es de esa sucursal se rechaza (`CURSOR_INVALIDO`).
 *  - Detalle: un comprobante de la empresa y de una sucursal del alcance; si no, `COMPROBANTE_NO_ENCONTRADO` (igual para el que no existe, el de otra empresa y el de otra sucursal: no revela cuál).
 *  - Dinero: decimal exacto como texto; la nota de crédito, con su signo menos. Del tique factura A, el tique y la factura T solo sale el TOTAL (sin tratamiento de libro IVA, preguntas P1 y P5 al contador); un tipo
 *    que no es de venta cargada cierra (`COMPROBANTE_ILEGIBLE`). Nunca salen la clave de idempotencia ni la huella.
 */
export function armarConsultasDeComprobantes(dependencias: DependenciasDeVentaSinEmision) {
  return {
    listarComprobantesCargados: async (
      contexto: ContextoOperativo,
      entrada: EntradaDeLaListaDeComprobantes = {},
    ): Promise<R<ListaDeComprobantes>> => {
      const limite = limiteValido(entrada.limite);
      if (!limite.ok) return limite;
      if (entrada.estado !== undefined && !["CARGADO", "ANULADO"].includes(entrada.estado)) {
        return err("FILTRO_INVALIDO");
      }
      if (entrada.orden !== undefined && !["ASCENDENTE", "DESCENDENTE"].includes(entrada.orden)) {
        return err("FILTRO_INVALIDO");
      }
      const desde = fechaDeFiltro(entrada.desde);
      if (!desde.ok) return desde;
      const hasta = fechaDeFiltro(entrada.hasta);
      if (!hasta.ok) return hasta;
      if (desde.valor !== undefined && hasta.valor !== undefined && desde.valor > hasta.valor) {
        return err("FILTRO_INVALIDO");
      }
      for (const id of [
        entrada.puntoDeVentaExternoId,
        entrada.despuesDe,
        entrada.sucursalElegida,
      ]) {
        if (id !== undefined && id !== null && !ES_UUID.test(id))
          return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const elegibles = await entrar(tx, contexto, dependencias);
        if (!elegibles.ok) return elegibles;
        const resuelta = laSucursalDeLaPersona(elegibles.valor, entrada.sucursalElegida);
        if (!resuelta.ok) return resuelta;
        const sucursal = resuelta.valor;
        // Se pide una fila de más para saber si sigue algo y de dónde.
        const filas = await tx.lecturasDeComprobantes.lista(
          contexto.empresaId,
          {
            sucursalId: sucursal.id,
            estado: entrada.estado,
            puntoId: entrada.puntoDeVentaExternoId,
            desde: desde.valor,
            hasta: hasta.valor,
            orden: entrada.orden,
          },
          entrada.despuesDe ?? null,
          limite.valor + 1,
        );
        if (filas === null) return err("CURSOR_INVALIDO");
        const hayMas = filas.length > limite.valor;
        const visibles = hayMas ? filas.slice(0, limite.valor) : filas;
        const armadas: ComprobanteDeLaLista[] = [];
        for (const fila of visibles) {
          const armada = aLaLista(fila);
          if (!armada.ok) return armada;
          armadas.push(armada.valor);
        }
        return ok({
          sucursal,
          sucursalesParaElegir: elegibles.valor,
          filas: armadas,
          siguiente: hayMas ? (visibles[visibles.length - 1]?.id ?? null) : null,
        });
      });
    },

    detalleDelComprobanteCargado: async (
      contexto: ContextoOperativo,
      comprobanteId: string,
    ): Promise<R<DetalleDelComprobante>> => {
      if (typeof comprobanteId !== "string" || !ES_UUID.test(comprobanteId)) {
        return err("IDENTIFICADOR_INVALIDO");
      }
      return dependencias.transacciones.ejecutar({ contexto, ...LECTURA }, async (tx) => {
        const elegibles = await entrar(tx, contexto, dependencias);
        if (!elegibles.ok) return elegibles;
        const detalle = await tx.lecturasDeComprobantes.detalle(
          contexto.empresaId,
          elegibles.valor.map((s) => s.id),
          comprobanteId,
        );
        if (detalle === null) return err("COMPROBANTE_NO_ENCONTRADO");
        const tratamiento = tratamientoDelTipo(detalle.tipo);
        const letra = letraDelTipo(detalle.tipo);
        const importe = importeConSigno(detalle.clase, detalle.total);
        if (tratamiento === null || letra === undefined || importe === null) {
          return err("COMPROBANTE_ILEGIBLE");
        }
        const notas: DetalleDelComprobante["notas"][number][] = [];
        for (const nota of detalle.notas) {
          const importeDeLaNota = importeConSigno(nota.clase, nota.total);
          if (importeDeLaNota === null || tratamientoDelTipo(nota.tipo) === null) {
            return err("COMPROBANTE_ILEGIBLE");
          }
          notas.push({ ...nota, importe: importeDeLaNota });
        }
        const { total: _total, ...resto } = detalle;
        void _total;
        const cobrosVinculados = await tx.lecturasDeControles.cobrosVinculados(
          contexto.empresaId,
          detalle.id,
        );
        const enCuentaCorriente = await tx.cuentaDelComprobante.estaEnLaCuenta(
          contexto,
          detalle.id,
        );
        const soloElTotal = tratamiento === "SOLO_TOTAL";
        return ok({
          ...resto,
          letra,
          importe,
          tratamiento,
          // Sin tratamiento de libro IVA: aunque el comprobante guardado los traiga, no se exhiben.
          netoGravado: soloElTotal ? null : detalle.netoGravado,
          noGravado: soloElTotal ? null : detalle.noGravado,
          exento: soloElTotal ? null : detalle.exento,
          iva: soloElTotal ? null : detalle.iva,
          lineas: soloElTotal ? [] : detalle.lineas,
          notas,
          cobrosVinculados,
          enCuentaCorriente,
        });
      });
    },
  };
}

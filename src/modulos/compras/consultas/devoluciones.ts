import {
  comprasParaDevolverDentro,
  devolucionesPendientesDeNotaDentro,
  type DevolucionPendienteDeNota,
  type ComprasParaDevolver,
  type EntradaDeComprasParaDevolver,
  listarDevolucionesDentro,
  motivosDeDevolucionDentro,
  type MotivoDeDevolucion,
  obtenerDevolucionDentro,
  type DevolucionDeDetalle,
  type DevolucionDeLista,
  type EntradaDeListarDevoluciones,
  type PaginaDeDevoluciones,
} from "../casos-de-uso/lectura-devoluciones";
import { MAXIMO_DE_DEVOLUCIONES_POR_NOTA } from "../casos-de-uso/cubrir-devoluciones";
import type { LineaParaDevolverDeUnaCompra } from "../persistencia/lectura-de-compras-para-devolver";
import { esUuid } from "../persistencia/filas";
import { err } from "../../../primitivas/resultado/resultado";
import { type Lector, type RDeConsulta } from "./comun";

export type {
  DevolucionPendienteDeNota,
  ComprasParaDevolver,
  EntradaDeComprasParaDevolver,
  LineaParaDevolverDeUnaCompra,
  MotivoDeDevolucion,
  DevolucionDeDetalle,
  DevolucionDeLista,
  EntradaDeListarDevoluciones,
  PaginaDeDevoluciones,
};

export function armarConsultasDeDevoluciones(leer: Lector) {
  return {
    /** Las devoluciones al proveedor con su estado, de la más nueva a la más vieja, paginadas por cursor (guard `devoluciones_a_proveedor.ver`, en el alcance de sucursales de quien pide). */
    listarDevoluciones(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDeListarDevoluciones = {},
    ): Promise<RDeConsulta<PaginaDeDevoluciones>> {
      return leer(contexto, ["devoluciones_a_proveedor.ver"], (tx) =>
        listarDevolucionesDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Los motivos activos entre los que se elige al devolver (guard `devoluciones_a_proveedor.registrar`: quien no puede devolver no necesita la lista). */
    motivosDeDevolucion(
      contexto: Parameters<Lector>[0],
    ): Promise<RDeConsulta<readonly MotivoDeDevolucion[]>> {
      return leer(contexto, ["devoluciones_a_proveedor.registrar"], (tx) =>
        motivosDeDevolucionDentro(tx),
      );
    },
    /** Las compras confirmadas del proveedor con algo por devolver (guard `devoluciones_a_proveedor.registrar`: quien no puede devolver no necesita la lista), en la sucursal de trabajo y dentro del alcance de quien pide. */
    comprasParaDevolver(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDeComprasParaDevolver,
    ): Promise<RDeConsulta<ComprasParaDevolver>> {
      return leer(contexto, ["devoluciones_a_proveedor.registrar"], (tx) =>
        comprasParaDevolverDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Las devoluciones de un proveedor que esperan su nota de crédito (guard `notas_de_credito_de_proveedor.registrar`: es lo que ofrece cargar una nota). */
    devolucionesPendientesDeNota(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId: string }>,
    ): Promise<RDeConsulta<readonly DevolucionPendienteDeNota[]>> {
      return leer(contexto, ["notas_de_credito_de_proveedor.registrar"], (tx) =>
        devolucionesPendientesDeNotaDentro(tx, contexto, entrada, MAXIMO_DE_DEVOLUCIONES_POR_NOTA),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** El detalle de una devolución con sus líneas (guard `devoluciones_a_proveedor.ver`); `null` si no existe o no es del alcance de quien pide. */
    obtenerDevolucion(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ devolucionId: string }>,
    ): Promise<RDeConsulta<DevolucionDeDetalle | null>> {
      if (!esUuid(entrada.devolucionId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      return leer(contexto, ["devoluciones_a_proveedor.ver"], (tx) =>
        obtenerDevolucionDentro(tx, contexto, { devolucionId: entrada.devolucionId }),
      );
    },
  };
}

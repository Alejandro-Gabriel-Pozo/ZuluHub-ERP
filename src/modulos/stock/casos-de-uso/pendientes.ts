import type { ReglasDeEmpresa } from "../../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { ORIGEN_ANULACION_DE_ITEM, ORIGEN_EJEMPLAR_DE_TICKET } from "../dominio/movimiento";
import { jornadasDe } from "./lectura-de-lotes";
import { depositoDeVentaDe } from "./lectura-de-venta";
import { esErrorDePersistencia } from "../../../puertos/transacciones";
import type { ComoSeResolvio, PendienteDeDescontar } from "../persistencia/pendientes-de-descontar";
import { autorizar, exigirAlcanceDeSucursal } from "./comun";
import type { DependenciasDeStock, TxDeStock } from "./contrato";
import type { ErrorDeStock } from "./errores";
import { idDerivado } from "./id-derivado";
import { traducirMovimiento } from "./movimientos-comun";
import { registrarSalidaPorPerdida, registrarSalidaPorVenta } from "./salida-por-venta";

/**
 * «Ventas sin descontar» (dueño, 29/12/2026: «Al corregir el depósito o la receta, se descuenta desde ahí, una sola vez»). Un pendiente se cierra UNA vez, por uno de tres caminos: se descuenta, alguien dice que ya lo
 * ajustó a mano, o se anula su ticket. La salida usa el mismo camino que la venta (receta y depósito VIGENTES, opciones las vendidas) con un origen derivado del pendiente: el único de origen del libro impide
 * descontar dos veces, y el índice de 0343, resolver dos veces.
 */

export const ACCION_DE_PENDIENTE_RESUELTO = "STOCK_SIN_DESCONTAR_RESUELTO";

type R<S> = Resultado<S, ErrorDeStock>;

/**
 * El segundo que resuelve el mismo pendiente a la vez choca con el índice único de 0343. No está en la tabla de restricciones de stock porque es de la auditoría, no de una tabla de stock.
 */
export function traducirResolucion<S>(resultado: R<S>): R<S> {
  return !resultado.ok &&
    esErrorDePersistencia(resultado.error) &&
    resultado.error.tipo === "Unicidad" &&
    resultado.error.restriccion === "auditoria_empresa_sin_descontar_resuelto_uk"
    ? err("PENDIENTE_YA_RESUELTO")
    : traducirMovimiento(resultado);
}

/** El origen de la salida de un pendiente: derivado de él, así repetirlo es la misma salida. */
export const origenDelPendiente = (
  p: Pick<PendienteDeDescontar, "entidad" | "entidadId" | "renglon" | "productoId" | "motivo">,
): string =>
  idDerivado(
    ["venta_sin_descontar", p.entidad, p.entidadId, p.renglon ?? "", p.productoId, p.motivo].join(
      "|",
    ),
  );

/** Si la cuenta puede volver a hacerse: hace falta lo vendido, y lo que consume una opción vendida por peso no está definido. */
export const sePuedeRecalcular = (p: Pick<PendienteDeDescontar, "venta" | "motivo">): boolean =>
  p.venta !== null && p.motivo !== "OPCION_CON_CONSUMO_EN_VENTA_POR_PESO";

async function marcar(
  tx: Pick<TxDeStock, "auditoria">,
  contexto: ContextoOperativo,
  p: PendienteDeDescontar,
  como: ComoSeResolvio,
  movimientoId: string | null,
): Promise<void> {
  await tx.auditoria.registrar({
    empresaId: contexto.empresaId,
    actorPersonaId: contexto.personaId,
    accion: ACCION_DE_PENDIENTE_RESUELTO,
    entidad: p.entidad,
    entidadId: p.entidadId,
    despues: {
      ...(p.renglon === null ? {} : { renglon: p.renglon }),
      productoId: p.productoId,
      motivo: p.motivo,
      como,
      ...(movimientoId === null ? {} : { movimientoId }),
      sucursalId: p.sucursalId,
    },
  });
}

/** El pendiente pedido, de la empresa y de una sucursal del alcance de quien pide (uno ajeno no existe). */
async function cargar(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  id: unknown,
): Promise<R<PendienteDeDescontar>> {
  const permiso = await autorizar(tx, contexto, reglas, ["stock.ajustar"]);
  if (!permiso.ok) return permiso;
  if (typeof id !== "string") return err("IDENTIFICADOR_INVALIDO");
  const p = await tx.pendientesDeStock.pendiente(contexto.empresaId, id);
  if (p === null) return err("IDENTIFICADOR_INVALIDO");
  const alcance = await exigirAlcanceDeSucursal(tx, contexto, sucursalId(p.sucursalId));
  if (!alcance.ok) return alcance;
  return ok(p);
}

export type EntradaDeDescontarPendiente = Readonly<{
  pendienteId: string;
  /** `["stock.existencia_negativa"]` cuando la persona confirmó que va a quedar en negativo. */
  confirmaciones?: readonly string[] | undefined;
}>;
export type SalidaDeResolverPendiente = Readonly<{ yaEstaba: boolean }>;

async function descontar(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  reglas: ReglasDeEmpresa,
  entrada: EntradaDeDescontarPendiente,
): Promise<R<SalidaDeResolverPendiente>> {
  const cargado = await cargar(tx, contexto, reglas, entrada.pendienteId);
  if (!cargado.ok) return cargado;
  const p = cargado.valor;
  if (p.resuelto !== null) {
    return p.resuelto === "DESCONTADO" ? ok({ yaEstaba: true }) : err("PENDIENTE_YA_RESUELTO");
  }
  const venta = p.venta;
  if (venta === null || !sePuedeRecalcular(p)) return err("PENDIENTE_NO_RECALCULABLE");
  const deposito = await depositoDeVentaDe(tx, contexto, p.sucursalId);
  if (deposito === null) return err("DEPOSITO_NO_ENCONTRADO");
  const jornadas = await jornadasDe(tx, [sucursalId(p.sucursalId)], contexto.ahora);
  const hoy = fechaCivilDesdeTexto(jornadas.get(p.sucursalId) ?? "");
  if (!hoy.ok) return err("IDENTIFICADOR_INVALIDO");
  const origenId = origenDelPendiente(p);
  const comun = {
    accion: "stock.ajustar" as const,
    depositoId: deposito.depositoId,
    hechoEn: contexto.ahora,
    exigirTodo: true,
    confirmaciones: entrada.confirmaciones,
    renglones: p.cantidades.map((cantidad, i) => ({
      posicion: i + 1,
      productoId: venta.productoId,
      cantidad,
      unidadDeVentaId: venta.unidadDeVentaId,
      ...(venta.varianteVersionDeOpcionId === null
        ? {}
        : { varianteVersionDeOpcionId: venta.varianteVersionDeOpcionId }),
      opciones: venta.opciones.map((versionDeOpcionId) => ({ versionDeOpcionId })),
    })),
  };
  const salida =
    p.entidad === "ejemplar_de_ticket"
      ? await registrarSalidaPorVenta(tx, contexto, reglas, {
          ...comun,
          origen: { tipo: ORIGEN_EJEMPLAR_DE_TICKET, id: origenId },
          ejemplarDeLaVenta: p.entidadId,
          fechaDeNegocio: hoy.valor,
        })
      : await registrarSalidaPorPerdida(tx, contexto, reglas, {
          ...comun,
          origen: { tipo: ORIGEN_ANULACION_DE_ITEM, id: origenId },
        });
  if (!salida.ok) return salida;
  if (salida.valor.movimientoId === null) return err("PENDIENTE_SIN_NADA_QUE_DESCONTAR");
  await marcar(tx, contexto, p, "DESCONTADO", salida.valor.movimientoId);
  return ok({ yaEstaba: false });
}

export function armarDescontarPendiente(dependencias: DependenciasDeStock) {
  return async function descontarPendiente(
    contexto: ContextoOperativo,
    entrada: EntradaDeDescontarPendiente,
  ): Promise<R<SalidaDeResolverPendiente>> {
    const r = await dependencias.transacciones.ejecutar({ contexto }, (tx) =>
      descontar(tx, contexto, dependencias.reglas, entrada),
    );
    return traducirResolucion(r);
  };
}

export function armarAjustarPendiente(dependencias: DependenciasDeStock) {
  return async function ajustarPendiente(
    contexto: ContextoOperativo,
    entrada: Readonly<{ pendienteId: string }>,
  ): Promise<R<SalidaDeResolverPendiente>> {
    const r = await dependencias.transacciones.ejecutar(
      { contexto },
      async (tx): Promise<R<SalidaDeResolverPendiente>> => {
        const cargado = await cargar(tx, contexto, dependencias.reglas, entrada.pendienteId);
        if (!cargado.ok) return cargado;
        const p = cargado.valor;
        if (p.resuelto !== null) {
          return p.resuelto === "AJUSTADO_A_MANO"
            ? ok({ yaEstaba: true })
            : err("PENDIENTE_YA_RESUELTO");
        }
        await marcar(tx, contexto, p, "AJUSTADO_A_MANO", null);
        return ok({ yaEstaba: false });
      },
    );
    return traducirResolucion(r);
  };
}

/**
 * Al anular un ticket, en su transacción: los pendientes de ese ejemplar quedan cerrados y, de los que ya se habían descontado, se devuelven los orígenes para revertirlos. `lineas` acota por línea de la cuenta
 * (un plato compartido que otra cuenta sigue cobrando no se toca). No autoriza: la acción es la de anular el ticket.
 */
export async function cerrarPendientesDelEjemplar(
  tx: TxDeStock,
  contexto: ContextoOperativo,
  datos: Readonly<{ ejemplarId: string; incluye: (lineaId: string | null) => boolean }>,
): Promise<readonly string[]> {
  const aRevertir: string[] = [];
  const todos = await tx.pendientesDeStock.pendientesDe(
    contexto.empresaId,
    "ejemplar_de_ticket",
    datos.ejemplarId,
  );
  for (const p of todos) {
    if (!datos.incluye(p.renglon?.split(":")[0] ?? null)) continue;
    if (p.resuelto === "DESCONTADO") aRevertir.push(origenDelPendiente(p));
    else if (p.resuelto === null) await marcar(tx, contexto, p, "TICKET_ANULADO", null);
  }
  return aRevertir;
}

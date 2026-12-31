import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { compraObligatoriaAlDevolver } from "../dominio/devolucion";
import { esUuid } from "../dominio/identificadores";
import { nivelDeComprasDentro } from "./lectura-nivel";
import type {
  EstadoDeDevolucion,
  FiltroDeListaDeDevoluciones,
} from "../persistencia/repositorio-de-devoluciones";
import type { LineaParaDevolverDeUnaCompra } from "../persistencia/lectura-de-compras-para-devolver";
import type { TxDeConsultasDeCompras } from "./contrato";
import { TAMANO_DE_PAGINA } from "./lectura";

/**
 * Lo que leen las pantallas de devoluciones al proveedor (N4, E9 §3.10): la lista con su estado y el detalle con sus líneas. Todo filtra por la empresa del contexto y por el
 * alcance de sucursales de quien pide (nunca se asume «todas» por una sucursal que no se eligió).
 */

export type EntradaDeListarDevoluciones = Readonly<{
  /** Una sola sucursal (la de trabajo de quien pide): se cruza con su alcance, nunca lo amplía. */
  sucursalId?: string | undefined;
  proveedorId?: string | undefined;
  estado?: string | undefined;
  /** El `siguiente` de la página anterior. */
  despuesDe?: string | undefined;
}>;

export type DevolucionDeLista = Readonly<{
  devolucionId: string;
  numero: number;
  sucursalId: string;
  proveedorId: string;
  /** El nombre del proveedor; `null` si no se puede mostrar (parte anonimizada). */
  proveedorNombre: string | null;
  /** El nombre del motivo en la lista del sistema. */
  motivo: string;
  /** Jornada de la sucursal (`YYYY-MM-DD`). */
  fechaNegocio: string;
  estado: EstadoDeDevolucion;
  renglones: number;
  /** «Nota de crédito pendiente». */
  notaPendiente: boolean;
}>;

export type PaginaDeDevoluciones = Readonly<{
  filas: readonly DevolucionDeLista[];
  siguiente: string | null;
}>;

export type LineaDeDevolucionDeDetalle = Readonly<{
  numero: number;
  depositoId: string;
  articuloId: string;
  productoNombre: string;
  /** La unidad base del producto: en ella está `cantidad`. */
  unidadId: string;
  cantidad: string;
  /** De qué línea recibida se devolvió, si se dijo. */
  recepcionId: string | null;
  lineaDeRecepcion: number | null;
}>;

export type DevolucionDeDetalle = Readonly<{
  devolucionId: string;
  numero: number;
  sucursalId: string;
  proveedorId: string;
  proveedorNombre: string | null;
  motivo: string;
  remitoNumero: string | null;
  remitoFecha: string | null;
  fechaNegocio: string;
  estado: EstadoDeDevolucion;
  /** La factura de la nota que la cubre (mientras la cubra, no se anula). */
  facturaDeLaNotaId: string | null;
  notaPendiente: boolean;
  anuladaEn: Date | null;
  motivoDeAnulacion: string | null;
  lineas: readonly LineaDeDevolucionDeDetalle[];
}>;

const directorio = crearDirectorioDePartes();

type RLectura<S> = Resultado<S, "CURSOR_INVALIDO" | "IDENTIFICADOR_INVALIDO">;

/** `registrado_en` en texto de Postgres (con microsegundos y desfase) y el id, separados por `|`. */
export const FORMA_DEL_CURSOR_DE_DEVOLUCIONES =
  /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?[+-]\d{2}(?::\d{2})?)\|([0-9a-f-]{36})$/;

const ESTADOS: readonly string[] = [
  "CONFIRMADA",
  "ANULADA",
] satisfies readonly EstadoDeDevolucion[];
const esEstado = (texto: string): texto is EstadoDeDevolucion => ESTADOS.includes(texto);

export async function listarDevolucionesDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeListarDevoluciones,
): Promise<RLectura<PaginaDeDevoluciones>> {
  if (entrada.proveedorId !== undefined && !esUuid(entrada.proveedorId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (entrada.sucursalId !== undefined && !esUuid(entrada.sucursalId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (entrada.estado !== undefined && !esEstado(entrada.estado)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  let despuesDe: FiltroDeListaDeDevoluciones["despuesDe"] = null;
  if (entrada.despuesDe !== undefined) {
    const partes = FORMA_DEL_CURSOR_DE_DEVOLUCIONES.exec(entrada.despuesDe);
    if (partes === null || !esUuid(partes[2] as string)) return err("CURSOR_INVALIDO");
    despuesDe = { registradoTexto: partes[1] as string, id: partes[2] as string };
  }
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  // Una sola sucursal se cruza con el alcance: pedir una ajena da una lista vacía (indistinguible de que no haya), nunca «todas».
  const sucursales: FiltroDeListaDeDevoluciones["sucursales"] =
    entrada.sucursalId === undefined
      ? alcance
      : alcance === "TODAS" || alcance.some((s) => s === entrada.sucursalId)
        ? [entrada.sucursalId]
        : [];
  const filas = await tx.devolucionesAProveedor.listar(contexto.empresaId, {
    sucursales,
    proveedorId: entrada.proveedorId ?? null,
    estado: entrada.estado ?? null,
    despuesDe,
    limite: TAMANO_DE_PAGINA + 1,
  });
  const pagina = filas.slice(0, TAMANO_DE_PAGINA);
  const ultima = pagina.at(-1);
  const nombres = await directorio.nombresParaMostrar(tx, contexto.empresaId, [
    ...new Set(pagina.map((f) => f.proveedorId)),
  ]);
  return ok({
    filas: pagina.map((f) => ({
      devolucionId: f.id,
      numero: f.numero,
      sucursalId: f.sucursalId,
      proveedorId: f.proveedorId,
      proveedorNombre: nombres.get(f.proveedorId) ?? null,
      motivo: f.motivo,
      fechaNegocio: f.fechaNegocio,
      estado: f.estado,
      renglones: f.renglones,
      notaPendiente: f.notaPendiente,
    })),
    siguiente:
      filas.length > TAMANO_DE_PAGINA && ultima !== undefined
        ? `${ultima.registradoTexto}|${ultima.id}`
        : null,
  });
}

/** El detalle de una devolución; `null` si no existe, es de otra empresa o su sucursal no está en el alcance de quien pide (indistinguibles). */
export async function obtenerDevolucionDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ devolucionId: string }>,
): Promise<DevolucionDeDetalle | null> {
  const { empresaId } = contexto;
  const devolucion = await tx.devolucionesAProveedor.obtener(empresaId, entrada.devolucionId);
  if (devolucion === null) return null;
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  if (alcance !== "TODAS" && !alcance.some((s) => s === devolucion.sucursalId)) return null;
  const lineas = await tx.devolucionesAProveedor.lineasDe(empresaId, devolucion.id);
  const nombres = await directorio.nombresParaMostrar(tx, empresaId, [devolucion.proveedorId]);
  return {
    devolucionId: devolucion.id,
    numero: devolucion.numero,
    sucursalId: devolucion.sucursalId,
    proveedorId: devolucion.proveedorId,
    proveedorNombre: nombres.get(devolucion.proveedorId) ?? null,
    motivo: devolucion.motivo,
    remitoNumero: devolucion.remitoNumero,
    remitoFecha: devolucion.remitoFecha,
    fechaNegocio: devolucion.fechaNegocio,
    estado: devolucion.estado,
    notaPendiente: devolucion.notaPendiente,
    facturaDeLaNotaId: await tx.devolucionesAProveedor.facturaDeLaNotaQueCubre(
      empresaId,
      devolucion.id,
    ),
    anuladaEn: devolucion.anuladaEn,
    motivoDeAnulacion: devolucion.motivoDeAnulacion,
    lineas: lineas.map((l) => ({
      numero: l.numero,
      depositoId: l.depositoId,
      articuloId: l.articuloId,
      productoNombre: l.productoNombre,
      unidadId: l.unidadId,
      cantidad: l.cantidad,
      recepcionId: l.recepcionId,
      lineaDeRecepcion: l.lineaDeRecepcion,
    })),
  };
}

export type MotivoDeDevolucion = Readonly<{ id: string; nombre: string }>;

/** Los motivos que se ofrecen al devolver: la lista del sistema de motivos de rechazo, solo los activos (la base vuelve a comprobarlo al guardar). */
export async function motivosDeDevolucionDentro(
  tx: TxDeConsultasDeCompras,
): Promise<readonly MotivoDeDevolucion[]> {
  return tx.devolucionesAProveedor.motivosActivos();
}

/** Cuántas compras se ofrecen al elegir de cuál viene una devolución (las más recientes con algo por devolver). */
export const COMPRAS_PARA_DEVOLVER = 30;

export type EntradaDeComprasParaDevolver = Readonly<{
  proveedorId: string;
  /** La sucursal de trabajo de quien pide: se cruza con su alcance, nunca lo amplía. */
  sucursalId: string;
}>;

export type ComprasParaDevolver = Readonly<{
  /** Sin recepción separada cada línea de la devolución tiene que decir de qué compra viene. */
  compraObligatoria: boolean;
  lineas: readonly LineaParaDevolverDeUnaCompra[];
}>;

/**
 * Las compras confirmadas de un proveedor, en una sucursal, de las que todavía se puede devolver algo, con lo recibido de cada línea. Todo filtra por la empresa del contexto y por el alcance de
 * sucursales de quien pide: una sucursal fuera de su alcance da una lista vacía (indistinguible de que no haya). Solo informa; el tope lo vuelve a imponer el servidor y la base al devolver.
 */
export async function comprasParaDevolverDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeComprasParaDevolver,
): Promise<RLectura<ComprasParaDevolver>> {
  if (!esUuid(entrada.proveedorId) || !esUuid(entrada.sucursalId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  const { nivel } = await nivelDeComprasDentro(tx, contexto);
  const compraObligatoria = compraObligatoriaAlDevolver(nivel);
  if (alcance !== "TODAS" && !alcance.some((s) => s === entrada.sucursalId)) {
    return ok({ compraObligatoria, lineas: [] });
  }
  return ok({
    compraObligatoria,
    lineas: await tx.devolucionesAProveedor.lineasParaDevolver(contexto.empresaId, {
      proveedorId: entrada.proveedorId,
      sucursalId: entrada.sucursalId,
      limiteDeCompras: COMPRAS_PARA_DEVOLVER,
    }),
  });
}

export type DevolucionPendienteDeNota = Readonly<{
  devolucionId: string;
  numero: number;
  /** Jornada de la sucursal (`YYYY-MM-DD`). */
  fechaNegocio: string;
}>;

/** Las devoluciones de un proveedor que esperan su nota de crédito, dentro del alcance de quien pide: es lo que ofrece «Cargar nota de crédito». */
export async function devolucionesPendientesDeNotaDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ proveedorId: string }>,
  limite: number,
): Promise<RLectura<readonly DevolucionPendienteDeNota[]>> {
  if (!esUuid(entrada.proveedorId)) return err("IDENTIFICADOR_INVALIDO");
  const filas = await tx.devolucionesAProveedor.pendientesDeNota(contexto.empresaId, {
    proveedorId: entrada.proveedorId,
    sucursales: await tx.autorizacion.sucursalesDelActor(contexto),
    limite,
  });
  return ok(
    filas.map((f) => ({ devolucionId: f.id, numero: f.numero, fechaNegocio: f.fechaNegocio })),
  );
}

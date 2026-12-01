import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { esUuid } from "../dominio/identificadores";
import {
  cantidadPendiente,
  coberturaDeLaOrden,
  ESTADOS_DE_ORDEN,
  type CoberturaDeOrden,
  type EstadoDeOrden,
} from "../dominio/orden-de-compra";
import type { FiltroDeListaDeOrdenes } from "../persistencia/repositorio-de-ordenes";
import type { TxDeConsultasDeCompras } from "./contrato";
import { TAMANO_DE_PAGINA } from "./lectura";

/**
 * Lo que leen las pantallas de órdenes de compra (N4, E9 §3.10): la lista con su estado y el detalle con lo pedido y lo recibido por línea. Todo filtra por la empresa del
 * contexto y por el alcance de sucursales de quien pide (las PEDIDAS se ven en toda la empresa; el resto, una orden sin sucursal de destino, solo la ve quien tiene todas: nunca se asume «todas» por ella). Los precios solo se
 * leen si se piden y la consulta exige además `costos.ver` (el operador ve la orden sin precios).
 */

const directorio = crearDirectorioDePartes();

export type EntradaDeListarOrdenes = Readonly<{
  proveedorId?: string | undefined;
  estado?: string | undefined;
  /** El `siguiente` de la página anterior. */
  despuesDe?: string | undefined;
}>;

export type OrdenDeLista = Readonly<{
  ordenId: string;
  /** `null` mientras es BORRADOR. */
  numero: number | null;
  proveedorId: string;
  /** `null` si no se puede mostrar (parte anonimizada). */
  proveedorNombre: string | null;
  sucursalDestinoId: string | null;
  entrega: string | null;
  estado: EstadoDeOrden;
  cierreMotivo: "COMPLETA" | "CON_SALDO" | null;
  /** Cuánto de lo pedido llegó: se calcula con lo recibido, nunca se guarda. Una orden que no está pedida ni cerrada no recibió nada (`SIN_RECIBIR`). */
  cobertura: CoberturaDeOrden;
  renglones: number;
}>;

export type PaginaDeOrdenes = Readonly<{
  filas: readonly OrdenDeLista[];
  siguiente: string | null;
}>;

export type LineaDeOrdenDeDetalle = Readonly<{
  numero: number;
  productoId: string;
  /** `null` si el producto ya no se puede leer. */
  productoNombre: string | null;
  /** El código de la unidad base del producto (la unidad de la cantidad pedida); `null` con el producto. */
  unidadBase: string | null;
  /** En la unidad base del producto. */
  cantidadPedida: string;
  /** Lo recibido contra la línea (solo una orden pedida o cerrada tiene saldo; en borrador es `null`). */
  cantidadRecibida: string | null;
  /** Lo que falta recibir (pedido menos recibido, nunca negativo), en la unidad base; lo calcula el dominio, la pantalla no resta. `null` si un dato es ilegible. */
  cantidadPendiente: string | null;
  retirada: boolean;
  /** Solo si se pidió con precios (y la consulta exigió `costos.ver`); `undefined` si no. */
  precioUnitario?: string | null;
}>;

export type OrdenDeDetalle = Readonly<{
  ordenId: string;
  numero: number | null;
  proveedorId: string;
  proveedorNombre: string | null;
  sucursalDestinoId: string | null;
  entrega: string | null;
  estado: EstadoDeOrden;
  cierreMotivo: "COMPLETA" | "CON_SALDO" | null;
  cobertura: CoberturaDeOrden;
  version: number;
  lineas: readonly LineaDeOrdenDeDetalle[];
}>;

type RLectura<S> = Resultado<S, "CURSOR_INVALIDO" | "IDENTIFICADOR_INVALIDO">;

/** `creado_en` en texto de Postgres (con microsegundos y desfase) y el id, separados por `|`. */
export const FORMA_DEL_CURSOR_DE_ORDENES =
  /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?[+-]\d{2}(?::\d{2})?)\|([0-9a-f-]{36})$/;

const esEstadoDeOrden = (texto: string): texto is EstadoDeOrden =>
  (ESTADOS_DE_ORDEN as readonly string[]).includes(texto);

export async function listarOrdenesDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: EntradaDeListarOrdenes,
): Promise<RLectura<PaginaDeOrdenes>> {
  if (entrada.proveedorId !== undefined && !esUuid(entrada.proveedorId)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  if (entrada.estado !== undefined && !esEstadoDeOrden(entrada.estado)) {
    return err("IDENTIFICADOR_INVALIDO");
  }
  let despuesDe: FiltroDeListaDeOrdenes["despuesDe"] = null;
  if (entrada.despuesDe !== undefined) {
    const partes = FORMA_DEL_CURSOR_DE_ORDENES.exec(entrada.despuesDe);
    if (partes === null || !esUuid(partes[2] as string)) return err("CURSOR_INVALIDO");
    despuesDe = { creadoTexto: partes[1] as string, id: partes[2] as string };
  }
  const filas = await tx.ordenesDeCompra.listar(contexto.empresaId, {
    sucursales: await tx.autorizacion.sucursalesDelActor(contexto),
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
  // Solo una orden pedida o cerrada tiene saldo que mirar; la cantidad de filas de una página es chica y fija (`TAMANO_DE_PAGINA`).
  const coberturas = new Map<string, CoberturaDeOrden>();
  for (const f of pagina) {
    if (f.estado !== "PEDIDA" && f.estado !== "CERRADA") continue;
    const [lineas, saldos] = await Promise.all([
      tx.ordenesDeCompra.lineasDe(contexto.empresaId, f.id),
      tx.ordenesDeCompra.saldosDe(contexto.empresaId, f.id),
    ]);
    const recibidas = new Map(saldos.map((s) => [s.linea, s.recibida]));
    coberturas.set(
      f.id,
      coberturaDeLaOrden(
        lineas.map((l) => ({
          cantidadPedida: l.cantidadPedida,
          cantidadRecibida: recibidas.get(l.numero) ?? null,
          retirada: l.retirada,
        })),
      ),
    );
  }
  return ok({
    filas: pagina.map((f) => ({
      ordenId: f.id,
      numero: f.numero,
      proveedorId: f.proveedorId,
      proveedorNombre: nombres.get(f.proveedorId) ?? null,
      sucursalDestinoId: f.sucursalDestinoId,
      entrega: f.entrega,
      estado: f.estado,
      cierreMotivo: f.cierreMotivo,
      cobertura: coberturas.get(f.id) ?? "SIN_RECIBIR",
      renglones: f.renglones,
    })),
    siguiente:
      filas.length > TAMANO_DE_PAGINA && ultima !== undefined
        ? `${ultima.creadoTexto}|${ultima.id}`
        : null,
  });
}

/** El detalle de una orden; `null` si no existe, es de otra empresa o no está en el alcance de quien pide (indistinguibles). */
export async function obtenerOrdenDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  entrada: Readonly<{ ordenId: string; conPrecios: boolean }>,
): Promise<OrdenDeDetalle | null> {
  const { empresaId } = contexto;
  const orden = await tx.ordenesDeCompra.obtener(empresaId, entrada.ordenId);
  if (orden === null) return null;
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  // Una orden PEDIDA se ve en toda la empresa (se recibe donde llega la mercadería, dueño 01/12/2026); el resto, solo con destino en el alcance.
  if (
    orden.estado !== "PEDIDA" &&
    alcance !== "TODAS" &&
    (orden.sucursalDestinoId === null || !alcance.some((s) => s === orden.sucursalDestinoId))
  ) {
    return null;
  }
  const lineas = await tx.ordenesDeCompra.lineasDe(empresaId, orden.id);
  const saldos = new Map(
    (await tx.ordenesDeCompra.saldosDe(empresaId, orden.id)).map((s) => [s.linea, s.recibida]),
  );
  const productos = new Map(
    (
      await tx.productosParaCompras.deVarios(
        empresaId,
        lineas.map((l) => l.productoId),
      )
    ).map((p) => [p.id, p]),
  );
  const nombres = await directorio.nombresParaMostrar(tx, empresaId, [orden.proveedorId]);
  const lineasDeDetalle = lineas.map((l) => ({
    numero: l.numero,
    productoId: l.productoId,
    productoNombre: productos.get(l.productoId)?.nombre ?? null,
    unidadBase: productos.get(l.productoId)?.unidadBaseId ?? null,
    cantidadPedida: l.cantidadPedida,
    cantidadRecibida: saldos.get(l.numero) ?? null,
    cantidadPendiente: cantidadPendiente(l.cantidadPedida, saldos.get(l.numero) ?? null),
    retirada: l.retirada,
    ...(entrada.conPrecios ? { precioUnitario: l.precioUnitario } : {}),
  }));
  return {
    ordenId: orden.id,
    numero: orden.numero,
    proveedorId: orden.proveedorId,
    proveedorNombre: nombres.get(orden.proveedorId) ?? null,
    sucursalDestinoId: orden.sucursalDestinoId,
    entrega: orden.entrega,
    estado: orden.estado,
    cierreMotivo: orden.cierreMotivo,
    cobertura:
      orden.estado === "PEDIDA" || orden.estado === "CERRADA"
        ? coberturaDeLaOrden(lineasDeDetalle)
        : "SIN_RECIBIR",
    version: orden.version,
    lineas: lineasDeDetalle,
  };
}

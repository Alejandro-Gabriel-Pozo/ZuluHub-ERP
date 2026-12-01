import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CoberturaDeOrden, EstadoDeOrden } from "../modulos/compras/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAnularOrden,
  entradaDeCrearOrden,
  entradaDeListarOrdenes,
  entradaDeOrden,
} from "./entradas-de-ordenes";
import { accionDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * Las pantallas de «Órdenes de compra» (N4): la lista, el detalle, «Nueva orden» (borrador), «Pedir» y «Anular». Cada una es una LECTURA (la lista y el detalle: no escriben ni auditan) o un caso de uso del módulo, que
 * ya trae su permiso, su alcance de sucursal, la perilla del plan, su idempotencia y su transacción (`crearOrden`, `pedirOrden`, `anularOrden`). Acá solo se arma el pedido:
 *  - **La empresa y la persona salen del contexto**, nunca del pedido. El alcance de sucursales lo aplica la consulta (una orden sin destino solo la ve quien tiene todas).
 *  - **El detalle de una orden ajena o fuera del alcance es indistinguible de una que no existe.**
 *  - Todo sale campo por campo (lista de permitidos). Los ids de persona NO salen. Los precios solo salen si la persona puede ver costos: lo decide el servidor (`conPrecios`), no el pedido.
 *  - Los errores de negocio salen como el genérico (`errores-de-compras.ts`).
 * Previene: una orden repetida por doble toque o reintento, un número repetido, una orden editada o pedida por quien no puede y una orden ajena. Chequeo: `test/integracion/compras-ordenes-web.test.ts`.
 */

export type DependenciasDeOrdenesWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeCompras"]>, "listarOrdenes" | "obtenerOrden">;
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "crearOrden" | "pedirOrden" | "anularOrden"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type ListaDeOrdenesParaLaPantalla = Readonly<{
  ordenes: readonly Readonly<{
    ordenId: string;
    /** `null` mientras es borrador: el número se asigna al pedir. */
    numero: number | null;
    /** El nombre del proveedor; `null` si no se puede mostrar (parte anonimizada). */
    proveedor: string | null;
    sucursalDestinoId: string | null;
    entrega: string | null;
    estado: EstadoDeOrden;
    cobertura: CoberturaDeOrden;
  }>[];
  /** El cursor de la página que sigue; `null` en la última. */
  siguiente: string | null;
}>;

/** Las órdenes dentro del alcance de la persona, de la más nueva a la más vieja. Sin filtros en la primera versión. */
export function listarLasOrdenes(
  d: DependenciasDeOrdenesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ListaDeOrdenesParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeListarOrdenes,
    (entrada) =>
      d.consultas().listarOrdenes(contexto, {
        ...(entrada.despuesDe === null ? {} : { despuesDe: entrada.despuesDe }),
      }),
    (pagina) => ({
      ordenes: pagina.filas.map((f) => ({
        ordenId: f.ordenId,
        numero: f.numero,
        proveedor: f.proveedorNombre,
        sucursalDestinoId: f.sucursalDestinoId,
        entrega: f.entrega,
        estado: f.estado,
        cobertura: f.cobertura,
      })),
      siguiente: pagina.siguiente,
    }),
  );
}

export type FichaDeOrdenParaLaPantalla = Readonly<{
  ordenId: string;
  numero: number | null;
  proveedor: string | null;
  proveedorId: string;
  sucursalDestinoId: string | null;
  entrega: string | null;
  estado: EstadoDeOrden;
  cierreMotivo: "COMPLETA" | "CON_SALDO" | null;
  cobertura: CoberturaDeOrden;
  lineas: readonly Readonly<{
    numero: number;
    productoId: string;
    producto: string | null;
    /** El código de la unidad base: la de la cantidad pedida y la recibida. */
    unidad: string | null;
    cantidadPedida: string;
    /** `null` si la línea no tiene saldo (la orden sigue en borrador). */
    cantidadRecibida: string | null;
    /** Lo que falta recibir, calculado por el servidor (la pantalla no resta); `null` si un dato es ilegible. */
    cantidadPendiente: string | null;
    /** Solo si la persona puede ver costos; `undefined` si no (el operador ve la orden sin precios). */
    precio?: string | null;
  }>[];
}>;

/** El detalle de una orden. Sin `conPrecios` (la persona no ve costos) ningún precio sale. Las líneas retiradas de un borrador no se muestran. */
export function fichaDeLaOrden(
  d: DependenciasDeOrdenesWeb,
  contexto: ContextoOperativo,
  ordenId: string,
  conPrecios: boolean,
): Promise<Respuesta<FichaDeOrdenParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { ordenId },
    entradaDeOrden,
    async (entrada) => {
      const orden = await d
        .consultas()
        .obtenerOrden(contexto, { ordenId: entrada.ordenId, conPrecios });
      if (!orden.ok) return orden;
      if (orden.valor === null) return err("ORDEN_NO_ENCONTRADA");
      return ok(orden.valor);
    },
    (o) => ({
      ordenId: o.ordenId,
      numero: o.numero,
      proveedor: o.proveedorNombre,
      proveedorId: o.proveedorId,
      sucursalDestinoId: o.sucursalDestinoId,
      entrega: o.entrega,
      estado: o.estado,
      cierreMotivo: o.cierreMotivo,
      cobertura: o.cobertura,
      lineas: o.lineas
        .filter((l) => !l.retirada)
        .map((l) => ({
          numero: l.numero,
          productoId: l.productoId,
          producto: l.productoNombre,
          unidad: l.unidadBase,
          cantidadPedida: l.cantidadPedida,
          cantidadRecibida: l.cantidadRecibida,
          cantidadPendiente: l.cantidadPendiente,
          ...(l.precioUnitario === undefined ? {} : { precio: l.precioUnitario }),
        })),
    }),
  );
}

export type OrdenCreadaParaLaPantalla = Readonly<{
  ordenId: string;
  /** `true`: era la misma orden de un envío anterior (doble toque, reintento): no se escribió ni se auditó nada de nuevo. */
  yaExistia: boolean;
}>;

/**
 * «Nueva orden»: crea la orden en BORRADOR (todavía sin número) con `crearOrden`, una transacción que ya trae la idempotencia (la misma clave con el mismo contenido devuelve la misma orden; la misma clave con otro
 * contenido se rechaza). El permiso (`ordenes_de_compra.crear`), el alcance de la sucursal, la perilla del plan y que el proveedor, la sucursal y los productos sirvan los decide el caso de uso adentro.
 */
export function crearLaOrden(
  d: DependenciasDeOrdenesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<OrdenCreadaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeCrearOrden,
    (entrada) => d.casosDeUso().crearOrden(contexto, entrada),
    (salida) => ({ ordenId: salida.ordenId, yaExistia: salida.yaExistia }),
  );
}

export type OrdenPedidaParaLaPantalla = Readonly<{
  numero: number;
  /** `true`: la orden ya estaba pedida: no se escribió ni se auditó nada de nuevo; el número es el mismo. */
  yaEstaba: boolean;
}>;

/** «Pedir»: del borrador a pedida; la base asigna el número (único por empresa, sin repetirse aunque dos personas pidan a la vez). Pedir dos veces es una sola orden con un solo número. */
export function pedirLaOrden(
  d: DependenciasDeOrdenesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<OrdenPedidaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeOrden,
    (entrada) => d.casosDeUso().pedirOrden(contexto, entrada),
    (salida) => ({ numero: salida.numero, yaEstaba: salida.yaEstaba }),
  );
}

/** «Anular» (borrador o pedida, con motivo): nada se borra, queda con quién y cuándo. Con recepciones vigentes se rechaza (primero se anulan). */
export function anularLaOrden(
  d: DependenciasDeOrdenesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularOrden,
    (entrada) => d.casosDeUso().anularOrden(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaEstaba }),
  );
}

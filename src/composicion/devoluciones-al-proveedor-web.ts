import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EstadoDeDevolucion, MotivoDeDevolucion } from "../modulos/compras/publico";
import { err, ok } from "../primitivas/resultado/resultado";
import { aRespuestaDeExcepcion, errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeAnularDevolucion,
  entradaDeComprasParaDevolver,
  entradaDeDevolverAlProveedor,
  entradaDeFichaDeDevolucion,
  entradaDeListarDevoluciones,
} from "./entradas-de-devoluciones-al-proveedor";
import { accionDeCompras, traducirErrorDeCompras } from "./errores-de-compras";
import type { Web } from "./web";

/**
 * Las pantallas de «Devoluciones al proveedor» (Compras N4): la lista, la ficha, la hoja «Devolver» y «Anular». Cada una es una LECTURA (no escribe ni audita) o un caso de uso del módulo, que ya trae su
 * permiso (`devoluciones_a_proveedor.registrar` y `stock.registrar_salida`; `.anular` y `stock.anular`), su alcance de sucursal, su idempotencia (la clave del envío) y una sola transacción con la salida de
 * stock y la auditoría (`devolverAlProveedor`, `anularDevolucion`: la anulación es un registro espejo, nada se borra). Acá solo se arma el pedido:
 *  - **La empresa y la persona salen del contexto; la sucursal de la lista y de la hoja la pone el servidor** (la elegida en este dispositivo y validada contra el alcance de la persona), nunca la del navegador.
 *  - **La ficha de una devolución de otra sucursal es indistinguible de una que no existe.**
 *  - **Se devuelve de los depósitos activos de la sucursal** (normales, cuarentena y rechazo; `seOfreceParaDevolver`): lo que la hoja ofrece sale de la existencia que stock informa para esos depósitos; el depósito y los
 *    productos que viajan igual los vuelve a validar el caso de uso. El tope lo pone el control `stock.existencia_negativa` de la empresa (no hay tope duro por lote: la devolución es por producto y depósito).
 *  - Todo sale campo por campo (lista de permitidos). Los ids de persona NO salen. Los errores de negocio salen como el genérico (`errores-de-compras.ts`).
 * Previene: una devolución repetida por doble toque o reintento, una devolución en la sucursal o empresa que diga el navegador, una ficha ajena. Chequeo: `test/integracion/compras-devoluciones-web.test.ts`.
 */

export type DependenciasDeDevolucionesAlProveedorWeb = Readonly<{
  consultas: () => Pick<
    ReturnType<Web["consultasDeCompras"]>,
    "listarDevoluciones" | "obtenerDevolucion" | "motivosDeDevolucion" | "comprasParaDevolver"
  >;
  consultasDeStock: () => Pick<
    ReturnType<Web["consultasDeStock"]>,
    "listarDepositos" | "existencias"
  >;
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeCompras"]>,
    "devolverAlProveedor" | "anularDevolucion"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type ListaDeDevolucionesParaLaPantalla = Readonly<{
  devoluciones: readonly Readonly<{
    devolucionId: string;
    numero: number;
    /** El nombre del proveedor; `null` si no se puede mostrar (parte anonimizada). */
    proveedor: string | null;
    motivo: string;
    fechaNegocio: string;
    estado: EstadoDeDevolucion;
    notaPendiente: boolean;
    renglones: number;
  }>[];
  /** El cursor de la página que sigue; `null` en la última. */
  siguiente: string | null;
}>;

/** Las devoluciones de la sucursal que fija el servidor, de la más nueva a la más vieja. */
export function listarLasDevoluciones(
  d: DependenciasDeDevolucionesAlProveedorWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ListaDeDevolucionesParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeListarDevoluciones,
    (entrada) =>
      d.consultas().listarDevoluciones(contexto, {
        sucursalId,
        ...(entrada.despuesDe === null ? {} : { despuesDe: entrada.despuesDe }),
      }),
    (pagina) => ({
      devoluciones: pagina.filas.map((f) => ({
        devolucionId: f.devolucionId,
        numero: f.numero,
        proveedor: f.proveedorNombre,
        motivo: f.motivo,
        fechaNegocio: f.fechaNegocio,
        estado: f.estado,
        notaPendiente: f.notaPendiente,
        renglones: f.renglones,
      })),
      siguiente: pagina.siguiente,
    }),
  );
}

export type FichaDeDevolucionParaLaPantalla = Readonly<{
  devolucionId: string;
  numero: number;
  proveedor: string | null;
  motivo: string;
  fechaNegocio: string;
  /** El remito de devolución, si se escribió. */
  remito: Readonly<{ numero: string; fecha: string }> | null;
  estado: EstadoDeDevolucion;
  notaPendiente: boolean;
  /** Solo si está anulada: el motivo que se escribió. */
  facturaDeLaNotaId: string | null;
  motivoDeAnulacion: string | null;
  lineas: readonly Readonly<{
    numero: number;
    producto: string;
    /** Texto decimal exacto, en la unidad base del producto. */
    cantidad: string;
    unidadId: string;
  }>[];
}>;

/** La ficha de una devolución de la sucursal de quien pide; una de otra sucursal u otra empresa es indistinguible de una que no existe. */
export function fichaDeLaDevolucion(
  d: DependenciasDeDevolucionesAlProveedorWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  devolucionId: string,
): Promise<Respuesta<FichaDeDevolucionParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    { devolucionId },
    entradaDeFichaDeDevolucion,
    async (entrada) => {
      const ficha = await d.consultas().obtenerDevolucion(contexto, entrada);
      if (!ficha.ok) return ficha;
      if (ficha.valor === null || ficha.valor.sucursalId !== sucursalId) {
        return err("DEVOLUCION_NO_ENCONTRADA");
      }
      return ok(ficha.valor);
    },
    (f) => ({
      devolucionId: f.devolucionId,
      numero: f.numero,
      proveedor: f.proveedorNombre,
      motivo: f.motivo,
      fechaNegocio: f.fechaNegocio,
      remito:
        f.remitoNumero === null || f.remitoFecha === null
          ? null
          : { numero: f.remitoNumero, fecha: f.remitoFecha },
      estado: f.estado,
      notaPendiente: f.notaPendiente,
      facturaDeLaNotaId: f.facturaDeLaNotaId,
      motivoDeAnulacion: f.motivoDeAnulacion,
      lineas: f.lineas.map((l) => ({
        numero: l.numero,
        producto: l.productoNombre,
        cantidad: l.cantidad,
        unidadId: l.unidadId,
      })),
    }),
  );
}

export type HojaDeDevolverParaLaPantalla = Readonly<{
  /** Los depósitos activos de la sucursal (cualquier uso), con lo que hay para devolver en cada uno. */
  depositos: readonly Readonly<{
    id: string;
    nombre: string;
    productos: readonly Readonly<{
      productoId: string;
      nombre: string;
      unidadId: string;
      /** Texto decimal exacto de lo que hay en el depósito. */
      existencia: string;
    }>[];
  }>[];
  motivos: readonly MotivoDeDevolucion[];
}>;

/** Los usos de depósito de los que se ofrece devolver (decisión del dueño, 01/12/2026, DEC-COM-021: también los depósitos normales): cambiar de dónde se ofrece es cambiar ESTA línea. */
export const USOS_DE_DEPOSITO_PARA_DEVOLVER: readonly string[] = [
  "NORMAL",
  "CUARENTENA",
  "RECHAZO",
];

/** Un depósito se ofrece en la hoja si está activo, es de la sucursal de trabajo y es de un uso de los que se devuelve. Una regla, un lugar. */
export function seOfreceParaDevolver(
  deposito: Readonly<{ activo: boolean; uso: string; sucursalId: string }>,
  sucursalId: string,
): boolean {
  return (
    deposito.activo &&
    deposito.sucursalId === sucursalId &&
    USOS_DE_DEPOSITO_PARA_DEVOLVER.includes(deposito.uso)
  );
}

/** Las páginas de existencias que se recorren por depósito antes de dejar de pedir más (un depósito de rechazo con más de 50 × este número de productos es raro: lo que sobre no se ofrece). */
const PAGINAS_POR_DEPOSITO = 20;

/** `true` si el texto decimal de una existencia es mayor que cero (lo que está en cero o en negativo no se ofrece para devolver). */
const hayExistencia = (existencia: string): boolean =>
  !existencia.startsWith("-") && /[1-9]/.test(existencia);

/**
 * Lo que la hoja «Devolver» necesita: los depósitos de la sucursal con sus existencias, y los motivos de la lista del sistema. Es una LECTURA: pide `stock.ver` (la existencia) y
 * `devoluciones_a_proveedor.registrar` (los motivos): quien no puede devolver no ve la hoja. Sin depósitos de ese uso la hoja queda vacía (la pantalla lo dice).
 */
export async function hojaDeDevolver(
  d: DependenciasDeDevolucionesAlProveedorWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<HojaDeDevolverParaLaPantalla>> {
  const fallo = (error: unknown): Respuesta<never> => ({
    ok: false,
    error: errorAPublico(error, d.respuesta),
  });
  try {
    const motivos = await d.consultas().motivosDeDevolucion(contexto);
    if (!motivos.ok) return fallo(traducirErrorDeCompras(motivos.error));
    const lista = await d.consultasDeStock().listarDepositos(contexto, { sucursalId });
    if (!lista.ok) return fallo(lista.error);
    const depositos = [];
    for (const deposito of lista.valor) {
      if (!seOfreceParaDevolver(deposito, sucursalId)) continue;
      const productos = [];
      let despuesDe = undefined;
      for (let pagina = 0; pagina < PAGINAS_POR_DEPOSITO; pagina++) {
        const leida = await d
          .consultasDeStock()
          .existencias(contexto, { depositoId: deposito.id, despuesDe });
        if (!leida.ok) return fallo(leida.error);
        for (const e of leida.valor.existencias) {
          if (hayExistencia(e.existencia)) {
            productos.push({
              productoId: e.productoId,
              nombre: e.nombre,
              unidadId: e.unidadId,
              existencia: e.existencia,
            });
          }
        }
        if (leida.valor.siguiente === null) break;
        despuesDe = leida.valor.siguiente;
      }
      depositos.push({ id: deposito.id, nombre: deposito.nombre, productos });
    }
    return { ok: true, dato: { depositos, motivos: motivos.valor } };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

export type ComprasParaDevolverParaLaPantalla = Readonly<{
  /** Cada línea de la devolución tiene que decir de qué compra viene (compras sin recepción separada). */
  compraObligatoria: boolean;
  /** Una fila por línea de compra con algo por devolver, de la compra más nueva a la más vieja. */
  lineas: readonly Readonly<{
    recepcionId: string;
    /** El número de la compra. */
    compraNumero: number;
    /** Jornada de la compra (`AAAA-MM-DD`). */
    fechaNegocio: string;
    linea: number;
    productoId: string;
    /** Texto decimal exacto de lo recibido de la línea, en la unidad base del producto. */
    recibido: string;
  }>[];
}>;

/**
 * Las compras del proveedor de las que se puede elegir que viene una devolución: confirmadas, de la sucursal con la que trabaja la persona (la pone el servidor, nunca el navegador), con algo por devolver y
 * dentro del alcance de la persona. Es una LECTURA: pide `devoluciones_a_proveedor.registrar`. Solo informa: el tope y la pertenencia a la empresa y al proveedor los vuelve a decidir el servidor al guardar.
 */
export function comprasParaDevolver(
  d: DependenciasDeDevolucionesAlProveedorWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<ComprasParaDevolverParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeComprasParaDevolver,
    (entrada) => d.consultas().comprasParaDevolver(contexto, { ...entrada, sucursalId }),
    ({ compraObligatoria, lineas }) => ({
      compraObligatoria,
      lineas: lineas.map((l) => ({
        recepcionId: l.recepcionId,
        compraNumero: l.compraNumero,
        fechaNegocio: l.fechaNegocio,
        linea: l.linea,
        productoId: l.productoId,
        recibido: l.recibido,
      })),
    }),
  );
}

export type DevolucionRegistradaParaLaPantalla = Readonly<{
  devolucionId: string;
  numero: number;
  /** `true`: era la misma devolución de un envío anterior (doble toque, reintento): no se escribió ni se auditó nada de nuevo. */
  yaExistia: boolean;
}>;

/**
 * «Devolver»: registra la devolución en la sucursal con la que trabaja la persona. Un solo caso de uso, una transacción: la devolución con sus líneas, la salida de stock con su motivo y la auditoría.
 * La clave del envío es la idempotencia (la misma clave con el mismo contenido devuelve lo hecho; con otro contenido se rechaza). El permiso, el alcance de la sucursal, el nivel de la empresa y el
 * control de existencia negativa los decide el caso de uso adentro. Devolver mercadería NO devuelve dinero ni crea una nota de crédito.
 */
export function devolverAlProveedor(
  d: DependenciasDeDevolucionesAlProveedorWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<DevolucionRegistradaParaLaPantalla>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeDevolverAlProveedor,
    (entrada) =>
      d.casosDeUso().devolverAlProveedor(contexto, {
        clave: entrada.clave,
        sucursalId,
        proveedorId: entrada.proveedorId,
        depositoId: entrada.depositoId,
        motivoId: entrada.motivoId,
        confirmoExistenciaNegativa: entrada.confirmoExistenciaNegativa,
        remito: entrada.remito,
        lineas: entrada.lineas.map((l) => ({
          productoId: l.productoId,
          cantidad: l.cantidad,
          ...(l.origen === null
            ? {}
            : { recepcionId: l.origen.recepcionId, lineaDeRecepcion: l.origen.lineaDeRecepcion }),
        })),
      }),
    (salida) => ({
      devolucionId: salida.devolucionId,
      numero: salida.numero,
      yaExistia: salida.yaExistia,
    }),
  );
}

/** «Anular devolución», con su motivo: la mercadería vuelve al depósito con una anulación espejo y la devolución queda «Anulada» con quién y por qué. Anular una ya anulada no escribe. */
export function anularLaDevolucion(
  d: DependenciasDeDevolucionesAlProveedorWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ anulada: true }>>> {
  return accionDeCompras(
    d.respuesta,
    crudo,
    entradaDeAnularDevolucion,
    (entrada) => d.casosDeUso().anularDevolucion(contexto, entrada),
    () => ({ anulada: true as const }),
  );
}

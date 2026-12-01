import {
  formatearCantidad,
  formatearFecha,
  formatearImporte,
} from "../../../patrones/formato-fiscal";
import {
  paginaSiguienteDe,
  type EnlaceDePaginaSiguiente,
} from "../../../patrones/paginacion-por-cursor";
import { nombreDeUnidad, renglonNuevo, type ContraLaOrden } from "../nueva/modelo-de-nueva-compra";
import {
  direccionDeLaListaDeOrdenes,
  rutaDeLaOrden,
  rutaDeRecibirContraLaOrden,
} from "../rutas-de-compras";
import type { TextosDeOrdenes } from "./textos-de-ordenes";

/**
 * El modelo de vista de «Órdenes de compra» (N4; maqueta `orden.html`): cada fila de la lista, el detalle de una orden y lo que se ofrece según el permiso. Puro: sin React ni servidor. Lo que llega es lo que entrega
 * el servidor (`ordenes-web.ts`): cantidades y precios como texto decimal, fechas `AAAA-MM-DD`. El modelo NO calcula nada (ni lo recibido ni lo que falta): muestra lo que devolvió el servidor. Sin precios para quien no
 * ve costos (el campo no llega). Todo dato ausente es «—», nunca cero.
 */

type EstadoDeOrden = "BORRADOR" | "PEDIDA" | "CERRADA" | "ANULADA";
type CoberturaDeOrden = "SIN_RECIBIR" | "RECIBIDA_PARCIAL" | "RECIBIDA";

export type ListaDeOrdenesParaLaPantalla = Readonly<{
  ordenes: readonly Readonly<{
    ordenId: string;
    /** `null` mientras es borrador: el número se asigna al pedir. */
    numero: number | null;
    proveedor: string | null;
    sucursalDestino: string | null;
    entrega: string | null;
    estado: EstadoDeOrden;
    cobertura: CoberturaDeOrden;
  }>[];
  siguiente: string | null;
}>;

export type FichaDeOrdenParaLaPantalla = Readonly<{
  ordenId: string;
  numero: number | null;
  proveedor: string | null;
  sucursalDestino: string | null;
  entrega: string | null;
  estado: EstadoDeOrden;
  cobertura: CoberturaDeOrden;
  lineas: readonly Readonly<{
    numero: number;
    producto: string | null;
    unidad: string | null;
    cantidadPedida: string;
    cantidadRecibida: string | null;
    precio?: string | null;
  }>[];
}>;

/** Lo que necesita «Recibir contra esta orden»: el proveedor (fijo) y las líneas con lo que falta recibir, tal como lo calculó el servidor. */
export type OrdenParaRecibir = Readonly<{
  ordenId: string;
  proveedorId: string;
  proveedor: string;
  lineas: readonly Readonly<{
    lineaDeOrden: number;
    productoId: string;
    producto: string;
    unidad: string;
    pendiente: string;
  }>[];
}>;

/** Lo que la persona puede hacer con una orden; todo nace cerrado. Solo ayuda para ofrecer o esconder botones: el servidor vuelve a decidir al actuar. */
export type AccionesDeLaOrden = Readonly<{
  crear: boolean;
  pedir: boolean;
  anular: boolean;
  recibir: boolean;
}>;
export const SIN_ACCIONES_DE_LA_ORDEN: AccionesDeLaOrden = {
  crear: false,
  pedir: false,
  anular: false,
  recibir: false,
};

const SIN_DATO = "—";

/** El texto del estado guardado de una orden. */
function textoDelEstado(estado: EstadoDeOrden, textos: TextosDeOrdenes): string {
  switch (estado) {
    case "BORRADOR":
      return textos.borrador;
    case "PEDIDA":
      return textos.pedida;
    case "CERRADA":
      return textos.cerrada;
    case "ANULADA":
      return textos.anulada;
  }
}

/** Cuánto llegó, calculado por el servidor; solo se muestra de una orden pedida o cerrada (un borrador o una anulada no recibieron nada). */
function textoDeLaCobertura(
  estado: EstadoDeOrden,
  cobertura: CoberturaDeOrden,
  textos: TextosDeOrdenes,
): string | null {
  if (estado !== "PEDIDA" && estado !== "CERRADA") return null;
  switch (cobertura) {
    case "SIN_RECIBIR":
      return textos.sinRecibir;
    case "RECIBIDA_PARCIAL":
      return textos.recibidaParcial;
    case "RECIBIDA":
      return textos.recibida;
  }
}

const tituloDeLaOrden = (numero: number | null, textos: TextosDeOrdenes): string =>
  numero === null ? textos.borrador : `${textos.orden} ${String(numero)}`;

type FilaArmada = Readonly<{
  id: string;
  href: string;
  /** «Orden 12 · Distribuidora Central» o «Borrador · Distribuidora Central». */
  titulo: string;
  /** El estado, cuánto llegó y la entrega: «Pedida · Recibida parcial · Entrega prevista 05/12/2026». */
  segunda: string;
  nombreAccesible: string;
}>;

export type ListaDeOrdenesArmada = Readonly<{
  filas: readonly FilaArmada[];
  /** «Sin resultados» si no hay filas; `null` si las hay. */
  vacio: string | null;
  paginaSiguiente: EnlaceDePaginaSiguiente;
}>;

export function armarLaListaDeOrdenes(
  lista: ListaDeOrdenesParaLaPantalla,
  textos: TextosDeOrdenes,
): ListaDeOrdenesArmada {
  const filas = lista.ordenes.map((o): FilaArmada => {
    const titulo = `${tituloDeLaOrden(o.numero, textos)} · ${o.proveedor ?? SIN_DATO}`;
    const segunda = [
      textoDelEstado(o.estado, textos),
      textoDeLaCobertura(o.estado, o.cobertura, textos),
      o.entrega === null ? null : `${textos.entregaPrevista} ${formatearFecha(o.entrega)}`,
    ]
      .filter((parte): parte is string => parte !== null)
      .join(" · ");
    return {
      id: o.ordenId,
      href: rutaDeLaOrden(o.ordenId),
      titulo,
      segunda,
      nombreAccesible: [titulo, segunda].join(", "),
    };
  });
  return {
    filas,
    vacio: filas.length === 0 ? textos.sinResultados : null,
    paginaSiguiente: paginaSiguienteDe(
      lista.siguiente,
      textos.paginaSiguiente,
      direccionDeLaListaDeOrdenes,
    ),
  };
}

export type FichaDeOrdenArmada = Readonly<{
  /** «Orden 12» o «Borrador». */
  titulo: string;
  estado: string;
  /** Cuánto llegó («Recibida parcial»); `null` si no corresponde. */
  cobertura: string | null;
  anulada: boolean;
  /** Proveedor, destino y entrega, cada uno con su rótulo; el que no hay se omite (nunca un valor inventado). */
  datos: readonly Readonly<{ clave: string; rotulo: string; valor: string }>[];
  lineas: readonly Readonly<{
    clave: string;
    nombre: string;
    /** «Pedido: 10 kg». */
    pedido: string;
    /** «Recibido: 4 kg»; `null` si la orden no está pedida ni cerrada. */
    recibido: string | null;
    /** El precio («$ 1.250,00» o «Sin precio»); `null` si la persona no ve costos. */
    precio: string | null;
  }>[];
  pedir: boolean;
  anular: boolean;
  /** Dirección de «Recibir» contra esta orden; `null` si no corresponde (o falta el permiso). */
  recibirHref: string | null;
}>;

const cantidadConUnidad = (cantidad: string, unidad: string | null): string =>
  `${formatearCantidad(cantidad)} ${unidad === null ? "" : nombreDeUnidad(unidad)}`.trimEnd();

/** La ficha armada. «Pedir» solo en borrador; «Anular» en borrador o pedida; «Recibir» en una pedida a la que todavía le falta mercadería; cada uno con su permiso (el servidor vuelve a decidir). */
export function armarLaFichaDeOrden(
  ficha: FichaDeOrdenParaLaPantalla,
  textos: TextosDeOrdenes,
  acciones: AccionesDeLaOrden = SIN_ACCIONES_DE_LA_ORDEN,
): FichaDeOrdenArmada {
  const pedida = ficha.estado === "PEDIDA";
  const conSaldo = ficha.estado === "PEDIDA" || ficha.estado === "CERRADA";
  const datos = [
    { clave: "proveedor", rotulo: textos.proveedor, valor: ficha.proveedor },
    { clave: "destino", rotulo: textos.sucursalDeDestino, valor: ficha.sucursalDestino },
    {
      clave: "entrega",
      rotulo: textos.entregaPrevista,
      valor: ficha.entrega === null ? null : formatearFecha(ficha.entrega),
    },
  ].flatMap((d) =>
    d.valor === null ? [] : [{ clave: d.clave, rotulo: d.rotulo, valor: d.valor }],
  );
  return {
    titulo: tituloDeLaOrden(ficha.numero, textos),
    estado: textoDelEstado(ficha.estado, textos),
    cobertura: textoDeLaCobertura(ficha.estado, ficha.cobertura, textos),
    anulada: ficha.estado === "ANULADA",
    datos,
    lineas: ficha.lineas.map((l) => ({
      clave: String(l.numero),
      nombre: l.producto ?? SIN_DATO,
      pedido: `${textos.pedido}: ${cantidadConUnidad(l.cantidadPedida, l.unidad)}`,
      recibido: conSaldo
        ? `${textos.recibido}: ${cantidadConUnidad(l.cantidadRecibida ?? "0", l.unidad)}`
        : null,
      precio:
        l.precio === undefined
          ? null
          : l.precio === null
            ? textos.sinPrecio
            : formatearImporte(l.precio),
    })),
    pedir: ficha.estado === "BORRADOR" && acciones.pedir,
    anular: (ficha.estado === "BORRADOR" || pedida) && acciones.anular,
    recibirHref:
      pedida && ficha.cobertura !== "RECIBIDA" && acciones.recibir
        ? rutaDeRecibirContraLaOrden(ficha.ordenId)
        : null,
  };
}

/**
 * Lo que abre «Recibir contra esta orden»: el proveedor de la orden (fijo) y un renglón por línea con lo que falta recibir como cantidad (la persona la ajusta a lo que de verdad llegó), cada uno atado a su línea
 * de la orden. Sin presentaciones ni precio: se recibe por unidad base y el costo se toma de la factura. El `tieneCuit` no se usa en una recepción.
 */
export function cargaDeRecibirContraLaOrden(orden: OrdenParaRecibir): ContraLaOrden {
  return {
    ordenId: orden.ordenId,
    proveedor: { id: orden.proveedorId, nombre: orden.proveedor, tieneCuit: true },
    renglones: orden.lineas.map((l, i) => ({
      ...renglonNuevo(
        i + 1,
        { productoId: l.productoId, nombre: l.producto, unidadBase: l.unidad },
        false,
      ),
      cantidad: l.pendiente,
      lineaDeOrden: l.lineaDeOrden,
    })),
  };
}

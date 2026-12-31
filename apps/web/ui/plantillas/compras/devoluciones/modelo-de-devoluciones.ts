import { formatearCantidadConUnidad, formatearFecha } from "../../../patrones/formato-fiscal";
import {
  paginaSiguienteDe,
  type EnlaceDePaginaSiguiente,
} from "../../../patrones/paginacion-por-cursor";
import { nombreDeUnidad } from "../nueva/modelo-de-nueva-compra";
import { direccionDeLaListaDeDevoluciones, rutaDeLaDevolucion } from "../rutas-de-compras";
import type { TextosDeDevoluciones } from "./textos-de-devoluciones";

/**
 * El modelo de vista de «Devoluciones al proveedor» (Compras N4): cada fila de la lista, el detalle de una devolución, lo que se ofrece según el permiso y el pedido de la hoja «Devolver al proveedor».
 * Puro: sin React ni servidor. Lo que llega es lo que entrega el servidor (`devoluciones-al-proveedor-web.ts`): cantidades como texto decimal exacto, fechas de negocio `AAAA-MM-DD`. El modelo NO calcula
 * cantidades ni decide topes: muestra lo que devolvió el servidor y arma el pedido con lo que se escribió (el servidor valida todo). Todo dato ausente es «—», nunca cero.
 */

const SIN_DATO = "—";

type EstadoDeDevolucion = "CONFIRMADA" | "ANULADA";

export type ListaDeDevolucionesParaLaPantalla = Readonly<{
  devoluciones: readonly Readonly<{
    devolucionId: string;
    numero: number;
    proveedor: string | null;
    motivo: string;
    fechaNegocio: string;
    estado: EstadoDeDevolucion;
    notaPendiente: boolean;
    renglones: number;
  }>[];
  siguiente: string | null;
}>;

export type FichaDeDevolucionParaLaPantalla = Readonly<{
  devolucionId: string;
  numero: number;
  proveedor: string | null;
  motivo: string;
  fechaNegocio: string;
  remito: Readonly<{ numero: string; fecha: string }> | null;
  estado: EstadoDeDevolucion;
  notaPendiente: boolean;
  facturaDeLaNotaId: string | null;
  motivoDeAnulacion: string | null;
  lineas: readonly Readonly<{
    numero: number;
    producto: string;
    cantidad: string;
    unidadId: string;
  }>[];
}>;

export type HojaDeDevolverParaLaPantalla = Readonly<{
  depositos: readonly Readonly<{
    id: string;
    nombre: string;
    productos: readonly Readonly<{
      productoId: string;
      nombre: string;
      unidadId: string;
      existencia: string;
    }>[];
  }>[];
  motivos: readonly Readonly<{ id: string; nombre: string }>[];
}>;

/** Lo que la persona puede hacer; sin decirlo, nada (todo nace cerrado). */
export type AccionesDeLaDevolucion = Readonly<{
  /** Para llevar hasta la nota que la cubre: `null` si puede abrirla y anularla; si no, el aviso que nombra el permiso que falta. Sin dato, no se ofrece. */
  faltaParaLaNota?: string | null;
  devolver: boolean;
  anular: boolean;
}>;
const SIN_ACCIONES_DE_LA_DEVOLUCION: AccionesDeLaDevolucion = {
  devolver: false,
  anular: false,
};

type FilaArmada = Readonly<{
  id: string;
  href: string;
  /** «Devolución 14 · Distribuidora Central». */
  titulo: string;
  /** El motivo y la fecha («Vencida · 24/11/2026»); una anulada lo dice primero. */
  segunda: string;
  nombreAccesible: string;
}>;

export type ListaDeDevolucionesArmada = Readonly<{
  filas: readonly FilaArmada[];
  /** «Sin resultados» si no hay filas; `null` si las hay. */
  vacio: string | null;
  paginaSiguiente: EnlaceDePaginaSiguiente;
}>;

export function armarLaListaDeDevoluciones(
  lista: ListaDeDevolucionesParaLaPantalla,
  textos: TextosDeDevoluciones,
): ListaDeDevolucionesArmada {
  const filas = lista.devoluciones.map((d): FilaArmada => {
    const titulo = `${textos.devolucion} ${String(d.numero)} · ${d.proveedor ?? SIN_DATO}`;
    const base = `${d.motivo} · ${formatearFecha(d.fechaNegocio)}`;
    const segunda =
      d.estado === "ANULADA"
        ? `${textos.anulada} · ${base}`
        : d.notaPendiente
          ? `${textos.notaPendiente} · ${base}`
          : base;
    return {
      id: d.devolucionId,
      href: rutaDeLaDevolucion(d.devolucionId),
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
      direccionDeLaListaDeDevoluciones,
    ),
  };
}

export type FichaDeDevolucionArmada = Readonly<{
  /** «Devolución 14». */
  titulo: string;
  anulada: boolean;
  notaPendiente: boolean;
  proveedorYFecha: string;
  motivo: Readonly<{ rotulo: string; valor: string }>;
  /** El remito de devolución («Remito del proveedor»); `null` si no se escribió. */
  remito: Readonly<{ rotulo: string; valor: string }> | null;
  motivoDeAnulacion: Readonly<{ rotulo: string; texto: string }> | null;
  lineas: readonly Readonly<{ clave: string; nombre: string; cantidad: string }>[];
  /** Se ofrece «Anular devolución»: solo con la devolución confirmada y el permiso. */
  anular: boolean;
}>;

export function armarLaFichaDeDevolucion(
  ficha: FichaDeDevolucionParaLaPantalla,
  textos: TextosDeDevoluciones,
  acciones: AccionesDeLaDevolucion = SIN_ACCIONES_DE_LA_DEVOLUCION,
): FichaDeDevolucionArmada {
  const anulada = ficha.estado === "ANULADA";
  return {
    titulo: `${textos.devolucion} ${String(ficha.numero)}`,
    anulada,
    notaPendiente: ficha.notaPendiente,
    proveedorYFecha: `${ficha.proveedor ?? SIN_DATO} · ${formatearFecha(ficha.fechaNegocio)}`,
    motivo: { rotulo: textos.motivoDeLaDevolucion, valor: ficha.motivo },
    remito:
      ficha.remito === null
        ? null
        : {
            rotulo: textos.remitoDelProveedor,
            valor: `${ficha.remito.numero} · ${formatearFecha(ficha.remito.fecha)}`,
          },
    motivoDeAnulacion:
      anulada && ficha.motivoDeAnulacion !== null
        ? { rotulo: textos.motivo, texto: ficha.motivoDeAnulacion }
        : null,
    lineas: ficha.lineas.map((l) => ({
      clave: String(l.numero),
      nombre: l.producto,
      cantidad: formatearCantidadConUnidad(l.cantidad, nombreDeUnidad(l.unidadId)),
    })),
    anular: !anulada && acciones.anular,
  };
}

/** Las líneas de compra con algo por devolver del proveedor elegido, tal como las entrega el servidor (`comprasParaDevolver`). */
export type ComprasParaDevolverParaLaPantalla = Readonly<{
  compraObligatoria: boolean;
  lineas: readonly Readonly<{
    recepcionId: string;
    compraNumero: number;
    fechaNegocio: string;
    linea: number;
    productoId: string;
    recibido: string;
  }>[];
}>;

/** De qué compra viene cada producto, por lo que se eligió en su selector (`valorDeLaCompra`); sin elegir = sin origen. */
export type OrigenesElegidos = Readonly<Record<string, string>>;

const SEPARADOR_DE_COMPRA = "|";

/** El valor de una opción del selector de compra: la compra y su línea juntas. */
const valorDeLaCompra = (recepcionId: string, linea: number): string =>
  `${recepcionId}${SEPARADOR_DE_COMPRA}${String(linea)}`;

/**
 * Las compras de las que se puede elegir que viene un producto: las líneas de ese producto, de la más nueva a la más vieja, cada una como «Compra 14 · 24/11/2026 · Recibido 10 kg». Solo informa lo que
 * recibió el servidor; el tope y la pertenencia los decide el servidor al guardar.
 */
export function opcionesDeCompraDelProducto(
  compras: ComprasParaDevolverParaLaPantalla | null,
  producto: Readonly<{ productoId: string; unidadId: string }>,
  textos: TextosDeDevoluciones,
): readonly Readonly<{ valor: string; etiqueta: string }>[] {
  if (compras === null) return [];
  return compras.lineas
    .filter((l) => l.productoId === producto.productoId)
    .map((l) => ({
      valor: valorDeLaCompra(l.recepcionId, l.linea),
      etiqueta: `${textos.compra} ${String(l.compraNumero)} · ${formatearFecha(l.fechaNegocio)} · ${textos.recibido} ${formatearCantidadConUnidad(l.recibido, nombreDeUnidad(producto.unidadId))}`,
    }));
}

/**
 * Los productos del depósito que se ofrecen: con la compra obligatoria, solo los que vienen de alguna compra de ese proveedor (los demás no se podrían devolver).
 */
export function productosQueSeOfrecen<P extends Readonly<{ productoId: string }>>(
  productos: readonly P[],
  compras: ComprasParaDevolverParaLaPantalla | null,
): readonly P[] {
  if (compras?.compraObligatoria !== true) return productos;
  return productos.filter((p) => compras.lineas.some((l) => l.productoId === p.productoId));
}

/** Lo que se escribió en la hoja: una cantidad por producto (en blanco = no se devuelve). */
export type CantidadesEscritas = Readonly<Record<string, string>>;

/** El remito escrito en la hoja: los dos campos en blanco = sin remito. */
export type RemitoEscrito = Readonly<{ numero: string; fecha: string }>;
export const REMITO_VACIO: RemitoEscrito = { numero: "", fecha: "" };

export type PedidoDeDevolucion = Readonly<{
  proveedorId: string;
  depositoId: string;
  motivoId: string;
  /** Solo si se escribió algo del remito: el servidor exige que vaya completo y valida cada parte. */
  remito?: RemitoEscrito;
  lineas: readonly Readonly<{
    productoId: string;
    cantidad: string;
    /** De qué línea de qué compra viene, solo si se eligió (los dos juntos). */
    recepcionId?: string;
    lineaDeRecepcion?: number;
  }>[];
}>;

/**
 * El pedido con lo escrito: solo los productos del depósito elegido con una cantidad escrita, en el orden en que se ofrecen; el remito (opcional) va solo si se escribió algo de él. Sin proveedor, depósito, motivo o ninguna cantidad no hay pedido (`null`): el botón
 * queda apagado. Cuánto se puede devolver, si la cantidad es válida y el tope los decide el servidor: acá no se replica ninguna regla.
 */
export function armarElPedidoDeDevolucion(
  hoja: HojaDeDevolverParaLaPantalla,
  elegido: Readonly<{ proveedorId: string; depositoId: string; motivoId: string }>,
  cantidades: CantidadesEscritas,
  remito: RemitoEscrito = REMITO_VACIO,
  compras: ComprasParaDevolverParaLaPantalla | null = null,
  origenes: OrigenesElegidos = {},
): PedidoDeDevolucion | null {
  const deposito = hoja.depositos.find((d) => d.id === elegido.depositoId);
  if (
    deposito === undefined ||
    elegido.proveedorId === "" ||
    !hoja.motivos.some((m) => m.id === elegido.motivoId)
  ) {
    return null;
  }
  const lineas = deposito.productos.flatMap((p) => {
    const cantidad = (cantidades[p.productoId] ?? "").trim();
    if (cantidad === "") return [];
    // Solo viaja un origen que sigue siendo una de las compras ofrecidas para ese producto: lo demás sale sin origen («Sin elegir»).
    const origen = (compras?.lineas ?? []).find(
      (l) =>
        l.productoId === p.productoId &&
        valorDeLaCompra(l.recepcionId, l.linea) === origenes[p.productoId],
    );
    return [
      {
        productoId: p.productoId,
        cantidad,
        ...(origen === undefined
          ? {}
          : { recepcionId: origen.recepcionId, lineaDeRecepcion: origen.linea }),
      },
    ];
  });
  if (lineas.length === 0) return null;
  if (compras?.compraObligatoria === true && lineas.some((l) => !("recepcionId" in l))) return null;
  const numero = remito.numero.trim();
  const escribioRemito = numero !== "" || remito.fecha !== "";
  return {
    proveedorId: elegido.proveedorId,
    depositoId: elegido.depositoId,
    motivoId: elegido.motivoId,
    ...(escribioRemito ? { remito: { numero, fecha: remito.fecha } } : {}),
    lineas,
  };
}

/** Lo que hay de un producto en el depósito, para mostrarlo junto a su nombre («24 unidades»). */
export function existenciaParaMostrar(existencia: string, unidadId: string): string {
  return formatearCantidadConUnidad(existencia, nombreDeUnidad(unidadId));
}

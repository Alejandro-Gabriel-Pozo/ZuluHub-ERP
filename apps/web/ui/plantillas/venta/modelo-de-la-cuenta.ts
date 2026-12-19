import { deDiezmilesimos, sumarCantidades, type ProductoDeLaVenta } from "./modelo-de-venta-rapida";
import {
  platoElegido,
  SIN_ELEGIR,
  type PromocionElegida,
  type PromocionParaLaVenta,
} from "./modelo-de-venta-de-promocion";

/**
 * La CUENTA local de la venta rápida: las líneas que se eligieron (no lo que cuestan: eso lo dice el servidor al cotizar), cómo se juntan y el pedido de cotización. Puro: sin React ni servidor.
 * Vive aparte de `modelo-de-venta-rapida.ts` para que ninguno pase el tope de líneas por archivo.
 */

// ─── La cuenta ──────────────────────────────────────────────────────────────────────────────────────────

/** Una línea de la cuenta local: lo que se eligió, no lo que cuesta (eso lo dice el servidor). */
export type LineaDeLaVenta = Readonly<{
  /** Misma configuración (producto, medida y opciones) = misma clave = una sola línea. */
  clave: string;
  productoId: string;
  varianteId: string | null;
  opcionIds: readonly string[];
  /** En diezmilésimos. */
  cantidad: number;
  /** Sube cada vez que otra carga se suma a esta línea desde afuera del campo de la cuenta: la pantalla lo usa para que el campo vuelva a mostrar la cantidad nueva (no cambia al escribir). */
  revision: number;
  /**
   * Solo en una línea que es una PROMOCIÓN: el combo (su id va también en `productoId`) y lo que se eligió en cada lugar. Nunca un precio: el del combo lo da el servidor al cotizar. Se vende de a una
   * (`cantidad` fija) y nunca se junta con otra igual: cada una es una línea con su propia clave.
   */
  promocion?: PromocionElegida | undefined;
}>;

/** La clave de una configuración: el producto, la medida y las opciones sin importar el orden en que se tocaron. */
export function claveDeLinea(
  productoId: string,
  varianteId: string | null,
  opcionIds: readonly string[],
): string {
  return JSON.stringify([productoId, varianteId, [...opcionIds].sort()]);
}

/** Agrega a la cuenta: una configuración que ya está suma su cantidad (decimal exacto, tope 9999); una nueva queda al final. No muta la cuenta anterior. */
export function agregarALaCuenta(
  cuenta: readonly LineaDeLaVenta[],
  nueva: Readonly<{
    productoId: string;
    varianteId: string | null;
    opcionIds: readonly string[];
    cantidad: number;
  }>,
): readonly LineaDeLaVenta[] {
  const clave = claveDeLinea(nueva.productoId, nueva.varianteId, nueva.opcionIds);
  if (cuenta.some((l) => l.clave === clave)) {
    return cuenta.map((l) =>
      l.clave === clave
        ? { ...l, cantidad: sumarCantidades(l.cantidad, nueva.cantidad), revision: l.revision + 1 }
        : l,
    );
  }
  return [
    ...cuenta,
    {
      clave,
      productoId: nueva.productoId,
      varianteId: nueva.varianteId,
      opcionIds: [...nueva.opcionIds].sort(),
      cantidad: nueva.cantidad,
      revision: 0,
    },
  ];
}

/** Una promoción se vende de a una: 1 unidad, en diezmilésimos. */
const UNA_PROMOCION = 10000;

/**
 * Agrega una promoción a la cuenta como una línea NUEVA, siempre (dos promociones iguales son dos líneas: cada una con su clave y, al cobrar, su propio id). `clave` la pone quien agrega
 * (un id nuevo por cada agregado). Guarda lo elegido, nunca un precio. No muta la cuenta anterior.
 */
export const agregarPromocionALaCuenta = (
  cuenta: readonly LineaDeLaVenta[],
  elegida: PromocionElegida,
  clave: string,
): readonly LineaDeLaVenta[] => [
  ...cuenta,
  {
    clave,
    productoId: elegida.promocionId,
    varianteId: null,
    opcionIds: [],
    cantidad: UNA_PROMOCION,
    revision: 0,
    promocion: elegida,
  },
];

/** Cambia la cantidad de una línea (la que se escribe en la cuenta). Una promoción se vende de a una: su cantidad no se toca. */
export const cambiarCantidad = (
  cuenta: readonly LineaDeLaVenta[],
  clave: string,
  cantidad: number,
): readonly LineaDeLaVenta[] =>
  cuenta.map((l) => (l.clave === clave && l.promocion === undefined ? { ...l, cantidad } : l));

/**
 * «Sumar uno» y «Restar uno» de una línea por unidad (DEC-VEN-111): mueven la cantidad de a un paso, con el tope de siempre (9999) y sin bajar de un paso (para sacarla está «Quitar»). Suben `revision`
 * para que el campo de cantidad de la línea, si lo hay, muestre la nueva. Una clave que no está no cambia nada.
 */
export const moverCantidad = (
  cuenta: readonly LineaDeLaVenta[],
  clave: string,
  paso: number,
  sentido: 1 | -1,
): readonly LineaDeLaVenta[] =>
  cuenta.map((l) => {
    if (l.clave !== clave || l.promocion !== undefined) return l;
    const cantidad =
      sentido === 1 ? sumarCantidades(l.cantidad, paso) : Math.max(l.cantidad - paso, paso);
    return cantidad === l.cantidad ? l : { ...l, cantidad, revision: l.revision + 1 };
  });

/** Quita una línea de la cuenta. */
export const quitarDeLaCuenta = (
  cuenta: readonly LineaDeLaVenta[],
  clave: string,
): readonly LineaDeLaVenta[] => cuenta.filter((l) => l.clave !== clave);

/** Cuánto hay de un producto en la cuenta (todas sus configuraciones), para marcar la tarjeta. */
export const cantidadDelProductoEnLaCuenta = (
  cuenta: readonly LineaDeLaVenta[],
  productoId: string,
): number =>
  cuenta.filter((l) => l.productoId === productoId).reduce((suma, l) => suma + l.cantidad, 0);

/** Lo que viaja de una promoción: el combo y sus elecciones (sin precio ni cantidad). */
const deLaPromocion = (l: LineaDeLaVenta, promocion: PromocionElegida) => ({
  productoId: l.productoId,
  elecciones: promocion.elecciones,
});

/** El pedido de cotización del carrito: solo lo elegido; la sucursal la pone el servidor. Las cantidades viajan como texto decimal; una promoción, como el combo y sus elecciones. */
export function pedidoDeCotizacion(cuenta: readonly LineaDeLaVenta[]): Readonly<{
  lineas: readonly (
    | Readonly<{
        productoId: string;
        varianteId?: string;
        opcionIds: readonly string[];
        cantidad: string;
      }>
    | Readonly<{ promocion: ReturnType<typeof deLaPromocion> }>
  )[];
}> {
  return {
    lineas: cuenta.map((l) =>
      l.promocion === undefined
        ? {
            productoId: l.productoId,
            ...(l.varianteId === null ? {} : { varianteId: l.varianteId }),
            opcionIds: l.opcionIds,
            cantidad: deDiezmilesimos(l.cantidad),
          }
        : { promocion: deLaPromocion(l, l.promocion) },
    ),
  };
}

/** El detalle de una línea: la medida y las opciones elegidas, por su nombre, en el orden del producto. Un id que el producto ya no ofrece no se muestra (nunca se inventa un nombre). */
export function detalleDeLaLinea(
  producto: ProductoDeLaVenta,
  linea: LineaDeLaVenta,
): readonly string[] {
  const medida = producto.variante?.opciones.find((o) => o.id === linea.varianteId)?.nombre;
  const opciones = producto.grupos.flatMap((g) =>
    g.opciones.filter((o) => linea.opcionIds.includes(o.id)).map((o) => o.nombre),
  );
  return medida === undefined ? opciones : [medida, ...opciones];
}

/**
 * El detalle de una promoción en la cuenta: por cada lugar y unidad, el plato elegido (el único de un lugar fijo), su medida y sus opciones, por su nombre. Lo que la promoción ya no ofrece no se
 * muestra (nunca se inventa un nombre).
 */
export function detalleDeLaPromocion(
  promocion: PromocionParaLaVenta,
  linea: LineaDeLaVenta,
): readonly string[] {
  if (linea.promocion === undefined) return [];
  return linea.promocion.elecciones.flatMap((e) => {
    const lugar = promocion.lugares[e.posicion - 1];
    if (lugar === undefined) return [];
    const plato = platoElegido(lugar, { ...SIN_ELEGIR, productoId: e.productoId ?? null });
    if (plato === null) return [];
    const medida = plato.medidas.find((m) => m.id === e.varianteOpcionId)?.nombre;
    const opciones = plato.grupos.flatMap((g) =>
      g.opciones.filter((o) => e.opcionIds.includes(o.id)).map((o) => o.nombre),
    );
    return [[plato.nombre, ...(medida === undefined ? [] : [medida]), ...opciones].join(" · ")];
  });
}

/** La cotización del servidor tal como la usa la pantalla: el total y, por línea (en el mismo orden que la cuenta), el precio unitario y el importe. Dinero como texto decimal con su moneda. */
export type CotizacionDeLaVenta = Readonly<{
  total: Readonly<{ moneda: string; monto: string }>;
  lineas: readonly Readonly<{
    precioUnitario: Readonly<{ moneda: string; monto: string }>;
    importe: Readonly<{ moneda: string; monto: string }>;
  }>[];
}>;

// ─── Venta a $ 0 (maqueta `venta-rapida-v4.html:1029`, decisión 155) ────────────────────────────────────

const IMPORTE_EN_CERO = /^0+(\.0+)?$/;

/** ¿Este importe en texto decimal es cero («0», «0.00», «0.000»)? Una sola definición: nunca `number` ni `parseFloat`. */
export const esImporteEnCero = (importe: string): boolean => IMPORTE_EN_CERO.test(importe);

/** Una línea de la cuenta cuyo precio unitario o importe da cero. `lineaId` es la clave de la línea de la cuenta. */
export type LineaACero = Readonly<{ lineaId: string; nombre: string }>;

/** Qué hay que confirmar antes de cobrar. Mira SOLO la cotización del servidor: la pantalla no calcula precios. */
export type ConfirmacionDeCero =
  | Readonly<{ tipo: "NINGUNA" }>
  | Readonly<{ tipo: "TOTAL"; lineasACero: readonly LineaACero[] }>
  | Readonly<{ tipo: "LINEA"; lineasACero: readonly LineaACero[] }>;

/**
 * Total $ 0 → `TOTAL` (se cierra sin cobro); alguna línea a $ 0 dentro de un total mayor → `LINEA` (se confirma y se pasa al cobro); nada a cero → `NINGUNA`.
 * La cotización trae las líneas en el mismo orden que la cuenta. Una línea es «a cero» si su precio unitario o su importe lo es.
 */
export function confirmacionDeCero(
  cuenta: readonly LineaDeLaVenta[],
  nombreDe: (linea: LineaDeLaVenta) => string,
  cotizacion: CotizacionDeLaVenta,
): ConfirmacionDeCero {
  const lineasACero = cuenta.flatMap((linea, indice) => {
    const cotizada = cotizacion.lineas[indice];
    return cotizada !== undefined &&
      (esImporteEnCero(cotizada.precioUnitario.monto) || esImporteEnCero(cotizada.importe.monto))
      ? [{ lineaId: linea.clave, nombre: nombreDe(linea) }]
      : [];
  });
  if (esImporteEnCero(cotizacion.total.monto)) return { tipo: "TOTAL", lineasACero };
  return lineasACero.length === 0 ? { tipo: "NINGUNA" } : { tipo: "LINEA", lineasACero };
}

/** La confirmación que el servidor exige para vender a $ 0 (la lista cerrada vive en el dominio de ventas, `CONFIRMACIONES_DE_VENTA`; el servidor rechaza cualquier otra). */
export const CONFIRMACION_VENTA_A_CERO = "VENTA_A_CERO";

/** La confirmación de «va a quedar en negativo» (DEC-STK-011): el servidor la pide con el aviso `STOCK_CONTROL_AVISA` y solo la hace valer con el control en `AVISAR`. Es de `CONFIRMACIONES_DE_VENTA`. */
export const CONFIRMACION_EXISTENCIA_NEGATIVA = "EXISTENCIA_NEGATIVA";

/** El código con que el servidor avisa «va a quedar en negativo» (nivel `AVISAR`): la pantalla lo muestra con «Confirmar» y «Cancelar». */
export const CODIGO_DE_EXISTENCIA_NEGATIVA = "STOCK_CONTROL_AVISA";

/** Las líneas del pedido de venta (ids por clave de línea). `null` si a alguna le falta su id: nunca un pedido a medias. */
export function lineasDelPedido(
  idsDeLineas: ReadonlyMap<string, string>,
  cuenta: readonly LineaDeLaVenta[],
): readonly Readonly<Record<string, unknown>>[] | null {
  const lineas = cuenta.map((l) => {
    const lineaId = idsDeLineas.get(l.clave);
    if (lineaId === undefined) return null;
    return l.promocion === undefined
      ? {
          lineaId,
          productoId: l.productoId,
          ...(l.varianteId === null ? {} : { varianteId: l.varianteId }),
          opcionIds: l.opcionIds,
          cantidad: deDiezmilesimos(l.cantidad),
        }
      : { lineaId, promocion: deLaPromocion(l, l.promocion) };
  });
  return lineas.length === 0 || lineas.includes(null)
    ? null
    : (lineas as readonly Readonly<Record<string, unknown>>[]);
}

/** El pedido de la venta a $ 0: el mismo de cobrar, con `cobros` vacío y la confirmación. `null` si no hay nada que mandar. */
export function pedidoDeVentaACero(entrada: {
  ids: Readonly<{ cuentaId: string; ejemplarId: string; lineas: ReadonlyMap<string, string> }>;
  cajaId: string;
  cuenta: readonly LineaDeLaVenta[];
  total: Readonly<{ moneda: string; monto: string }>;
}): Readonly<Record<string, unknown>> | null {
  const lineas = lineasDelPedido(entrada.ids.lineas, entrada.cuenta);
  if (lineas === null) return null;
  return {
    cuentaId: entrada.ids.cuentaId,
    ejemplarId: entrada.ids.ejemplarId,
    lineas,
    totalEsperado: { moneda: entrada.total.moneda, monto: entrada.total.monto },
    cajaId: entrada.cajaId,
    cobros: [],
    confirmaciones: [CONFIRMACION_VENTA_A_CERO],
  };
}

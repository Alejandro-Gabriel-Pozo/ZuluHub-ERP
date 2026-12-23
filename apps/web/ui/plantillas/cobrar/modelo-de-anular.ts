import { resumenDelCobro, type MedioParaCobrar, type VentaCobrada } from "./modelo-de-cobro";

/** Un medio activo que «Devolver» ofrece además de los del cobro (VFCP-10), con las cuentas de la sucursal que admite. */
export type MedioParaDevolver = Readonly<{
  medioDePagoId: string;
  medioTipo: string;
  medioNombre: string | null;
  cuentas: readonly Readonly<{ cuentaDeCobroId: string; nombre: string }>[];
}>;

/**
 * Lo que la hoja de anular muestra de un ticket COBRADO (VFCP-9): anular devuelve el dinero en la misma operación. Todo es de lectura y viene del servidor: la pantalla NO calcula ni manda importes, solo la
 * caja. `lineas` es lo que el servidor devolvería por cada medio con que se cobró (`null`: no se puede calcular sin ambigüedad y no se muestra la lista; el servidor rechaza al intentar).
 */
export type DevolucionAlAnular = Readonly<{
  /** La única caja abierta de la sucursal; `null` si no la hay (la hoja pide abrirla y no ofrece anular). `nombre` es `null` si no se conoce. */
  caja: Readonly<{ cajaId: string; nombre: string | null }> | null;
  /** Lo ya devuelto por «Devolver» (solo se muestra si es mayor que cero). */
  yaDevuelto: Readonly<{ moneda: string; monto: string }> | null;
  lineas:
    | readonly Readonly<{
        clave: string;
        /** El par (medio, cuenta) con que se cobró: el origen de un cambio de medio. */
        medioDePagoId: string;
        cuentaDeCobroId: string | null;
        rotulo: string;
        importe: Readonly<{ moneda: string; monto: string }>;
      }>[]
    | null;
  /** DEC-VEN-120: los medios activos por los que se puede devolver, con las cuentas de la sucursal (el servidor valida el par al anular). */
  medios: readonly MedioParaDevolver[];
  /** Lo que se devuelve en total (lo que queda por devolver del ticket, que calcula el servidor). */
  total: Readonly<{ moneda: string; monto: string }>;
}>;

/** La hoja de anular del resultado de un cobro: se devuelve cada medio con lo que se cobró, desde la caja con que se cobró. Un ticket sin cobros en caja no devuelve nada (`null`). */
export function devolucionAlAnularDeLaVenta(
  venta: VentaCobrada,
  medios: readonly MedioParaCobrar[],
  cajaId: string | null,
): DevolucionAlAnular | null {
  if (venta.cobros.length === 0) return null;
  const resumen = resumenDelCobro(venta, medios);
  return {
    caja: cajaId === null ? null : { cajaId, nombre: null },
    yaDevuelto: null,
    total: venta.total,
    medios: medios.map((m) => ({
      medioDePagoId: m.id,
      medioTipo: m.tipo,
      medioNombre: m.nombre,
      cuentas: m.cuentas.map((x) => ({ cuentaDeCobroId: x.id, nombre: x.nombre })),
    })),
    lineas: venta.cobros.map((c, i) => ({
      clave: `${c.medioDePagoId}:${c.cuentaDeCobroId ?? ""}:${i}`,
      medioDePagoId: c.medioDePagoId,
      cuentaDeCobroId: c.cuentaDeCobroId,
      rotulo: resumen[i]?.rotulo ?? "",
      importe: c.importe,
    })),
  };
}

type LineaDeLaHoja = NonNullable<DevolucionAlAnular["lineas"]>[number];
type Destinos = Readonly<Record<string, Readonly<{ medioId: string; cuentaId: string }>>>;

/** La llave del par (medio, cuenta) de una línea: dos cobros del mismo par comparten destino. */
export const parDeLaLinea = (l: Pick<LineaDeLaHoja, "medioDePagoId" | "cuentaDeCobroId">): string =>
  `${l.medioDePagoId}:${l.cuentaDeCobroId ?? ""}`;

export const esLaPrimeraDeSuPar = (lineas: readonly LineaDeLaHoja[], i: number): boolean =>
  lineas.findIndex((l) => parDeLaLinea(l) === parDeLaLinea(lineas[i] as LineaDeLaHoja)) === i;

/** El destino elegido para una línea o, sin elegir, el del cobro. */
export const destinoDeLaLinea = (l: LineaDeLaHoja, destinos: Destinos) =>
  destinos[parDeLaLinea(l)] ?? { medioId: l.medioDePagoId, cuentaId: l.cuentaDeCobroId ?? "" };

/** Solo lo que cambia: de qué par a cuál. Sin importes (los calcula el servidor). */
export function cambiosDeMedio(lineas: readonly LineaDeLaHoja[], destinos: Destinos) {
  return lineas.flatMap((l, i) => {
    if (!esLaPrimeraDeSuPar(lineas, i)) return [];
    const d = destinoDeLaLinea(l, destinos);
    const a = { medioDePagoId: d.medioId, cuentaDeCobroId: d.cuentaId === "" ? null : d.cuentaId };
    const de = { medioDePagoId: l.medioDePagoId, cuentaDeCobroId: l.cuentaDeCobroId };
    return a.medioDePagoId === de.medioDePagoId && a.cuentaDeCobroId === de.cuentaDeCobroId
      ? []
      : [{ de, a }];
  });
}

/** ¿Alguna línea se devuelve a una tarjeta? El registro no toca el posnet: se avisa. */
export function seDevuelveATarjeta(devolucion: DevolucionAlAnular, destinos: Destinos): boolean {
  return (devolucion.lineas ?? []).some((l) => {
    const { medioId } = destinoDeLaLinea(l, destinos);
    const tipo = devolucion.medios.find((m) => m.medioDePagoId === medioId)?.medioTipo;
    return tipo === "TARJETA_DEBITO" || tipo === "TARJETA_CREDITO";
  });
}

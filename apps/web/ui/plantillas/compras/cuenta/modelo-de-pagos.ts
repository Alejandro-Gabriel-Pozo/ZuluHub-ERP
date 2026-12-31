import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";
import { nombreDe, type TipoVisible } from "../../facturacion/modelo-del-detalle";
import { numeroImpreso } from "../lista/modelo-de-lista-de-compras";
import { esUnTipoDeRetencion, type TipoDeRetencionParaElegir } from "./modelo-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

/**
 * El modelo de vista de la sección «Pagos» de la ficha del proveedor (Compras CP-2c-1). Puro: sin React ni servidor. Lo que llega es lo que entrega la consulta `pagosDeUnProveedor` (importes como texto decimal, fechas civiles
 * `AAAA-MM-DD`); acá solo se arma lo que se dibuja y qué botones «Anular» se ofrecen: un pago o una retención ya anulados no ofrecen nada, y la retención de un pago anulado tampoco (se anula con él). El modelo NO decide
 * permisos ni alcance: el servidor vuelve a verificarlos al anular. Previene: ofrecer anular dos veces lo mismo.
 */

export type PagoParaLaPantalla = Readonly<{
  pagoId: string;
  tipo: "PAGO" | "ANTICIPO";
  fechaDePago: string;
  importe: string;
  medios: readonly Readonly<{ medio: string; importe: string }>[];
  estado: "VIGENTE" | "ANULADO";
  motivoDeAnulacion: string | null;
  retenciones: readonly Readonly<{
    retencionId: string;
    tipo: string;
    descripcion: string | null;
    importe: string;
    estado: "VIGENTE" | "ANULADA";
  }>[];
}>;

export type PagoArmado = Readonly<{
  pagoId: string;
  titulo: string;
  fecha: string;
  importe: string;
  anulado: boolean;
  motivoDeAnulacion: string | null;
  medios: readonly Readonly<{ clave: string; texto: string }>[];
  retenciones: readonly Readonly<{
    retencionId: string;
    nombre: string;
    importe: string;
    anulada: boolean;
    /** Se puede ofrecer «Anular» (vigente y con el pago vigente). */
    anulable: boolean;
  }>[];
  /** Se puede ofrecer «Anular» el pago (vigente). */
  anulable: boolean;
  /** El pago lleva retenciones vigentes: al anularlo se avisa que hay que avisar a ARCA. */
  conRetencionesVigentes: boolean;
}>;

export const nombreDelTipoDeRetencion = (
  tipo: string,
  descripcion: string | null,
  t: TextosDeCuenta,
): string => {
  if (!esUnTipoDeRetencion(tipo)) return tipo;
  const nombres: Readonly<Record<TipoDeRetencionParaElegir, string>> = {
    GANANCIAS: t.ganancias,
    IVA: t.iva,
    INGRESOS_BRUTOS: t.ingresosBrutos,
    SUSS: t.suss,
    OTRA: t.otra,
  };
  return tipo === "OTRA" && descripcion !== null && descripcion !== ""
    ? `${nombres[tipo]} · ${descripcion}`
    : nombres[tipo];
};

export function armarLosPagos(
  pagos: readonly PagoParaLaPantalla[],
  t: TextosDeCuenta,
): readonly PagoArmado[] {
  return pagos.map((p) => {
    const vigente = p.estado === "VIGENTE";
    return {
      pagoId: p.pagoId,
      titulo: p.tipo === "ANTICIPO" ? t.registrarAnticipo : t.pagarACuenta,
      fecha: formatearFecha(p.fechaDePago),
      importe: formatearImporte(p.importe),
      anulado: !vigente,
      motivoDeAnulacion: vigente ? null : p.motivoDeAnulacion,
      medios: p.medios.map((m, i) => ({
        clave: `${String(i)}-${m.medio}`,
        texto: `${medioConTexto(m.medio, t)} · ${formatearImporte(m.importe)}`,
      })),
      retenciones: p.retenciones.map((r) => ({
        retencionId: r.retencionId,
        nombre: nombreDelTipoDeRetencion(r.tipo, r.descripcion, t),
        importe: formatearImporte(r.importe),
        anulada: r.estado === "ANULADA",
        anulable: vigente && r.estado === "VIGENTE",
      })),
      anulable: vigente,
      conRetencionesVigentes: p.retenciones.some((r) => r.estado === "VIGENTE"),
    };
  });
}

const medioConTexto = (medio: string, t: TextosDeCuenta): string =>
  (t.medios as Readonly<Record<string, string>>)[medio] ?? medio;

/** Una factura abierta como la entrega la consulta `facturasAbiertasDelProveedor`. */
export type FacturaAbiertaDeLaConsulta = Readonly<{
  comprobanteId: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  vencimientoDePago: string | null;
  pendiente: string;
  pagosImputados?: readonly string[] | undefined;
  sugerido?: string | undefined;
  pedidoCerrado?: string | null | undefined;
}>;

/** Las facturas abiertas con el nombre armado («Factura A 0001-00000123») y el vencimiento con formato; lo que no tiene tipo o número se nombra con una raya (nunca se inventa). */
export function facturasParaElegir(facturas: readonly FacturaAbiertaDeLaConsulta[]) {
  return facturas.map((f) => ({
    comprobanteId: f.comprobanteId,
    nombre:
      f.tipo === null || f.puntoDeVenta === null || f.numero === null
        ? "—"
        : nombreDe({}, f.tipo as TipoVisible, numeroImpreso(f.puntoDeVenta, f.numero)),
    vence: f.vencimientoDePago === null ? null : formatearFecha(f.vencimientoDePago),
    pendiente: f.pendiente,
    pagosImputados: f.pagosImputados,
    pedidoCerrado: f.pedidoCerrado ?? null,
    ...(f.sugerido === undefined ? {} : { sugerido: f.sugerido }),
  }));
}

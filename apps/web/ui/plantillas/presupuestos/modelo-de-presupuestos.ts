import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  sumar,
} from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { importeParaMostrar } from "../../../../../src/primitivas/dinero/importe-para-mostrar";
import {
  cantidadCanonica,
  renglonVacio,
  type RenglonEscrito,
} from "../facturacion/eleccion-de-emision";
import { vistaDeLosRenglones, type VistaDeLosRenglones } from "../facturacion/modelo-de-emision";

/**
 * Lo puro de las pantallas de Presupuestos (P3): textos, el formulario como se escribe, el pedido que viaja y los rótulos. Los importes guardados los calcula el servidor: acá solo se muestran y se
 * suman por sección para el subtotal.
 */
export const t = (clave: ClaveDeTexto): string => texto({}, clave);

export const ESTADOS_EN_PANTALLA = [
  "BORRADOR",
  "ENVIADO",
  "ACEPTADO",
  "RECHAZADO",
  "ANULADO",
] as const;
export type EstadoEnPantalla = (typeof ESTADOS_EN_PANTALLA)[number];

const CLAVE_DE_ESTADO: Readonly<Record<EstadoEnPantalla, ClaveDeTexto>> = {
  BORRADOR: "presupuestos.estado.borrador",
  ENVIADO: "presupuestos.estado.enviado",
  ACEPTADO: "presupuestos.estado.aceptado",
  RECHAZADO: "presupuestos.estado.rechazado",
  ANULADO: "presupuestos.estado.anulado",
};

export const nombreDelEstado = (estado: EstadoEnPantalla, vencido: boolean): string =>
  t(vencido ? "presupuestos.estado.vencido" : CLAVE_DE_ESTADO[estado]);

export const tonoDelEstado = (estado: EstadoEnPantalla, vencido: boolean) => {
  if (vencido) return "aviso" as const;
  if (estado === "ACEPTADO") return "exito" as const;
  if (estado === "ANULADO" || estado === "RECHAZADO") return "peligro" as const;
  return "neutro" as const;
};

export function importeVisible(decimal: string): string {
  const leido = importeParaMostrar(decimal);
  return leido.ok ? leido.valor : decimal;
}

/** La fecha guardada (`aaaa-mm-dd`) como `dd/mm/aaaa`. */
export const fechaVisible = (fecha: string): string => fecha.split("-").reverse().join("/");

export const subtotalVisible = (renglones: readonly Readonly<{ importe: string }>[]): string =>
  formatearImporte(
    importeATexto(
      renglones.reduce((s, r) => sumar(s, importeDesdeTexto(ARS, r.importe)), importeCero(ARS)),
    ),
  );

/** Todo renglón lleva su alícuota, factura como factura la empresa (DEC-VEN-124): el IVA se pide siempre y el precio lo incluye. */
export function vistaDeLosRenglonesDelPresupuesto(): VistaDeLosRenglones {
  const base = vistaDeLosRenglones({}, true);
  return {
    ...base,
    etiquetas: {
      ...base.etiquetas,
      fecha: t("presupuestos.campo.fecha"),
      descuento: t("presupuestos.campo.descuento"),
    },
  };
}

export type SeccionEscrita = Readonly<{
  id: number;
  titulo: string;
  descripcion: string;
  renglones: readonly RenglonEscrito[];
}>;

export type Formulario = Readonly<{
  parteId: string;
  titulo: string;
  subtitulo: string;
  destinatario: string;
  servicioDesde: string;
  servicioHasta: string;
  validezHasta: string;
  secciones: readonly SeccionEscrita[];
}>;

export const seccionVacia = (id: number): SeccionEscrita => ({
  id,
  titulo: "",
  descripcion: "",
  renglones: [renglonVacio(1)],
});

export const formularioVacio = (): Formulario => ({
  parteId: "",
  titulo: "",
  subtitulo: "",
  destinatario: "",
  servicioDesde: "",
  servicioHasta: "",
  validezHasta: "",
  secciones: [seccionVacia(1)],
});

type PresupuestoGuardado = Readonly<{
  parteId: string;
  titulo: string;
  subtitulo: string | null;
  destinatario: string | null;
  servicioDesde: string | null;
  servicioHasta: string | null;
  validezHasta: string;
  secciones: readonly Readonly<{
    titulo: string;
    descripcion: string | null;
    renglones: readonly Readonly<{
      fecha: string | null;
      descripcion: string;
      cantidad: string;
      precio: string;
      descuento: string | null;
      alicuota: string | null;
    }>[];
  }>[];
}>;

const conComa = (decimal: string) => decimal.replace(".", ",");
/** `CampoImporte` trabaja con dos decimales: «100.5» es «100.50». */
const conCentavos = (decimal: string) => (/^\d+\.\d$/.test(decimal) ? `${decimal}0` : decimal);

export const formularioDe = (p: PresupuestoGuardado): Formulario => ({
  parteId: p.parteId,
  titulo: p.titulo,
  subtitulo: p.subtitulo ?? "",
  destinatario: p.destinatario ?? "",
  servicioDesde: p.servicioDesde ?? "",
  servicioHasta: p.servicioHasta ?? "",
  validezHasta: p.validezHasta,
  secciones: p.secciones.map((s, i) => ({
    id: i + 1,
    titulo: s.titulo,
    descripcion: s.descripcion ?? "",
    renglones: s.renglones.map((r, j) => ({
      id: j + 1,
      descripcion: r.descripcion,
      cantidad: conComa(r.cantidad),
      precio: conCentavos(r.precio),
      descuento: r.descuento === null ? "" : conComa(r.descuento),
      alicuota: r.alicuota ?? "",
      fecha: r.fecha ?? "",
    })),
  })),
});

/** El contenido que viaja al servidor. Lo que no es un número válido viaja vacío y el servidor lo rechaza. */
export const contenidoDelFormulario = (f: Formulario) => ({
  parteId: f.parteId,
  titulo: f.titulo,
  subtitulo: f.subtitulo,
  destinatario: f.destinatario,
  servicioDesde: f.servicioDesde,
  servicioHasta: f.servicioHasta,
  validezHasta: f.validezHasta,
  secciones: f.secciones.map((s) => ({
    titulo: s.titulo,
    descripcion: s.descripcion,
    renglones: s.renglones.map((r) => ({
      fecha: r.fecha ?? "",
      descripcion: r.descripcion,
      cantidad: cantidadCanonica(r.cantidad),
      precio: r.precio,
      descuento: cantidadCanonica(r.descuento ?? ""),
      alicuota: r.alicuota,
    })),
  })),
});

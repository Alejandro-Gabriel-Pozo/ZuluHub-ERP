import type { CierreParaLaPantalla } from "../../../../../src/capacidades/experiencia/vista-del-cierre";
import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import type { FechaCivil } from "../../../../../src/primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { datosDelIngreso } from "../caja/modelo-de-la-caja";
import { nombreDelTipo } from "../caja/modelo-de-medios-de-pago";
import { armarElVinculo, type Vinculo } from "../cuenta-corriente/modelo-de-referencias";

export type CobroVisto = Readonly<{
  cobroId: string;
  importe: string;
  /** El medio y la cuenta VIGENTES: el diálogo «Corregir medio» no ofrece el mismo par. */
  medioDePagoId: string;
  cuentaDeCobroId: string | null;
  medio: string;
  registradoPor: string | null;
  puedeCorregir: boolean;
  /** «Anulado», o `null`: un cobro anulado no ofrece «Corregir medio». */
  anulado: string | null;
  /** «Ingreso de dinero · concepto · quién» si el cobro es de un ingreso; `null` si no. */
  ingreso: string | null;
  /** «Ticket N.º X» de cada ticket del cobro; `href` solo para quien puede verlos. */
  tickets: readonly Readonly<{ id: string; rotulo: string; href: string | null }>[];
  /** Las facturas a cuenta que pagó; `href` solo para quien puede verlas. */
  facturas: readonly Vinculo[];
  corregidoPor: string | null;
  motivo: string | null;
}>;

export const nombreDelMedio = (tipo: string, nombre: string | null): string =>
  nombre ?? nombreDelTipo(tipo);

/** «Reconocido por {persona} · {fecha y hora}», o `null` si la persona no se conoce (no se inventa un nombre). */
export const lineaDeQuien = (
  clave: ClaveDeTexto,
  quien: string | null,
  cuando: string | null,
): string | null =>
  quien === null || cuando === null
    ? null
    : texto({}, clave, { persona: quien, cuando: fechaYHoraParaMostrar(cuando) });

/** El cobro `c` ya con sus textos; `fecha` es la de la jornada (la de un cobro a cuenta). */
export function armarElCobro(
  c: NonNullable<CierreParaLaPantalla["cobros"]>["cobros"][number],
  fecha: FechaCivil,
  puedeCorregirMedio: boolean,
): CobroVisto {
  return {
    cobroId: c.cobroId,
    importe: formatearImporte(c.importe),
    medioDePagoId: c.medioDePagoId,
    cuentaDeCobroId: c.cuentaDeCobroId,
    medio:
      c.cuentaNombre === null
        ? nombreDelMedio(c.medioTipo, c.medioNombre)
        : `${nombreDelMedio(c.medioTipo, c.medioNombre)} · ${c.cuentaNombre}`,
    registradoPor: c.registradoPor,
    puedeCorregir: c.correccionPosible && puedeCorregirMedio,
    anulado: c.anulado ? texto({}, "caja.estado.anulado") : null,
    ingreso: c.aCuenta
      ? [
          texto({}, "cuenta_corriente.movimiento.origen_cobro_a_cuenta", {
            fecha: fechaParaMostrar(fecha),
          }),
          c.ingreso?.quienPago,
        ]
          .filter(Boolean)
          .join(" · ")
      : c.ingreso === null
        ? null
        : [texto({}, "caja.ingreso.titulo"), datosDelIngreso(c.ingreso)]
            .filter(Boolean)
            .join(" · "),
    tickets: c.tickets.map((t) => ({
      id: t.id,
      rotulo: texto({}, "ventas.ticket.numero", { numero: String(t.numero) }),
      href: t.enlace ? `/ventas/tickets-del-dia/${t.id}` : null,
    })),
    facturas: c.facturas.map(armarElVinculo),
    corregidoPor:
      c.ultimaCorreccion === null
        ? null
        : lineaDeQuien("cierre.corregido_por", c.ultimaCorreccion.por, c.ultimaCorreccion.en),
    motivo: c.ultimaCorreccion === null ? null : c.ultimaCorreccion.motivo,
  };
}

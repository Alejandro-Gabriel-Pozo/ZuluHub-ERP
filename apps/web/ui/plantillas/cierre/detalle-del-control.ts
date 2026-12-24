import type { CierreParaLaPantalla } from "../../../../../src/capacidades/experiencia/vista-del-cierre";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { formatearImporte } from "../../patrones/formato-fiscal";
import { RUTA_DEL_SALON } from "../salon/rutas-del-salon";

export type EnlaceDelControl = Readonly<{ href: string; texto: string }>;

/** Lo que cada control muestra debajo de su cantidad: de qué se trata y, si se resuelve en otra pantalla, el enlace. Solo textos ya aprobados. */
export function detalleDelControl(
  cierre: CierreParaLaPantalla,
  clave: string,
): Readonly<{ detalle: readonly string[]; enlace: EnlaceDelControl | null }> {
  if (clave === "caja.cobrado_contra_ticket") {
    return {
      enlace: null,
      detalle: (cierre.conciliacion?.cobradoContraTicket ?? []).map((t) =>
        t.mesaAnulada !== null
          ? `${texto({}, "cierre.diferencia_por_anulacion_de_la_mesa", { mesa: String(t.mesaAnulada) })} · ${formatearImporte(t.diferencia)}`
          : t.ticketNumero === null
            ? `${texto({}, "caja.arqueo.diferencia")} ${formatearImporte(t.diferencia)}`
            : `${texto({}, "cierre.ticket_numero", { numero: String(t.ticketNumero) })} · ${texto({}, "caja.arqueo.diferencia")} ${formatearImporte(t.diferencia)}`,
      ),
    };
  }
  // El enlace solo sale si salón dio las mesas: así no se ofrece una pantalla que la persona no ve.
  if (clave === "ventas.cuentas_abiertas" && cierre.mesasAbiertas.length > 0) {
    return {
      detalle: cierre.mesasAbiertas.map((numero) =>
        texto({}, "salon.texto.admin_mesa_numero", { numero: String(numero) }),
      ),
      enlace: { href: RUTA_DEL_SALON, texto: texto({}, "salon.texto.grupo_salon") },
    };
  }
  return { detalle: [], enlace: null };
}

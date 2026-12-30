import type { DiccionarioResuelto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { rutaDeLaParte } from "../clientes/modelo-de-directorio";
import type { OfertasDeLaPantalla } from "./modelo-de-reservas";
import type { ConsumosDeLaTarjeta } from "./vista-de-la-reserva";

/** El «sí o no» de cargar consumos de una habitación ABIERTA; `null` si no hay dato o la persona no puede cambiarlo en ningún sentido. */
export function consumosDe(
  e: Readonly<{
    permiteConsumos?: boolean | undefined;
    motivoSinConsumos?: string | null | undefined;
    parteId: string | null;
  }>,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
): ConsumosDeLaTarjeta | null {
  const puedeApagar = ofertas.editarEstadia === true;
  const puedePrender = ofertas.habilitarConsumos === true;
  if (e.permiteConsumos === undefined || !(puedeApagar || puedePrender)) return null;
  const cambio = e.permiteConsumos
    ? puedeApagar
      ? "no_permitir"
      : null
    : puedePrender
      ? "permitir"
      : null;
  return {
    texto: texto(d, "reservas.consumos.permite"),
    permite: e.permiteConsumos,
    cambio,
    falta: faltaElDocumento(e, ofertas, d),
  };
}

/** Lo que se arregla con el documento del cliente (es lo único con texto aprobado). Sin cliente vinculado, el camino es «Vincular cliente», que la tarjeta ya ofrece. */
function faltaElDocumento(
  e: Readonly<{ motivoSinConsumos?: string | null | undefined; parteId: string | null }>,
  ofertas: Partial<OfertasDeLaPantalla>,
  d: DiccionarioResuelto,
): ConsumosDeLaTarjeta["falta"] {
  const sinDocumento = e.motivoSinConsumos === "SIN_DOCUMENTO" && e.parteId !== null;
  if (!sinDocumento && e.motivoSinConsumos !== "SIN_CLIENTE") return null;
  const puedeCompletar = sinDocumento && ofertas.editarCliente === true;
  return {
    texto: texto(d, "reservas.consumos.falta_documento"),
    href: puedeCompletar && e.parteId !== null ? rutaDeLaParte(e.parteId) : null,
    sinPermiso: sinDocumento && !puedeCompletar,
  };
}

"use client";

import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { HojaDeAnularItem, type PedidoDeAnular } from "./HojaDeAnularItem.cliente";
import type { PlatoArmado, TextosDeLaMesa } from "./modelo-de-la-mesa";

/** Anular un ítem enviado con la cocina de la mesa (`useCocinaDeLaMesa().anular`). */
type AnularConCocina = (pedido: PedidoDeAnular, titulo: string, alTerminar: () => void) => void;

export type PropsDeAnularEnLaMesa = Readonly<{
  plato: PlatoArmado;
  textos: TextosDeLaMesa;
  largoMaximoDelMotivo: number;
  ocupado: boolean;
  error: ErrorPublico | null;
  /** Anula el ítem enviado con la cocina de la mesa; `alTerminar` solo si salió bien. */
  anular: AnularConCocina;
  alCerrar: () => void;
}>;

/** La hoja de «Anular» de un plato ya enviado, con los textos que usa la ficha de la mesa (extraída de ella: una regla, un lugar). */
export function AnularEnLaMesa({
  plato,
  textos,
  largoMaximoDelMotivo,
  ocupado,
  error,
  anular,
  alCerrar,
}: PropsDeAnularEnLaMesa) {
  return (
    <HojaDeAnularItem
      plato={{ id: plato.id, nombre: plato.nombre, cantidad: plato.cantidad }}
      compartida={plato.compartida}
      preguntarQuePaso={plato.preguntarQuePaso}
      textos={{
        anular: textos.anular,
        motivo: textos.motivo,
        cantidad: textos.cantidad,
        cancelar: textos.cancelar,
        cerrar: textos.cerrar,
        parteQuedaSinCobrar: textos.parteQuedaSinCobrar,
        quePaso: textos.quePaso,
        volvio: textos.volvio,
        sePerdio: textos.sePerdio,
      }}
      largoMaximoDelMotivo={largoMaximoDelMotivo}
      ocupado={ocupado}
      error={error}
      alAnular={(pedido) => {
        anular(pedido, textos.itemAnulado, alCerrar);
      }}
      alCancelar={alCerrar}
    />
  );
}

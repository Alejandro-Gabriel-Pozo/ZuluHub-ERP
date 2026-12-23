"use client";

import { useState } from "react";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Selector } from "../../../componentes/Selector";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { Pila } from "../../../primitivas/Pila";
import type { ResultadoDeResolver } from "./HojaDeResolverDiferencia.cliente";

type Props = Readonly<{
  /** La acción con la diferencia ya ligada (`.bind`): el id no viaja en el formulario. */
  accion: (previo: ResultadoDeResolver, datos: FormData) => Promise<ResultadoDeResolver>;
  opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
  textos: Readonly<{
    cambiar: string;
    motivo: string;
    sinElegir: string;
    cancelar: string;
    cerrarHoja: string;
  }>;
}>;

/** «Cambiar lo pedido» de una diferencia que espera un documento: otra de las resoluciones que piden uno, con su motivo. Con un documento ya vinculado el servidor lo rechaza. */
export function HojaDeCambiarLoPedido({ accion, opciones, textos }: Props) {
  const [resolucion, setResolucion] = useState("");
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={{ estado: "INICIAL" }}
      botonDeAbrir={textos.cambiar}
      botonDeConfirmar={textos.cambiar}
      titulo={textos.cambiar}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrarHoja }}
      tono="neutro"
      campo={({ valor, alCambiar }) => (
        <Pila separacion={3}>
          <Selector
            dato="resolucion-de-la-diferencia"
            etiqueta={textos.cambiar}
            nombre="resolucion"
            valor={resolucion}
            alCambiar={setResolucion}
            textoDeElegir={textos.sinElegir}
            opciones={opciones}
            requerido
          />
          <AreaDeTexto
            dato="motivo-de-la-resolucion-de-diferencia"
            etiqueta={textos.motivo}
            nombre="motivo"
            valor={valor}
            alCambiar={alCambiar}
          />
        </Pila>
      )}
    />
  );
}

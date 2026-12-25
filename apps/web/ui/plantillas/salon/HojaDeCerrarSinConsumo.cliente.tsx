"use client";

import { useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import { Texto } from "../../primitivas/Texto";
import type { TextosDeLaMesa } from "./modelo-de-la-mesa";
import estilos from "./PantallaDeLaMesa.module.css";

export type PropsDeHojaDeCerrarSinConsumo = Readonly<{
  textos: Pick<
    TextosDeLaMesa,
    | "cerrarSinConsumo"
    | "cerrarSinConsumoAviso"
    | "cerrarSinCobrar"
    | "motivo"
    | "cancelar"
    | "cerrar"
    | "parteQuedaSinCobrar"
  >;
  /** La cuenta tiene la parte de un plato compartido: se avisa que esa parte no la paga nadie. */
  conParteCompartida: boolean;
  /** Hay un pedido en vuelo: la hoja no se cierra ni se manda otra vez. */
  ocupado: boolean;
  error: ErrorPublico | null;
  alConfirmar: (motivo: string) => void;
  alCancelar: () => void;
}>;

/** La confirmación de «Cerrar cuenta sin consumo»: qué pasa, el motivo (obligatorio: «Cerrar sin cobrar» apagado hasta escribirlo) y confirmar. Que el motivo valga y el permiso los decide el servidor. */
export function HojaDeCerrarSinConsumo({
  textos,
  conParteCompartida,
  ocupado,
  error,
  alConfirmar,
  alCancelar,
}: PropsDeHojaDeCerrarSinConsumo) {
  const [motivo, setMotivo] = useState("");
  return (
    <Superposicion
      abierta
      titulo={textos.cerrarSinConsumo}
      proposito="confirmar"
      alCerrar={alCancelar}
      cerrable={!ocupado}
      etiquetaDeCerrar={textos.cerrar}
    >
      <div className={estilos["hoja"]}>
        <Texto>{textos.cerrarSinConsumoAviso}</Texto>
        {conParteCompartida ? <Texto>{textos.parteQuedaSinCobrar}</Texto> : null}
        <Campo
          dato="motivo-de-anulacion"
          etiqueta={textos.motivo}
          autoComplete="off"
          valor={motivo}
          alCambiar={setMotivo}
          deshabilitado={ocupado}
        />
        {error === null ? null : <ErrorDeRespuesta error={error} />}
        <div className={estilos["acciones"]}>
          <Boton variante="secundaria" deshabilitado={ocupado} alTocar={alCancelar}>
            {textos.cancelar}
          </Boton>
          <Boton
            variante="peligro"
            deshabilitado={motivo.trim() === ""}
            enviando={ocupado}
            alTocar={() => {
              alConfirmar(motivo.trim());
            }}
          >
            {textos.cerrarSinCobrar}
          </Boton>
        </div>
      </div>
    </Superposicion>
  );
}

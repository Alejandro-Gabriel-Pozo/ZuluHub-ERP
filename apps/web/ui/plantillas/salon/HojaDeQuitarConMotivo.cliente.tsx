"use client";

import { useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Superposicion } from "../../patrones/Superposicion";
import { limitarElTexto } from "../caja/modelo-de-la-caja";
import estilos from "./PantallaDeLaMesa.module.css";
import type { TextosDeLaMesa } from "./modelo-de-la-mesa";

export type PropsDeHojaDeQuitarConMotivo = Readonly<{
  nombreDelPlato: string;
  textos: Pick<TextosDeLaMesa, "quitar" | "motivo" | "cancelar" | "cerrar">;
  largoMaximoDelMotivo: number;
  ocupado: boolean;
  error: ErrorPublico | null;
  alQuitar: (motivo: string) => void;
  alCancelar: () => void;
}>;

/** «Quitar» un plato sin enviar cuando la cuenta ya se mostró al cliente: pide el motivo (DEC-SAL-028). El servidor decide cuándo hace falta. */
export function HojaDeQuitarConMotivo({
  nombreDelPlato,
  textos,
  largoMaximoDelMotivo,
  ocupado,
  error,
  alQuitar,
  alCancelar,
}: PropsDeHojaDeQuitarConMotivo) {
  const [motivo, setMotivo] = useState("");
  return (
    <Superposicion
      abierta
      titulo={`${textos.quitar}: ${nombreDelPlato}`}
      proposito="confirmar"
      alCerrar={alCancelar}
      cerrable={!ocupado}
      etiquetaDeCerrar={textos.cerrar}
    >
      <div className={estilos["hoja"]}>
        <Campo
          dato="motivo-de-anulacion"
          etiqueta={textos.motivo}
          autoComplete="off"
          valor={motivo}
          alCambiar={(valor) => {
            setMotivo(limitarElTexto(valor, largoMaximoDelMotivo));
          }}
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
              alQuitar(motivo.trim());
            }}
          >
            {textos.quitar}
          </Boton>
        </div>
      </div>
    </Superposicion>
  );
}

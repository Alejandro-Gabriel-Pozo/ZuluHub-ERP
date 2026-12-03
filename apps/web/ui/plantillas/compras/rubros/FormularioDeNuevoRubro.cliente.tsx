"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Pila } from "../../../primitivas/Pila";
import { sePuedeGuardarElRubro } from "./modelo-de-rubros-de-gasto";

export type PropsDeFormularioDeNuevoRubro = Readonly<{
  /** `crearRubroAccion` con el id de este intento ya ligado (`.bind`): el id es la clave de idempotencia y no viaja en un campo. */
  accion: AccionDeFormulario;
  /** Rotula el campo («Nuevo rubro»). */
  etiqueta: string;
  guardar: string;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * El alta de un rubro de gasto: un campo con el nombre y «Guardar». Repetir el envío no duplica: el id del intento va ligado a la acción y el botón ignora el segundo toque. Un nombre repetido (otra pestaña
 * lo creó antes) vuelve con su aviso, que sale debajo del campo; «Guardar» está apagado con el campo en blanco. Sin permiso el servidor rechaza y sale el genérico (mostrar no es autorizar).
 */
export function FormularioDeNuevoRubro({
  accion,
  etiqueta,
  guardar,
}: PropsDeFormularioDeNuevoRubro) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [nombre, setNombre] = useState("");
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Campo
            dato="nombre-del-rubro-de-gasto"
            etiqueta={etiqueta}
            nombre="nombre"
            valor={nombre}
            alCambiar={setNombre}
            autoComplete="off"
          />
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          {sePuedeGuardarElRubro(nombre) ? (
            <BotonDeEnvio>{guardar}</BotonDeEnvio>
          ) : (
            <Boton deshabilitado>{guardar}</Boton>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

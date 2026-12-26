"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import type { ErrorPublico } from "../../../../src/capacidades/experiencia/respuesta";
import type { DiccionarioResuelto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Pila } from "../primitivas/Pila";
import { ErrorDeRespuesta } from "./ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "./EnvioDeFormulario.cliente";
import { sinReiniciar } from "./sin-reinicio";

/** Lo que devuelve una acción de formulario: nada si salió bien (redirige) o el error ya traducido. */
type ResultadoDeFormulario = Readonly<{ error: ErrorPublico | null }>;

export type AccionDeFormulario = (
  previo: ResultadoDeFormulario,
  datos: FormData,
) => Promise<ResultadoDeFormulario>;

export type PropsDeFormularioDeAccion = Readonly<{
  accion: AccionDeFormulario;
  /** Los campos y el botón (`BotonDeEnvio`). */
  children: ReactNode;
  diccionario?: DiccionarioResuelto;
  /** Se llama con cada respuesta (`null` si salió bien), con la pantalla ya actualizada: para mostrar lo que quedó guardado o marcar el campo. */
  alResponder?: (error: ErrorPublico | null) => void;
  /** El id que lleva el mensaje de error, para que un campo lo nombre como su descripción. */
  idDelError?: string;
}>;

const SIN_ERROR: ResultadoDeFormulario = { error: null };

/**
 * Un formulario cuya acción es del servidor. Anda sin JavaScript (el formulario se envía igual) y, con él,
 * muestra el error de la acción debajo, con el patrón que le toca. No guarda nada: el error es la última
 * respuesta del servidor.
 */
export function FormularioDeAccion({
  accion,
  children,
  diccionario,
  alResponder,
  idDelError,
}: PropsDeFormularioDeAccion) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const ultimoAlResponder = useRef(alResponder);
  useEffect(() => {
    ultimoAlResponder.current = alResponder;
  });
  useEffect(() => {
    if (resultado !== SIN_ERROR) ultimoAlResponder.current?.(resultado.error);
  }, [resultado]);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          {children}
          {resultado.error === null ? null : (
            <div id={idDelError}>
              <ErrorDeRespuesta
                error={resultado.error}
                {...(diccionario === undefined ? {} : { diccionario })}
              />
            </div>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

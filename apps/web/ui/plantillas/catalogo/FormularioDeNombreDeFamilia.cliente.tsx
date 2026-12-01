"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import estilos from "./PantallasDeSecciones.module.css";
import type { FormularioDeNombreDeFamiliaArmado } from "./modelo-de-nombre-de-familia";
import { sePuedeGuardarElNombre } from "./modelo-de-secciones";

export type PropsDeFormularioDeNombreDeFamilia = Readonly<{
  formulario: FormularioDeNombreDeFamiliaArmado;
  /** La acción de servidor (`crearFamiliaAccion` ligada a la clave de creación, o `renombrarFamiliaAccion` ligada a la familia y su versión). */
  accion: AccionDeFormulario;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * El nombre de una familia de productos («Nueva familia» y «Renombrar», el mismo formulario que el de las secciones de la carta): el nombre, «Cancelar» y «Guardar». La validez la decide el
 * servidor: acá solo se ofrece «Guardar» con un nombre que no esté vacío. Un error que apunta al campo (nombre repetido, falta el nombre) se asocia a él; el resto sale debajo con el patrón común.
 * Repetir el envío no duplica: la clave de creación (o la versión) va ligada a la acción por la página, y el botón solo ignora el segundo toque. Sin permiso, «Guardar» sale apagado.
 */
export function FormularioDeNombreDeFamilia({
  formulario,
  accion,
}: PropsDeFormularioDeNombreDeFamilia) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [nombre, setNombre] = useState(formulario.nombre.valorInicial);
  const error = resultado.error;
  const delNombre = error?.campo === "nombre";
  return (
    <div className={estilos["raiz"]}>
      <a
        className={estilos["volver"]}
        href={formulario.volver.href}
        aria-label={formulario.volver.etiqueta}
      >
        <span aria-hidden="true">‹</span>
      </a>
      <form action={enviar} onReset={sinReiniciar}>
        <ProveedorDeEnvioDeFormulario value={enviando}>
          <Pila separacion={3}>
            <Campo
              dato="nombre-de-familia"
              etiqueta={formulario.nombre.etiqueta}
              nombre="nombre"
              valor={nombre}
              alCambiar={setNombre}
              autoComplete="off"
              error={delNombre ? texto({}, error.clave) : undefined}
            />
            {error === null || delNombre ? null : <ErrorDeRespuesta error={error} />}
            <div className={estilos["acciones"]}>
              <a className={estilos["secundario"]} href={formulario.cancelar.href}>
                {formulario.cancelar.texto}
              </a>
              {formulario.puedeGuardar && sePuedeGuardarElNombre(nombre) ? (
                <BotonDeEnvio>{formulario.guardar}</BotonDeEnvio>
              ) : (
                <Boton deshabilitado>{formulario.guardar}</Boton>
              )}
            </div>
          </Pila>
        </ProveedorDeEnvioDeFormulario>
      </form>
    </div>
  );
}

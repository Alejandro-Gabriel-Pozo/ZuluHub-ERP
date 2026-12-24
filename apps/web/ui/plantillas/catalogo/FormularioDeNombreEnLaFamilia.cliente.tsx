"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { nombreEnLaFamiliaDesdeTexto } from "../../../../../src/primitivas/texto/nombre-en-la-familia";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { useAvisarCambiosDeLaFamilia } from "./CambiosDeLaFamilia.cliente";
import type { FilaDeMiembroArmada } from "./modelo-de-familia";

export type PropsDeFormularioDeNombreEnLaFamilia = Readonly<{
  campo: FilaDeMiembroArmada["nombreEnLaFamilia"];
  /** Si quien mira puede editar productos: sin permiso «Guardar» sale apagado (el guard decide al enviar). */
  puede: boolean;
  /** `cambiarNombreEnLaFamiliaAccion` con la familia, el producto y la versión que se vieron ya ligados (`bind`): ninguno viaja en un campo. */
  accion: AccionDeFormulario;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * El nombre de un producto DENTRO de la familia (FAM-1; dato `nombre-en-la-familia`): un campo, su ayuda y «Guardar». Es el ESTADO que se quiere: lo escrito, o vacío para volver al nombre completo; repetir el
 * envío es inocuo. La validez la decide el servidor: un nombre que ya usa otro producto de la familia sale bajo el campo; cualquier otro rechazo (versión vieja, sin permiso, nombre inválido) sale debajo con
 * el patrón común. Solo cambia cómo se muestra en la carta y el POS.
 */
export function FormularioDeNombreEnLaFamilia({
  campo,
  puede,
  accion,
}: PropsDeFormularioDeNombreEnLaFamilia) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [nombre, setNombre] = useState(campo.valorInicial);
  // Se compara como lo va a guardar el servidor (misma regla): un espacio de más no es un cambio y, al guardar, el aviso se va.
  const leido = nombreEnLaFamiliaDesdeTexto(nombre);
  useAvisarCambiosDeLaFamilia(
    puede && (leido.ok ? leido.valor : nombre.trim()) !== campo.valorInicial,
  );
  const error = resultado.error;
  const delCampo = error?.campo === "nombreEnLaFamilia";
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Campo
            dato="nombre-en-la-familia"
            etiqueta={campo.etiqueta}
            nombre="nombreEnLaFamilia"
            valor={nombre}
            alCambiar={setNombre}
            ayuda={campo.ayuda}
            autoComplete="off"
            error={delCampo ? texto({}, error.clave) : undefined}
          />
          {error === null || delCampo ? null : <ErrorDeRespuesta error={error} />}
          {puede ? (
            <BotonDeEnvio variante="secundaria">{campo.guardar}</BotonDeEnvio>
          ) : (
            <Boton variante="secundaria" deshabilitado>
              {campo.guardar}
            </Boton>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

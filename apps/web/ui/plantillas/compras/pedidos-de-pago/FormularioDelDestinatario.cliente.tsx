"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../../componentes/Boton.cliente";
import { Campo } from "../../../componentes/Campo";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import type { AccionDeFormulario } from "../../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Pila } from "../../../primitivas/Pila";
import type { TextosDelDestinatario } from "./textos-del-destinatario";

export type PropsDeFormularioDelDestinatario = Readonly<{
  /** La dirección vigente, o vacía si todavía no se configuró. */
  direccion: string;
  textos: TextosDelDestinatario;
  accion: AccionDeFormulario;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/**
 * Un campo con la dirección a la que se piden los pagos y «Guardar». Repetir el envío no duplica (el servidor no escribe la dirección que ya rige) y el botón ignora el segundo toque. Qué dirección sirve lo
 * decide el servidor; sin permiso rechaza y sale el genérico (mostrar no es autorizar). «Guardar» está apagado con el campo en blanco.
 */
export function FormularioDelDestinatario({
  direccion,
  textos,
  accion,
}: PropsDeFormularioDelDestinatario) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [valor, setValor] = useState(direccion);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Campo
            dato="destinatario-de-pedidos-de-pago"
            etiqueta={textos.email}
            nombre="direccion"
            tipo="email"
            valor={valor}
            alCambiar={setValor}
            autoComplete="off"
          />
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          {valor.trim() === "" ? (
            <Boton deshabilitado>{textos.guardar}</Boton>
          ) : (
            <BotonDeEnvio>{textos.guardar}</BotonDeEnvio>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { BotonDeEnvio } from "../../patrones/BotonDeEnvio.cliente";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import type { TextosDeAnularComprobante } from "./textos-de-anular-comprobante";

export type PropsDeFormularioDeAnularComprobante = Readonly<{
  /** `anularComprobanteAccion` con el comprobante y la versión que se vio ya ligados (`.bind`): no viajan en un campo. */
  accion: AccionDeFormulario;
  textos: Pick<TextosDeAnularComprobante, "anular" | "motivo">;
}>;

const SIN_ERROR: Readonly<{ error: ErrorPublico | null }> = { error: null };

/** «Anular» se ofrece con un motivo escrito (el servidor exige de 1 a 500 caracteres, una línea, con una letra, y vuelve a validarlo). */
export const sePuedeAnular = (motivo: string): boolean => motivo.trim() !== "";

/**
 * El motivo y «Anular» (CVC-3d-2a; maqueta v14, estado 6): el botón está apagado hasta escribir el motivo y mientras envía (el segundo toque no manda otro pedido; aunque llegara, anular uno ya anulado es éxito sin
 * escribir ni auditar de nuevo). Una versión vieja (otra persona lo tocó) o cualquier rechazo vuelve con su aviso y el motivo escrito queda. Mostrar no es autorizar: el servidor decide.
 */
export function FormularioDeAnularComprobante({
  accion,
  textos,
}: PropsDeFormularioDeAnularComprobante) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const [motivo, setMotivo] = useState("");
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          <Campo
            dato="motivo-de-la-anulacion-de-un-comprobante-cargado"
            etiqueta={textos.motivo}
            nombre="motivo"
            autoComplete="off"
            valor={motivo}
            alCambiar={setMotivo}
          />
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          {sePuedeAnular(motivo) ? (
            <BotonDeEnvio>{textos.anular}</BotonDeEnvio>
          ) : (
            <Boton deshabilitado>{textos.anular}</Boton>
          )}
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

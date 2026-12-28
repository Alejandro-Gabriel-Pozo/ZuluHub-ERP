"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Pila } from "../../../primitivas/Pila";

export type ResultadoDeReenviarPedido = Readonly<{ error: ErrorPublico | null }>;

type Props = Readonly<{
  /** La acción con el pedido y el envío rebotado ya ligados (`.bind`). Si sale bien vuelve a pedir la página. */
  accion: (
    previo: ResultadoDeReenviarPedido,
    datos: FormData,
  ) => Promise<ResultadoDeReenviarPedido>;
  texto: string;
}>;

const SIN_ERROR: ResultadoDeReenviarPedido = { error: null };

/** «Reenviar» un pedido cuyo mail rebotó. Un doble toque es un envío y repetir es seguro en el servidor. Mostrar no es autorizar. */
export function BotonDeReenviarPedido({ accion, texto }: Props) {
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const router = useRouter();
  const huboError = resultado.error !== null;
  useEffect(() => {
    // Un rechazo puede ser porque otra persona ya actuó: la ficha se vuelve a leer.
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);
  return (
    <form action={enviar} onReset={sinReiniciar}>
      <ProveedorDeEnvioDeFormulario value={enviando}>
        <Pila separacion={3}>
          {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
          <BotonDeEnvio>{texto}</BotonDeEnvio>
        </Pila>
      </ProveedorDeEnvioDeFormulario>
    </form>
  );
}

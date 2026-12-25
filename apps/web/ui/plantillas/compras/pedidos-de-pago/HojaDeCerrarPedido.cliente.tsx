"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import type { ErrorPublico } from "../../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../../componentes/Boton.cliente";
import { BotonDeEnvio } from "../../../patrones/BotonDeEnvio.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Superposicion } from "../../../patrones/Superposicion";
import { Pila } from "../../../primitivas/Pila";
import { Texto } from "../../../primitivas/Texto";

export type ResultadoDeCerrarPedido = Readonly<{ error: ErrorPublico | null }>;

type Props = Readonly<{
  /** La acción con el pedido ya ligado (`.bind`): el id no viaja en el formulario. Si sale bien vuelve a pedir la página. */
  accion: (previo: ResultadoDeCerrarPedido, datos: FormData) => Promise<ResultadoDeCerrarPedido>;
  textos: Readonly<{ cerrarPedido: string; aviso: string; cancelar: string; cerrarHoja: string }>;
}>;

const SIN_ERROR: ResultadoDeCerrarPedido = { error: null };

/** «Cerrar pedido»: no se deshace, por eso pide confirmación y dice qué pasa con las respuestas. Un doble toque es un envío y repetir es seguro en el servidor. Mostrar no es autorizar. */
export function HojaDeCerrarPedido({ accion, textos }: Props) {
  const [abierta, setAbierta] = useState(false);
  const [resultado, enviar, enviando] = useActionState(accion, SIN_ERROR);
  const router = useRouter();
  const huboError = resultado.error !== null;
  useEffect(() => {
    // Un rechazo puede ser porque otra persona ya actuó: la ficha de atrás se vuelve a leer.
    if (huboError) router.refresh();
  }, [huboError, resultado, router]);
  return (
    <>
      <Boton variante="secundaria" alTocar={() => setAbierta(true)}>
        {textos.cerrarPedido}
      </Boton>
      <Superposicion
        abierta={abierta}
        proposito="editar"
        titulo={textos.cerrarPedido}
        alCerrar={() => setAbierta(false)}
        cerrable={!enviando}
        etiquetaDeCerrar={textos.cerrarHoja}
      >
        <form action={enviar} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={enviando}>
            <Pila separacion={3}>
              <Texto>{textos.aviso}</Texto>
              {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
              <Boton variante="secundaria" alTocar={() => setAbierta(false)}>
                {textos.cancelar}
              </Boton>
              <BotonDeEnvio>{textos.cerrarPedido}</BotonDeEnvio>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      </Superposicion>
    </>
  );
}

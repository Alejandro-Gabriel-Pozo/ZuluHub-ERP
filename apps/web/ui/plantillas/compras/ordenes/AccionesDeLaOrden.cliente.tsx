"use client";

import { useActionState, useEffect } from "react";
import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { Boton } from "../../../componentes/Boton.cliente";
import { ProveedorDeEnvioDeFormulario } from "../../../patrones/EnvioDeFormulario.cliente";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { sinReiniciar } from "../../../patrones/sin-reinicio";
import { Pila } from "../../../primitivas/Pila";
import { ORDEN_INICIAL, type ResultadoDeLaOrden } from "./resultado-de-orden";

type AccionDeLaOrden = (previo: ResultadoDeLaOrden, datos: FormData) => Promise<ResultadoDeLaOrden>;

export type PropsDeAccionesDeLaOrden = Readonly<{
  /** Se ofrece «Pedir» (permiso y estado). Solo ayuda: el servidor decide. */
  puedePedir: boolean;
  /** Se ofrece «Anular» (permiso y estado). Solo ayuda: el servidor decide. */
  puedeAnular: boolean;
  /** `pedirOrdenAccion` con la orden ya ligada (`.bind`): el id no viaja en el formulario. */
  accionDePedir: AccionDeLaOrden;
  /** `anularOrdenAccion` con la orden ya ligada (`.bind`). */
  accionDeAnular: AccionDeLaOrden;
  textos: Readonly<{
    pedir: string;
    anular: string;
    motivo: string;
    cancelar: string;
    cerrar: string;
  }>;
}>;

/**
 * «Pedir» y «Anular» (maqueta `orden.html`): los dos botones del detalle, para gerente y administrador. «Pedir» pasa el borrador a pedida y le asigna el número: se apaga mientras envía (un segundo toque no manda
 * nada) y repetirlo es seguro en el servidor (una sola orden con un solo número). «Anular» abre una hoja que pide el motivo; anular una ya anulada no escribe. Si salió bien recarga el detalle; si el servidor rechaza
 * muestra el error ya traducido (el genérico) y el detalle de atrás se vuelve a leer (otra persona pudo actuar antes). Mostrar no es autorizar: el servidor decide si se puede.
 */
export function AccionesDeLaOrden({
  puedePedir,
  puedeAnular,
  accionDePedir,
  accionDeAnular,
  textos,
}: PropsDeAccionesDeLaOrden) {
  const [pedido, pedir, pidiendo] = useActionState(accionDePedir, ORDEN_INICIAL);
  const ruta = pedido.estado === "HECHO" ? pedido.ruta : null;
  useEffect(() => {
    if (ruta !== null) window.location.assign(ruta);
  }, [ruta]);
  return (
    <>
      {puedePedir ? (
        <form action={pedir} onReset={sinReiniciar}>
          <ProveedorDeEnvioDeFormulario value={pidiendo}>
            <Pila separacion={3}>
              {pedido.estado === "ERROR" ? <ErrorDeRespuesta error={pedido.error} /> : null}
              <Boton tipo="submit" enviando={pidiendo || pedido.estado === "HECHO"}>
                {textos.pedir}
              </Boton>
            </Pila>
          </ProveedorDeEnvioDeFormulario>
        </form>
      ) : null}
      {puedeAnular ? (
        <HojaDeAccionConMotivo
          accion={accionDeAnular}
          inicial={ORDEN_INICIAL}
          botonDeAbrir={textos.anular}
          botonDeConfirmar={textos.anular}
          titulo={textos.anular}
          textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
          campo={({ valor, alCambiar }) => (
            <AreaDeTexto
              dato="motivo-de-anulacion-de-la-orden"
              etiqueta={textos.motivo}
              nombre="motivo"
              valor={valor}
              alCambiar={alCambiar}
            />
          )}
        />
      ) : null}
    </>
  );
}

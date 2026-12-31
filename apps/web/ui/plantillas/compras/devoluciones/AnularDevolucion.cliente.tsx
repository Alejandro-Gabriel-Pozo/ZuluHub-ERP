"use client";

import { AreaDeTexto } from "../../../componentes/AreaDeTexto";
import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import { Texto } from "../../../primitivas/Texto";
import { HojaDeAccionConMotivo } from "../../../patrones/HojaDeAccionConMotivo.cliente";
import { DEVOLUCION_INICIAL, type ResultadoDeLaDevolucion } from "./resultado-de-devolucion";

export type PropsDeAnularDevolucion = Readonly<{
  /** `anularDevolucionAccion` con la devolución ya ligada (`.bind`): el id no viaja en el formulario. */
  accion: (previo: ResultadoDeLaDevolucion, datos: FormData) => Promise<ResultadoDeLaDevolucion>;
  textos: Readonly<{
    anularDevolucion: string;
    anular: string;
    motivo: string;
    cancelar: string;
    cerrar: string;
  }>;
  /** Si la cubre una nota: cómo llegar a anularla, o el permiso que falta (DEC-COM-283). */
  salida?: Readonly<{ href: string; texto: string } | { aviso: string }> | undefined;
}>;

/**
 * «Anular devolución» (Compras N4): un botón abre una hoja que pide el motivo (obligatorio). Anular deja la mercadería de vuelta en el depósito con un registro espejo y la devolución «Anulada» con quién y por qué:
 * nada se borra. Se apaga mientras envía y repetirlo es seguro en el servidor (una ya anulada no escribe). Solo para gerente y administrador; mostrar no es autorizar: el servidor decide si se puede.
 */
export function AnularDevolucion({ accion, textos, salida }: PropsDeAnularDevolucion) {
  return (
    <HojaDeAccionConMotivo
      accion={accion}
      inicial={DEVOLUCION_INICIAL}
      botonDeAbrir={textos.anularDevolucion}
      botonDeConfirmar={textos.anular}
      titulo={textos.anularDevolucion}
      textos={{ cancelar: textos.cancelar, cerrar: textos.cerrar }}
      accionDelError={(r) =>
        salida === undefined ||
        r.error.codigo !== "COMPRAS_DEVOLUCION_CON_NOTA" ? undefined : "href" in salida ? (
          <EnlaceDeAccion href={salida.href} variante="secundaria">
            {salida.texto}
          </EnlaceDeAccion>
        ) : (
          <Texto>{salida.aviso}</Texto>
        )
      }
      campo={({ valor, alCambiar }) => (
        <AreaDeTexto
          dato="motivo-de-anulacion-de-devolucion"
          etiqueta={textos.motivo}
          nombre="motivo"
          valor={valor}
          alCambiar={alCambiar}
        />
      )}
    />
  );
}

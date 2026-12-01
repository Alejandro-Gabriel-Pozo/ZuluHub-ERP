"use client";

import { Aviso } from "../../../componentes/Aviso";
import { Boton } from "../../../componentes/Boton.cliente";
import { Texto } from "../../../primitivas/Texto";

export type PropsDeAvisoDeEnvioIncierto = Readonly<{
  /** Por qué no se pudo enviar ahora (sin conexión, verificando…), ya resuelto. */
  motivo: string | undefined;
  /** La referencia `PD-…` de un error inesperado devuelto como valor, si la hay. */
  referencia: string | undefined;
  /** `true` mientras un reintento está en curso: sin botón. */
  enCurso: boolean;
  alReintentar: () => void;
  textoDeReintentar: string;
}>;

/**
 * El aviso de un envío con resultado INCIERTO (la red se cortó o el servidor devolvió algo inesperado): muestra por qué y ofrece «Reintentar», que manda la MISMA clave con el MISMO pedido (nunca otro intento).
 * Lo comparten «Nueva compra», «Recibir» y «Nueva orden»: una sola copia de lo que repetían (un arreglo del aviso se hace una vez).
 */
export function AvisoDeEnvioIncierto({
  motivo,
  referencia,
  enCurso,
  alReintentar,
  textoDeReintentar,
}: PropsDeAvisoDeEnvioIncierto) {
  return (
    <Aviso
      tono="aviso"
      accion={
        enCurso ? undefined : (
          <Boton ancho="completo" variante="secundaria" alTocar={alReintentar}>
            {textoDeReintentar}
          </Boton>
        )
      }
    >
      <Texto>{motivo ?? ""}</Texto>
      {referencia === undefined ? null : <Texto>{referencia}</Texto>}
    </Aviso>
  );
}

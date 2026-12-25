import type { ReactNode } from "react";
import type { ErrorPublico } from "../../../../src/capacidades/experiencia/respuesta";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../componentes/Aviso";
import { EnlaceDeAccion } from "../componentes/EnlaceDeAccion";
import { RUTA_DE_LA_CAJA } from "../plantillas/caja/lista-de-caja";
import { Texto } from "../primitivas/Texto";
import { ErrorConReferencia } from "./ErrorConReferencia";
import { PorQueNoPuedo } from "./PorQueNoPuedo";

/** Los errores que además llevan a donde se corrigen (con un rótulo que ya existe). Acá, una vez, para todas las hojas que anulan efectivo. */
const DONDE_SE_CORRIGE: Readonly<
  Partial<Record<ErrorPublico["clave"], Readonly<{ href: string; rotulo: "caja.pantalla.titulo" }>>>
> = {
  "compras.error.anular_con_caja_cerrada": {
    href: RUTA_DE_LA_CAJA,
    rotulo: "caja.pantalla.titulo",
  },
};

export type PropsDeErrorDeRespuesta = Readonly<{
  /** Lo que devolvió el traductor único (`aRespuesta`): código, clave del texto y presentación. Nada interno. */
  error: ErrorPublico;
  diccionario?: DiccionarioResuelto;
  /** Lo que se puede hacer (un «Reintentar», un «Ingresar de nuevo»). */
  accion?: ReactNode;
}>;

/**
 * Muestra un error ya traducido con el patrón que le toca ([01] §6.3): lo inesperado, con su referencia
 * `PD-…`; el motivo del guard, como «por qué no puedo»; la sesión vencida, como aviso; el resto, un aviso
 * con el texto. Nunca se muestra el código técnico (DEC-PAN-122); los parámetros del error (`{numero}`) completan su texto. La interfaz no inventa mensajes: busca la clave que trae el error.
 */
export function ErrorDeRespuesta({ error, diccionario = {}, accion }: PropsDeErrorDeRespuesta) {
  const mensaje = texto(diccionario, error.clave, error.parametros);
  if (error.presentacion === "INESPERADO") {
    return (
      <ErrorConReferencia
        texto={mensaje}
        textoDeReferencia={
          error.referencia === undefined
            ? ""
            : texto(diccionario, "error.referencia", { referencia: error.referencia })
        }
        accion={accion}
      />
    );
  }
  if (error.presentacion === "POR_QUE_NO_PUEDO") {
    return <PorQueNoPuedo texto={mensaje} accion={accion} />;
  }
  const destino = DONDE_SE_CORRIGE[error.clave];
  return (
    <Aviso
      tono={error.presentacion === "SESION" ? "aviso" : "peligro"}
      accion={
        accion ??
        (destino === undefined ? undefined : (
          <EnlaceDeAccion href={destino.href} variante="secundaria">
            {texto(diccionario, destino.rotulo)}
          </EnlaceDeAccion>
        ))
      }
    >
      <Texto>{mensaje}</Texto>
    </Aviso>
  );
}

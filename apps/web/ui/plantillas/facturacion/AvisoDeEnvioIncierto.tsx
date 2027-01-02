import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Texto } from "../../primitivas/Texto";

/** El envío de la factura quedó sin respuesta: se está verificando y se puede reintentar (el mismo intento, no duplica). */
export function AvisoDeEnvioIncierto({
  enCurso,
  alReintentar,
  inesperado,
  diccionario,
}: Readonly<{
  enCurso: boolean;
  alReintentar: () => void;
  inesperado: ErrorPublico | null;
  diccionario: DiccionarioResuelto;
}>) {
  return (
    <Aviso
      tono="aviso"
      accion={
        enCurso ? undefined : (
          <Boton ancho="completo" variante="secundaria" alTocar={alReintentar}>
            {texto(diccionario, "estado.reintentar")}
          </Boton>
        )
      }
    >
      <Texto>{texto(diccionario, "conexion.verificando")}</Texto>
      {inesperado === null ? null : <Texto>{texto(diccionario, inesperado.clave)}</Texto>}
      {inesperado?.referencia === undefined ? null : (
        <Texto>
          {texto(diccionario, "error.referencia", { referencia: inesperado.referencia })}
        </Texto>
      )}
    </Aviso>
  );
}

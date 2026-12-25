import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Texto } from "../../primitivas/Texto";

/** `href` si la persona puede cobrar a cuenta; si no, qué permiso pedir (`null`: no se pudieron leer sus permisos y no se afirma nada). */
export type SalidaDeLaVentaConPagos =
  Readonly<{ href: string }> | Readonly<{ motivo: string | null }>;

/** El aviso de una venta a cuenta que ya tiene pagos (DEC-VEN-142), con su salida: el mismo al abrir la hoja y al rechazarse el cobro. */
export function AvisoDeVentaConPagos({
  error,
  salida,
  texto,
}: Readonly<{ error: ErrorPublico; salida: SalidaDeLaVentaConPagos; texto: string }>) {
  return (
    <ErrorDeRespuesta
      error={error}
      accion={
        "href" in salida ? (
          <EnlaceDeAccion href={salida.href} variante="secundaria">
            {texto}
          </EnlaceDeAccion>
        ) : salida.motivo === null ? undefined : (
          <Texto>{salida.motivo}</Texto>
        )
      }
    />
  );
}

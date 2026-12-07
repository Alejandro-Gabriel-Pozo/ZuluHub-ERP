import {
  CODIGOS_PUBLICOS,
  type ErrorPublico,
} from "../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../src/capacidades/vocabulario/vocabulario";

/**
 * Lo que sale de una descarga (Excel o PDF) que no se pudo hacer: el TEXTO del motivo, el mismo del catálogo que ve la pantalla, con el estado HTTP de su código, como texto plano
 * (DEC-PAN-122: una descarga que falla no muestra un JSON ni un código técnico a la persona). Un fallo inesperado agrega su referencia `PD-…`. Sin detalle y sin lo que el cliente escribió:
 * el texto sale del catálogo por la clave del error. Nunca se cachea. Una regla, un lugar: las cinco descargas lo usan.
 * Previene: que una descarga rechazada muestre `{"codigo":"COMPRAS_ACCION_NO_PERMITIDA"}` en el navegador. Chequeo: `test/web/*-descarga.test.ts`.
 */
export function respuestaDeErrorDeDescarga(error: ErrorPublico): Response {
  const mensaje = texto({}, error.clave, error.parametros);
  const cuerpo =
    error.referencia === undefined
      ? mensaje
      : `${mensaje}\n${texto({}, "error.referencia", { referencia: error.referencia })}`;
  return new Response(cuerpo, {
    status: CODIGOS_PUBLICOS[error.codigo].estadoHttp,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

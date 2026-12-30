import { errorDeCodigo, type ErrorPublico } from "../capacidades/experiencia/respuesta";
import { traducirErrorFiscal } from "./errores-fiscales";

/**
 * Lo que se le dice a quien pidió intentar el envío ahora, a partir de la causa que el trabajo dejó guardada. Solo las causas con texto propio ya aprobado (las mismas de «Emitir»); otra, `null` (no se afirma nada).
 */
export function errorDelIntento(causa: string | null): ErrorPublico | null {
  if (causa === null) return null;
  // El pedido no salió: ARCA no está disponible.
  if (causa.startsWith("NO_ENVIADO")) return errorDeCodigo("FISCAL_ARCA_NO_DISPONIBLE");
  const codigo = /^emisión: ([A-Z_]+)$/.exec(causa)?.[1];
  if (codigo === undefined) return null;
  const traducido = traducirErrorFiscal({ codigo }) as Readonly<{ codigo: string }>;
  return traducido.codigo === codigo
    ? null
    : errorDeCodigo(traducido.codigo as Parameters<typeof errorDeCodigo>[0]);
}

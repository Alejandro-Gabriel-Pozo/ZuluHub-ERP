import {
  centavosDeUnImporte,
  importeATextoDeCentavos,
} from "../../../../../src/primitivas/comprobante-fiscal/desglose";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";

/** Lo que el campo «Cliente» y la pregunta de los tickets necesitan del servidor (0242). Puro: sin React ni servidor. */
export type ClienteParaElegir = Readonly<{ id: string; nombre: string; documento: string | null }>;
export type TicketParaElegir = Readonly<{
  id: string;
  numero: number;
  fecha: string;
  importe: string;
}>;
export type ResultadoDeClientes = Readonly<{
  error: ErrorPublico | null;
  clientes: readonly ClienteParaElegir[];
}>;
export type ResultadoDeTickets = Readonly<{
  error: ErrorPublico | null;
  tickets: readonly TicketParaElegir[];
}>;

/**
 * Lo que se sumaría a la cuenta: el total de la factura menos los tickets elegidos, en centavos (sin coma flotante). `null` si el total todavía no se puede leer o los tickets lo superan. Es solo
 * lo que se muestra: el servidor lo calcula de nuevo.
 */
export function loQueSeSuma(total: string, elegidos: readonly TicketParaElegir[]): string | null {
  let resto = centavosDeUnImporte(total);
  if (resto === null) return null;
  for (const t of elegidos) {
    const centavos = centavosDeUnImporte(t.importe);
    if (centavos === null) return null;
    resto -= centavos;
  }
  return resto < 0n ? null : importeATextoDeCentavos(resto);
}

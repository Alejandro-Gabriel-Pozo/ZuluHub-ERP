import {
  importeATexto,
  importeCero,
  restar,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * EL TOPE DE LO QUE SE DEVUELVE DE UN TICKET (dueño, 28/12/2026: «La misma plata no vuelve al cliente dos veces, y el cliente nunca se queda sin lo suyo»). Una sola cuenta, con lo que dicen los movimientos en la
 * misma transacción (nunca un número guardado):
 * - `tope = cobrado − ya devuelto − ya puesto a favor del cliente`, también para quien tiene el permiso de devolver sin nota.
 * - `pendiente por nota = notas autorizadas − ya devuelto − ya puesto a favor`, entre cero y el tope. Lo que entra ahí usa la nota y no se marca «sin nota».
 * Con una nota pendiente, lo que la supera se RECHAZA cerrado (también con el permiso) hasta que el dueño decida cómo se registra esa parte. Sin nota pendiente, un ticket facturado solo devuelve con el permiso.
 * Chequeo: `tope-de-devolucion.test.ts`.
 */
export type DatosDelTope = Readonly<{
  cobrado: Importe;
  /** Devoluciones vigentes (las anuladas no cuentan), con y sin nota. */
  devuelto: Importe;
  /** Lo que las notas de crédito ya asignaron a la cuenta del cliente, aunque ya lo haya usado. */
  puestoAFavor: Importe;
  facturado: boolean;
  /** Las notas de crédito AUTORIZADAS (las rechazadas o sin respuesta de ARCA no cuentan). */
  acreditadoFirme: Importe;
  estaDevolucion: Importe;
  /** El pedido usa el permiso de devolver sin nota de crédito. */
  sinNota: boolean;
}>;

export type ErrorDelTope =
  | "DEVOLUCION_REQUIERE_NOTA_DE_CREDITO"
  /** Los importes viajan como texto decimal (ADR-006) para el texto que ve quien atiende. */
  | Readonly<{
      error: "DEVOLUCION_SUPERA_EL_TOPE";
      parametros: Readonly<{ importe: string; cobrado: string; devuelto: string; afavor: string }>;
    }>;

// Stryker disable next-line EqualityOperator: con los dos valores iguales (o en cero) da lo mismo cuál se elige (valen igual).
const menor = (a: Importe, b: Importe): Importe => (restar(a, b).unidades < 0n ? a : b);
// Stryker disable next-line EqualityOperator: con los dos valores iguales (o en cero) da lo mismo cuál se elige (valen igual).
const sinNegativo = (a: Importe): Importe => (a.unidades < 0n ? importeCero(a.moneda) : a);

export function decidirContraElTope(
  d: DatosDelTope,
): Resultado<Readonly<{ usaLaExcepcion: boolean }>, ErrorDelTope> {
  const yaVolvio = sumar(d.devuelto, d.puestoAFavor);
  const tope = sinNegativo(restar(d.cobrado, yaVolvio));
  const pendiente = d.facturado
    ? menor(tope, sinNegativo(restar(d.acreditadoFirme, yaVolvio)))
    : importeCero(tope.moneda);
  const supera = (limite: Importe) => restar(d.estaDevolucion, limite).unidades > 0n;
  const rechazo = (hasta: Importe) =>
    err({
      error: "DEVOLUCION_SUPERA_EL_TOPE" as const,
      parametros: {
        importe: importeATexto(hasta),
        cobrado: importeATexto(d.cobrado),
        devuelto: importeATexto(d.devuelto),
        afavor: importeATexto(d.puestoAFavor),
      },
    });

  if (supera(tope)) return rechazo(pendiente.unidades > 0n ? pendiente : tope);
  if (!d.facturado || !supera(pendiente)) return ok({ usaLaExcepcion: false });
  if (pendiente.unidades > 0n) return rechazo(pendiente);
  return d.sinNota ? ok({ usaLaExcepcion: true }) : err("DEVOLUCION_REQUIERE_NOTA_DE_CREDITO");
}

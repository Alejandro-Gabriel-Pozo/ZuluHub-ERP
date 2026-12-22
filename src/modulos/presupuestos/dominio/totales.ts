import {
  calcularRenglones,
  modoDePrecioAdmitido,
  validarRenglones,
  type ErrorDeComprobanteNuevo,
  type ModoDePrecio,
  type RenglonAFacturar,
} from "../../fiscal/publico";
import type { Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * El total de un presupuesto y el importe de cada renglón, con la MISMA cuenta que después usa la factura (`calcularRenglones` de fiscal: mismo redondeo, una sola vez sobre la suma, prorrateo
 * entre renglones). Previene que lo presupuestado y lo facturado con los mismos datos difieran en un centavo por tener dos cuentas. Puro: sin base, reloj ni azar.
 *
 * Un presupuesto no tiene letra (la letra depende de quién emite y a quién se factura): los renglones llevan alícuota todos o ninguno. Sin ninguna alícuota se calcula como una letra C (solo precios
 * finales); con alícuotas, como A o B. Los límites (cantidad de renglones, largo de la descripción, forma de unidad y código) son los de fiscal.
 */

export type RenglonCotizado = RenglonAFacturar & Readonly<{ importe: Importe }>;

export type Cotizacion = Readonly<{ total: Importe; renglones: readonly RenglonCotizado[] }>;

export type ErrorAlCotizar =
  | ErrorDeComprobanteNuevo
  | Readonly<{ codigo: "MODO_DE_PRECIO_INVALIDO_PARA_C" }>
  | Readonly<{ codigo: "TOTAL_FUERA_DE_RANGO" }>;

export function cotizar(
  renglones: readonly RenglonAFacturar[],
  modoDePrecio: ModoDePrecio,
): Resultado<Cotizacion, ErrorAlCotizar> {
  // Stryker disable next-line StringLiteral: mutante equivalente: para validar y calcular, cualquier letra que no sea «C» se comporta igual
  const letra = renglones.every((r) => r.alicuota === null) ? "C" : "B";
  const validos = validarRenglones(renglones, letra);
  if (!validos.ok) return validos;
  if (!modoDePrecioAdmitido(letra, modoDePrecio)) {
    return err({ codigo: "MODO_DE_PRECIO_INVALIDO_PARA_C" });
  }
  const calculo = calcularRenglones(ARS, validos.valor, modoDePrecio, POLITICA_VIGENTE);
  if (!calculo.ok) return err({ codigo: "TOTAL_FUERA_DE_RANGO" });
  return ok({
    total: calculo.valor.total,
    renglones: validos.valor.map((r, posicion) => ({
      ...r,
      // `calcularRenglones` devuelve un importe por renglón, en el mismo orden.
      importe: calculo.valor.renglones[posicion] as Importe,
    })),
  });
}

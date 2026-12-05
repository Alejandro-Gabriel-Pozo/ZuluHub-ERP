import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../../test/propiedades/configuracion";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { decidirEgresoDeEfectivo } from "./movimiento";
import { TOPE_DE_IMPORTE_EN_CENTAVOS } from "./importes";

/** Texto decimal canónico de unos centavos, escrito a mano (el oráculo no usa la primitiva). */
function textoDe(centavos: bigint): string {
  const negativo = centavos < 0n;
  const absoluto = (negativo ? -centavos : centavos).toString().padStart(3, "0");
  return `${negativo ? "-" : ""}${absoluto.slice(0, -2)}.${absoluto.slice(-2)}`;
}
const importe = (centavos: bigint) => importeDesdeTexto(ARS, textoDe(centavos));

/**
 * El piso de cero de la caja (DEC-CAJ-100/104): `decidirEgresoDeEfectivo` bloquea SI Y SOLO SI el esperado más el egreso (con signo) queda por debajo de cero. El oráculo es la
 * aritmética de enteros en centavos, escrita aparte. Previene: un `<=` por un `<` (bloquear dejar la caja justo en cero) o al revés (dejarla en −1 centavo).
 */
describe("decidirEgresoDeEfectivo: bloquea si y solo si el esperado más el egreso es menor que cero", () => {
  const esperado = fc.bigInt({
    min: -TOPE_DE_IMPORTE_EN_CENTAVOS,
    max: TOPE_DE_IMPORTE_EN_CENTAVOS,
  });
  const egreso = fc.bigInt({ min: 1n, max: TOPE_DE_IMPORTE_EN_CENTAVOS });

  it("propiedad: el resultado coincide con el oráculo de enteros", () => {
    fc.assert(
      fc.property(esperado, egreso, (e, g) => {
        const r = decidirEgresoDeEfectivo(importe(e), importe(-g));
        expect(r.ok).toBe(e - g >= 0n);
        if (!r.ok) expect(r.error).toBe("CAJA_SIN_EFECTIVO_SUFICIENTE");
      }),
    );
  });

  it("propiedad: con el esperado exactamente igual al egreso (queda en cero) NO bloquea", () => {
    fc.assert(
      fc.property(egreso, (g) => {
        expect(decidirEgresoDeEfectivo(importe(g), importe(-g)).ok).toBe(true);
      }),
    );
  });

  it("propiedad: un centavo más que el esperado bloquea", () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: TOPE_DE_IMPORTE_EN_CENTAVOS - 1n }), (e) => {
        const r = decidirEgresoDeEfectivo(importe(e), importe(-(e + 1n)));
        expect(r).toEqual({ ok: false, error: "CAJA_SIN_EFECTIVO_SUFICIENTE" });
      }),
    );
  });

  it("casos de borde del dueño: fondo 10.000 con 30.000 bloquea; con 10.000 pasa", () => {
    expect(decidirEgresoDeEfectivo(importe(1_000_000n), importe(-3_000_000n)).ok).toBe(false);
    expect(decidirEgresoDeEfectivo(importe(1_000_000n), importe(-1_000_000n)).ok).toBe(true);
  });
});

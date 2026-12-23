import { describe, expect, it } from "vitest";
import { entradaDeRegistrarDiferencia } from "./entradas-de-cierre";

/** La frontera de «Registrar diferencia»: el signo y la moneda los pone el servidor. Previene: un faltante anotado como sobrante y un importe con signo propio del navegador. */
const ID = "5e1f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const pedido = {
  claveDeIdempotencia: "11111111-1111-4111-8111-111111111111",
  fechaDeNegocio: "2026-11-09",
  sesionId: ID,
  medioDePagoId: ID,
  cuentaDeCobroId: null,
  sentido: "FALTANTE",
  importe: "200.50",
  motivo: "Faltó en el recuento",
};

describe("entrada de registrar la diferencia de un día cerrado", () => {
  it("el faltante va en negativo y el sobrante en positivo, en pesos; no toma la empresa ni la sucursal", () => {
    const r = entradaDeRegistrarDiferencia({ ...pedido, empresaId: ID, sucursalId: ID });
    expect(r.ok && r.valor).toEqual({
      claveDeIdempotencia: pedido.claveDeIdempotencia,
      sesionCorregidaId: ID,
      jornadaCorregida: "2026-11-09",
      medioDePagoId: ID,
      cuentaDeCobroId: null,
      importe: { moneda: "ARS", monto: "-200.50" },
      motivo: "Faltó en el recuento",
    });
    const sobra = entradaDeRegistrarDiferencia({ ...pedido, sentido: "SOBRANTE" });
    expect(sobra.ok && sobra.valor.importe.monto).toBe("200.50");
  });

  it("con signo, como número, sin sentido conocido, sin fecha o sin sesión no entra", () => {
    for (const malo of [
      { importe: "-1.00" },
      { importe: "+1" },
      { importe: 200 },
      { importe: "1,5" },
      { sentido: "OTRO" },
      { fechaDeNegocio: "9/11/2026" },
      { sesionId: "x" },
    ]) {
      expect(entradaDeRegistrarDiferencia({ ...pedido, ...malo }).ok).toBe(false);
    }
  });
});

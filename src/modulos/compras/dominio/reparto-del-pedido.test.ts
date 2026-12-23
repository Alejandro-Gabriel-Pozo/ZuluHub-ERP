import fc from "fast-check";
import { describe, expect, it } from "vitest";
import "../../../../test/propiedades/configuracion";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { REGLA_ANTERIOR, REGLA_VIGENTE } from "./reparto-del-gasto";
import { repartoDelPedido, type FacturaDelPedido } from "./reparto-del-pedido";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const F1 = "10000000-0000-4000-8000-000000000001";
const F2 = "10000000-0000-4000-8000-000000000002";
const importe = (texto: string) => importeDesdeTexto(ARS, texto);
const factura = (
  comprobanteId: string,
  pedido: string,
  imputaciones: FacturaDelPedido["imputaciones"],
  regla: FacturaDelPedido["regla"] = REGLA_ANTERIOR,
): FacturaDelPedido => ({ comprobanteId, pedido: importe(pedido), imputaciones, regla });
const resumen = (r: ReturnType<typeof repartoDelPedido>) =>
  r.ok ? r.valor.map((p) => [p.sucursalId, importeATexto(p.total)]) : r.error;

describe("lo que le toca a cada sucursal de un pedido de pago", () => {
  it("una factura repartida 50/30/20: cada sucursal su parte y la suma es el pedido", () => {
    const r = repartoDelPedido([
      factura(F1, "1000.00", [
        { sucursalId: C, porcentaje: "20" },
        { sucursalId: A, porcentaje: "50" },
        { sucursalId: B, porcentaje: "30" },
      ]),
    ]);
    expect(resumen(r)).toEqual([
      [A, "500.00"],
      [B, "300.00"],
      [C, "200.00"],
    ]);
  });

  it("el sobrante del redondeo va a la primera del orden fijo (DEC-COM-176): 100,01 en 33,33/33,33/33,34", () => {
    const r = repartoDelPedido([
      factura(F1, "100.01", [
        { sucursalId: A, porcentaje: "33.33" },
        { sucursalId: B, porcentaje: "33.33" },
        { sucursalId: C, porcentaje: "33.34" },
      ]),
    ]);
    expect(resumen(r)).toEqual([
      [A, "33.34"],
      [B, "33.33"],
      [C, "33.34"],
    ]);
  });

  it("con la regla nueva (DEC-COM-218) el centavo va al mayor resto, y cada factura usa la suya", () => {
    const tres = [
      { sucursalId: A, porcentaje: "33.33" },
      { sucursalId: B, porcentaje: "33.33" },
      { sucursalId: C, porcentaje: "33.34" },
    ];
    expect(resumen(repartoDelPedido([factura(F1, "100.01", tres, REGLA_VIGENTE)]))).toEqual([
      [A, "33.33"],
      [B, "33.33"],
      [C, "33.35"],
    ]);
    expect(
      resumen(
        repartoDelPedido([factura(F1, "100.01", tres, REGLA_VIGENTE), factura(F2, "100.01", tres)]),
      ),
    ).toEqual([
      [A, "66.67"],
      [B, "66.66"],
      [C, "66.69"],
    ]);
  });

  it("varias facturas: se reparte cada una con su reparto y se suma por sucursal; «sin sucursal» va al final", () => {
    const r = repartoDelPedido([
      factura(F1, "300.00", [{ sucursalId: null, porcentaje: "100" }]),
      factura(F2, "100.00", [
        { sucursalId: B, porcentaje: "60" },
        { sucursalId: A, porcentaje: "40" },
      ]),
    ]);
    expect(resumen(r)).toEqual([
      [A, "40.00"],
      [B, "60.00"],
      [null, "300.00"],
    ]);
  });

  it("el orden de las partes no depende del de las facturas: sucursales ascendentes y «sin sucursal» al final, entren como entren", () => {
    const sola = (id: string | null) => [{ sucursalId: id, porcentaje: "100" }];
    const entradas = [
      [B, null, A],
      [null, B, A],
      [A, B, null],
      [null, A, B],
      [B, A, null],
      [A, null, B],
    ];
    for (const orden of entradas) {
      const r = repartoDelPedido(
        orden.map((s, i) => factura(`10000000-0000-4000-8000-00000000020${i}`, "1.00", sola(s))),
      );
      expect(resumen(r), String(orden)).toEqual([
        [A, "1.00"],
        [B, "1.00"],
        [null, "1.00"],
      ]);
    }
  });

  it("cada factura redondea por separado: 0,01 en dos sucursales a 50/50 queda entero en la primera", () => {
    const r = repartoDelPedido([
      factura(F1, "0.01", [
        { sucursalId: B, porcentaje: "50" },
        { sucursalId: A, porcentaje: "50" },
      ]),
      factura(F2, "0.01", [
        { sucursalId: A, porcentaje: "50" },
        { sucursalId: B, porcentaje: "50" },
      ]),
    ]);
    expect(resumen(r)).toEqual([
      [A, "0.02"],
      [B, "0.00"],
    ]);
  });

  it("sin facturas, con una factura repetida, con importe cero o con un reparto inválido se rechaza", () => {
    const ok100 = [{ sucursalId: A, porcentaje: "100" }];
    expect(resumen(repartoDelPedido([]))).toBe("PEDIDO_INVALIDO");
    expect(
      resumen(repartoDelPedido([factura(F1, "10.00", ok100), factura(F1, "5.00", ok100)])),
    ).toBe("PEDIDO_INVALIDO");
    expect(resumen(repartoDelPedido([factura(F1, "0.00", ok100)]))).toBe("PEDIDO_INVALIDO");
    expect(
      resumen(repartoDelPedido([factura(F1, "10.00", ok100), factura(F2, "0.00", ok100)])),
    ).toBe("PEDIDO_INVALIDO");
    expect(
      resumen(repartoDelPedido([factura(F1, "10.00", [{ sucursalId: A, porcentaje: "99" }])])),
    ).toBe("IMPUTACION_INVALIDA");
    expect(resumen(repartoDelPedido([factura(F1, "10.00", [])]))).toBe("IMPUTACION_INVALIDA");
  });

  it("propiedad: la suma de las partes es siempre el total pedido, al centavo", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 10_000_000 }), { minLength: 1, maxLength: 5 }),
        fc.integer({ min: 1, max: 9999 }),
        (centavos, cortePorCien) => {
          const facturas = centavos.map((c, i) =>
            factura(
              `10000000-0000-4000-8000-00000000010${i}`,
              `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`,
              [
                {
                  sucursalId: A,
                  porcentaje: `${Math.floor(cortePorCien / 100)}.${String(cortePorCien % 100).padStart(2, "0")}`,
                },
                {
                  sucursalId: B,
                  porcentaje: `${Math.floor((10000 - cortePorCien) / 100)}.${String((10000 - cortePorCien) % 100).padStart(2, "0")}`,
                },
              ],
            ),
          );
          const r = repartoDelPedido(facturas);
          expect(r.ok).toBe(true);
          if (!r.ok) return;
          const suma = r.valor.reduce((a, p) => a + p.total.unidades, 0n);
          expect(suma).toBe(centavos.reduce((a, c) => a + BigInt(c), 0n));
        },
      ),
    );
  });
});

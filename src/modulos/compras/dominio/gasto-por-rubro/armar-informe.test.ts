import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto, sumar } from "../../../../primitivas/dinero/importe";
import { ARS } from "../../../../primitivas/dinero/moneda";
import { armarElInforme, type EntradaDelInforme } from "./armar-informe";
import type { GastoParaElInforme, SalidaParaElInforme } from "./datos";

const S1 = "00000000-0000-4000-8000-000000000001";
const S2 = "00000000-0000-4000-8000-000000000002";
const S3 = "00000000-0000-4000-8000-000000000003";
const R1 = "10000000-0000-4000-8000-000000000001";
const R2 = "10000000-0000-4000-8000-000000000002";
const rubros = new Map([
  [R1, "Limpieza"],
  [R2, "Alquileres"],
]);

const gasto = (parcial: Partial<GastoParaElInforme> = {}): GastoParaElInforme => ({
  id: "g1",
  mes: "2026-11",
  ivaNoComputable: "0.00",
  renglones: [{ rubroId: R1, alicuota: "21", neto: "100.01", iva: "21.00" }],
  imputaciones: [{ sucursalId: S1, porcentaje: "100" }],
  ...parcial,
});
const salida = (parcial: Partial<SalidaParaElInforme> = {}): SalidaParaElInforme => ({
  id: "s1",
  rubroId: R1,
  sucursalId: S1,
  importe: "50.00",
  mes: "2026-11",
  gastoDeLaMarca: null,
  ...parcial,
});
const armar = (parcial: Partial<EntradaDelInforme> = {}) =>
  armarElInforme({
    desde: "2026-11-01",
    hasta: "2026-11-30",
    mesDesde: "2026-11",
    mesHasta: "2026-11",
    alcance: "TODAS",
    gastos: [],
    salidas: [],
    rubros,
    ...parcial,
  });
const totalDe = (filas: readonly { total: string }[]) =>
  filas.reduce((s, f) => sumar(s, importeDesdeTexto(ARS, f.total)), importeDesdeTexto(ARS, "0"));

describe("gasto: lo que cuenta es el neto más el IVA no computable", () => {
  it("una factura A con IVA computable cuenta solo el neto", () => {
    const i = armar({ gastos: [gasto()] });
    expect(i.filas).toEqual([
      {
        rubroId: R1,
        rubro: "Limpieza",
        sucursalId: S1,
        mes: "2026-11",
        compras: "100.01",
        caja: "0.00",
        total: "100.01",
      },
    ]);
  });

  it("una factura C (sin discriminar) cuenta todo: su neto ya es el total", () => {
    const i = armar({
      gastos: [
        gasto({ renglones: [{ rubroId: R1, alicuota: null, neto: "121.00", iva: "0.00" }] }),
      ],
    });
    expect(i.totales).toEqual({ compras: "121.00", caja: "0.00", total: "121.00" });
  });

  it("un IVA que no se puede tomar como crédito es costo: se suma al neto", () => {
    const i = armar({ gastos: [gasto({ ivaNoComputable: "21.00" })] });
    expect(i.totales.compras).toBe("121.01");
  });

  it("no gravado y exento cuentan enteros", () => {
    const i = armar({
      gastos: [
        gasto({
          renglones: [
            { rubroId: R1, alicuota: "NO_GRAVADO", neto: "10.00", iva: "0.00" },
            { rubroId: R1, alicuota: "EXENTO", neto: "5.00", iva: "0.00" },
          ],
        }),
      ],
    });
    expect(i.totales.compras).toBe("15.00");
  });
});

describe("gasto: el reparto por sucursal es el del cargo (sobrante al primero, por concepto)", () => {
  it("neto $ 100,01 con 33,33 / 33,33 / 33,34 → 33,34 / 33,33 / 33,34", () => {
    const i = armar({
      gastos: [
        gasto({
          imputaciones: [
            { sucursalId: S1, porcentaje: "33.33" },
            { sucursalId: S2, porcentaje: "33.33" },
            { sucursalId: S3, porcentaje: "33.34" },
          ],
        }),
      ],
    });
    expect(i.filas.map((f) => [f.sucursalId, f.compras])).toEqual([
      [S1, "33.34"],
      [S2, "33.33"],
      [S3, "33.34"],
    ]);
    expect(i.totales.compras).toBe("100.01");
  });

  it("el IVA no computable se reparte como un concepto más, con su propio sobrante", () => {
    const i = armar({
      gastos: [
        gasto({
          ivaNoComputable: "21.00",
          imputaciones: [
            { sucursalId: S1, porcentaje: "33.33" },
            { sucursalId: S2, porcentaje: "33.33" },
            { sucursalId: S3, porcentaje: "33.34" },
          ],
        }),
      ],
    });
    // neto 33,34 / 33,33 / 33,34 + IVA 7,01 / 6,99 / 7,00 (el ejemplo del reparto del cargo)
    expect(i.filas.map((f) => f.compras)).toEqual(["40.35", "40.32", "40.34"]);
    expect(i.totales.compras).toBe("121.01");
  });

  it("«sin sucursal» es una fila explícita, al final", () => {
    const i = armar({
      gastos: [
        gasto({
          imputaciones: [
            { sucursalId: null, porcentaje: "40" },
            { sucursalId: S1, porcentaje: "60" },
          ],
        }),
      ],
    });
    expect(i.filas.map((f) => [f.sucursalId, f.compras])).toEqual([
      [S1, "60.01"],
      [null, "40.00"],
    ]);
  });

  it("con dos rubros en el mismo gasto cada sucursal carga exacto lo que repartió el cargo y el total cierra", () => {
    const g = gasto({
      renglones: [
        { rubroId: R1, alicuota: "21", neto: "100.01", iva: "21.00" },
        { rubroId: R2, alicuota: "21", neto: "50.01", iva: "10.50" },
      ],
      ivaNoComputable: "31.50",
      imputaciones: [
        { sucursalId: S1, porcentaje: "33.33" },
        { sucursalId: S2, porcentaje: "66.67" },
      ],
    });
    const i = armar({ gastos: [g] });
    const porSucursal = (s: string) =>
      totalDe(i.filas.filter((f) => f.sucursalId === s).map((f) => ({ total: f.compras })));
    // Lo mismo que el cargo: neto 150,02 (33,33 % → 50,00 con el sobrante al primero) e IVA no computable 31,50 (33,33 % → 10,50), repartidos por separado.
    expect(importeATexto(porSucursal(S1))).toBe("60.51");
    expect(importeATexto(porSucursal(S2))).toBe("121.01");
    expect(i.totales.compras).toBe("181.52");
  });
});

describe("salidas de Caja", () => {
  it("suman por rubro, sucursal y mes; sin rubro es una fila explícita", () => {
    const i = armar({ salidas: [salida(), salida({ id: "s2", rubroId: null, importe: "7.00" })] });
    expect(i.filas.map((f) => [f.rubro, f.caja])).toEqual([
      ["Limpieza", "50.00"],
      [null, "7.00"],
    ]);
  });

  it("una salida con marca vigente de un gasto vivo NO suma y va a «salidas con factura»; en exactamente uno", () => {
    const marcada = salida({ id: "s2", gastoDeLaMarca: "g9", importe: "20.00" });
    const i = armar({ salidas: [salida(), marcada] });
    expect(i.totales.caja).toBe("50.00");
    expect(i.salidasConFactura).toEqual([
      {
        salidaId: "s2",
        rubroId: R1,
        rubro: "Limpieza",
        sucursalId: S1,
        mes: "2026-11",
        importe: "20.00",
        gastoId: "g9",
      },
    ]);
  });

  it("dos columnas y un total: compras + caja", () => {
    const i = armar({ gastos: [gasto()], salidas: [salida()] });
    expect(i.filas).toEqual([
      {
        rubroId: R1,
        rubro: "Limpieza",
        sucursalId: S1,
        mes: "2026-11",
        compras: "100.01",
        caja: "50.00",
        total: "150.01",
      },
    ]);
    expect(i.totales).toEqual({ compras: "100.01", caja: "50.00", total: "150.01" });
  });
});

describe("mes y alcance", () => {
  it("lo que cae fuera de los meses pedidos no entra", () => {
    const i = armar({
      gastos: [gasto({ mes: "2026-12" })],
      salidas: [salida({ mes: "2026-10" })],
    });
    expect(i.filas).toEqual([]);
  });

  it("con alcance acotado cada uno ve su parte; «sin sucursal» solo con TODAS", () => {
    const g = gasto({
      imputaciones: [
        { sucursalId: S1, porcentaje: "60" },
        { sucursalId: S2, porcentaje: "30" },
        { sucursalId: null, porcentaje: "10" },
      ],
    });
    const i = armar({
      gastos: [g],
      salidas: [salida({ sucursalId: S2, gastoDeLaMarca: "g9" })],
      alcance: [S1],
    });
    expect(i.filas.map((f) => [f.sucursalId, f.compras])).toEqual([[S1, "60.01"]]);
    expect(i.salidasConFactura).toEqual([]);
    expect(armar({ gastos: [g], alcance: [] }).filas).toEqual([]);
  });
});

describe("datos rotos: se cierra, no se supone", () => {
  it("una imputación que no suma 100 no se reparte", () => {
    expect(() =>
      armar({ gastos: [gasto({ imputaciones: [{ sucursalId: S1, porcentaje: "50" }] })] }),
    ).toThrow(RangeError);
  });
  it("IVA no computable sin ningún renglón con IVA", () => {
    expect(() =>
      armar({
        gastos: [
          gasto({
            ivaNoComputable: "5.00",
            renglones: [{ rubroId: R1, alicuota: null, neto: "10.00", iva: "0.00" }],
          }),
        ],
      }),
    ).toThrow(RangeError);
  });
});

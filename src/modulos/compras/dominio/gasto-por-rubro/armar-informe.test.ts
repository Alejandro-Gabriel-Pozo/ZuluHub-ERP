import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto, sumar } from "../../../../primitivas/dinero/importe";
import { ARS } from "../../../../primitivas/dinero/moneda";
import { REGLA_ANTERIOR, REGLA_VIGENTE } from "../reparto-del-gasto";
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
  regla: REGLA_ANTERIOR,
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

describe("cada concepto se reparte POR SEPARADO (el sobrante va al primero de cada uno)", () => {
  const dosSucursales = [
    { sucursalId: S1, porcentaje: "50" },
    { sucursalId: S2, porcentaje: "50" },
  ];
  /** Dos renglones de $ 0,01: juntos darían 0,01 / 0,01; por separado, el sobrante de cada uno va a la primera (0,02 / 0,00). */
  const unCentavoCada = (a: string | null, b: string | null) =>
    armar({
      gastos: [
        gasto({
          renglones: [
            { rubroId: R1, alicuota: a, neto: "0.01", iva: "0.00" },
            { rubroId: R1, alicuota: b, neto: "0.01", iva: "0.00" },
          ],
          imputaciones: dosSucursales,
        }),
      ],
    });

  it.each([
    ["una alícuota y el no gravado", "21", "NO_GRAVADO"],
    ["una alícuota y el exento", "21", "EXENTO"],
    ["el no gravado y el exento", "NO_GRAVADO", "EXENTO"],
    ["dos alícuotas distintas", "21", "10.5"],
    ["lo que no discrimina y una alícuota", null, "21"],
    ["lo que no discrimina y el no gravado", null, "NO_GRAVADO"],
    ["lo que no discrimina y el exento", null, "EXENTO"],
  ])("%s son conceptos distintos", (_nombre, a, b) => {
    const i = unCentavoCada(a, b);
    expect(i.filas.map((f) => [f.sucursalId, f.compras])).toEqual([[S1, "0.02"]]);
  });

  it("dos renglones de la MISMA alícuota son un solo concepto (el redondeo se hace una vez)", () => {
    const i = unCentavoCada("21", "21");
    expect(i.filas.map((f) => [f.sucursalId, f.compras])).toEqual([
      [S1, "0.01"],
      [S2, "0.01"],
    ]);
  });

  it("dos renglones sin discriminar (B o C) también se redondean juntos", () => {
    const i = unCentavoCada(null, null);
    expect(i.filas.map((f) => f.compras)).toEqual(["0.01", "0.01"]);
  });

  it("el IVA no computable es un concepto aparte del neto", () => {
    const i = armar({
      gastos: [
        gasto({
          renglones: [{ rubroId: R1, alicuota: "21", neto: "0.01", iva: "0.01" }],
          ivaNoComputable: "0.01",
          imputaciones: dosSucursales,
        }),
      ],
    });
    // Neto 0,01 → 0,01 a la primera; IVA 0,01 → 0,01 a la primera: 0,02 / 0,00.
    expect(i.filas.map((f) => [f.sucursalId, f.compras])).toEqual([[S1, "0.02"]]);
  });
});

describe("IVA no computable entre renglones", () => {
  it("se reparte entre los renglones en proporción a su IVA y un renglón sin IVA no recibe nada", () => {
    const i = armar({
      gastos: [
        gasto({
          renglones: [
            { rubroId: R1, alicuota: "21", neto: "100.00", iva: "21.00" },
            { rubroId: R2, alicuota: "EXENTO", neto: "50.00", iva: "0.00" },
          ],
          ivaNoComputable: "21.00",
        }),
      ],
    });
    expect(i.filas.map((f) => [f.rubro, f.compras])).toEqual([
      ["Alquileres", "50.00"],
      ["Limpieza", "121.00"],
    ]);
  });

  it("una parte del IVA no computable (menor que el IVA) se reparte entre los renglones con IVA", () => {
    const i = armar({
      gastos: [
        gasto({
          renglones: [
            { rubroId: R1, alicuota: "21", neto: "100.00", iva: "21.00" },
            { rubroId: R2, alicuota: "21", neto: "100.00", iva: "21.00" },
          ],
          ivaNoComputable: "21.00",
        }),
      ],
    });
    expect(i.filas.map((f) => [f.rubro, f.compras])).toEqual([
      ["Alquileres", "110.50"],
      ["Limpieza", "110.50"],
    ]);
  });
});

describe("datos rotos: el mensaje dice cuál es el gasto y por qué", () => {
  it("una imputación que no suma 100", () => {
    expect(() =>
      armar({
        gastos: [gasto({ id: "g-roto", imputaciones: [{ sucursalId: S1, porcentaje: "50" }] })],
      }),
    ).toThrow("El gasto g-roto no se puede repartir: IMPUTACION_INVALIDA");
  });
  it("IVA no computable sin renglón con IVA", () => {
    expect(() =>
      armar({
        gastos: [
          gasto({
            id: "g-sin-iva",
            ivaNoComputable: "5.00",
            renglones: [{ rubroId: R1, alicuota: null, neto: "10.00", iva: "0.00" }],
          }),
        ],
      }),
    ).toThrow("El gasto g-sin-iva tiene IVA no computable y ningún renglón con IVA");
  });
});

describe("el orden del informe es estable y total", () => {
  const celdasEnDesorden = () => {
    const g = (id: string, mes: string, rubroId: string | null, suc: string | null) =>
      gasto({
        id,
        mes,
        renglones: [{ rubroId, alicuota: "EXENTO", neto: "1.00", iva: "0.00" }],
        imputaciones: [{ sucursalId: suc, porcentaje: "100" }],
      });
    return [
      g("g1", "2026-11", null, null),
      g("g2", "2026-11", R1, S2),
      g("g3", "2026-10", R2, S1),
      g("g4", "2026-11", R2, null),
      g("g5", "2026-11", R1, S1),
      g("g6", "2026-11", R2, S1),
      g("g7", "2026-10", null, S2),
      g("g8", "2026-11", null, S1),
    ];
  };
  const orden = (gastos: readonly GastoParaElInforme[]) =>
    armar({ mesDesde: "2026-10", mesHasta: "2026-11", gastos }).filas.map((f) => [
      f.mes,
      f.rubro,
      f.sucursalId,
    ]);
  const esperado = [
    ["2026-10", "Alquileres", S1],
    ["2026-10", null, S2],
    ["2026-11", "Alquileres", S1],
    ["2026-11", "Alquileres", null],
    ["2026-11", "Limpieza", S1],
    ["2026-11", "Limpieza", S2],
    ["2026-11", null, S1],
    ["2026-11", null, null],
  ];

  it("por mes, después por el nombre del rubro (sin rubro al final), después por sucursal (sin sucursal al final)", () => {
    expect(orden(celdasEnDesorden())).toEqual(esperado);
  });
  it("da lo mismo sin importar cómo vengan los gastos", () => {
    expect(orden([...celdasEnDesorden()].reverse())).toEqual(esperado);
    const tercios = celdasEnDesorden();
    expect(orden([...tercios.slice(3), ...tercios.slice(0, 3)])).toEqual(esperado);
  });
  it("dos rubros con el mismo nombre se desempatan por su id", () => {
    const nombres = new Map([
      [R1, "Igual"],
      [R2, "Igual"],
    ]);
    const g = (id: string, rubroId: string) =>
      gasto({ id, renglones: [{ rubroId, alicuota: "EXENTO", neto: "1.00", iva: "0.00" }] });
    const i = armar({ gastos: [g("a", R2), g("b", R1)], rubros: nombres });
    expect(i.filas.map((f) => f.rubroId)).toEqual([R1, R2]);
  });
  it("las salidas con factura van por mes y, dentro del mes, por id", () => {
    const s = (id: string, mes: string) => salida({ id, mes, gastoDeLaMarca: "g9" });
    const i = armar({
      mesDesde: "2026-10",
      mesHasta: "2026-11",
      salidas: [s("b", "2026-11"), s("c", "2026-10"), s("a", "2026-11")],
    });
    expect(i.salidasConFactura.map((x) => [x.mes, x.salidaId])).toEqual([
      ["2026-10", "c"],
      ["2026-11", "a"],
      ["2026-11", "b"],
    ]);
  });
});

describe("alcance, nombres y rango", () => {
  it("con alcance acotado, «sin sucursal» no se ve aunque la lista tenga sucursales", () => {
    const g = gasto({ imputaciones: [{ sucursalId: null, porcentaje: "100" }] });
    expect(armar({ gastos: [g], alcance: [S1] }).filas).toEqual([]);
    expect(armar({ gastos: [g], alcance: "TODAS" }).filas).toHaveLength(1);
  });
  it("un rubro que no está en los nombres se ve como «Sin rubro» pero conserva su id", () => {
    const i = armar({ gastos: [gasto()], rubros: new Map() });
    expect(i.filas.map((f) => [f.rubroId, f.rubro])).toEqual([[R1, null]]);
  });
  it("una salida sin rubro con factura figura sin nombre; una con rubro, con el suyo", () => {
    const i = armar({
      salidas: [
        salida({ id: "a", rubroId: null, gastoDeLaMarca: "g9" }),
        salida({ id: "b", gastoDeLaMarca: "g9" }),
      ],
    });
    expect(i.salidasConFactura.map((x) => [x.salidaId, x.rubro])).toEqual([
      ["a", null],
      ["b", "Limpieza"],
    ]);
  });
  it("el primer y el último mes del rango entran; el anterior y el posterior no", () => {
    const i = armar({
      mesDesde: "2026-10",
      mesHasta: "2026-11",
      salidas: [
        salida({ id: "a", mes: "2026-09" }),
        salida({ id: "b", mes: "2026-10" }),
        salida({ id: "c", mes: "2026-11" }),
        salida({ id: "d", mes: "2026-12" }),
      ],
    });
    expect(i.filas.map((f) => f.mes)).toEqual(["2026-10", "2026-11"]);
    const g = armar({
      mesDesde: "2026-10",
      mesHasta: "2026-11",
      gastos: ["2026-09", "2026-10", "2026-11", "2026-12"].map((mes) => gasto({ id: mes, mes })),
    });
    expect(g.filas.map((f) => f.mes)).toEqual(["2026-10", "2026-11"]);
  });
  it("el informe devuelve el período pedido tal cual", () => {
    const i = armar({
      desde: "2026-10-05",
      hasta: "2026-11-20",
      mesDesde: "2026-10",
      mesHasta: "2026-11",
    });
    expect([i.desde, i.hasta, i.mesDesde, i.mesHasta]).toEqual([
      "2026-10-05",
      "2026-11-20",
      "2026-10",
      "2026-11",
    ]);
  });
  it("dos gastos del mismo rubro, sucursal y mes suman en una sola fila", () => {
    const i = armar({ gastos: [gasto({ id: "a" }), gasto({ id: "b" })] });
    expect(i.filas.map((f) => f.compras)).toEqual(["200.02"]);
  });
  it("la misma sucursal en meses distintos son filas distintas", () => {
    const i = armar({
      mesDesde: "2026-10",
      mesHasta: "2026-11",
      gastos: [gasto({ id: "a", mes: "2026-10" }), gasto({ id: "b", mes: "2026-11" })],
    });
    expect(i.filas).toHaveLength(2);
  });
});

describe("el informe usa la regla de centavos de cada gasto (DEC-COM-218)", () => {
  const mitades = [
    { sucursalId: S1, porcentaje: "50" },
    { sucursalId: S2, porcentaje: "50" },
  ];
  const porRubro = (i: ReturnType<typeof armar>) =>
    i.filas.map((f) => [f.sucursalId, f.rubroId, f.compras]);

  it("al abrir por rubro, el centavo va al mayor resto (antes, al primer renglón)", () => {
    const renglones = [
      { rubroId: R1, alicuota: "21", neto: "0.01", iva: "0.00" },
      { rubroId: R2, alicuota: "21", neto: "0.02", iva: "0.00" },
    ];
    const de = (regla: GastoParaElInforme["regla"]) =>
      porRubro(armar({ gastos: [gasto({ renglones, imputaciones: mitades, regla })] })).filter(
        ([sucursal]) => sucursal === S2,
      );
    expect(de(REGLA_VIGENTE)).toEqual([[S2, R2, "0.01"]]);
    expect(de(REGLA_ANTERIOR)).toEqual([[S2, R1, "0.01"]]);
  });

  it("el IVA no computable se abre entre los renglones con la misma regla", () => {
    const renglones = [
      { rubroId: R1, alicuota: "21", neto: "10.00", iva: "1.00" },
      { rubroId: R2, alicuota: "21", neto: "20.00", iva: "2.00" },
    ];
    const de = (regla: GastoParaElInforme["regla"]) =>
      porRubro(armar({ gastos: [gasto({ renglones, ivaNoComputable: "0.01", regla })] }));
    expect(de(REGLA_VIGENTE)).toEqual([
      [S1, R2, "20.01"],
      [S1, R1, "10.00"],
    ]);
    expect(de(REGLA_ANTERIOR)).toEqual([
      [S1, R2, "20.00"],
      [S1, R1, "10.01"],
    ]);
  });
});

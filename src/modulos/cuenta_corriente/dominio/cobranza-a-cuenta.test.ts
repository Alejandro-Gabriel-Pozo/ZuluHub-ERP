import { describe, expect, it } from "vitest";
import { importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  CLASE_DE_LA_COBRANZA_A_CUENTA,
  CLASE_DE_LA_SENA,
  CLASE_DEL_CREDITO_A_FAVOR,
  DETALLE_DE_LA_ANULACION_DE_LA_COBRANZA_A_CUENTA,
  ORDEN_DE_LA_COBRANZA,
  ORDEN_DEL_EXCEDENTE,
  ORIGEN_DE_LA_COBRANZA_A_CUENTA,
  ORDEN_DE_LA_DEVOLUCION_DE_LA_SENA,
  ORIGEN_DE_LA_DEVOLUCION_DE_LA_SENA,
  claveDeLaImputacionDeLaDevolucionDeSena,
  claveDeLaImputacionDeLaRetencionDeSena,
  ORDEN_DE_LA_RETENCION_DE_LA_SENA,
  ORIGEN_DE_LA_RETENCION_DE_LA_SENA,
  claveDeLaAnulacionDeLaCobranzaACuenta,
  claveDeLaAplicacion,
  claveDeLaImputacionDeLaCobranzaACuenta,
  claveDelAsientoDeLaCobranza,
  claveDelIngresoDeLaCobranza,
  creditoAplicable,
  distribucionDeLaCobranza,
  esDelMismoDestino,
  negativo,
  ORDEN_DE_LA_SENA,
  repartirLaCobranza,
} from "./cobranza-a-cuenta";

const ars = (monto: string) => importeDesdeTexto(ARS, monto);
const cargo = (id: string, pendiente: string, dia: number, venceEl: string | null = null) => ({
  id,
  venceEl: venceEl as never,
  registradoEn: new Date(Date.UTC(2026, 11, dia)),
  pendiente: ars(pendiente),
});
const texto = (r: ReturnType<typeof repartirLaCobranza>) =>
  r.ok
    ? {
        imputaciones: r.valor.imputaciones.map((i) => [i.cargoId, i.importe.unidades]),
        imputado: r.valor.imputado.unidades,
        excedente: r.valor.excedente.unidades,
      }
    : r.error;

describe("repartirLaCobranza (T1b, lo más antiguo primero y el excedente a favor)", () => {
  const viejo = cargo("a", "100.00", 1);
  const nuevo = cargo("b", "60.00", 2);
  it("130 salda el más antiguo y deja 30 al otro; sin excedente", () => {
    expect(texto(repartirLaCobranza(ars("130.00"), [nuevo, viejo]))).toEqual({
      imputaciones: [
        ["a", 10000n],
        ["b", 3000n],
      ],
      imputado: 13000n,
      excedente: 0n,
    });
  });
  it("200 salda los dos y deja 40 a favor; justo 160 no deja excedente", () => {
    expect(texto(repartirLaCobranza(ars("200.00"), [viejo, nuevo]))).toEqual({
      imputaciones: [
        ["a", 10000n],
        ["b", 6000n],
      ],
      imputado: 16000n,
      excedente: 4000n,
    });
    expect(texto(repartirLaCobranza(ars("160.00"), [viejo, nuevo]))).toMatchObject({
      imputado: 16000n,
      excedente: 0n,
    });
  });
  it("50 es un cobro parcial del más antiguo", () => {
    expect(texto(repartirLaCobranza(ars("50.00"), [nuevo, viejo]))).toEqual({
      imputaciones: [["a", 5000n]],
      imputado: 5000n,
      excedente: 0n,
    });
  });
  it("sin deuda (o con cargos en cero) todo queda a favor y no se imputa nada", () => {
    for (const cargos of [[], [cargo("c", "0.00", 1)]]) {
      expect(texto(repartirLaCobranza(ars("80.00"), cargos))).toEqual({
        imputaciones: [],
        imputado: 0n,
        excedente: 8000n,
      });
    }
  });
  it("siempre total = imputado + excedente, en centavos y en ARS", () => {
    for (const total of ["0.01", "59.99", "100.00", "160.01", "999.99"]) {
      const r = repartirLaCobranza(ars(total), [viejo, nuevo]);
      if (!r.ok) throw new Error(r.error);
      expect(r.valor.imputado.unidades + r.valor.excedente.unidades).toBe(ars(total).unidades);
      expect(r.valor.imputado.moneda).toBe(ARS);
      expect(r.valor.excedente.moneda).toBe(ARS);
      expect(r.valor.imputaciones.reduce((s, i) => s + i.importe.unidades, 0n)).toBe(
        r.valor.imputado.unidades,
      );
    }
  });
  it("un total cero o negativo, un cargo en otra moneda o con lo pendiente negativo se rechazan", () => {
    expect(repartirLaCobranza(ars("0.00"), [viejo])).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
    expect(repartirLaCobranza(ars("-1.00"), [viejo])).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
    // Un importe en otra moneda (armado a mano: la primitiva no deja crear monedas no soportadas).
    const enDolares = { ...viejo, pendiente: { ...viejo.pendiente, moneda: "USD" as typeof ARS } };
    expect(repartirLaCobranza(ars("10.00"), [enDolares])).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
    expect(repartirLaCobranza(ars("10.00"), [cargo("n", "-1.00", 1)])).toEqual({
      ok: false,
      error: "IMPORTE_INVALIDO",
    });
  });
});

describe("creditoAplicable (CC-012 del dueño; la seña es de su reserva)", () => {
  it("solo el saldo a favor se aplica a mano: la seña, la cobranza y cualquier otra clase no", () => {
    expect(creditoAplicable("CREDITO_A_FAVOR")).toBe(true);
    for (const otra of ["SENA", "COBRANZA", "AJUSTE_DE_SALDO", "", "credito_a_favor"]) {
      expect(creditoAplicable(otra)).toBe(false);
    }
  });
});

describe("constantes y claves de la cobranza a cuenta", () => {
  it("las constantes son las del libro y de Caja", () => {
    expect([
      ORIGEN_DE_LA_COBRANZA_A_CUENTA,
      CLASE_DE_LA_COBRANZA_A_CUENTA,
      CLASE_DEL_CREDITO_A_FAVOR,
      CLASE_DE_LA_SENA,
      ORDEN_DE_LA_COBRANZA,
      ORDEN_DEL_EXCEDENTE,
      DETALLE_DE_LA_ANULACION_DE_LA_COBRANZA_A_CUENTA,
    ]).toEqual([
      "caja.movimiento_de_dinero",
      "COBRANZA",
      "CREDITO_A_FAVOR",
      "SENA",
      1,
      2,
      "ANULACION-DE-COBRANZA-A-CUENTA",
    ]);
  });
  it("las claves son uuid deterministas, distintas por dato y por tipo de operación", () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const todas = [
      claveDelIngresoDeLaCobranza("k"),
      claveDelAsientoDeLaCobranza("k", 1),
      claveDelAsientoDeLaCobranza("k", 2),
      claveDeLaImputacionDeLaCobranzaACuenta("k"),
      claveDeLaAnulacionDeLaCobranzaACuenta("k", 1),
      claveDeLaAnulacionDeLaCobranzaACuenta("k", 2),
      claveDeLaAplicacion("k"),
    ];
    for (const c of todas) expect(c).toMatch(uuid);
    expect(new Set(todas).size).toBe(todas.length);
    expect(claveDelIngresoDeLaCobranza("k")).toBe(claveDelIngresoDeLaCobranza("k"));
    expect(claveDelIngresoDeLaCobranza("k")).not.toBe(claveDelIngresoDeLaCobranza("j"));
    expect(claveDelAsientoDeLaCobranza("k", 1)).not.toBe(claveDelAsientoDeLaCobranza("j", 1));
    expect(claveDeLaImputacionDeLaCobranzaACuenta("k")).not.toBe(
      claveDeLaImputacionDeLaCobranzaACuenta("j"),
    );
    expect(claveDeLaAnulacionDeLaCobranzaACuenta("k", 1)).not.toBe(
      claveDeLaAnulacionDeLaCobranzaACuenta("j", 1),
    );
    expect(claveDeLaAplicacion("k")).not.toBe(claveDeLaAplicacion("j"));
  });
});

describe("negativo y distribucionDeLaCobranza (lo cobrado va en negativo, en los centros de los cargos)", () => {
  const sucursalA = "01900000-0000-7000-8000-00000000000a";
  const sucursalB = "01900000-0000-7000-8000-00000000000b";
  const renglon = (centroDeCosto: string | null, monto: string) => ({
    centroDeCosto,
    importe: ars(monto),
  });
  const imputacion = (cargoId: string, monto: string) => ({ cargoId, importe: ars(monto) });
  const unidades = (r: ReturnType<typeof distribucionDeLaCobranza>) =>
    r.ok ? r.valor.map((x) => [x.centroDeCosto, x.importe.unidades]) : r.error;

  it("negativo cambia el signo y conserva la moneda", () => {
    expect(negativo(ars("12.34"))).toEqual(ars("-12.34"));
    expect(negativo(ars("-12.34"))).toEqual(ars("12.34"));
  });
  it("cada cargo aporta en su centro, lo del mismo centro se junta y todo va en negativo", () => {
    const distribuciones = new Map([
      ["a", [renglon(sucursalB, "100.00")]],
      ["b", [renglon(sucursalA, "60.00")]],
      ["c", [renglon(sucursalB, "40.00")]],
    ]);
    const r = distribucionDeLaCobranza(
      [imputacion("a", "100.00"), imputacion("b", "60.00"), imputacion("c", "30.00")],
      distribuciones,
      ars("190.00"),
    );
    expect(unidades(r)).toEqual([
      [sucursalA, -6000n],
      [sucursalB, -13000n],
    ]);
  });
  it("un cargo repartido entre dos centros aporta en proporción; sin distribución del cargo, va sin centro", () => {
    const distribuciones = new Map([
      ["a", [renglon(sucursalA, "75.00"), renglon(sucursalB, "25.00")]],
    ]);
    expect(
      unidades(distribucionDeLaCobranza([imputacion("a", "40.00")], distribuciones, ars("40.00"))),
    ).toEqual([
      [sucursalA, -3000n],
      [sucursalB, -1000n],
    ]);
    expect(
      unidades(distribucionDeLaCobranza([imputacion("z", "5.00")], distribuciones, ars("5.00"))),
    ).toEqual([[null, -500n]]);
  });
  it("lo que no cierra se rechaza: una imputación en cero, o un total menor que lo imputado", () => {
    const distribuciones = new Map([["a", [renglon(sucursalA, "100.00")]]]);
    expect(
      distribucionDeLaCobranza([imputacion("a", "0.00")], distribuciones, ars("10.00")),
    ).toEqual({ ok: false, error: "DISTRIBUCION_INVALIDA" });
    expect(
      distribucionDeLaCobranza([imputacion("a", "20.00")], distribuciones, ars("10.00")),
    ).toEqual({ ok: false, error: "DISTRIBUCION_INVALIDA" });
  });
});

describe("la seña como destino del cobro", () => {
  it("tiene su propio orden en el libro, distinto de la cobranza y del excedente", () => {
    expect(ORDEN_DE_LA_SENA).toBe(3);
  });
  it("repetir es «lo mismo» solo si lo asentado es del destino pedido", () => {
    const casos = [
      [false, false, false, false],
      [true, false, true, false],
      [false, true, false, true],
      [true, true, false, false],
    ] as const;
    for (const [deuda, sena, comoDeuda, comoSena] of casos) {
      expect(esDelMismoDestino("A_DEUDA", { deuda, sena })).toBe(comoDeuda);
      expect(esDelMismoDestino("SENA", { deuda, sena })).toBe(comoSena);
    }
  });
});

describe("repartirLaCobranza con deudas marcadas (DEC-CCL-030: primero lo marcado, el resto lo más antiguo)", () => {
  const viejo = cargo("a", "100.00", 1);
  const medio = cargo("b", "60.00", 2);
  const nuevo = cargo("c", "40.00", 3);
  const todos = [nuevo, viejo, medio];
  const de = (total: string, primero: readonly string[], cargos = todos) =>
    texto(repartirLaCobranza(ars(total), cargos, primero));

  it("salda lo marcado en el orden pedido y el resto va a lo más antiguo", () => {
    expect(de("120.00", ["c", "b"])).toEqual({
      imputaciones: [
        ["c", 4000n],
        ["b", 6000n],
        ["a", 2000n],
      ],
      imputado: 12000n,
      excedente: 0n,
    });
  });

  it("si no alcanza para todo lo marcado, lo que sigue no recibe nada (ni en cero)", () => {
    expect(de("40.00", ["c", "b"])).toEqual({
      imputaciones: [["c", 4000n]],
      imputado: 4000n,
      excedente: 0n,
    });
    expect(de("50.00", ["b", "c"])).toEqual({
      imputaciones: [["b", 5000n]],
      imputado: 5000n,
      excedente: 0n,
    });
  });

  it("lo que sobra de toda la deuda queda como excedente", () => {
    expect(de("230.00", ["b"])).toEqual({
      imputaciones: [
        ["b", 6000n],
        ["a", 10000n],
        ["c", 4000n],
      ],
      imputado: 20000n,
      excedente: 3000n,
    });
  });

  it("sin marcadas da exactamente lo mismo que antes", () => {
    for (const total of ["10.00", "100.00", "130.00", "200.00", "999.00"]) {
      expect(de(total, [])).toEqual(texto(repartirLaCobranza(ars(total), todos)));
    }
  });

  it("una marcada que no está abierta, repetida o sin pendiente rechaza todo", () => {
    expect(de("10.00", ["z"])).toBe("DEUDA_CAMBIO");
    expect(de("10.00", ["a", "z"])).toBe("DEUDA_CAMBIO");
    expect(de("10.00", ["a", "a"])).toBe("DEUDA_CAMBIO");
    expect(de("10.00", ["d"], [...todos, cargo("d", "0.00", 4)])).toBe("DEUDA_CAMBIO");
    expect(de("10.00", ["a"], [])).toBe("DEUDA_CAMBIO");
  });

  it("la clave de la imputación cambia con las marcadas y con su orden; sin marcadas es la de siempre", () => {
    const sin = claveDeLaImputacionDeLaCobranzaACuenta("ingreso");
    expect(claveDeLaImputacionDeLaCobranzaACuenta("ingreso", [])).toBe(sin);
    const ab = claveDeLaImputacionDeLaCobranzaACuenta("ingreso", ["a", "b"]);
    expect(ab).not.toBe(sin);
    expect(claveDeLaImputacionDeLaCobranzaACuenta("ingreso", ["b", "a"])).not.toBe(ab);
    expect(claveDeLaImputacionDeLaCobranzaACuenta("ingreso", ["a", "b"])).toBe(ab);
  });
});

describe("la devolución de una seña en el libro (0310)", () => {
  it("su origen, su orden y la clave de su imputación son fijos: cambiarlos reescribiría la identidad de lo ya asentado", () => {
    expect([ORIGEN_DE_LA_DEVOLUCION_DE_LA_SENA, ORDEN_DE_LA_DEVOLUCION_DE_LA_SENA]).toEqual([
      "reservas.devolucion_de_sena",
      4,
    ]);
    expect(claveDeLaImputacionDeLaDevolucionDeSena("k")).toBe(
      "8506bb61-09bc-5553-8894-5e45a684ba7f",
    );
    expect(claveDeLaImputacionDeLaDevolucionDeSena("k")).not.toBe(
      claveDeLaImputacionDeLaDevolucionDeSena("j"),
    );
  });
});

describe("lo retenido de una seña en el libro (0312)", () => {
  it("su origen, su orden y la clave de su imputación son fijos: cambiarlos reescribiría la identidad de lo ya asentado", () => {
    expect([ORIGEN_DE_LA_RETENCION_DE_LA_SENA, ORDEN_DE_LA_RETENCION_DE_LA_SENA]).toEqual([
      "reservas.retencion_de_sena",
      5,
    ]);
    expect(claveDeLaImputacionDeLaRetencionDeSena("k")).toBe(
      "a1389299-aa37-5613-8bee-bf9bce356e9b",
    );
    expect(claveDeLaImputacionDeLaRetencionDeSena("k")).not.toBe(
      claveDeLaImputacionDeLaRetencionDeSena("j"),
    );
  });
});

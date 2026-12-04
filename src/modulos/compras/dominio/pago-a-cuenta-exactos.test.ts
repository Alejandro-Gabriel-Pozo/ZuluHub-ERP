import { describe, expect, it } from "vitest";
import { claveDeLaAplicacion, claveDeLaDesaplicacion } from "./aplicacion-de-anticipo";
import { huellaDeLaNota } from "./nota-de-credito";
import {
  CLASE_DEL_CREDITO_A_FAVOR,
  CLASE_DEL_PAGO_A_CUENTA,
  CLASE_DE_LA_RETENCION,
  DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA,
  MAXIMO_DE_FACTURAS_POR_PAGO_A_CUENTA,
  MAXIMO_DE_SUCURSALES_DEL_ANTICIPO,
  ORIGEN_DEL_PAGO_A_CUENTA,
  claveDeLaAnulacionDeRetencion,
  claveDeLaDesimputacionDelPagoACuenta,
  claveDeLaImputacionDelPagoACuenta,
  claveDelAsientoDelPagoACuenta,
  claveDelEspejoDelPagoACuenta,
  huellaDelPagoACuenta,
  leerAnticipo,
  leerPagoACuenta,
  repartirElPagoACuenta,
} from "./pago-a-cuenta";
import { DIAS_MAXIMOS_DEL_PERIODO, periodoDeRetenciones } from "./periodo-de-retenciones";
import { repartoDelGasto } from "./reparto-del-gasto";
import { esTipoDeRetencion, leerRetencion } from "./retencion";

/**
 * Valores EXACTOS del pago a cuenta y del anticipo: las claves y la huella son la identidad de lo ya asentado (cambiarlas rompería la repetición de lo hecho), así que se fijan con su valor literal; y los bordes de cada
 * validación se prueban de los dos lados. Mata los mutantes de textos, bordes y derivaciones de `pago-a-cuenta.ts`, `periodo-de-retenciones.ts`, `reparto-del-gasto.ts`, `retencion.ts`, `aplicacion-de-anticipo.ts` y `nota-de-credito.ts`.
 */
const AHORA = new Date("2026-10-11T12:00:00Z");
const P = "11111111-1111-4111-8111-111111111111";
const Q = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const base = {
  fechaDePago: "2026-10-11",
  medios: [{ medio: "TRANSFERENCIA", importe: "900.00" }],
};
const uuidNumero = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("constantes y claves del libro (valores exactos)", () => {
  it("los textos del libro no cambian", () => {
    expect(ORIGEN_DEL_PAGO_A_CUENTA).toBe("compras.pago_a_proveedor");
    expect(CLASE_DEL_PAGO_A_CUENTA).toBe("PAGO_A_PROVEEDOR");
    expect(CLASE_DEL_CREDITO_A_FAVOR).toBe("CREDITO_A_FAVOR");
    expect(CLASE_DE_LA_RETENCION).toBe("RETENCION_PRACTICADA");
    expect(DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA).toBe("ANULACION-DE-PAGO-A-CUENTA");
  });

  it("cada clave derivada vale lo mismo de siempre (la identidad de lo ya asentado)", () => {
    expect(claveDelAsientoDelPagoACuenta(P, 1)).toBe("76061f2d-d30f-56cf-9ccf-392e237ac326");
    expect(claveDeLaImputacionDelPagoACuenta(P, 1)).toBe("ea4ee6d8-49f5-5c39-ae77-30b775a865a7");
    expect(claveDelEspejoDelPagoACuenta(P, 0)).toBe("e30d24bd-a350-54f5-921f-d7f776b12ad6");
    expect(claveDeLaAnulacionDeRetencion(P, 2)).toBe("db1c36e1-9d0e-5036-b15b-582193ca5811");
    expect(claveDeLaDesimputacionDelPagoACuenta(P, 1, Q)).toBe(
      "676e1a3a-d066-57c0-b1aa-e63efbb92599",
    );
    expect(claveDeLaDesaplicacion(P, 2)).toBe("d2bc3f43-a000-5d9f-8807-6ac79c8f8155");
    expect(claveDeLaAplicacion(P, 2)).toBe("658acab9-e1ae-5966-9687-75f005c65dc0");
  });

  it("cada clave cambia con cada uno de sus datos y no se confunde con las de otra operación", () => {
    const todas = [
      claveDelAsientoDelPagoACuenta(P, 1),
      claveDelAsientoDelPagoACuenta(P, 2),
      claveDelAsientoDelPagoACuenta(Q, 1),
      claveDeLaImputacionDelPagoACuenta(P, 1),
      claveDeLaImputacionDelPagoACuenta(P, 2),
      claveDeLaImputacionDelPagoACuenta(Q, 1),
      claveDelEspejoDelPagoACuenta(P, 1),
      claveDelEspejoDelPagoACuenta(P, 2),
      claveDelEspejoDelPagoACuenta(Q, 1),
      claveDeLaAnulacionDeRetencion(P, 1),
      claveDeLaAnulacionDeRetencion(P, 2),
      claveDeLaAnulacionDeRetencion(Q, 1),
      claveDeLaDesaplicacion(P, 1),
      claveDeLaDesaplicacion(P, 2),
      claveDeLaDesaplicacion(Q, 1),
    ];
    expect(new Set(todas).size).toBe(todas.length);
    for (const c of todas) expect(c).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("la huella del pedido (valor exacto)", () => {
  const pedido = (() => {
    const p = leerPagoACuenta(
      {
        fechaDePago: "2026-10-11",
        medios: [
          { medio: "TRANSFERENCIA", importe: "900.00" },
          { medio: "QR", importe: "100.00" },
        ],
        retenciones: [
          { tipo: "IVA", importe: "10.00" },
          { tipo: "GANANCIAS", importe: "5.00" },
        ],
      },
      AHORA,
    );
    if (!p.ok) throw new Error("pedido inválido");
    return p.valor;
  })();

  it("con todo lo que puede llevar, la huella vale lo de siempre", () => {
    expect(
      huellaDelPagoACuenta("registrar_anticipo", pedido, {
        proveedorId: Q,
        modo: "ANTICIPO",
        salida: { cajaId: C, motivo: "Pago" },
        imputaciones: [
          { comprobanteId: C, importe: "50.00" },
          { comprobanteId: P, importe: "7.00" },
        ],
        sucursalIds: [P, Q],
        porcentajes: [
          { sucursalId: P, porcentaje: "60.00" },
          { sucursalId: null, porcentaje: "40.00" },
        ],
      }),
    ).toBe("7c3b98f950c3163648501e739526906b963c604e355ce7d0933fd7452c1d24cf");
    expect(
      huellaDelPagoACuenta("declarar_pago_a_cuenta", pedido, {
        proveedorId: Q,
        modo: "IMPUTACIONES",
        salida: null,
        imputaciones: [],
        sucursalIds: [],
      }),
    ).toBe("b9a183248dd95c195ce008ceef36d6034ad4b6b57e6edd5837c0ec31c9db7966");
  });

  it("cada renglón cambia la huella con su contenido (no solo con su cantidad)", () => {
    const h = (extra: Partial<Parameters<typeof huellaDelPagoACuenta>[2]>) =>
      huellaDelPagoACuenta("declarar_pago_a_cuenta", pedido, {
        proveedorId: Q,
        modo: "IMPUTACIONES",
        salida: null,
        imputaciones: [],
        sucursalIds: [],
        ...extra,
      });
    const distintas = new Set([
      h({ imputaciones: [{ comprobanteId: P, importe: "1.00" }] }),
      h({ imputaciones: [{ comprobanteId: C, importe: "1.00" }] }),
      h({ imputaciones: [{ comprobanteId: P, importe: "2.00" }] }),
      h({ sucursalIds: [P] }),
      h({ sucursalIds: [C] }),
      h({ porcentajes: [{ sucursalId: P, porcentaje: "100.00" }] }),
      h({ porcentajes: [{ sucursalId: C, porcentaje: "100.00" }] }),
      h({ porcentajes: [{ sucursalId: null, porcentaje: "100.00" }] }),
      h({ salida: { cajaId: P, motivo: "Pago" } }),
      h({ salida: { cajaId: P, motivo: "Otro" } }),
      h({}),
    ]);
    expect(distintas.size).toBe(11);
  });
});

describe("leerPagoACuenta: bordes", () => {
  const err = (valor: unknown) => leerPagoACuenta(valor, AHORA);

  it("lo que no es un objeto, o trae un medio «por el total», no es un pago", () => {
    for (const mal of [null, undefined, [], "texto", 7, true]) {
      expect(err(mal)).toEqual({ ok: false, error: "MEDIO_INVALIDO" });
    }
    expect(err({ ...base, medio: "QR" })).toEqual({ ok: false, error: "MEDIO_INVALIDO" });
    expect(err({ fechaDePago: base.fechaDePago })).toEqual({ ok: false, error: "MEDIO_INVALIDO" });
  });

  it("lo transferido llega al tope del libro (999.999.999,99) y no lo pasa", () => {
    expect(
      err({ ...base, medios: [{ medio: "TRANSFERENCIA", importe: "999999999.99" }] }),
    ).toMatchObject({ ok: true, valor: { transferido: 99_999_999_999n } });
    expect(
      err({ ...base, medios: [{ medio: "TRANSFERENCIA", importe: "1000000000.00" }] }),
    ).toEqual({
      ok: false,
      error: "MEDIO_INVALIDO",
    });
  });

  it("hasta 100 facturas y no 101; el importe y el comprobante tienen que ser válidos", () => {
    const facturas = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ comprobanteId: uuidNumero(i + 1), importe: "1.00" }));
    expect(MAXIMO_DE_FACTURAS_POR_PAGO_A_CUENTA).toBe(100);
    expect(err({ ...base, imputaciones: facturas(100) }).ok).toBe(true);
    expect(err({ ...base, imputaciones: facturas(101) })).toEqual({
      ok: false,
      error: "IMPUTACION_DE_PAGO_INVALIDA",
    });
    expect(err({ ...base, imputaciones: [{ comprobanteId: P, importe: 5 }] })).toEqual({
      ok: false,
      error: "IMPUTACION_DE_PAGO_INVALIDA",
    });
    expect(err({ ...base, imputaciones: [{ comprobanteId: 5, importe: "1.00" }] })).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(err({ ...base, imputaciones: [{ comprobanteId: "x", importe: "1.00" }] })).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(err({ ...base, imputaciones: [{ comprobanteId: P, importe: "0.00" }] })).toEqual({
      ok: false,
      error: "IMPUTACION_DE_PAGO_INVALIDA",
    });
  });
});

describe("leerAnticipo: bordes", () => {
  it("un pedido sin lo común no es un anticipo", () => {
    expect(leerAnticipo({}, AHORA)).toEqual({ ok: false, error: "MEDIO_INVALIDO" });
  });

  it("hasta 20 sucursales y no 21", () => {
    expect(MAXIMO_DE_SUCURSALES_DEL_ANTICIPO).toBe(20);
    const ids = (n: number) => Array.from({ length: n }, (_, i) => uuidNumero(i + 1));
    expect(leerAnticipo({ ...base, sucursalIds: ids(20) }, AHORA).ok).toBe(true);
    expect(leerAnticipo({ ...base, sucursalIds: ids(21) }, AHORA)).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
    expect(leerAnticipo({ ...base, sucursalIds: "no es lista" }, AHORA)).toEqual({
      ok: false,
      error: "IDENTIFICADOR_INVALIDO",
    });
  });

  it("el reparto a mano llega a 20 filas (5 % cada una) y no pasa de ahí aunque sume 100", () => {
    const veinte = Array.from({ length: 20 }, (_, i) => ({
      sucursalId: uuidNumero(i + 1),
      porcentaje: "5.00",
    }));
    expect(leerAnticipo({ ...base, reparto: veinte }, AHORA).ok).toBe(true);
    // 21 filas que suman exactamente 100 (20 × 4,76 + 4,80): solo el tope de filas las rechaza.
    const veintiuna = [
      ...Array.from({ length: 20 }, (_, i) => ({
        sucursalId: uuidNumero(i + 1),
        porcentaje: "4.76",
      })),
      { sucursalId: uuidNumero(21), porcentaje: "4.80" },
    ];
    expect(leerAnticipo({ ...base, reparto: veintiuna }, AHORA)).toEqual({
      ok: false,
      error: "IMPUTACION_DE_PAGO_INVALIDA",
    });
    expect(leerAnticipo({ ...base, reparto: [] }, AHORA)).toEqual({
      ok: false,
      error: "IMPUTACION_DE_PAGO_INVALIDA",
    });
  });
});

describe("repartirElPagoACuenta: lo pedido se topa con lo pendiente", () => {
  it("una factura con menos pedido que pendiente imputa lo pedido; con más pedido que pendiente, lo pendiente", () => {
    const r = repartirElPagoACuenta({
      transferido: 1000n,
      retenciones: [],
      cargos: [
        { comprobanteId: P, pendiente: 500n, pedido: 200n },
        { comprobanteId: Q, pendiente: 100n, pedido: 300n },
      ],
    });
    expect(r).toMatchObject({
      ok: true,
      valor: {
        imputado: [
          { comprobanteId: P, importe: 200n },
          { comprobanteId: Q, importe: 100n },
        ],
        delPago: 300n,
        excedente: 700n,
      },
    });
  });
});

describe("periodoDeRetenciones: errores y bordes", () => {
  const malo = { ok: false, error: "PERIODO_INVALIDO" };

  it("sin un «hoy» válido o con fechas mal escritas, PERIODO_INVALIDO", () => {
    expect(periodoDeRetenciones({}, new Date(Number.NaN))).toEqual(malo);
    expect(periodoDeRetenciones({ desde: "2026-13-01" }, AHORA)).toEqual(malo);
    expect(periodoDeRetenciones({ hasta: "2026-02-31" }, AHORA)).toEqual(malo);
    expect(periodoDeRetenciones({ desde: "ayer", hasta: "2026-10-01" }, AHORA)).toEqual(malo);
    expect(periodoDeRetenciones({ desde: "2026-10-01", hasta: "mañana" }, AHORA)).toEqual(malo);
  });

  it("un solo día es un período válido; dado vuelta, no", () => {
    expect(periodoDeRetenciones({ desde: "2026-10-11", hasta: "2026-10-11" }, AHORA)).toMatchObject(
      { ok: true, valor: { desde: "2026-10-11", hasta: "2026-10-11" } },
    );
    expect(periodoDeRetenciones({ desde: "2026-10-12", hasta: "2026-10-11" }, AHORA)).toEqual(malo);
    expect(DIAS_MAXIMOS_DEL_PERIODO).toBe(366);
  });
});

describe("repartoDelGasto: el orden fijo", () => {
  it("«sin sucursal» va al final y las sucursales por id ascendente", () => {
    const r = repartoDelGasto(
      [{ concepto: "neto", importe: { unidades: 1000n, moneda: "ARS" } as never }],
      [
        { sucursalId: null, porcentaje: "40" },
        { sucursalId: Q, porcentaje: "30" },
        { sucursalId: P, porcentaje: "30" },
      ],
    );
    expect(r.ok && r.valor.map((p) => p.sucursalId)).toEqual([P, Q, null]);
  });
});

describe("retención: tipos y fechas", () => {
  it("solo los tipos de la lista, y solo si son texto", () => {
    expect(esTipoDeRetencion("IVA")).toBe(true);
    expect(esTipoDeRetencion(5)).toBe(false);
    expect(esTipoDeRetencion(["IVA"])).toBe(false);
    expect(esTipoDeRetencion("iva")).toBe(false);
  });

  it("una retención que no es un objeto, con importe no texto, o con la fecha del certificado que no es texto, se rechaza", () => {
    expect(leerRetencion(null, AHORA)).toEqual({ ok: false, error: "RETENCION_INVALIDA" });
    expect(leerRetencion([], AHORA)).toEqual({ ok: false, error: "RETENCION_INVALIDA" });
    expect(leerRetencion({ tipo: "IVA", importe: 10 }, AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
    expect(leerRetencion({ tipo: "IVA", importe: "0.00" }, AHORA)).toEqual({
      ok: false,
      error: "RETENCION_INVALIDA",
    });
    expect(
      leerRetencion({ tipo: "IVA", importe: "10.00", fechaDelCertificado: 20261011 }, AHORA),
    ).toEqual({ ok: false, error: "FECHA_INVALIDA" });
    expect(
      leerRetencion({ tipo: "IVA", importe: "10.00", fechaDelCertificado: "2099-01-01" }, AHORA),
    ).toEqual({ ok: false, error: "FECHA_INVALIDA" });
    expect(leerRetencion({ tipo: "IVA", importe: "10.00", numeroDeCertificado: 7 }, AHORA)).toEqual(
      { ok: false, error: "RETENCION_INVALIDA" },
    );
  });
});

describe("la huella de la nota (valor exacto)", () => {
  const nota = {
    tipo: "NOTA_DE_CREDITO_A",
    puntoDeVenta: 5,
    numero: 12,
    fecha: "2026-10-01",
    totalSegunNota: "121.00",
    importes: [
      { alicuota: "21", neto: "100.00" },
      { alicuota: null, neto: "5.00" },
    ],
  } as never;

  it("la de crédito, la de débito suelta y la de débito vinculada valen lo de siempre", () => {
    expect(huellaDeLaNota("NOTA_DE_CREDITO", Q, P, nota)).toBe(
      "790951392b8fa6d005b674b17ec54531dc923defb53df2730f42b5bf9331ff25",
    );
    const debito = { ...(nota as object), tipo: "NOTA_DE_DEBITO_A" } as never;
    expect(huellaDeLaNota("NOTA_DE_DEBITO", Q, null, debito)).toBe(
      "6eeb7fa6598fbceafeea5f5cf000999eaa61c792ccebfbbc5347681ec02f60a4",
    );
    expect(huellaDeLaNota("NOTA_DE_DEBITO", Q, P, debito)).toBe(
      "5c12d1dcdc07c678d14d6caf215548d064b45abd290e8a786ecc3aa51729d8a2",
    );
  });
});

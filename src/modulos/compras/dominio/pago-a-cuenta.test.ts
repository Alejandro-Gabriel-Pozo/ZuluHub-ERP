import { describe, expect, it } from "vitest";
import {
  claveDeLaDesimputacionDelPagoACuenta,
  claveDeLaImputacionDelPagoACuenta,
  claveDelAsientoDelPagoACuenta,
  claveDelEspejoDelPagoACuenta,
  huellaDelPagoACuenta,
  leerAnticipo,
  leerPagoACuenta,
} from "./pago-a-cuenta";

const AHORA = new Date("2026-10-11T12:00:00Z");
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const SUCURSAL = "44444444-4444-4444-8444-444444444444";
const base = {
  fechaDePago: "2026-10-11",
  medios: [{ medio: "TRANSFERENCIA", importe: "900.00" }],
};

describe("leerPagoACuenta", () => {
  it("la suma de los medios es lo transferido y salen ordenados como la lista de medios", () => {
    const r = leerPagoACuenta(
      {
        ...base,
        medios: [
          { medio: "TRANSFERENCIA", importe: "30.50" },
          { medio: "EFECTIVO", importe: "69.50" },
        ],
      },
      AHORA,
    );
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.valor.transferido).toBe(10000n);
    expect(r.valor.medios.map((m) => m.medio)).toEqual(["EFECTIVO", "TRANSFERENCIA"]);
    expect(r.valor.imputaciones).toEqual([]);
    expect(r.valor.retenciones).toEqual([]);
  });

  it("no admite un medio «por el total», ni medios vacíos, repetidos o con importe cero", () => {
    for (const malo of [
      { ...base, medio: "EFECTIVO" },
      { fechaDePago: base.fechaDePago },
      { ...base, medios: [] },
      { ...base, medios: [{ medio: "EFECTIVO", importe: "0.00" }] },
      {
        ...base,
        medios: [
          { medio: "EFECTIVO", importe: "1.00" },
          { medio: "EFECTIVO", importe: "2.00" },
        ],
      },
    ]) {
      expect(leerPagoACuenta(malo, AHORA)).toEqual({ ok: false, error: "MEDIO_INVALIDO" });
    }
  });

  it("la fecha del pago es civil y no futura", () => {
    expect(leerPagoACuenta({ ...base, fechaDePago: "2026-10-12" }, AHORA)).toEqual({
      ok: false,
      error: "FECHA_INVALIDA",
    });
    expect(leerPagoACuenta({ ...base, fechaDePago: "2026-02-30" }, AHORA)).toEqual({
      ok: false,
      error: "FECHA_INVALIDA",
    });
  });

  it("las imputaciones: o una lista o «lo más antiguo» (null), nunca las dos; una factura no se repite y cada importe es positivo", () => {
    expect(leerPagoACuenta({ ...base, loMasAntiguo: true }, AHORA)).toMatchObject({
      ok: true,
      valor: { imputaciones: null },
    });
    expect(leerPagoACuenta({ ...base, loMasAntiguo: false }, AHORA)).toMatchObject({
      ok: true,
      valor: { imputaciones: [] },
    });
    expect(leerPagoACuenta({ ...base, loMasAntiguo: true, imputaciones: [] }, AHORA)).toEqual({
      ok: false,
      error: "IMPUTACION_DE_PAGO_INVALIDA",
    });
    expect(leerPagoACuenta({ ...base, loMasAntiguo: "si" }, AHORA)).toEqual({
      ok: false,
      error: "IMPUTACION_DE_PAGO_INVALIDA",
    });
    expect(
      leerPagoACuenta({ ...base, imputaciones: [{ comprobanteId: A, importe: "5.5" }] }, AHORA),
    ).toMatchObject({ ok: true, valor: { imputaciones: [{ comprobanteId: A, importe: "5.50" }] } });
    for (const mala of [
      [{ comprobanteId: A, importe: "0.00" }],
      [{ comprobanteId: A, importe: "-1.00" }],
      [
        { comprobanteId: A, importe: "1.00" },
        { comprobanteId: A, importe: "2.00" },
      ],
      "no es una lista",
    ]) {
      expect(leerPagoACuenta({ ...base, imputaciones: mala }, AHORA)).toEqual({
        ok: false,
        error: "IMPUTACION_DE_PAGO_INVALIDA",
      });
    }
    expect(
      leerPagoACuenta({ ...base, imputaciones: [{ comprobanteId: "x", importe: "1.00" }] }, AHORA),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
    expect(
      leerPagoACuenta(
        {
          ...base,
          imputaciones: Array.from({ length: 101 }, (_, i) => ({
            comprobanteId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
            importe: "1.00",
          })),
        },
        AHORA,
      ),
    ).toEqual({ ok: false, error: "IMPUTACION_DE_PAGO_INVALIDA" });
  });

  it("las retenciones inválidas rechazan el pedido", () => {
    expect(
      leerPagoACuenta({ ...base, retenciones: [{ tipo: "GANANCIAS", importe: "0.00" }] }, AHORA),
    ).toEqual({ ok: false, error: "RETENCION_INVALIDA" });
  });
});

describe("leerAnticipo", () => {
  it("las sucursales son opcionales, únicas y salen ordenadas", () => {
    expect(leerAnticipo(base, AHORA)).toMatchObject({ ok: true, valor: { sucursalIds: [] } });
    expect(leerAnticipo({ ...base, sucursalIds: [SUCURSAL, A] }, AHORA)).toMatchObject({
      ok: true,
      valor: { sucursalIds: [A, SUCURSAL] },
    });
    for (const mala of [[SUCURSAL, SUCURSAL], ["x"], "no es lista", [123]]) {
      expect(leerAnticipo({ ...base, sucursalIds: mala }, AHORA)).toEqual({
        ok: false,
        error: "IDENTIFICADOR_INVALIDO",
      });
    }
    expect(
      leerAnticipo({ ...base, sucursalIds: Array.from({ length: 21 }, () => SUCURSAL) }, AHORA),
    ).toEqual({ ok: false, error: "IDENTIFICADOR_INVALIDO" });
  });
});

describe("leerAnticipo con porcentajes", () => {
  const leer = (porcentajes: unknown, extra: Record<string, unknown> = {}) =>
    leerAnticipo({ ...base, reparto: porcentajes, ...extra }, AHORA);

  it("normaliza a dos decimales, ordena por sucursal y saca las sucursales de ahí", () => {
    const r = leer([
      { sucursalId: SUCURSAL, porcentaje: "40" },
      { sucursalId: A, porcentaje: "60.5" },
    ]);
    expect(r).toMatchObject({ ok: false });
    expect(
      leer([
        { sucursalId: SUCURSAL, porcentaje: "40" },
        { sucursalId: A, porcentaje: "60" },
      ]),
    ).toMatchObject({
      ok: true,
      valor: {
        sucursalIds: [A, SUCURSAL],
        porcentajes: [
          { sucursalId: A, porcentaje: "60.00" },
          { sucursalId: SUCURSAL, porcentaje: "40.00" },
        ],
      },
    });
  });

  it("sin porcentajes el pedido es el de siempre (porcentajes en null)", () => {
    expect(leerAnticipo({ ...base, sucursalIds: [A] }, AHORA)).toMatchObject({
      ok: true,
      valor: { sucursalIds: [A], porcentajes: null },
    });
    expect(leer(null)).toMatchObject({ ok: true, valor: { porcentajes: null } });
  });

  it("«sin sucursal» va sola y al 100: sin sucursales y con los porcentajes en null-sucursal", () => {
    expect(leer([{ sucursalId: null, porcentaje: "100" }])).toMatchObject({
      ok: true,
      valor: { sucursalIds: [], porcentajes: [{ sucursalId: null, porcentaje: "100.00" }] },
    });
  });

  it("rechaza lo que no suma 100, repetidos, vacíos, mal formados, «sin sucursal» combinada y porcentajes con sucursalIds", () => {
    const mal = "IMPUTACION_DE_PAGO_INVALIDA";
    for (const p of [
      [
        { sucursalId: A, porcentaje: "50" },
        { sucursalId: B, porcentaje: "49.99" },
      ],
      [
        { sucursalId: A, porcentaje: "50" },
        { sucursalId: A, porcentaje: "50" },
      ],
      [],
      "no es lista",
      [{ sucursalId: A, porcentaje: 100 }],
      [{ sucursalId: "x", porcentaje: "100" }],
      [{ sucursalId: A, porcentaje: "0" }],
      [{ sucursalId: A, porcentaje: "100.001" }],
      [
        { sucursalId: null, porcentaje: "50" },
        { sucursalId: A, porcentaje: "50" },
      ],
      Array.from({ length: 21 }, (_, i) => ({ sucursalId: A, porcentaje: String(i) })),
    ]) {
      expect(leer(p)).toEqual({ ok: false, error: mal });
    }
    expect(leer([{ sucursalId: A, porcentaje: "100" }], { sucursalIds: [A] })).toEqual({
      ok: false,
      error: mal,
    });
  });
});

describe("claves y huella", () => {
  it("las claves salen del pago y el orden: son estables y distintas por asiento, imputación y espejo", () => {
    const claves = [
      claveDelAsientoDelPagoACuenta(A, 1),
      claveDelAsientoDelPagoACuenta(A, 2),
      claveDelAsientoDelPagoACuenta(B, 1),
      claveDeLaImputacionDelPagoACuenta(A, 1),
      claveDelEspejoDelPagoACuenta(A, 1),
      claveDeLaDesimputacionDelPagoACuenta(A, 1, B),
      claveDeLaDesimputacionDelPagoACuenta(A, 1, C),
    ];
    expect(new Set(claves).size).toBe(claves.length);
    expect(claveDelAsientoDelPagoACuenta(A, 1)).toBe(claveDelAsientoDelPagoACuenta(A, 1));
    for (const clave of claves) expect(clave).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  });

  it("la huella no depende del orden de las imputaciones, pero cualquier dato distinto la cambia", () => {
    const leer = (extra: Record<string, unknown> = {}) => {
      const p = leerPagoACuenta({ ...base, ...extra }, AHORA);
      if (!p.ok) throw new Error("pedido inválido");
      return p.valor;
    };
    const huella = (
      pedido = leer(),
      extra: Partial<Parameters<typeof huellaDelPagoACuenta>[2]> = {},
    ) =>
      huellaDelPagoACuenta("declarar_pago_a_cuenta", pedido, {
        proveedorId: A,
        modo: "IMPUTACIONES",
        salida: null,
        imputaciones: [],
        sucursalIds: [],
        ...extra,
      });
    const i1 = { comprobanteId: B, importe: "1.00" };
    const i2 = { comprobanteId: C, importe: "2.00" };
    expect(huella(leer(), { imputaciones: [i1, i2] })).toBe(
      huella(leer(), { imputaciones: [i2, i1] }),
    );
    expect(huella()).toMatch(/^[0-9a-f]{64}$/);
    const distintas = new Set([
      huella(),
      huella(leer(), { proveedorId: B }),
      huella(leer(), { modo: "LO_MAS_ANTIGUO" }),
      huella(leer(), { imputaciones: [i1] }),
      huella(leer(), { sucursalIds: [SUCURSAL] }),
      huella(leer(), { porcentajes: [{ sucursalId: SUCURSAL, porcentaje: "100.00" }] }),
      huella(leer(), { salida: { cajaId: A, motivo: "Pago" } }),
      huella(leer({ fechaDePago: "2026-10-10" })),
      huella(leer({ medios: [{ medio: "QR", importe: "900.00" }] })),
      huella(leer({ retenciones: [{ tipo: "IVA", importe: "10.00" }] })),
      huella(leer({ retenciones: [{ tipo: "IVA", importe: "10.00", referencia: "x" }] })),
    ]);
    expect(distintas.size).toBe(11);
    // Sin porcentajes informados (ausentes o `null`) la huella es la de siempre.
    expect(huella(leer(), { porcentajes: null })).toBe(huella());
    expect(huella(leer(), { porcentajes: [] })).toBe(huella());
    expect(
      huellaDelPagoACuenta("registrar_anticipo", leer(), {
        proveedorId: A,
        modo: "IMPUTACIONES",
        salida: null,
        imputaciones: [],
        sucursalIds: [],
      }),
    ).not.toBe(huella());
  });
});

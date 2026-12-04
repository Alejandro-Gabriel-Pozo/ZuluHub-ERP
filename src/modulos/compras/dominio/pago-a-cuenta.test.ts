import { describe, expect, it } from "vitest";
import {
  claveDeLaDesimputacionDelPagoACuenta,
  claveDeLaImputacionDelPagoACuenta,
  claveDelAsientoDelPagoACuenta,
  claveDelEspejoDelPagoACuenta,
  huellaDelPagoACuenta,
  leerAnticipo,
  leerPagoACuenta,
  ordenDeLaRetencion,
  repartirElPagoACuenta,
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

describe("repartirElPagoACuenta", () => {
  const reparto = (
    transferido: bigint,
    retenciones: bigint[],
    cargos: { id: string; pendiente: bigint; pedido: bigint }[],
  ) =>
    repartirElPagoACuenta({
      transferido,
      retenciones,
      cargos: cargos.map((c) => ({
        comprobanteId: c.id,
        pendiente: c.pendiente,
        pedido: c.pedido,
      })),
    });

  it("transferido 90.000 + retención 10.000 cancela una factura de 100.000: el pago imputa 90.000 y la retención 10.000", () => {
    const r = reparto(
      9_000_000n,
      [1_000_000n],
      [{ id: A, pendiente: 10_000_000n, pedido: 10_000_000n }],
    );
    expect(r).toEqual({
      ok: true,
      valor: {
        imputado: [{ comprobanteId: A, importe: 10_000_000n }],
        delPago: 9_000_000n,
        excedente: 0n,
        retencionAbierta: 0n,
        asignaciones: [
          { orden: 1, comprobanteId: A, importe: 9_000_000n },
          { orden: ordenDeLaRetencion(1), comprobanteId: A, importe: 1_000_000n },
        ],
      },
    });
  });

  it("cada factura se llena de a una con los asientos en orden y un asiento puede cubrir varias facturas", () => {
    const r = reparto(
      500n,
      [300n, 200n],
      [
        { id: A, pendiente: 600n, pedido: 600n },
        { id: B, pendiente: 400n, pedido: 400n },
      ],
    );
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.valor.asignaciones).toEqual([
      { orden: 1, comprobanteId: A, importe: 500n },
      { orden: 11, comprobanteId: A, importe: 100n },
      { orden: 11, comprobanteId: B, importe: 200n },
      { orden: 12, comprobanteId: B, importe: 200n },
    ]);
    expect(r.valor.excedente).toBe(0n);
  });

  it("lo que pide de más una factura se topa con lo pendiente y el resto queda a favor del proveedor, descontado de lo transferido", () => {
    const r = reparto(1_000n, [], [{ id: A, pendiente: 400n, pedido: 1_000n }]);
    expect(r).toMatchObject({
      ok: true,
      valor: {
        delPago: 400n,
        excedente: 600n,
        retencionAbierta: 0n,
        imputado: [{ comprobanteId: A, importe: 400n }],
      },
    });
  });

  it("una factura sin pendiente (ya cancelada por otro pago) recibe cero y todo va a crédito", () => {
    const r = reparto(1_000n, [], [{ id: A, pendiente: 0n, pedido: 1_000n }]);
    expect(r).toMatchObject({
      ok: true,
      valor: { imputado: [], delPago: 0n, excedente: 1_000n, asignaciones: [] },
    });
  });

  it("si lo que sobra supera lo transferido, el resto es de las retenciones y queda abierto", () => {
    const r = reparto(100n, [900n], [{ id: A, pendiente: 300n, pedido: 300n }]);
    expect(r).toMatchObject({
      ok: true,
      valor: {
        delPago: 0n,
        excedente: 100n,
        retencionAbierta: 600n,
        asignaciones: [{ orden: 11, comprobanteId: A, importe: 300n }],
      },
    });
  });

  it("sin facturas, todo lo transferido es excedente; imputar más de lo cancelado es un error", () => {
    expect(reparto(700n, [50n], [])).toMatchObject({
      ok: true,
      valor: { delPago: 0n, excedente: 700n, retencionAbierta: 50n },
    });
    expect(reparto(100n, [], [{ id: A, pendiente: 500n, pedido: 101n }])).toEqual({
      ok: false,
      error: "IMPUTACIONES_EXCEDEN_LO_CANCELADO",
    });
    expect(
      reparto(
        100n,
        [50n],
        [
          { id: A, pendiente: 500n, pedido: 100n },
          { id: B, pendiente: 500n, pedido: 51n },
        ],
      ),
    ).toEqual({ ok: false, error: "IMPUTACIONES_EXCEDEN_LO_CANCELADO" });
  });

  it("lo cancelado siempre es lo imputado más el excedente (sin perder un centavo)", () => {
    for (const [t, rs, cs] of [
      [
        1_001n,
        [333n, 1n],
        [
          { id: A, pendiente: 700n, pedido: 700n },
          { id: B, pendiente: 5n, pedido: 5n },
          { id: C, pendiente: 900n, pedido: 100n },
        ],
      ],
      [1n, [], [{ id: A, pendiente: 1n, pedido: 1n }]],
    ] as const) {
      const r = reparto(t, [...rs], [...cs]);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const imputado = r.valor.imputado.reduce((a, x) => a + x.importe, 0n);
      const asignado = r.valor.asignaciones.reduce((a, x) => a + x.importe, 0n);
      expect(imputado).toBe(asignado);
      expect(imputado + r.valor.excedente + r.valor.retencionAbierta).toBe(
        t + rs.reduce((a, x) => a + x, 0n),
      );
    }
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

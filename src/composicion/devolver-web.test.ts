import { describe, expect, it, vi } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  anularLaDevolucion,
  datosDeLaHojaDeDevolver,
  devolverLoCobrado,
  type DependenciasDeDevolverWeb,
} from "./devolver-web";

/**
 * Devolver lo cobrado de un ticket y anular la devolución en la composición, con lo que devuelven los casos de uso y las consultas simulado: la caja y la sucursal las pone el SERVIDOR (nunca el pedido),
 * sin una caja abierta no se llama al caso de uso, cada rechazo sale como el genérico y repetir un pedido ya hecho sale como lo hecho. Con la base de verdad (tope, concurrencia, idempotencia):
 * `test/integracion/caja-devolucion.test.ts`.
 */

const CONTEXTO = { empresaId: "empresa-1", personaId: "persona-1" } as unknown as ContextoOperativo;
const SUCURSAL = "5e1f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const CAJA = "00000000-0000-4000-8000-0000000000c1";
const COBRANZA = "00000000-0000-4000-8000-0000000000b1";
const MEDIO = "00000000-0000-4000-8000-0000000000e1";
const CUENTA = "00000000-0000-4000-8000-0000000000f1";
const DEVOLUCION = "00000000-0000-4000-8000-0000000000d1";
const CLAVE = "00000000-0000-4000-8000-0000000000a1";
const P1 = "00000000-0000-4000-8000-000000000001";
const pesos = (monto: string) => ({ moneda: "ARS", monto });
const GENERICO = "CAJA_ACCION_NO_PERMITIDA";

const abierta = {
  cajaId: CAJA,
  nombre: "Caja principal",
  estado: "ABIERTA",
  jornadaVencida: false,
} as const;
const estadoDe = (cajas: readonly unknown[], jornada = "ABIERTA") =>
  ok({ cajas, jornadaActual: { estado: jornada } });

function armar(cambios: Partial<Record<string, unknown>> = {}) {
  const f = {
    devolverDinero: vi.fn(() =>
      Promise.resolve(
        cambios["devolver"] ??
          ok({
            devolucionId: DEVOLUCION,
            actos: [],
            quedaPorDevolver: pesos("3000.00"),
            yaExistia: false,
          }),
      ),
    ),
    devolverDineroSinNotaDeCredito: vi.fn(() =>
      Promise.resolve(
        ok({
          devolucionId: DEVOLUCION,
          actos: [],
          quedaPorDevolver: pesos("3000.00"),
          yaExistia: false,
        }),
      ),
    ),
    anularDevolucion: vi.fn(() =>
      Promise.resolve(
        cambios["anular"] ??
          ok({ anulaciones: ["m1"], quedaPorDevolver: pesos("10000.00"), yaExistia: false }),
      ),
    ),
    estadoDeLaCaja: vi.fn(() => Promise.resolve(cambios["estado"] ?? estadoDe([abierta]))),
    cobrosDevolublesDeUnOrigen: vi.fn(() =>
      Promise.resolve(
        cambios["cobros"] ??
          ok({
            devoluciones: [
              {
                devolucionId: DEVOLUCION,
                importe: pesos("7000.00"),
                motivo: "Error de cobro",
                registradoEn: "2026-11-30T15:00:00.000Z",
                registradoPor: P1,
                anulada: false,
                porMedio: [
                  { medioDePagoId: MEDIO, cuentaDeCobroId: CUENTA, importe: pesos("7000.00") },
                ],
              },
            ],
            cobradoPorMedio: [
              { medioDePagoId: MEDIO, cuentaDeCobroId: CUENTA, importe: pesos("10000.00") },
            ],
            yaDevuelto: pesos("7000.00"),
            quedaPorDevolver: pesos("3000.00"),
            restoPorMedio: [
              { medioDePagoId: MEDIO, cuentaDeCobroId: CUENTA, importe: pesos("3000.00") },
            ],
            mediosCobrados: [MEDIO],
          }),
      ),
    ),
    listarMediosDePago: vi.fn(() =>
      Promise.resolve(
        cambios["medios"] ??
          ok({ medios: [{ id: MEDIO, tipo: "TRANSFERENCIA", nombre: null, activo: true }] }),
      ),
    ),
    listarCuentasDeCobro: vi.fn(() =>
      Promise.resolve(
        cambios["cuentas"] ?? ok({ cuentas: [{ id: CUENTA, nombre: "Banco Río", activa: true }] }),
      ),
    ),
    personasParaMostrar: vi.fn(() =>
      Promise.resolve(cambios["personas"] ?? ok(new Map([[P1, "gerente@hotel.test"]]))),
    ),
  };
  const registrados: string[] = [];
  const d = {
    casosDeUso: () => f,
    consultas: () => f,
    consultasDeIdentidad: () => f,
    respuesta: {
      registrar: (x: string) => registrados.push(x),
      azar: () => new Uint8Array([9, 9, 9, 9]),
    },
  } as unknown as DependenciasDeDevolverWeb;
  return { d, f, registrados };
}

const pedido = (mas: Record<string, unknown> = {}) => ({
  claveIdempotencia: CLAVE,
  cobranzaId: COBRANZA,
  lineas: [{ medioDePagoId: MEDIO, cuentaDeCobroId: CUENTA, importe: "7000.00" }],
  motivo: "Error de cobro",
  ...mas,
});
const codigo = (r: { ok: boolean; error?: { codigo: string } }) => (r.ok ? null : r.error?.codigo);

describe("la hoja de devolver", () => {
  it("arma lo cobrado por medio con sus nombres, lo que queda y las devoluciones con el correo; el id de persona no sale", async () => {
    const { d } = armar();
    const r = await datosDeLaHojaDeDevolver(d, CONTEXTO, { cobranzaId: COBRANZA });
    expect(r).toEqual({
      ok: true,
      dato: {
        cobranzaId: COBRANZA,
        caja: null,
        medios: [
          { medioDePagoId: MEDIO, medioTipo: "TRANSFERENCIA", medioNombre: null, cuentas: [] },
        ],
        resto: [
          {
            medioDePagoId: MEDIO,
            cuentaDeCobroId: CUENTA,
            medioTipo: "TRANSFERENCIA",
            medioNombre: null,
            cuentaNombre: "Banco Río",
            importe: pesos("3000.00"),
          },
        ],
        lineas: [
          {
            medioDePagoId: MEDIO,
            cuentaDeCobroId: CUENTA,
            medioTipo: "TRANSFERENCIA",
            medioNombre: null,
            cuentaNombre: "Banco Río",
            cobrado: pesos("10000.00"),
          },
        ],
        yaDevuelto: pesos("7000.00"),
        quedaPorDevolver: pesos("3000.00"),
        devoluciones: [
          {
            devolucionId: DEVOLUCION,
            importe: pesos("7000.00"),
            motivo: "Error de cobro",
            registradaEn: "2026-11-30T15:00:00.000Z",
            registradaPor: "gerente@hotel.test",
            anulada: false,
            porMedio: [
              {
                medioTipo: "TRANSFERENCIA",
                medioNombre: null,
                cuentaNombre: "Banco Río",
                importe: pesos("7000.00"),
              },
            ],
          },
        ],
      },
    });
    expect(JSON.stringify(r)).not.toContain(P1);
  });

  it("el medio dado de baja de una devolución se escribe igual, aunque no se ofrezca para devolver", async () => {
    const { d } = armar({
      medios: ok({
        medios: [{ id: MEDIO, tipo: "TRANSFERENCIA", nombre: "Banco viejo", activo: false }],
      }),
    });
    const r = await datosDeLaHojaDeDevolver(d, CONTEXTO, { cobranzaId: COBRANZA });
    expect(r.ok && r.dato.medios).toEqual([]);
    expect(r.ok && r.dato.devoluciones[0]?.porMedio[0]?.medioNombre).toBe("Banco viejo");
  });

  it("sin permiso para mirar la caja no sale ninguna devolución ni su medio", async () => {
    const { d, f } = armar({ cobros: { ok: false, error: "SIN_PERMISO" } });
    const r = await datosDeLaHojaDeDevolver(d, CONTEXTO, { cobranzaId: COBRANZA });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("porMedio");
    expect(f.listarMediosDePago).not.toHaveBeenCalled();
  });

  it("VFCP-10: ofrece los medios ACTIVOS con las cuentas activas de la sucursal de trabajo que cada medio admite; sin sucursal, sin cuentas", async () => {
    const medios = ok({
      medios: [
        { id: MEDIO, tipo: "TRANSFERENCIA", nombre: null, activo: true },
        { id: "m-inactivo", tipo: "QR", nombre: null, activo: false },
        { id: "m-efectivo", tipo: "EFECTIVO", nombre: "Caja chica", activo: true },
      ],
    });
    const cuentas = ok({
      cuentas: [
        {
          id: CUENTA,
          tipo: "CUENTA_BANCARIA",
          nombre: "Banco Río",
          sucursalId: SUCURSAL,
          activa: true,
        },
        {
          id: "c-otra-sucursal",
          tipo: "CUENTA_BANCARIA",
          nombre: "Otra",
          sucursalId: "otra",
          activa: true,
        },
        {
          id: "c-inactiva",
          tipo: "CUENTA_BANCARIA",
          nombre: "Vieja",
          sucursalId: SUCURSAL,
          activa: false,
        },
        {
          id: "c-terminal",
          tipo: "TERMINAL",
          nombre: "Posnet",
          sucursalId: SUCURSAL,
          activa: true,
        },
      ],
    });
    const x = armar({ medios, cuentas });
    const r = await datosDeLaHojaDeDevolver(x.d, CONTEXTO, { cobranzaId: COBRANZA }, SUCURSAL);
    expect(r.ok && r.dato.medios).toEqual([
      {
        medioDePagoId: MEDIO,
        medioTipo: "TRANSFERENCIA",
        medioNombre: null,
        cuentas: [{ cuentaDeCobroId: CUENTA, nombre: "Banco Río" }],
      },
      {
        medioDePagoId: "m-efectivo",
        medioTipo: "EFECTIVO",
        medioNombre: "Caja chica",
        cuentas: [],
      },
    ]);
    const sin = armar({ medios, cuentas });
    const s = await datosDeLaHojaDeDevolver(sin.d, CONTEXTO, { cobranzaId: COBRANZA }, null);
    expect(s.ok && s.dato.medios.every((m) => m.cuentas.length === 0)).toBe(true);
  });

  it("VFCP-9: con la sucursal de trabajo trae la ÚNICA caja abierta con su nombre; sin sucursal, sin caja, con más de una o sin poder leer, la caja es null; un resto ambiguo sale null", async () => {
    const con = armar();
    const a = await datosDeLaHojaDeDevolver(con.d, CONTEXTO, { cobranzaId: COBRANZA }, SUCURSAL);
    expect(a.ok && a.dato.caja).toEqual({ cajaId: CAJA, nombre: "Caja principal" });
    expect(con.f.estadoDeLaCaja).toHaveBeenCalledWith(CONTEXTO, { sucursalId: SUCURSAL });
    const sin = armar();
    await datosDeLaHojaDeDevolver(sin.d, CONTEXTO, { cobranzaId: COBRANZA }, null);
    expect(sin.f.estadoDeLaCaja).not.toHaveBeenCalled();
    for (const estado of [
      estadoDe([]),
      estadoDe([abierta, { ...abierta, cajaId: "otra" }]),
      estadoDe([abierta], "CERRADA"),
      err("SIN_PERMISO"),
    ]) {
      const x = armar({ estado });
      const r = await datosDeLaHojaDeDevolver(x.d, CONTEXTO, { cobranzaId: COBRANZA }, SUCURSAL);
      expect(r.ok && r.dato.caja).toBeNull();
    }
    const ambiguo = armar({
      cobros: ok({
        devoluciones: [],
        cobradoPorMedio: [],
        yaDevuelto: pesos("0.00"),
        quedaPorDevolver: pesos("0.00"),
        restoPorMedio: null,
        mediosCobrados: [],
      }),
    });
    const b = await datosDeLaHojaDeDevolver(
      ambiguo.d,
      CONTEXTO,
      { cobranzaId: COBRANZA },
      SUCURSAL,
    );
    expect(b.ok && b.dato.resto).toBeNull();
  });

  it("sin permiso para ver personas la hoja sale igual con el correo en null; otro fallo no se esconde", async () => {
    const sinPermiso = armar({ personas: err("SIN_PERMISO") });
    const a = await datosDeLaHojaDeDevolver(sinPermiso.d, CONTEXTO, { cobranzaId: COBRANZA });
    expect(a.ok && a.dato.devoluciones[0]?.registradaPor).toBeNull();
    const roto = armar({ personas: err({ codigo: "ERROR_DE_BASE" }) });
    const b = await datosDeLaHojaDeDevolver(roto.d, CONTEXTO, { cobranzaId: COBRANZA });
    expect(b.ok).toBe(false);
  });

  it("una cobranza que no existe o un pedido mal formado es el genérico y no lee nada más", async () => {
    const { d, f } = armar({ cobros: err("COBRANZA_NO_ENCONTRADA") });
    expect(codigo(await datosDeLaHojaDeDevolver(d, CONTEXTO, { cobranzaId: COBRANZA }))).toBe(
      GENERICO,
    );
    expect(f.listarMediosDePago).not.toHaveBeenCalled();
    const malo = armar();
    expect(codigo(await datosDeLaHojaDeDevolver(malo.d, CONTEXTO, { cobranzaId: "x" }))).toBe(
      GENERICO,
    );
    expect(malo.f.cobrosDevolublesDeUnOrigen).not.toHaveBeenCalled();
  });
});

describe("devolver lo cobrado", () => {
  it("manda al caso de uso la ÚNICA caja abierta de la sucursal del servidor, con el importe en pesos", async () => {
    const { d, f } = armar();
    const r = await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido());
    expect(r).toEqual({
      ok: true,
      dato: {
        devolucionId: DEVOLUCION,
        quedaPorDevolver: pesos("3000.00"),
        yaExistia: false,
      },
    });
    expect(f.estadoDeLaCaja).toHaveBeenCalledWith(CONTEXTO, { sucursalId: SUCURSAL });
    expect(f.devolverDinero).toHaveBeenCalledWith(CONTEXTO, {
      claveDeIdempotencia: CLAVE,
      cobranzaId: COBRANZA,
      cajaId: CAJA,
      lineas: [{ medioDePagoId: MEDIO, cuentaDeCobroId: CUENTA, importe: pesos("7000.00") }],
      motivo: "Error de cobro",
    });
  });

  it("C2: solo con la marca en `true` va por el caso de uso de la excepción (el que exige su permiso); sin marca o en `false`, por el común", async () => {
    const { d, f } = armar();
    await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido());
    await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido({ sinNotaDeCredito: false }));
    expect(f.devolverDineroSinNotaDeCredito).not.toHaveBeenCalled();
    expect(f.devolverDinero).toHaveBeenCalledTimes(2);
    await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido({ sinNotaDeCredito: true }));
    expect(f.devolverDinero).toHaveBeenCalledTimes(2);
    expect(f.devolverDineroSinNotaDeCredito).toHaveBeenCalledTimes(1);
    expect(f.devolverDineroSinNotaDeCredito).toHaveBeenCalledWith(
      CONTEXTO,
      expect.objectContaining({ claveDeIdempotencia: CLAVE, cajaId: CAJA }),
    );
  });

  it("la caja, la sucursal y la moneda del pedido no se leen: un campo que no declara rechaza el pedido entero", async () => {
    for (const extra of [
      { cajaId: CAJA },
      { sucursalId: SUCURSAL },
      { empresaId: "otra" },
      { lineas: [{ medioDePagoId: MEDIO, cuentaDeCobroId: null, importe: "1.00", moneda: "USD" }] },
    ]) {
      const { d, f } = armar();
      expect(codigo(await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido(extra)))).toBe(GENERICO);
      expect(f.devolverDinero).not.toHaveBeenCalled();
    }
  });

  it("un importe con signo o con letras se rechaza antes de llegar al caso de uso", async () => {
    for (const importe of ["-1.00", "1e3", " 5", "1,5", ""]) {
      const { d, f } = armar();
      const lineas = [{ medioDePagoId: MEDIO, cuentaDeCobroId: null, importe }];
      expect(codigo(await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido({ lineas })))).toBe(
        GENERICO,
      );
      expect(f.devolverDinero).not.toHaveBeenCalled();
    }
  });

  it("sin caja abierta, con dos abiertas, en cierre o con el día cerrado: el genérico y NO se llama al caso de uso", async () => {
    const casos = [
      estadoDe([{ cajaId: CAJA, estado: "SIN_SESION", jornadaVencida: false }]),
      estadoDe([abierta, { ...abierta, cajaId: "00000000-0000-4000-8000-0000000000c2" }]),
      estadoDe([{ cajaId: CAJA, estado: "EN_CIERRE", jornadaVencida: false }]),
      estadoDe([abierta], "EN_AUDITORIA"),
      estadoDe([{ ...abierta, jornadaVencida: true }]),
      estadoDe([]),
    ];
    for (const estado of casos) {
      const { d, f } = armar({ estado });
      expect(codigo(await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido()))).toBe(GENERICO);
      expect(f.devolverDinero).not.toHaveBeenCalled();
    }
  });

  it("devolver más de lo que queda lo dice, sin el genérico", async () => {
    const { d } = armar({ devolver: err("DEVOLUCION_SUPERA_LO_COBRADO") });
    expect(codigo(await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido()))).toBe(
      "CAJA_DEVOLUCION_SUPERA_LO_COBRADO",
    );
  });

  it("cada rechazo del negocio sale como el genérico: otra sucursal, clave reutilizada, sesión en cierre", async () => {
    for (const rechazo of ["COBRANZA_DE_OTRA_SUCURSAL", "CLAVE_REUTILIZADA", "SESION_EN_CIERRE"]) {
      const { d } = armar({ devolver: err(rechazo) });
      expect(codigo(await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido()))).toBe(GENERICO);
    }
  });

  it("REPETICIÓN: el mismo pedido dos veces con la misma clave manda la misma clave las dos veces y la repetida sale como lo hecho", async () => {
    const { d, f } = armar();
    f.devolverDinero
      .mockResolvedValueOnce(
        ok({
          devolucionId: DEVOLUCION,
          actos: [],
          quedaPorDevolver: pesos("3000.00"),
          yaExistia: false,
        }),
      )
      .mockResolvedValueOnce(
        ok({
          devolucionId: DEVOLUCION,
          actos: [],
          quedaPorDevolver: pesos("3000.00"),
          yaExistia: true,
        }),
      );
    const a = await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido());
    const b = await devolverLoCobrado(d, CONTEXTO, SUCURSAL, pedido());
    expect(a.ok && a.dato.yaExistia).toBe(false);
    expect(b.ok && b.dato.yaExistia).toBe(true);
    expect(
      f.devolverDinero.mock.calls.map(
        (c) => (c as unknown as [unknown, { claveDeIdempotencia: string }])[1].claveDeIdempotencia,
      ),
    ).toEqual([CLAVE, CLAVE]);
  });
});

describe("anular la devolución", () => {
  it("manda la clave, la devolución y el motivo; la sucursal no viaja (la valida el caso de uso contra lo guardado)", async () => {
    const { d, f } = armar();
    const r = await anularLaDevolucion(d, CONTEXTO, {
      claveIdempotencia: CLAVE,
      devolucionId: DEVOLUCION,
      motivo: "Se cargó mal",
    });
    expect(r).toEqual({
      ok: true,
      dato: { quedaPorDevolver: pesos("10000.00"), yaExistia: false },
    });
    expect(f.anularDevolucion).toHaveBeenCalledWith(CONTEXTO, {
      claveDeIdempotencia: CLAVE,
      devolucionId: DEVOLUCION,
      motivo: "Se cargó mal",
    });
  });

  it("un campo de más, un id mal formado o un rechazo es el genérico; ya anulada con otra clave también", async () => {
    const a = armar();
    expect(
      codigo(
        await anularLaDevolucion(a.d, CONTEXTO, {
          claveIdempotencia: CLAVE,
          devolucionId: DEVOLUCION,
          motivo: "x",
          sucursalId: SUCURSAL,
        }),
      ),
    ).toBe(GENERICO);
    expect(
      codigo(
        await anularLaDevolucion(a.d, CONTEXTO, {
          claveIdempotencia: CLAVE,
          devolucionId: "no",
          motivo: "x",
        }),
      ),
    ).toBe(GENERICO);
    expect(a.f.anularDevolucion).not.toHaveBeenCalled();
    const b = armar({ anular: err("DEVOLUCION_YA_ANULADA") });
    expect(
      codigo(
        await anularLaDevolucion(b.d, CONTEXTO, {
          claveIdempotencia: CLAVE,
          devolucionId: DEVOLUCION,
          motivo: "x",
        }),
      ),
    ).toBe(GENERICO);
  });
});

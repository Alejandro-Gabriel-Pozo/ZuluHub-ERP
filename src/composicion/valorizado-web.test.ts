import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import { valorizadoDelDeposito, type DependenciasDeValorizadoWeb } from "./valorizado-web";

/** La pestaña «Valorizado» con el módulo simulado: qué pide la composición y qué sale hacia la pantalla. Contra la base real, `test/integracion/stock-valorizado.test.ts`. */
const SUC = "11111111-1111-4111-8111-111111111111";
const D1 = "22222222-2222-4222-8222-222222222222";
const D2 = "33333333-3333-4333-8333-333333333333";
const A1 = "66666666-6666-4666-8666-666666666666";
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;
const GENERICO = "STOCK_ACCION_NO_PERMITIDA";

const fila = (cambios: Record<string, unknown> = {}) => ({
  articuloId: A1,
  nombre: "Queso",
  unidadId: "KG",
  depositoId: D1,
  existencia: "10.0000",
  costoUnitario: "5.500000",
  valor: "55.00",
  cantidadSinCosto: "0.0000",
  ...cambios,
});

const montar = (valorizado?: () => unknown) => {
  const llamadas: { que: string; entrada: unknown }[] = [];
  const registrados: string[] = [];
  const d = {
    consultas: () => ({
      listarDepositos: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "depositos", entrada });
        return Promise.resolve(
          ok([
            { id: D1, nombre: "Salón", activo: true },
            { id: D2, nombre: "Cámara", activo: true },
            { id: "44444444-4444-4444-8444-444444444444", nombre: "Viejo", activo: false },
          ]),
        );
      },
      existenciasValorizadas: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "valorizado", entrada });
        return Promise.resolve(
          (
            valorizado ??
            (() =>
              ok({
                moneda: "ARS",
                valorTotal: "55.00",
                paresConUnidadesSinCosto: 0,
                filas: [fila()],
                siguiente: null,
              }))
          )(),
        );
      },
    }),
    respuesta: { registrar: (detalle: string) => registrados.push(detalle) },
  } as unknown as DependenciasDeValorizadoWeb;
  return { d, llamadas, registrados };
};
const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
  r.ok ? "OK" : (r.error?.codigo ?? "?");

describe("valorizadoDelDeposito", () => {
  it("sin depósito pedido toma el primero de la sucursal, pide solo ese y devuelve importes como texto", async () => {
    const { d, llamadas } = montar();
    const r = await valorizadoDelDeposito(d, contexto, SUC, {});
    expect(r).toEqual({
      ok: true,
      dato: {
        depositos: [
          { id: D1, nombre: "Salón" },
          { id: D2, nombre: "Cámara" },
        ],
        depositoId: D1,
        moneda: "ARS",
        valorTotal: "55.00",
        paresConUnidadesSinCosto: 0,
        filas: [
          {
            articuloId: A1,
            nombre: "Queso",
            unidadId: "KG",
            existencia: "10.0000",
            costoUnitario: "5.500000",
            valor: "55.00",
            cantidadSinCosto: "0.0000",
          },
        ],
        siguiente: null,
      },
    });
    expect(llamadas.find((x) => x.que === "depositos")?.entrada).toEqual({ sucursalId: SUC });
    expect(llamadas.find((x) => x.que === "valorizado")?.entrada).toEqual({
      depositoId: D1,
      despuesDe: undefined,
    });
  });

  it("lo que no tiene costo sale con valor y costo en null, nunca como cero", async () => {
    const { d } = montar(() =>
      ok({
        moneda: "ARS",
        valorTotal: "0.00",
        paresConUnidadesSinCosto: 1,
        filas: [fila({ costoUnitario: null, valor: null, cantidadSinCosto: "10.0000" })],
        siguiente: null,
      }),
    );
    const r = await valorizadoDelDeposito(d, contexto, SUC, {});
    if (!r.ok) throw new Error("debía salir");
    expect(r.dato.filas[0]).toMatchObject({
      costoUnitario: null,
      valor: null,
      cantidadSinCosto: "10.0000",
    });
    expect(r.dato.paresConUnidadesSinCosto).toBe(1);
  });

  it("un depósito que no es de la sucursal (o está inactivo) es el genérico y no consulta importes", async () => {
    const { d, llamadas, registrados } = montar();
    for (const depositoId of [
      "55555555-5555-4555-8555-555555555555",
      "44444444-4444-4444-8444-444444444444",
    ]) {
      expect(codigoDe(await valorizadoDelDeposito(d, contexto, SUC, { depositoId }))).toBe(
        GENERICO,
      );
    }
    expect(llamadas.some((x) => x.que === "valorizado")).toBe(false);
    // Nada inesperado: solo, a lo sumo, el motivo interno del rechazo (DEC-PAN-122).
    expect(registrados.filter((x) => !x.startsWith("[rechazo]"))).toHaveLength(0);
    expect((await valorizadoDelDeposito(d, contexto, SUC, { depositoId: D2 })).ok).toBe(true);
  });

  it("lo que no es un identificador o un cursor roto (o con campos de más) son el genérico y no consultan", async () => {
    const { d, llamadas } = montar();
    for (const crudo of [
      { depositoId: "x" },
      { despues: "no-es-un-cursor" },
      {
        despues: Buffer.from(JSON.stringify({ nombreClave: "a", extra: 1 })).toString("base64url"),
      },
    ]) {
      expect(codigoDe(await valorizadoDelDeposito(d, contexto, SUC, crudo))).toBe(GENERICO);
    }
    expect(llamadas.some((x) => x.que === "valorizado")).toBe(false);
  });

  it("sin permiso (lo decide la consulta en el servidor) sale rechazado y sin datos", async () => {
    const { d } = montar(() => err("SIN_PERMISO"));
    const r = await valorizadoDelDeposito(d, contexto, SUC, {});
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("Queso");
  });

  it("la sucursal es la que pone el servidor: una que venga en el pedido no se usa", async () => {
    const { d, llamadas } = montar();
    await valorizadoDelDeposito(d, contexto, SUC, {
      sucursalId: "99999999-9999-4999-8999-999999999999",
    });
    expect(llamadas.find((x) => x.que === "depositos")?.entrada).toEqual({ sucursalId: SUC });
  });

  it("la página siguiente viaja como cursor opaco y vuelve a la consulta tal cual", async () => {
    const cursor = { nombreClave: "queso", articuloId: A1, depositoId: D1 };
    const { d, llamadas } = montar(() =>
      ok({
        moneda: "ARS",
        valorTotal: "55.00",
        paresConUnidadesSinCosto: 0,
        filas: [fila()],
        siguiente: cursor,
      }),
    );
    const primera = await valorizadoDelDeposito(d, contexto, SUC, {});
    if (!primera.ok || primera.dato.siguiente === null) throw new Error("debía haber otra página");
    expect(primera.dato.siguiente).not.toContain("queso");
    await valorizadoDelDeposito(d, contexto, SUC, { despues: primera.dato.siguiente });
    expect(llamadas.filter((x) => x.que === "valorizado")[1]?.entrada).toEqual({
      depositoId: D1,
      despuesDe: cursor,
    });
  });

  it("una sucursal sin depósitos sale vacía y no consulta importes", async () => {
    const { d, llamadas } = montar();
    const sinDepositos = {
      ...d,
      consultas: () => ({
        ...d.consultas(),
        listarDepositos: () => Promise.resolve(ok([])),
      }),
    } as unknown as DependenciasDeValorizadoWeb;
    const r = await valorizadoDelDeposito(sinDepositos, contexto, SUC, {});
    expect(r).toMatchObject({
      ok: true,
      dato: { depositos: [], depositoId: null, valorTotal: "0.00", filas: [] },
    });
    expect(llamadas.some((x) => x.que === "valorizado")).toBe(false);
  });
});

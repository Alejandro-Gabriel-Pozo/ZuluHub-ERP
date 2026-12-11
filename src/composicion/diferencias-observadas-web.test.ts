import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  diferenciasDeLaSucursal,
  type DependenciasDeDiferenciasWeb,
} from "./diferencias-observadas-web";

/** La pestaña «Diferencias observadas» con el módulo simulado: qué pide la composición y qué sale hacia la pantalla. Contra la base real, `test/integracion/stock-diferencia-observada.test.ts`. */
const SUC = "11111111-1111-4111-8111-111111111111";
const D1 = "22222222-2222-4222-8222-222222222222";
const D2 = "33333333-3333-4333-8333-333333333333";
const VIEJO = "44444444-4444-4444-8444-444444444444";
const A1 = "66666666-6666-4666-8666-666666666666";
// Las 04:30 UTC del 10/12/2026 son la 01:30 del 10 en Argentina: hoy es el 10 y el período por defecto arranca 41 días antes.
const contexto = {
  empresaId: "e1",
  ahora: new Date("2026-12-10T04:30:00Z"),
} as unknown as ContextoOperativo;
const GENERICO = "STOCK_ACCION_NO_PERMITIDA";

const periodo = (cambios: Record<string, unknown> = {}) => ({
  desde: "2026-12-01T12:00:00.000Z",
  hasta: "2026-12-08T12:00:00.000Z",
  fechaDesde: "2026-12-01",
  fechaHasta: "2026-12-08",
  duracionDias: 7,
  intervaloDistinto: false,
  existenciaInicial: "10.0000",
  comprasNetas: "0.0000",
  traspasosNetos: "0.0000",
  produccionNeta: "0.0000",
  consumoTeorico: "4.0000",
  ajustesManualesNetos: "0.0000",
  existenciaTeoricaFinal: "6.0000",
  contadaFinal: "5.0000",
  faltante: "1.0000",
  faltantePorDia: "0.1",
  porcentaje: "25.0",
  sinConsumoParaComparar: false,
  valor: "9.00",
  recetaCambio: false,
  afectaVariasRecetas: false,
  ventasSinReceta: null,
  unicoConDiferencia: true,
  libroCambioDespuesDelConteo: false,
  comparacion: null,
  ...cambios,
});

const fila = (cambios: Record<string, unknown> = {}) => ({
  sucursalId: SUC,
  depositoId: D1,
  articuloId: A1,
  nombre: "Queso",
  unidadId: "KILOGRAMO",
  estado: "CON_DATO",
  motivo: null,
  periodos: [periodo()],
  tendencia: null,
  factorObservado: null,
  recetaReal: null,
  posicionEnRanking: 1,
  ...cambios,
});

const montar = (diferencias?: () => unknown) => {
  const llamadas: { que: string; entrada: unknown }[] = [];
  const d = {
    consultas: () => ({
      listarDepositos: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "depositos", entrada });
        return Promise.resolve(
          ok([
            { id: D1, nombre: "Salón", activo: true },
            { id: D2, nombre: "Cámara", activo: true },
            { id: VIEJO, nombre: "Viejo", activo: false },
          ]),
        );
      },
      diferenciaObservadaPorIngrediente: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "diferencias", entrada });
        return Promise.resolve(
          (
            diferencias ??
            (() =>
              ok({
                estado: "LISTA",
                moneda: "ARS",
                filas: [fila(), fila({ depositoId: VIEJO, posicionEnRanking: 2 })],
              }))
          )(),
        );
      },
    }),
    respuesta: { registrar: () => undefined },
  } as unknown as DependenciasDeDiferenciasWeb;
  return { d, llamadas };
};
const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
  r.ok ? "OK" : (r.error?.codigo ?? "?");

describe("diferenciasDeLaSucursal", () => {
  it("dado ningún depósito ni período en el pedido, cuando se arma la pantalla, entonces pide todos los depósitos de la sucursal en las últimas 6 semanas de Argentina y nombra el depósito de cada fila", async () => {
    const { d, llamadas } = montar();
    const r = await diferenciasDeLaSucursal(d, contexto, SUC, {});
    if (!r.ok) throw new Error("debía salir");
    expect(llamadas.find((x) => x.que === "diferencias")?.entrada).toEqual({
      sucursalId: SUC,
      desde: "2026-10-30",
      hasta: "2026-12-10",
    });
    expect(r.dato).toMatchObject({
      depositos: [
        { id: D1, nombre: "Salón" },
        { id: D2, nombre: "Cámara" },
      ],
      depositoId: null,
      desde: "2026-10-30",
      hasta: "2026-12-10",
      moneda: "ARS",
    });
    // Un depósito que ya no está activo sigue nombrado en su fila (la diferencia existió), pero no se ofrece para elegir.
    expect(r.dato.filas.map((f) => f.deposito)).toEqual(["Salón", "Viejo"]);
    expect(r.dato.filas[0]).toMatchObject({
      nombre: "Queso",
      unidadId: "KILOGRAMO",
      sinDatoSuficiente: false,
      estable: false,
      recetaReal: null,
    });
    expect(r.dato.filas[0]?.periodos[0]).toMatchObject({
      faltante: "1.0000",
      porcentaje: "25.0",
      valor: "9.00",
      unicoConDiferencia: true,
    });
  });

  it("dado lo que la pantalla no muestra, cuando se arma, entonces no viaja (ni el sentido de la tendencia ni las ventas sin receta)", async () => {
    const { d } = montar();
    const r = await diferenciasDeLaSucursal(d, contexto, SUC, {});
    if (!r.ok) throw new Error("debía salir");
    expect(Object.keys(r.dato.filas[0] ?? {})).not.toContain("tendencia");
    expect(Object.keys(r.dato.filas[0]?.periodos[0] ?? {})).not.toContain("ventasSinReceta");
    expect(Object.keys(r.dato.filas[0]?.periodos[0] ?? {})).not.toContain("contadaFinal");
  });

  it("dado un depósito activo y un período, cuando se pide, entonces la consulta recibe ese depósito y esas fechas", async () => {
    const { d, llamadas } = montar();
    const r = await diferenciasDeLaSucursal(d, contexto, SUC, {
      depositoId: D2,
      desde: "2026-11-01",
      hasta: "2026-11-30",
    });
    expect(r.ok).toBe(true);
    expect(llamadas.find((x) => x.que === "diferencias")?.entrada).toEqual({
      sucursalId: SUC,
      depositoId: D2,
      desde: "2026-11-01",
      hasta: "2026-11-30",
    });
  });

  it("dado un depósito que no es de la sucursal o está inactivo, cuando se pide, entonces es el genérico y no consulta diferencias", async () => {
    const { d, llamadas } = montar();
    for (const depositoId of ["55555555-5555-4555-8555-555555555555", VIEJO])
      expect(codigoDe(await diferenciasDeLaSucursal(d, contexto, SUC, { depositoId }))).toBe(
        GENERICO,
      );
    expect(llamadas.some((x) => x.que === "diferencias")).toBe(false);
  });

  it("dado un período mal formado, al revés o con una sola fecha, cuando se pide, entonces el mal formado o al revés es el genérico y una sola fecha usa el período por defecto", async () => {
    const { d, llamadas } = montar();
    for (const crudo of [
      { desde: "2026-13-01", hasta: "2026-12-01" },
      { desde: "2026-12-05", hasta: "2026-12-01" },
      { desde: "01/12/2026", hasta: "2026-12-10" },
      { depositoId: "x" },
      { desde: "2026-12-01", hasta: "2026-12-10", otro: 1 },
    ])
      expect(
        codigoDe(await diferenciasDeLaSucursal(d, contexto, SUC, crudo)),
        JSON.stringify(crudo),
      ).toBe(GENERICO);
    expect(llamadas.some((x) => x.que === "diferencias")).toBe(false);
    expect((await diferenciasDeLaSucursal(d, contexto, SUC, { desde: "2026-12-01" })).ok).toBe(
      true,
    );
    expect(llamadas.find((x) => x.que === "diferencias")?.entrada).toMatchObject({
      desde: "2026-10-30",
      hasta: "2026-12-10",
    });
  });

  it("dado un mismo día como desde y hasta, cuando se pide, entonces se acepta", async () => {
    const { d } = montar();
    expect(
      (
        await diferenciasDeLaSucursal(d, contexto, SUC, {
          desde: "2026-12-08",
          hasta: "2026-12-08",
        })
      ).ok,
    ).toBe(true);
  });

  it("dado que la consulta rechaza el depósito o no hay permiso, cuando se pide, entonces sale rechazada y sin datos (el depósito ajeno, como el genérico)", async () => {
    for (const [respuesta, codigo] of [
      [() => ok({ estado: "RECHAZADA", motivo: "DEPOSITO_AJENO" }), GENERICO],
      [() => err("SIN_PERMISO"), "SIN_PERMISO"],
    ] as const) {
      const { d } = montar(respuesta);
      const r = await diferenciasDeLaSucursal(d, contexto, SUC, {});
      expect(codigoDe(r)).toBe(codigo);
      expect(Object.keys(r)).not.toContain("dato");
    }
  });

  it("dado una sucursal (o cualquier campo de más) en el pedido, cuando se pide, entonces es el genérico y solo se consulta la sucursal que pone el servidor", async () => {
    const { d, llamadas } = montar();
    expect(
      codigoDe(
        await diferenciasDeLaSucursal(d, contexto, SUC, {
          sucursalId: "99999999-9999-4999-8999-999999999999",
        }),
      ),
    ).toBe(GENERICO);
    expect(codigoDe(await diferenciasDeLaSucursal(d, contexto, SUC, {}))).toBe("OK");
    for (const x of llamadas) expect(x.entrada).toMatchObject({ sucursalId: SUC });
  });

  it("dado un artículo sin dato suficiente, una tendencia estable y una receta real, cuando se arma, entonces lo marca así", async () => {
    const { d } = montar(() =>
      ok({
        estado: "LISTA",
        moneda: "ARS",
        filas: [
          fila({
            tendencia: { sentido: "ESTABLE", puntos: "0.0", diferenciaPorDia: "0.0" },
            recetaReal: { cantidad: "0.1200", declarada: "0.1000", unidadId: "KILOGRAMO" },
          }),
          fila({ articuloId: D2, estado: "SIN_DATO_SUFICIENTE", periodos: [] }),
        ],
      }),
    );
    const r = await diferenciasDeLaSucursal(d, contexto, SUC, {});
    if (!r.ok) throw new Error("debía salir");
    expect(r.dato.filas.map((f) => [f.estable, f.sinDatoSuficiente])).toEqual([
      [true, false],
      [false, true],
    ]);
    expect(r.dato.filas[0]?.recetaReal).toEqual({
      cantidad: "0.1200",
      declarada: "0.1000",
      unidadId: "KILOGRAMO",
    });
  });

  it("dado solo la fecha hasta o ningún depósito, cuando se pide, entonces usa el período por defecto y la consulta no recibe un depósito vacío", async () => {
    const { d, llamadas } = montar();
    expect((await diferenciasDeLaSucursal(d, contexto, SUC, { hasta: "2026-12-01" })).ok).toBe(
      true,
    );
    expect(llamadas.find((x) => x.que === "diferencias")?.entrada).toStrictEqual({
      sucursalId: SUC,
      desde: "2026-10-30",
      hasta: "2026-12-10",
    });
  });

  it("dado un reloj sin fecha o en el primer día del calendario, cuando se pide sin período, entonces es el genérico y no consulta", async () => {
    const primerDia = new Date(0);
    primerDia.setUTCFullYear(1, 0, 10);
    primerDia.setUTCHours(12);
    for (const ahora of [new Date(Number.NaN), primerDia]) {
      const { d, llamadas } = montar();
      const r = await diferenciasDeLaSucursal(d, { ...contexto, ahora }, SUC, {});
      expect(codigoDe(r), String(ahora.getTime())).toBe(GENERICO);
      expect(llamadas).toEqual([]);
    }
  });

  it("dado que la lista de depósitos falla, cuando se pide, entonces sale ese error y no consulta diferencias", async () => {
    const { d, llamadas } = montar();
    const conFalla = {
      ...d,
      consultas: () => ({
        ...d.consultas(),
        listarDepositos: () => Promise.resolve(err("SIN_PERMISO")),
      }),
    } as unknown as DependenciasDeDiferenciasWeb;
    expect(codigoDe(await diferenciasDeLaSucursal(conFalla, contexto, SUC, {}))).toBe(
      "SIN_PERMISO",
    );
    expect(llamadas).toEqual([]);
  });
});

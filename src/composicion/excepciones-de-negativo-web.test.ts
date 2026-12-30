import { describe, expect, it } from "vitest";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  conAvisoDeNegativo,
  excepcionesDelDia,
  type DependenciasDeExcepcionesWeb,
  type DependenciasDelAvisoDeNegativo,
} from "./excepciones-de-negativo-web";

/** El reporte diario y el aviso del cierre con el módulo simulado: qué pide la composición, qué sale hacia la pantalla y que el aviso nunca rompe una venta. Contra la base real: `test/integracion/stock-excepciones-de-negativo.test.ts`. */
const SUC = "11111111-1111-4111-8111-111111111111";
const D1 = "22222222-2222-4222-8222-222222222222";
const EJEMPLAR = "55555555-5555-4555-8555-555555555555";
const contexto = {
  empresaId: "e1",
  ahora: new Date("2026-12-11T02:30:00Z"),
} as unknown as ContextoOperativo;

const fila = (cambios: Record<string, unknown> = {}) => ({
  movimientoId: "m1",
  nombre: "Papas",
  depositoId: D1,
  existenciaResultante: "-2.0000",
  ...cambios,
});

const montar = (
  lista: () => unknown = () => ok({ estado: "LISTA", fecha: "2026-12-10", filas: [fila()] }),
  depositos: () => unknown = () => ok([{ id: D1, nombre: "Cocina", activo: true }]),
  platos: () => unknown = () => ok([]),
) => {
  const llamadas: { que: string; entrada: unknown }[] = [];
  const registros: string[] = [];
  const d = {
    platosCompartidos: () => ({
      platosCompartidosAnulados: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "platos", entrada });
        return Promise.resolve(platos());
      },
    }),
    consultas: () => ({
      listarDepositos: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "depositos", entrada });
        return Promise.resolve(depositos());
      },
      excepcionesDeNegativoDelDia: (_c: unknown, entrada: unknown) => {
        llamadas.push({ que: "excepciones", entrada });
        return Promise.resolve(lista());
      },
    }),
    respuesta: { registrar: (detalle: string) => registros.push(detalle) },
  } as unknown as DependenciasDeExcepcionesWeb;
  return { d, llamadas, registros };
};

describe("excepcionesDelDia", () => {
  it("dado un día, cuando se arma, entonces pide los platos compartidos del MISMO día y sucursal y los entrega", async () => {
    const caso = { id: "c:r", ticketId: "t1", numero: 12, producto: "Gaseosa" };
    const { d, llamadas } = montar(undefined, undefined, () => ok([caso]));
    const r = await excepcionesDelDia(d, contexto, SUC, {});
    if (!r.ok) throw new Error("debía salir");
    expect(llamadas.find((x) => x.que === "platos")?.entrada).toStrictEqual({
      sucursalId: SUC,
      fecha: "2026-12-10",
    });
    expect(r.dato.platosCompartidos).toEqual([caso]);
  });

  it("dado que la lectura de los platos se rechaza, cuando se arma, entonces no sale el reporte como si no hubiera casos", async () => {
    const { d } = montar(undefined, undefined, () => err("SIN_PERMISO"));
    expect((await excepcionesDelDia(d, contexto, SUC, {})).ok).toBe(false);
  });

  it("dado ningún día en el pedido, cuando se arma, entonces deja que la consulta ponga la jornada de hoy de la sucursal (no calcula el día acá) y nombra el depósito de cada fila", async () => {
    const { d, llamadas } = montar();
    const r = await excepcionesDelDia(d, contexto, SUC, {});
    if (!r.ok) throw new Error("debía salir");
    // Sin día: la entrada lleva SOLO la sucursal (ni una `fecha: undefined`), así la consulta pone la jornada de hoy.
    expect(llamadas.find((x) => x.que === "excepciones")?.entrada).toStrictEqual({
      sucursalId: SUC,
    });
    // Los nombres de los depósitos salen de la lista de ESTA sucursal.
    expect(llamadas.find((x) => x.que === "depositos")?.entrada).toStrictEqual({ sucursalId: SUC });
    expect(r.dato).toEqual({
      platosCompartidos: [],
      fecha: "2026-12-10",
      filas: [
        {
          movimientoId: "m1",
          nombre: "Papas",
          depositoId: D1,
          deposito: "Cocina",
          existenciaResultante: "-2.0000",
        },
      ],
    });
  });

  it("dado un día pedido, cuando se arma, entonces lo respeta tal cual", async () => {
    const { d, llamadas } = montar(() => ok({ estado: "LISTA", fecha: "2026-12-01", filas: [] }));
    const r = await excepcionesDelDia(d, contexto, SUC, { fecha: "2026-12-01" });
    expect(r).toEqual({
      ok: true,
      dato: { fecha: "2026-12-01", filas: [], platosCompartidos: [] },
    });
    expect(llamadas.find((x) => x.que === "excepciones")?.entrada).toMatchObject({
      fecha: "2026-12-01",
    });
  });

  it.each([
    ["una fecha que no existe", { fecha: "2026-02-30" }],
    ["un texto que no es fecha", { fecha: "ayer" }],
    ["una fecha corta", { fecha: "2026-1-1" }],
  ])(
    "dado %s, cuando se arma, entonces sale el genérico, deja el motivo en el registro y no consulta nada",
    async (_motivo, crudo) => {
      const { d, llamadas, registros } = montar();
      const r = await excepcionesDelDia(d, contexto, SUC, crudo);
      expect(r.ok).toBe(false);
      expect(llamadas).toEqual([]);
      expect(registros).toEqual(["[rechazo] modulo=stock interno=IDENTIFICADOR_INVALIDO"]);
    },
  );

  it.each([
    ["una clave de más", { fecha: "2026-12-01", sucursalId: "otra" }],
    ["una fecha de más de 10 caracteres", { fecha: "2026-12-01T00:00" }],
  ])(
    "dado %s, cuando se arma, entonces el pedido se rechaza por su forma: genérico, sin consultar y sin ruido en el registro",
    async (_motivo, crudo) => {
      const { d, llamadas, registros } = montar();
      const r = await excepcionesDelDia(d, contexto, SUC, crudo);
      expect(r.ok).toBe(false);
      expect(llamadas).toEqual([]);
      expect(registros).toEqual([]);
    },
  );

  it("dado un rechazo de la consulta (sin permiso de stock), cuando se arma, entonces sale el genérico, deja su motivo y no sigue con los depósitos", async () => {
    const { d, llamadas, registros } = montar(() => err("SIN_PERMISO"));
    const r = await excepcionesDelDia(d, contexto, SUC, {});
    expect(r.ok).toBe(false);
    expect(registros).toEqual(["[rechazo] modulo=stock interno=SIN_PERMISO"]);
    expect(llamadas.map((x) => x.que)).toEqual(["excepciones"]);
  });

  it("dado que la consulta rechaza la entrada (RECHAZADA), cuando se arma, entonces sale el genérico con su motivo y no pide los depósitos", async () => {
    const { d, llamadas, registros } = montar(() =>
      ok({ estado: "RECHAZADA", motivo: "ENTRADA_INVALIDA" }),
    );
    const r = await excepcionesDelDia(d, contexto, SUC, {});
    expect(r.ok).toBe(false);
    expect(registros).toEqual(["[rechazo] modulo=stock interno=IDENTIFICADOR_INVALIDO"]);
    expect(llamadas.map((x) => x.que)).toEqual(["excepciones"]);
  });

  it("dado que la lista de depósitos falla, cuando se arma, entonces sale el genérico con el motivo de esa falla", async () => {
    const { d, registros } = montar(undefined, () => err("SIN_PERMISO"));
    const r = await excepcionesDelDia(d, contexto, SUC, {});
    expect(r.ok).toBe(false);
    expect(registros).toEqual(["[rechazo] modulo=stock interno=SIN_PERMISO"]);
  });

  it("dado un depósito que ya no figura, cuando se arma, entonces la fila sigue y el nombre del depósito es null", async () => {
    const { d } = montar(() =>
      ok({ estado: "LISTA", fecha: "2026-12-10", filas: [fila({ depositoId: "otro" })] }),
    );
    const r = await excepcionesDelDia(d, contexto, SUC, {});
    if (!r.ok) throw new Error("debía salir");
    expect(r.dato.filas[0]?.deposito).toBeNull();
  });
});

type Venta = Readonly<{ ejemplarId: string; yaExistia: boolean; numero: number }>;
const venta = (cambios: Partial<Venta> = {}): Respuesta<Venta> => ({
  ok: true,
  dato: { ejemplarId: EJEMPLAR, yaExistia: false, numero: 7, ...cambios },
});

const avisoCon = (resultado: () => unknown) => {
  const pedidos: unknown[] = [];
  const d = {
    consultas: () => ({
      excepcionesDeNegativoDeUnaVenta: (_c: unknown, entrada: unknown) => {
        pedidos.push(entrada);
        return Promise.resolve(resultado());
      },
    }),
  } as unknown as DependenciasDelAvisoDeNegativo;
  return { d, pedidos };
};

describe("conAvisoDeNegativo", () => {
  it("dado una venta nueva con dos artículos en negativo (uno repetido), cuando se cierra, entonces suma sus nombres sin repetir y por orden", async () => {
    const { d, pedidos } = avisoCon(() =>
      ok([{ nombre: "Papas" }, { nombre: "Queso" }, { nombre: "Papas" }]),
    );
    const r = await conAvisoDeNegativo(d, contexto, venta());
    expect(r).toEqual({
      ok: true,
      dato: {
        ejemplarId: EJEMPLAR,
        yaExistia: false,
        numero: 7,
        existenciaNegativa: ["Papas", "Queso"],
      },
    });
    expect(pedidos).toEqual([{ ejemplarId: EJEMPLAR }]);
  });

  it("dado el mismo cobro repetido (yaExistia), cuando se cierra, entonces no avisa de nuevo ni consulta", async () => {
    const { d, pedidos } = avisoCon(() => ok([{ nombre: "Papas" }]));
    const original = venta({ yaExistia: true });
    expect(await conAvisoDeNegativo(d, contexto, original)).toBe(original);
    expect(pedidos).toEqual([]);
  });

  it("dado quien cobra sin stock.ver (la consulta lo rechaza), cuando se cierra, entonces la venta sale igual y sin el campo", async () => {
    const { d } = avisoCon(() => err("SIN_PERMISO"));
    const original = venta();
    expect(await conAvisoDeNegativo(d, contexto, original)).toBe(original);
  });

  it("dado que no quedó nada en negativo o un nombre vacío, cuando se cierra, entonces no agrega el campo", async () => {
    for (const lista of [[], [{ nombre: null }, { nombre: "" }]]) {
      const { d } = avisoCon(() => ok(lista));
      const original = venta();
      expect(await conAvisoDeNegativo(d, contexto, original)).toBe(original);
    }
  });

  it("dado que leer el aviso falla, cuando se cierra, entonces la venta ya hecha sale intacta", async () => {
    const original = venta();
    const d = {
      consultas: () => ({
        excepcionesDeNegativoDeUnaVenta: () => Promise.reject(new Error("se cayó")),
      }),
    } as unknown as DependenciasDelAvisoDeNegativo;
    expect(await conAvisoDeNegativo(d, contexto, original)).toBe(original);
  });

  it("dado una venta rechazada, cuando se cierra, entonces pasa tal cual", async () => {
    const { d, pedidos } = avisoCon(() => ok([{ nombre: "Papas" }]));
    const rechazada: Respuesta<Venta> = {
      ok: false,
      error: { codigo: "X", mensaje: "x" } as never,
    };
    expect(await conAvisoDeNegativo(d, contexto, rechazada)).toBe(rechazada);
    expect(pedidos).toEqual([]);
  });
});

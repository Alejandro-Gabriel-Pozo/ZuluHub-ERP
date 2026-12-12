import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import {
  noOfrecerHoyUnRenglon,
  verLosProductosFueraDeLaCarta,
  type DependenciasDeNoOfrecerWeb,
} from "./no-ofrecer-web";

/**
 * «No ofrecer hoy» de la web con el módulo simulado: qué lee y qué pide la composición, y qué sale hacia la pantalla en cada resultado. Contra la base real, `test/integracion/no-ofrecer-web.test.ts`.
 */
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const OTRO = "1c0a7b2f-3d4e-4f60-9b8c-0d1e2f3a4b5c";
const LOCAL = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const contexto = { empresaId: "e1" } as unknown as ContextoOperativo;

type Montaje = {
  llamadas: { que: string; entrada: unknown }[];
  registrados: string[];
  fuera: () => unknown;
  noOfrecer: () => unknown;
};
const montar = (cambios: Partial<Montaje> = {}) => {
  const m: Montaje = {
    llamadas: [],
    registrados: [],
    fuera: () => ok([]),
    noOfrecer: () => ok({ yaEstaba: false, cambiados: 1 }),
    ...cambios,
  };
  const d = {
    casosDeUso: () => ({
      noOfrecerHoy: (_c: unknown, entrada: unknown) => {
        m.llamadas.push({ que: "noOfrecer", entrada });
        return Promise.resolve(m.noOfrecer());
      },
    }),
    consultas: () => ({
      productosFueraDeLaCarta: (_c: unknown, entrada: unknown) => {
        m.llamadas.push({ que: "fuera", entrada });
        return Promise.resolve(m.fuera());
      },
    }),
    respuesta: { registrar: (detalle: string) => m.registrados.push(detalle) },
  } as unknown as DependenciasDeNoOfrecerWeb;
  return { m, d };
};
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
  r.ok ? "OK" : r.error?.codigo;
const pedido = (fuera: boolean, tipo: "PRODUCTO" | "FAMILIA" = "PRODUCTO") => ({
  renglon: { tipo, id: ID },
  fuera,
});

describe("verLosProductosFueraDeLaCarta", () => {
  it("con local: pregunta por ese local y devuelve solo los ids de los productos fuera de la carta", async () => {
    const { m, d } = montar({ fuera: () => ok([{ productoId: ID }, { productoId: OTRO }]) });
    expect(await verLosProductosFueraDeLaCarta(d, contexto, LOCAL)).toEqual({
      ok: true,
      dato: [ID, OTRO],
    });
    expect(m.llamadas).toEqual([{ que: "fuera", entrada: { sucursalId: LOCAL } }]);
  });

  it("sin local no se pregunta nada (nunca se asume «todas»): lista vacía", async () => {
    const { m, d } = montar();
    expect(await verLosProductosFueraDeLaCarta(d, contexto, null)).toEqual({ ok: true, dato: [] });
    expect(m.llamadas).toEqual([]);
  });

  it("un rechazo de la consulta sale con su motivo o el genérico, sin datos", async () => {
    const { d } = montar({ fuera: () => err("MODULO_EN_DESARROLLO") });
    expect(codigoDe(await verLosProductosFueraDeLaCarta(d, contexto, LOCAL))).toBe(
      "MODULO_EN_DESARROLLO",
    );
    const otro = montar({ fuera: () => err("SUCURSAL_FUERA_DE_ALCANCE") });
    expect(codigoDe(await verLosProductosFueraDeLaCarta(otro.d, contexto, LOCAL))).toBe(GENERICO);
  });

  it("un fallo inesperado sale sin detalle y queda registrado", async () => {
    const { m, d } = montar({
      fuera: () => {
        throw new Error("la base no responde");
      },
    });
    const r = await verLosProductosFueraDeLaCarta(d, contexto, LOCAL);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("la base no responde");
    expect(m.registrados).toHaveLength(1);
  });
});

describe("noOfrecerHoyUnRenglon", () => {
  it("pide el estado al caso de uso con el local de la sesión (alcance SUCURSAL), y devuelve lo mínimo", async () => {
    const { m, d } = montar();
    expect(await noOfrecerHoyUnRenglon(d, contexto, LOCAL, pedido(true))).toEqual({
      ok: true,
      dato: { yaEstaba: false, cambiados: 1 },
    });
    expect(m.llamadas).toEqual([
      {
        que: "noOfrecer",
        entrada: {
          renglon: { tipo: "PRODUCTO", id: ID },
          alcance: { tipo: "SUCURSAL", sucursalId: LOCAL },
          fuera: true,
        },
      },
    ]);
  });

  it("volver a ofrecer una familia pide fuera=false sobre el renglón de familia", async () => {
    const { m, d } = montar({ noOfrecer: () => ok({ yaEstaba: true, cambiados: 0 }) });
    expect(await noOfrecerHoyUnRenglon(d, contexto, LOCAL, pedido(false, "FAMILIA"))).toEqual({
      ok: true,
      dato: { yaEstaba: true, cambiados: 0 },
    });
    expect(m.llamadas[0]?.entrada).toMatchObject({
      renglon: { tipo: "FAMILIA", id: ID },
      fuera: false,
    });
  });

  it("nunca pide el alcance EMPRESA: el pedido no puede traerlo", async () => {
    const { m, d } = montar();
    await noOfrecerHoyUnRenglon(d, contexto, LOCAL, pedido(true));
    expect(JSON.stringify(m.llamadas)).not.toContain("EMPRESA");
    const r = await noOfrecerHoyUnRenglon(d, contexto, LOCAL, {
      ...pedido(true),
      alcance: "EMPRESA",
    });
    expect(codigoDe(r)).toBe(GENERICO);
  });

  it("sin local (nada elegido) cierra con el genérico y no toca nada", async () => {
    const { m, d } = montar();
    expect(codigoDe(await noOfrecerHoyUnRenglon(d, contexto, null, pedido(true)))).toBe(GENERICO);
    expect(m.llamadas).toEqual([]);
  });

  it("un pedido mal formado (id que no es un id, clave de más, sin estado) es el genérico y no llega al caso de uso", async () => {
    const { m, d } = montar();
    for (const crudo of [
      { renglon: { tipo: "PRODUCTO", id: "x" }, fuera: true },
      { renglon: { tipo: "PRODUCTO", id: ID }, fuera: true, sucursalId: LOCAL },
      { renglon: { tipo: "PRODUCTO", id: ID } },
      null,
    ]) {
      expect(codigoDe(await noOfrecerHoyUnRenglon(d, contexto, LOCAL, crudo))).toBe(GENERICO);
    }
    expect(m.llamadas).toEqual([]);
  });

  it("los rechazos de negocio (sin permiso de alcance, empresa no soportada, producto inexistente) salen como el genérico; los del guard, con su motivo", async () => {
    for (const error of [
      "ALCANCE_NO_SOPORTADO",
      "PRODUCTO_NO_ENCONTRADO",
      "FAMILIA_NO_ENCONTRADA",
      "SUCURSAL_NO_ENCONTRADA",
      "SUCURSAL_INACTIVA",
      "SUCURSAL_FUERA_DE_ALCANCE",
      "IDENTIFICADOR_INVALIDO",
    ] as const) {
      const { d } = montar({ noOfrecer: () => err(error) });
      expect(codigoDe(await noOfrecerHoyUnRenglon(d, contexto, LOCAL, pedido(true))), error).toBe(
        GENERICO,
      );
    }
    const { d } = montar({ noOfrecer: () => err("MODULO_EN_DESARROLLO") });
    expect(codigoDe(await noOfrecerHoyUnRenglon(d, contexto, LOCAL, pedido(true)))).toBe(
      "MODULO_EN_DESARROLLO",
    );
  });

  it("un fallo inesperado sale sin detalle y queda registrado", async () => {
    const { m, d } = montar({
      noOfrecer: () => {
        throw new Error("la base no responde");
      },
    });
    const r = await noOfrecerHoyUnRenglon(d, contexto, LOCAL, pedido(true));
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("la base no responde");
    expect(m.registrados).toHaveLength(1);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { err, ok } from "../../src/primitivas/resultado/resultado";

/**
 * `apps/web/servidor/no-ofrecer.ts`: la empresa, la persona y el LOCAL los fija el SERVIDOR (`conLaEmpresa` y la sucursal elegida), nunca el navegador; el producto y el estado que se quiere vienen del botón tocado.
 * La composición es la real (`src/composicion/no-ofrecer-web.ts`); las consultas y el caso de uso son falsos (con la base real, `test/integracion/no-ofrecer-web.test.ts`).
 * Previene: sacar de la carta en un local que eligió el navegador, tomar «ningún local» por «todas» o «toda la empresa», y que la pantalla no vuelva a pedirse después de tocar.
 */
vi.mock("server-only", () => ({}));
const revalidadas = vi.hoisted((): string[] => []);
vi.mock("next/cache", () => ({ revalidatePath: (ruta: string) => revalidadas.push(ruta) }));
const CONTEXTO = { empresaId: "empresa-de-la-sesion" };
const PRODUCTO = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";
const SECCION = "5c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";
const LOCAL = "2d1b8c3a-4e5f-4071-8c9d-1e2f3a4b5c6d";
const mundo = vi.hoisted(
  (): {
    contextos: unknown[];
    pedidos: unknown[];
    consultas: unknown[];
    resultado: unknown;
    fuera: unknown;
    sucursal: unknown;
  } => ({
    contextos: [],
    pedidos: [],
    consultas: [],
    resultado: null,
    fuera: null,
    sucursal: null,
  }),
);
vi.mock("../../apps/web/servidor/composicion", () => ({
  web: {
    casosDeUsoDeCatalogo: () => ({
      noOfrecerHoy: (contexto: unknown, entrada: unknown) => {
        mundo.contextos.push(contexto);
        mundo.pedidos.push(entrada);
        return Promise.resolve(mundo.resultado);
      },
    }),
    consultasDeCatalogo: () => ({
      productosFueraDeLaCarta: (_contexto: unknown, entrada: unknown) => {
        mundo.consultas.push(entrada);
        return Promise.resolve(mundo.fuera);
      },
    }),
  },
}));
vi.mock("../../apps/web/servidor/sesion", () => ({
  dependenciasDeSesion: {
    respuesta: { registrar: () => undefined, azar: () => new Uint8Array(4) },
  },
}));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (contexto: unknown) => unknown) => hacer(CONTEXTO),
}));
vi.mock("../../apps/web/servidor/sucursal-elegida", () => ({
  sucursalDelPedido: () => Promise.resolve(mundo.sucursal),
}));

import {
  cargarLosFueraDeLaCarta,
  noOfrecerHoyEnLaSeccion,
} from "../../apps/web/servidor/no-ofrecer";

const conLocal = (efectiva: string) => {
  mundo.sucursal = { ok: true, dato: { elegibles: [], elegida: null, efectiva } };
};

beforeEach(() => {
  Object.assign(mundo, {
    contextos: [],
    pedidos: [],
    consultas: [],
    resultado: ok({ yaEstaba: false, cambiados: 1 }),
    fuera: ok([]),
  });
  revalidadas.length = 0;
  conLocal(LOCAL);
});

describe("noOfrecerHoyEnLaSeccion", () => {
  it("no ofrecer: usa el contexto del servidor y el local de la sesión (alcance SUCURSAL), pide el estado y vuelve a pedir la sección", async () => {
    expect(await noOfrecerHoyEnLaSeccion(SECCION, PRODUCTO, true)).toEqual({ error: null });
    expect(mundo.contextos).toEqual([CONTEXTO]);
    expect(mundo.pedidos).toEqual([
      {
        renglon: { tipo: "PRODUCTO", id: PRODUCTO },
        alcance: { tipo: "SUCURSAL", sucursalId: LOCAL },
        fuera: true,
      },
    ]);
    expect(revalidadas).toEqual([`/catalogo/secciones/${SECCION}`]);
  });

  it("volver a ofrecer pide el estado contrario; repetir manda el mismo estado las dos veces (no alterna)", async () => {
    await noOfrecerHoyEnLaSeccion(SECCION, PRODUCTO, false);
    await noOfrecerHoyEnLaSeccion(SECCION, PRODUCTO, false);
    expect(mundo.pedidos).toHaveLength(2);
    expect(mundo.pedidos.every((p) => (p as { fuera: boolean }).fuera === false)).toBe(true);
  });

  it("sin local con el que trabajar cierra con el genérico: no toca nada (nunca se asume «todas» ni «la empresa»)", async () => {
    conLocal("");
    const r = await noOfrecerHoyEnLaSeccion(SECCION, PRODUCTO, true);
    expect(r.error?.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    expect(mundo.pedidos).toEqual([]);
  });

  it("si no se pudo leer la sucursal elegida, tampoco se saca de la carta", async () => {
    mundo.sucursal = { ok: false, error: { codigo: "SESION_VENCIDA" } };
    expect((await noOfrecerHoyEnLaSeccion(SECCION, PRODUCTO, true)).error?.codigo).toBe(
      "CATALOGO_ACCION_NO_PERMITIDA",
    );
    expect(mundo.pedidos).toEqual([]);
  });

  it("un rechazo del servidor sale ya traducido (el genérico) y la pantalla igual se vuelve a pedir", async () => {
    mundo.resultado = err("VERSION_DESACTUALIZADA");
    const r = await noOfrecerHoyEnLaSeccion(SECCION, PRODUCTO, true);
    expect(r.error?.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    expect(revalidadas).toEqual([`/catalogo/secciones/${SECCION}`]);
  });

  it("un id que no es un id no llega al caso de uso", async () => {
    expect((await noOfrecerHoyEnLaSeccion(SECCION, "x", true)).error?.codigo).toBe(
      "CATALOGO_ACCION_NO_PERMITIDA",
    );
    expect(mundo.pedidos).toEqual([]);
  });
});

describe("cargarLosFueraDeLaCarta", () => {
  it("con local: lo pregunta por ese local y entrega el conjunto de ids con `hayLocal`", async () => {
    mundo.fuera = ok([{ productoId: PRODUCTO }]);
    expect(await cargarLosFueraDeLaCarta(CONTEXTO as never)).toEqual({
      ok: true,
      dato: { hayLocal: true, productoIds: new Set([PRODUCTO]) },
    });
    expect(mundo.consultas).toEqual([{ sucursalId: LOCAL }]);
  });

  it("sin local: no pregunta y `hayLocal` es falso (el botón saldrá apagado)", async () => {
    conLocal("");
    expect(await cargarLosFueraDeLaCarta(CONTEXTO as never)).toEqual({
      ok: true,
      dato: { hayLocal: false, productoIds: new Set() },
    });
    expect(mundo.consultas).toEqual([]);
  });

  it("si la consulta no se puede (módulo sin activar, sin permiso) sale el error: la pantalla sigue sin el botón", async () => {
    mundo.fuera = err("MODULO_EN_DESARROLLO");
    const r = await cargarLosFueraDeLaCarta(CONTEXTO as never);
    expect(r.ok).toBe(false);
  });
});

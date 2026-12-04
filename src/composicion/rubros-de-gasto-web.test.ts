import { describe, expect, it } from "vitest";
import type { ContextoOperativo } from "../contexto/contexto";
import { err, ok } from "../primitivas/resultado/resultado";
import { leerLosRubrosActivos, type DependenciasDeRubrosDeGastoWeb } from "./rubros-de-gasto-web";

/**
 * La lectura de los rubros ACTIVOS para elegir el de una salida de dinero (GS-CAJA): sale solo el id y el nombre de cada uno (nunca quién lo creó, el código contable ni la versión), en el orden que
 * entrega la consulta, y quien no puede verlos (o una falla) recibe el error genérico, sin detalle. No escribe: la consulta es la única que se llama.
 */
const CONTEXTO = {} as ContextoOperativo;

function dependencias(
  listarRubrosActivos: DependenciasDeRubrosDeGastoWeb["consultas"] extends () => infer C
    ? C extends { listarRubrosActivos: infer F }
      ? F
      : never
    : never,
  llamadas: string[] = [],
): DependenciasDeRubrosDeGastoWeb {
  const falla = (nombre: string) => () => {
    llamadas.push(nombre);
    throw new Error(`no debía llamarse: ${nombre}`);
  };
  return {
    casosDeUso: () => ({
      crearRubroDeGasto: falla("crearRubroDeGasto"),
      desactivarRubroDeGasto: falla("desactivarRubroDeGasto"),
    }),
    consultas: () => ({
      listarRubrosDeGasto: falla("listarRubrosDeGasto"),
      listarRubrosActivos: (...args) => {
        llamadas.push("listarRubrosActivos");
        return listarRubrosActivos(...args);
      },
    }),
    respuesta: { registrar: () => undefined },
  };
}

describe("leerLosRubrosActivos", () => {
  it("devuelve solo el id y el nombre de cada rubro, en el orden de la consulta, y llama únicamente a la consulta de rubros activos", async () => {
    const llamadas: string[] = [];
    const r = await leerLosRubrosActivos(
      dependencias(
        () =>
          Promise.resolve(
            ok([
              { id: "a", nombre: "Alquiler" },
              { id: "l", nombre: "Limpieza" },
            ]),
          ),
        llamadas,
      ),
      CONTEXTO,
    );
    expect(r).toEqual({
      ok: true,
      dato: [
        { id: "a", nombre: "Alquiler" },
        { id: "l", nombre: "Limpieza" },
      ],
    });
    expect(llamadas).toEqual(["listarRubrosActivos"]);
  });

  it("sin rubros, una lista vacía (no un error)", async () => {
    expect(
      await leerLosRubrosActivos(
        dependencias(() => Promise.resolve(ok([]))),
        CONTEXTO,
      ),
    ).toEqual({
      ok: true,
      dato: [],
    });
  });

  it("quien no tiene `rubros_de_gasto.ver` recibe el rechazo de permiso, sin detalle: la pantalla no ofrece el campo", async () => {
    const r = await leerLosRubrosActivos(
      dependencias(() => Promise.resolve(err("SIN_PERMISO"))),
      CONTEXTO,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ codigo: "SIN_PERMISO" });
  });
});

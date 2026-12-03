import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearElRubroDeGasto,
  desactivarElRubroDeGasto,
  leerLosRubrosDeGasto,
  type DependenciasDeRubrosDeGastoWeb,
} from "../../src/composicion/rubros-de-gasto-web";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";

/**
 * Compras GS-1: «Rubros de gasto» para la pantalla, con una base real y la frontera del navegador. Se prueba: que MIRAR no escribe, lo que sale a la pantalla (solo id, nombre, si está activo y la versión: nunca
 * quién lo creó), el aviso «Ya existe un rubro con ese nombre» de la otra pestaña (el único error con texto propio), que todo lo demás es el genérico (permiso, pedido con claves de más, versión vieja), que repetir
 * el mismo pedido no duplica y que lo que manda el navegador no puede fijar la empresa ni quién actúa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });
const GENERICO = { ok: false, error: { codigo: "COMPRAS_ACCION_NO_PERMITIDA" } };
const YA_EXISTE = { ok: false, error: { codigo: "COMPRAS_RUBRO_YA_EXISTE" } };

describe.skipIf(base === null)("composición web: rubros de gasto", () => {
  let c: MontajeDeCompras;
  let d: DependenciasDeRubrosDeGastoWeb;
  const registrados: string[] = [];

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    d = {
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: (x) => registrados.push(x) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const filas = (empresa: string) =>
    c.contar("select count(*) as n from rubro_de_gasto where empresa_id = $1", [empresa]);
  const lista = async (quien: Parameters<typeof leerLosRubrosDeGasto>[1]) => {
    const r = await leerLosRubrosDeGasto(d, quien);
    if (!r.ok) throw new Error(`la lectura tenía que salir: ${JSON.stringify(r.error)}`);
    return r.dato;
  };

  it("leer NO escribe y una empresa nueva ve la lista vacía", async () => {
    const e = await c.escenario();
    expect(await lista(e.gerente)).toEqual([]);
    expect(await filas(e.empresa)).toBe(0);
    expect(await c.auditoria(e.empresa)).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ accion: "RUBRO_DE_GASTO_CREADO" })]),
    );
  });

  it("crear devuelve solo lo que la pantalla necesita (id, nombre, activo y versión), y la lista lo trae", async () => {
    const e = await c.escenario();
    const id = randomUUID();
    const r = await crearElRubroDeGasto(d, e.gerente, { id, nombre: "Electricidad" });
    expect(r).toEqual({ ok: true, dato: { id, nombre: "Electricidad", activo: true, version: 1 } });
    expect(await lista(e.administrador)).toEqual([
      { id, nombre: "Electricidad", activo: true, version: 1 },
    ]);
  });

  it("repetir el mismo pedido (mismo id) no duplica y vuelve ok; otra pestaña con el mismo nombre recibe «Ya existe un rubro con ese nombre» y no escribe", async () => {
    const e = await c.escenario();
    const id = randomUUID();
    const primera = await crearElRubroDeGasto(d, e.gerente, { id, nombre: "Alquiler" });
    const repetida = await crearElRubroDeGasto(d, e.gerente, { id, nombre: "Alquiler" });
    expect(primera.ok && repetida.ok).toBe(true);
    expect(await filas(e.empresa)).toBe(1);
    expect(
      await crearElRubroDeGasto(d, e.administrador, { id: randomUUID(), nombre: "alquiler" }),
    ).toMatchObject(YA_EXISTE);
    expect(await filas(e.empresa)).toBe(1);
    expect(await c.auditoria(e.empresa, "RUBRO_DE_GASTO_CREADO")).toHaveLength(1);
  });

  it("sin permiso (el operador), con el módulo apagado o con un pedido que trae claves de más: el genérico, y no se escribe nada", async () => {
    const e = await c.escenario();
    esGenerico(await crearElRubroDeGasto(d, e.operador, { id: randomUUID(), nombre: "Luz" }));
    esGenerico(await leerLosRubrosDeGasto(d, e.operador));
    for (const pedido of [
      { id: randomUUID(), nombre: "Luz", empresaId: e.empresa },
      { id: randomUUID(), nombre: "Luz", creadoPor: e.personaDelOperador },
      { id: randomUUID(), nombre: "Luz", activo: false },
      { nombre: "Luz" },
      { id: "no-es-uuid", nombre: "Luz" },
      { id: randomUUID(), nombre: 5 },
    ]) {
      esGenerico(await crearElRubroDeGasto(d, e.gerente, pedido));
    }
    // Un nombre fuera de la lista de permitidos (decide la primitiva): el genérico.
    esGenerico(await crearElRubroDeGasto(d, e.gerente, { id: randomUUID(), nombre: "<b>Luz</b>" }));
    c.apagarModulo("compras");
    try {
      esGenerico(await crearElRubroDeGasto(d, e.gerente, { id: randomUUID(), nombre: "Gas" }));
    } finally {
      c.encenderModulo("compras");
    }
    expect(await filas(e.empresa)).toBe(0);
  });

  it("desactivar con la versión que se vio; con una vieja o de otra empresa, el genérico; repetirlo vuelve ok sin cambiar nada", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const creado = await crearElRubroDeGasto(d, e.gerente, {
      id: randomUUID(),
      nombre: "Publicidad",
    });
    if (!creado.ok) throw new Error("tenía que crearse");
    const { id } = creado.dato;
    esGenerico(await desactivarElRubroDeGasto(d, e.gerente, { rubroId: id, versionEsperada: 7 }));
    esGenerico(
      await desactivarElRubroDeGasto(d, otra.gerente, { rubroId: id, versionEsperada: 1 }),
    );
    esGenerico(await desactivarElRubroDeGasto(d, e.operador, { rubroId: id, versionEsperada: 1 }));
    esGenerico(
      await desactivarElRubroDeGasto(d, e.gerente, {
        rubroId: id,
        versionEsperada: 1,
        activo: true,
      }),
    );
    const hecho = await desactivarElRubroDeGasto(d, e.gerente, { rubroId: id, versionEsperada: 1 });
    expect(hecho).toEqual({
      ok: true,
      dato: { id, nombre: "Publicidad", activo: false, version: 2 },
    });
    expect(
      await desactivarElRubroDeGasto(d, e.gerente, { rubroId: id, versionEsperada: 1 }),
    ).toMatchObject({ ok: true });
    expect(await c.auditoria(e.empresa, "RUBRO_DE_GASTO_DESACTIVADO")).toHaveLength(1);
    expect(await lista(e.gerente)).toEqual([
      { id, nombre: "Publicidad", activo: false, version: 2 },
    ]);
    expect(await lista(otra.gerente)).toEqual([]);
  });
});

/** El genérico de compras o el código propio del guard (sin permiso, módulo apagado): ninguno revela el motivo y los dos se ven con el mensaje aprobado. */
const esGenerico = (r: unknown) => {
  expect(r).toMatchObject({ ok: false });
  const codigo = (r as { error: { codigo: string } }).error.codigo;
  expect([GENERICO.error.codigo, "SIN_PERMISO", "MODULO_NO_ACTIVO"]).toContain(codigo);
};

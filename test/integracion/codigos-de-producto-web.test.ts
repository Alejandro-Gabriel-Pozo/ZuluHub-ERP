import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  asignarCodigosDeProductoWeb,
  listarProductosSinCodigo,
  type DependenciasDeCodigosDeProductoWeb,
} from "../../src/composicion/codigos-de-producto-web";
import { montarCatalogo, productoDeBase, type EscenarioDeCatalogo } from "./catalogo-apoyo";

/**
 * «Códigos de producto» de la web (`codigos-de-producto-web.ts`) contra una base real y los roles reales: la lista trae SOLO los productos activos de la empresa sin código (id y nombre), el pedido
 * se valida con lista de permitidos antes de tocar la base, el resultado sale por fila y en el orden en que llegó, la empresa y la persona las pone el servidor, y un fallo inesperado sale sin detalle.
 * Las reglas del caso de uso (concurrencia, idempotencia, atomicidad, auditoría) tienen su prueba en `catalogo-codigos-masivos.test.ts`.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("códigos de producto de la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let e: EscenarioDeCatalogo;
  let registrados: string[];
  let d: DependenciasDeCodigosDeProductoWeb;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    e = await c.escenario();
    registrados = [];
    d = {
      casosDeUsoDeCatalogo: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  it("la lista trae solo id y nombre de los activos sin código de la empresa; no trae los que tienen código, los desactivados ni los de otra empresa", async () => {
    const sin = await productoDeBase(c.dueno, e.empresa, { nombre: "Sin código A" });
    const con = await productoDeBase(c.dueno, e.empresa, { nombre: "Con código" });
    await c.filas("update producto set codigo = 'X-1' where id = $1", [con]);
    await productoDeBase(c.dueno, e.empresa, { nombre: "Desactivado", activo: false });
    const otra = await c.escenario();
    await productoDeBase(c.dueno, otra.empresa, { nombre: "De otra empresa" });
    const r = await listarProductosSinCodigo(d, e.gerente);
    if (!r.ok) throw new Error(`se esperaba la lista y vino ${r.error.codigo}`);
    const ids = r.dato.map((p) => p.id);
    expect(ids).toContain(sin);
    expect(ids).not.toContain(con);
    const nombres = r.dato.map((p) => p.nombre);
    expect(nombres).not.toContain("Con código");
    expect(nombres).not.toContain("Desactivado");
    expect(nombres).not.toContain("De otra empresa");
    for (const fila of r.dato) expect(Object.keys(fila).sort()).toEqual(["id", "nombre"]);
  });

  it("asigna y devuelve el resultado de cada fila en el orden en que llegaron", async () => {
    const [a, b] = [
      await productoDeBase(c.dueno, e.empresa, {}),
      await productoDeBase(c.dueno, e.empresa, {}),
    ];
    const r = await asignarCodigosDeProductoWeb(d, e.gerente, [
      { productoId: a, codigo: "WEB-A" },
      { productoId: b, codigo: "no válido" },
    ]);
    expect(r).toEqual({ ok: true, dato: ["GUARDADO", "INVALIDO"] });
    expect((await c.filas("select codigo from producto where id = $1", [a]))[0]).toEqual({
      codigo: "WEB-A",
    });
    const repetido = await asignarCodigosDeProductoWeb(d, e.gerente, [
      { productoId: b, codigo: "web-a" },
    ]);
    expect(repetido).toEqual({ ok: true, dato: ["REPETIDO"] });
  });

  it("un pedido que no es una lista de pares (o trae una clave de más, como la empresa) sale como el genérico sin tocar la base", async () => {
    const a = await productoDeBase(c.dueno, e.empresa, {});
    const antes = await c.contar(
      "select count(*) as n from auditoria_empresa where entidad_id = $1",
      [a],
    );
    for (const malo of [
      null,
      [],
      "x",
      [{ productoId: a }],
      [{ productoId: a, codigo: "W-1", empresaId: e.empresa }],
    ]) {
      const r = await asignarCodigosDeProductoWeb(d, e.gerente, malo);
      expect(r.ok, JSON.stringify(malo)).toBe(false);
      if (!r.ok) expect(r.error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
    }
    expect((await c.filas("select codigo from producto where id = $1", [a]))[0]).toEqual({
      codigo: null,
    });
    expect(
      await c.contar("select count(*) as n from auditoria_empresa where entidad_id = $1", [a]),
    ).toBe(antes);
  });

  it("sin permiso (el operador) sale el motivo del guard y no se escribe nada", async () => {
    const a = await productoDeBase(c.dueno, e.empresa, {});
    const r = await asignarCodigosDeProductoWeb(d, e.operador, [{ productoId: a, codigo: "OP-1" }]);
    expect(r.ok).toBe(false);
    expect((await c.filas("select codigo from producto where id = $1", [a]))[0]).toEqual({
      codigo: null,
    });
  });

  it("un lote sobre el tope se rechaza entero como el genérico", async () => {
    const filas = Array.from({ length: 201 }, (_, i) => ({
      productoId: "00000000-0000-4000-8000-000000000000",
      codigo: `T${i}`,
    }));
    const r = await asignarCodigosDeProductoWeb(d, e.gerente, filas);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.codigo).toBe("CATALOGO_ACCION_NO_PERMITIDA");
  });

  it("un fallo inesperado sale sin detalle y con referencia", async () => {
    const roto: DependenciasDeCodigosDeProductoWeb = {
      ...d,
      casosDeUsoDeCatalogo: () => {
        throw new Error("la base se cayó con datos internos");
      },
    };
    const r = await asignarCodigosDeProductoWeb(roto, e.gerente, [
      { productoId: "00000000-0000-4000-8000-000000000001", codigo: "R-1" },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.referencia).toMatch(/^PD-/);
      expect(JSON.stringify(r.error)).not.toContain("datos internos");
    }
    expect(registrados.some((x) => x.includes("datos internos"))).toBe(true);
  });
});

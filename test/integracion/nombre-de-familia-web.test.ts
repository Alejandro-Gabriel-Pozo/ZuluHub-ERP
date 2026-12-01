import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearLaFamilia,
  renombrarLaFamilia,
  type DependenciasDeNombreDeFamiliaWeb,
} from "../../src/composicion/nombre-de-familia-web";
import { montarCatalogo, nuevoId, valorDe, type EscenarioDeCatalogo } from "./catalogo-apoyo";

/**
 * «Nueva familia» y «Renombrar» de la web (`nombre-de-familia-web.ts`) contra una base real y los roles reales: crear y renombrar (gerente y administrador; el operador, no), el aislamiento entre
 * empresas, el nombre único por empresa sin distinguir mayúsculas, y las reglas que no se negocian: repetir no duplica (la misma clave de creación es una sola familia y una sola auditoría), dos altas a
 * la vez con el mismo nombre dejan UNA, una versión vieja no pisa y dos renombres a la vez desde la misma versión los gana uno solo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const REPETIDA = { codigo: "CATALOGO_FAMILIA_REPETIDA", clave: "catalogo.error.familia_repetida" };

describe.skipIf(base === null)("crear y renombrar familias desde la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDeNombreDeFamiliaWeb;
  let registrados: string[];
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    registrados = [];
    d = {
      casosDeUso: () => c.casos,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const crear = (
    contexto: EscenarioDeCatalogo["gerente"],
    claveDeCreacion: string,
    nombre: string,
  ) => crearLaFamilia(d, contexto, { claveDeCreacion, nombre });
  const renombrar = (
    contexto: EscenarioDeCatalogo["gerente"],
    familiaId: string,
    versionEsperada: number,
    nombre: string,
  ) => renombrarLaFamilia(d, contexto, { familiaId, versionEsperada, nombre });
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : r.error?.codigo;
  const datoDe = <D>(r: { ok: true; dato: D } | { ok: false; error: { codigo: string } }): D => {
    if (!r.ok) throw new Error(`se esperaba un resultado y vino ${r.error.codigo}`);
    return r.dato;
  };
  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;

  it("crear: nace activa con el nombre pedido y deja una auditoría; la lista de la empresa la trae", async () => {
    const e = await c.escenario();
    const clave = nuevoId();
    const r = datoDe(await crear(e.gerente, clave, "  Cafés  "));
    expect(r).toEqual({ familiaId: clave, yaExistia: false });
    expect(await auditorias(e, "FAMILIA_CREADA")).toBe(1);
    const lista = valorDe(await c.consultas.listarFamilias(e.gerente));
    expect(lista.map((f) => [f.id, f.nombre, f.activa])).toEqual([[clave, "Cafés", true]]);
  });

  it("repetir el envío (doble toque o reintento) con la misma clave es una sola familia y una sola auditoría", async () => {
    const e = await c.escenario();
    const clave = nuevoId();
    const primera = datoDe(await crear(e.gerente, clave, "Gaseosas"));
    const segunda = datoDe(await crear(e.gerente, clave, "Gaseosas"));
    expect([primera.yaExistia, segunda.yaExistia]).toEqual([false, true]);
    expect(segunda.familiaId).toBe(primera.familiaId);
    expect(await auditorias(e, "FAMILIA_CREADA")).toBe(1);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente))).toHaveLength(1);
  });

  it("la misma clave con otro nombre no pisa a la familia ya creada (el genérico) y no audita de nuevo", async () => {
    const e = await c.escenario();
    const clave = nuevoId();
    datoDe(await crear(e.gerente, clave, "Aguas"));
    expect(await crear(e.gerente, clave, "Jugos")).toMatchObject({
      ok: false,
      error: { codigo: GENERICO },
    });
    expect(await auditorias(e, "FAMILIA_CREADA")).toBe(1);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente)).map((f) => f.nombre)).toEqual([
      "Aguas",
    ]);
  });

  it("dos altas a la vez con el MISMO nombre y claves distintas (dos personas) dejan UNA familia; la otra recibe «Ya existe una familia con ese nombre» atado al campo", async () => {
    const e = await c.escenario();
    const [a, b] = await Promise.all([
      crear(e.gerente, nuevoId(), "Cervezas"),
      crear(e.administrador, nuevoId(), "cervezas"),
    ]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const perdedora = a.ok ? b : a;
    expect(perdedora).toMatchObject({
      ok: false,
      error: { ...REPETIDA, campo: "nombre" },
    });
    expect(await auditorias(e, "FAMILIA_CREADA")).toBe(1);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente))).toHaveLength(1);
  });

  it("dos altas a la vez con la MISMA clave (doble toque) dejan una sola familia y una sola auditoría", async () => {
    const e = await c.escenario();
    const clave = nuevoId();
    const [a, b] = await Promise.all([
      crear(e.gerente, clave, "Vinos"),
      crear(e.gerente, clave, "Vinos"),
    ]);
    expect([datoDe(a).yaExistia, datoDe(b).yaExistia].sort()).toEqual([false, true]);
    expect(await auditorias(e, "FAMILIA_CREADA")).toBe(1);
  });

  it("el nombre es único por empresa sin distinguir mayúsculas, pero otra empresa puede usar el mismo", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    datoDe(await crear(e.gerente, nuevoId(), "Postres"));
    expect(await crear(e.gerente, nuevoId(), "POSTRES")).toMatchObject({
      ok: false,
      error: { ...REPETIDA, campo: "nombre" },
    });
    expect(codigoDe(await crear(otra.gerente, nuevoId(), "Postres"))).toBe("OK");
  });

  it("nombre vacío: «Falta el nombre» atado al campo; un nombre inválido o un pedido con claves de más, el genérico; nada se crea", async () => {
    const e = await c.escenario();
    expect(await crear(e.gerente, nuevoId(), "   ")).toMatchObject({
      ok: false,
      error: { codigo: "CATALOGO_FALTA_EL_NOMBRE", campo: "nombre" },
    });
    expect(codigoDe(await crear(e.gerente, nuevoId(), "<b>"))).toBe(GENERICO);
    expect(codigoDe(await crear(e.gerente, "no-es-un-id", "Algo"))).toBe(GENERICO);
    expect(
      codigoDe(
        await crearLaFamilia(d, e.gerente, {
          claveDeCreacion: nuevoId(),
          nombre: "Algo",
          empresaId: "otra",
        }),
      ),
    ).toBe(GENERICO);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente))).toEqual([]);
    expect(await auditorias(e, "FAMILIA_CREADA")).toBe(0);
  });

  it("el operador no crea ni renombra (SIN_PERMISO) y nada cambia ni se audita", async () => {
    const e = await c.escenario();
    const id = nuevoId();
    datoDe(await crear(e.gerente, id, "Panes"));
    expect(codigoDe(await crear(e.operador, nuevoId(), "Tortas"))).toBe("SIN_PERMISO");
    expect(codigoDe(await renombrar(e.operador, id, 1, "Otro"))).toBe("SIN_PERMISO");
    expect(valorDe(await c.consultas.listarFamilias(e.gerente)).map((f) => f.nombre)).toEqual([
      "Panes",
    ]);
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(0);
  });

  it("renombrar: cambia el nombre, sube la versión y audita antes y después; los interruptores y los productos no se tocan", async () => {
    const e = await c.escenario();
    const id = nuevoId();
    datoDe(await crear(e.gerente, id, "Infusiones"));
    const r = datoDe(await renombrar(e.gerente, id, 1, "Tés e infusiones"));
    expect(r).toEqual({ familiaId: id, yaEstaba: false });
    const [f] = valorDe(await c.consultas.listarFamilias(e.gerente));
    expect(f).toMatchObject({ id, nombre: "Tés e infusiones", version: 2, activa: true });
    const auditoria = await c.auditoria(e.empresa, "FAMILIA_EDITADA");
    expect(auditoria).toHaveLength(1);
    expect(JSON.stringify(auditoria[0])).toContain("Infusiones");
    expect(JSON.stringify(auditoria[0])).toContain("Tés e infusiones");
  });

  it("renombrar con el mismo nombre ya aplicado es yaEstaba aunque la versión sea vieja: sin escribir ni auditar de nuevo (doble toque)", async () => {
    const e = await c.escenario();
    const id = nuevoId();
    datoDe(await crear(e.gerente, id, "Lácteos"));
    datoDe(await renombrar(e.gerente, id, 1, "Quesos y lácteos"));
    const otra = datoDe(await renombrar(e.gerente, id, 1, "Quesos y lácteos"));
    expect(otra).toEqual({ familiaId: id, yaEstaba: true });
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(1);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente))[0]?.version).toBe(2);
  });

  it("renombrar con una versión vieja y otro nombre rechaza (el genérico) sin escribir: una persona no pisa el cambio de otra", async () => {
    const e = await c.escenario();
    const id = nuevoId();
    datoDe(await crear(e.gerente, id, "Frutas"));
    datoDe(await renombrar(e.gerente, id, 1, "Frutas de estación"));
    expect(codigoDe(await renombrar(e.administrador, id, 1, "Frutas secas"))).toBe(GENERICO);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente))[0]?.nombre).toBe(
      "Frutas de estación",
    );
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(1);
  });

  it("dos renombres a la vez desde la misma versión: gana uno solo y el otro es el genérico", async () => {
    const e = await c.escenario();
    const id = nuevoId();
    datoDe(await crear(e.gerente, id, "Verduras"));
    const [a, b] = await Promise.all([
      renombrar(e.gerente, id, 1, "Verduras frescas"),
      renombrar(e.administrador, id, 1, "Verduras de hoja"),
    ]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(codigoDe(a.ok ? b : a)).toBe(GENERICO);
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(1);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente))[0]?.version).toBe(2);
  });

  it("renombrar a un nombre que ya tiene otra familia es «Ya existe una familia con ese nombre» y no cambia nada", async () => {
    const e = await c.escenario();
    const una = nuevoId();
    datoDe(await crear(e.gerente, una, "Sandwiches"));
    datoDe(await crear(e.gerente, nuevoId(), "Tostados"));
    expect(await renombrar(e.gerente, una, 1, "TOSTADOS")).toMatchObject({
      ok: false,
      error: { ...REPETIDA, campo: "nombre" },
    });
    expect(
      valorDe(await c.consultas.listarFamilias(e.gerente)).map((f) => [f.nombre, f.version]),
    ).toEqual([
      ["Sandwiches", 1],
      ["Tostados", 1],
    ]);
  });

  it("aislamiento: otra empresa no puede renombrar la familia (el genérico, igual que una inexistente)", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const id = nuevoId();
    datoDe(await crear(e.gerente, id, "Pastas"));
    const ajena = await renombrar(otra.gerente, id, 1, "Fideos");
    const inexistente = await renombrar(otra.gerente, nuevoId(), 1, "Fideos");
    expect(codigoDe(ajena)).toBe(GENERICO);
    expect(ajena).toEqual(inexistente);
    expect(valorDe(await c.consultas.listarFamilias(e.gerente))[0]?.nombre).toBe("Pastas");
  });

  it("nada sale de más: un fallo inesperado sale sin detalle y con referencia", async () => {
    const e = await c.escenario();
    const roto: DependenciasDeNombreDeFamiliaWeb = {
      ...d,
      casosDeUso: () => {
        throw new Error("falla interna con datos privados");
      },
    };
    const r = await crearLaFamilia(roto, e.gerente, { claveDeCreacion: nuevoId(), nombre: "X1" });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("datos privados");
    expect(registrados.join(" ")).toContain("falla interna");
  });
});

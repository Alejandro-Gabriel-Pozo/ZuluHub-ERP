import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cambiarElEstadoDeLaFamilia,
  verLasFamilias,
  type DependenciasDeFamiliasWeb,
} from "../../src/composicion/familias-web";
import {
  montarCatalogo,
  nuevoId,
  valorDe,
  productoDeBase,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * La lista de familias de la web (`familias-web.ts`) contra una base real y los roles reales: ver las familias (los tres roles) y desactivarlas o reactivarlas (gerente y administrador; el operador, no);
 * el aislamiento entre empresas; que desactivar no toca a los productos ni los saca de la familia; y las reglas que no se negocian: repetir no duplica (la segunda es `yaEstaba`, una sola entrada de
 * auditoría), una versión vieja con otro estado no pisa, y dos pedidos a la vez se ponen en fila.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("la lista de familias desde la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDeFamiliasWeb;
  let registrados: string[];
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    registrados = [];
    d = {
      casosDeUso: () => c.casos,
      consultas: () => c.consultas,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const familia = async (e: EscenarioDeCatalogo, nombre: string) => {
    const id = nuevoId();
    const r = await c.casos.crearFamilia(e.gerente, { id, nombre });
    if (!r.ok) throw new Error(`no se pudo crear la familia: ${r.error}`);
    return id;
  };
  const lista = async (contexto: EscenarioDeCatalogo["gerente"]) => {
    const r = await verLasFamilias(d, contexto);
    if (!r.ok) throw new Error(`se esperaba la lista y vino ${r.error.codigo}`);
    return r.dato;
  };
  const de = async (contexto: EscenarioDeCatalogo["gerente"], id: string) => {
    const f = (await lista(contexto)).find((x) => x.id === id);
    if (f === undefined) throw new Error("la familia no figura en la lista");
    return f;
  };
  const cambiar = (
    contexto: EscenarioDeCatalogo["gerente"],
    familiaId: string,
    versionEsperada: number,
    activa: boolean,
  ) => cambiarElEstadoDeLaFamilia(d, contexto, { familiaId, versionEsperada, activa });
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : r.error?.codigo;
  const datoDe = <D>(r: { ok: true; dato: D } | { ok: false; error: { codigo: string } }): D => {
    if (!r.ok) throw new Error(`se esperaba un resultado y vino ${r.error.codigo}`);
    return r.dato;
  };
  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;

  it("la lista trae las familias con su estado, su versión y cuántos productos tienen, y solo eso", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Cafés");
    const producto = await productoDeBase(c.dueno, e.empresa, {});
    valorDe(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId: id,
        productoId: producto,
        versionEsperada: 1,
      }),
    );

    const f = await de(e.gerente, id);

    expect(f).toEqual({
      id,
      nombre: "Cafés",
      activa: true,
      version: expect.any(Number),
      miembros: 1,
    });
    expect(Object.keys(f).sort()).toEqual(["activa", "id", "miembros", "nombre", "version"]);
  });

  it("los tres roles ven la lista; el operador no puede cambiar el estado (SIN_PERMISO) y nada cambia ni se audita", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Postres");
    for (const contexto of [e.gerente, e.administrador, e.operador]) {
      expect((await lista(contexto)).some((f) => f.id === id)).toBe(true);
    }
    const { version } = await de(e.gerente, id);

    expect(codigoDe(await cambiar(e.operador, id, version, false))).toBe("SIN_PERMISO");

    expect((await de(e.gerente, id)).activa).toBe(true);
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(0);
  });

  it("el gerente desactiva y reactiva; el administrador también; la desactivada sigue en la lista y conserva sus productos", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Bebidas");
    const producto = await productoDeBase(c.dueno, e.empresa, {});
    valorDe(
      await c.casos.agregarProductoAFamilia(e.gerente, {
        familiaId: id,
        productoId: producto,
        versionEsperada: 1,
      }),
    );

    const v1 = (await de(e.gerente, id)).version;
    expect(datoDe(await cambiar(e.gerente, id, v1, false))).toEqual({
      familiaId: id,
      yaEstaba: false,
    });
    const desactivada = await de(e.gerente, id);
    expect(desactivada).toMatchObject({ activa: false, miembros: 1 });

    expect(codigoDe(await cambiar(e.administrador, id, desactivada.version, true))).toBe("OK");
    expect(await de(e.gerente, id)).toMatchObject({ activa: true, miembros: 1 });
  });

  it("aislamiento: otra empresa no ve la familia ni puede cambiarla (el genérico, igual que una inexistente)", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const id = await familia(e, "Solo de A");
    const { version } = await de(e.gerente, id);

    const ajena = await cambiar(otra.gerente, id, version, false);
    const inexistente = await cambiar(otra.gerente, nuevoId(), 1, false);

    expect(codigoDe(ajena)).toBe(GENERICO);
    expect(ajena).toEqual(inexistente);
    expect((await lista(otra.gerente)).some((f) => f.id === id)).toBe(false);
    expect((await de(e.gerente, id)).activa).toBe(true);
  });

  it("idempotencia: el mismo pedido repetido deja el estado y UNA entrada de auditoría; la segunda es yaEstaba aunque la versión sea vieja", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Platos");
    const { version } = await de(e.gerente, id);

    const primera = datoDe(await cambiar(e.gerente, id, version, false));
    const segunda = datoDe(await cambiar(e.gerente, id, version, false));

    expect([primera.yaEstaba, segunda.yaEstaba]).toEqual([false, true]);
    expect((await de(e.gerente, id)).activa).toBe(false);
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(1);
  });

  it("una versión vieja con otro estado no pisa lo que otra persona ya cambió (el genérico) y no escribe", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Entradas");
    const vista = (await de(e.gerente, id)).version;
    datoDe(await cambiar(e.gerente, id, vista, false));
    const auditadas = await auditorias(e, "FAMILIA_EDITADA");

    const vieja = await cambiar(e.administrador, id, vista, true);

    expect(codigoDe(vieja)).toBe(GENERICO);
    expect((await de(e.gerente, id)).activa).toBe(false);
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(auditadas);
  });

  it("concurrencia: el mismo pedido cuatro veces a la vez (doble toque, dos pestañas) escribe una sola vez", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Sandwiches");
    const { version } = await de(e.gerente, id);

    const resultados = await Promise.all(
      [1, 2, 3, 4].map(() => cambiar(e.gerente, id, version, false)),
    );

    expect(resultados.map(codigoDe)).toEqual(["OK", "OK", "OK", "OK"]);
    expect(resultados.filter((r) => r.ok && !r.dato.yaEstaba)).toHaveLength(1);
    expect((await de(e.gerente, id)).activa).toBe(false);
    expect(await auditorias(e, "FAMILIA_EDITADA")).toBe(1);
  });

  it("concurrencia: desactivar y reactivar a la vez con la misma versión no se pisan: una gana, la otra recibe el genérico o yaEstaba, y el estado final es coherente con la auditoría", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Helados");
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const { version, activa } = await de(e.gerente, id);
      const antes = await auditorias(e, "FAMILIA_EDITADA");

      const resultados = await Promise.all([
        cambiar(e.gerente, id, version, !activa),
        cambiar(e.administrador, id, version, activa),
      ]);

      const codigos = resultados.map(codigoDe);
      expect(codigos.every((x) => x === "OK" || x === GENERICO)).toBe(true);
      expect(codigos).toContain("OK");
      // Cada cambio real deja su entrada: a lo sumo una de las dos escribe con esa versión.
      expect((await auditorias(e, "FAMILIA_EDITADA")) - antes).toBeLessThanOrEqual(1);
    }
  });

  it("una forma inválida no llega a la base (el genérico) y una clave de más se rechaza entera", async () => {
    const e = await c.escenario();
    const id = await familia(e, "Varios");
    const { version } = await de(e.gerente, id);
    const respuestas = [
      await cambiarElEstadoDeLaFamilia(d, e.gerente, { familiaId: id, versionEsperada: version }),
      await cambiarElEstadoDeLaFamilia(d, e.gerente, {
        familiaId: "x",
        versionEsperada: 1,
        activa: false,
      }),
      await cambiarElEstadoDeLaFamilia(d, e.gerente, {
        familiaId: id,
        versionEsperada: version,
        activa: "no",
      }),
      await cambiarElEstadoDeLaFamilia(d, e.gerente, {
        familiaId: id,
        versionEsperada: version,
        activa: false,
        empresaId: e.empresa,
      }),
    ];
    for (const r of respuestas) expect(codigoDe(r)).toBe(GENERICO);
    expect((await de(e.gerente, id)).activa).toBe(true);
  });
});

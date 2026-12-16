import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cambiarElEstadoDeLaPromocion,
  guardarLaPromocion,
  verLaPromocion,
  verLasPromociones,
  type DependenciasDePromocionesWeb,
} from "../../src/composicion/promociones-web";
import {
  montarCatalogo,
  nombreAlAzarDeProducto,
  nuevoId,
  precioDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * La lista de promociones de la web (`promociones-web.ts`) y las consultas «listar» y «ver promoción» del catálogo, contra una base real y los roles reales (E8-T10, PR-A; DEC-CAT-063): ver las
 * promociones (los tres roles) con su estado, su precio vigente y cuántos lugares llevan, y desactivarlas o reactivarlas (gerente y administrador; el operador, no). Cubre el aislamiento entre
 * empresas, que repetir no duplica (la segunda es `yaEstaba`, una sola entrada de auditoría), que dos pedidos a la vez se ponen en fila, y la paginación de la consulta.
 * Previene: la lista de una empresa que muestra promociones de otra, un doble toque que audita dos veces y un botón que deshace lo que otra persona ya hizo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";
const AHORA = "2026-01-01T00:00:00Z";

describe.skipIf(base === null)("la lista de promociones desde la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDePromocionesWeb;
  let registrados: string[];
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base, { conjuntos: true, conexiones: 6 });
    registrados = [];
    d = {
      casosDeUsoDeCatalogo: () => c.casos,
      consultasDeCatalogo: () => c.consultas,
      respuesta: { registrar: (detalle) => registrados.push(detalle) },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const plato = async (e: EscenarioDeCatalogo) => {
    const id = await productoDeBase(c.dueno, e.empresa, {
      nombre: nombreAlAzarDeProducto("Plato"),
    });
    await precioDeBase(c.dueno, { empresa: e.empresa, producto: id, precio: "1000", desde: AHORA });
    return id;
  };
  const promocion = async (
    e: EscenarioDeCatalogo,
    nombre: string,
    precio = "5000",
    lugares = 1,
  ): Promise<string> => {
    const id = nuevoId();
    const componentes = [];
    for (let i = 0; i < lugares; i += 1) {
      componentes.push({ tipo: "FIJO" as const, cantidad: 1, productoId: await plato(e) });
    }
    valorDe(
      await c.casos.crearConjunto(e.administrador, {
        id,
        precioId: nuevoId(),
        versionId: nuevoId(),
        nombre,
        precio,
        componentes,
      }),
    );
    return id;
  };
  const lista = async (contexto: EscenarioDeCatalogo["gerente"]) => {
    const r = await verLasPromociones(d, contexto);
    if (!r.ok) throw new Error(`se esperaba la lista y vino ${r.error.codigo}`);
    return r.dato;
  };
  const de = async (contexto: EscenarioDeCatalogo["gerente"], id: string) => {
    const p = (await lista(contexto)).find((x) => x.id === id);
    if (p === undefined) throw new Error("la promoción no figura en la lista");
    return p;
  };
  const cambiar = (
    contexto: EscenarioDeCatalogo["gerente"],
    promocionId: string,
    activa: boolean,
  ) => cambiarElEstadoDeLaPromocion(d, contexto, { promocionId, activa });
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : r.error?.codigo;
  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;

  it("la lista trae nombre, estado, precio vigente (texto decimal) y cantidad de lugares, por nombre, y solo eso", async () => {
    const e = await c.escenario();
    const b = await promocion(e, "B menú", "7000.50", 2);
    const a = await promocion(e, "A menú", "5000", 1);

    const filas = (await lista(e.gerente)).filter((p) => p.id === a || p.id === b);

    expect(filas.map((p) => p.id)).toEqual([a, b]);
    expect(filas[1]).toMatchObject({ id: b, nombre: "B menú", activa: true, lugares: 2 });
    expect(filas[1]?.precio).toMatch(/^7000\.5/);
    expect(Object.keys(filas[0] ?? {}).sort()).toEqual(
      ["activa", "id", "lugares", "nombre", "precio"].sort(),
    );
  });

  it("los tres roles ven la lista; el operador no puede cambiar el estado (SIN_PERMISO) y nada cambia ni se audita", async () => {
    const e = await c.escenario();
    const id = await promocion(e, "Para todos");
    for (const contexto of [e.gerente, e.administrador, e.operador]) {
      expect((await lista(contexto)).some((p) => p.id === id)).toBe(true);
    }

    expect(codigoDe(await cambiar(e.operador, id, false))).toBe("SIN_PERMISO");

    expect((await de(e.gerente, id)).activa).toBe(true);
    expect(await auditorias(e, "CONJUNTO_PAUSADO")).toBe(0);
  });

  it("desactivar y reactivar: la desactivada sigue en la lista con su estado; gerente y administrador pueden", async () => {
    const e = await c.escenario();
    const id = await promocion(e, "Pausable");

    expect(codigoDe(await cambiar(e.gerente, id, false))).toBe("OK");
    expect(await de(e.gerente, id)).toMatchObject({ activa: false, lugares: 1 });
    expect(codigoDe(await cambiar(e.administrador, id, true))).toBe("OK");
    expect((await de(e.gerente, id)).activa).toBe(true);
  });

  it("aislamiento: otra empresa no ve la promoción ni puede cambiarla (el genérico, igual que una inexistente)", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const id = await promocion(e, "Solo de A");

    const ajena = await cambiar(otra.gerente, id, false);
    const inexistente = await cambiar(otra.gerente, nuevoId(), false);

    expect(codigoDe(ajena)).toBe(GENERICO);
    expect(ajena).toEqual(inexistente);
    expect((await lista(otra.gerente)).some((p) => p.id === id)).toBe(false);
    expect((await de(e.gerente, id)).activa).toBe(true);
    const vista = await c.consultas.verPromocion(otra.gerente, { productoId: id });
    expect(vista.ok).toBe(false);
  });

  it("idempotencia: el mismo pedido repetido deja el estado y UNA entrada de auditoría; la segunda es yaEstaba", async () => {
    const e = await c.escenario();
    const id = await promocion(e, "Doble toque");

    const primera = await cambiar(e.gerente, id, false);
    const segunda = await cambiar(e.gerente, id, false);

    expect([primera, segunda].map((r) => r.ok && r.dato.yaEstaba)).toEqual([false, true]);
    expect((await de(e.gerente, id)).activa).toBe(false);
    expect(await auditorias(e, "CONJUNTO_PAUSADO")).toBe(1);
  });

  it("concurrencia: el mismo pedido cuatro veces a la vez escribe una sola vez", async () => {
    const e = await c.escenario();
    const id = await promocion(e, "Cuatro toques");

    const resultados = await Promise.all([1, 2, 3, 4].map(() => cambiar(e.gerente, id, false)));

    expect(resultados.map(codigoDe)).toEqual(["OK", "OK", "OK", "OK"]);
    expect(resultados.filter((r) => r.ok && !r.dato.yaEstaba)).toHaveLength(1);
    expect((await de(e.gerente, id)).activa).toBe(false);
    expect(await auditorias(e, "CONJUNTO_PAUSADO")).toBe(1);
  });

  it("concurrencia: desactivar y reactivar a la vez no se pisan: el estado final es coherente con la auditoría", async () => {
    const e = await c.escenario();
    const id = await promocion(e, "Disputa");
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const { activa } = await de(e.gerente, id);
      const antes =
        (await auditorias(e, "CONJUNTO_PAUSADO")) + (await auditorias(e, "CONJUNTO_REACTIVADO"));

      const resultados = await Promise.all([
        cambiar(e.gerente, id, !activa),
        cambiar(e.administrador, id, activa),
      ]);

      expect(resultados.every((r) => r.ok)).toBe(true);
      const despues =
        (await auditorias(e, "CONJUNTO_PAUSADO")) + (await auditorias(e, "CONJUNTO_REACTIVADO"));
      // Cada cambio real deja su entrada; el que ya encuentra el estado pedido no escribe.
      expect(despues - antes).toBeGreaterThanOrEqual(1);
      expect(despues - antes).toBeLessThanOrEqual(2);
    }
  });

  it("una forma inválida no llega a la base (el genérico) y una clave de más se rechaza entera", async () => {
    const e = await c.escenario();
    const id = await promocion(e, "Varios");
    const respuestas = [
      await cambiarElEstadoDeLaPromocion(d, e.gerente, { promocionId: id }),
      await cambiarElEstadoDeLaPromocion(d, e.gerente, {
        promocionId: "no-es-un-id",
        activa: false,
      }),
      await cambiarElEstadoDeLaPromocion(d, e.gerente, {
        promocionId: id,
        activa: false,
        empresa: "x",
      }),
    ];
    expect(respuestas.map(codigoDe)).toEqual([GENERICO, GENERICO, GENERICO]);
    expect((await de(e.gerente, id)).activa).toBe(true);
    expect(await auditorias(e, "CONJUNTO_PAUSADO")).toBe(0);
  });

  it("«ver promoción» trae la versión vigente con su número y el contenido; «listar» pagina por nombre sin repetir ni saltar", async () => {
    const e = await c.escenario();
    const ids = [];
    for (const n of ["Pag 1", "Pag 2", "Pag 3"]) ids.push(await promocion(e, n, "100", 2));

    const vista = valorDe(
      await c.consultas.verPromocion(e.administrador, { productoId: ids[0] ?? "" }),
    );
    expect(vista).toMatchObject({ id: ids[0], nombre: "Pag 1", activa: true, version: 1 });
    expect(vista.lugares).toHaveLength(2);
    expect(vista.lugares[0]).toMatchObject({ tipo: "FIJO", cantidad: 1 });

    const primera = valorDe(
      await c.consultas.listarPromociones(e.gerente, { texto: "Pag", limite: 2 }),
    );
    expect(primera.promociones.map((p) => p.nombre)).toEqual(["Pag 1", "Pag 2"]);
    expect(primera.siguiente).not.toBeNull();
    const segunda = valorDe(
      await c.consultas.listarPromociones(e.gerente, {
        texto: "Pag",
        limite: 2,
        despuesDe: primera.siguiente ?? undefined,
      }),
    );
    expect(segunda.promociones.map((p) => p.nombre)).toEqual(["Pag 3"]);
    expect(segunda.siguiente).toBeNull();
  });

  describe("«Editar»: ver y guardar una versión nueva (PR-C2)", () => {
    const fijo = (productoId: string) => ({
      tipo: "FIJO" as const,
      cantidad: 1,
      productoId,
      varianteOpcionId: null,
    });
    const guardar = (
      contexto: EscenarioDeCatalogo["gerente"],
      promocionId: string,
      versionEsperada: number,
      componentes: unknown[],
      versionId = nuevoId(),
    ) => guardarLaPromocion(d, contexto, { promocionId, versionId, versionEsperada, componentes });
    const versiones = (promocionId: string) =>
      c.contar("select count(*) as n from version_de_conjunto where producto_id = $1", [
        promocionId,
      ]);

    it("ver trae la versión vigente con su número y el contenido; los tres roles pueden verla", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Para editar", "5000", 2);
      for (const contexto of [e.gerente, e.administrador, e.operador]) {
        const r = await verLaPromocion(d, contexto, id);
        expect(r.ok && r.dato).toMatchObject({
          id,
          nombre: "Para editar",
          activa: true,
          version: 1,
        });
        expect(r.ok && r.dato.lugares).toHaveLength(2);
      }
    });

    it("guardar crea la versión 2 con el contenido nuevo, la audita, y «ver» ya trae la versión 2", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Se edita", "5000", 1);
      const nuevo = await plato(e);
      const r = await guardar(e.gerente, id, 1, [fijo(nuevo)]);
      expect(r).toEqual({ ok: true, dato: { promocionId: id, version: 2, yaExistia: false } });
      expect(await versiones(id)).toBe(2);
      const vista = await verLaPromocion(d, e.gerente, id);
      expect(vista.ok && vista.dato.version).toBe(2);
      expect(vista.ok && vista.dato.lugares).toEqual([
        { tipo: "FIJO", cantidad: 1, productoId: nuevo, varianteOpcionId: null },
      ]);
      expect(await auditorias(e, "CONJUNTO_GUARDADO")).toBe(1);
    });

    it("idempotencia: el mismo envío dos veces (mismo `versionId`) deja una sola versión nueva; la segunda es yaExistia", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Doble toque al editar");
      const nuevo = await plato(e);
      const versionId = nuevoId();
      const a = await guardar(e.gerente, id, 1, [fijo(nuevo)], versionId);
      const b = await guardar(e.gerente, id, 1, [fijo(nuevo)], versionId);
      expect(a.ok && a.dato.yaExistia).toBe(false);
      expect(b.ok && b.dato.yaExistia).toBe(true);
      expect(await versiones(id)).toBe(2);
      expect(await auditorias(e, "CONJUNTO_GUARDADO")).toBe(1);
    });

    it("control de versión: si otra persona guardó antes, sale su aviso propio y no se escribe nada", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Dos personas");
      const una = await plato(e);
      const otra = await plato(e);
      expect((await guardar(e.gerente, id, 1, [fijo(una)])).ok).toBe(true);
      const tarde = await guardar(e.administrador, id, 1, [fijo(otra)]);
      expect(tarde).toMatchObject({
        ok: false,
        error: { codigo: "CATALOGO_PROMOCION_DESACTUALIZADA" },
      });
      expect(await versiones(id)).toBe(2);
    });

    it("DEC-CAT-067: «ver» trae la fila de precio vigente; guardar con nombre y precio los cambia, la segunda vez es yaExistia y «ver» trae lo nuevo", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Nombre viejo", "5000", 1);
      const vista = await verLaPromocion(d, e.gerente, id);
      expect(vista.ok && vista.dato.precioId).toMatch(/^[0-9a-f-]{36}$/);
      const datos = {
        nombre: "Nombre nuevo",
        nombreEsperado: vista.ok ? vista.dato.nombre : "",
        precio: "6500",
        precioId: nuevoId(),
        precioIdEsperado: vista.ok ? vista.dato.precioId : null,
      };
      const contenido = vista.ok ? vista.dato.lugares : [];
      const pedido = (versionId: string) => ({
        promocionId: id,
        versionId,
        versionEsperada: 1,
        componentes: contenido,
        datos,
      });
      const a = await guardarLaPromocion(d, e.gerente, pedido(nuevoId()));
      const b = await guardarLaPromocion(d, e.gerente, pedido(nuevoId()));
      expect(a).toEqual({ ok: true, dato: { promocionId: id, version: 1, yaExistia: false } });
      expect(b).toEqual({ ok: true, dato: { promocionId: id, version: 1, yaExistia: true } });
      const despues = await verLaPromocion(d, e.gerente, id);
      expect(despues.ok && [despues.dato.nombre, despues.dato.precio]).toEqual([
        "Nombre nuevo",
        "6500.000000",
      ]);
      expect(despues.ok && despues.dato.precioId).toBe(datos.precioId);
      expect(await versiones(id)).toBe(1);
    });

    it("DEC-CAT-067: un precio que otra persona ya cambió sale con el aviso propio y no escribe; un nombre repetido sale con su error", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Precio en disputa", "5000", 1);
      await promocion(e, "Nombre ocupado", "5000", 1);
      const vista = await verLaPromocion(d, e.gerente, id);
      const contenido = vista.ok ? vista.dato.lugares : [];
      const pedido = (cambios: Record<string, unknown>) => ({
        promocionId: id,
        versionId: nuevoId(),
        versionEsperada: 1,
        componentes: contenido,
        datos: {
          nombre: "Precio en disputa",
          nombreEsperado: "Precio en disputa",
          precio: "5000",
          precioId: nuevoId(),
          precioIdEsperado: vista.ok ? vista.dato.precioId : null,
          ...cambios,
        },
      });
      expect((await guardarLaPromocion(d, e.gerente, pedido({ precio: "5100" }))).ok).toBe(true);
      const tarde = await guardarLaPromocion(d, e.administrador, pedido({ precio: "5200" }));
      expect(tarde).toMatchObject({
        ok: false,
        error: { codigo: "CATALOGO_PROMOCION_DESACTUALIZADA" },
      });
      const actual = await verLaPromocion(d, e.gerente, id);
      const repetido = await guardarLaPromocion(
        d,
        e.gerente,
        pedido({
          nombre: "Nombre ocupado",
          nombreEsperado: "Precio en disputa",
          precio: "5300",
          precioIdEsperado: actual.ok ? actual.dato.precioId : null,
        }),
      );
      expect(repetido).toMatchObject({ ok: false, error: { codigo: "CATALOGO_NOMBRE_REPETIDO" } });
      const final = await verLaPromocion(d, e.gerente, id);
      expect(final.ok && [final.dato.nombre, final.dato.precio]).toEqual([
        "Precio en disputa",
        "5100.000000",
      ]);
    });

    it("concurrencia: dos guardados a la vez con la misma versión esperada: uno gana y el otro recibe el aviso o el genérico; una sola versión nueva", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Carrera al editar");
      const una = await plato(e);
      const otra = await plato(e);
      const resultados = await Promise.all([
        guardar(e.gerente, id, 1, [fijo(una)]),
        guardar(e.administrador, id, 1, [fijo(otra)]),
      ]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      const perdio = resultados.find((r) => !r.ok);
      expect(
        perdio !== undefined &&
          !perdio.ok &&
          ["CATALOGO_PROMOCION_DESACTUALIZADA", GENERICO].includes(perdio.error.codigo),
      ).toBe(true);
      expect(await versiones(id)).toBe(2);
    });

    it("permisos y aislamiento: el operador no guarda (SIN_PERMISO); otra empresa no ve ni guarda (el genérico, igual que una inexistente)", async () => {
      const e = await c.escenario();
      const otra = await c.escenario();
      const id = await promocion(e, "Solo de A al editar");
      const nuevo = await plato(e);
      expect(codigoDe(await guardar(e.operador, id, 1, [fijo(nuevo)]))).toBe("SIN_PERMISO");
      const ajena = await guardar(otra.gerente, id, 1, [fijo(nuevo)]);
      const inexistente = await guardar(otra.gerente, nuevoId(), 1, [fijo(nuevo)]);
      expect(codigoDe(ajena)).toBe(codigoDe(inexistente));
      expect(codigoDe(await verLaPromocion(d, otra.gerente, id))).toBe(GENERICO);
      expect(await versiones(id)).toBe(1);
    });

    it("un plato inválido en el contenido dice cuál lugar y cuál plato (solo posiciones) y no escribe", async () => {
      const e = await c.escenario();
      const id = await promocion(e, "Contenido malo");
      const bueno = await plato(e);
      const otraEmpresa = await plato(await c.escenario());
      const lista = {
        tipo: "ELECCION_EN_LISTA",
        cantidad: 1,
        platos: [bueno, otraEmpresa].map((productoId) => ({
          productoId,
          varianteOpcionId: null,
          opcionIds: [],
          medidas: [],
        })),
      };
      const r = await guardar(e.gerente, id, 1, [fijo(bueno), lista]);
      expect(r).toMatchObject({
        ok: false,
        error: {
          codigo: "CATALOGO_PROMOCION_PLATO_INVALIDO",
          parametros: { lugar: "2", plato: "2" },
        },
      });
      expect(JSON.stringify(r)).not.toContain(otraEmpresa);
      expect(await versiones(id)).toBe(1);
    });
  });
});

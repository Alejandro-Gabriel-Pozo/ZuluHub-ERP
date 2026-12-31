import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cambiarLaClaseDelProducto,
  type DependenciasDeClaseDeProductoWeb,
} from "../../src/composicion/clase-de-producto-web";
import { montarCatalogo, productoDeBase, type EscenarioDeCatalogo } from "./catalogo-apoyo";

/**
 * «Cambiar clase» desde la web (`clase-de-producto-web.ts`) contra una base real y los roles reales: gerente y administrador pueden, el operador no; un producto de otra empresa es el genérico;
 * lo que ata al producto lo frena con el genérico sin escribir ni auditar; y las dos reglas que no se negocian: repetir no duplica (la segunda es `yaEstaba`, una sola entrada de auditoría) y dos
 * pedidos a la vez se ponen en fila.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("cambiar la clase de un producto desde la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDeClaseDeProductoWeb;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base);
    d = { casosDeUso: () => c.casos, respuesta: { registrar: () => undefined } };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const producto = (e: EscenarioDeCatalogo, clase: "VENDIBLE" | "REVENTA" = "VENDIBLE") =>
    productoDeBase(c.dueno, e.empresa, { clase });
  const cambiar = (
    contexto: EscenarioDeCatalogo["gerente"],
    productoId: string,
    claseNueva: string,
    versionEsperada = 1,
  ) => cambiarLaClaseDelProducto(d, contexto, { productoId, claseNueva, versionEsperada });
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : r.error?.codigo;
  const claseDe = async (id: string) =>
    (
      await c.dueno.query<{ clase_de_uso: string }>(
        "select clase_de_uso from producto where id = $1",
        [id],
      )
    ).rows[0]?.clase_de_uso;
  const auditorias = async (e: EscenarioDeCatalogo) =>
    (await c.auditoria(e.empresa, "PRODUCTO_CLASE_CAMBIADA")).length;

  it("el gerente y el administrador cambian la clase; el operador no", async () => {
    const e = await c.escenario();
    const a = await producto(e);
    expect(await cambiar(e.gerente, a, "REVENTA")).toEqual({
      ok: true,
      dato: { productoId: a, version: 2, yaEstaba: false },
    });
    expect(await claseDe(a)).toBe("REVENTA");
    expect(await cambiar(e.administrador, a, "VENDIBLE", 2)).toEqual({
      ok: true,
      dato: { productoId: a, version: 3, yaEstaba: false },
    });
    const b = await producto(e);
    expect(codigoDe(await cambiar(e.operador, b, "REVENTA"))).not.toBe("OK");
    expect(await claseDe(b)).toBe("VENDIBLE");
    expect(await auditorias(e)).toBe(2);
  });

  it("limitado a sus sucursales: no cambia la clase y se dice por qué", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    expect(codigoDe(await cambiar(e.administradorDeUnaSucursal, id, "REVENTA"))).toBe(
      "CATALOGO_NECESITA_TODAS_LAS_SUCURSALES",
    );
    expect(await claseDe(id)).toBe("VENDIBLE");
  });

  it("un producto de otra empresa, uno que no existe y un pedido mal formado salen igual: el genérico", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const ajeno = await producto(otra);
    expect(codigoDe(await cambiar(e.gerente, ajeno, "REVENTA"))).toBe(GENERICO);
    expect(
      codigoDe(await cambiar(e.gerente, "00000000-0000-4000-8000-000000000000", "REVENTA")),
    ).toBe(GENERICO);
    expect(codigoDe(await cambiar(e.gerente, ajeno, "INSUMO"))).toBe(GENERICO);
    expect(
      codigoDe(
        await cambiarLaClaseDelProducto(d, e.gerente, {
          productoId: ajeno,
          claseNueva: "REVENTA",
          versionEsperada: 1,
          empresaId: e.empresa,
        }),
      ),
    ).toBe(GENERICO);
    expect(await claseDe(ajeno)).toBe("VENDIBLE");
  });

  it("lo que ata al producto lo frena con el genérico, sin escribir ni auditar", async () => {
    const e = await c.escenario();
    const id = await producto(e, "REVENTA");
    await c.dueno.query(
      `insert into presentacion_de_producto (empresa_id, producto_id, nombre, nombre_clave, cantidad) values ($1, $2, 'Caja', 'caja', 6)`,
      [e.empresa, id],
    );
    expect(codigoDe(await cambiar(e.gerente, id, "VENDIBLE"))).toBe(GENERICO);
    expect(await claseDe(id)).toBe("REVENTA");
    expect(await auditorias(e)).toBe(0);
  });

  it("una versión vieja sale como el genérico y no cambia nada", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    expect(codigoDe(await cambiar(e.gerente, id, "REVENTA", 9))).toBe(GENERICO);
    expect(await claseDe(id)).toBe("VENDIBLE");
  });

  it("repetir el mismo pedido (doble clic) no duplica ni deshace: una sola escritura y una sola auditoría", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    expect(await cambiar(e.gerente, id, "REVENTA")).toMatchObject({
      ok: true,
      dato: { yaEstaba: false },
    });
    expect(await cambiar(e.gerente, id, "REVENTA")).toMatchObject({
      ok: true,
      dato: { version: 2, yaEstaba: true },
    });
    expect(await claseDe(id)).toBe("REVENTA");
    expect(await auditorias(e)).toBe(1);
  });

  it("dos pedidos iguales a la vez: uno cambia, el otro es yaEstaba, una sola auditoría", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    c.armarBarrera(2);
    let resultados;
    try {
      resultados = await Promise.all([
        cambiar(e.gerente, id, "REVENTA"),
        cambiar(e.administrador, id, "REVENTA"),
      ]);
    } finally {
      c.soltarBarrera();
    }
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(resultados.filter((r) => r.ok && r.dato.yaEstaba)).toHaveLength(1);
    expect(await claseDe(id)).toBe("REVENTA");
    expect(await auditorias(e)).toBe(1);
  });
});

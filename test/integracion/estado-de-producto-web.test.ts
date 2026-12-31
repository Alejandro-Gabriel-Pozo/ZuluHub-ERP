import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  cambiarElEstadoDelProducto,
  type DependenciasDeEstadoDeProductoWeb,
} from "../../src/composicion/estado-de-producto-web";
import {
  montarCatalogo,
  precioDeBase,
  productoDeBase,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * «Desactivar» y «Reactivar» un producto desde la web (`estado-de-producto-web.ts`) contra una base real y los roles reales: gerente y administrador pueden, el operador no; el aislamiento entre
 * empresas; el bloqueo con existencia o conteo abierto (texto propio, sin escribir ni auditar); nada se borra (la fila, los precios y la historia quedan); un producto desactivado no se ofrece en la
 * venta y reactivarlo lo devuelve; y las dos reglas que no se negocian: repetir no duplica (la segunda es `yaEstaba`, una sola entrada de auditoría) y dos pedidos a la vez se ponen en fila.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("desactivar y reactivar un producto desde la web", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  let d: DependenciasDeEstadoDeProductoWeb;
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

  const producto = (e: EscenarioDeCatalogo) => productoDeBase(c.dueno, e.empresa, {});
  const cambiar = (contexto: EscenarioDeCatalogo["gerente"], productoId: string, activo: boolean) =>
    cambiarElEstadoDelProducto(d, contexto, { productoId, activo });
  const codigoDe = (r: { ok: boolean; error?: { codigo: string } }) =>
    r.ok ? "OK" : r.error?.codigo;
  const datoDe = <D>(r: { ok: true; dato: D } | { ok: false; error: { codigo: string } }): D => {
    if (!r.ok) throw new Error(`se esperaba un resultado y vino ${r.error.codigo}`);
    return r.dato;
  };
  const activoEn = async (id: string) =>
    (await c.dueno.query<{ activo: boolean }>("select activo from producto where id = $1", [id]))
      .rows[0]?.activo;
  const auditorias = async (e: EscenarioDeCatalogo, accion: string) =>
    (await c.auditoria(e.empresa, accion)).length;

  it("el gerente desactiva y reactiva: el estado cambia y nada se borra (la fila y el precio quedan)", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: id,
      precio: "100.00",
      desde: "2026-01-01T00:00:00Z",
    });

    expect(await cambiar(e.gerente, id, false)).toEqual({
      ok: true,
      dato: { productoId: id, yaEstaba: false },
    });
    expect(await activoEn(id)).toBe(false);
    expect(
      await c.contar("select count(*) as n from precio_de_venta where producto_id = $1", [id]),
    ).toBe(1);

    expect(datoDe(await cambiar(e.gerente, id, true))).toEqual({ productoId: id, yaEstaba: false });
    expect(await activoEn(id)).toBe(true);
    expect(await auditorias(e, "PRODUCTO_DESACTIVADO")).toBe(1);
    expect(await auditorias(e, "PRODUCTO_REACTIVADO")).toBe(1);
  });

  it("un producto desactivado no se ofrece en la venta y reactivarlo lo devuelve", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    await precioDeBase(c.dueno, {
      empresa: e.empresa,
      producto: id,
      precio: "100.00",
      desde: "2026-01-01T00:00:00Z",
    });
    const ofrecidos = async () => {
      const r = await c.consultas.productosParaVender(e.gerente, { sucursalId: e.sucursal });
      if (!r.ok) throw new Error("se esperaba la lista para vender");
      return r.valor.productos.map((p) => p.id);
    };
    expect(await ofrecidos()).toContain(id);

    datoDe(await cambiar(e.gerente, id, false));
    expect(await ofrecidos()).not.toContain(id);

    datoDe(await cambiar(e.gerente, id, true));
    expect(await ofrecidos()).toContain(id);
  });

  it("el administrador puede; el operador no (SIN_PERMISO) y nada cambia ni se audita", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    expect(codigoDe(await cambiar(e.operador, id, false))).toBe("SIN_PERMISO");
    expect(await activoEn(id)).toBe(true);
    expect(await auditorias(e, "PRODUCTO_DESACTIVADO")).toBe(0);

    expect(codigoDe(await cambiar(e.administrador, id, false))).toBe("OK");
    expect(codigoDe(await cambiar(e.operador, id, true))).toBe("SIN_PERMISO");
    expect(await activoEn(id)).toBe(false);
    expect(codigoDe(await cambiar(e.administrador, id, true))).toBe("OK");
    expect(await activoEn(id)).toBe(true);
  });

  it("aislamiento: otra empresa no puede cambiar el estado (el genérico, igual que un producto inexistente)", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const id = await producto(e);

    const ajeno = await cambiar(otra.gerente, id, false);
    const inexistente = await cambiar(otra.gerente, "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b", false);

    expect(codigoDe(ajeno)).toBe(GENERICO);
    expect(ajeno).toEqual(inexistente);
    expect(await activoEn(id)).toBe(true);
    expect(await auditorias(e, "PRODUCTO_DESACTIVADO")).toBe(0);
  });

  it("con existencia no se desactiva (texto propio), sin escribir ni auditar; con 0 sí; reactivar no tiene condiciones", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    c.stock.limpiar();
    c.stock.fijarExistencia(id, e.sucursal, 4);

    expect(codigoDe(await cambiar(e.gerente, id, false))).toBe("CATALOGO_PRODUCTO_CON_EXISTENCIA");
    expect(await activoEn(id)).toBe(true);
    expect(await auditorias(e, "PRODUCTO_DESACTIVADO")).toBe(0);

    c.stock.fijarExistencia(id, e.sucursal, 0);
    expect(codigoDe(await cambiar(e.gerente, id, false))).toBe("OK");
    c.stock.fijarExistencia(id, e.sucursal, 3);
    expect(codigoDe(await cambiar(e.gerente, id, true))).toBe("OK");
    c.stock.limpiar();
  });

  it("idempotencia: el mismo pedido repetido deja el estado y UNA entrada de auditoría; la segunda es yaEstaba y no deshace", async () => {
    const e = await c.escenario();
    const id = await producto(e);

    const primera = datoDe(await cambiar(e.gerente, id, false));
    const segunda = datoDe(await cambiar(e.gerente, id, false));

    expect(primera.yaEstaba).toBe(false);
    expect(segunda.yaEstaba).toBe(true);
    expect(await activoEn(id)).toBe(false);
    expect(await auditorias(e, "PRODUCTO_DESACTIVADO")).toBe(1);

    datoDe(await cambiar(e.gerente, id, true));
    expect(datoDe(await cambiar(e.gerente, id, true)).yaEstaba).toBe(true);
    expect(await auditorias(e, "PRODUCTO_REACTIVADO")).toBe(1);
  });

  it("concurrencia: el mismo pedido cuatro veces a la vez (doble toque, dos pestañas) escribe una sola vez", async () => {
    const e = await c.escenario();
    const id = await producto(e);

    const resultados = await Promise.all([1, 2, 3, 4].map(() => cambiar(e.gerente, id, false)));

    expect(resultados.map(codigoDe)).toEqual(["OK", "OK", "OK", "OK"]);
    expect(resultados.filter((r) => r.ok && !r.dato.yaEstaba)).toHaveLength(1);
    expect(await activoEn(id)).toBe(false);
    expect(await auditorias(e, "PRODUCTO_DESACTIVADO")).toBe(1);
  });

  it("concurrencia: desactivar y reactivar a la vez se ponen en fila; el estado final es el del último en entrar y la auditoría lo cuenta", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    for (let ronda = 0; ronda < 4; ronda += 1) {
      const resultados = await Promise.all([
        cambiar(e.gerente, id, false),
        cambiar(e.administrador, id, true),
      ]);
      expect(resultados.map(codigoDe)).toEqual(["OK", "OK"]);
      const desactivados = await auditorias(e, "PRODUCTO_DESACTIVADO");
      const reactivados = await auditorias(e, "PRODUCTO_REACTIVADO");
      // Cada cambio real deja su entrada: el estado final se explica por la diferencia.
      expect(desactivados - reactivados).toBe((await activoEn(id)) ? 0 : 1);
    }
  });

  it("limitado a sus sucursales: ni desactiva ni reactiva, y se dice por qué", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    for (const activo of [false, true]) {
      const r = await cambiarElEstadoDelProducto(d, e.administradorDeUnaSucursal, {
        productoId: id,
        activo,
      });
      expect(codigoDe(r)).toBe("CATALOGO_NECESITA_TODAS_LAS_SUCURSALES");
    }
    expect(await activoEn(id)).toBe(true);
  });

  it("una forma inválida no llega a la base (el genérico) y una clave de más se rechaza entera", async () => {
    const e = await c.escenario();
    const id = await producto(e);
    const respuestas = [
      await cambiarElEstadoDelProducto(d, e.gerente, { productoId: id }),
      await cambiarElEstadoDelProducto(d, e.gerente, { productoId: "x", activo: false }),
      await cambiarElEstadoDelProducto(d, e.gerente, { productoId: id, activo: "false" }),
      await cambiarElEstadoDelProducto(d, e.gerente, {
        productoId: id,
        activo: false,
        empresaId: e.empresa,
      }),
    ];
    for (const r of respuestas) expect(codigoDe(r)).toBe(GENERICO);
    expect(await activoEn(id)).toBe(true);
  });
});

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  nombreAlAzarDeProducto,
  montarCatalogo,
  nuevoId,
  precioDeBase,
  productoDeBase,
  valorDe,
  type EscenarioDeCatalogo,
} from "./catalogo-apoyo";

/**
 * Las promociones que se pueden VENDER hoy en una sucursal (E8-T10, PR-E1a; DEC-CAT-073) con la base real: las mismas reglas que el cobro (activo, se vende, con precio),
 * solo las activas, un lugar sin nada que ofrecer saca a la promoción, el permiso de mirar (`productos.ver`, los tres roles), la sucursal dentro del alcance y el aislamiento
 * entre empresas. Previene: una hoja de venta que ofrezca un plato que el servidor va a rechazar, o una promoción pausada o ajena a la venta.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

const AHORA = "2026-01-01T00:00:00Z";

describe.skipIf(base === null)("promociones para vender", () => {
  let c: Awaited<ReturnType<typeof montarCatalogo>>;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCatalogo(base, { conjuntos: true, conexiones: 6 });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const plato = async (e: EscenarioDeCatalogo, seccion: string | null = null) => {
    const id = await productoDeBase(c.dueno, e.empresa, {
      nombre: nombreAlAzarDeProducto("Plato"),
    });
    if (seccion !== null) {
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
        id,
        seccion,
      ]);
    }
    await precioDeBase(c.dueno, { empresa: e.empresa, producto: id, precio: "1000", desde: AHORA });
    return id;
  };
  const seccion = async (e: EscenarioDeCatalogo, nombre: string) => {
    const id = nuevoId();
    await c.dueno.query(
      "insert into seccion_de_vidriera (id, empresa_id, nombre, nombre_clave, orden) values ($1, $2, $3, $4, 0)",
      [id, e.empresa, nombre, nombre.toLowerCase()],
    );
    return id;
  };
  const crear = async (
    e: EscenarioDeCatalogo,
    componentes: unknown[],
    nombre = nombreAlAzarDeProducto("Promo"),
  ) => {
    const id = nuevoId();
    valorDe(
      await c.casos.crearConjunto(e.administrador, {
        id,
        precioId: nuevoId(),
        versionId: nuevoId(),
        nombre,
        precio: "5000",
        componentes: componentes as never,
      }),
    );
    return id;
  };
  const leer = async (e: EscenarioDeCatalogo, contexto = e.gerente) =>
    valorDe(await c.consultas.promocionesParaVender(contexto, { sucursalId: e.sucursal }));

  it("trae una promoción activa con su precio, el plato fijo y los platos a elegir con su nombre; solo lo declarado", async () => {
    const e = await c.escenario();
    const bebidas = await seccion(e, "Bebidas");
    const fijo = await plato(e);
    const jugo = await plato(e, bebidas);
    const soda = await plato(e, bebidas);
    const id = await crear(e, [
      { tipo: "FIJO", cantidad: 1, productoId: fijo },
      { tipo: "ELECCION_EN_SECCION", cantidad: 2, seccionDeCartaId: bebidas, platos: [] },
    ]);
    const { promociones, incompleta } = await leer(e);
    expect(incompleta).toBe(false);
    const promo = promociones.find((p) => p.id === id);
    expect(promo?.precio).toMatch(/^5000(\.0+)?$/);
    expect(promo?.lugares).toHaveLength(2);
    expect(promo?.lugares[0]).toMatchObject({ cantidad: 1, fijo: true });
    expect(promo?.lugares[0]?.elegibles.map((x) => x.productoId)).toEqual([fijo]);
    expect(promo?.lugares[1]).toMatchObject({ cantidad: 2, fijo: false });
    expect(promo?.lugares[1]?.elegibles.map((x) => x.productoId).sort()).toEqual(
      [jugo, soda].sort(),
    );
    expect(Object.keys(promo ?? {}).sort()).toEqual(["id", "lugares", "nombre", "precio"]);
  });

  it("una promoción pausada no sale; reactivada, vuelve", async () => {
    const e = await c.escenario();
    const id = await crear(e, [{ tipo: "FIJO", cantidad: 1, productoId: await plato(e) }]);
    expect((await leer(e)).promociones.some((p) => p.id === id)).toBe(true);
    valorDe(await c.casos.pausarConjunto(e.gerente, { productoId: id }));
    expect((await leer(e)).promociones.some((p) => p.id === id)).toBe(false);
    valorDe(await c.casos.reactivarConjunto(e.gerente, { productoId: id }));
    expect((await leer(e)).promociones.some((p) => p.id === id)).toBe(true);
  });

  it("un lugar sin nada que ofrecer hoy (plato inactivo o sin precio) saca a la promoción de la venta", async () => {
    const e = await c.escenario();
    const fijo = await plato(e);
    const id = await crear(e, [{ tipo: "FIJO", cantidad: 1, productoId: fijo }]);
    await c.dueno.query("update producto set activo = false where id = $1", [fijo]);
    expect((await leer(e)).promociones.some((p) => p.id === id)).toBe(false);
  });

  it("los tres roles pueden mirarla; otra empresa no ve la de esta; una sucursal ajena al alcance o inexistente falla cerrada", async () => {
    const e = await c.escenario();
    const otra = await c.escenario();
    const id = await crear(e, [{ tipo: "FIJO", cantidad: 1, productoId: await plato(e) }]);
    for (const contexto of [e.gerente, e.administrador, e.operador]) {
      expect((await leer(e, contexto)).promociones.some((p) => p.id === id)).toBe(true);
    }
    expect((await leer(otra)).promociones.some((p) => p.id === id)).toBe(false);
    expect(
      await c.consultas.promocionesParaVender(e.gerente, { sucursalId: otra.sucursal }),
    ).toMatchObject({ ok: false });
    expect(
      await c.consultas.promocionesParaVender(e.gerente, { sucursalId: nuevoId() }),
    ).toMatchObject({ ok: false });
    expect(
      await c.consultas.promocionesParaVender(e.gerente, { sucursalId: "no-es-uuid" }),
    ).toMatchObject({ ok: false, error: "SUCURSAL_NO_ENCONTRADA" });
  });

  it("leer dos veces da lo mismo y no escribe nada", async () => {
    const e = await c.escenario();
    await crear(e, [{ tipo: "FIJO", cantidad: 1, productoId: await plato(e) }]);
    const antes = await c.auditoria(e.empresa);
    const a = await leer(e);
    const b = await leer(e);
    expect(b).toEqual(a);
    expect(await c.auditoria(e.empresa)).toHaveLength(antes.length);
  });

  it("la sección entera no ofrece sus servicios; una sección de solo servicios no se guarda", async () => {
    const e = await c.escenario();
    const platos = await seccion(e, "Platos");
    const peluqueria = await seccion(e, "Peluquería");
    const bien = await plato(e, platos);
    const servicio = async (s: string) => {
      const id = await productoDeBase(c.dueno, e.empresa, { tipo: "SERVICIO" });
      await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [id, s]);
      await precioDeBase(c.dueno, {
        empresa: e.empresa,
        producto: id,
        precio: "700",
        desde: AHORA,
      });
    };
    await servicio(platos);
    await servicio(peluqueria);
    const entera = (s: string) => ({
      tipo: "ELECCION_EN_SECCION",
      cantidad: 1,
      seccionDeCartaId: s,
      platos: [],
    });
    const id = await crear(e, [entera(platos)]);
    const promo = (await leer(e)).promociones.find((p) => p.id === id);
    expect(promo?.lugares[0]?.elegibles.map((x) => x.productoId)).toEqual([bien]);
    const rechazada = await c.casos.crearConjunto(e.administrador, {
      id: nuevoId(),
      precioId: nuevoId(),
      versionId: nuevoId(),
      nombre: nombreAlAzarDeProducto("Promo"),
      precio: "5000",
      componentes: [entera(peluqueria)] as never,
    });
    expect(rechazada).toMatchObject({ ok: false, error: { causa: "SOLO_SERVICIOS", posicion: 1 } });
  });

  it("una promoción que ya existía no ofrece ni vende el servicio que se agrega después a la sección", async () => {
    const e = await c.escenario();
    const platos = await seccion(e, "Platos");
    const bien = await plato(e, platos);
    const id = await crear(e, [
      { tipo: "ELECCION_EN_SECCION", cantidad: 1, seccionDeCartaId: platos, platos: [] },
    ]);
    // El alta del servicio en la sección y el alta de otra promoción sobre ella, a la vez.
    const servicio = nuevoId();
    await Promise.all([
      (async () => {
        await productoDeBase(c.dueno, e.empresa, { id: servicio, tipo: "SERVICIO" });
        await c.dueno.query("update producto set seccion_de_vidriera_id = $2 where id = $1", [
          servicio,
          platos,
        ]);
        await precioDeBase(c.dueno, {
          empresa: e.empresa,
          producto: servicio,
          precio: "700",
          desde: AHORA,
        });
      })(),
      crear(e, [
        { tipo: "ELECCION_EN_SECCION", cantidad: 1, seccionDeCartaId: platos, platos: [] },
      ]),
    ]);
    const { promociones } = await leer(e);
    expect(promociones.length).toBe(2);
    for (const p of promociones) {
      expect(p.lugares[0]?.elegibles.map((x) => x.productoId)).toEqual([bien]);
    }
    expect(promociones.map((p) => p.id)).toContain(id);
  });
});

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  darDeAltaDesdeLaCompra,
  type DependenciasDeAltaDesdeLaCompraWeb,
} from "../../src/composicion/alta-de-producto-desde-la-compra-web";
import { nombreAlAzarDeProducto } from "./catalogo-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { nuevoId } from "./stock-casos-apoyo";

/**
 * «Nuevo producto» desde «Nueva compra» (DEC-COM-210) contra una base real y los roles reales: usa el alta del catálogo y devuelve el producto GUARDADO; la alícuota es opcional y sin elegir queda sin
 * alícuota (nunca 0 %); doble toque o a la vez no duplica; el mismo nombre a la vez deja uno solo; sin permiso no escribe; una empresa no ve ni pisa a la otra.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const RONDAS = 3;
const GENERICO = "CATALOGO_ACCION_NO_PERMITIDA";

describe.skipIf(base === null)("alta de producto desde la compra", () => {
  let c: MontajeDeCompras;
  let e: EscenarioDeCompras;
  let d: DependenciasDeAltaDesdeLaCompraWeb;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    e = await c.escenario();
    d = {
      casosDeUsoDeCatalogo: () => c.catalogoCasos,
      casosDeUsoDeStock: () => c.stockCasos,
      consultas: () => c.consultas,
      respuesta: { registrar: () => undefined },
    };
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const pedido = (cambio: Record<string, unknown> = {}) => ({
    claveDeCreacion: nuevoId(),
    claseDeUso: "INSUMO",
    unidadBaseId: "KILOGRAMO",
    nombre: nombreAlAzarDeProducto(),
    alicuota: "",
    ...cambio,
  });
  const conNombre = (nombre: string, empresa = e.empresa) =>
    c.contar("select count(*) as n from producto where empresa_id = $1 and nombre = $2", [
      empresa,
      nombre,
    ]);
  const alicuotaDe = async (id: string) =>
    (
      await c.filas<{ alicuota: string | null }>(
        "select alicuota_iva as alicuota from producto where id = $1",
        [id],
      )
    )[0]?.alicuota;
  const rechazo = (r: Awaited<ReturnType<typeof darDeAltaDesdeLaCompra>>) =>
    r.ok ? null : r.error.codigo;

  it.each(["MATERIA_PRIMA", "INSUMO", "REVENTA"])(
    "%s: se crea, queda controlando stock y vuelve el producto guardado, sin alícuota si no se eligió",
    async (claseDeUso) => {
      const p = pedido({ claseDeUso, unidadBaseId: "UNIDAD" });
      const r = await darDeAltaDesdeLaCompra(d, e.gerente, p);
      expect(r).toEqual({
        ok: true,
        dato: {
          producto: {
            productoId: p.claveDeCreacion,
            nombre: p.nombre,
            unidadBase: "UNIDAD",
            clase: claseDeUso,
            alicuota: null,
            presentaciones: [],
          },
          sinControlar: false,
        },
      });
      expect(await alicuotaDe(p.claveDeCreacion)).toBeNull();
    },
  );

  it("la alícuota elegida queda en la ficha y vuelve en el producto; una que no es de producto no escribe nada", async () => {
    const p = pedido({ alicuota: "10.5" });
    const r = await darDeAltaDesdeLaCompra(d, e.gerente, p);
    expect(r).toMatchObject({ ok: true, dato: { producto: { alicuota: "10.5" } } });
    const mala = pedido({ alicuota: "EXENTO" });
    expect((await darDeAltaDesdeLaCompra(d, e.gerente, mala)).ok).toBe(false);
    expect(await conNombre(mala.nombre)).toBe(0);
  });

  it("IDEMPOTENCIA y doble toque: la misma clave, a la vez, deja un solo producto y las dos respuestas lo devuelven", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda += 1) {
      const p = pedido();
      const dos = await Promise.all([
        darDeAltaDesdeLaCompra(d, e.gerente, p),
        darDeAltaDesdeLaCompra(d, e.gerente, p),
      ]);
      expect(dos.map((r) => (r.ok ? r.dato.producto.productoId : null))).toEqual([
        p.claveDeCreacion,
        p.claveDeCreacion,
      ]);
      expect(await conNombre(p.nombre)).toBe(1);
    }
  });

  it("CONCURRENCIA: dos altas con el mismo nombre a la vez dejan una sola y la otra recibe el nombre repetido", async () => {
    for (let ronda = 0; ronda < RONDAS; ronda += 1) {
      const nombre = nombreAlAzarDeProducto();
      const dos = await Promise.all([
        darDeAltaDesdeLaCompra(d, e.gerente, pedido({ nombre })),
        darDeAltaDesdeLaCompra(d, e.gerente, pedido({ nombre })),
      ]);
      expect(dos.map((r) => r.ok).sort()).toEqual([false, true]);
      expect(dos.map(rechazo).filter(Boolean)).toEqual(["CATALOGO_NOMBRE_REPETIDO"]);
      expect(await conNombre(nombre)).toBe(1);
    }
  });

  it("sin permiso de crear (operador) no se escribe nada", async () => {
    const p = pedido();
    expect((await darDeAltaDesdeLaCompra(d, e.operador, p)).ok).toBe(false);
    expect(await conNombre(p.nombre)).toBe(0);
  });

  it("una clase que no se compra, o un pedido sin forma, sale como el genérico sin escribir", async () => {
    for (const claseDeUso of ["ELABORADO", "VENDIBLE", "OTRA"]) {
      const p = pedido({ claseDeUso });
      expect(rechazo(await darDeAltaDesdeLaCompra(d, e.gerente, p))).toBe(GENERICO);
      expect(await conNombre(p.nombre)).toBe(0);
    }
    expect(rechazo(await darDeAltaDesdeLaCompra(d, e.gerente, {}))).toBe(GENERICO);
  });

  it("AISLAMIENTO: el mismo nombre se puede usar en otra empresa, y con la clave de una ajena no se ve ni se pisa su producto", async () => {
    const otra = await c.escenario();
    const p = pedido();
    await darDeAltaDesdeLaCompra(d, e.gerente, p);
    const ajeno = await darDeAltaDesdeLaCompra(d, otra.gerente, {
      ...p,
      claveDeCreacion: nuevoId(),
    });
    expect(ajeno.ok).toBe(true);
    const conClaveAjena = await darDeAltaDesdeLaCompra(d, otra.gerente, {
      ...pedido(),
      claveDeCreacion: p.claveDeCreacion,
    });
    expect(conClaveAjena.ok).toBe(false);
    expect(await conNombre(p.nombre)).toBe(1);
  });
});

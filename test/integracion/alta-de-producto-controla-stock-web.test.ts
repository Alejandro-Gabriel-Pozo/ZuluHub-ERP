import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  crearElProducto,
  type DependenciasDeAltaDeProductoWeb,
} from "../../src/composicion/alta-de-producto-web";
import { err } from "../../src/primitivas/resultado/resultado";
import { nombreAlAzarDeProducto } from "./catalogo-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { nuevoId } from "./stock-casos-apoyo";

/**
 * E1-01: la materia prima NUEVA nace controlando stock (dueño). El alta completa de un producto (`crearElProducto`) deja el artículo de stock de una materia prima, con la misma garantía que el alta rápida:
 * repetir el pedido (o hacerlo a la vez) no duplica el producto, el artículo ni la auditoría; sin permiso de controlar el producto se crea igual y lo dice; si se corta entre crear y controlar, repetir termina
 * el control; una empresa no toca a la otra. Las demás clases no cambian: no se les crea artículo.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });
const RONDAS = 3;

describe.skipIf(base === null)(
  "alta de un producto: la materia prima nace controlando stock",
  () => {
    let c: MontajeDeCompras;
    let e: EscenarioDeCompras;
    let d: DependenciasDeAltaDeProductoWeb;

    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      e = await c.escenario();
      d = {
        casosDeUso: () => c.catalogoCasos,
        casosDeUsoDeStock: () => c.stockCasos,
        consultas: () => {
          throw new Error("el alta no lee las opciones");
        },
        respuesta: { registrar: () => undefined },
      };
    });
    afterAll(async () => {
      if (base !== null) await c.cerrar();
    });

    const pedido = (cambio: Record<string, unknown> = {}) => ({
      claveDeCreacion: nuevoId(),
      claseDeUso: "MATERIA_PRIMA",
      unidadBaseId: "KILOGRAMO",
      nombre: nombreAlAzarDeProducto(),
      nombreDeCocina: "",
      codigo: "",
      codigoDeBarras: "",
      alicuota: "",
      seccionDeCartaId: "",
      ...cambio,
    });
    const articulos = (productoId: string) =>
      c.contar("select count(*) as n from articulo_de_stock where producto_id = $1 and activo", [
        productoId,
      ]);
    const auditorias = (accion: string, empresa = e.empresa) =>
      c.contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1 and accion = $2",
        [empresa, accion],
      );

    it("una materia prima nueva queda con su artículo de stock activo, una auditoría de producto y una de control", async () => {
      const p = pedido();
      const productosAntes = await auditorias("PRODUCTO_CREADO");
      const controlesAntes = await auditorias("ARTICULO_CONTROLADO");
      const r = await crearElProducto(d, e.gerente, p);
      expect(r).toEqual({
        ok: true,
        dato: {
          productoId: p.claveDeCreacion,
          yaExistia: false,
          controlado: true,
          sinControlar: false,
        },
      });
      expect(await articulos(p.claveDeCreacion)).toBe(1);
      expect(await auditorias("PRODUCTO_CREADO")).toBe(productosAntes + 1);
      expect(await auditorias("ARTICULO_CONTROLADO")).toBe(controlesAntes + 1);
    });

    it("las otras clases no cambian: un vendible, un elaborado y un insumo se crean sin artículo de stock", async () => {
      for (const claseDeUso of ["VENDIBLE", "ELABORADO", "INSUMO", "REVENTA"]) {
        const p = pedido({ claseDeUso, unidadBaseId: "UNIDAD", alicuota: "21" });
        const r = await crearElProducto(d, e.gerente, p);
        expect(r).toMatchObject({ ok: true, dato: { controlado: false, sinControlar: false } });
        expect(await articulos(p.claveDeCreacion)).toBe(0);
      }
    });

    const reventa = (cambio: Record<string, unknown> = {}) =>
      pedido({ claseDeUso: "REVENTA", unidadBaseId: "UNIDAD", alicuota: "21", ...cambio });

    it("H9: una reventa tildada con «Se controla el stock» queda con su artículo y su auditoría de control; sin tildar, sin artículo", async () => {
      const controlesAntes = await auditorias("ARTICULO_CONTROLADO");
      const sin = reventa();
      expect(await crearElProducto(d, e.gerente, sin)).toMatchObject({
        ok: true,
        dato: { controlado: false, sinControlar: false },
      });
      expect(await articulos(sin.claveDeCreacion)).toBe(0);
      expect(await auditorias("ARTICULO_CONTROLADO")).toBe(controlesAntes);

      const con = reventa({ seControlaElStock: true });
      expect(await crearElProducto(d, e.gerente, con)).toEqual({
        ok: true,
        dato: {
          productoId: con.claveDeCreacion,
          yaExistia: false,
          controlado: true,
          sinControlar: false,
        },
      });
      expect(await articulos(con.claveDeCreacion)).toBe(1);
      expect(await auditorias("ARTICULO_CONTROLADO")).toBe(controlesAntes + 1);
    });

    it("H9 IDEMPOTENCIA Y CONCURRENCIA: la reventa tildada repetida o creada a la vez deja un solo producto y un solo artículo", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const p = reventa({ seControlaElStock: true });
        await Promise.all([
          crearElProducto(d, e.gerente, p),
          crearElProducto(d, e.gerente, p),
          crearElProducto(d, e.administrador, p),
        ]);
        expect(await crearElProducto(d, e.gerente, p)).toEqual({
          ok: true,
          dato: {
            productoId: p.claveDeCreacion,
            yaExistia: true,
            controlado: true,
            sinControlar: false,
          },
        });
        expect(
          await c.contar("select count(*) as n from producto where id = $1", [p.claveDeCreacion]),
        ).toBe(1);
        expect(await articulos(p.claveDeCreacion)).toBe(1);
      }
    });

    it("H9: una reventa tildada SIN permiso de controlar se crea igual, sin artículo, y la respuesta lo dice", async () => {
      const sinControl: DependenciasDeAltaDeProductoWeb = {
        ...d,
        casosDeUsoDeStock: () => ({ controlarArticulo: () => Promise.resolve(err("SIN_PERMISO")) }),
      };
      const p = reventa({ seControlaElStock: true });
      expect(await crearElProducto(sinControl, e.gerente, p)).toEqual({
        ok: true,
        dato: {
          productoId: p.claveDeCreacion,
          yaExistia: false,
          controlado: false,
          sinControlar: true,
        },
      });
      expect(await articulos(p.claveDeCreacion)).toBe(0);
    });

    it("IDEMPOTENCIA: repetir el mismo pedido devuelve el producto ya creado y controlado, sin otro artículo ni otra auditoría", async () => {
      const p = pedido();
      await crearElProducto(d, e.gerente, p);
      const auditoriasAntes = await c.contar(
        "select count(*) as n from auditoria_empresa where empresa_id = $1",
        [e.empresa],
      );
      for (let i = 0; i < RONDAS; i++) {
        expect(await crearElProducto(d, e.gerente, p)).toEqual({
          ok: true,
          dato: {
            productoId: p.claveDeCreacion,
            yaExistia: true,
            controlado: true,
            sinControlar: false,
          },
        });
      }
      expect(await articulos(p.claveDeCreacion)).toBe(1);
      expect(
        await c.contar("select count(*) as n from auditoria_empresa where empresa_id = $1", [
          e.empresa,
        ]),
      ).toBe(auditoriasAntes);
    });

    it("CONCURRENCIA: el mismo pedido a la vez deja un solo producto y un solo artículo", async () => {
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const p = pedido();
        const rs = await Promise.all([
          crearElProducto(d, e.gerente, p),
          crearElProducto(d, e.gerente, p),
          crearElProducto(d, e.administrador, p),
        ]);
        expect(rs.filter((r) => r.ok && r.dato.controlado).length).toBeGreaterThanOrEqual(1);
        expect(
          await c.contar("select count(*) as n from producto where id = $1", [p.claveDeCreacion]),
        ).toBe(1);
        expect(await articulos(p.claveDeCreacion)).toBe(1);
      }
    });

    it("sin permiso de controlar el producto SE CREA igual y la respuesta dice que no quedó controlado", async () => {
      const sinControl: DependenciasDeAltaDeProductoWeb = {
        ...d,
        casosDeUsoDeStock: () => ({ controlarArticulo: () => Promise.resolve(err("SIN_PERMISO")) }),
      };
      const p = pedido();
      expect(await crearElProducto(sinControl, e.gerente, p)).toEqual({
        ok: true,
        dato: {
          productoId: p.claveDeCreacion,
          yaExistia: false,
          controlado: false,
          sinControlar: true,
        },
      });
      expect(await articulos(p.claveDeCreacion)).toBe(0);
    });

    it("si se corta entre crear y controlar, el producto queda creado y repetir el mismo pedido termina el control sin duplicar", async () => {
      const cortado: DependenciasDeAltaDeProductoWeb = {
        ...d,
        casosDeUsoDeStock: () => ({
          controlarArticulo: () => Promise.reject(new Error("se cortó")),
        }),
      };
      const p = pedido();
      expect((await crearElProducto(cortado, e.gerente, p)).ok).toBe(false);
      expect(await articulos(p.claveDeCreacion)).toBe(0);
      expect(await crearElProducto(d, e.gerente, p)).toEqual({
        ok: true,
        dato: {
          productoId: p.claveDeCreacion,
          yaExistia: true,
          controlado: true,
          sinControlar: false,
        },
      });
      expect(await articulos(p.claveDeCreacion)).toBe(1);
      expect(
        await c.contar("select count(*) as n from producto where id = $1", [p.claveDeCreacion]),
      ).toBe(1);
    });

    it("AISLAMIENTO: el artículo queda en la empresa que creó la materia prima y no en la otra", async () => {
      const otra = await c.escenario();
      const p = pedido();
      await crearElProducto(d, e.gerente, p);
      expect(
        await c.contar(
          "select count(*) as n from articulo_de_stock where producto_id = $1 and empresa_id = $2",
          [p.claveDeCreacion, otra.empresa],
        ),
      ).toBe(0);
      expect(
        await c.contar(
          "select count(*) as n from articulo_de_stock where producto_id = $1 and empresa_id = $2",
          [p.claveDeCreacion, e.empresa],
        ),
      ).toBe(1);
    });

    it("una compra de una materia prima NUEVA mueve el stock: entra la cantidad y la existencia la muestra", async () => {
      const p = pedido({ nombre: nombreAlAzarDeProducto() });
      await crearElProducto(d, e.gerente, p);
      // El depósito es el «De venta» que nació solo al controlar la primera materia prima: la compra entra ahí sin que nadie lo cargue.
      const deposito = (
        await c.filas<{ id: string }>(
          "select id from deposito where sucursal_id = $1 and de_venta",
          [e.sucursal],
        )
      )[0]?.id as string;
      const proveedor = await c.proveedor(e.operador);
      const articulo = (
        await c.filas<{ id: string }>("select id from articulo_de_stock where producto_id = $1", [
          p.claveDeCreacion,
        ])
      )[0]?.id as string;
      const { registrarLaCompra } = await import("../../src/composicion/comprar-web");
      const r = await registrarLaCompra(
        { casosDeUso: () => c.casos, respuesta: { registrar: () => undefined } },
        e.operador,
        e.sucursal,
        {
          clave: nuevoId(),
          proveedorId: proveedor,
          renglones: [
            {
              productoId: p.claveDeCreacion,
              unidadDeCompraId: "KILOGRAMO",
              cantidad: "20",
              precioPor: "UNIDAD",
              unidadDePrecioId: "KILOGRAMO",
              precio: "1500",
            },
          ],
        },
      );
      expect(r).toMatchObject({ ok: true });
      expect(await c.existencia(deposito, articulo)).toBe("20.0000");
    });
  },
);

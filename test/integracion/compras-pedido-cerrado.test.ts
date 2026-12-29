import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Volver a pedir lo de un pedido CERRADO a mano (DEC-COM-264; 0283): se avisa y deja seguir; uno abierto sigue impidiéndolo, también con dos pedidos a la vez.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    compras: { ...CATALOGO_DE_MODULOS.compras, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("compras: volver a pedir lo de un pedido cerrado", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const listo = async () => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.test",
      }),
    );
    return { m, factura: await gastoDe(c, m, "10000.00", "12100.00") };
  };
  const clave = () => nuevoId().replaceAll("-", "");
  const pedir = (m: MundoDePagos, factura: string, conClave = clave()) =>
    c.casos.enviarPedidoDePago(m.e.gerente, {
      clave: conClave,
      facturas: [{ comprobanteId: factura, importe: "100.00" }],
    });
  const pedidoDe = async (m: MundoDePagos, factura: string) =>
    valorDe(await pedir(m, factura)).pedidos[0]?.pedidoId ?? "";
  const pedibles = async (m: MundoDePagos) =>
    valorDe(
      await c.consultas.facturasPediblesDelProveedor(m.e.gerente, { proveedorId: m.proveedor }),
    ).facturas.map((f) => [f.comprobanteId, f.pedidoCerrado]);
  const pedidos = (m: MundoDePagos) =>
    c.contar("select count(*) as n from pedido_de_pago where empresa_id = $1", [m.e.empresa]);

  it("sin pedido cerrado no hay aviso; con el pedido abierto la factura no se ofrece ni se puede pedir", async () => {
    const { m, factura } = await listo();
    expect(await pedibles(m)).toEqual([[factura, null]]);
    await pedidoDe(m, factura);
    expect(await pedibles(m)).toEqual([]);
    expect((await pedir(m, factura)).ok).toBe(false);
    expect(await pedidos(m)).toBe(1);
  });

  it("cerrado el pedido, se ofrece con su número y se puede pedir; el mismo envío dos veces a la vez es UN pedido", async () => {
    const { m, factura } = await listo();
    const primero = await pedidoDe(m, factura);
    valorDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: primero }));
    expect(await pedibles(m)).toEqual([[factura, 1]]);
    const misma = clave();
    const dos = await Promise.all([pedir(m, factura, misma), pedir(m, factura, misma)]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(await pedidos(m)).toBe(2);
    // El que ahora cuenta para «¿Este pago es el del pedido…?» es el abierto, no el cerrado.
    const vigente = valorDe(
      (await c.consultas.pedidoActivoDeLaFactura(m.e.gerente, { comprobanteId: factura })) as never,
    ) as { pedidoId: string; numero: number };
    expect(vigente.numero).toBe(2);
  });

  it("dos pedidos distintos a la vez sobre lo de un pedido cerrado: entra uno", async () => {
    const { m, factura } = await listo();
    valorDe(
      await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: await pedidoDe(m, factura) }),
    );
    const dos = await Promise.all([pedir(m, factura), pedir(m, factura)]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(await pedidos(m)).toBe(2);
  });

  it("REVERSIÓN de 0283: vuelve el candado de 0281 (lo de un pedido cerrado no se puede volver a pedir) y la migración se puede volver a aplicar", async () => {
    const leer = (ruta: string) =>
      readFile(join(import.meta.dirname, "../../migraciones", ruta), "utf8");
    const propia = await montarCompras(base as NonNullable<typeof base>);
    try {
      const funcion = async () =>
        (
          await propia.dueno.query<{ d: string }>(
            "select pg_get_functiondef('public.pedido_factura_en_un_solo_pedido()'::regprocedure) as d",
          )
        ).rows[0]?.d ?? "";
      expect(await funcion()).toContain("cierre_de_pedido");
      await propia.dueno.query(
        await leer("reversiones/0283_revertir_pedir_de_nuevo_lo_de_un_pedido_cerrado.sql"),
      );
      expect(await funcion()).not.toContain("cierre_de_pedido");
      await propia.dueno.query(await leer("0283_pedir_de_nuevo_lo_de_un_pedido_cerrado.sql"));
      expect(await funcion()).toContain("cierre_de_pedido");
    } finally {
      await propia.cerrar();
    }
  });
});

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { leerLoPedible, pedirElPago } from "../../src/composicion/pedir-pago-web";
import { crearManejadorDeEnviarPedidoDePago } from "../../src/modulos/compras/publico";
import { empresaId as comoEmpresa } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * «Pedir el pago de facturas a Administración» por la composición web, con base real: qué facturas se ofrecen, que un doble toque es UN pedido y UN correo, que sin el envío configurado no se ofrece ni se acepta, y que
 * ni quien no tiene permiso ni otra empresa piden.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
    compras: { ...CATALOGO_DE_MODULOS.compras, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
  },
  permisos: PERMISOS_DE_EMPRESA,
};

describe.skipIf(base === null)("pedir el pago: composición web", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base !== null) c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const dependencias = (configurado = true) => ({
    casosDeUso: () => c.casos,
    consultas: () => c.consultas,
    envioConfigurado: () => configurado,
    respuesta: { registrar: () => undefined },
  });
  const proveedorDe = async (factura: string) => {
    const r = await c.dueno.query(
      "select proveedor_id as p from comprobante_de_proveedor where id = $1",
      [factura],
    );
    return (r.rows[0] as { p: string }).p;
  };
  const armar = async (conDestinatario = true) => {
    const m = await armarMundo(c);
    if (conDestinatario) {
      valorDe(
        await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
          direccion: "administracion@hotel.com",
        }),
      );
    }
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    return { m, factura, proveedor: await proveedorDe(factura) };
  };
  const pedidoDe = (factura: string, importe = "100.00") => ({
    clave: nuevoId(),
    nota: "",
    facturas: [{ comprobanteId: factura, importe }],
  });
  const contar = (tabla: "pedido_de_pago" | "trabajo", m: MundoDePagos) =>
    c.contar(
      tabla === "trabajo"
        ? "select count(*) as n from trabajo where empresa_id = $1 and tipo = 'enviar_pedido_de_pago'"
        : "select count(*) as n from pedido_de_pago where empresa_id = $1",
      [m.e.empresa],
    );
  const ofrecidas = async (m: MundoDePagos, proveedor: string) => {
    const r = await leerLoPedible(dependencias(), m.e.gerente, proveedor);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.dato;
  };

  it("ofrece lo pendiente; pedida la factura deja de ofrecerse", async () => {
    const { m, factura, proveedor } = await armar();
    const antes = await ofrecidas(m, proveedor);
    expect(antes.hayDestinatario).toBe(true);
    expect(antes.facturas.map((f) => [f.comprobanteId, f.pendiente])).toEqual([
      [factura, "12100.00"],
    ]);
    expect((await pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura))).ok).toBe(true);
    expect((await ofrecidas(m, proveedor)).facturas).toEqual([]);
  });

  it("sin destinatario lo avisa y no crea nada", async () => {
    const { m, factura, proveedor } = await armar(false);
    expect((await ofrecidas(m, proveedor)).hayDestinatario).toBe(false);
    expect((await pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura))).ok).toBe(false);
    expect(await contar("pedido_de_pago", m)).toBe(0);
  });

  it("un doble toque (dos a la vez, misma clave) es UN pedido, UN trabajo y UN correo", async () => {
    const { m, factura } = await armar();
    const pedido = pedidoDe(factura);
    const dos = await Promise.all([
      pedirElPago(dependencias(), m.e.gerente, pedido),
      pedirElPago(dependencias(), m.e.gerente, pedido),
    ]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    expect(await contar("pedido_de_pago", m)).toBe(1);
    expect(await contar("trabajo", m)).toBe(1);
    const pedidoId = String(
      (
        await c.dueno.query<{ id: string }>("select id from pedido_de_pago where empresa_id = $1", [
          m.e.empresa,
        ])
      ).rows[0]?.id,
    );
    const correo = crearCorreoFalso();
    const manejador = crearManejadorDeEnviarPedidoDePago({
      libroDeProveedores: crearLibroDeProveedores(),
      transacciones: c.entorno,
      correo,
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.ejemplo.test",
      maximoDeIntentos: 5,
    });
    const trabajo = {
      id: nuevoId(),
      empresaId: comoEmpresa(m.e.empresa),
      tipo: "enviar_pedido_de_pago",
      datos: { pedidoId },
      intentos: 1,
    };
    const ahora = new Date("2026-12-17T15:00:00.000Z");
    await Promise.all([manejador(trabajo, ahora), manejador(trabajo, ahora)]);
    expect(correo.enviados()).toHaveLength(1);
  });

  it("dos pestañas (claves distintas) piden la misma factura a la vez: sale UNO solo", async () => {
    const { m, factura } = await armar();
    const dos = await Promise.all([
      pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura)),
      pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura)),
    ]);
    expect(dos.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(await contar("pedido_de_pago", m)).toBe(1);
    expect(await contar("trabajo", m)).toBe(1);
  });

  it("sin correo o recepción configurados no se ofrece ni se acepta", async () => {
    const { m, factura, proveedor } = await armar();
    expect((await leerLoPedible(dependencias(false), m.e.gerente, proveedor)).ok).toBe(false);
    expect((await pedirElPago(dependencias(false), m.e.gerente, pedidoDe(factura))).ok).toBe(false);
    expect(await contar("pedido_de_pago", m)).toBe(0);
    expect(await contar("trabajo", m)).toBe(0);
  });

  it("el empleado, otra empresa, pedir de más o un campo de más no crean nada", async () => {
    const { m, factura, proveedor } = await armar();
    const otra = await armarMundo(c);
    expect((await leerLoPedible(dependencias(), m.e.operador, proveedor)).ok).toBe(false);
    const ajena = await leerLoPedible(dependencias(), otra.e.gerente, proveedor);
    expect(ajena.ok ? ajena.dato.facturas : []).toEqual([]);
    for (const [quien, crudo] of [
      [m.e.operador, pedidoDe(factura)],
      [otra.e.gerente, pedidoDe(factura)],
      [m.e.gerente, pedidoDe(factura, "12100.01")],
      [m.e.gerente, { ...pedidoDe(factura), empresaId: otra.e.empresa }],
    ] as const) {
      expect((await pedirElPago(dependencias(), quien, crudo)).ok).toBe(false);
    }
    expect(await contar("pedido_de_pago", m)).toBe(0);
  });
});

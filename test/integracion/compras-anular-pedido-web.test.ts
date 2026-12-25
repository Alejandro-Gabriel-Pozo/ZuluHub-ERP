import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { anularElPedidoDePago } from "../../src/composicion/anular-pedido-de-pago-web";
import { rastroDeLaFacturaParaLaPantalla } from "../../src/composicion/rastro-de-factura-web";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { crearManejadorDeEnviarPedidoDePago } from "../../src/modulos/compras/publico";
import { empresaId as comoEmpresa } from "../../src/primitivas/identificadores/marca";
import { ok } from "../../src/primitivas/resultado/resultado";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * «Anular» un pedido de pago cuyo correo no salió, por la composición web y con base real: la pantalla ofrece el botón solo entonces (`pedidoParaAnular`), anular dos veces (también a la vez) deja un solo espejo, y ni
 * quien no tiene permiso ni otra empresa anulan.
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

describe.skipIf(base === null)("anular un pedido de pago: composición web", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base !== null) c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const dependencias = () => ({
    casosDeUso: () => c.casos,
    consultas: () => c.consultas,
    consultasDeIdentidad: () =>
      ({ personasParaMostrar: () => Promise.resolve(ok(new Map())) }) as never,
    respuesta: { registrar: () => undefined },
  });
  /** Un pedido de una factura, y el resultado de su correo. */
  const conPedido = async (falla: boolean) => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.com",
      }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pedidoId =
      valorDe(
        await c.casos.enviarPedidoDePago(m.e.gerente, {
          clave: nuevoId().replaceAll("-", ""),
          facturas: [{ comprobanteId: factura, importe: "100.00" }],
        }),
      ).pedidos[0]?.pedidoId ?? "";
    const correo = crearCorreoFalso();
    if (falla) correo.fallarLasProximas(1, { definitivo: true, motivo: "rechazado" });
    await crearManejadorDeEnviarPedidoDePago({
      libroDeProveedores: crearLibroDeProveedores(),
      transacciones: c.entorno,
      correo,
      almacen: c.almacen,
      dominioDeRespuestas: "respuestas.ejemplo.test",
      maximoDeIntentos: 5,
    })(
      {
        id: nuevoId(),
        empresaId: comoEmpresa(m.e.empresa),
        tipo: "enviar_pedido_de_pago",
        datos: { pedidoId },
        intentos: 1,
      },
      new Date("2026-12-17T15:00:00.000Z"),
    );
    return { m, factura, pedidoId };
  };
  const paraAnular = async (m: MundoDePagos, factura: string) => {
    const r = await rastroDeLaFacturaParaLaPantalla(dependencias(), m.e.gerente, factura);
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    return r.dato.hechos.map((h) => h.pedidoParaAnular).filter((x) => x !== null);
  };
  const espejos = (m: MundoDePagos) =>
    c.contar(
      "select count(*) as n from pedido_de_pago where empresa_id = $1 and anula_a is not null",
      [m.e.empresa],
    );

  it("con el correo enviado no se ofrece anular", async () => {
    const { m, factura } = await conPedido(false);
    expect(await paraAnular(m, factura)).toEqual([]);
  });

  it("con el correo fallido se ofrece; anular dos veces a la vez deja un solo espejo y después ya no se ofrece", async () => {
    const { m, factura, pedidoId } = await conPedido(true);
    expect(await paraAnular(m, factura)).toEqual([pedidoId]);
    const pedido = { pedidoId, motivo: "No salió el correo" };
    const dos = await Promise.all([
      anularElPedidoDePago(dependencias(), m.e.gerente, pedido),
      anularElPedidoDePago(dependencias(), m.e.gerente, pedido),
    ]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    expect((await anularElPedidoDePago(dependencias(), m.e.gerente, pedido)).ok).toBe(true);
    expect(await espejos(m)).toBe(1);
    expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_ANULADO")).toHaveLength(1);
    expect(await paraAnular(m, factura)).toEqual([]);
  });

  it("el empleado, otra empresa, un motivo vacío o un campo de más no anulan", async () => {
    const { m, pedidoId } = await conPedido(true);
    const otra = await armarMundo(c);
    const pedido = { pedidoId, motivo: "No salió el correo" };
    for (const [quien, crudo] of [
      [m.e.operador, pedido],
      [otra.e.gerente, pedido],
      [m.e.gerente, { pedidoId, motivo: "" }],
      [m.e.gerente, { ...pedido, empresaId: otra.e.empresa }],
    ] as const) {
      expect((await anularElPedidoDePago(dependencias(), quien, crudo)).ok).toBe(false);
    }
    expect(await espejos(m)).toBe(0);
  });
});

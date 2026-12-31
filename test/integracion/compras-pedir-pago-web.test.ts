import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import {
  leerLoPedible,
  actualizarElPedido,
  pedirElPago,
} from "../../src/composicion/pedir-pago-web";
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

  /** Tres archivos de 10 MB en la factura: 30 MB, más que los 28 que admite un correo. */
  const conArchivosQuePesanDemasiado = async (m: MundoDePagos, factura: string) => {
    for (const n of [1, 2, 3]) {
      const bytes = new Uint8Array(10 * 1024 * 1024).fill(n);
      const subidaId = nuevoId();
      valorDe(
        await c.casos.pedirSubidaDeAdjunto(m.e.gerente, {
          subidaId,
          objetivo: { tipo: "COMPROBANTE", id: factura },
          nombre: `escaneo ${String(n)}.pdf`,
          tipo: "application/pdf",
          tamanoEnBytes: bytes.length,
          huellaSha256: createHash("sha256").update(bytes).digest("hex"),
        }),
      );
      c.almacen.subir(`pendientes/${m.e.empresa}/${subidaId}`, bytes, "application/pdf");
      valorDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }));
    }
  };
  const archivosAnotados = (m: MundoDePagos) =>
    c.contar("select count(*) as n from pedido_de_pago_archivo where empresa_id = $1", [
      m.e.empresa,
    ]);

  it("si los archivos pasan el tope no crea nada; «sin archivos» crea UN pedido sin ninguno y queda auditado, aunque llegue dos veces a la vez", async () => {
    const { m, factura, proveedor } = await armar();
    await conArchivosQuePesanDemasiado(m, factura);
    const pedido = pedidoDe(factura);
    const rechazo = await pedirElPago(dependencias(), m.e.gerente, pedido);
    expect(rechazo.ok ? null : rechazo.error.campo).toBe("archivos");
    expect(await contar("pedido_de_pago", m)).toBe(0);
    expect(await contar("trabajo", m)).toBe(0);

    const sin = { ...pedido, sinArchivosDe: [proveedor] };
    const dos = await Promise.all([
      pedirElPago(dependencias(), m.e.gerente, sin),
      pedirElPago(dependencias(), m.e.gerente, sin),
    ]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    expect(await contar("pedido_de_pago", m)).toBe(1);
    expect(await contar("trabajo", m)).toBe(1);
    expect(await archivosAnotados(m)).toBe(0);
    const auditoria = await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_CREADO");
    expect(auditoria.map((a) => (a as { despues: unknown }).despues)).toEqual([
      expect.objectContaining({ archivos: 0, sinArchivosPorEleccion: true }),
    ]);
    // La misma clave con la otra elección no devuelve lo hecho como si fuera lo mismo.
    const conLosArchivos = await c.casos.enviarPedidoDePago(m.e.gerente, {
      clave: pedido.clave,
      facturas: pedido.facturas,
    });
    expect(conLosArchivos).toEqual({ ok: false, error: "PEDIDO_DE_PAGO_CLAVE_REUTILIZADA" });
  });

  it("dos personas a la vez sobre la misma factura, una eligiendo sin archivos: queda UN pedido entero", async () => {
    const { m, factura, proveedor } = await armar();
    await conArchivosQuePesanDemasiado(m, factura);
    const dos = await Promise.all([
      pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura)),
      pedirElPago(dependencias(), m.e.gerente, {
        ...pedidoDe(factura),
        sinArchivosDe: [proveedor],
      }),
    ]);
    expect(dos.filter((r) => r.ok)).toHaveLength(1);
    expect(await contar("pedido_de_pago", m)).toBe(1);
    expect(await contar("trabajo", m)).toBe(1);
    expect(await archivosAnotados(m)).toBe(0);
  });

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

  it("sin destinatario avisa y arma el pedido igual, sin correo (DEC-COM-276)", async () => {
    const { m, factura, proveedor } = await armar(false);
    expect(await ofrecidas(m, proveedor)).toMatchObject({
      hayDestinatario: false,
      porCorreo: false,
    });
    expect((await pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura))).ok).toBe(true);
    expect(await contar("pedido_de_pago", m)).toBe(1);
    expect(await contar("trabajo", m)).toBe(0);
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

  it("sin correo o recepción configurados se arma sin mandarlo, y el formulario no puede pedir lo contrario", async () => {
    const { m, factura, proveedor } = await armar();
    const antes = await leerLoPedible(dependencias(false), m.e.gerente, proveedor);
    expect(antes).toMatchObject({ ok: true, dato: { porCorreo: false, hayDestinatario: true } });
    const conCampoDeMas = await pedirElPago(dependencias(false), m.e.gerente, {
      ...pedidoDe(factura),
      sinCorreo: false,
    });
    expect(conCampoDeMas.ok).toBe(false);
    expect(await contar("pedido_de_pago", m)).toBe(0);
    expect((await pedirElPago(dependencias(false), m.e.gerente, pedidoDe(factura))).ok).toBe(true);
    expect(await contar("pedido_de_pago", m)).toBe(1);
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

  it("actualizar un pedido que ya no corresponde dice que los datos cambiaron, no el genérico, y no crea nada", async () => {
    const { m, factura } = await armar();
    expect((await pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura))).ok).toBe(true);
    const { id } = (
      await c.dueno.query<{ id: string }>("select id from pedido_de_pago where empresa_id = $1", [
        m.e.empresa,
      ])
    ).rows[0] as { id: string };
    // Su correo todavía puede salir: no hay nada que actualizar.
    const r = await actualizarElPedido(dependencias(), m.e.gerente, {
      ...pedidoDe(factura),
      pedidoId: id,
    });
    expect(r).toMatchObject({ ok: false, error: { clave: "error.fiscal_version_desactualizada" } });
    expect(await contar("pedido_de_pago", m)).toBe(1);
  });

  it("actualizar pidiendo más de lo que hoy se debe (entró un pago) dice que los datos cambiaron", async () => {
    const { m, factura } = await armar();
    expect((await pedirElPago(dependencias(), m.e.gerente, pedidoDe(factura))).ok).toBe(true);
    const { id } = (
      await c.dueno.query<{ id: string }>("select id from pedido_de_pago where empresa_id = $1", [
        m.e.empresa,
      ])
    ).rows[0] as { id: string };
    await c.dueno.query(
      "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, motivo) values ($1, $2, 1, 'FALLO_DEFINITIVO', 'Lo que se debe de una factura del pedido cambió antes de enviarse')",
      [m.e.empresa, id],
    );
    const r = await actualizarElPedido(dependencias(), m.e.gerente, {
      ...pedidoDe(factura, "999999.00"),
      pedidoId: id,
    });
    expect(r).toMatchObject({ ok: false, error: { clave: "error.fiscal_version_desactualizada" } });
    expect(await contar("pedido_de_pago", m)).toBe(1);
  });
});

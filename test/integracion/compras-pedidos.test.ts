import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "kysely";
import pg from "pg";
import { ok } from "../../src/primitivas/resultado/resultado";
import { crearBaseAparte } from "./entorno";
import { CARPETA_DE_MIGRACIONES } from "./marcas-apoyo";
import { reaplicarMigraciones } from "./reaplicar-migraciones";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearLibroDeProveedores } from "../../src/composicion/libro-de-proveedores";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { crearCorreoFalso } from "../../src/adaptadores/correo/correo-falso";
import { crearManejadorDeEnviarPedidoDePago } from "../../src/modulos/compras/publico";
import { empresaId as comoEmpresaId } from "../../src/primitivas/identificadores/marca";
import { PERMISOS_DE_EMPRESA, type ReglasDeEmpresa } from "../../src/capacidades/permisos/empresa";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, pagoACuenta, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";
import { codigoDe } from "./concurrencia-apoyo";

/**
 * Compras, el pedido de pago a Administración por correo (0196, DEC-COM-196): el destinatario, el pedido, su anulación y su envío, por los casos de uso reales sobre la base real. Las acciones `pedidos_de_pago.*`
 * las traen el gerente y el administrador en la matriz real (DEC-COM-198, confirmado por el dueño); esta prueba inyecta reglas que lo fijan para no depender de ese cambio. Cubre: I1 (configurar dos veces, también a la vez),
 * la dirección con acento como error controlado (nunca un 23514), el permiso, el alcance y el aislamiento entre empresas.
 */
const base = inject("baseDePruebas");
/** El valor de una consulta (sus errores tienen más formas que los de los comandos). */
function leido<T>(r: unknown): T {
  const x = r as { ok: boolean; valor?: T; error?: unknown };
  if (!x.ok) throw new Error(`se esperaba ok y vino ${JSON.stringify(x.error)}`);
  return x.valor as T;
}
vi.setConfig({ testTimeout: 300_000 });

const REGLAS: ReglasDeEmpresa = {
  catalogo: {
    ...CATALOGO_DE_MODULOS,
    catalogo: { ...CATALOGO_DE_MODULOS.catalogo, estado: "disponible" },
    stock: { ...CATALOGO_DE_MODULOS.stock, estado: "disponible" },
    compras: { ...CATALOGO_DE_MODULOS.compras, estado: "disponible" },
    caja: { ...CATALOGO_DE_MODULOS.caja, estado: "disponible" },
  },
  permisos: {
    ...PERMISOS_DE_EMPRESA,
    "pedidos_de_pago.enviar": ["GERENTE", "ADMINISTRADOR"],
    "pedidos_de_pago.ver": ["GERENTE", "ADMINISTRADOR"],
    "pedidos_de_pago.anular": ["GERENTE", "ADMINISTRADOR"],
    "pedidos_de_pago.configurar": ["GERENTE", "ADMINISTRADOR"],
  },
};

describe.skipIf(base === null)("compras: pedido de pago a Administración", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base, { reglas: REGLAS });
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const versiones = (empresa: string) =>
    c.contar("select count(*) as n from destinatario_de_pedidos where empresa_id = $1", [empresa]);

  it("I1: configurar dos veces la misma dirección (también a la vez) deja una sola versión y devuelve yaExistia; con otra dirección agrega la versión siguiente", async () => {
    const m = await armarMundo(c);
    const primera = valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "  Administracion@Hotel.COM ",
      }),
    );
    expect(primera).toEqual({
      version: 1,
      direccion: "administracion@hotel.com",
      yaExistia: false,
    });
    const repetida = valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.com",
      }),
    );
    expect(repetida).toEqual({
      version: 1,
      direccion: "administracion@hotel.com",
      yaExistia: true,
    });
    expect(await versiones(m.e.empresa)).toBe(1);
    expect(await c.auditoria(m.e.empresa, "DESTINATARIO_DE_PEDIDOS_CONFIGURADO")).toHaveLength(1);

    // A la vez, la misma dirección nueva: una sola versión.
    const dos = await Promise.all([
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "pagos@hotel.com" }),
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "pagos@hotel.com" }),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.map((r) => valorDe(r).version)).toEqual([2, 2]);
    expect(dos.filter((r) => valorDe(r).yaExistia)).toHaveLength(1);
    expect(await versiones(m.e.empresa)).toBe(2);

    // A la vez, dos distintas: dos versiones, sin chocar por el número.
    const distintas = await Promise.all([
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "uno@hotel.com" }),
      c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "dos@hotel.com" }),
    ]);
    expect(distintas.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(distintas.map((r) => valorDe(r).version).sort()).toEqual([3, 4]);
    expect(await versiones(m.e.empresa)).toBe(4);
  });

  it("una dirección con acento o inválida es un error controlado (DESTINATARIO_INVALIDO) y no escribe nada", async () => {
    const m = await armarMundo(c);
    for (const direccion of [
      "ñandú@hotel.com",
      "administración@hotel.com",
      "sin-arroba",
      "",
      "a@b c",
    ]) {
      const r = await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion });
      expect(codigoDe(r), direccion).toBe("DESTINATARIO_INVALIDO");
    }
    expect(await versiones(m.e.empresa)).toBe(0);
  });

  it("sin permiso (operador) no configura, y la otra empresa no ve ni mezcla el destinatario", async () => {
    const m = await armarMundo(c);
    const otra = await armarMundo(c);
    expect(
      codigoDe(
        await c.casos.configurarDestinatarioDePedidos(m.e.operador, { direccion: "a@hotel.com" }),
      ),
    ).toBe("SIN_PERMISO");
    expect(await versiones(m.e.empresa)).toBe(0);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: "a@hotel.com" }),
    );
    expect(await versiones(otra.e.empresa)).toBe(0);
    const propia = valorDe(
      await c.casos.configurarDestinatarioDePedidos(otra.e.gerente, { direccion: "a@hotel.com" }),
    );
    expect(propia.version).toBe(1);
    expect(await versiones(m.e.empresa)).toBe(1);
  });

  /** Un mundo con el destinatario configurado y una factura con saldo (un gasto de $ 12.100). */
  const listo = async (neto = "10000.00", total = "12100.00") => {
    const m = await armarMundo(c);
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, {
        direccion: "administracion@hotel.com",
      }),
    );
    return { m, factura: await gastoDe(c, m, neto, total) };
  };
  const enviar = (
    m: MundoDePagos,
    facturas: readonly { comprobanteId: string; importe: string }[],
    clave = nuevoId().replaceAll("-", ""),
    extra: Record<string, unknown> = {},
    quien = m.e.gerente,
  ) => c.casos.enviarPedidoDePago(quien, { clave, facturas, ...extra });
  const pedidos = (m: MundoDePagos, donde = "true") =>
    c.contar(`select count(*) as n from pedido_de_pago where empresa_id = $1 and ${donde}`, [
      m.e.empresa,
    ]);
  const trabajos = (m: MundoDePagos) =>
    c.contar("select count(*) as n from trabajo where empresa_id = $1 and tipo = $2", [
      m.e.empresa,
      "enviar_pedido_de_pago",
    ]);

  it("0336: sin destinatario o sin correo el pedido se arma igual, sin destinatario y sin trabajo de correo", async () => {
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const armado = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]));
    expect(armado.pedidos).toHaveLength(1);
    const { m: otro, factura: suya } = await listo();
    valorDe(
      await enviar(otro, [{ comprobanteId: suya, importe: "100.00" }], undefined, {
        sinCorreo: true,
      }),
    );
    for (const mundo of [m, otro]) {
      expect(await pedidos(mundo, "destinatario is null")).toBe(1);
      expect(await trabajos(mundo)).toBe(0);
    }
  });

  it("0336: marcar enviado por otro medio dos veces (también a la vez) deja una marca y una auditoría; solo lo que el sistema no manda, sin anular y de la empresa", async () => {
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pedidoId = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
      .pedidos[0]?.pedidoId as string;
    const marcar = (quien = m.e.gerente, id = pedidoId) =>
      c.casos.marcarPedidoPorOtroMedio(quien, { pedidoId: id });
    const marcas = () =>
      c.contar("select count(*) as n from envio_por_otro_medio where empresa_id = $1", [
        m.e.empresa,
      ]);
    expect(codigoDe(await marcar(m.e.operador))).toBe("SIN_PERMISO");
    const ajeno = await armarMundo(c);
    expect(codigoDe(await marcar(ajeno.e.gerente))).toBe("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    expect(await marcas()).toBe(0);
    c.armarBarrera(2);
    let rs;
    try {
      rs = await Promise.all([marcar(), marcar(m.e.administrador)]);
    } finally {
      c.soltarBarrera();
    }
    expect(rs.map((r) => valorDe(r).yaExistia).sort()).toEqual([false, true]);
    expect(valorDe(await marcar()).yaExistia).toBe(true);
    expect(await marcas()).toBe(1);
    expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_ENVIADO_POR_OTRO_MEDIO")).toHaveLength(1);

    // Uno que está en la cola del correo no se marca: todavía puede salir.
    const { m: conCorreo, factura: suya } = await listo();
    const enCola = valorDe(await enviar(conCorreo, [{ comprobanteId: suya, importe: "100.00" }]))
      .pedidos[0]?.pedidoId as string;
    expect(codigoDe(await marcar(conCorreo.e.gerente, enCola))).toBe("PEDIDO_DE_PAGO_INVALIDO");
    // Ni uno anulado.
    const factura2 = await gastoDe(c, m, "10000.00", "12100.00");
    const anulado = valorDe(await enviar(m, [{ comprobanteId: factura2, importe: "100.00" }]))
      .pedidos[0]?.pedidoId as string;
    valorDe(
      await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId: anulado, motivo: "Mal armado" }),
    );
    expect(codigoDe(await marcar(m.e.gerente, anulado))).toBe("PEDIDO_DE_PAGO_YA_ANULADO");
    expect(await marcas()).toBe(1);
  });

  it("0336: el texto para descargar lo lee solo quien pide pagos de esa empresa, sin escribir, y no sale de un pedido anulado", async () => {
    const m = await armarMundo(c);
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const pedidoId = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
      .pedidos[0]?.pedidoId as string;
    const leer = (quien = m.e.gerente) => c.casos.leerPedidoParaDescargar(quien, { pedidoId });
    const texto = valorDe(await leer()).texto;
    expect(texto).toContain("PP-000001");
    expect(texto).toContain("$ 100,00");
    // Bajado no hay adjuntos ni correo que responder.
    expect(texto).not.toContain("respondé este correo");
    expect(texto).not.toMatch(/adjunt/i);
    expect(valorDe(await leer(m.e.administrador)).texto).toBe(texto);
    expect(codigoDe(await leer(m.e.operador))).toBe("SIN_PERMISO");
    const ajeno = await armarMundo(c);
    expect(codigoDe(await leer(ajeno.e.gerente))).toBe("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    expect(await trabajos(m)).toBe(0);
    valorDe(await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "Mal armado" }));
    expect(codigoDe(await leer())).toBe("PEDIDO_DE_PAGO_NO_ENCONTRADO");
  });

  it("I2: enviar el mismo pedido dos veces (misma clave, también a la vez) deja un pedido, un trabajo y una auditoría y devuelve yaExistia; con otro contenido, PEDIDO_DE_PAGO_CLAVE_REUTILIZADA", async () => {
    const { m, factura } = await listo();
    const clave = nuevoId().replaceAll("-", "");
    const pedido = [{ comprobanteId: factura, importe: "5000.00" }];
    const primero = valorDe(await enviar(m, pedido, clave)).pedidos;
    expect(primero).toHaveLength(1);
    expect(primero[0]).toMatchObject({ numero: 1, total: "5000.00", yaExistia: false });
    const otra = valorDe(await enviar(m, pedido, clave)).pedidos;
    expect(otra[0]).toMatchObject({ pedidoId: primero[0]?.pedidoId, yaExistia: true });
    expect(await pedidos(m)).toBe(1);
    expect(await trabajos(m)).toBe(1);
    expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_CREADO")).toHaveLength(1);
    const distinta = await enviar(m, [{ comprobanteId: factura, importe: "4000.00" }], clave);
    expect(codigoDe(distinta)).toBe("PEDIDO_DE_PAGO_CLAVE_REUTILIZADA");

    // A la vez (doble clic): una sola.
    const { m: m2, factura: f2 } = await listo();
    const clave2 = nuevoId().replaceAll("-", "");
    const dos = await Promise.all([
      enviar(m2, [{ comprobanteId: f2, importe: "100.00" }], clave2),
      enviar(m2, [{ comprobanteId: f2, importe: "100.00" }], clave2),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.filter((r) => valorDe(r).pedidos[0]?.yaExistia)).toHaveLength(1);
    expect(await pedidos(m2)).toBe(1);
    expect(await trabajos(m2)).toBe(1);
  });

  it("dos pedidos a la vez de la misma empresa (facturas distintas) llevan números distintos y consecutivos", async () => {
    const { m, factura } = await listo();
    const otraFactura = await gastoDe(c, m, "1000.00", "1210.00");
    const dos = await Promise.all([
      enviar(m, [{ comprobanteId: factura, importe: "100.00" }]),
      enviar(m, [{ comprobanteId: otraFactura, importe: "100.00" }]),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.map((r) => valorDe(r).pedidos[0]?.numero).sort()).toEqual([1, 2]);
  });

  it("dos pedidos a la vez con la MISMA factura: uno se crea y el otro ve el pedido vigente y se rechaza", async () => {
    const { m, factura } = await listo();
    const dos = await Promise.all([
      enviar(m, [{ comprobanteId: factura, importe: "100.00" }]),
      enviar(m, [{ comprobanteId: factura, importe: "200.00" }]),
    ]);
    expect(dos.map((r) => codigoDe(r)).sort()).toEqual(["PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE", "ok"]);
    expect(await pedidos(m)).toBe(1);
    expect(await trabajos(m)).toBe(1);
  });

  it("pedir más de lo que se debe, una factura de otra empresa, un importe inválido se rechaza sin escribir", async () => {
    const { m, factura } = await listo();
    const otro = await listo();
    expect(codigoDe(await enviar(m, [{ comprobanteId: factura, importe: "12100.01" }]))).toBe(
      "PEDIDO_DE_PAGO_EXCEDE_EL_SALDO",
    );
    expect(codigoDe(await enviar(m, [{ comprobanteId: factura, importe: "0.00" }]))).toBe(
      "PEDIDO_DE_PAGO_INVALIDO",
    );
    expect(codigoDe(await enviar(m, [{ comprobanteId: factura, importe: "1e3" }]))).toBe(
      "PEDIDO_DE_PAGO_INVALIDO",
    );
    expect(codigoDe(await enviar(m, []))).toBe("PEDIDO_DE_PAGO_INVALIDO");
    expect(codigoDe(await enviar(m, [{ comprobanteId: otro.factura, importe: "10.00" }]))).toBe(
      "COMPROBANTE_NO_ENCONTRADO",
    );
    expect(await pedidos(m)).toBe(0);
    expect(await trabajos(m)).toBe(0);
  });

  it("sin permiso (operador) no se envía nada, y el token de respuesta no sale en la auditoría ni en el trabajo", async () => {
    const { m, factura } = await listo();
    expect(
      codigoDe(
        await enviar(
          m,
          [{ comprobanteId: factura, importe: "10.00" }],
          undefined,
          {},
          m.e.operador,
        ),
      ),
    ).toBe("SIN_PERMISO");
    expect(await pedidos(m)).toBe(0);
    valorDe(await enviar(m, [{ comprobanteId: factura, importe: "10.00" }]));
    const token = await c.contar(
      "select 1 as n from pedido_de_pago where empresa_id = $1 and token_de_respuesta ~ '^[0-9a-f]{32}$'",
      [m.e.empresa],
    );
    expect(token).toBe(1);
    const guardado = await c.dueno.query(
      "select token_de_respuesta as t from pedido_de_pago where empresa_id = $1",
      [m.e.empresa],
    );
    const t = String((guardado.rows[0] as { t: string }).t);
    const auditorias = await c.auditoria(m.e.empresa);
    expect(JSON.stringify(auditorias)).not.toContain(t);
    const cola = await c.dueno.query("select datos from trabajo where empresa_id = $1", [
      m.e.empresa,
    ]);
    expect(JSON.stringify(cola.rows)).not.toContain(t);
  });

  it("I3: anular dos veces el mismo pedido (misma persona y motivo, también a la vez) deja un solo espejo y devuelve yaExistia; con otro motivo, PEDIDO_DE_PAGO_YA_ANULADO", async () => {
    const { m, factura } = await listo();
    const pedido = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
      .pedidos[0];
    const pedidoId = pedido?.pedidoId ?? "";
    const motivo = "Se pidió por error";
    expect(valorDe(await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo }))).toEqual({
      anulado: true,
      yaExistia: false,
    });
    expect(valorDe(await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo }))).toEqual({
      anulado: true,
      yaExistia: true,
    });
    expect(await pedidos(m, "anula_a is not null")).toBe(1);
    expect(
      codigoDe(await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "Otro motivo" })),
    ).toBe("PEDIDO_DE_PAGO_YA_ANULADO");
    expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_ANULADO")).toHaveLength(1);
    // Anulado, la factura se puede volver a pedir.
    expect(codigoDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))).toBe("ok");

    // A la vez: un solo espejo.
    const { m: m2, factura: f2 } = await listo();
    const p2 = valorDe(await enviar(m2, [{ comprobanteId: f2, importe: "100.00" }])).pedidos[0];
    const dos = await Promise.all([
      c.casos.anularPedidoDePago(m2.e.gerente, { pedidoId: p2?.pedidoId ?? "", motivo }),
      c.casos.anularPedidoDePago(m2.e.gerente, { pedidoId: p2?.pedidoId ?? "", motivo }),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok"]);
    expect(dos.filter((r) => valorDe(r).yaExistia)).toHaveLength(1);
    expect(await pedidos(m2, "anula_a is not null")).toBe(1);
  });

  it("anular lo de otra empresa, sin permiso o un id que no existe da error y no escribe", async () => {
    const { m, factura } = await listo();
    const otra = await armarMundo(c);
    const pedido = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
      .pedidos[0];
    const pedidoId = pedido?.pedidoId ?? "";
    const motivo = "Se pidió por error";
    expect(codigoDe(await c.casos.anularPedidoDePago(otra.e.gerente, { pedidoId, motivo }))).toBe(
      "PEDIDO_DE_PAGO_NO_ENCONTRADO",
    );
    expect(codigoDe(await c.casos.anularPedidoDePago(m.e.operador, { pedidoId, motivo }))).toBe(
      "SIN_PERMISO",
    );
    expect(
      codigoDe(await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId: nuevoId(), motivo })),
    ).toBe("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    expect(
      codigoDe(await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId: "no-es-un-id", motivo })),
    ).toBe("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    expect(await pedidos(m, "anula_a is not null")).toBe(0);
  });

  it("I4: cerrar dos veces el mismo pedido (también a la vez, también otra persona) deja una sola fila y una sola auditoría y devuelve yaExistia", async () => {
    const { m, factura } = await listo();
    const pedidoId =
      valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }])).pedidos[0]
        ?.pedidoId ?? "";
    const cierres = (empresa: string) =>
      c.contar("select count(*) as n from cierre_de_pedido where empresa_id = $1", [empresa]);
    expect(valorDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId }))).toEqual({
      cerrado: true,
      yaExistia: false,
    });
    expect(valorDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId }))).toEqual({
      cerrado: true,
      yaExistia: true,
    });
    // Otra persona con permiso: lo mismo (ya estaba cerrado), sin segunda fila ni auditoría.
    expect(valorDe(await c.casos.cerrarPedidoDePago(m.e.administrador, { pedidoId }))).toEqual({
      cerrado: true,
      yaExistia: true,
    });
    expect(await cierres(m.e.empresa)).toBe(1);
    const auditoria = await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_CERRADO");
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({
      actor_persona_id: m.e.personaDelGerente,
      entidad_id: pedidoId,
    });

    // A la vez (dos personas): una sola fila y una sola auditoría; uno de los dos dice yaExistia.
    const { m: m2, factura: f2 } = await listo();
    const p2 =
      valorDe(await enviar(m2, [{ comprobanteId: f2, importe: "100.00" }])).pedidos[0]?.pedidoId ??
      "";
    const dos = await Promise.all([
      c.casos.cerrarPedidoDePago(m2.e.gerente, { pedidoId: p2 }),
      c.casos.cerrarPedidoDePago(m2.e.administrador, { pedidoId: p2 }),
      c.casos.cerrarPedidoDePago(m2.e.gerente, { pedidoId: p2 }),
    ]);
    expect(dos.map((r) => codigoDe(r))).toEqual(["ok", "ok", "ok"]);
    expect(dos.filter((r) => !valorDe(r).yaExistia)).toHaveLength(1);
    expect(await cierres(m2.e.empresa)).toBe(1);
    expect(await c.auditoria(m2.e.empresa, "PEDIDO_DE_PAGO_CERRADO")).toHaveLength(1);
  });

  it("cerrar sin permiso, lo de otra empresa, un espejo o un id que no existe da error y no escribe; el pedido anulado sí se puede cerrar", async () => {
    const { m, factura } = await listo();
    const otra = await armarMundo(c);
    const pedidoId =
      valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }])).pedidos[0]
        ?.pedidoId ?? "";
    expect(codigoDe(await c.casos.cerrarPedidoDePago(m.e.operador, { pedidoId }))).toBe(
      "SIN_PERMISO",
    );
    expect(codigoDe(await c.casos.cerrarPedidoDePago(otra.e.gerente, { pedidoId }))).toBe(
      "PEDIDO_DE_PAGO_NO_ENCONTRADO",
    );
    expect(codigoDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: nuevoId() }))).toBe(
      "PEDIDO_DE_PAGO_NO_ENCONTRADO",
    );
    expect(
      codigoDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: "no-es-un-id" })),
    ).toBe("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    // Un rol propio con alcance parcial no cierra (como anular: la deuda es de toda la empresa).
    c.alcances.set(m.e.personaDelGerente, [m.e.otraSucursal]);
    expect(codigoDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId }))).toBe(
      "SUCURSAL_FUERA_DE_ALCANCE",
    );
    c.alcances.delete(m.e.personaDelGerente);
    const vacio = (e: string) =>
      c.contar("select count(*) as n from cierre_de_pedido where empresa_id = $1", [e]);
    expect(await vacio(m.e.empresa)).toBe(0);
    expect(await vacio(otra.e.empresa)).toBe(0);
    // El espejo de una anulación no es un pedido que se cierre; el original anulado sí.
    valorDe(
      await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "Se pidió por error" }),
    );
    const [espejo] = await c.filas<{ id: string }>(
      "select id from pedido_de_pago where empresa_id = $1 and anula_a is not null",
      [m.e.empresa],
    );
    expect(
      codigoDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: espejo?.id ?? "" })),
    ).toBe("PEDIDO_DE_PAGO_NO_ENCONTRADO");
    expect(valorDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId }))).toEqual({
      cerrado: true,
      yaExistia: false,
    });
    expect(await vacio(m.e.empresa)).toBe(1);
  });

  it("las consultas: la lista y el detalle muestran el pedido sin token, solo a quien tiene permiso, y no mezclan empresas", async () => {
    const { m, factura } = await listo();
    const otra = await listo();
    const creado = valorDe(
      await enviar(m, [{ comprobanteId: factura, importe: "100.00" }], undefined, {
        nota: "Pagar esta semana",
      }),
    ).pedidos[0];
    const pedidoId = creado?.pedidoId ?? "";
    const lista = leido<readonly Record<string, unknown>[]>(
      await c.consultas.listarPedidosDePago(m.e.gerente),
    );
    const filas = lista;
    expect(filas).toHaveLength(1);
    expect(Object.keys(filas[0] ?? {}).sort()).toEqual([
      "anulado",
      "cerrado",
      "correo",
      "destinatario",
      "nota",
      "numero",
      "numeroDeEnvio",
      "paraResolver",
      "pedidoId",
      "proveedorId",
      "proveedorNombre",
      "registradoEn",
      "registradoPor",
      "total",
    ]);
    expect(filas[0]).toMatchObject({
      numero: 1,
      total: "100.00",
      anulado: false,
      correo: "EN_COLA",
      nota: "Pagar esta semana",
    });
    const detalle = leido<Record<string, unknown>>(
      await c.consultas.obtenerPedidoDePago(m.e.gerente, { pedidoId }),
    );
    expect(detalle["facturas"]).toMatchObject([{ comprobanteId: factura, importe: "100.00" }]);
    expect(Object.keys(detalle)).not.toContain("tokenDeRespuesta");
    // Otra empresa: no lo ve, ni en la lista ni por id.
    expect(
      leido<readonly unknown[]>(await c.consultas.listarPedidosDePago(otra.m.e.gerente)),
    ).toEqual([]);
    expect(codigoDe(await c.consultas.obtenerPedidoDePago(otra.m.e.gerente, { pedidoId }))).toBe(
      "PEDIDO_DE_PAGO_NO_ENCONTRADO",
    );
    // Sin permiso (operador): no ve nada.
    expect(codigoDe(await c.consultas.listarPedidosDePago(m.e.operador))).not.toBe("ok");
    // Anulado: sigue en la lista, marcado.
    valorDe(
      await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "Se pidió por error" }),
    );
    const despues = leido<readonly Record<string, unknown>[]>(
      await c.consultas.listarPedidosDePago(m.e.gerente),
    );
    expect(despues[0]).toMatchObject({ anulado: true });
    expect(leido<unknown>(await c.consultas.destinatarioDePedidos(m.e.gerente))).toEqual({
      version: 1,
      direccion: "administracion@hotel.com",
    });
  });

  describe("el trabajo que manda el correo", () => {
    const ahora = new Date("2026-12-17T15:00:00.000Z");
    const trabajoDe = (m: MundoDePagos, pedidoId: string) => ({
      id: nuevoId(),
      empresaId: comoEmpresaId(m.e.empresa),
      tipo: "enviar_pedido_de_pago",
      datos: { pedidoId },
      intentos: 1,
    });
    const manejadorCon = (correo: ReturnType<typeof crearCorreoFalso>) =>
      crearManejadorDeEnviarPedidoDePago({
        libroDeProveedores: crearLibroDeProveedores(),
        transacciones: c.entorno,
        correo,
        almacen: c.almacen,
        dominioDeRespuestas: "respuestas.ejemplo.test",
        maximoDeIntentos: 5,
      });
    const nuevoPedido = async () => {
      const { m, factura } = await listo();
      const p = valorDe(
        await enviar(m, [{ comprobanteId: factura, importe: "100.00" }], undefined, {
          nota: "Pagar esta semana",
        }),
      ).pedidos[0];
      return { m, factura, pedidoId: p?.pedidoId ?? "" };
    };
    const envios = (m: MundoDePagos) =>
      c.dueno.query<{ resultado: string; message_id: string | null; motivo: string | null }>(
        "select resultado, message_id, motivo from envio_de_pedido where empresa_id = $1 order by intento",
        [m.e.empresa],
      );

    const marcar = (m: MundoDePagos, pedidoId: string) =>
      c.casos.marcarPedidoPorOtroMedio(m.e.gerente, { pedidoId });
    const filaDeEnvio = (m: MundoDePagos, pedidoId: string, resultado: string) =>
      c.dueno.query(
        "insert into envio_de_pedido (empresa_id, pedido_id, intento, resultado, motivo) values ($1, $2, 1, $3, 'prueba')",
        [m.e.empresa, pedidoId, resultado],
      );

    it("0336: tras un fallo definitivo se marca, y el trabajo que corra después no manda ningún correo", async () => {
      const { m, pedidoId } = await nuevoPedido();
      expect(codigoDe(await marcar(m, pedidoId))).toBe("PEDIDO_DE_PAGO_INVALIDO");
      await filaDeEnvio(m, pedidoId, "FALLO_DEFINITIVO");
      expect(valorDe(await marcar(m, pedidoId)).yaExistia).toBe(false);
      const correo = crearCorreoFalso();
      expect((await manejadorCon(correo)(trabajoDe(m, pedidoId), ahora)).tipo).toBe("HECHO");
      expect(correo.enviados()).toHaveLength(0);
      expect((await envios(m)).rows.filter((e) => e.resultado === "ENVIADO")).toHaveLength(0);
    });

    it("0336: un reenvío pedido y todavía sin fila de envío impide marcar, en el caso de uso y en la base", async () => {
      const { m, pedidoId } = await nuevoPedido();
      await filaDeEnvio(m, pedidoId, "FALLO_DEFINITIVO");
      // El reenvío encolado, puesto a mano sin sus disparadores: solo importa que existe y no tiene fila de envío.
      await c.dueno.query("begin");
      await c.dueno.query("set local session_replication_role = replica");
      await c.dueno.query(
        "insert into reenvio_de_pedido (empresa_id, pedido_id, numero_de_envio, motivo, destinatario, pedido_por) values ($1, $2, 2, 'REBOTE', 'administracion@hotel.com', $3)",
        [m.e.empresa, pedidoId, m.e.personaDelGerente],
      );
      await c.dueno.query("commit");
      expect(codigoDe(await marcar(m, pedidoId))).toBe("PEDIDO_DE_PAGO_INVALIDO");
      const directo = await c.dependencias.transacciones.ejecutar(
        { contexto: m.e.gerente },
        async (tx) => {
          await tx.pedidosDePago.anotarOtroMedio(
            comoEmpresaId(m.e.empresa),
            pedidoId,
            m.e.gerente.personaId as NonNullable<typeof m.e.gerente.personaId>,
          );
          return ok(null);
        },
      );
      expect(JSON.stringify(directo)).toContain("envio_por_otro_medio_sin_correo_ck");
    });

    it("0336: marcar y anular a la vez deja un solo espejo y a lo sumo una marca, sin error suelto", async () => {
      const m = await armarMundo(c);
      const factura = await gastoDe(c, m, "10000.00", "12100.00");
      const pedidoId = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
        .pedidos[0]?.pedidoId as string;
      c.armarBarrera(2);
      let rs;
      try {
        rs = await Promise.all([
          marcar(m, pedidoId),
          c.casos.anularPedidoDePago(m.e.administrador, { pedidoId, motivo: "Mal armado" }),
        ]);
      } finally {
        c.soltarBarrera();
      }
      const [marca, anulacion] = rs;
      expect(codigoDe(anulacion)).toBe("ok");
      if (!marca.ok) expect(codigoDe(marca)).toBe("PEDIDO_DE_PAGO_YA_ANULADO");
      expect(await pedidos(m, "anula_a is not null")).toBe(1);
    });

    it("0336: con el rol de la aplicación la marca no se cambia ni se borra, no vale con otra persona ni con un pedido de otra empresa", async () => {
      const m = await armarMundo(c);
      const factura = await gastoDe(c, m, "10000.00", "12100.00");
      const pedidoId = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
        .pedidos[0]?.pedidoId as string;
      valorDe(await marcar(m, pedidoId));
      const comoLaApp = async (quien: MundoDePagos, orden: ReturnType<typeof sql>) =>
        JSON.stringify(
          await c.dependencias.transacciones.ejecutar({ contexto: quien.e.gerente }, async (tx) => {
            await orden.execute(tx.db);
            return ok(null);
          }),
        );
      expect(
        await comoLaApp(m, sql`update envio_por_otro_medio set registrado_en = now()`),
      ).toContain('"ok":false');
      expect(await comoLaApp(m, sql`delete from envio_por_otro_medio`)).toContain('"ok":false');
      const otra = await armarMundo(c);
      expect(
        await comoLaApp(
          otra,
          sql`insert into envio_por_otro_medio (empresa_id, pedido_id, registrado_por) values (${otra.e.empresa}, ${pedidoId}, ${otra.e.personaDelGerente})`,
        ),
      ).toContain('"ok":false');
      expect(
        await comoLaApp(
          m,
          sql`insert into envio_por_otro_medio (empresa_id, pedido_id, registrado_por) values (${m.e.empresa}, ${pedidoId}, ${otra.e.personaDelGerente})`,
        ),
      ).toContain('"ok":false');
      expect(
        await c.contar("select count(*) as n from envio_por_otro_medio where empresa_id = $1", [
          m.e.empresa,
        ]),
      ).toBe(1);
    });

    it("0336: la reversión FRENA con datos guardados; en una base limpia deshace, se puede repetir y vuelve a aplicarse", async () => {
      const reversion = await readFile(
        join(CARPETA_DE_MIGRACIONES, "reversiones/0336_revertir_pedido_sin_correo.sql"),
        "utf8",
      );
      // Con las filas que dejaron las pruebas anteriores de este archivo.
      await expect(c.dueno.query(reversion)).rejects.toThrow(/no se revierte 0336/);
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      try {
        const limpio = new pg.Client({ connectionString: aparte.base.dueno });
        await limpio.connect();
        try {
          await limpio.query(reversion);
          await limpio.query(reversion);
        } finally {
          await limpio.end();
        }
        await reaplicarMigraciones(aparte.base.dueno, CARPETA_DE_MIGRACIONES);
      } finally {
        await aparte.destruir();
      }
    });

    it("manda UN correo con el texto del pedido; repetir el trabajo (también a la vez) no manda otro ni registra otro ENVIADO", async () => {
      const { m, pedidoId } = await nuevoPedido();
      const correo = crearCorreoFalso();
      const manejador = manejadorCon(correo);
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual({ tipo: "HECHO" });
      expect(correo.enviados()).toHaveLength(1);
      const mensaje = correo.enviados()[0]?.mensaje;
      expect(mensaje?.para).toBe("administracion@hotel.com");
      expect(mensaje?.asunto).toMatch(/^Solicitud de pago PP-000001 · .+ · \$ 100,00$/);
      expect(mensaje?.texto).toContain("Total a pagar: $ 100,00\n");
      expect(mensaje?.texto).toContain("Al pagar, respondé este correo");
      expect(mensaje?.html).toContain(">$\u00a0100,00</td></tr></table>");
      expect(mensaje?.texto).toContain("Nota: Pagar esta semana");
      expect(mensaje?.respondeA).toMatch(/^p-[0-9a-f]{32}@respuestas\.ejemplo\.test$/);
      // Repetir y a la vez: nada nuevo.
      const otras = await Promise.all([
        manejador(trabajoDe(m, pedidoId), ahora),
        manejador(trabajoDe(m, pedidoId), ahora),
      ]);
      expect(otras.map((r) => r.tipo)).toEqual(["HECHO", "HECHO"]);
      expect(correo.enviados()).toHaveLength(1);
      const filas = (await envios(m)).rows as { resultado: string }[];
      expect(filas.filter((f) => f.resultado === "ENVIADO")).toHaveLength(1);
      expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_ENVIADO")).toEqual([
        expect.objectContaining({ entidad: "pedido_de_pago", entidad_id: pedidoId }),
      ]);
    });

    it("el token de respuesta solo viaja en la dirección de respuesta y nunca queda en la auditoría ni en los registros del envío", async () => {
      const { m, pedidoId } = await nuevoPedido();
      const correo = crearCorreoFalso();
      const manejador = manejadorCon(correo);
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual({ tipo: "HECHO" });
      const guardado = await c.dueno.query(
        "select token_de_respuesta as t from pedido_de_pago where empresa_id = $1",
        [m.e.empresa],
      );
      const t = String((guardado.rows[0] as { t: string }).t);
      expect(correo.enviados()[0]?.mensaje.respondeA).toBe(`p-${t}@respuestas.ejemplo.test`);
      expect(correo.enviados()[0]?.mensaje.texto).not.toContain(t);
      expect(JSON.stringify(await c.auditoria(m.e.empresa))).not.toContain(t);
      expect(JSON.stringify((await envios(m)).rows)).not.toContain(t);
    });

    it("un pedido anulado antes del envío no se manda: queda la constancia y el trabajo termina sin enviar", async () => {
      const { m, pedidoId } = await nuevoPedido();
      valorDe(
        await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "Se pidió por error" }),
      );
      const correo = crearCorreoFalso();
      const manejador = manejadorCon(correo);
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual({
        tipo: "HECHO",
        nota: "OMITIDO: ANULADO",
      });
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual({
        tipo: "HECHO",
        nota: "OMITIDO: ANULADO",
      });
      expect(correo.enviados()).toHaveLength(0);
      const filas = (await envios(m)).rows as { resultado: string; motivo: string }[];
      expect(filas).toEqual([
        {
          resultado: "FALLO_DEFINITIVO",
          message_id: null,
          motivo: "El pedido se anuló antes de enviarse",
        },
      ]);
    });

    it("con la factura anulada el pedido en cola no se manda: UNA constancia y UNA auditoría aunque el trabajo se repita, también a la vez", async () => {
      const { m, factura, pedidoId } = await nuevoPedido();
      valorDe(
        await c.casos.anularGasto(m.e.gerente, {
          comprobanteId: factura,
          motivo: "Se cargó dos veces",
        }),
      );
      const correo = crearCorreoFalso();
      const manejador = manejadorCon(correo);
      const omitido = { tipo: "HECHO", nota: "OMITIDO: FACTURA_ANULADA" };
      expect(
        await Promise.all([
          manejador(trabajoDe(m, pedidoId), ahora),
          manejador(trabajoDe(m, pedidoId), ahora),
        ]),
      ).toEqual([omitido, omitido]);
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual(omitido);
      expect(correo.enviados()).toHaveLength(0);
      expect((await envios(m)).rows).toEqual([
        {
          resultado: "FALLO_DEFINITIVO",
          message_id: null,
          motivo: "Una factura del pedido se anuló antes de enviarse",
        },
      ]);
      expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_ENVIO_FALLIDO")).toEqual([
        expect.objectContaining({ entidad: "pedido_de_pago", entidad_id: pedidoId }),
      ]);
    });

    it("un reintento después de un fallo pasajero, con la factura ya anulada, no manda el correo", async () => {
      const { m, factura, pedidoId } = await nuevoPedido();
      const base = crearCorreoFalso();
      let llamadas = 0;
      const correo = {
        ...base,
        enviar: async (mensaje: Parameters<typeof base.enviar>[0], clave: string) => {
          llamadas += 1;
          return llamadas === 1
            ? ({ tipo: "FALLO", definitivo: false, motivo: "tiempo agotado" } as const)
            : base.enviar(mensaje, clave);
        },
      };
      const manejador = manejadorCon(correo);
      expect((await manejador(trabajoDe(m, pedidoId), ahora)).tipo).toBe("ERROR");
      valorDe(
        await c.casos.anularGasto(m.e.gerente, {
          comprobanteId: factura,
          motivo: "Se cargó dos veces",
        }),
      );
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual({
        tipo: "HECHO",
        nota: "OMITIDO: FACTURA_ANULADA",
      });
      expect(llamadas).toBe(1);
      expect(base.enviados()).toHaveLength(0);
    });

    it("una factura anulada mientras se preparaba el correo también lo frena: la última mirada es justo antes de enviar", async () => {
      const { m, factura, pedidoId } = await nuevoPedido();
      const correo = crearCorreoFalso();
      // La anulación entra entre el paso que decide y el envío: se cuela al abrir la segunda transacción del trabajo.
      let transacciones = 0;
      const manejador = crearManejadorDeEnviarPedidoDePago({
        libroDeProveedores: crearLibroDeProveedores(),
        transacciones: {
          ejecutar: async (opciones, trabajo) => {
            transacciones += 1;
            if (transacciones === 2) {
              valorDe(
                await c.casos.anularGasto(m.e.gerente, {
                  comprobanteId: factura,
                  motivo: "Se cargó dos veces",
                }),
              );
            }
            return c.entorno.ejecutar(opciones, trabajo);
          },
        },
        correo,
        almacen: c.almacen,
        dominioDeRespuestas: "respuestas.ejemplo.test",
        maximoDeIntentos: 5,
      });
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual({
        tipo: "HECHO",
        nota: "OMITIDO: FACTURA_ANULADA",
      });
      expect(correo.enviados()).toHaveLength(0);
    });

    /** Un pedido por TODO lo que se debe de una factura de $ 12.100. */
    const pedidoPorTodo = async (importe = "12100.00") => {
      const { m, factura } = await listo();
      const p = valorDe(await enviar(m, [{ comprobanteId: factura, importe }])).pedidos[0];
      return { m, factura, pedidoId: p?.pedidoId ?? "" };
    };
    const pagarEntera = async (m: MundoDePagos, factura: string, pedidoId: string) =>
      valorDe(
        await c.casos.declararPago(m.e.gerente, {
          clave: nuevoId(),
          comprobanteId: factura,
          fechaDePago: "2026-10-11",
          medio: "TRANSFERENCIA",
          delPedido: { pedidoId, esElPago: true },
        }),
      );
    const constanciaDeDeudaCambiada = {
      resultado: "FALLO_DEFINITIVO",
      message_id: null,
      motivo: "Lo que se debe de una factura del pedido cambió antes de enviarse",
    };
    const omitidoPorDeuda = { tipo: "HECHO", nota: "OMITIDO: DEUDA_CAMBIADA" };

    it("con la factura pagada mientras el correo estaba en cola no sale: UNA constancia y UNA auditoría aunque el trabajo se repita, también a la vez", async () => {
      const { m, factura, pedidoId } = await pedidoPorTodo();
      await pagarEntera(m, factura, pedidoId);
      const correo = crearCorreoFalso();
      const manejador = manejadorCon(correo);
      expect(
        await Promise.all([
          manejador(trabajoDe(m, pedidoId), ahora),
          manejador(trabajoDe(m, pedidoId), ahora),
        ]),
      ).toEqual([omitidoPorDeuda, omitidoPorDeuda]);
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual(omitidoPorDeuda);
      expect(correo.enviados()).toHaveLength(0);
      expect((await envios(m)).rows).toEqual([constanciaDeDeudaCambiada]);
      expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_ENVIO_FALLIDO")).toHaveLength(1);
    });

    it("con un pago parcial que deja menos deuda que lo pedido no sale (no se manda otro importe); si todavía se debe lo pedido tampoco sale, porque hubo un pago después del pedido", async () => {
      const pagarParte = async (
        m: MundoDePagos,
        factura: string,
        importe: string,
        pedidoId: string,
      ) =>
        valorDe(
          await c.casos.declararPagoACuenta(
            m.e.gerente,
            pagoACuenta(m, {
              medios: [{ medio: "TRANSFERENCIA", importe }],
              imputaciones: [{ comprobanteId: factura, importe }],
              delPedido: [{ pedidoId, esElPago: true }],
            }) as never,
          ),
        );
      const corto = await pedidoPorTodo();
      await pagarParte(corto.m, corto.factura, "2000.00", corto.pedidoId);
      const correo = crearCorreoFalso();
      const manejador = manejadorCon(correo);
      expect(await manejador(trabajoDe(corto.m, corto.pedidoId), ahora)).toEqual(omitidoPorDeuda);
      expect(correo.enviados()).toHaveLength(0);

      const alcanza = await pedidoPorTodo("100.00");
      await pagarParte(alcanza.m, alcanza.factura, "2000.00", alcanza.pedidoId);
      const trabajo = trabajoDe(alcanza.m, alcanza.pedidoId);
      expect(await Promise.all([manejador(trabajo, ahora), manejador(trabajo, ahora)])).toEqual([
        omitidoPorDeuda,
        omitidoPorDeuda,
      ]);
      expect(correo.enviados()).toHaveLength(0);
      expect((await envios(alcanza.m)).rows).toEqual([constanciaDeDeudaCambiada]);
      expect(await c.auditoria(alcanza.m.e.empresa, "PEDIDO_DE_PAGO_ENVIO_FALLIDO")).toHaveLength(
        1,
      );
    });

    it("C2: actualizar el importe dos veces (también a la vez) anula el viejo una vez y crea un solo pedido; si el nuevo no entra, el viejo queda como estaba", async () => {
      const { m, factura, pedidoId } = await pedidoPorTodo("100.00");
      const clave = nuevoId().replaceAll("-", "");
      const actualizar = (importe: string, quien = m.e.gerente, otraClave = clave) =>
        c.casos.actualizarPedidoDePago(quien, {
          pedidoId,
          clave: otraClave,
          facturas: [{ comprobanteId: factura, importe }],
        });
      // Mientras el correo pueda salir no se reemplaza.
      expect(codigoDe(await actualizar("100.00"))).toBe("PEDIDO_DE_PAGO_INVALIDO");
      valorDe(
        await c.casos.declararPagoACuenta(
          m.e.gerente,
          pagoACuenta(m, {
            medios: [{ medio: "TRANSFERENCIA", importe: "2000.00" }],
            imputaciones: [{ comprobanteId: factura, importe: "2000.00" }],
            delPedido: [{ pedidoId, esElPago: true }],
          }) as never,
        ),
      );
      await manejadorCon(crearCorreoFalso())(trabajoDe(m, pedidoId), ahora);
      expect(codigoDe(await actualizar("100.00", m.e.operador))).toBe("SIN_PERMISO");
      const ajeno = await armarMundo(c);
      expect(codigoDe(await actualizar("100.00", ajeno.e.gerente))).toBe(
        "PEDIDO_DE_PAGO_NO_ENCONTRADO",
      );
      // Más de lo que se debe: no entra, y el viejo sigue sin anular.
      expect(codigoDe(await actualizar("999999.00"))).toBe("PEDIDO_DE_PAGO_EXCEDE_EL_SALDO");
      expect(await pedidos(m, "anula_a is not null")).toBe(0);
      c.armarBarrera(2);
      let dos;
      try {
        dos = await Promise.all([actualizar("80.00"), actualizar("80.00")]);
      } finally {
        c.soltarBarrera();
      }
      expect(dos.map((r) => valorDe(r).yaExistia).sort()).toEqual([false, true]);
      expect(await pedidos(m, "anula_a is not null")).toBe(1);
      expect(await pedidos(m, "anula_a is null")).toBe(2);
      expect(await c.auditoria(m.e.empresa, "PEDIDO_DE_PAGO_ANULADO")).toHaveLength(1);
      // Con otra clave ya no hay nada que reemplazar.
      expect(codigoDe(await actualizar("80.00", m.e.gerente, `${clave}-otra`))).toBe(
        "PEDIDO_DE_PAGO_YA_ANULADO",
      );
      expect(
        leido<{ actualizable: boolean }>(
          await c.consultas.obtenerPedidoDePago(m.e.gerente, { pedidoId }),
        ).actualizable,
      ).toBe(false);
      // El nuevo sale: el pago es anterior a él.
      const nuevo = valorDe(await actualizar("80.00")).pedidoId;
      const correo = crearCorreoFalso();
      await manejadorCon(correo)(trabajoDe(m, nuevo), ahora);
      expect(correo.enviados()).toHaveLength(1);
    });

    it("C2: la ficha ofrece actualizar solo si queda qué pedir, y el formulario trae el importe y la nota de antes", async () => {
      const armar = async (pago: string) => {
        const { m, factura } = await listo();
        const pedidoId = valorDe(
          await enviar(m, [{ comprobanteId: factura, importe: "400.00" }], undefined, {
            nota: "Pagar antes del viernes",
          }),
        ).pedidos[0]?.pedidoId as string;
        valorDe(
          await c.casos.declararPagoACuenta(
            m.e.gerente,
            pagoACuenta(m, {
              medios: [{ medio: "TRANSFERENCIA", importe: pago }],
              imputaciones: [{ comprobanteId: factura, importe: pago }],
              delPedido: [{ pedidoId, esElPago: true }],
            }) as never,
          ),
        );
        await manejadorCon(crearCorreoFalso())(trabajoDe(m, pedidoId), ahora);
        const ficha = leido<{ actualizable: boolean; proveedorId: string }>(
          await c.consultas.obtenerPedidoDePago(m.e.gerente, { pedidoId }),
        );
        const pedible = leido<{ nota?: string; facturas: { sugerido?: string }[] }>(
          await c.consultas.facturasPediblesDelProveedor(m.e.gerente, {
            proveedorId: ficha.proveedorId,
            reemplaza: pedidoId,
          }),
        );
        return { actualizable: ficha.actualizable, pedible };
      };
      // Pagada entera (12.100): no hay importe que actualizar.
      const entera = await armar("12100.00");
      expect(entera.actualizable).toBe(false);
      expect(entera.pedible.facturas).toEqual([]);
      const parte = await armar("11800.00");
      expect(parte.actualizable).toBe(true);
      expect(parte.pedible.nota).toBe("Pagar antes del viernes");
      expect(parte.pedible.facturas.map((f) => f.sugerido)).toEqual(["300.00"]);
    });

    it("un reintento tras un fallo pasajero, con un pago posterior, no manda el correo; un pago ANTERIOR al pedido no lo frena", async () => {
      const antes = await listo();
      const pagar = (m: MundoDePagos, factura: string, importe: string, pedidoId?: string) =>
        c.casos.declararPagoACuenta(
          m.e.gerente,
          pagoACuenta(m, {
            medios: [{ medio: "TRANSFERENCIA", importe }],
            imputaciones: [{ comprobanteId: factura, importe }],
            ...(pedidoId === undefined ? {} : { delPedido: [{ pedidoId, esElPago: true }] }),
          }) as never,
        );
      valorDe(await pagar(antes.m, antes.factura, "500.00"));
      const p = valorDe(
        await enviar(antes.m, [{ comprobanteId: antes.factura, importe: "100.00" }]),
      ).pedidos[0];
      const base = crearCorreoFalso();
      let llamadas = 0;
      const correo = {
        ...base,
        enviar: async (mensaje: Parameters<typeof base.enviar>[0], clave: string) => {
          llamadas += 1;
          return llamadas === 1
            ? ({ tipo: "FALLO", definitivo: false, motivo: "tiempo agotado" } as const)
            : base.enviar(mensaje, clave);
        },
      };
      const manejador = manejadorCon(correo);
      const trabajo = trabajoDe(antes.m, p?.pedidoId ?? "");
      // El pago anterior no frenó el primer intento (llegó al proveedor de correo).
      expect((await manejador(trabajo, ahora)).tipo).toBe("ERROR");
      expect(llamadas).toBe(1);
      valorDe(await pagar(antes.m, antes.factura, "500.00", p?.pedidoId));
      expect(await manejador(trabajo, ahora)).toEqual(omitidoPorDeuda);
      expect(llamadas).toBe(1);
      expect(base.enviados()).toHaveLength(0);
    });

    it("una factura pagada mientras se preparaba el correo también lo frena: la última mirada es justo antes de enviar", async () => {
      const { m, factura, pedidoId } = await pedidoPorTodo();
      const correo = crearCorreoFalso();
      // El pago entra entre el paso que decide y el envío: se cuela al abrir la segunda transacción del trabajo.
      let transacciones = 0;
      const manejador = crearManejadorDeEnviarPedidoDePago({
        transacciones: {
          ejecutar: async (opciones, trabajo) => {
            transacciones += 1;
            if (transacciones === 2) await pagarEntera(m, factura, pedidoId);
            return c.entorno.ejecutar(opciones, trabajo);
          },
        },
        correo,
        libroDeProveedores: crearLibroDeProveedores(),
        almacen: c.almacen,
        dominioDeRespuestas: "respuestas.ejemplo.test",
        maximoDeIntentos: 5,
      });
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual(omitidoPorDeuda);
      expect(correo.enviados()).toHaveLength(0);
    });

    it("un anticipo ANTERIOR aplicado a la factura después del pedido también frena el correo", async () => {
      const { m, factura } = await listo();
      const anticipo = valorDe(
        await c.casos.declararPagoACuenta(
          m.e.gerente,
          pagoACuenta(m, {
            medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
          }) as never,
        ),
      );
      const p = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
        .pedidos[0];
      valorDe(
        await c.casos.aplicarAnticipoAFactura(m.e.gerente, {
          clave: nuevoId(),
          pagoId: anticipo.pagoId,
          comprobanteId: factura,
          importe: "500.00",
          // La factura está pedida: se contesta que no es el pago del pedido (DEC-COM-259).
          delPedido: [{ pedidoId: p?.pedidoId ?? "", esElPago: false }],
        }),
      );
      const correo = crearCorreoFalso();
      expect(await manejadorCon(correo)(trabajoDe(m, p?.pedidoId ?? ""), ahora)).toEqual(
        omitidoPorDeuda,
      );
      expect(correo.enviados()).toHaveLength(0);
    });

    it("un pago ANULADO no cuenta: pagada entera y anulado el pago antes del envío, el correo sale", async () => {
      const { m, factura, pedidoId } = await pedidoPorTodo();
      const pago = await pagarEntera(m, factura, pedidoId);
      valorDe(
        await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Se cargó mal" }),
      );
      const correo = crearCorreoFalso();
      expect(await manejadorCon(correo)(trabajoDe(m, pedidoId), ahora)).toEqual({ tipo: "HECHO" });
      expect(correo.enviados()).toHaveLength(1);
    });

    it("un pago a cuenta ANULADO tampoco cuenta: imputado después del pedido y anulado antes del envío, el correo sale", async () => {
      const { m, factura, pedidoId } = await pedidoPorTodo();
      const pago = valorDe(
        await c.casos.declararPagoACuenta(
          m.e.gerente,
          pagoACuenta(m, {
            medios: [{ medio: "TRANSFERENCIA", importe: "2000.00" }],
            imputaciones: [{ comprobanteId: factura, importe: "2000.00" }],
            delPedido: [{ pedidoId, esElPago: true }],
          }) as never,
        ),
      );
      valorDe(
        await c.casos.anularPagoACuenta(m.e.gerente, {
          clave: nuevoId(),
          pagoId: pago.pagoId,
          motivo: "Se pagó mal",
        }),
      );
      const correo = crearCorreoFalso();
      expect(await manejadorCon(correo)(trabajoDe(m, pedidoId), ahora)).toEqual({ tipo: "HECHO" });
      expect(correo.enviados()).toHaveLength(1);
    });

    it("frenado por un pago parcial: se anula el pedido, se pide el saldo y ese correo sale una sola vez", async () => {
      const { m, factura, pedidoId } = await pedidoPorTodo();
      valorDe(
        await c.casos.declararPagoACuenta(
          m.e.gerente,
          pagoACuenta(m, {
            medios: [{ medio: "TRANSFERENCIA", importe: "2000.00" }],
            imputaciones: [{ comprobanteId: factura, importe: "2000.00" }],
            delPedido: [{ pedidoId, esElPago: true }],
          }) as never,
        ),
      );
      const correo = crearCorreoFalso();
      const manejador = manejadorCon(correo);
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual(omitidoPorDeuda);
      // Con el pedido frenado todavía vigente no se puede pedir de nuevo.
      const saldo = [{ comprobanteId: factura, importe: "10100.00" }];
      expect(codigoDe(await enviar(m, saldo))).toBe("PEDIDO_DE_PAGO_FACTURA_NO_PEDIBLE");
      valorDe(
        await c.casos.anularPedidoDePago(m.e.gerente, {
          pedidoId,
          motivo: "Se pide lo que falta",
        }),
      );
      const otro = valorDe(await enviar(m, saldo)).pedidos[0];
      expect(otro?.total).toBe("10100.00");
      const trabajo = trabajoDe(m, otro?.pedidoId ?? "");
      expect(await manejador(trabajo, ahora)).toEqual({ tipo: "HECHO" });
      expect(await manejador(trabajo, ahora)).toEqual({
        tipo: "HECHO",
        nota: "OMITIDO: YA_ENVIADO",
      });
      expect(correo.enviados()).toHaveLength(1);
      expect(correo.enviados()[0]?.mensaje.texto).toContain("10.100,00");
    });

    it("un fallo del proveedor se registra con un texto fijo (sin lo que dijo el proveedor) y, si es reintentable, el trabajo se reintenta y después sale", async () => {
      const { m, pedidoId } = await nuevoPedido();
      const base = crearCorreoFalso();
      let intentos = 0;
      const correo = {
        ...base,
        enviar: async (mensaje: Parameters<typeof base.enviar>[0], clave: string) => {
          intentos += 1;
          return intentos === 1
            ? ({
                tipo: "FALLO",
                definitivo: false,
                motivo: "tiempo agotado con clave re_SECRETA123",
              } as const)
            : base.enviar(mensaje, clave);
        },
      };
      const manejador = crearManejadorDeEnviarPedidoDePago({
        libroDeProveedores: crearLibroDeProveedores(),
        transacciones: c.entorno,
        correo,
        almacen: c.almacen,
        dominioDeRespuestas: "respuestas.ejemplo.test",
        maximoDeIntentos: 5,
      });
      const primero = await manejador(trabajoDe(m, pedidoId), ahora);
      expect(primero).toMatchObject({ tipo: "ERROR", definitivo: false });
      expect(await manejador(trabajoDe(m, pedidoId), ahora)).toEqual({ tipo: "HECHO" });
      const filas = (await envios(m)).rows as { resultado: string; motivo: string | null }[];
      expect(filas.map((f) => f.resultado)).toEqual(["FALLO_REINTENTABLE", "ENVIADO"]);
      expect(JSON.stringify(filas)).not.toContain("SECRETA");
      expect(base.enviados()).toHaveLength(1);
    });

    it("si falla hasta el último intento de la cola, queda FALLO_DEFINITIVO para poder anular el pedido y volver a pedir", async () => {
      const { m, factura, pedidoId } = await nuevoPedido();
      const correo = crearCorreoFalso();
      correo.fallarLasProximas(2);
      const manejador = manejadorCon(correo);
      const intento = (intentos: number) => ({ ...trabajoDe(m, pedidoId), intentos });
      expect(await manejador(intento(4), ahora)).toMatchObject({ definitivo: false });
      expect(await manejador(intento(5), ahora)).toMatchObject({ definitivo: true });
      const filas = (await envios(m)).rows as { resultado: string }[];
      expect(filas.map((f) => f.resultado)).toEqual(["FALLO_REINTENTABLE", "FALLO_DEFINITIVO"]);
      expect(correo.enviados()).toHaveLength(0);
      valorDe(
        await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId, motivo: "No salió el correo" }),
      );
      expect(codigoDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))).toBe("ok");
    });

    it("los archivos de la factura viajan en el correo (leídos del almacén, con su nombre y su tipo) y quedan anotados en el pedido", async () => {
      const { m, factura } = await listo();
      const bytes = new TextEncoder().encode("contenido de la factura");
      const subidaId = nuevoId();
      valorDe(
        await c.casos.pedirSubidaDeAdjunto(m.e.gerente, {
          subidaId,
          objetivo: { tipo: "COMPROBANTE", id: factura },
          nombre: "Factura 4512.pdf",
          tipo: "application/pdf",
          tamanoEnBytes: bytes.length,
          huellaSha256: createHash("sha256").update(bytes).digest("hex"),
        }),
      );
      c.almacen.subir(`pendientes/${m.e.empresa}/${subidaId}`, bytes, "application/pdf");
      valorDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }));
      const pedido = valorDe(await enviar(m, [{ comprobanteId: factura, importe: "100.00" }]))
        .pedidos[0];
      expect(
        await c.contar("select count(*) as n from pedido_de_pago_archivo where empresa_id = $1", [
          m.e.empresa,
        ]),
      ).toBe(1);
      const correo = crearCorreoFalso();
      expect(await manejadorCon(correo)(trabajoDe(m, pedido?.pedidoId ?? ""), ahora)).toEqual({
        tipo: "HECHO",
      });
      const adjuntos = correo.enviados()[0]?.mensaje.adjuntos ?? [];
      // El nombre sale del proveedor, el número y la sucursal, no del que tenía el archivo.
      expect(adjuntos.map((a) => a.tipoDeContenido)).toEqual(["application/pdf"]);
      expect(adjuntos[0]?.nombre).toMatch(/^.+ - A \d{4}-\d{8} - .+\.pdf$/);
      expect(adjuntos[0]?.contenido).toEqual(bytes);
      const texto = correo.enviados()[0]?.mensaje.texto;
      expect(texto).toContain("\nSe adjunta la factura.\n");
      expect(texto).toContain("Saldo de una factura de $ ");
    });

    it("con dos facturas y una sola con archivo, el correo (texto y HTML) nombra la que falta y el total es la suma", async () => {
      const { m, factura } = await listo();
      const otra = await gastoDe(c, m, "1000.00", "1210.00");
      const bytes = new TextEncoder().encode("contenido de una factura");
      const subidaId = nuevoId();
      valorDe(
        await c.casos.pedirSubidaDeAdjunto(m.e.gerente, {
          subidaId,
          objetivo: { tipo: "COMPROBANTE", id: factura },
          nombre: "foto.pdf",
          tipo: "application/pdf",
          tamanoEnBytes: bytes.length,
          huellaSha256: createHash("sha256").update(bytes).digest("hex"),
        }),
      );
      c.almacen.subir(`pendientes/${m.e.empresa}/${subidaId}`, bytes, "application/pdf");
      valorDe(await c.casos.confirmarSubidaDeAdjunto(m.e.gerente, { subidaId }));
      const pedido = valorDe(
        await enviar(m, [
          { comprobanteId: factura, importe: "100.10" },
          { comprobanteId: otra, importe: "1210.00" },
        ]),
      ).pedidos[0];
      const correo = crearCorreoFalso();
      expect(await manejadorCon(correo)(trabajoDe(m, pedido?.pedidoId ?? ""), ahora)).toEqual({
        tipo: "HECHO",
      });
      const mensaje = correo.enviados()[0]?.mensaje;
      expect(mensaje?.asunto.endsWith("$ 1.310,10")).toBe(true);
      expect(mensaje?.texto).toContain("Total a pagar: $ 1.310,10\n");
      expect(mensaje?.html).toContain(">$\u00a01.310,10</td></tr></table>");
      for (const salida of [mensaje?.texto, mensaje?.html]) {
        expect(salida).toContain(
          "Se adjunta 1 de 2 facturas. Faltan los archivos de estas facturas:",
        );
        expect(salida).toContain("CBU pendiente");
      }
      expect(mensaje?.adjuntos).toHaveLength(1);
    });

    it("un pedido de otra empresa no se manda: el trabajo falla sin enviar", async () => {
      const { pedidoId } = await nuevoPedido();
      const otra = await armarMundo(c);
      const correo = crearCorreoFalso();
      const r = await manejadorCon(correo)(trabajoDe(otra, pedidoId), ahora);
      expect(r).toMatchObject({ tipo: "ERROR", definitivo: true });
      expect(correo.enviados()).toHaveLength(0);
    });
  });
});

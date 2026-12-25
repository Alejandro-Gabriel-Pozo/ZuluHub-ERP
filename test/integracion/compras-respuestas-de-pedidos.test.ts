import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { DIAS_DE_RESPUESTAS_A_LA_VISTA } from "../../src/modulos/compras/consultas/respuestas-de-pedidos";
import { crearIngestaDeRespuestaDePedido } from "../../src/modulos/compras/publico";
import { contextoDeSistema } from "../../src/modulos/fiscal/publico";
import { empresaId as comoEmpresa } from "../../src/primitivas/identificadores/marca";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * La ingesta de una respuesta por correo a un pedido de pago (tramo 4, C3), con el contexto de SISTEMA y la base real. Cubre: el estado lo decide el remitente (el destinatario = ASIGNADA; otra dirección, con o sin nombre y en mayúsculas = SIN_ASIGNAR),
 * lo de afuera se NORMALIZA antes de insertar (asunto y cuerpo raros no hacen fallar nada), un id de correo o un remitente inválidos no tocan la base, el MISMO correo repetido (y a la vez) deja UNA fila y UNA auditoría, un pedido anulado-espejo, ajeno o inexistente es
 * `PEDIDO_NO_ENCONTRADO`, la auditoría es del sistema y NO lleva el contenido, y cada empresa ve solo lo suyo.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const AHORA = new Date("2026-12-18T15:00:00.000Z");
const DESTINATARIO = "administracion@hotel.test";

describe.skipIf(base === null)("compras: ingesta de respuestas a pedidos de pago", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });
  const ingerir = () => crearIngestaDeRespuestaDePedido({ transacciones: c.entorno });
  const sistema = (m: MundoDePagos) => contextoDeSistema(comoEmpresa(m.e.empresa), AHORA);

  const pedido = async (m: MundoDePagos) => {
    valorDe(
      await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: DESTINATARIO }),
    );
    const factura = await gastoDe(c, m, "10000.00", "12100.00");
    const r = valorDe(
      await c.casos.enviarPedidoDePago(m.e.gerente, {
        clave: nuevoId().replaceAll("-", ""),
        nota: "Pagar esta semana",
        facturas: [{ comprobanteId: factura, importe: "100.00" }],
      }),
    ).pedidos[0];
    return r?.pedidoId ?? "";
  };
  const entrada = (pedidoId: string, extra: Record<string, unknown> = {}) => ({
    pedidoId,
    emailId: `email_${nuevoId()}`,
    de: DESTINATARIO,
    asunto: "Re: pedido",
    cuerpo: "Listo, se paga hoy.",
    recibidaEn: AHORA,
    ...extra,
  });
  const filas = (m: MundoDePagos, donde = "true") =>
    c.filas<{ remitente: string; asunto: string | null; cuerpo: string | null; estado: string }>(
      `select remitente, asunto, cuerpo, estado from respuesta_de_pedido where empresa_id = $1 and ${donde}`,
      [m.e.empresa],
    );

  it("el destinatario queda ASIGNADA; otra dirección (con nombre, en mayúsculas) queda SIN_ASIGNAR; solo se guarda la dirección en minúsculas", async () => {
    const m = await armarMundo(c);
    const id = await pedido(m);
    const ingesta = ingerir();
    expect(
      await ingesta(
        sistema(m),
        entrada(id, { de: `Administración <${DESTINATARIO.toUpperCase()}>` }),
      ),
    ).toEqual({
      ok: true,
      valor: { estado: "ASIGNADA", yaExistia: false },
    });
    expect(
      await ingesta(sistema(m), entrada(id, { de: "Otra Persona <Otra@Hotel.test>" })),
    ).toEqual({
      ok: true,
      valor: { estado: "SIN_ASIGNAR", yaExistia: false },
    });
    expect((await filas(m)).map((f) => [f.remitente, f.estado]).sort()).toEqual([
      [DESTINATARIO, "ASIGNADA"],
      ["otra@hotel.test", "SIN_ASIGNAR"],
    ]);
  });

  it("lo de afuera se normaliza: asunto y cuerpo con caracteres no permitidos o enormes se guardan limpios y recortados, nunca hacen fallar", async () => {
    const m = await armarMundo(c);
    const id = await pedido(m);
    const r = await ingerir()(
      sistema(m),
      entrada(id, {
        asunto: "Re:\n pedido\u0007 № 7 日本",
        cuerpo: `Hola\r\n\u0007se paga 🙂${"x".repeat(25000)}`,
      }),
    );
    expect(r.ok).toBe(true);
    const [fila] = await filas(m);
    expect(fila?.asunto).toBe("Re: pedido 7");
    expect(fila?.cuerpo?.startsWith("Hola\nse paga 🙂x")).toBe(true);
    expect(Array.from(fila?.cuerpo ?? "")).toHaveLength(20000);
    const vacios = await ingerir()(sistema(m), entrada(id, { asunto: null, cuerpo: "\u0007" }));
    expect(vacios.ok).toBe(true);
    expect((await filas(m, "asunto is null and cuerpo is null")).length).toBe(1);
  });

  it("un id de correo o un remitente inválidos se rechazan sin tocar la base", async () => {
    const m = await armarMundo(c);
    const id = await pedido(m);
    const ingesta = ingerir();
    for (const emailId of ["", "<abc@mail.test>", "con espacio"]) {
      expect(await ingesta(sistema(m), entrada(id, { emailId }))).toEqual({
        ok: false,
        error: "ID_DEL_CORREO_INVALIDO",
      });
    }
    for (const de of ["", "sin-arroba", "ñandú@hotel.test"]) {
      expect(await ingesta(sistema(m), entrada(id, { de }))).toEqual({
        ok: false,
        error: "REMITENTE_INVALIDO",
      });
    }
    expect(await filas(m)).toEqual([]);
  });

  it("el mismo correo repetido, aun a la vez, deja UNA fila y UNA auditoría del sistema, sin el contenido", async () => {
    const m = await armarMundo(c);
    const id = await pedido(m);
    const mismo = entrada(id, { cuerpo: "contenido privado de la respuesta" });
    const ingesta = ingerir();
    const resultados = await Promise.all([
      ingesta(sistema(m), mismo),
      ingesta(sistema(m), mismo),
      ingesta(sistema(m), mismo),
    ]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(resultados.filter((r) => r.ok && !r.valor.yaExistia)).toHaveLength(1);
    expect(await filas(m)).toHaveLength(1);
    const auditoria = await c.auditoria(m.e.empresa, "RESPUESTA_DE_PEDIDO_RECIBIDA");
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({ actor_persona_id: null, entidad_id: id });
    expect(JSON.stringify(auditoria)).not.toContain("contenido privado");
    expect(JSON.stringify(auditoria)).not.toContain(DESTINATARIO);
    // Repetirlo más tarde sigue siendo lo mismo.
    expect(await ingesta(sistema(m), mismo)).toMatchObject({
      ok: true,
      valor: { yaExistia: true },
    });
    expect(await filas(m)).toHaveLength(1);
  });

  it("un pedido espejo (anulación), ajeno o inexistente es «no encontrado» y no escribe nada; cada empresa ve solo lo suyo", async () => {
    const m = await armarMundo(c);
    const id = await pedido(m);
    const otra = await armarMundo(c);
    const ajeno = await pedido(otra);
    const ingesta = ingerir();
    expect(await ingesta(sistema(m), entrada(ajeno))).toEqual({
      ok: false,
      error: "PEDIDO_NO_ENCONTRADO",
    });
    expect(await ingesta(sistema(m), entrada(nuevoId()))).toEqual({
      ok: false,
      error: "PEDIDO_NO_ENCONTRADO",
    });
    expect(await ingesta(sistema(m), entrada("no-es-un-id"))).toEqual({
      ok: false,
      error: "PEDIDO_NO_ENCONTRADO",
    });
    valorDe(
      await c.casos.anularPedidoDePago(m.e.gerente, { pedidoId: id, motivo: "Se pidió por error" }),
    );
    // Un pedido anulado todavía recibe respuestas (el original sigue siendo el original); el espejo no.
    expect((await ingesta(sistema(m), entrada(id))).ok).toBe(true);
    const espejo = await c.filas<{ id: string }>(
      "select id from pedido_de_pago where empresa_id = $1 and anula_a is not null",
      [m.e.empresa],
    );
    expect(await ingesta(sistema(m), entrada(espejo[0]?.id ?? ""))).toEqual({
      ok: false,
      error: "PEDIDO_NO_ENCONTRADO",
    });
    expect(await filas(m)).toHaveLength(1);
    expect(await filas(otra)).toHaveLength(0);
    expect((await ingesta(sistema(otra), entrada(ajeno))).ok).toBe(true);
    expect(await filas(otra)).toHaveLength(1);
    expect(await filas(m)).toHaveLength(1);
  });

  it("la lista es solo para gerente y administrador con alcance TODAS: ve las asignadas y las sin asignar de los últimos 30 días, de la más nueva a la más vieja; lo viejo se archiva sin borrarse; el empleado y otra empresa, nada", async () => {
    const m = await armarMundo(c);
    const id = await pedido(m);
    const otra = await armarMundo(c);
    const ajeno = await pedido(otra);
    const ahora = m.e.gerente.ahora;
    const hace = (dias: number) => new Date(ahora.getTime() - dias * 86_400_000);
    const ingesta = ingerir();
    const ctx = sistema(m);
    const nuevo = (extra: Record<string, unknown>) => ingesta(ctx, entrada(id, extra));
    expect(
      (await nuevo({ recibidaEn: hace(DIAS_DE_RESPUESTAS_A_LA_VISTA + 1), cuerpo: "vieja" })).ok,
    ).toBe(true);
    expect(
      (await nuevo({ recibidaEn: hace(DIAS_DE_RESPUESTAS_A_LA_VISTA - 1), cuerpo: "del mes" })).ok,
    ).toBe(true);
    expect(
      (
        await nuevo({
          recibidaEn: hace(1),
          de: "otra@hotel.test",
          cuerpo: "de otra dirección",
          autenticidad: "DUDOSA",
        })
      ).ok,
    ).toBe(true);
    expect(
      (await ingesta(sistema(otra), entrada(ajeno, { recibidaEn: hace(1), cuerpo: "ajena" }))).ok,
    ).toBe(true);
    const r = await c.consultas.listarRespuestasDePedidos(m.e.gerente);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.map((x) => [x.cuerpo, x.estado, x.numeroDelPedido])).toEqual([
      ["de otra dirección", "SIN_ASIGNAR", 1],
      ["del mes", "ASIGNADA", 1],
    ]);
    // La autenticidad se devuelve tal cual; la que llegó sin dato es DESCONOCIDA, nunca confiable.
    expect(r.valor.map((x) => x.autenticidad)).toEqual(["DUDOSA", "DESCONOCIDA"]);
    expect(Object.keys(r.valor[0] ?? {}).sort()).toEqual([
      "asunto",
      "autenticidad",
      "cuerpo",
      "estado",
      "numeroDelPedido",
      "pedidoId",
      "recibidaEn",
      "remitente",
      "respuestaId",
    ]);
    // La vieja sigue guardada: solo dejó de listarse.
    expect(await filas(m)).toHaveLength(3);
    const delPedido = await c.consultas.listarRespuestasDePedidos(m.e.administrador, {
      pedidoId: id,
    });
    expect(delPedido.ok && delPedido.valor.length).toBe(2);
    const deOtro = await c.consultas.listarRespuestasDePedidos(m.e.gerente, { pedidoId: ajeno });
    expect(deOtro.ok && deOtro.valor.length).toBe(0);
    expect(
      await c.consultas.listarRespuestasDePedidos(m.e.gerente, { pedidoId: "no-es-un-id" }),
    ).toEqual({
      ok: false,
      error: "PEDIDO_DE_PAGO_NO_ENCONTRADO",
    });
    expect(await c.consultas.listarRespuestasDePedidos(m.e.operador)).toMatchObject({ ok: false });
    c.alcances.set(m.e.personaDelGerente, [m.e.otraSucursal]);
    expect(await c.consultas.listarRespuestasDePedidos(m.e.gerente)).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
    c.alcances.delete(m.e.personaDelGerente);
  });

  it("un pedido CERRADO descarta lo que llega (sin fila ni auditoría de respuesta), también si el cierre y la respuesta van a la vez; reabrir no existe; otro pedido no se afecta", async () => {
    const m = await armarMundo(c);
    const cerrado = await pedido(m);
    const abierto = await pedido(m);
    const ingesta = ingerir();
    // Antes de cerrar, recibe.
    expect((await ingesta(sistema(m), entrada(cerrado))).ok).toBe(true);
    valorDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: cerrado }));
    expect(await ingesta(sistema(m), entrada(cerrado))).toEqual({
      ok: false,
      error: "PEDIDO_CERRADO",
    });
    expect((await ingesta(sistema(m), entrada(abierto))).ok).toBe(true);
    expect(await filas(m, `pedido_id = '${cerrado}'`)).toHaveLength(1);
    expect(await filas(m, `pedido_id = '${abierto}'`)).toHaveLength(1);
    expect(await c.auditoria(m.e.empresa, "RESPUESTA_DE_PEDIDO_RECIBIDA")).toHaveLength(2);
    // A la vez: o la respuesta entra antes del cierre o se descarta; nunca una fila DESPUÉS de cerrado.
    const x = await pedido(m);
    const [cierre, a, b] = await Promise.all([
      c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: x }),
      ingesta(sistema(m), entrada(x)),
      ingesta(sistema(m), entrada(x)),
    ]);
    expect(cierre.ok).toBe(true);
    for (const r of [a, b]) expect(r.ok || r.error === "PEDIDO_CERRADO").toBe(true);
    // Lo guardado coincide con lo que se dijo: una fila por cada respuesta aceptada (distinta), ninguna por las descartadas.
    const aceptadas = [a, b].filter((r) => r.ok && !r.valor.yaExistia).length;
    expect(await filas(m, `pedido_id = '${x}'`)).toHaveLength(aceptadas);
    // Ya cerrado, cualquier respuesta nueva se descarta.
    expect(await ingesta(sistema(m), entrada(x))).toEqual({ ok: false, error: "PEDIDO_CERRADO" });
  });
});

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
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
});

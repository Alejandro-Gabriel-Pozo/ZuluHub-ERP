import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearTransaccionesPublicas } from "../../src/adaptadores/postgres/transacciones-publicas";
import {
  armarTxPublica,
  type TxPublicaCompleta,
} from "../../src/adaptadores/postgres/vidriera-publica";
import {
  crearRecepcionDeCorreoDeRespuesta,
  type MotivoDeDescarte,
} from "../../src/composicion/respuestas-de-pedidos";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { armarMundo, gastoDe, type MundoDePagos } from "./compras-pago-a-cuenta-apoyo";

/**
 * La recepción de un correo de respuesta de punta a punta SIN sesión (tramo 4, C3): la puerta pública busca el pedido por el token con el rol `pedernal_publico` real y la ingesta escribe con el contexto de sistema de esa empresa. Cubre: el pedido se encuentra solo por
 * su token (con otro, sin ninguno o con un token que sólo coincide en parte no hay empresa y se descarta contando SOLO el motivo), el token de un pedido espejo no encuentra nada, el correo repetido deja una fila, la empresa es la del pedido (nunca otra) y una caída de
 * la puerta pública es un error (no un descarte).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

const DOMINIO = "respuestas.hotel.test";
const AHORA = new Date("2026-12-18T15:00:00.000Z");
const DESTINATARIO = "administracion@hotel.test";

describe.skipIf(base === null)(
  "compras: recepción de respuestas a pedidos de pago (puerta pública)",
  () => {
    let c: MontajeDeCompras;
    let cerrarPuerta: () => Promise<void> = () => Promise.resolve();
    let publica: ReturnType<typeof crearTransaccionesPublicas<TxPublicaCompleta>>;
    const descartes: MotivoDeDescarte[] = [];

    beforeAll(async () => {
      if (base === null) return;
      c = await montarCompras(base);
      publica = crearTransaccionesPublicas<TxPublicaCompleta>({
        url: c.propia.base.publico,
        armar: (db) => armarTxPublica(db),
      });
      cerrarPuerta = () => publica.cerrar();
    });
    afterAll(async () => {
      await cerrarPuerta();
      if (base !== null) await c.cerrar();
    });

    const recibir = () =>
      crearRecepcionDeCorreoDeRespuesta({
        publica: () => publica,
        ingesta: { transacciones: c.entorno },
        dominioDeRespuestas: DOMINIO,
        ahora: () => AHORA,
        alDescartar: (motivo) => descartes.push(motivo),
      });

    const pedido = async (m: MundoDePagos) => {
      valorDe(
        await c.casos.configurarDestinatarioDePedidos(m.e.gerente, { direccion: DESTINATARIO }),
      );
      const factura = await gastoDe(c, m, "10000.00", "12100.00");
      const id =
        valorDe(
          await c.casos.enviarPedidoDePago(m.e.gerente, {
            clave: nuevoId().replaceAll("-", ""),
            nota: "Pagar esta semana",
            facturas: [{ comprobanteId: factura, importe: "100.00" }],
          }),
        ).pedidos[0]?.pedidoId ?? "";
      const [fila] = await c.filas<{ token_de_respuesta: string }>(
        "select token_de_respuesta from pedido_de_pago where id = $1",
        [id],
      );
      return { id, token: fila?.token_de_respuesta ?? "" };
    };
    const correo = (token: string, extra: Record<string, unknown> = {}) => ({
      emailId: `email_${nuevoId()}`,
      para: [`p-${token}@${DOMINIO}`],
      de: DESTINATARIO,
      asunto: "Re: pedido",
      cuerpo: "Se paga hoy",
      recibidaEn: AHORA,
      ...extra,
    });
    const filas = (m: MundoDePagos) =>
      c.filas<{ estado: string }>("select estado from respuesta_de_pedido where empresa_id = $1", [
        m.e.empresa,
      ]);

    it("el pedido se encuentra solo por su token, aun entre varios destinatarios, y la respuesta queda en la empresa DEL pedido", async () => {
      const m = await armarMundo(c);
      const otra = await armarMundo(c);
      const p = await pedido(m);
      await pedido(otra);
      const r = await recibir()(
        correo(p.token, { para: ["otro@hotel.test", `P-${p.token.toUpperCase()}@${DOMINIO}`] }),
      );
      expect(r).toEqual({
        ok: true,
        valor: { tipo: "RECIBIDA", estado: "ASIGNADA", yaExistia: false },
      });
      expect(await filas(m)).toEqual([{ estado: "ASIGNADA" }]);
      expect(await filas(otra)).toEqual([]);
    });

    it("sin dirección de respuesta, con un token desconocido o parcial, o con otro dominio, se DESCARTA contando solo el motivo y no se guarda nada", async () => {
      const m = await armarMundo(c);
      const p = await pedido(m);
      descartes.length = 0;
      const recepcion = recibir();
      const sin = await recepcion(
        correo(p.token, { para: ["alguien@hotel.test"], cuerpo: "contenido privado" }),
      );
      expect(sin).toEqual({
        ok: true,
        valor: { tipo: "DESCARTADA", motivo: "SIN_DIRECCION_DE_RESPUESTA" },
      });
      const otroDominio = await recepcion(correo(p.token, { para: [`p-${p.token}@otro.test`] }));
      expect(otroDominio).toEqual({
        ok: true,
        valor: { tipo: "DESCARTADA", motivo: "SIN_DIRECCION_DE_RESPUESTA" },
      });
      for (const token of [
        "0".repeat(32),
        p.token.slice(0, 31) + (p.token.endsWith("a") ? "b" : "a"),
      ]) {
        const r = await recepcion(correo(token));
        expect(r, token).toEqual({
          ok: true,
          valor: { tipo: "DESCARTADA", motivo: "TOKEN_DESCONOCIDO" },
        });
      }
      expect(descartes).toEqual([
        "SIN_DIRECCION_DE_RESPUESTA",
        "SIN_DIRECCION_DE_RESPUESTA",
        "TOKEN_DESCONOCIDO",
        "TOKEN_DESCONOCIDO",
      ]);
      expect(JSON.stringify(descartes)).not.toContain("contenido privado");
      expect(await filas(m)).toEqual([]);
    });

    it("el token de un pedido espejo (anulación) no encuentra nada, y un correo ilegible se descarta sin fila", async () => {
      const m = await armarMundo(c);
      const p = await pedido(m);
      valorDe(
        await c.casos.anularPedidoDePago(m.e.gerente, {
          pedidoId: p.id,
          motivo: "Se pidió por error",
        }),
      );
      const [espejo] = await c.filas<{ token_de_respuesta: string | null }>(
        "select token_de_respuesta from pedido_de_pago where empresa_id = $1 and anula_a is not null",
        [m.e.empresa],
      );
      expect(espejo?.token_de_respuesta).toBeNull();
      descartes.length = 0;
      const ilegible = await recibir()(correo(p.token, { de: "sin-arroba" }));
      expect(ilegible).toEqual({
        ok: true,
        valor: { tipo: "DESCARTADA", motivo: "CORREO_ILEGIBLE" },
      });
      const sinId = await recibir()(correo(p.token, { emailId: "<abc@mail.test>" }));
      expect(sinId).toEqual({ ok: true, valor: { tipo: "DESCARTADA", motivo: "CORREO_ILEGIBLE" } });
      expect(descartes).toEqual(["CORREO_ILEGIBLE", "CORREO_ILEGIBLE"]);
      expect(await filas(m)).toEqual([]);
      // El original anulado todavía recibe respuestas (supuesto declarado).
      expect((await recibir()(correo(p.token))).ok).toBe(true);
      expect(await filas(m)).toHaveLength(1);
    });

    it("el mismo correo repetido, aun a la vez, deja UNA fila", async () => {
      const m = await armarMundo(c);
      const p = await pedido(m);
      const mismo = correo(p.token);
      const rs = await Promise.all([recibir()(mismo), recibir()(mismo), recibir()(mismo)]);
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(
        rs.filter((r) => r.ok && r.valor.tipo === "RECIBIDA" && !r.valor.yaExistia),
      ).toHaveLength(1);
      expect(await filas(m)).toHaveLength(1);
    });

    it("una caída de la puerta pública es un ERROR (no un descarte): la ruta contesta 5xx y Resend reintenta", async () => {
      const m = await armarMundo(c);
      const p = await pedido(m);
      descartes.length = 0;
      const caida = crearRecepcionDeCorreoDeRespuesta({
        publica: () => ({
          leer: () => Promise.resolve({ ok: false, error: { tipo: "Inesperado" } } as never),
        }),
        ingesta: { transacciones: c.entorno },
        dominioDeRespuestas: DOMINIO,
        ahora: () => AHORA,
        alDescartar: (motivo) => descartes.push(motivo),
      });
      expect(await caida(correo(p.token))).toEqual({ ok: false, error: "BASE_NO_DISPONIBLE" });
      expect(descartes).toEqual([]);
      expect(await filas(m)).toEqual([]);
    });

    it("lo que llega a un pedido CERRADO se descarta y se cuenta con su motivo, sin guardar nada", async () => {
      const m = await armarMundo(c);
      const p = await pedido(m);
      valorDe(await c.casos.cerrarPedidoDePago(m.e.gerente, { pedidoId: p.id }));
      descartes.length = 0;
      const r = await recibir()(correo(p.token, { cuerpo: "contenido privado" }));
      expect(r).toEqual({ ok: true, valor: { tipo: "DESCARTADA", motivo: "PEDIDO_CERRADO" } });
      expect(descartes).toEqual(["PEDIDO_CERRADO"]);
      expect(JSON.stringify(descartes)).not.toContain("contenido privado");
      expect(await filas(m)).toEqual([]);
    });
    it("la autenticidad del correo se guarda con la respuesta; sin dato nace DESCONOCIDA y una repetida no la cambia", async () => {
      const m = await armarMundo(c);
      const p = await pedido(m);
      const autenticidades = () =>
        c.filas<{ autenticidad: string }>(
          "select autenticidad from respuesta_de_pedido where empresa_id = $1 order by autenticidad",
          [m.e.empresa],
        );
      const dudosa = correo(p.token, { autenticidad: "DUDOSA" });
      expect((await recibir()(dudosa)).ok).toBe(true);
      expect((await recibir()(correo(p.token))).ok).toBe(true);
      expect((await recibir()(correo(p.token, { autenticidad: "CONFIABLE" }))).ok).toBe(true);
      expect(await autenticidades()).toEqual([
        { autenticidad: "CONFIABLE" },
        { autenticidad: "DESCONOCIDA" },
        { autenticidad: "DUDOSA" },
      ]);
      // El mismo correo otra vez, ahora «confiable»: es el mismo mensaje, no se pisa lo ya guardado.
      const repetida = await recibir()({ ...dudosa, autenticidad: "CONFIABLE" });
      expect(repetida).toEqual({
        ok: true,
        valor: { tipo: "RECIBIDA", estado: "ASIGNADA", yaExistia: true },
      });
      expect((await autenticidades()).filter((f) => f.autenticidad === "DUDOSA")).toHaveLength(1);
    });
  },
);

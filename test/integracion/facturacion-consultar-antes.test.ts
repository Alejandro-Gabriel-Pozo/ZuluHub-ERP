import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { ComprobanteId } from "../../src/modulos/fiscal/publico";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { crearBaseAparte } from "./entorno";
import {
  RelojDePrueba,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  crearEscenarioDeCasos,
  facturaManual,
} from "./facturacion-casos-apoyo";

/**
 * Antes de descartar o de volver a enviar un comprobante ya pedido se pregunta a ARCA (dueño, 29/12/2026: «no se descarta sin la respuesta de
 * ARCA de que no lo autorizó»; «el automático y el botón consultan primero y usan la misma clave: nunca dos comprobantes»). Base real, ARCA falsa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 120_000 });

describe.skipIf(base === null)("facturación: consultar antes de descartar o reenviar", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let dueno: pg.Client;
  let entorno: ReturnType<typeof crearEntornoDeFacturacion>;

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entorno = crearEntornoDeFacturacion(propia.base, 8);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await propia.destruir();
  });

  const exito = <T>(r: { ok: true; valor: T } | { ok: false; error: unknown }): T => {
    if (!r.ok) throw new Error(`tenía que ser un éxito: ${JSON.stringify(r.error)}`);
    return r.valor;
  };

  /**
   * Un pedido que se perdió y volvió a pendiente al reconciliar (ARCA no lo tenía). Con `llego`, ARCA termina procesándolo después.
   */
  async function liberada(llego: boolean) {
    const e = await crearEscenarioDeCasos(dueno, propia.base, { rol: "GERENTE" });
    const reloj = new RelojDePrueba(new Date());
    const falsa = new EmisionFalsa();
    const casos = casosDeFacturacion(
      entorno,
      { HOMOLOGACION: falsa, PRODUCCION: new EmisionFalsa() },
      reloj,
    );
    const como = () => e.como(reloj.ahora());
    const id: ComprobanteId = exito(
      await casos.emitirComprobanteManual(como(), facturaManual(e)),
    ).comprobanteId;
    const validar = () => casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: id });
    falsa.programar("INCIERTO");
    exito(await validar());
    reloj.avanzar(6);
    exito(await casos.reconciliarComprobantes(e.sistema(reloj.ahora())));
    const pedido = falsa.pedidos[0];
    if (pedido === undefined) throw new Error("no salió el pedido");
    if (llego) await falsa.autorizar(pedido);
    const guardado = async () =>
      (
        await dueno.query<{ estado: string; numero: string | null; version: number }>(
          "select estado, numero::text as numero, version from comprobante where id = $1",
          [id],
        )
      ).rows[0];
    const serie = async () =>
      (
        await dueno.query<{ estado: string; ultimo: string }>(
          "select estado, ultimo_numero::text as ultimo from serie_comprobante where empresa_id = $1",
          [e.empresa],
        )
      ).rows[0];
    const descartar = async () =>
      casos.descartarComprobante(como(), {
        comprobanteId: id,
        motivo: "No salió",
        versionEsperada: (await guardado())?.version ?? 0,
      });
    const validarOtro = (otro: ComprobanteId) =>
      casos.validarComprobante(e.sistema(reloj.ahora()), { comprobanteId: otro });
    return { e, falsa, casos, como, id, validar, validarOtro, descartar, guardado, serie };
  }

  it("el reenvío automático no manda nada si ARCA ya lo tiene: lo registra con su número y la serie queda al día", async () => {
    const p = await liberada(true);
    expect((await p.guardado())?.estado).toBe("PENDIENTE");
    const enviados = p.falsa.pedidos.length;
    expect(exito(await p.validar())).toEqual({ tipo: "REGISTRADO_SIN_ENVIAR", numero: 1n });
    expect(await p.guardado()).toMatchObject({ estado: "AUTORIZADO", numero: "1" });
    expect(await p.serie()).toEqual({ estado: "LIBRE", ultimo: "1" });
    expect(p.falsa.pedidos).toHaveLength(enviados);
    expect(exito(await p.validar())).toMatchObject({ tipo: "NADA_QUE_VALIDAR" });
  });

  it("si ARCA no lo tiene, se envía una sola vez como antes", async () => {
    const p = await liberada(false);
    const enviados = p.falsa.pedidos.length;
    expect(exito(await p.validar())).toMatchObject({ tipo: "ENVIADO", desenlace: "AUTORIZADO" });
    expect(p.falsa.pedidos).toHaveLength(enviados + 1);
  });

  it("el automático y el botón a la vez: un solo comprobante y ningún pedido nuevo", async () => {
    for (let vuelta = 0; vuelta < 3; vuelta += 1) {
      const p = await liberada(true);
      const enviados = p.falsa.pedidos.length;
      const boton = async () => {
        await p.casos.reintentarComprobante(p.como(), { comprobanteId: p.id });
        return p.validar();
      };
      await Promise.all([p.validar(), boton()]);
      await p.validar();
      expect(await p.guardado()).toMatchObject({ estado: "AUTORIZADO", numero: "1" });
      expect(p.falsa.pedidos).toHaveLength(enviados);
    }
  });

  it("no se descarta lo que ARCA tiene como nuestro; lo que no tiene, sí", async () => {
    const tiene = await liberada(true);
    expect(await tiene.descartar()).toEqual({ ok: false, error: "ESTADO_NO_DESCARTABLE" });
    expect((await tiene.guardado())?.estado).toBe("PENDIENTE");
    const noTiene = await liberada(false);
    expect(exito(await noTiene.descartar())).toEqual({ yaEstaba: false });
    expect(exito(await noTiene.descartar())).toEqual({ yaEstaba: true });
  });

  it("si ARCA no contesta, ni se descarta ni se reenvía", async () => {
    const p = await liberada(true);
    const enviados = p.falsa.pedidos.length;
    const consultar = vi
      .spyOn(p.falsa, "consultar")
      .mockResolvedValue({ tipo: "CONSULTA_FALLIDA", detalle: "sin respuesta" });
    const sinRespuesta = {
      ok: false,
      error: { codigo: "SERVICIO_NO_DISPONIBLE", detalle: "sin respuesta" },
    };
    expect(await p.descartar()).toEqual(sinRespuesta);
    expect(await p.validar()).toEqual(sinRespuesta);
    consultar.mockRestore();
    expect((await p.guardado())?.estado).toBe("PENDIENTE");
    expect(p.falsa.pedidos).toHaveLength(enviados);
  });

  it("dos facturas idénticas: el número que ya tiene la otra no se reclama, y esta se envía con el siguiente", async () => {
    const p = await liberada(false);
    const gemela = exito(
      await p.casos.emitirComprobanteManual(p.como(), facturaManual(p.e)),
    ).comprobanteId;
    exito(await p.validarOtro(gemela));
    expect(exito(await p.validar())).toMatchObject({ tipo: "ENVIADO", numero: 2n });
    expect(await p.guardado()).toMatchObject({ estado: "AUTORIZADO", numero: "2" });
  });
});

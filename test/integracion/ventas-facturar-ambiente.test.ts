import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { puntoDeVentaId } from "../../src/modulos/fiscal/publico";
import { EmisionFalsa } from "../utilidades/emision-falsa";
import { renglon } from "../utilidades/facturacion";
import {
  RelojDePrueba,
  cargarCertificado,
  casosDeFacturacion,
  crearEntornoDeFacturacion,
  darDeAltaEnArca,
  notaManual,
} from "./facturacion-casos-apoyo";
import { montarVentas, valorDe, type MundoDeVentas } from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  nuevaClaveDeFactura,
  receptorConsumidorFinal,
  ticketCobrado,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";

/**
 * VFCP-1 (auditoría de invariantes): un ticket facturado en HOMOLOGACION (pruebas de ARCA, sin valor fiscal) no puede quedar «facturado» cuando
 * su punto de venta pasa a PRODUCCION. Secuencia completa con los casos de uso reales de ventas y de fiscal sobre una base real: emitir desde
 * el ticket con el punto de venta en pruebas, pasarlo a producción por `cambiarAmbienteDePuntoDeVenta` y facturar de verdad. Un comprobante
 * vale para su documento solo si su ambiente es el que tiene HOY su punto de venta (`motivoDeNoVigencia`, `DE_OTRO_AMBIENTE`); eso exige que
 * de producción no se vuelva ni con un comprobante todavía sin número (migración 0139), y que dos vigentes del mismo origen sigan rechazados.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

type Fila = Record<string, unknown>;

describe.skipIf(base === null)(
  "VFCP-1: ticket facturado en homologación y punto de venta a producción",
  () => {
    let m: MundoDeVentas;
    let fiscal: ReturnType<typeof crearFiscalDePrueba>;
    let entorno: ReturnType<typeof crearEntornoDeFacturacion>;
    const reloj = new RelojDePrueba(new Date(Date.now() + 60_000));

    beforeAll(async () => {
      if (base === null) return;
      m = await montarVentas(base, { facturacion: true, conexiones: 12 });
      fiscal = crearFiscalDePrueba(m);
      entorno = crearEntornoDeFacturacion(m.propia.base, 8);
    });
    afterAll(async () => {
      await entorno.cerrar();
      await fiscal.cerrar();
      await m.cerrar();
    });

    /** Una empresa facturable con el punto de venta en HOMOLOGACION, y los casos de fiscal con ARCA de producción que lo tiene habilitado. */
    async function preparar() {
      const e = await escenarioFacturable(m);
      await cargarCertificado(m.propia.base, e.fiscal, "PRODUCCION");
      const caja = await m.cajaAbierta(e);
      const t = await ticketCobrado(m, e, caja);
      fiscal.adelantar();
      reloj.actual = new Date(Date.now() + 60_000);
      const produccion = new EmisionFalsa();
      darDeAltaEnArca(produccion, e.fiscal);
      const casosDeFiscal = casosDeFacturacion(
        entorno,
        { HOMOLOGACION: new EmisionFalsa(), PRODUCCION: produccion },
        reloj,
      );
      return { e, caja, t, casosDeFiscal };
    }

    const facturar = (
      e: EscenarioDeFacturacionDeTickets,
      ticketId: string,
      clave = nuevaClaveDeFactura(),
    ) =>
      m.casos.emitirComprobanteDeTicket(
        { ...e.gerente, ahora: reloj.ahora() },
        {
          ticketId,
          receptor: receptorConsumidorFinal(),
          condicionDeVenta: ["CONTADO"],
          puntoDeVentaId: e.pv,
          clave,
        },
      );

    const pasarAProduccion = async (
      e: EscenarioDeFacturacionDeTickets,
      casosDeFiscal: Awaited<ReturnType<typeof preparar>>["casosDeFiscal"],
    ) => {
      const [pv] = await m.filas<{ version: number }>(
        "select version from punto_de_venta where id = $1",
        [e.pv],
      );
      return casosDeFiscal.cambiarAmbienteDePuntoDeVenta(
        { ...e.gerente, ahora: reloj.ahora() },
        {
          puntoDeVentaId: puntoDeVentaId(e.pv),
          ambiente: "PRODUCCION",
          versionEsperada: pv?.version ?? 0,
        },
      );
    };

    const pendientes = async (e: EscenarioDeFacturacionDeTickets) =>
      valorDe(await m.consultas.ticketsPendientesDeFacturar(e.gerente, {})).tickets.map(
        (t) => `${t.ticketId}:${t.motivo}`,
      );
    const ticketFacturado = (e: EscenarioDeFacturacionDeTickets, ticketId: string, id: string) => ({
      ok: false,
      error: { error: "TICKET_YA_FACTURADO", comprobanteId: id },
    });
    /** Los comprobantes del ticket (por su puntero), con el ambiente y el estado. */
    const comprobantesDe = (ticketId: string) =>
      m.filas<Fila>(
        `select c.ambiente, c.estado, d.intento, d.vigente
           from documento_de_ticket d join comprobante c on c.empresa_id = d.empresa_id and c.id = d.comprobante_id
          where d.ticket_id = $1 order by d.intento`,
        [ticketId],
      );

    /** La consulta C-4 del informe de la auditoría, acotada a una empresa. */
    const c4 = (empresa: string) =>
      m.filas<Fila>(
        `SELECT d.empresa_id, d.ticket_id, c.id AS comprobante_id, c.ambiente, c.estado, p.ambiente AS ambiente_actual_del_pv
         FROM documento_de_ticket d
         JOIN comprobante c ON c.empresa_id = d.empresa_id AND c.id = d.comprobante_id
         JOIN punto_de_venta p ON p.empresa_id = c.empresa_id AND p.id = c.punto_de_venta_id
        WHERE d.vigente AND c.ambiente = 'HOMOLOGACION' AND c.estado IN ('AUTORIZADO','PENDIENTE','EN_VALIDACION','INCIERTO')
          AND p.ambiente = 'PRODUCCION' AND d.empresa_id = $1`,
        [empresa],
      );

    it("el comprobante AUTORIZADO en homologación deja de valer al pasar a producción: el ticket vuelve a pendientes y se factura en PRODUCCION, sin tocar el de pruebas", async () => {
      const { e, t, casosDeFiscal } = await preparar();
      const emitido = valorDe(await facturar(e, t.ticketId));
      await fiscal.autorizar(e, emitido.comprobanteId);
      expect(await pendientes(e)).toEqual([]);
      expect(await c4(e.empresa)).toEqual([]);

      // El pasaje a producción no exige nada sobre los comprobantes de pruebas ya emitidos: se los trata como lo que son, historia.
      expect(await pasarAProduccion(e, casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      // La consulta C-4 de la auditoría los encuentra (control de monitoreo) y «Pendientes de facturar» lo lista otra vez.
      expect(await c4(e.empresa)).toEqual([
        expect.objectContaining({
          ticket_id: t.ticketId,
          comprobante_id: emitido.comprobanteId,
          ambiente: "HOMOLOGACION",
          ambiente_actual_del_pv: "PRODUCCION",
        }),
      ]);
      expect(await pendientes(e)).toEqual([`${t.ticketId}:COMPROBANTE_ANULADO`]);

      const real = valorDe(await facturar(e, t.ticketId));
      expect(real.comprobanteId).not.toBe(emitido.comprobanteId);
      expect(real.yaExistia).toBe(false);
      expect(await comprobantesDe(t.ticketId)).toEqual([
        { ambiente: "HOMOLOGACION", estado: "AUTORIZADO", intento: 1, vigente: false },
        { ambiente: "PRODUCCION", estado: "PENDIENTE", intento: 2, vigente: true },
      ]);
      expect(await pendientes(e)).toEqual([]);
      expect(await c4(e.empresa)).toEqual([]);
      // El comprobante de pruebas no se borra ni se acredita: el historial queda (una nota de crédito de producción no lo puede citar).
      expect(
        await casosDeFiscal.emitirNotaDeCredito(
          { ...e.gerente, ahora: reloj.ahora() },
          notaManual(emitido.comprobanteId as never, {
            renglones: [renglon("1000.00", "1", "0")],
          }),
        ),
      ).toEqual({ ok: false, error: { codigo: "ASOCIADO_DE_OTRO_AMBIENTE" } });
    });

    it("con el comprobante de pruebas todavía PENDIENTE pasa lo mismo, sin tener que descartarlo", async () => {
      const { e, t, casosDeFiscal } = await preparar();
      const emitido = valorDe(await facturar(e, t.ticketId));
      expect(await pasarAProduccion(e, casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      expect(await pendientes(e)).toEqual([`${t.ticketId}:COMPROBANTE_ANULADO`]);
      const real = valorDe(await facturar(e, t.ticketId));
      expect(real.comprobanteId).not.toBe(emitido.comprobanteId);
      expect(await comprobantesDe(t.ticketId)).toEqual([
        { ambiente: "HOMOLOGACION", estado: "PENDIENTE", intento: 1, vigente: false },
        { ambiente: "PRODUCCION", estado: "PENDIENTE", intento: 2, vigente: true },
      ]);
    });

    it("lo que NO cambia: PRODUCCION/PRODUCCION y HOMOLOGACION/HOMOLOGACION siguen siendo «facturado»; repetir la clave devuelve el mismo comprobante", async () => {
      // HOMOLOGACION con el punto de venta todavía en pruebas.
      const pruebas = await preparar();
      const enPruebas = valorDe(await facturar(pruebas.e, pruebas.t.ticketId));
      await fiscal.autorizar(pruebas.e, enPruebas.comprobanteId);
      expect(await facturar(pruebas.e, pruebas.t.ticketId)).toEqual(
        ticketFacturado(pruebas.e, pruebas.t.ticketId, enPruebas.comprobanteId),
      );
      expect(await pendientes(pruebas.e)).toEqual([]);

      // PRODUCCION con el punto de venta en producción desde antes de facturar.
      const real = await preparar();
      expect(await pasarAProduccion(real.e, real.casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      const clave = nuevaClaveDeFactura();
      const emitido = valorDe(await facturar(real.e, real.t.ticketId, clave));
      expect(emitido.yaExistia).toBe(false);
      expect(await facturar(real.e, real.t.ticketId)).toEqual(
        ticketFacturado(real.e, real.t.ticketId, emitido.comprobanteId),
      );
      const repetido = valorDe(await facturar(real.e, real.t.ticketId, clave));
      expect(repetido).toMatchObject({ comprobanteId: emitido.comprobanteId, yaExistia: true });
      expect(await pendientes(real.e)).toEqual([]);
      expect(await c4(real.e.empresa)).toEqual([]);
      expect(await comprobantesDe(real.t.ticketId)).toEqual([
        { ambiente: "PRODUCCION", estado: "PENDIENTE", intento: 1, vigente: true },
      ]);
    });

    it("dos vigentes del mismo origen siguen rechazados: el índice de identidad (también con el original en otro ambiente) y, en pruebas, el alta con el punto de venta ya en producción", async () => {
      const { e, t, casosDeFiscal } = await preparar();
      const emitido = valorDe(await facturar(e, t.ticketId));
      expect(await pasarAProduccion(e, casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      const copiar = async (ambiente: string) => {
        await m.dueno.query("begin");
        try {
          await m.dueno.query(
            "create temp table copia on commit drop as select * from comprobante where id = $1",
            [emitido.comprobanteId],
          );
          await m.dueno.query(
            `update copia set id = gen_random_uuid(), ambiente = $1, estado = 'PENDIENTE', envios = 0,
               numero_reservado = null, fecha_emision = null, numero = null, cae = null, cae_vence = null,
               autorizado_en = null, resuelto_por = null`,
            [ambiente],
          );
          return await m.dueno.query("insert into comprobante select * from copia");
        } finally {
          await m.dueno.query("rollback");
        }
      };
      await expect(copiar("PRODUCCION")).rejects.toMatchObject({
        code: "23505",
        constraint: "comprobante_identidad_uk",
      });
      await expect(copiar("HOMOLOGACION")).rejects.toMatchObject({
        constraint: "comprobante_alta_invalida",
      });
    });

    it("de producción no se vuelve a pruebas con un comprobante de producción todavía sin número (0139); sin ninguno, la base sí lo deja", async () => {
      const conComprobante = await preparar();
      expect(await pasarAProduccion(conComprobante.e, conComprobante.casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      valorDe(await facturar(conComprobante.e, conComprobante.t.ticketId));
      await expect(
        m.dueno.query("update punto_de_venta set ambiente = 'HOMOLOGACION' where id = $1", [
          conComprobante.e.pv,
        ]),
      ).rejects.toMatchObject({ code: "23514", constraint: "punto_de_venta_ambiente_no_vuelve" });

      const sinNada = await preparar();
      expect(await pasarAProduccion(sinNada.e, sinNada.casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      await m.dueno.query("update punto_de_venta set ambiente = 'HOMOLOGACION' where id = $1", [
        sinNada.e.pv,
      ]);
    });

    it("dos emisiones a la vez en PRODUCCION del mismo ticket: una gana y la otra recibe TICKET_YA_FACTURADO; con la misma clave, una sola y la otra «ya existía»", async () => {
      const distintas = await preparar();
      await pasarAProduccion(distintas.e, distintas.casosDeFiscal);
      const [a, b] = await Promise.all([
        facturar(distintas.e, distintas.t.ticketId),
        facturar(distintas.e, distintas.t.ticketId),
      ]);
      const ganadora = [a, b].filter((r) => r.ok);
      expect(ganadora).toHaveLength(1);
      expect([a, b].find((r) => !r.ok)).toMatchObject({
        ok: false,
        error: { error: "TICKET_YA_FACTURADO" },
      });
      expect(await comprobantesDe(distintas.t.ticketId)).toHaveLength(1);

      const igual = await preparar();
      await pasarAProduccion(igual.e, igual.casosDeFiscal);
      const clave = nuevaClaveDeFactura();
      const resultados = await Promise.all([
        facturar(igual.e, igual.t.ticketId, clave),
        facturar(igual.e, igual.t.ticketId, clave),
      ]);
      const ids = new Set(resultados.map((r) => valorDe(r).comprobanteId));
      expect(ids.size).toBe(1);
      expect(resultados.map((r) => valorDe(r).yaExistia).sort()).toEqual([false, true]);
      expect(await comprobantesDe(igual.t.ticketId)).toHaveLength(1);
    });

    it("emitir a la vez que el punto de venta pasa a producción: nunca queda más de un comprobante en producción ni un ticket sin poder facturarse", async () => {
      for (let vuelta = 0; vuelta < 3; vuelta++) {
        const { e, t, casosDeFiscal } = await preparar();
        const [emision, pasaje] = await Promise.all([
          facturar(e, t.ticketId),
          pasarAProduccion(e, casosDeFiscal),
        ]);
        expect(pasaje).toEqual({ ok: true, valor: { yaEstaba: false } });
        // La emisión o salió (en pruebas o en producción) o la base la frenó por el cambio de ambiente del punto de venta: nunca queda a medias.
        if (!emision.ok) expect(JSON.stringify(emision.error)).toMatch(/COMPROBANTE_ALTA_INVALIDA/);
        // Sea cual sea el orden, después de las dos el ticket termina con UN comprobante vigente de producción.
        const final = await facturar(e, t.ticketId);
        if (!final.ok) expect(final.error).toMatchObject({ error: "TICKET_YA_FACTURADO" });
        const filas = await comprobantesDe(t.ticketId);
        expect(filas.filter((f) => f["vigente"] === true)).toHaveLength(1);
        expect(filas.at(-1)).toMatchObject({ ambiente: "PRODUCCION", vigente: true });
        expect(await pendientes(e)).toEqual([]);
      }
    });
  },
);

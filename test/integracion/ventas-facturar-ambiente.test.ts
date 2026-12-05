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
 * VFCP-1 (auditoría de invariantes), tramo 1: ¿qué pasa con un ticket facturado en HOMOLOGACION cuando el punto de venta pasa a PRODUCCION?
 * Secuencia completa con los casos de uso reales de ventas y de fiscal sobre una base real: emitir desde el ticket con el punto de venta
 * en pruebas, pasarlo a producción por `cambiarAmbienteDePuntoDeVenta` y mirar qué dice el sistema.
 *
 * HALLAZGO CONFIRMADO: estas pruebas documentan el comportamiento ACTUAL, que es el defecto. NO son la regla deseada: al arreglarlo,
 * cada afirmación marcada «DEFECTO» se invierte (el ticket de pruebas deja de contar como facturado en producción).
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

    const facturar = (e: EscenarioDeFacturacionDeTickets, ticketId: string) =>
      m.casos.emitirComprobanteDeTicket(
        { ...e.gerente, ahora: reloj.ahora() },
        {
          ticketId,
          receptor: receptorConsumidorFinal(),
          puntoDeVentaId: e.pv,
          clave: nuevaClaveDeFactura(),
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
        (t) => t.ticketId,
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

    it("DEFECTO VFCP-1: con el comprobante AUTORIZADO en homologación, el ticket sigue «facturado» al pasar a producción y no hay salida", async () => {
      const { e, t, casosDeFiscal } = await preparar();
      const emitido = valorDe(await facturar(e, t.ticketId));
      await fiscal.autorizar(e, emitido.comprobanteId);
      expect(
        await m.filas<Fila>("select ambiente, estado from comprobante where id = $1", [
          emitido.comprobanteId,
        ]),
      ).toEqual([{ ambiente: "HOMOLOGACION", estado: "AUTORIZADO" }]);
      expect(await pendientes(e)).toEqual([]);
      expect(await c4(e.empresa)).toEqual([]);

      // El pasaje a producción NO exige nada sobre los comprobantes de pruebas ya emitidos.
      expect(await pasarAProduccion(e, casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });

      // DEFECTO: el comprobante de pruebas sigue valiendo para ventas y fiscal.
      expect(await c4(e.empresa)).toEqual([
        expect.objectContaining({
          ticket_id: t.ticketId,
          comprobante_id: emitido.comprobanteId,
          ambiente: "HOMOLOGACION",
          estado: "AUTORIZADO",
          ambiente_actual_del_pv: "PRODUCCION",
        }),
      ]);
      // DEFECTO: «Pendientes de facturar» no lo lista (el ticket figura facturado) ...
      expect(await pendientes(e)).toEqual([]);
      // DEFECTO: ... y no se puede emitir la factura real.
      expect(await facturar(e, t.ticketId)).toEqual({
        ok: false,
        error: { error: "TICKET_YA_FACTURADO", comprobanteId: emitido.comprobanteId },
      });
      // DEFECTO: sin salida: la nota de crédito la rechaza la base (punto de venta en otro ambiente) y descartar solo vale para PENDIENTE.
      expect(
        await casosDeFiscal.emitirNotaDeCredito(
          { ...e.gerente, ahora: reloj.ahora() },
          notaManual(emitido.comprobanteId as never, { renglones: [renglon("1000.00", "1", "0")] }),
        ),
      ).toEqual({ ok: false, error: { codigo: "ASOCIADO_DE_OTRO_AMBIENTE" } });
      expect(
        await casosDeFiscal.descartarComprobante(
          { ...e.gerente, ahora: reloj.ahora() },
          { comprobanteId: emitido.comprobanteId as never, versionEsperada: 1, motivo: "Prueba" },
        ),
      ).toEqual({ ok: false, error: "ESTADO_NO_DESCARTABLE" });
      // Nada se escribió con esos intentos: un solo comprobante, el de pruebas.
      expect(
        await m.contar("select count(*) as n from comprobante where empresa_id = $1", [e.empresa]),
      ).toBe(1);
    });

    it("con el comprobante todavía PENDIENTE, descartarlo es la única salida: libera el ticket y la factura real sale en PRODUCCION", async () => {
      const { e, t, casosDeFiscal } = await preparar();
      const emitido = valorDe(await facturar(e, t.ticketId));
      expect(await pasarAProduccion(e, casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      // DEFECTO: aun sin autorizar, el comprobante de pruebas bloquea la factura real.
      expect(await facturar(e, t.ticketId)).toEqual({
        ok: false,
        error: { error: "TICKET_YA_FACTURADO", comprobanteId: emitido.comprobanteId },
      });
      const descartado = await casosDeFiscal.descartarComprobante(
        { ...e.gerente, ahora: reloj.ahora() },
        { comprobanteId: emitido.comprobanteId as never, versionEsperada: 1, motivo: "Prueba" },
      );
      expect(descartado).toEqual({ ok: true, valor: { yaEstaba: false } });
      const real = valorDe(await facturar(e, t.ticketId));
      expect(real.comprobanteId).not.toBe(emitido.comprobanteId);
      expect(
        await m.filas<Fila>("select ambiente, estado from comprobante where id = $1", [
          real.comprobanteId,
        ]),
      ).toEqual([{ ambiente: "PRODUCCION", estado: "PENDIENTE" }]);
    });

    it("camino inverso del índice: un segundo comprobante vigente del mismo origen en OTRO ambiente lo rechaza comprobante_identidad_uk (no mira el ambiente)", async () => {
      const { e, t, casosDeFiscal } = await preparar();
      const emitido = valorDe(await facturar(e, t.ticketId));
      expect(await pasarAProduccion(e, casosDeFiscal)).toEqual({
        ok: true,
        valor: { yaEstaba: false },
      });
      await m.dueno.query("begin");
      try {
        await m.dueno.query(
          "create temp table copia on commit drop as select * from comprobante where id = $1",
          [emitido.comprobanteId],
        );
        await m.dueno.query(
          `update copia set id = gen_random_uuid(), ambiente = 'PRODUCCION', estado = 'PENDIENTE', envios = 0,
           numero_reservado = null, fecha_emision = null, numero = null, cae = null, cae_vence = null,
           autorizado_en = null, resuelto_por = null`,
        );
        await expect(
          m.dueno.query("insert into comprobante select * from copia"),
        ).rejects.toMatchObject({ code: "23505", constraint: "comprobante_identidad_uk" });
      } finally {
        await m.dueno.query("rollback");
      }
    });
  },
);

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  armarConsultasDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";
import { montarVentas, valorDe, type MundoDeVentas } from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  nuevaClaveDeFactura,
  receptorConsumidorFinal,
  ticketCobrado,
} from "./ventas-facturar-apoyo";

/**
 * Un ticket no queda en una factura electrónica y además en una factura cargada a mano (0275; dueño, 29/12/2026: «Lo impide la base», «aun con dos personas a la vez»). Con los casos de uso de ventas, de
 * fiscal y de ventas cargadas sobre la misma empresa y la base real. Previene: declarar dos veces la misma venta.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("un ticket, una sola factura (0275)", () => {
  let m: MundoDeVentas;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let consultas: ReturnType<typeof armarConsultasDeVentaSinEmision>;
  let numero = 900;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { facturacion: true, conexiones: 12 });
    fiscal = crearFiscalDePrueba(m);
    fiscal.adelantar();
    entorno = crearEntornoDeVentaSinEmision(m.propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    consultas = armarConsultasDeVentaSinEmision(entorno);
  });
  afterAll(async () => {
    if (base === null) return;
    await entorno.cerrar();
    await fiscal.cerrar();
    await m.cerrar();
  });

  /** Una empresa que factura y además carga ventas a mano, con un ticket de $1000 cobrado en efectivo. */
  const preparado = async () => {
    const e = await escenarioFacturable(m);
    const plan = ["venta_sin_emision", "caja", "cierre"];
    const { version } = await crearPlanPublicado(m.dueno, { modulos: plan, perillas: {} });
    await asignarPlan(m.dueno, e.fiscal.tenant, version, { desdeSegundos: -30 });
    for (const modulo of plan)
      await m.dueno.query(
        "insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2) on conflict do nothing",
        [e.empresa, modulo],
      );
    const caja = await m.cajaAbierta(e);
    const { ticketId } = await ticketCobrado(m, e, caja);
    const [cobro] = await m.filas<{ id: string }>(
      `select c.movimiento_id as id from cobro c join cobranza_de_ticket k on k.empresa_id = c.empresa_id and k.id = c.origen_id
        where k.ticket_id = $1 and c.origen_tipo = 'ventas.cobranza_de_ticket'`,
      [ticketId],
    );
    const ctxCargar = () => ({ ...e.gerente, ahora: ahoraDeLaCorrida() });
    const punto = valorDe(
      await casos.altaDePuntoDeVentaExterno(ctxCargar(), {
        clave: randomUUID(),
        emisorId: e.fiscal.emisor,
        sucursalId: e.sucursal,
        numero: 7,
        numerosIniciales: [],
      }),
    ).punto.id;
    const concepto = valorDe(
      await casos.crearConceptoDeVentaCargada(ctxCargar(), {
        clave: randomUUID(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
    const cargar = (cobroDe: Record<string, unknown> = { tipo: "A_CUENTA" }) =>
      casos.cargarComprobante(ctxCargar(), {
        clave: randomUUID(),
        puntoId: punto,
        tipo: "FACTURA_A",
        numero: numero++,
        // La de hoy en Argentina: los datos fiscales del escenario rigen desde que se arma.
        fecha: new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10),
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: cobroDe as { tipo: "A_CUENTA" },
      });
    const cargada = async () => valorDe(await cargar()).comprobante.id;
    const cobroId = cobro?.id as string;
    const vincular = (comprobanteId: string) =>
      casos.vincularCobrosAlComprobante(ctxCargar(), {
        comprobanteId,
        cobros: [{ cobroId, importeCubierto: "1000.00" }],
      });
    const facturar = () =>
      m.casos.emitirComprobanteDeTicket(
        { ...e.gerente, ahora: fiscal.reloj.ahora() },
        {
          ticketId,
          receptor: receptorConsumidorFinal(),
          condicionDeVenta: ["CONTADO"],
          puntoDeVentaId: e.pv,
          clave: nuevaClaveDeFactura(),
        },
      );
    const ofrecido = async () =>
      valorDe(
        await consultas.cobrosParaVincular(ctxCargar(), { soloLibres: true, limite: 100 }),
      ).filas.some((f) => f.cobroId === cobroId);
    const vinculos = () =>
      m.contar(
        "select count(*) as n from vinculo_de_cobro_de_venta_cargada where empresa_id = $1 and vigente",
        [e.empresa],
      );
    const facturas = () =>
      m.contar("select count(*) as n from documento_de_ticket where ticket_id = $1 and vigente", [
        ticketId,
      ]);
    return {
      e,
      ticketId,
      cobroId,
      cargar,
      cargada,
      vincular,
      facturar,
      ofrecido,
      vinculos,
      facturas,
    };
  };

  const FACTURADA = { ok: false, error: "COBRO_DE_VENTA_FACTURADA" };
  const EN_CARGADA = { ok: false, error: "COBRO_EN_FACTURA_CARGADA" };

  it("con factura electrónica, el cobro no se ofrece ni se vincula, tampoco con doble clic ni al cargar", async () => {
    const p = await preparado();
    const f = await p.cargada();
    expect(await p.ofrecido()).toBe(true);
    expect((await p.facturar()).ok).toBe(true);
    expect(await p.ofrecido()).toBe(false);
    expect(await p.vincular(f)).toEqual(FACTURADA);
    expect(await p.vincular(f)).toEqual(FACTURADA);
    expect(
      await p.cargar({
        tipo: "COBROS",
        cobros: [{ cobroId: p.cobroId, importeCubierto: "1000.00" }],
      }),
    ).toEqual(FACTURADA);
    expect(await p.vinculos()).toBe(0);
  });

  it("con el cobro en una factura cargada, el ticket no se factura, tampoco con doble clic, y no queda nada a medias", async () => {
    const p = await preparado();
    expect((await p.vincular(await p.cargada())).ok).toBe(true);
    const antes = await m.contar("select count(*) as n from comprobante where empresa_id = $1", [
      p.e.empresa,
    ]);
    expect(await p.facturar()).toEqual(EN_CARGADA);
    expect(await p.facturar()).toEqual(EN_CARGADA);
    expect(await p.facturas()).toBe(0);
    expect(
      await m.contar("select count(*) as n from comprobante where empresa_id = $1", [p.e.empresa]),
    ).toBe(antes);
  });

  it("vincular y facturar a la vez: queda una sola de las dos", async () => {
    for (let intento = 0; intento < 6; intento++) {
      const p = await preparado();
      const f = await p.cargada();
      const [vinculo, factura] = await Promise.all([p.vincular(f), p.facturar()]);
      expect([vinculo.ok, factura.ok].filter(Boolean)).toHaveLength(1);
      if (!vinculo.ok) expect(vinculo).toEqual(FACTURADA);
      if (!factura.ok) expect(factura).toEqual(EN_CARGADA);
      expect((await p.vinculos()) + (await p.facturas())).toBe(1);
    }
  });

  it("con la factura anulada entera por una nota de crédito autorizada, el cobro vuelve a estar para vincular", async () => {
    const p = await preparado();
    const emitida = valorDe(await p.facturar());
    await fiscal.autorizar(p.e, emitida.comprobanteId);
    const nota = await fiscal.notaDeCredito(p.e, emitida.comprobanteId, "1000.00");
    expect(await p.ofrecido()).toBe(false);
    await fiscal.autorizar(p.e, nota);
    expect(await p.ofrecido()).toBe(true);
    expect((await p.vincular(await p.cargada())).ok).toBe(true);
  });
});

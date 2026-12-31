import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import {
  armarFacturasDeLosTickets,
  ventasDeLosCobrosDeLaComposicion,
} from "../../src/composicion/ventas-de-los-cobros";
import { armarTxDeSaldos } from "../../src/composicion/libro-de-saldos";
import type { ContextoOperativo } from "../../src/contexto/contexto";
import { importeDesdeTexto } from "../../src/primitivas/dinero/importe";
import { ARS } from "../../src/primitivas/dinero/moneda";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { armarCaja, crearEntornoDeCaja } from "./caja-configuracion-apoyo";
import { cobrarComoVentas, entradaDeCobro, importe } from "./caja-cobrar-apoyo";
import { armarApoyoDeFactura, valorDe } from "./caja-con-factura-apoyo";
import { montarVentas, type MundoDeVentas } from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  nuevaClaveDeFactura,
  receptorConsumidorFinal,
  ticketCobrado,
} from "./ventas-facturar-apoyo";
import {
  armarCasosDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";

/**
 * La hoja «Cobros» de la caja del día contra la base real: cada cobro con su ticket y su factura, venga la factura del sistema (ventas y ARCA) o
 * cargada a mano (vinculada al cobro). Sin factura, sin nada; y otra empresa no ve nada aunque pida los mismos cobros.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

describe.skipIf(base === null)("caja: qué venta y factura identifican cada cobro", () => {
  let m: MundoDeVentas;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      facturacion: true,
      conexiones: 12,
      ajustarTx: (tx) => ({
        ...tx,
        asientos: armarTxDeSaldos(tx.db).asientos,
        imputaciones: armarTxDeSaldos(tx.db).imputaciones,
        facturasDeLosTickets: armarFacturasDeLosTickets(tx.db),
      }),
    });
    fiscal = crearFiscalDePrueba(m);
  });
  afterAll(async () => {
    await fiscal.cerrar();
    await m.cerrar();
  });

  const identificar = (contexto: ContextoOperativo, cobros: readonly string[]) =>
    m.dueno
      .query<{ movimiento_id: string; origen_tipo: string; origen_id: string }>(
        "select movimiento_id, origen_tipo, origen_id from cobro where movimiento_id = any($1::uuid[])",
        [cobros],
      )
      .then((r) =>
        m.entorno.ejecutar({ contexto }, async (tx) => ({
          ok: true as const,
          valor: await ventasDeLosCobrosDeLaComposicion.deLosCobros(
            tx,
            contexto.empresaId,
            r.rows.map((f) => ({
              cobroId: f.movimiento_id,
              origen: { tipo: f.origen_tipo, id: f.origen_id },
            })),
          ),
        })),
      )
      .then((r) => valorDe(r));
  const cobrosDeLaEmpresa = async (empresa: string) =>
    (
      await m.dueno.query<{ movimiento_id: string }>(
        "select movimiento_id from cobro where empresa_id = $1",
        [empresa],
      )
    ).rows.map((f) => f.movimiento_id);

  it("un cobro de ticket trae su número y total; al facturarlo, la factura vigente; otra empresa no ve nada", async () => {
    const e = await escenarioFacturable(m);
    const caja = await m.cajaAbierta(e);
    const { ticketId, total } = await ticketCobrado(m, e, caja);
    const [cobro] = await cobrosDeLaEmpresa(e.empresa);

    const antes = (await identificar(e.gerente, [cobro as string])).get(cobro as string);
    expect(antes?.tickets.map((t) => [t.id, t.estado])).toEqual([[ticketId, "COBRADO"]]);
    expect(antes?.facturas).toEqual([]);

    fiscal.adelantar();
    valorDe(
      await m.casos.emitirComprobanteDeTicket(
        { ...e.gerente, ahora: new Date(Date.now() + 60_000) },
        {
          ticketId,
          receptor: receptorConsumidorFinal(),
          condicionDeVenta: ["CONTADO"],
          puntoDeVentaId: e.pv,
          clave: nuevaClaveDeFactura(),
        },
      ),
    );
    const despues = (await identificar(e.gerente, [cobro as string])).get(cobro as string);
    expect(despues?.tickets[0]?.total).toEqual(importeDesdeTexto(ARS, total));
    expect(despues?.facturas).toHaveLength(1);
    expect(despues?.facturas[0]).toMatchObject({ tipo: "FACTURA_B", origen: "SISTEMA" });

    const otra = await m.escenario();
    const ajeno = (await identificar(otra.gerente, [cobro as string])).get(cobro as string);
    expect(ajeno).toEqual({ tickets: [], facturas: [] });
  });

  it("una factura cargada a mano identifica al cobro vinculado, y deja de hacerlo al desvincularla", async () => {
    const propia = await crearBaseAparte(base as NonNullable<typeof base>);
    const entornoBase = crearEntornoDePrueba(propia.base, 4);
    const entorno = crearEntornoDeCaja(propia.base, 8);
    const vinculos = crearEntornoDeVentaSinEmision(propia.base, 8);
    const dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    try {
      const caja = armarCaja(entorno);
      const apoyo = armarApoyoDeFactura({
        entornoBase,
        dueno,
        caja,
        comprobantes: armarCasosDeVentaSinEmision(vinculos),
      });
      const w = await apoyo.mundo();
      const origen = { tipo: "ventas.cobranza_de_ticket", id: randomUUID() };
      const cobrado = valorDe(
        await cobrarComoVentas(
          entorno,
          apoyo.ctxEn(w.m, 1),
          entradaDeCobro(w.m, {
            origen,
            medioDePagoId: w.m.medios.EFECTIVO as string,
            cuentaDeCobroId: null,
            importe: importe("1210.00"),
          }),
        ),
      );
      const cargada = await apoyo.comprobante(w);
      valorDe(await apoyo.vincular(w, cargada.id, cobrado.cobroId, "1210.00"));
      const leer = () =>
        entorno.ejecutar({ contexto: w.m.ctx() }, async (tx) => ({
          ok: true as const,
          valor: await ventasDeLosCobrosDeLaComposicion.deLosCobros(tx, w.m.ctx().empresaId, [
            { cobroId: cobrado.cobroId, origen },
          ]),
        }));
      expect(valorDe(await leer()).get(cobrado.cobroId)?.facturas).toEqual([
        {
          tipo: "FACTURA_A",
          puntoDeVentaNumero: 3,
          numero: String(cargada.numero),
          estado: "REGISTRADO",
          origen: "CARGADA",
        },
      ]);
      valorDe(await apoyo.desvincular(w, cargada.id, cobrado.cobroId));
      expect(valorDe(await leer()).get(cobrado.cobroId)?.facturas).toEqual([]);
    } finally {
      await dueno.end();
      await vinculos.cerrar();
      await entorno.cerrar();
      await entornoBase.cerrar();
      await propia.destruir();
    }
  });
});

import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Conexiones } from "../../src/composicion/conexiones";
import { crearManejadorDeAplicarNotaDeCredito } from "../../src/composicion/notas-de-credito-a-cuenta";
import { armarPiezasDeNotasEnTx } from "../../src/composicion/piezas-de-notas";
import { claveNueva } from "./caja-apoyo";
import { asignarPlan, crearPlanPublicado } from "./marcas-apoyo";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import { cuitUnico } from "./unicos";
import {
  armarCasosDeVentaSinEmision,
  crearEntornoDeVentaSinEmision,
} from "./venta-sin-emision-casos-apoyo";
import { montarVentas, valorDe, type MundoDeVentas } from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";
import { apoyoDeRefacturar, pesos } from "./ventas-refacturar-apoyo";

/**
 * Vincular en «Ventas cargadas» el cobro de un ticket a cuenta cuya factura se anuló: es volver a facturar la venta, así que la cuenta queda como la de un ticket cobrado sin nada anulado. Con los casos de uso,
 * el trabajo de la nota y la base reales. Previene: una venta facturada con saldo a favor del cliente por la nota de la factura anterior.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("ventas cargadas: vincular el cobro de un ticket a cuenta", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeFacturacionDeTickets;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeVentaSinEmision>;
  let casos: ReturnType<typeof armarCasosDeVentaSinEmision>;
  let a: ReturnType<typeof apoyoDeRefacturar>;
  let punto: string;
  let concepto: string;
  let numero = 500;

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, {
      facturacion: true,
      cuentaCorriente: true,
      conexiones: 12,
      ajustarTx: (tx) => ({ ...tx, ...armarPiezasDeNotasEnTx(tx.db) }),
    });
    fiscal = crearFiscalDePrueba(m);
    fiscal.adelantar();
    entorno = crearEntornoDeVentaSinEmision(m.propia.base, 8);
    casos = armarCasosDeVentaSinEmision(entorno);
    e = await escenarioFacturable(m);
    const plan = ["venta_sin_emision", "caja", "cierre", "cuenta_corriente"];
    const { version } = await crearPlanPublicado(m.dueno, {
      modulos: [...plan, "ventas", "facturacion", "clientes"],
      perillas: {},
    });
    await asignarPlan(m.dueno, e.fiscal.tenant, version, { desdeSegundos: -30 });
    for (const modulo of plan)
      await m.dueno.query(
        "insert into modulo_de_empresa (empresa_id, modulo) values ($1, $2) on conflict do nothing",
        [e.empresa, modulo],
      );
    a = apoyoDeRefacturar(m, e, fiscal, {} as never);
    punto = valorDe(
      await casos.altaDePuntoDeVentaExterno(ctx(), {
        clave: randomUUID(),
        emisorId: e.fiscal.emisor,
        sucursalId: e.sucursal,
        numero: 7,
        numerosIniciales: [],
      }),
    ).punto.id;
    concepto = valorDe(
      await casos.crearConceptoDeVentaCargada(ctx(), {
        clave: randomUUID(),
        nombre: "Alojamiento",
        alicuotaPorDefecto: "21",
      }),
    ).concepto.id;
  });
  afterAll(async () => {
    if (base === null) return;
    await entorno.cerrar();
    await fiscal.cerrar();
    await m.cerrar();
  });

  const ctx = () => ({ ...e.gerente, ahora: ahoraDeLaCorrida() });
  const cargada = async (): Promise<string> =>
    valorDe(
      await casos.cargarComprobante(ctx(), {
        clave: randomUUID(),
        puntoId: punto,
        tipo: "FACTURA_A",
        numero: numero++,
        fecha: hoyDeNegocio(),
        receptorDocumento: cuitUnico(),
        lineas: [{ conceptoId: concepto, alicuota: "21", importe: "1000.00" }],
        total: "1210.00",
        cobro: { tipo: "A_CUENTA" } as never,
      }),
    ).comprobante.id;

  /** Un ticket de $1.000 a cuenta, cobrado en la caja. */
  const cobrado = async () => {
    await a.facturarAntesDeCobrar(true);
    const v = await a.venta();
    const c = await a.cobrarEnCaja(v);
    const [cobro] = await m.filas<{ id: string }>(
      "select movimiento_id as id from cobro where origen_id = $1",
      [c.cobranzaId],
    );
    return { v, c, cobroId: cobro?.id as string };
  };
  type Cobrado = Awaited<ReturnType<typeof cobrado>>;
  const devolver = async (t: Cobrado, monto: string) =>
    valorDe(
      await m.caja.devolverDinero(e.gerente, {
        claveDeIdempotencia: claveNueva(),
        cajaId: t.c.caja.cajaId,
        cobranzaId: t.c.cobranzaId,
        motivo: "Producto en mal estado",
        lineas: [{ medioDePagoId: t.c.efectivo, cuentaDeCobroId: null, importe: pesos(monto) }],
      }),
    );
  const vincular = (comprobanteId: string, cobroId: string, importe: string) =>
    casos.vincularCobrosAlComprobante(ctx(), {
      comprobanteId,
      cobros: [{ cobroId, importeCubierto: importe }],
    });
  /** Los cuatro números: deuda pendiente del ticket, saldo de la cuenta (negativo: a favor), cobrado neto y vinculado. */
  const numeros = async (t: Cobrado) => {
    const uno = async (sql: string, id: string) => (await m.filas<{ n: string }>(sql, [id]))[0]?.n;
    return {
      deuda: await a.pendienteDe(t.v.ticketId),
      cuenta: await a.saldoDe(t.v.clienteId),
      cobradoNeto: await uno(
        `select ((select importe from movimiento_caja where id = $1) - coalesce((select sum(d.importe) from movimiento_de_dinero d
           where d.devuelve_origen_id = (select origen_id from cobro where movimiento_id = $1)
             and not exists (select 1 from movimiento_caja x where x.anula_a = d.movimiento_id and x.clase = 'ANULACION')), 0))::numeric(18,2)::text as n`,
        t.cobroId,
      ),
      vinculado: await uno(
        "select coalesce(sum(importe_cubierto), 0)::numeric(18,2)::text as n from vinculo_de_cobro_de_venta_cargada where cobro_id = $1 and vigente",
        t.cobroId,
      ),
    };
  };
  const reaperturas = (t: Cobrado) => a.reaperturas(t.v.ticketId);

  it("con la factura anulada: la cuenta queda como la de un ticket sin nada anulado, y repetirlo no suma", async () => {
    const t = await cobrado();
    await a.facturarYAnular(t.v.ticketId);
    expect(await numeros(t)).toEqual({
      deuda: "0.00",
      cuenta: "-1000.00",
      cobradoNeto: "1000.00",
      vinculado: "0.00",
    });
    const f = await cargada();
    const dos = await Promise.all([
      vincular(f, t.cobroId, "1000.00"),
      vincular(f, t.cobroId, "1000.00"),
    ]);
    expect(dos.map((r) => r.ok)).toEqual([true, true]);
    valorDe(await vincular(f, t.cobroId, "1000.00"));
    expect(await numeros(t)).toEqual({
      deuda: "0.00",
      cuenta: "0.00",
      cobradoNeto: "1000.00",
      vinculado: "1000.00",
    });
    expect(await reaperturas(t)).toBe(1);
  });

  it("con $ 400 devueltos: los mismos números que un ticket cobrado sin nada anulado con la misma devolución", async () => {
    const sinAnular = await cobrado();
    await devolver(sinAnular, "400.00");
    valorDe(await vincular(await cargada(), sinAnular.cobroId, "600.00"));
    const referencia = await numeros(sinAnular);
    expect(referencia).toEqual({
      deuda: "0.00",
      cuenta: "0.00",
      cobradoNeto: "600.00",
      vinculado: "600.00",
    });

    const t = await cobrado();
    const nota = await a.nota(await a.autorizada(t.v.ticketId));
    await devolver(t, "400.00");
    await a.aplicar(nota);
    expect(await numeros(t)).toEqual({
      deuda: "0.00",
      cuenta: "-600.00",
      cobradoNeto: "600.00",
      vinculado: "0.00",
    });
    expect(await vincular(await cargada(), t.cobroId, "1000.00")).toEqual({
      ok: false,
      error: "COBRO_EXCEDIDO",
    });
    expect(await reaperturas(t)).toBe(0);
    valorDe(await vincular(await cargada(), t.cobroId, "600.00"));
    expect(await numeros(t)).toEqual(referencia);
  });

  it("devuelto todo: se rechaza y no cambia nada", async () => {
    const t = await cobrado();
    const nota = await a.nota(await a.autorizada(t.v.ticketId));
    await devolver(t, "1000.00");
    await a.aplicar(nota);
    const antes = await numeros(t);
    expect(await vincular(await cargada(), t.cobroId, "1000.00")).toEqual({
      ok: false,
      error: "COBRO_DEVUELTO",
    });
    expect(await numeros(t)).toEqual(antes);
  });

  it("dos personas con dos facturas a la vez: una gana, la otra recibe «ya vinculado» y hay una sola reapertura", async () => {
    for (let ronda = 0; ronda < 4; ronda++) {
      const t = await cobrado();
      await a.facturarYAnular(t.v.ticketId);
      const [uno, otro] = [await cargada(), await cargada()];
      const dos = await Promise.all([
        vincular(uno, t.cobroId, "1000.00"),
        vincular(otro, t.cobroId, "1000.00"),
      ]);
      expect(
        dos.filter((r) => r.ok),
        JSON.stringify(dos),
      ).toHaveLength(1);
      expect(dos.find((r) => !r.ok)).toEqual({ ok: false, error: "COBRO_YA_VINCULADO" });
      expect((await numeros(t)).cuenta).toBe("0.00");
      expect(await reaperturas(t)).toBe(1);
    }
  });

  it("si la nota llega a la cuenta después de vincular, no deja saldo a favor", async () => {
    const t = await cobrado();
    const nota = await a.nota(await a.autorizada(t.v.ticketId));
    valorDe(await vincular(await cargada(), t.cobroId, "1000.00"));
    const manejador = crearManejadorDeAplicarNotaDeCredito({
      transaccionesDeApp: () => m.entorno,
    } as unknown as Conexiones);
    expect(
      await manejador(
        { empresaId: e.empresa, datos: { comprobanteId: nota } } as never,
        fiscal.reloj.ahora(),
      ),
    ).toMatchObject({ tipo: "HECHO" });
    expect(await numeros(t)).toMatchObject({ deuda: "0.00", cuenta: "0.00" });
  });

  it("toma la ficha del cliente antes que el cargo: con la ficha ocupada, espera sin tener el cargo", async () => {
    const t = await cobrado();
    await a.facturarYAnular(t.v.ticketId);
    const f = await cargada();
    const cargo = await a.cargoDe(t.v.ticketId);
    const ocupante = new pg.Client({ connectionString: m.propia.base.dueno });
    await ocupante.connect();
    try {
      await ocupante.query("begin");
      await ocupante.query("select 1 from cuenta_del_cliente where parte_id = $1 for update", [
        t.v.clienteId,
      ]);
      let termino = false;
      const vinculo = vincular(f, t.cobroId, "1000.00").then((r) => {
        termino = true;
        return r;
      });
      await new Promise((resolver) => setTimeout(resolver, 1_500));
      expect(termino).toBe(false);
      await ocupante.query(
        "select 1 from saldo_de_asiento where asiento_id = $1 for update nowait",
        [cargo],
      );
      await ocupante.query("commit");
      expect((await vinculo).ok).toBe(true);
    } finally {
      await ocupante.end();
    }
  });

  it("un ticket sin factura anulada no cambia la cuenta", async () => {
    const t = await cobrado();
    const antes = await numeros(t);
    valorDe(await vincular(await cargada(), t.cobroId, "1000.00"));
    expect(await numeros(t)).toEqual({ ...antes, vinculado: "1000.00" });
    expect(await reaperturas(t)).toBe(0);
  });
});

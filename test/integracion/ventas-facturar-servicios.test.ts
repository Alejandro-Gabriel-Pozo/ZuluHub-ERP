import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { hoyEnArgentina } from "../../src/primitivas/tiempo/fecha-civil-hasta-hoy";
import { agotadaEnElResultado, repetirSiAgotada } from "./concurrencia-apoyo";
import { montarVentas, nuevoId, valorDe, type MundoDeVentas } from "./ventas-apoyo";
import {
  crearFiscalDePrueba,
  escenarioFacturable,
  nuevaClaveDeFactura as nuevaClave,
  receptorConsumidorFinal,
  type EscenarioDeFacturacionDeTickets,
} from "./ventas-facturar-apoyo";

/**
 * El concepto de la factura de un ticket según lo que vende (0426; WSFE concepto 1, 2 y 3), con los casos de uso, el facturador y la base
 * reales y el ARCA de pruebas: solo bienes = productos sin fechas; solo servicios = servicios; mezcla = productos y servicios; el servicio es
 * del día del ticket y el vencimiento de pago es el día en que se emite. Repetir (a la vez o al día siguiente) no duplica, y la nota de
 * crédito hereda el concepto.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("ventas: factura de un ticket con servicios", () => {
  let m: MundoDeVentas;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { facturacion: true, conexiones: 16 });
    fiscal = crearFiscalDePrueba(m);
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  async function preparar() {
    const e = await escenarioFacturable(m);
    const caja = await m.cajaAbierta(e);
    const servicio = await m.productoVendible(e.empresa, "500", { tipo: "SERVICIO" });
    fiscal.adelantar();
    return { e, caja, servicio };
  }

  async function ticketCobradoDe(
    e: EscenarioDeFacturacionDeTickets,
    cajaId: string,
    medio: string,
    productos: readonly string[],
  ) {
    const cuenta = nuevoId();
    valorDe(await m.casos.abrirCuenta(e.gerente, { cuentaId: cuenta, sucursalId: e.sucursal }));
    for (const productoId of productos) {
      valorDe(
        await m.casos.agregarLinea(e.gerente, {
          cuentaId: cuenta,
          lineaId: nuevoId(),
          productoId,
          opcionIds: [],
          cantidad: "1",
        }),
      );
    }
    const t = valorDe(
      await m.casos.cerrarCuenta(e.gerente, { cuentaId: cuenta, ejemplarId: nuevoId() }),
    );
    const total = productos.reduce((n, p) => n + (p === e.producto ? 1000 : 500), 0);
    valorDe(
      await m.casos.cobrar(e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: t.ticketId,
        ejemplarId: t.ejemplarId,
        cajaId,
        cobros: [
          {
            medioDePagoId: medio,
            cuentaDeCobroId: null,
            importe: { moneda: "ARS", monto: total.toFixed(2) },
          },
        ],
      }),
    );
    return t.ticketId;
  }
  type Preparado = Awaited<ReturnType<typeof preparar>>;
  const ticket = (p: Preparado, productos: readonly string[]) =>
    ticketCobradoDe(p.e, p.caja.cajaId, p.caja.medios["EFECTIVO"] as string, productos);

  const facturar = (p: Preparado, ticketId: string, clave = nuevaClave()) =>
    m.casos.emitirComprobanteDeTicket(
      { ...p.e.gerente, ahora: fiscal.reloj.ahora() },
      {
        ticketId,
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
        puntoDeVentaId: p.e.pv,
        clave,
      },
    );

  const comprobante = async (id: string) =>
    (
      await m.filas<Record<string, unknown>>(
        `select concepto, servicio_desde::text as desde, servicio_hasta::text as hasta, vencimiento_pago::text as vence
           from comprobante where id = $1`,
        [id],
      )
    )[0];
  const diaDelTicket = async (ticketId: string) =>
    (
      await m.filas<{ dia: string }>(
        "select fecha_negocio::text as dia from ticket where id = $1",
        [ticketId],
      )
    )[0]?.dia;
  const hoy = () => {
    const r = hoyEnArgentina(fiscal.reloj.ahora());
    if (!r.ok) throw new Error("sin fecha");
    return r.valor;
  };
  const comprobantesDe = (p: Preparado) =>
    m.contar("select count(*) as n from comprobante where empresa_id = $1", [p.e.empresa]);

  it("solo bienes: productos, sin fechas de servicio", async () => {
    const p = await preparar();
    const f = valorDe(await facturar(p, await ticket(p, [p.e.producto])));
    expect(await comprobante(f.comprobanteId)).toEqual({
      concepto: "PRODUCTOS",
      desde: null,
      hasta: null,
      vence: null,
    });
  });

  it("solo servicios: servicios, del día del ticket; la nota de crédito hereda el concepto", async () => {
    const p = await preparar();
    const t = await ticket(p, [p.servicio]);
    const f = valorDe(await facturar(p, t));
    const dia = await diaDelTicket(t);
    expect(await comprobante(f.comprobanteId)).toEqual({
      concepto: "SERVICIOS",
      desde: dia,
      hasta: dia,
      vence: hoy(),
    });
    await fiscal.autorizar(p.e, f.comprobanteId);
    const nota = await fiscal.notaDeCredito(p.e, f.comprobanteId, "500.00");
    expect(await comprobante(nota)).toMatchObject({
      concepto: "SERVICIOS",
      desde: dia,
      hasta: dia,
    });
  });

  it("un bien y un servicio: productos y servicios", async () => {
    const p = await preparar();
    const f = valorDe(await facturar(p, await ticket(p, [p.e.producto, p.servicio])));
    expect((await comprobante(f.comprobanteId))?.["concepto"]).toBe("PRODUCTOS_Y_SERVICIOS");
  });

  it("dos a la vez y repetir al día siguiente: un solo comprobante", async () => {
    const p = await preparar();
    const t = await ticket(p, [p.servicio]);
    const clave = nuevaClave();
    m.armarBarrera(2);
    const dos = await Promise.all([
      repetirSiAgotada(() => facturar(p, t, clave), { esAgotada: agotadaEnElResultado }),
      repetirSiAgotada(() => facturar(p, t), { esAgotada: agotadaEnElResultado }),
    ]).finally(() => m.soltarBarrera());
    expect(dos.some((r) => r.ok)).toBe(true);
    expect(await comprobantesDe(p)).toBe(1);

    fiscal.reloj.actual = new Date(fiscal.reloj.actual.getTime() + 26 * 60 * 60 * 1000);
    const ganadora = dos[0]?.ok === true ? clave : nuevaClave();
    const otraVez = await facturar(p, t, ganadora);
    if (dos[0]?.ok === true) expect(valorDe(otraVez).yaExistia).toBe(true);
    else expect(otraVez.ok).toBe(false);
    expect((await facturar(p, t)).ok).toBe(false);
    expect(await comprobantesDe(p)).toBe(1);
  });
});

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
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
 * Copia `veces` la venta facturada (ticket, ejemplar, documento y comprobante), con ids nuevos y fecha de negocio anterior. Por SQL directo y sin disparadores ni claves foráneas: sembrar 600 con el flujo real
 * costaba ~100 s. Son las filas que la lista y fiscal LEEN; lo demás (cuenta, renglones, cobro) no se copia.
 */
async function copiarLaVentaFacturada(m: MundoDeVentas, ticketId: string, veces: number) {
  const copia = (tabla: string, cambios: string, desde: string) =>
    `insert into ${tabla} select (jsonb_populate_record(o, jsonb_build_object(${cambios}))).* from ${tabla} o, copias c where ${desde}`;
  await m.dueno.query("begin");
  try {
    await m.dueno.query("set local session_replication_role = replica");
    await m.dueno.query(
      `create temporary table copias on commit drop as
         select g as n, gen_random_uuid() as ticket, gen_random_uuid() as ejemplar, gen_random_uuid() as comprobante
           from generate_series(1, ${String(veces)}) g`,
    );
    const original = `o.ticket_id = '${ticketId}'`;
    await m.dueno.query(
      copia(
        "ticket",
        "'id', c.ticket, 'cuenta_id', gen_random_uuid(), 'numero', o.numero + 1000 + c.n, 'fecha_negocio', o.fecha_negocio - 1",
        `o.id = '${ticketId}'`,
      ),
    );
    await m.dueno.query(
      copia("ticket_ejemplar", "'id', c.ejemplar, 'ticket_id', c.ticket", original),
    );
    await m.dueno.query(
      copia(
        "comprobante",
        "'id', c.comprobante, 'numero', o.numero + c.n, 'origen_id', gen_random_uuid(), 'clave_idempotencia', gen_random_uuid()",
        `o.id = (select comprobante_id from documento_de_ticket where ticket_id = '${ticketId}')`,
      ),
    );
    await m.dueno.query(
      copia(
        "documento_de_ticket",
        "'id', gen_random_uuid(), 'ticket_id', c.ticket, 'ejemplar_id', c.ejemplar, 'comprobante_id', c.comprobante, 'clave', gen_random_uuid()",
        original,
      ),
    );
    await m.dueno.query("commit");
  } catch (error) {
    await m.dueno.query("rollback");
    throw error;
  }
}

/**
 * «Pendientes de facturar» llena su página aunque haya cientos de ventas ya facturadas más viejas que la primera pendiente. Con la base, los casos de uso y fiscal reales.
 * Previene: una primera página vacía con «siguiente» (pantalla sin salida, DEC-PAN-138).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const FACTURADAS = 600;
const PENDIENTES = 3;

describe.skipIf(base === null)("ventas: la página de pendientes se llena", () => {
  let m: MundoDeVentas;
  let e: EscenarioDeFacturacionDeTickets;
  let fiscal: ReturnType<typeof crearFiscalDePrueba>;
  /** Las pendientes, en el orden en que se vendieron (después de todas las facturadas). */
  const pendientes: string[] = [];

  const ctx = () => ({ ...e.gerente, ahora: fiscal.reloj.ahora() });
  const listar = async (entrada: Record<string, unknown> = {}, persona = e.gerente) =>
    m.consultas.ticketsPendientesDeFacturar({ ...persona, ahora: fiscal.reloj.ahora() }, entrada);

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { facturacion: true, cuentaCorriente: true, conexiones: 8 });
    e = await escenarioFacturable(m);
    fiscal = crearFiscalDePrueba(m);
    fiscal.adelantar();
    const caja = await m.cajaAbierta(e);
    // Una sola venta facturada con el flujo real; las demás son copias de sus filas (lo que la lista mira), más viejas.
    const { ticketId } = await ticketCobrado(m, e, caja);
    valorDe(
      await m.casos.emitirComprobanteDeTicket(ctx(), {
        ticketId,
        receptor: receptorConsumidorFinal(),
        condicionDeVenta: ["CONTADO"],
        puntoDeVentaId: e.pv,
        clave: nuevaClaveDeFactura(),
      }),
    );
    await copiarLaVentaFacturada(m, ticketId, FACTURADAS - 1);
    for (let i = 0; i < PENDIENTES; i++) {
      pendientes.push((await ticketCobrado(m, e, caja)).ticketId);
    }
  });
  afterAll(async () => {
    if (base === null) return;
    await fiscal.cerrar();
    await m.cerrar();
  });

  it("la primera página trae las pendientes, sin «siguiente»", async () => {
    const pagina = valorDe(await listar());
    expect(pagina.tickets.map((t) => t.ticketId)).toEqual(pendientes);
    expect(pagina.siguiente).toBeNull();
  });

  it("de a una: cada página llena, y «siguiente» solo cuando de verdad hay más", async () => {
    let despuesDe: unknown;
    for (const [i, esperada] of pendientes.entries()) {
      const pagina = valorDe(await listar({ limite: 1, ...(despuesDe ? { despuesDe } : {}) }));
      expect(pagina.tickets.map((t) => t.ticketId)).toEqual([esperada]);
      expect(pagina.siguiente === null).toBe(i === pendientes.length - 1);
      despuesDe = pagina.siguiente;
    }
  });

  it("con el tamaño máximo de página (más de 100 comprobantes por mirar) no se cae", async () => {
    const pagina = valorDe(await listar({ limite: 100 }));
    expect(pagina.tickets.map((t) => t.ticketId)).toEqual(pendientes);
  });

  it("la sucursal, la empresa y el permiso se respetan como antes", async () => {
    expect(valorDe(await listar({ sucursalId: e.otraSucursal })).tickets).toEqual([]);
    const otra = await escenarioFacturable(m);
    expect(valorDe(await listar({}, otra.gerente)).tickets).toEqual([]);
    expect(await listar({ sucursalId: e.otraSucursal }, e.operador)).toEqual({
      ok: false,
      error: "SUCURSAL_FUERA_DE_ALCANCE",
    });
  });
});

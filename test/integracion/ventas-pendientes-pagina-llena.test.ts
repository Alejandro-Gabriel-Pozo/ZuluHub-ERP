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
    m.consultas.ticketsPendientesDeFacturar(
      { ...persona, ahora: fiscal.reloj.ahora() },
      entrada as never,
    );

  beforeAll(async () => {
    if (base === null) return;
    m = await montarVentas(base, { facturacion: true, cuentaCorriente: true, conexiones: 8 });
    e = await escenarioFacturable(m);
    fiscal = crearFiscalDePrueba(m);
    fiscal.adelantar();
    const caja = await m.cajaAbierta(e);
    for (let i = 0; i < FACTURADAS; i++) {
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
    }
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

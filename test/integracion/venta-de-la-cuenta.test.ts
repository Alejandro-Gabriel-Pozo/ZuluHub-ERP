import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { crearConsultasDeVentas } from "../../src/modulos/ventas/publico";
import { crearHabitacionDelTicket } from "../../src/composicion/cuenta-de-estadia-de-ventas";
import { crearMesaDelTicket } from "../../src/composicion/mesa-del-ticket";
import { montarSalon, type MundoDeSalon } from "./salon-apoyo";
import { nuevaClave, nuevoId, valorDe, type EscenarioDeVentas } from "./ventas-apoyo";

/**
 * La consulta que hace la pantalla de cobro al recargarse (DEC-VEN-165), contra la base real. Previene: que no encuentre un cobro registrado (y se vuelva a cobrar), que muestre una venta anulada, o la de otra
 * empresa o sucursal.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });
const monto = (v: string) => ({ moneda: "ARS", monto: v });

describe.skipIf(base === null)("la venta de una cuenta", () => {
  let m: MundoDeSalon;
  beforeAll(async () => {
    if (base === null) return;
    m = await montarSalon(base);
  });
  afterAll(async () => {
    await m.cerrar();
  });

  const preguntar = (e: EscenarioDeVentas, cuentaId: string, sucursal = e.sucursal) =>
    crearConsultasDeVentas({
      transacciones: m.entorno as never,
      reglas: m.reglas,
      habitacionDelTicket: crearHabitacionDelTicket(),
      mesaDelTicket: crearMesaDelTicket(),
    }).ventaDeLaCuenta(e.gerente, { cuentaId, sucursalDeTrabajo: sucursal });

  it("sin cobrar no hay venta; cobrada, sale con su ticket, sus cobros y la mesa; anulada, no hay; ni otra sucursal ni otra empresa la ven", async () => {
    const e = await m.escenario();
    const otra = await m.escenario();
    const caja = await m.cajaAbierta(e);
    const mesaId = nuevoId();
    valorDe(
      await m.salon.crearMesa(e.gerente, {
        mesaId,
        sucursalId: e.sucursal,
        numero: 1,
        forma: "CUADRADA",
        tamano: "CHICA",
        sillas: 4,
        columna: 1,
        fila: 1,
      }),
    );
    const cuentaId = valorDe(
      await m.salon.tomarPedido(e.gerente, { comensales: 2, cuentaId: nuevoId(), mesaId }),
    ).cuentaId;
    valorDe(
      await m.salon.agregarAlPedido(e.gerente, {
        cuentaId,
        lineaId: nuevoId(),
        productoId: e.producto,
        opcionIds: [],
        cantidad: "1",
      }),
    );
    valorDe(
      await m.salon.enviarACocina(e.gerente, {
        envioId: randomUUID(),
        cuentaId,
        claveIdempotencia: nuevaClave(),
      }),
    );
    expect(valorDe(await preguntar(e, cuentaId))).toBeNull();

    const ejemplarId = nuevoId();
    const venta = valorDe(
      await m.salon.cobrarMesa(e.gerente, {
        sucursalDeTrabajo: e.sucursal,
        claveIdempotencia: nuevaClave(),
        cuentaId,
        ejemplarId,
        totalEsperado: monto("1000.00"),
        cobro: {
          cajaId: caja.cajaId,
          cobros: [
            {
              medioDePagoId: caja.medios["EFECTIVO"] as string,
              cuentaDeCobroId: null,
              importe: monto("1000.00"),
            },
          ],
        },
      }),
    );
    expect(valorDe(await preguntar(e, cuentaId))).toEqual({
      ticketId: venta.ticketId,
      ejemplarId,
      numero: venta.numero,
      estado: "COBRADO",
      total: monto("1000.00"),
      cobros: [
        expect.objectContaining({
          medioDePagoId: caja.medios["EFECTIVO"],
          importe: monto("1000.00"),
        }),
      ],
      aCuenta: false,
      habitacion: null,
      mesa: { forma: "ENTERA", conPlatoCompartido: false },
    });
    expect(valorDe(await preguntar(e, cuentaId, e.otraSucursal))).toBeNull();
    expect(valorDe(await preguntar(otra, cuentaId))).toBeNull();

    valorDe(
      await m.casos.anularTicket(e.gerente, {
        claveIdempotencia: nuevaClave(),
        ticketId: venta.ticketId,
        ejemplarBaseId: ejemplarId,
        ejemplarNuevoId: nuevoId(),
        motivo: "error",
        cajaId: caja.cajaId,
        sucursalDeTrabajo: e.sucursal,
      }),
    );
    expect(valorDe(await preguntar(e, cuentaId))).toBeNull();
  });
});

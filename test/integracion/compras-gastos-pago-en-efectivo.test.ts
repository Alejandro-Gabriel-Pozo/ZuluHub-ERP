import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import {
  montarCompras,
  type EscenarioDeCompras,
  type MontajeDeCompras,
} from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * Compras GS-3 (verificación 1 del brief): pagar un GASTO en efectivo. Un gasto no tiene una sucursal única: la plata sale de una caja de una sucursal DENTRO DEL ALCANCE de quien paga, no necesariamente la imputada.
 * Con la base real, los casos de uso reales y la caja real: sale de la caja elegida con un egreso y el pago; una caja fuera del alcance de quien paga se rechaza sin escribir nada (ni pago ni egreso); un gasto fuera
 * del alcance (repartido con una sucursal que quien paga no alcanza) sigue cerrado; y la mercadería sin recepción no cambió (ver `compras-pagos-caja.test.ts`).
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: pagar un gasto en efectivo", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  type Base = Readonly<{ e: EscenarioDeCompras; proveedor: string; rubro: string; cuit: string }>;

  const armar = async (): Promise<Base> => {
    const e: EscenarioDeCompras = await c.escenario();
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const rubro = valorDe(
      await c.casos.crearRubroDeGasto(e.gerente, { id: randomUUID(), nombre: "Electricidad" }),
    ).rubro.id;
    return { e, proveedor, rubro, cuit: cuitUnico() };
  };
  const gasto = async (m: Base, imputaciones: unknown) =>
    valorDe(
      await c.casos.registrarGasto(m.e.gerente, {
        clave: nuevoId(),
        proveedorId: m.proveedor,
        gasto: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-10",
          renglones: [{ rubroId: m.rubro, neto: "1000", alicuota: "21" }],
          percepciones: null,
          totalSegunFactura: "1210.00",
          cuitDelProveedor: m.cuit,
          imputaciones,
        },
      }),
    ).comprobanteId;
  const pedido = (comprobanteId: string, cajaId: string) => ({
    clave: nuevoId(),
    comprobanteId,
    fechaDePago: "2026-10-11",
    medio: "EFECTIVO",
    salidaDeCaja: { cajaId, motivo: "Pago del gasto en efectivo" },
  });
  const pagos = (id: string) =>
    c.contar("select count(*) as n from pago_de_comprobante where comprobante_id = $1", [id]);
  const egresos = (sesionId: string) =>
    c.contar(
      "select count(*) as n from movimiento_caja where sesion_id = $1 and clase = 'EGRESO_MANUAL'",
      [sesionId],
    );

  it("el gerente con alcance sobre todas paga un gasto repartido con efectivo de la caja de CUALQUIER sucursal (también la que no figura en el reparto): sale un egreso y queda el pago", async () => {
    const m = await armar();
    const id = await gasto(m, [{ sucursalId: m.e.sucursal, porcentaje: "100" }]);
    const caja = await c.cajaAbierta({ ...m.e, sucursal: m.e.otraSucursal }, "10000.00");
    expect(valorDe(await c.casos.declararPago(m.e.gerente, pedido(id, caja.cajaId)))).toMatchObject(
      { yaExistia: false },
    );
    expect([await pagos(id), await egresos(caja.sesionId)]).toEqual([1, 1]);
    // Repetirlo (misma clave) no saca la plata dos veces.
    const clave = nuevoId();
    const otro = await gasto(m, [{ sucursalId: m.e.sucursal, porcentaje: "100" }]);
    const p = { ...pedido(otro, caja.cajaId), clave };
    valorDe(await c.casos.declararPago(m.e.gerente, p));
    expect(valorDe(await c.casos.declararPago(m.e.gerente, p))).toMatchObject({ yaExistia: true });
    expect(await egresos(caja.sesionId)).toBe(2);
  });

  it("con alcance de UNA sucursal: paga el gasto que cae todo en ella con la caja de ella; la caja de una sucursal fuera de su alcance se rechaza sin escribir nada; el gasto repartido con otra sigue cerrado", async () => {
    const m = await armar();
    const propio = await gasto(m, [{ sucursalId: m.e.sucursal, porcentaje: "100" }]);
    const repartido = await gasto(m, [
      { sucursalId: m.e.sucursal, porcentaje: "60" },
      { sucursalId: m.e.otraSucursal, porcentaje: "40" },
    ]);
    const cajaPropia = await c.cajaAbierta(m.e, "10000.00");
    const cajaAjena = await c.cajaAbierta({ ...m.e, sucursal: m.e.otraSucursal }, "10000.00");
    const persona = m.e.administrador.personaId as string;
    c.alcances.set(persona, [m.e.sucursal]);
    try {
      // La caja de otra sucursal (fuera del alcance de quien paga): no se escribe ni el pago ni el egreso.
      expect(
        await c.casos.declararPago(m.e.administrador, pedido(propio, cajaAjena.cajaId)),
      ).toMatchObject({ ok: false, error: "CAJA_DE_OTRA_SUCURSAL" });
      expect([await pagos(propio), await egresos(cajaAjena.sesionId)]).toEqual([0, 0]);
      // Un gasto repartido con una sucursal fuera de su alcance, tampoco.
      expect(
        await c.casos.declararPago(m.e.administrador, pedido(repartido, cajaPropia.cajaId)),
      ).toEqual({ ok: false, error: "SUCURSAL_FUERA_DE_ALCANCE" });
      expect(await pagos(repartido)).toBe(0);
      // Una caja que no existe.
      expect(
        await c.casos.declararPago(m.e.administrador, pedido(propio, randomUUID())),
      ).toMatchObject({ ok: false, error: "CAJA_NO_ENCONTRADA" });
      expect(await pagos(propio)).toBe(0);
      // El gasto propio con la caja propia, sí.
      valorDe(await c.casos.declararPago(m.e.administrador, pedido(propio, cajaPropia.cajaId)));
    } finally {
      c.alcances.delete(persona);
    }
    expect([await pagos(propio), await egresos(cajaPropia.sesionId)]).toEqual([1, 1]);
  });

  it("anular el pago de un gasto devuelve la plata a la caja con un registro nuevo", async () => {
    const m = await armar();
    const id = await gasto(m, [{ sucursalId: m.e.sucursal, porcentaje: "100" }]);
    const caja = await c.cajaAbierta(m.e, "10000.00");
    const pago = valorDe(await c.casos.declararPago(m.e.gerente, pedido(id, caja.cajaId)));
    valorDe(await c.casos.anularPago(m.e.gerente, { pagoId: pago.pagoId, motivo: "Se pagó mal" }));
    expect(await egresos(caja.sesionId)).toBe(1);
    const neto = await c.filas<{ t: string }>(
      "select coalesce(sum(importe), 0)::text as t from movimiento_caja where sesion_id = $1",
      [caja.sesionId],
    );
    expect(neto[0]?.t).toBe("10000.00");
  });
});

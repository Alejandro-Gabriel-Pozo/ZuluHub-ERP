import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * El historial de una factura «de la empresa» (recepción separada, sin sucursal) para el empleado (tramo 3b): la ve quien ya la ve en su pantalla (el que la cargó), con el historial en solo lectura y sin personas; quien no la ve (otra empresa) recibe el mismo
 * error que una factura que no existe. Antes el historial usaba la regla de «factura de una compra» y a una factura sin sucursal la dejaba fuera de alcance para todo empleado.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 300_000 });

describe.skipIf(base === null)("compras: historial de una factura de la empresa", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
    c.encenderPerilla("recepcion_separada");
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const armar = async () => {
    const e = await c.escenario();
    valorDe(
      await c.casos.configurarCompras(e.gerente, {
        nivel: "RECEPCION_SEPARADA",
        versionEsperada: 1,
      }),
    );
    const harina = await c.articulo(e, { unidadBase: "GRAMO", dimension: "MASA" });
    const proveedor = await c.proveedor(e.operador, { condicionIva: "RESPONSABLE_INSCRIPTO" });
    valorDe(await c.casos.agregarPuntoDeVenta(e.gerente, { parteId: proveedor, numero: 5 }));
    const cargada = valorDe(
      await c.casos.registrarFactura(e.operador, {
        clave: nuevoId(),
        proveedorId: proveedor,
        factura: {
          tipo: "FACTURA_A",
          puntoDeVenta: 5,
          numero: numeroUnico(),
          fecha: "2026-10-10",
          lineas: [
            {
              productoId: harina.producto,
              cantidadFacturada: "1000",
              precioNeto: "1",
              alicuota: "21",
            },
          ],
          totalSegunFactura: "1210.00",
          cuitDelProveedor: cuitUnico(),
        },
      }),
    );
    return { e, factura: cargada.comprobanteId };
  };

  it("el empleado que la cargó ve su historial (solo lectura); el gerente ve la vista completa; otra empresa, el mismo error que una que no existe", async () => {
    const { e, factura } = await armar();
    const delEmpleado = await c.consultas.rastroDeLaFactura(e.operador, { comprobanteId: factura });
    expect(delEmpleado).toMatchObject({ ok: true, valor: { vista: "DEL_EMPLEADO" } });
    // «Cargada por»: lo único que tiene; el empleado la ve con la persona que la cargó (DEC-COM-202).
    const hechos = (delEmpleado as { valor: { hechos: readonly Record<string, unknown>[] } }).valor
      .hechos;
    expect(hechos.map((h) => Object.keys(h).sort())).toEqual([["cuando", "persona", "tipo"]]);
    expect(hechos[0]).toMatchObject({ tipo: "FACTURA_CARGADA", persona: e.personaDelOperador });
    const delGerente = await c.consultas.rastroDeLaFactura(e.gerente, { comprobanteId: factura });
    expect(delGerente).toMatchObject({ ok: true, valor: { vista: "COMPLETA" } });
    const otra = await armar();
    const ajena = await c.consultas.rastroDeLaFactura(otra.e.operador, { comprobanteId: factura });
    const inexistente = await c.consultas.rastroDeLaFactura(otra.e.operador, {
      comprobanteId: nuevoId(),
    });
    expect(ajena.ok).toBe(false);
    expect(ajena).toEqual(inexistente);
  });
});

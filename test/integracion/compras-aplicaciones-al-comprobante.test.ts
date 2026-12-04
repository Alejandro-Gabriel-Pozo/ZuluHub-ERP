import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { nuevoId, valorDe } from "./clientes-apoyo";
import { montarCompras, type MontajeDeCompras } from "./compras-casos-apoyo";
import {
  armarMundo,
  gastoDe,
  pagoACuenta,
  retencion,
  type MundoDePagos,
} from "./compras-pago-a-cuenta-apoyo";

/**
 * Compras CP-2c-2: lo que se aplicó de saldos a favor contra UN comprobante (`aplicacionesAlComprobante`), con la base real y el libro real. La cuenta es la misma que usa «Deshacer aplicación» (lo aplicado, no lo que el pago
 * imputó al pagarse): aplicar suma, deshacer parcial resta, deshacer todo vacía; un pago que imputó al pagarse no cuenta como aplicado; el aplicado se ve por pago con centavos exactos; el operador no lee, otra empresa no ve
 * nada y un comprobante que no existe se rechaza sin distinguirlo de «no es tuyo»; la lectura no escribe.
 */
const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 600_000 });

describe.skipIf(base === null)("compras: lo aplicado a un comprobante", () => {
  let c: MontajeDeCompras;
  beforeAll(async () => {
    if (base === null) return;
    c = await montarCompras(base);
  });
  afterAll(async () => {
    if (base !== null) await c.cerrar();
  });

  const anticipo = async (
    m: MundoDePagos,
    importe = "1000.00",
    extra: Record<string, unknown> = {},
  ) => {
    const { imputaciones: _i, ...pedido } = pagoACuenta(m, {
      medios: [{ medio: "TRANSFERENCIA", importe }],
      ...extra,
    });
    void _i;
    return valorDe(await c.casos.registrarAnticipoAProveedor(m.e.gerente, pedido as never)).pagoId;
  };
  const aplicar = (m: MundoDePagos, pagoId: string, comprobanteId: string, importe: string) =>
    c.casos.aplicarAnticipoAFactura(m.e.gerente, {
      clave: nuevoId(),
      pagoId,
      comprobanteId,
      importe,
    });
  const deshacer = (m: MundoDePagos, pagoId: string, comprobanteId: string, importe?: string) =>
    c.casos.deshacerAplicacionDeAnticipo(m.e.gerente, {
      clave: nuevoId(),
      pagoId,
      comprobanteId,
      ...(importe === undefined ? {} : { importe }),
      motivo: "Se aplicó a la factura equivocada",
    });
  const leer = async (m: MundoDePagos, comprobanteId: string, quien = m.e.gerente) =>
    c.consultas.aplicacionesAlComprobante(quien, { comprobanteId });
  const aplicado = async (m: MundoDePagos, comprobanteId: string) =>
    valorDe(await leer(m, comprobanteId)).aplicaciones.map((a) => [a.pagoId, a.tipo, a.aplicado]);

  it("aplicar suma, deshacer parcial resta, deshacer todo vacía; todo al centavo y por pago", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m, "1000.00");
    const b = await anticipo(m, "300.10");
    expect(await aplicado(m, f)).toEqual([]);
    expect(valorDe(await leer(m, f))).toMatchObject({
      proveedorId: m.proveedor,
      pendiente: "1210.00",
    });
    valorDe(await aplicar(m, a, f, "400.00"));
    expect(valorDe(await leer(m, f)).pendiente).toBe("810.00");
    valorDe(await aplicar(m, b, f, "100.05"));
    const dos = await aplicado(m, f);
    expect(dos).toHaveLength(2);
    expect(dos).toEqual(
      expect.arrayContaining([
        [a, "ANTICIPO", "400.00"],
        [b, "ANTICIPO", "100.05"],
      ]),
    );
    valorDe(await deshacer(m, a, f, "150.00"));
    expect(await aplicado(m, f)).toEqual(
      expect.arrayContaining([
        [a, "ANTICIPO", "250.00"],
        [b, "ANTICIPO", "100.05"],
      ]),
    );
    valorDe(await deshacer(m, a, f));
    valorDe(await deshacer(m, b, f));
    expect(await aplicado(m, f)).toEqual([]);
  });

  it("lo que un pago imputó AL PAGAR no cuenta como aplicado", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    valorDe(
      await c.casos.declararPagoACuenta(
        m.e.gerente,
        pagoACuenta(m, {
          medios: [{ medio: "TRANSFERENCIA", importe: "500.00" }],
          imputaciones: [{ comprobanteId: f, importe: "500.00" }],
          retenciones: [retencion({ importe: "50.00" })],
        }) as never,
      ),
    );
    expect(await aplicado(m, f)).toEqual([]);
  });

  it("lo aplicado de un pago que se anuló no se ve (solo pagos vigentes)", async () => {
    const m = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    valorDe(await aplicar(m, a, f, "100.00"));
    valorDe(await deshacer(m, a, f));
    valorDe(
      await c.casos.anularPagoACuenta(m.e.gerente, {
        clave: nuevoId(),
        pagoId: a,
        motivo: "Error",
      }),
    );
    expect(await aplicado(m, f)).toEqual([]);
  });

  it("el operador no puede leer; otra empresa y un comprobante inexistente se rechazan igual, sin escribir nada", async () => {
    const m = await armarMundo(c);
    const ajena = await armarMundo(c);
    const f = await gastoDe(c, m, "1000.00", "1210.00");
    const a = await anticipo(m);
    valorDe(await aplicar(m, a, f, "100.00"));
    const antes = (await c.auditoria(m.e.empresa, "ANTICIPO_APLICADO_A_FACTURA")).length;
    expect(await leer(m, f, m.e.operador)).toMatchObject({ ok: false });
    expect(await leer(m, f, ajena.e.gerente)).toMatchObject({ ok: false });
    expect(await leer(m, nuevoId())).toMatchObject({ ok: false });
    expect(await leer(m, "no-es-un-id")).toMatchObject({ ok: false });
    expect((await c.auditoria(m.e.empresa, "ANTICIPO_APLICADO_A_FACTURA")).length).toBe(antes);
  });
});

import { describe, expect, it } from "vitest";
import { importeDeOtrosPagos, vistasValidas } from "./otro-pago-mientras-miraba";

/** El aviso de «otro pago mientras mirabas la pantalla» (DEC-COM-263): cuánto entró de más y qué lista se acepta. */
const FACTURA = "f1f1f1f1-1111-4222-8333-444444444444";
const OTRA = "f2f2f2f2-1111-4222-8333-444444444444";
const PAGO_VIEJO = "a1a1a1a1-1111-4222-8333-444444444444";
const PAGO_NUEVO = "a2a2a2a2-1111-4222-8333-444444444444";
const vista = { comprobanteId: FACTURA, pendiente: "500.00", pagos: [PAGO_VIEJO] };

describe("vistasValidas", () => {
  it("acepta lo que muestra la pantalla y rechaza una factura repetida o un pendiente que no es un importe", () => {
    expect(vistasValidas([vista, { ...vista, comprobanteId: OTRA, pagos: [] }])).toBe(true);
    expect(vistasValidas([vista, vista])).toBe(false);
    expect(vistasValidas([{ ...vista, pendiente: "mucho" }])).toBe(false);
  });
});

describe("importeDeOtrosPagos", () => {
  const libroCon = (pendiente: string | null, pagos: readonly string[]) =>
    ({
      cargosAbiertosDelProveedor: () =>
        Promise.resolve({
          ok: true,
          valor: pendiente === null ? [] : [{ comprobanteId: FACTURA, pendiente }],
        }),
      pagosACuentaImputadosAlComprobante: () => Promise.resolve({ ok: true, valor: pagos }),
    }) as unknown as Parameters<typeof importeDeOtrosPagos>[2];
  const importe = async (
    pendiente: string | null,
    pagos: readonly string[],
    declarado: object | null = null,
  ) => {
    const tx = { pagosDeProveedor: { vigenteDe: () => Promise.resolve(declarado) } };
    const r = await importeDeOtrosPagos(
      tx as unknown as Parameters<typeof importeDeOtrosPagos>[0],
      {} as never,
      libroCon(pendiente, pagos),
      "proveedor",
      [vista],
    );
    return r.ok ? r.valor : "error";
  };

  it("sin pagos nuevos no avisa, aunque el pendiente haya cambiado", async () => {
    expect(await importe("500.00", [PAGO_VIEJO])).toBeNull();
    expect(await importe("400.00", [PAGO_VIEJO])).toBeNull();
  });

  it("con un pago nuevo devuelve cuánto bajó el pendiente, al centavo", async () => {
    expect(await importe("199.99", [PAGO_VIEJO, PAGO_NUEVO])).toBe("300.01");
  });

  it("un «Declarar pago» de otra persona también avisa, sin pagos a cuenta nuevos", async () => {
    expect(await importe(null, [PAGO_VIEJO], { id: PAGO_NUEVO })).toBe("500.00");
  });

  it("si la factura ya no está abierta, es todo lo que se debía", async () => {
    expect(await importe(null, [PAGO_VIEJO, PAGO_NUEVO])).toBe("500.00");
  });
});

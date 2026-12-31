import { describe, expect, it, vi } from "vitest";
import { ACCIONES_DE_LA_FICHA_DE_COMPRA } from "../../src/modulos/compras/publico";

vi.mock("server-only", () => ({}));
const { avisoDelPermisoQueFalta } =
  await import("../../apps/web/servidor/aviso-del-permiso-que-falta");

describe("el aviso del permiso que falta para llevar a deshacer (DEC-COM-283)", () => {
  const para = ["recepciones.ver", "comprobantes_de_proveedor.anular_pago"] as const;

  it("con las dos, no hay aviso (sale el enlace)", () => {
    expect(avisoDelPermisoQueFalta([...para], para)).toBeNull();
  });

  it("nombra el que de verdad falta: el de ver la pantalla o el de anular", () => {
    const sinVer = avisoDelPermisoQueFalta([para[1]], para);
    const sinAnular = avisoDelPermisoQueFalta([para[0]], para);
    expect(sinVer).toContain("Pedíselo");
    expect(sinAnular).toContain("Pedíselo");
    expect(sinVer).not.toBe(sinAnular);
  });

  it("para «Ver el pago» pide TODO lo que exige la ficha de la compra: sin ver facturas, lo nombra", () => {
    const destino = [
      ...ACCIONES_DE_LA_FICHA_DE_COMPRA,
      "comprobantes_de_proveedor.anular_pago",
    ] as const;
    expect(ACCIONES_DE_LA_FICHA_DE_COMPRA).toContain("comprobantes_de_proveedor.ver");
    for (const falta of destino) {
      const aviso = avisoDelPermisoQueFalta(
        destino.filter((a) => a !== falta),
        destino,
      );
      expect(aviso, falta).toContain("Pedíselo");
    }
  });
});

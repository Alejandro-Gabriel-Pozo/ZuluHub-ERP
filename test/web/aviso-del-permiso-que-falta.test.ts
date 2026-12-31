import { describe, expect, it, vi } from "vitest";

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
});

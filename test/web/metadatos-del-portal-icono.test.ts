import { describe, expect, it, vi } from "vitest";

/**
 * Ícono de la pestaña del portal: `metadatosDelPortal` es el único armado de los metadatos del portal (la raíz del host dedicado y `/portal/<código>`), así que probarlo cubre las dos direcciones.
 * Sale la ruta propia del logo del portal, sin host; sin logo no hay `icons`; el host de otra empresa nunca aparece.
 */
vi.mock("server-only", () => ({}));
vi.mock("../../apps/web/servidor/composicion", () => ({ web: {} }));
vi.mock("../../apps/web/servidor/pedido", () => ({ puertaEsIndexable: () => false }));

import { metadatosDelPortal } from "../../apps/web/servidor/portal-publico";
import type { PuertaResuelta } from "../../src/capacidades/experiencia/puerta";

const puertaDe = (host: string): PuertaResuelta => ({
  host,
  superficie: "CARTA",
  marcaId: "m1",
  duenio: { tipo: "EMPRESA", empresaId: "e1" },
  marca: { nombre: "Marca", tema: {}, hostDeApp: null },
});

const portalCon = (logo: string | null) =>
  ({
    tituloDePagina: "Cartas de Marca",
    vista: { lineaSuperior: "Línea", tarjetas: [], zonas: [], logo },
  }) as unknown as Parameters<typeof metadatosDelPortal>[1];

describe("metadatos del portal: ícono", () => {
  const LOGO = "/portal/abc/logo/1700000001.webp";
  const ICONO = "/portal/abc/icono/1700000001.webp";

  it.each(["/", "/portal/abc"])("con logo: ícono propio, relativo al origen (ruta %s)", (ruta) => {
    const m = metadatosDelPortal(puertaDe("carta.cliente.test"), portalCon(LOGO), ruta);
    expect(m.icons).toEqual({
      icon: [{ url: ICONO, type: "image/webp" }],
    });
  });

  it("sin logo: no hay `icons`", () => {
    expect(
      "icons" in metadatosDelPortal(puertaDe("carta.cliente.test"), portalCon(null), "/"),
    ).toBe(false);
  });

  it("el ícono no lleva host: el de otra empresa no aparece", () => {
    const m = metadatosDelPortal(puertaDe("carta.otra.test"), portalCon(LOGO), "/");
    expect(m.icons).toEqual({ icon: [{ url: ICONO, type: "image/webp" }] });
  });
});

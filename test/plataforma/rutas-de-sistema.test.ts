import { describe, expect, it, vi } from "vitest";

/**
 * El cableado real de `apps/plataforma/app/api/seguridad/reporte-csp`: la lógica (`reportesCspDe`,
 * `atenderReporteDeCsp`) ya se prueba sin levantar nada en `src/composicion/rutas-de-sistema.test.ts`; acá solo
 * se verifica que la ruta de la consola llegue a esa misma función, con `console.warn` como registro.
 */
vi.mock("server-only", () => ({}));

import * as rutaDelReporteDeCsp from "../../apps/plataforma/app/api/seguridad/reporte-csp/route";

describe("app/api/seguridad/reporte-csp (consola)", () => {
  it("expone solo POST, en Node y sin generarse al compilar", () => {
    expect(Object.keys(rutaDelReporteDeCsp).sort()).toEqual(["POST", "dynamic", "runtime"]);
    expect(rutaDelReporteDeCsp.runtime).toBe("nodejs");
    expect(rutaDelReporteDeCsp.dynamic).toBe("force-dynamic");
  });

  it("un reporte válido: 204 y queda registrado en el servidor (nivel warning)", async () => {
    const avisos = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const pedido = new Request("https://consola.pedernal-erp.test/api/seguridad/reporte-csp", {
      method: "POST",
      headers: { "content-type": "application/csp-report" },
      body: JSON.stringify({
        "csp-report": { "document-uri": "https://consola.pedernal-erp.test/empresas" },
      }),
    });
    const r = await rutaDelReporteDeCsp.POST(pedido);
    expect(r.status).toBe(204);
    expect(await r.text()).toBe("");
    expect(avisos).toHaveBeenCalledTimes(1);
    expect(String(avisos.mock.calls[0]?.[0])).toContain(
      "https://consola.pedernal-erp.test/empresas",
    );
  });

  it("un cuerpo mal formado: 204 igual, sin registrar nada", async () => {
    const avisos = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const pedido = new Request("https://consola.pedernal-erp.test/api/seguridad/reporte-csp", {
      method: "POST",
      body: "esto no es json",
    });
    const r = await rutaDelReporteDeCsp.POST(pedido);
    expect(r.status).toBe(204);
    expect(avisos).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { descargarElArchivoDeReferencia } from "../../apps/web/pantallas/descarga-de-referencia-de-presupuesto";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";

/** La respuesta HTTP de la descarga de una orden de compra o expediente, con el servidor doblado: solo redirige a un enlace https, sin caché, y no filtra nada ante un error. */
const archivo = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve({ get: () => null }) }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (c: unknown) => unknown) => hacer({}),
}));
vi.mock("../../apps/web/servidor/referencia-de-presupuesto", () => ({
  archivoDeReferencia: (...a: unknown[]) => archivo(...a) as unknown,
}));

describe("descarga de una referencia de presupuesto", () => {
  beforeEach(() => archivo.mockReset());

  it("redirige al enlace del almacén con la clase pedida", async () => {
    archivo.mockResolvedValue({ ok: true, dato: { enlace: "https://almacen.test/x?firma=1" } });
    const r = await descargarElArchivoDeReferencia("id", "EXPEDIENTE");
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("https://almacen.test/x?firma=1");
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(archivo.mock.calls[0]?.slice(1)).toEqual(["id", "EXPEDIENTE"]);
  });

  it("no sigue un enlace que no sea https ni redirige ante un error", async () => {
    archivo.mockResolvedValueOnce({ ok: true, dato: { enlace: "javascript:alert(1)" } });
    expect((await descargarElArchivoDeReferencia("id", "EXPEDIENTE")).headers.get("Location")).toBe(
      null,
    );
    archivo.mockResolvedValueOnce({
      ok: false,
      error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
    });
    expect((await descargarElArchivoDeReferencia("id", "X")).status).not.toBe(302);
  });
});

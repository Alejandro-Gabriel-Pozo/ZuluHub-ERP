import { texto } from "../../src/capacidades/vocabulario/vocabulario";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { descargarElPdfDePresupuesto } from "../../apps/web/pantallas/descarga-del-pdf-de-presupuesto";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { leerLaPaginaDeRechazo } from "../utilidades/pagina-de-rechazo";

/** La respuesta HTTP de la descarga del PDF de un presupuesto, con el servidor doblado: redirige al firmado, baja el borrador y no filtra nada ante un error. */
const pdf = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve({ get: () => null }) }));
vi.mock("../../apps/web/servidor/con-la-empresa", () => ({
  conLaEmpresa: (hacer: (c: unknown) => unknown) => hacer({}),
}));
vi.mock("../../apps/web/servidor/pdf-de-presupuesto", () => ({
  pdfDelPresupuesto: (...a: unknown[]) => pdf(...a) as unknown,
}));

describe("descarga del PDF de un presupuesto", () => {
  beforeEach(() => pdf.mockReset());

  it("el firmado redirige al enlace del almacén, sin caché ni referente", async () => {
    pdf.mockResolvedValue({
      ok: true,
      dato: { tipo: "EMITIDO", numero: 3, enlace: "https://almacen.test/x?firma=1" },
    });
    const r = await descargarElPdfDePresupuesto("id");
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("https://almacen.test/x?firma=1");
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    expect(r.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("no sigue un enlace que no sea https", async () => {
    pdf.mockResolvedValue({
      ok: true,
      dato: { tipo: "EMITIDO", numero: 3, enlace: "javascript:alert(1)" },
    });
    const r = await descargarElPdfDePresupuesto("id");
    expect(r.status).not.toBe(302);
    expect(r.headers.get("Location")).toBeNull();
  });

  it("el borrador sale como archivo, con su número en el nombre", async () => {
    pdf.mockResolvedValue({
      ok: true,
      dato: { tipo: "BORRADOR", numero: 3, bytes: new TextEncoder().encode("%PDF-x") },
    });
    const r = await descargarElPdfDePresupuesto("id");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("application/pdf");
    expect(r.headers.get("Content-Disposition")).toBe(
      'attachment; filename="Presupuesto-3-borrador.pdf"',
    );
    expect(await r.text()).toBe("%PDF-x");
  });

  it("un error sale como texto, sin JSON ni código", async () => {
    pdf.mockResolvedValue({ ok: false, error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA") });
    const r = await descargarElPdfDePresupuesto("id");
    const pagina = await leerLaPaginaDeRechazo(r);
    // «id» no es un identificador: «Volver» va a la lista.
    expect(pagina).toMatchObject({
      titulo: texto({}, "presupuestos.menu.titulo"),
      volver: "/presupuestos",
      parrafos: [texto({}, errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA").clave)],
    });
    expect(pagina.html).not.toContain("CATALOGO_");
  });
});

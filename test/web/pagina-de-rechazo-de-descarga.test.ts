import { describe, expect, it, vi } from "vitest";
import { errorDeCodigo } from "../../src/capacidades/experiencia/respuesta";
import { leerLaPaginaDeRechazo } from "../utilidades/pagina-de-rechazo";

/**
 * La página con la que se rechaza una descarga: lo que se ve en el celular (idioma, vista, un solo título dentro de `main`), el estilo solo con el nonce del pedido (la política de contenido no
 * admite otro) y «Volver» a la ficha del registro, o a la lista si lo pedido no es un identificador.
 */
vi.mock("server-only", () => ({}));
const pedido = vi.hoisted((): { nonce: string | null } => ({ nonce: null }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve({ get: () => pedido.nonce }),
}));

const cargar = async () => ({
  ...(await import("../../apps/web/pantallas/respuesta-de-error-de-descarga")),
  ...(await import("../../apps/web/pantallas/origenes-de-descarga")),
});
const ID = "0b9f6a1e-2c3d-4e5f-8a7b-9c0d1e2f3a4b";

describe("la página de rechazo de una descarga", () => {
  it("con el nonce del pedido lleva su estilo; idioma, vista y un solo título igual al de la pestaña, dentro de main", async () => {
    const m = await cargar();
    pedido.nonce = "YWJjZGVmZ2hpamtsbW5vcA==";
    const { html, titulo } = await leerLaPaginaDeRechazo(
      await m.respuestaDeErrorDeDescarga(errorDeCodigo("SIN_PERMISO"), m.DESDE_COMPRAS),
    );
    expect(html).toContain('<html lang="es-AR">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain(`<style nonce="${pedido.nonce}">`);
    expect(html).toContain("min-height:3rem");
    // Siempre clara: declarar el modo oscuro a medias dejaba el enlace ilegible.
    expect(html).not.toContain("color-scheme");
    expect(html).toContain(`<title>${titulo}</title>`);
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toMatch(/<main>\n<h1>.*<\/main>/s);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("style=");
  });

  it("sin un nonce válido no escribe el estilo, ni lo que vino", async () => {
    const m = await cargar();
    pedido.nonce = '"><script>';
    const { html } = await leerLaPaginaDeRechazo(
      await m.respuestaDeErrorDeDescarga(errorDeCodigo("SIN_PERMISO"), m.DESDE_COMPRAS),
    );
    expect(html).not.toContain("<style");
    expect(html).not.toContain("<script");
  });

  it("la descarga de un registro vuelve a su ficha solo con un identificador", async () => {
    const m = await cargar();
    expect(m.desdeElPedidoDePago(ID).volver).toBe(`/compras/pedidos-de-pago/${ID}`);
    expect(m.desdeElPresupuesto(ID).volver).toBe(`/presupuestos/${ID}`);
    expect(m.desdeElComprobante(ID).volver).toBe(`/facturacion/comprobantes/${ID}`);
    for (const otro of ["", "123", "../x", `${ID}/..`, '"><script>', ID.toUpperCase()]) {
      expect(m.desdeElComprobante(otro).volver).toBe("/facturacion/comprobantes");
    }
  });
});

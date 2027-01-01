import { describe, expect, it } from "vitest";
import { destinoDeVolver, ESPERAN_EL_AVISO, patronDe, VUELVE_A } from "./volver";

/** Adónde vuelve cada ruta real: los datos salen de la dirección, lo fijo gana sobre lo que lleva datos y un dato con forma rara no arma la dirección. */
const sinConsulta = () => null;

describe("destinoDeVolver", () => {
  it("la reserva vuelve al Calendario, o a la factura desde la que se llegó; un dato raro no arma la dirección", () => {
    const con = (factura: string | null) => (nombre: string) =>
      nombre === "factura" ? factura : null;
    expect(destinoDeVolver("/reservas/reserva", con(null))).toBe("/reservas/calendario");
    expect(destinoDeVolver("/reservas/reserva", con("c-1"))).toBe("/facturacion/comprobantes/c-1");
    expect(destinoDeVolver("/reservas/reserva", con("../../x"))).toBe("/reservas/calendario");
    expect(destinoDeVolver("/caja/cuenta-corriente/p1", con("c-1"))).toBe(
      "/facturacion/comprobantes/c-1",
    );
    expect(destinoDeVolver("/caja/cuenta-corriente/p1", con(null))).toBe("/caja/cuenta-corriente");
    expect(destinoDeVolver("/caja/cuenta-corriente/p1", con("../../x"))).toBe(
      "/caja/cuenta-corriente",
    );
  });

  it.each([
    ["/catalogo/productos/abc-1/precios/medidas", "/catalogo/productos/abc-1/precios"],
    ["/catalogo/productos/abc-1/opciones/g2/consumo", "/catalogo/productos/abc-1/opciones/g2"],
    ["/catalogo/productos/nuevo", "/catalogo/productos"],
    ["/compras/nueva", "/compras"],
    ["/caja/cajas", "/cuenta"],
    ["/caja/cuenta-corriente/p1/compensar", "/caja/cuenta-corriente/p1"],
    ["/caja/cuenta-corriente/p1/saldo-a-favor", "/caja/cuenta-corriente/p1"],
    ["/caja/cuenta-corriente/p1/anular-cobranza/i2", "/caja/cuenta-corriente/p1"],
    ["/catalogo/familias/nueva", "/catalogo/familias"],
    ["/catalogo/familias/f1/nombre", "/catalogo/familias/f1"],
    ["/catalogo/secciones/s1", "/catalogo/secciones"],
    ["/catalogo/secciones/s1/nombre", "/catalogo/secciones/s1"],
    ["/catalogo/secciones/nueva", "/catalogo/secciones"],
    ["/ventas-cargadas/v1/anular", "/ventas-cargadas/v1"],
  ])("%s vuelve a %s", (ruta, destino) => {
    expect(destinoDeVolver(ruta, sinConsulta)).toBe(destino);
  });

  it.each([
    "/",
    "/catalogo/productos",
    "/stock/movimientos",
    "/compras/abc",
    "/compras/diferencias/d1",
    "/facturacion/comprobantes/emitir",
    "/facturacion/comprobantes/emitir/venta/t9",
    "/salon/cuenta/m1",
    "/no-existe",
  ])("%s no lleva la flecha de la pieza común", (ruta) => {
    expect(destinoDeVolver(ruta, sinConsulta)).toBeNull();
  });

  it("los comprobantes de un cliente vuelven a su ficha, con el id de la consulta", () => {
    const ruta = "/facturacion/comprobantes/por-cliente";
    expect(destinoDeVolver(ruta, (n) => (n === "cliente" ? "c7" : null))).toBe("/clientes/c7");
  });

  it.each([null, "", "../x", "//afuera.com", "a/b", "a".repeat(65)])(
    "con un cliente que no sirve (%s) vuelve a la lista y no arma otra dirección",
    (valor) => {
      expect(destinoDeVolver("/facturacion/comprobantes/por-cliente", () => valor)).toBe(
        "/clientes",
      );
    },
  );

  it("las que esperan el aviso de datos sin guardar son 8, están en la tabla y todavía no llevan flecha", () => {
    expect(ESPERAN_EL_AVISO).toHaveLength(8);
    for (const patron of ESPERAN_EL_AVISO) {
      expect(VUELVE_A[patron], patron).toBeDefined();
      expect(destinoDeVolver(patron.replaceAll("[id]", "x1"), sinConsulta), patron).toBeNull();
    }
  });

  it("el patrón fijo gana sobre el que lleva datos", () => {
    expect(patronDe("/compras/nueva", Object.keys(VUELVE_A).concat("/compras/[id]"))).toBe(
      "/compras/nueva",
    );
  });
});

import { describe, expect, it } from "vitest";
import { rutaTrasCambiarDeSucursal, rutasConocidas } from "./ruta-de-retorno";

const CONOCIDAS = rutasConocidas([
  "/caja",
  "/caja/cierre-del-dia",
  "/facturacion/comprobantes",
  "/salon",
  "/clientes?rol=cliente",
  "/clientes?rol=proveedor",
  "/",
  "/cuenta",
]);

describe("rutasConocidas", () => {
  it("saca la consulta, no repite y no incluye el Inicio como prefijo", () => {
    expect(CONOCIDAS).toEqual([
      "/caja",
      "/caja/cierre-del-dia",
      "/facturacion/comprobantes",
      "/salon",
      "/clientes",
      "/cuenta",
    ]);
  });
});

describe("rutaTrasCambiarDeSucursal", () => {
  it.each([
    ["/caja", "/caja"],
    ["/caja/", "/caja"],
    ["/caja/cierre-del-dia", "/caja/cierre-del-dia"],
    ["/cuenta", "/cuenta"],
    ["/", "/"],
  ])("una pantalla del menú vuelve a sí misma: %s", (pedida, esperada) => {
    expect(rutaTrasCambiarDeSucursal(pedida, CONOCIDAS)).toBe(esperada);
  });

  it.each([
    ["/facturacion/comprobantes/3f2c1c9e-0000-4000-8000-000000000001", "/facturacion/comprobantes"],
    ["/salon/cuenta/abc/cobrar", "/salon"],
    ["/caja/cierre-del-dia/otra", "/caja/cierre-del-dia"],
    ["/caja/sesion/12", "/caja"],
  ])(
    "el detalle de algo de la sucursal anterior vuelve a la lista del área: %s",
    (pedida, esperada) => {
      expect(rutaTrasCambiarDeSucursal(pedida, CONOCIDAS)).toBe(esperada);
    },
  );

  it("una pantalla que el menú no conoce, o la puerta de elegir sucursal, vuelve al Inicio", () => {
    expect(rutaTrasCambiarDeSucursal("/inventada", CONOCIDAS)).toBe("/");
    expect(rutaTrasCambiarDeSucursal("/sucursal", CONOCIDAS)).toBe("/");
    expect(rutaTrasCambiarDeSucursal("/sucursal/", CONOCIDAS)).toBe("/");
  });

  it.each([
    ["//sitio-ajeno.com/caja"],
    ["https://sitio-ajeno.com/caja"],
    ["/\\sitio-ajeno.com"],
    ["/caja?x=1"],
    ["/caja#a"],
    ["/caja/../cuenta"],
    ["/caja/./x"],
    ["/%2e%2e/cuenta"],
    ["caja"],
    [""],
    ["/caja\n/x"],
    ["/caja " + "a".repeat(400)],
    [null],
    [undefined],
    [42],
    [{ toString: () => "/caja" }],
  ])("lo que no es una ruta interna simple no se usa: %j", (pedida) => {
    expect(rutaTrasCambiarDeSucursal(pedida, CONOCIDAS)).toBe("/");
  });

  it("sin pantallas conocidas siempre es el Inicio", () => {
    expect(rutaTrasCambiarDeSucursal("/caja", [])).toBe("/");
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILAS_DE_COMPRAS } from "../../apps/web/ui/navegacion/menu-filas-compras";
import { textosDePedidos } from "../../apps/web/ui/plantillas/compras/pedidos-de-pago/textos-de-pedidos";
import {
  RUTA_DE_PEDIDOS_DE_PAGO,
  rutaDelPedidoDePago,
} from "../../apps/web/ui/plantillas/compras/rutas-de-compras";
import { CATALOGO_DE_MODULOS } from "../../src/capacidades/modulos/catalogo";
import { FICHA_DE_PEDIDOS_DE_PAGO } from "../../src/capacidades/pantallas/ficha-de-pedidos-de-pago";
import { CATALOGO_DE_TEXTOS } from "../../src/capacidades/vocabulario/catalogo";

/** La ficha de «Pedidos de pago» no se desfasa: archivos, textos, permisos, rutas y fila del menú. Previene: un texto que nadie aprobó o una ruta que se mueve sin que la ficha lo note. */
describe("ficha de «Pedidos de pago»", () => {
  it("sus archivos existen y sus textos están en el catálogo", () => {
    for (const archivo of FICHA_DE_PEDIDOS_DE_PAGO.archivos) {
      expect(() => readFileSync(archivo)).not.toThrow();
    }
    for (const clave of Object.keys(FICHA_DE_PEDIDOS_DE_PAGO.textos)) {
      expect(Object.keys(CATALOGO_DE_TEXTOS)).toContain(clave);
    }
    for (const valor of Object.values(textosDePedidos())) expect(valor).not.toBe("");
  });

  it("rutas, acciones y fila del menú existen y coinciden", () => {
    expect(FICHA_DE_PEDIDOS_DE_PAGO.rutas).toEqual([
      RUTA_DE_PEDIDOS_DE_PAGO,
      rutaDelPedidoDePago("[id]").replace("%5Bid%5D", "[id]"),
    ]);
    const acciones = Object.keys(CATALOGO_DE_MODULOS.compras.acciones);
    expect(acciones).toContain(FICHA_DE_PEDIDOS_DE_PAGO.acceso);
    for (const b of FICHA_DE_PEDIDOS_DE_PAGO.botones) {
      if ("envia" in b.hace) expect(acciones).toContain(b.hace.envia);
    }
    expect(FILAS_DE_COMPRAS.find((f) => f.clave === "pedidos-de-pago")).toMatchObject({
      href: RUTA_DE_PEDIDOS_DE_PAGO,
      accion: FICHA_DE_PEDIDOS_DE_PAGO.acceso,
      etiqueta: FICHA_DE_PEDIDOS_DE_PAGO.titulo,
      perilla: null,
    });
  });
});

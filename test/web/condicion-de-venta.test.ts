import { describe, expect, it } from "vitest";
import {
  CLAVE_DE_CONDICION_DE_VENTA,
  condicionDeVentaDelPedido,
  condicionDeVentaVisible,
  vistaDeCondicionDeVenta,
} from "../../apps/web/ui/plantillas/facturacion/condicion-de-venta";
import { filaDeCondicionDeVenta } from "../../apps/web/ui/plantillas/facturacion/impresion/fila-de-condicion-de-venta";
import { CONDICIONES_DE_VENTA } from "../../src/primitivas/comprobante-fiscal/condicion-de-venta";

/**
 * La condición de venta en la web (DEC-FIS-045): las casillas son las de la primitiva (la misma lista que valida el servidor), con los textos de
 * RCEL tal cual; el pedido va en el orden de la lista; la hoja no dibuja nada si no hay condición. Previene: una opción que el servidor
 * rechaza, un texto distinto del de RCEL o una condición inventada en la reimpresión.
 */
describe("condición de venta en la web", () => {
  it("las casillas son las de la lista de RCEL, en su orden y con sus textos tal cual", () => {
    const vista = vistaDeCondicionDeVenta({});
    expect(vista.nombre).toBe("Condiciones de venta");
    expect(vista.opciones.map((o) => o.id)).toEqual([...CONDICIONES_DE_VENTA]);
    expect(vista.opciones.map((o) => o.etiqueta)).toEqual([
      "Contado",
      "Tarjeta de Débito",
      "Tarjeta de Crédito",
      "Cuenta Corriente",
      "Cheque",
      "Transferencia Bancaria",
      "Otra",
      "Otros medios de pago electrónico",
    ]);
    expect(Object.keys(CLAVE_DE_CONDICION_DE_VENTA)).toEqual([...CONDICIONES_DE_VENTA]);
  });

  it("el pedido va en el orden de la lista, sin repetidos ni códigos ajenos", () => {
    expect(condicionDeVentaDelPedido(["OTRA", "CONTADO", "OTRA", "EFECTIVO"])).toEqual([
      "CONTADO",
      "OTRA",
    ]);
    expect(condicionDeVentaDelPedido([])).toEqual([]);
  });

  it("lo elegido se muestra separado por coma; un código desconocido sale tal cual (no se oculta ni se inventa)", () => {
    expect(condicionDeVentaVisible({}, ["CONTADO", "CUENTA_CORRIENTE"])).toBe(
      "Contado, Cuenta Corriente",
    );
    expect(condicionDeVentaVisible({}, ["RARO"])).toBe("RARO");
    // En el orden de RCEL, no en el que se tildó: «Revisar» muestra lo que queda en el papel.
    expect(condicionDeVentaVisible({}, ["TARJETA_DEBITO", "CONTADO"])).toBe(
      "Contado, Tarjeta de Débito",
    );
  });

  it("la fila de la hoja: ninguna sin condición; una con el rótulo y lo elegido", () => {
    expect(filaDeCondicionDeVenta({}, undefined)).toEqual([]);
    expect(filaDeCondicionDeVenta({}, [])).toEqual([]);
    expect(filaDeCondicionDeVenta({}, ["CHEQUE"])).toEqual([
      { rotulo: "Condiciones de venta", valor: "Cheque" },
    ]);
  });
});

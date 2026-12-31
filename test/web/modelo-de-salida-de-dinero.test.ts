import { describe, expect, it } from "vitest";
import {
  RUTA_DE_SALIDA_DE_DINERO,
  SALIDA_VACIA,
  TEXTO_DE_CATEGORIA_DE_SALIDA,
  armarElPedidoDeAnulacionDeSalida,
  armarElPedidoDeSalida,
  opcionesDeCategoria,
  puedeRegistrarLaSalida,
} from "../../apps/web/ui/plantillas/caja/modelo-de-salida-de-dinero";
import { CATEGORIAS_ELEGIBLES_DE_SALIDA, reglaDeLaCategoria } from "../../src/modulos/caja/publico";

/** Las categorías que llevan rubro, como las lee la página del dominio. */
const CON_RUBRO = CATEGORIAS_ELEGIBLES_DE_SALIDA.filter((c) => reglaDeLaCategoria(c).llevaRubro);

/**
 * El modelo de «Salida de dinero»: la tabla de textos de las categorías no se desfasa de la lista cerrada del dominio (una categoría nueva sin texto no se ofrece; un texto sin categoría sobra), el
 * botón se enciende solo con categoría, importe positivo y motivo, y el pedido lleva solo lo que la frontera lee (ni empresa, ni sucursal, ni persona).
 */
describe("modelo de «Salida de dinero»", () => {
  it("la tabla de textos tiene exactamente las categorías que el dominio deja elegir", () => {
    expect(Object.keys(TEXTO_DE_CATEGORIA_DE_SALIDA).sort()).toEqual(
      [...CATEGORIAS_ELEGIBLES_DE_SALIDA].sort(),
    );
  });

  it("ofrece las categorías del dominio en su orden con su texto, y esconde una sin texto aprobado", () => {
    expect(opcionesDeCategoria(CATEGORIAS_ELEGIBLES_DE_SALIDA).map((o) => o.etiqueta)).toEqual([
      "Retiro del dueño",
      "Gasto menor",
      "Adelanto de sueldo",
      "Propina entregada",
      "Otro",
    ]);
    expect(opcionesDeCategoria(["GASTO_MENOR", "NUEVA_SIN_TEXTO", "toString"])).toEqual([
      { valor: "GASTO_MENOR", etiqueta: "Gasto menor" },
    ]);
  });

  it("el botón se enciende con categoría, importe positivo (hasta 2 decimales) y motivo escrito; en una categoría de gasto, también con el rubro", () => {
    const listo = {
      ...SALIDA_VACIA,
      categoria: "RETIRO_DEL_DUENO",
      importe: "0.10",
      motivo: "Hielo",
    };
    expect(puedeRegistrarLaSalida(listo, CON_RUBRO)).toBe(true);
    expect(puedeRegistrarLaSalida({ ...listo, categoria: "" }, CON_RUBRO)).toBe(false);
    expect(puedeRegistrarLaSalida({ ...listo, motivo: "   " }, CON_RUBRO)).toBe(false);
    for (const importe of ["", "0", "0.00", "-5", "1.005", "1e3", "1,5"]) {
      expect(puedeRegistrarLaSalida({ ...listo, importe }, CON_RUBRO), importe).toBe(false);
    }
    for (const categoria of CON_RUBRO) {
      expect(puedeRegistrarLaSalida({ ...listo, categoria }, CON_RUBRO), categoria).toBe(false);
      expect(
        puedeRegistrarLaSalida({ ...listo, categoria, rubroId: "rubro-1" }, CON_RUBRO),
        categoria,
      ).toBe(true);
    }
    // Un rubro que quedó elegido antes de cambiar a una categoría sin rubro no estorba ni se pide.
    expect(puedeRegistrarLaSalida({ ...listo, rubroId: "rubro-1" }, CON_RUBRO)).toBe(true);
  });

  it("el pedido lleva su clave, la caja, el medio y los valores como texto; sin empresa, sucursal de la caja ni persona", () => {
    const valores = {
      categoria: "RETIRO_DEL_DUENO",
      importe: "250.50",
      motivo: "Compra de hielo",
      quienRecibio: "Proveedor",
      referencia: "Ticket 123",
      rubroId: "rubro-1",
      sucursalImputadaId: "sucursal-1",
      medioDePagoId: "",
      cuentaDeCobroId: "",
    };
    const sinRubro = armarElPedidoDeSalida(
      "clave-del-intento-0001",
      "caja-1",
      "medio-ef",
      valores,
      CON_RUBRO,
    );
    // La categoría no lleva rubro: lo elegido antes de cambiar de categoría NO viaja.
    expect(sinRubro).toEqual({
      claveDeIdempotencia: "clave-del-intento-0001",
      cajaId: "caja-1",
      medioDePagoId: "medio-ef",
      cuentaDeCobroId: null,
      categoria: "RETIRO_DEL_DUENO",
      importe: "250.50",
      motivo: "Compra de hielo",
      quienRecibio: "Proveedor",
      referencia: "Ticket 123",
    });
    const pedido = armarElPedidoDeSalida(
      "clave-del-intento-0001",
      "caja-1",
      "medio-ef",
      { ...valores, categoria: "GASTO_MENOR" },
      CON_RUBRO,
    );
    expect(pedido).toEqual({
      claveDeIdempotencia: "clave-del-intento-0001",
      cajaId: "caja-1",
      medioDePagoId: "medio-ef",
      cuentaDeCobroId: null,
      categoria: "GASTO_MENOR",
      importe: "250.50",
      motivo: "Compra de hielo",
      quienRecibio: "Proveedor",
      referencia: "Ticket 123",
      rubroId: "rubro-1",
      sucursalImputadaId: "sucursal-1",
    });
    // Elegido otro medio y su cuenta, viajan esos en lugar del efectivo de la sesión.
    expect(
      armarElPedidoDeSalida(
        "clave-del-intento-0001",
        "caja-1",
        "medio-ef",
        { ...valores, medioDePagoId: "medio-tr", cuentaDeCobroId: "cuenta-1" },
        CON_RUBRO,
      ),
    ).toMatchObject({ medioDePagoId: "medio-tr", cuentaDeCobroId: "cuenta-1" });
    expect(Object.keys(pedido)).not.toContain("empresaId");
    expect(armarElPedidoDeAnulacionDeSalida("clave-0002", "mov-1", "Error")).toEqual({
      claveDeIdempotencia: "clave-0002",
      movimientoId: "mov-1",
      motivo: "Error",
    });
    expect(RUTA_DE_SALIDA_DE_DINERO).toBe("/caja/salida-de-dinero");
  });
});

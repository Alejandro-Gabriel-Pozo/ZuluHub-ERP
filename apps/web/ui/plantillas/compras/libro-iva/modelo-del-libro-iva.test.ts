import { describe, expect, it } from "vitest";
import {
  armarElLibroParaMostrar,
  celdaParaMostrar,
  columnasNumericas,
  type LibroIvaParaLaPantalla,
} from "./modelo-del-libro-iva";

const dinero = (valor: string) => ({ tipo: "decimal", valor, decimales: 2 }) as const;
const texto = (valor: string) => ({ tipo: "texto", valor }) as const;

describe("celdaParaMostrar", () => {
  it("el dinero sale con el formato de pesos, con signo si es negativo; una celda vacía sale vacía, nunca cero", () => {
    expect(celdaParaMostrar(dinero("1210.00"))).toBe("$ 1.210,00");
    expect(celdaParaMostrar(dinero("-121.00"))).toBe("-$ 121,00");
    expect(celdaParaMostrar(null)).toBe("");
  });
  it("la fecha sale día/mes/año; el entero y el texto, tal cual", () => {
    expect(celdaParaMostrar({ tipo: "fecha", valor: "2026-10-05" })).toBe("05/10/2026");
    expect(celdaParaMostrar({ tipo: "entero", valor: 4 })).toBe("4");
    expect(celdaParaMostrar(texto("Factura"))).toBe("Factura");
  });
});

describe("armarElLibroParaMostrar", () => {
  const libro: LibroIvaParaLaPantalla = {
    nombre: "Libro IVA Compras",
    encabezados: ["Tipo", "Total"],
    filas: [
      [texto("Factura"), dinero("1210.00")],
      [texto("Nota de crédito"), dinero("-121.00")],
      [texto("Total"), dinero("1089.00")],
    ],
    desde: "2026-10-01",
    hasta: "2026-10-31",
    aviso: null,
  };
  it("las filas son las del cuerpo, los totales son la última fila y la columna de importes se alinea a la derecha", () => {
    const armado = armarElLibroParaMostrar(libro);
    expect(armado.filas).toEqual([
      ["Factura", "$ 1.210,00"],
      ["Nota de crédito", "-$ 121,00"],
    ]);
    expect(armado.totales).toEqual(["Total", "$ 1.089,00"]);
    expect(armado.numericas).toEqual([false, true]);
  });
  it("una columna sin ningún valor no es numérica", () => {
    expect(columnasNumericas([[null], [null]], 1)).toEqual([false]);
  });
  it("sin comprobantes solo quedan los totales", () => {
    const vacio = armarElLibroParaMostrar({ ...libro, filas: [[texto("Total"), dinero("0.00")]] });
    expect(vacio.filas).toEqual([]);
    expect(vacio.totales).toEqual(["Total", "$ 0,00"]);
  });
});

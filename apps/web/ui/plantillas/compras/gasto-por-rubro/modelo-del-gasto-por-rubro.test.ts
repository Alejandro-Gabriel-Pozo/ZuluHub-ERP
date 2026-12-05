import { describe, expect, it } from "vitest";
import {
  armarElInformeParaLaPantalla,
  type GastoPorRubroParaLaPantalla,
} from "./modelo-del-gasto-por-rubro";

const dinero = (valor: string) => ({ tipo: "decimal", valor, decimales: 2 }) as const;
const texto = (valor: string) => ({ tipo: "texto", valor }) as const;

const INFORME: GastoPorRubroParaLaPantalla = {
  desde: "2026-11-01",
  hasta: "2026-11-30",
  principal: {
    nombre: "Gasto por rubro y sucursal",
    encabezados: ["Período", "Rubro", "Sucursal", "Compras", "Caja", "Total"],
    filas: [
      [
        texto("11/2026"),
        texto("Limpieza"),
        texto("Casa central"),
        dinero("100.01"),
        dinero("0.00"),
        dinero("100.01"),
      ],
    ],
  },
  totales: [texto("Total"), null, null, dinero("100.01"), dinero("0.00"), dinero("100.01")],
  nota: "Las salidas de caja no discriminan IVA",
  conFactura: {
    nombre: "Salidas con factura",
    encabezados: ["Período", "Rubro", "Sucursal", "Importe"],
    filas: [],
  },
};

describe("armarElInformeParaLaPantalla", () => {
  const armado = armarElInformeParaLaPantalla(INFORME);
  it("muestra lo que devuelve el servidor, con el formato de pesos, sin calcular nada", () => {
    expect(armado.principal.filas).toEqual([
      ["11/2026", "Limpieza", "Casa central", "$ 100,01", "$ 0,00", "$ 100,01"],
    ]);
    expect(armado.totales).toEqual(["Total", "", "", "$ 100,01", "$ 0,00", "$ 100,01"]);
  });
  it("las columnas de importes van a la derecha, también sin filas, y las de texto a la izquierda", () => {
    expect(armado.principal.numericas).toEqual([false, false, false, true, true, true]);
    const sinFilas = armarElInformeParaLaPantalla({
      ...INFORME,
      principal: { ...INFORME.principal, filas: [] },
    });
    expect(sinFilas.principal.numericas).toEqual([false, false, false, true, true, true]);
  });
  it("la nota viaja siempre, también cuando no hay ninguna fila", () => {
    expect(armado.nota).toBe("Las salidas de caja no discriminan IVA");
    expect(armado.conFactura.filas).toEqual([]);
    expect(
      armarElInformeParaLaPantalla({ ...INFORME, principal: { ...INFORME.principal, filas: [] } })
        .nota,
    ).toBe("Las salidas de caja no discriminan IVA");
  });
});

import { describe, expect, it } from "vitest";
import { cantidadDesdeTexto } from "../../../primitivas/cantidad/cantidad";
import { porcentajeDesdeTexto } from "../../../primitivas/cantidad/porcentaje";
import { importeATexto } from "../../../primitivas/dinero/importe";
import { precioUnitarioDesdeTexto } from "../../../primitivas/dinero/precio-unitario";
import type { RenglonAFacturar } from "../../fiscal/publico";
import { cotizar, subtotalesDeSecciones } from "./totales";

const renglon = (
  precio: string,
  o: Partial<{
    cantidad: string;
    descuento: string | null;
    alicuota: RenglonAFacturar["alicuota"];
    descripcion: string;
  }> = {},
): RenglonAFacturar => ({
  descripcion: o.descripcion ?? "Alojamiento",
  cantidad: cantidadDesdeTexto(o.cantidad ?? "1"),
  precioUnitario: precioUnitarioDesdeTexto(precio),
  descuento: o.descuento == null ? null : porcentajeDesdeTexto(o.descuento),
  alicuota: o.alicuota === undefined ? "21" : o.alicuota,
  unidad: null,
  codigo: null,
});

const textos = (r: ReturnType<typeof cotizar>) =>
  r.ok
    ? {
        total: importeATexto(r.valor.total),
        renglones: r.valor.renglones.map((x) => importeATexto(x.importe)),
      }
    : r.error.codigo;

describe("cotizar", () => {
  it("con IVA incluido el total es precio por cantidad menos descuento", () => {
    const r = cotizar([renglon("1000", { cantidad: "3", descuento: "10" })], "IVA_INCLUIDO");
    expect(textos(r)).toEqual({ total: "2700.00", renglones: ["2700.00"] });
  });

  it("con IVA discriminado agrega la alícuota de cada renglón", () => {
    const r = cotizar([renglon("100"), renglon("100", { alicuota: "10.5" })], "IVA_DISCRIMINADO");
    expect(textos(r)).toEqual({ total: "231.50", renglones: ["121.00", "110.50"] });
  });

  it("redondea una sola vez sobre la suma y prorratea: los renglones suman el total al centavo", () => {
    const tres = [renglon("0.333333"), renglon("0.333333"), renglon("0.333333")];
    const r = cotizar(tres, "IVA_INCLUIDO");
    expect(textos(r)).toEqual({ total: "1.00", renglones: ["0.34", "0.33", "0.33"] });
  });

  it("sin ninguna alícuota se calcula como letra C: solo precios finales", () => {
    const sin = [renglon("50", { alicuota: null })];
    expect(textos(cotizar(sin, "IVA_INCLUIDO"))).toEqual({ total: "50.00", renglones: ["50.00"] });
    expect(textos(cotizar(sin, "IVA_DISCRIMINADO"))).toBe("MODO_DE_PRECIO_INVALIDO_PARA_C");
  });

  it("mezclar renglones con y sin alícuota se rechaza", () => {
    const mezcla = [renglon("1"), renglon("1", { alicuota: null })];
    expect(textos(cotizar(mezcla, "IVA_INCLUIDO"))).toBe("FALTA_ALICUOTA");
  });

  it("rechaza lo que fiscal no facturaría: sin renglones, sin descripción, cantidad cero, total cero o desmesurado", () => {
    expect(textos(cotizar([], "IVA_INCLUIDO"))).toBe("SIN_RENGLONES");
    expect(textos(cotizar([renglon("1", { descripcion: "  " })], "IVA_INCLUIDO"))).toBe(
      "RENGLON_INVALIDO",
    );
    expect(textos(cotizar([renglon("1", { cantidad: "0" })], "IVA_INCLUIDO"))).toBe(
      "RENGLON_INVALIDO",
    );
    expect(textos(cotizar([renglon("0")], "IVA_INCLUIDO"))).toBe("TOTAL_FUERA_DE_RANGO");
    expect(
      textos(cotizar([renglon("999999999999", { cantidad: "99999999" })], "IVA_INCLUIDO")),
    ).toBe("TOTAL_FUERA_DE_RANGO");
  });

  it("los subtotales de las secciones suman el total al centavo aunque los importes no dividan exacto", () => {
    // Siete renglones de un tercio de peso repartidos en tres secciones: la suma exacta es 2,333331 y el total redondea a 2,33.
    const renglones = [1, 2, 3, 1, 2, 3, 1].map((seccion) => ({ ...renglon("0.333333"), seccion }));
    const r = cotizar(renglones, "IVA_INCLUIDO");
    if (!r.ok) throw new Error("no cotizó");
    const subtotales = subtotalesDeSecciones(r.valor.renglones);
    const suma = [...subtotales.values()].reduce((a, b) => a + b.unidades, 0n);
    expect(suma).toBe(r.valor.total.unidades);
    expect(importeATexto(r.valor.total)).toBe("2.33");
    expect([...subtotales].map(([s, v]) => [s, importeATexto(v)])).toEqual([
      [1, "1.00"],
      [2, "0.67"],
      [3, "0.66"],
    ]);
    expect(r.valor.renglones.map((x) => x.seccion)).toEqual([1, 2, 3, 1, 2, 3, 1]);
  });

  it("sin renglones no hay subtotales", () => {
    expect(subtotalesDeSecciones([]).size).toBe(0);
  });

  it("guarda la descripción recortada", () => {
    const r = cotizar([renglon("1", { descripcion: "  Cena  " })], "IVA_INCLUIDO");
    expect(r.ok && r.valor.renglones[0]?.descripcion).toBe("Cena");
  });
});

import { describe, expect, it } from "vitest";
import {
  LARGO_DE_LA_DESCRIPCION_DEL_TRIBUTO,
  PERCEPCIONES_VACIAS,
  TIPOS_DE_PERCEPCION,
  conElImporte,
  conLaDescripcion,
  faltaLaDescripcion,
  percepcionesParaElServidor,
} from "../../apps/web/ui/plantillas/compras/modelo-de-percepciones";
import {
  LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_TRIBUTO,
  TIPOS_DE_TRIBUTO_QUE_SE_CARGAN,
} from "../../src/modulos/compras/dominio/comprobante";
import { leerPercepciones } from "../../src/modulos/compras/dominio/factura";

describe("las percepciones que escribe la persona", () => {
  it("los tipos y su orden son los del servidor, y el largo de la descripción también (una regla, un lugar)", () => {
    expect([...TIPOS_DE_PERCEPCION]).toEqual([...TIPOS_DE_TRIBUTO_QUE_SE_CARGAN]);
    expect(LARGO_DE_LA_DESCRIPCION_DEL_TRIBUTO).toBe(LARGO_MAXIMO_DE_LA_DESCRIPCION_DE_TRIBUTO);
  });

  it("nace sin nada: no sale ninguna percepción y no falta ninguna descripción", () => {
    expect(percepcionesParaElServidor(PERCEPCIONES_VACIAS)).toEqual([]);
    expect(faltaLaDescripcion(PERCEPCIONES_VACIAS)).toBe(false);
  });

  it("salen solo los tipos con importe, en el orden fijo, sin importar el orden en que se escribieron; vacío, 0 y 0,00 no cuentan", () => {
    let p = conElImporte(PERCEPCIONES_VACIAS, "IMPUESTO_INTERNO", "7");
    p = conElImporte(p, "PERCEPCION_INGRESOS_BRUTOS", "1500");
    p = conElImporte(p, "PERCEPCION_IVA", "300");
    p = conElImporte(p, "PERCEPCION_MUNICIPAL", "");
    p = conElImporte(p, "PERCEPCION_OTROS_NACIONALES", "0");
    expect(percepcionesParaElServidor(p)).toEqual([
      { tipo: "PERCEPCION_IVA", importe: "300" },
      { tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "1500" },
      { tipo: "IMPUESTO_INTERNO", importe: "7" },
    ]);
    expect(
      percepcionesParaElServidor(conElImporte(PERCEPCIONES_VACIAS, "IMPUESTO_INTERNO", "0.00")),
    ).toEqual([]);
    expect(
      percepcionesParaElServidor(conElImporte(PERCEPCIONES_VACIAS, "IMPUESTO_INTERNO", "0.05")),
    ).toEqual([{ tipo: "IMPUESTO_INTERNO", importe: "0.05" }]);
  });

  it("«otro tributo» con importe y sin descripción falta un dato: no sale y la descripción queda marcada; con descripción sale con ella", () => {
    const sin = conElImporte(PERCEPCIONES_VACIAS, "OTRO_TRIBUTO", "10");
    expect(faltaLaDescripcion(sin)).toBe(true);
    expect(percepcionesParaElServidor(sin)).toEqual([]);
    expect(faltaLaDescripcion(conLaDescripcion(sin, "   "))).toBe(true);
    const con = conLaDescripcion(sin, "  Tasa vial ");
    expect(faltaLaDescripcion(con)).toBe(false);
    expect(percepcionesParaElServidor(con)).toEqual([
      { tipo: "OTRO_TRIBUTO", importe: "10", descripcion: "Tasa vial" },
    ]);
  });

  it("una descripción sin importe no falta nada y no sale; el importe en cero tampoco obliga a describir", () => {
    const solo = conLaDescripcion(PERCEPCIONES_VACIAS, "Tasa");
    expect(faltaLaDescripcion(solo)).toBe(false);
    expect(percepcionesParaElServidor(solo)).toEqual([]);
    expect(faltaLaDescripcion(conElImporte(PERCEPCIONES_VACIAS, "OTRO_TRIBUTO", "0"))).toBe(false);
  });

  it("la descripción se corta en 80 caracteres", () => {
    expect(conLaDescripcion(PERCEPCIONES_VACIAS, "a".repeat(120)).descripcion).toHaveLength(80);
  });

  it("lo que sale lo acepta el servidor tal cual (la pantalla y el dominio hablan el mismo idioma)", () => {
    let p = conElImporte(PERCEPCIONES_VACIAS, "OTRO_TRIBUTO", "3.50");
    p = conLaDescripcion(p, "Tasa vial");
    for (const tipo of TIPOS_DE_PERCEPCION.slice(0, 5)) p = conElImporte(p, tipo, "1");
    const lista = percepcionesParaElServidor(p);
    expect(lista).toHaveLength(6);
    expect(leerPercepciones(lista)?.map((x) => x.tipo)).toEqual([...TIPOS_DE_PERCEPCION]);
  });
});

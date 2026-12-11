import { describe, expect, it } from "vitest";
import {
  formaDeFamilia,
  MAXIMO_DE_COLUMNAS_DE_TABLA,
  type MiembroParaForma,
} from "./forma-de-familia";

const SECCION = "00000000-0000-4000-8000-0000000000a1";
const OTRA = "00000000-0000-4000-8000-0000000000a2";
const medida = (nombre: string, orden: number, precio: string | null = "2000") => ({
  nombre,
  orden,
  precio,
});
const miembro = (id: string, extra: Partial<MiembroParaForma> = {}): MiembroParaForma => ({
  productoId: id,
  seccionId: SECCION,
  activo: true,
  oculto: false,
  medidas: [],
  precio: "2200",
  ...extra,
});
const cafe = (id: string, extra: Partial<MiembroParaForma> = {}) =>
  miembro(id, {
    precio: null,
    medidas: [medida("Chico", 0), medida("Mediano", 1), medida("Grande", 2)],
    ...extra,
  });
const entrada = (miembros: MiembroParaForma[], extra = {}) => ({
  familiaActiva: true,
  agruparEnCarta: true,
  miembros,
  ...extra,
});

describe("formaDeFamilia: cómo sale una familia en la carta", () => {
  it("con medidas (hasta 3) sale tabla, con las columnas por orden de medida", () => {
    const r = formaDeFamilia(entrada([cafe("a"), cafe("b")]));
    expect(r).toEqual({
      forma: "TABLA",
      medidas: ["Chico", "Mediano", "Grande"],
      productos: ["a", "b"],
    });
  });

  it("con más medidas que columnas sale lista (el límite es exacto)", () => {
    expect(MAXIMO_DE_COLUMNAS_DE_TABLA).toBe(3);
    const cuatro = [
      medida("Chico", 0),
      medida("Mediano", 1),
      medida("Grande", 2),
      medida("Jarra", 3),
    ];
    const r = formaDeFamilia(
      entrada([cafe("a", { medidas: cuatro }), cafe("b", { medidas: cuatro })]),
    );
    expect(r.forma).toBe("LISTA");
    expect(formaDeFamilia(entrada([cafe("a"), cafe("b")])).forma).toBe("TABLA");
  });

  it("las medidas se juntan por nombre sin distinguir mayúsculas y una que falta no impide la tabla", () => {
    const r = formaDeFamilia(
      entrada([cafe("a"), cafe("b", { medidas: [medida("CHICO", 0), medida("mediano", 1)] })]),
    );
    expect(r).toEqual({
      forma: "TABLA",
      medidas: ["Chico", "Mediano", "Grande"],
      productos: ["a", "b"],
    });
  });

  it("el orden de las columnas es el de la medida y no el de los nombres ni el de llegada", () => {
    const r = formaDeFamilia(
      entrada([
        cafe("a", { medidas: [medida("Grande", 2), medida("Chico", 0)] }),
        cafe("b", { medidas: [medida("Mediano", 1)] }),
      ]),
    );
    expect(r).toMatchObject({ forma: "TABLA", medidas: ["Chico", "Mediano", "Grande"] });
  });

  it("la medida que un producto no ofrece (sin precio) no cuenta como suya", () => {
    const r = formaDeFamilia(
      entrada([cafe("a"), cafe("b", { medidas: [medida("Chico", 0), medida("Grande", 2, null)] })]),
    );
    expect(r).toMatchObject({ forma: "TABLA", medidas: ["Chico", "Mediano", "Grande"] });
    const sola = formaDeFamilia(
      entrada([
        cafe("a", { medidas: [medida("Chico", 0)] }),
        cafe("b", { medidas: [medida("Chico", 0), medida("Grande", 2, null)] }),
      ]),
    );
    expect(sola).toMatchObject({ forma: "TABLA", medidas: ["Chico"] });
  });

  it("sin medidas y todos al mismo precio sale una línea (el precio se compara como número)", () => {
    const r = formaDeFamilia(
      entrada([miembro("a", { precio: "2200" }), miembro("b", { precio: "2200.000000" })]),
    );
    expect(r).toEqual({ forma: "LINEA", precio: "2200.000000", productos: ["a", "b"] });
  });

  it("sin medidas y con precios distintos salen sueltos", () => {
    expect(formaDeFamilia(entrada([miembro("a"), miembro("b", { precio: "2300" })]))).toEqual({
      forma: "SUELTOS",
      motivo: "PRECIOS_DISTINTOS",
      productos: ["a", "b"],
    });
  });

  it("con medidas, si alguno no las tiene salen sueltos", () => {
    expect(formaDeFamilia(entrada([cafe("a"), miembro("b")]))).toEqual({
      forma: "SUELTOS",
      motivo: "ALGUNO_SIN_MEDIDAS",
      productos: ["a", "b"],
    });
  });

  it("«Agrupar en la carta» apagado o familia desactivada: sueltos (con los vigentes)", () => {
    const miembros = [cafe("a"), cafe("b", { oculto: true }), cafe("c")];
    expect(formaDeFamilia(entrada(miembros, { agruparEnCarta: false }))).toEqual({
      forma: "SUELTOS",
      motivo: "CARTA_APAGADA",
      productos: ["a", "c"],
    });
    expect(formaDeFamilia(entrada(miembros, { familiaActiva: false }))).toMatchObject({
      motivo: "FAMILIA_APAGADA",
    });
  });

  it("un miembro desactivado, oculto o sin precio queda fuera; con menos de dos no se agrupa", () => {
    expect(formaDeFamilia(entrada([cafe("a"), cafe("b", { activo: false })]))).toEqual({
      forma: "SUELTOS",
      motivo: "MENOS_DE_DOS",
      productos: ["a"],
    });
    expect(formaDeFamilia(entrada([cafe("a"), cafe("b", { oculto: true })]))).toMatchObject({
      motivo: "MENOS_DE_DOS",
    });
    expect(formaDeFamilia(entrada([miembro("a"), miembro("b", { precio: null })]))).toMatchObject({
      motivo: "MENOS_DE_DOS",
      productos: ["a"],
    });
    expect(
      formaDeFamilia(entrada([cafe("a"), cafe("b", { medidas: [medida("Chico", 0, null)] })])),
    ).toMatchObject({ motivo: "MENOS_DE_DOS", productos: ["a"] });
    expect(formaDeFamilia(entrada([]))).toMatchObject({ motivo: "MENOS_DE_DOS", productos: [] });
  });

  it("miembros vigentes de secciones distintas salen sueltos; uno no vigente de otra sección no estorba", () => {
    expect(formaDeFamilia(entrada([cafe("a"), cafe("b", { seccionId: OTRA })]))).toMatchObject({
      forma: "SUELTOS",
      motivo: "SECCIONES_DISTINTAS",
    });
    expect(
      formaDeFamilia(
        entrada([cafe("a"), cafe("b"), cafe("c", { seccionId: OTRA, activo: false })]),
      ),
    ).toMatchObject({ forma: "TABLA" });
  });

  it("un precio que no se puede leer no cuenta como precio (todo nace cerrado)", () => {
    expect(formaDeFamilia(entrada([miembro("a"), miembro("b", { precio: "abc" })]))).toMatchObject({
      motivo: "MENOS_DE_DOS",
      productos: ["a"],
    });
    expect(formaDeFamilia(entrada([miembro("a"), miembro("b", { precio: "-5" })]))).toMatchObject({
      motivo: "MENOS_DE_DOS",
    });
  });

  it("una medida repetida dentro de un producto no duplica la columna", () => {
    const r = formaDeFamilia(
      entrada([
        cafe("a", { medidas: [medida("Chico", 0), medida("CHICO", 5)] }),
        cafe("b", { medidas: [medida("Chico", 0)] }),
      ]),
    );
    expect(r).toMatchObject({ forma: "TABLA", medidas: ["Chico"] });
  });

  it("una medida que aparece con distinto lugar en dos productos va en el menor; con el mismo lugar, en el orden en que se vio", () => {
    const r = formaDeFamilia(
      entrada([
        cafe("a", { medidas: [medida("Grande", 5), medida("Chico", 3)] }),
        cafe("b", { medidas: [medida("Grande", 2)] }),
        cafe("c", { medidas: [medida("Grande", 9)] }),
      ]),
    );
    expect(r).toMatchObject({ forma: "TABLA", medidas: ["Grande", "Chico"] });
    const empate = formaDeFamilia(
      entrada([
        cafe("a", { medidas: [medida("Uno", 1), medida("Dos", 1)] }),
        cafe("b", { medidas: [medida("Dos", 1), medida("Uno", 1)] }),
      ]),
    );
    expect(empate).toMatchObject({ medidas: ["Uno", "Dos"] });
  });

  it("los miembros conservan el orden de la familia", () => {
    const r = formaDeFamilia(entrada([cafe("z"), cafe("a"), cafe("m")]));
    expect(r.productos).toEqual(["z", "a", "m"]);
  });
});

describe("formaDeFamilia con la forma elegida en la familia (0163)", () => {
  const gaseosa = (id: string, precio = "2200", extra: Partial<MiembroParaForma> = {}) =>
    miembro(id, { precio, ...extra });
  const con = (
    formaElegida: "DESCRIPCION" | "TABLA" | "EN_FILA" | null,
    miembros: MiembroParaForma[],
  ) => formaDeFamilia(entrada(miembros, { formaElegida }));

  it("sin forma elegida (null o ausente) rige la regla de siempre", () => {
    const miembros = [gaseosa("a"), gaseosa("b", "2400")];
    expect(formaDeFamilia(entrada(miembros))).toEqual(con(null, miembros));
    expect(con(null, miembros)).toMatchObject({ forma: "SUELTOS", motivo: "PRECIOS_DISTINTOS" });
    expect(con(null, [cafe("a"), cafe("b")]).forma).toBe("TABLA");
  });

  it("En fila: cada producto con su precio, con o sin medidas y con precios iguales o distintos", () => {
    expect(con("EN_FILA", [gaseosa("a"), gaseosa("b", "2400")])).toEqual({
      forma: "EN_FILA",
      productos: ["a", "b"],
    });
    expect(con("EN_FILA", [cafe("a"), cafe("b")]).forma).toBe("EN_FILA");
    expect(con("EN_FILA", [gaseosa("a"), cafe("b")]).forma).toBe("EN_FILA");
  });

  it("Tabla: tabla con todos con medidas, lista con más de 3, y en fila si alguno no tiene medidas o ninguno", () => {
    expect(con("TABLA", [cafe("a"), cafe("b")])).toMatchObject({
      forma: "TABLA",
      productos: ["a", "b"],
    });
    const cuatro = [medida("A", 0), medida("B", 1), medida("C", 2), medida("D", 3)];
    expect(
      con("TABLA", [cafe("a", { medidas: cuatro }), cafe("b", { medidas: cuatro })]).forma,
    ).toBe("LISTA");
    expect(con("TABLA", [cafe("a"), gaseosa("b")]).forma).toBe("EN_FILA");
    expect(con("TABLA", [gaseosa("a"), gaseosa("b")]).forma).toBe("EN_FILA");
  });

  it("Descripción con todos al mismo precio: la línea de siempre, sin «aparte»", () => {
    const r = con("DESCRIPCION", [gaseosa("a"), gaseosa("b"), gaseosa("c")]);
    expect(r).toEqual({ forma: "LINEA", precio: "2200.000000", productos: ["a", "b", "c"] });
    expect(Object.keys(r)).not.toContain("aparte");
  });

  it("Descripción con precios distintos: la línea lleva el más frecuente y los otros van aparte, en el orden de la familia", () => {
    expect(
      con("DESCRIPCION", [
        gaseosa("a", "2400"),
        gaseosa("b"),
        gaseosa("c"),
        gaseosa("d", "3000"),
        gaseosa("e"),
      ]),
    ).toEqual({
      forma: "LINEA",
      precio: "2200.000000",
      productos: ["b", "c", "e"],
      aparte: ["a", "d"],
    });
  });

  it("Descripción con empate de frecuencia: gana el precio más bajo (comparado como número exacto, no como texto)", () => {
    expect(con("DESCRIPCION", [gaseosa("a", "950"), gaseosa("b", "2200")])).toMatchObject({
      precio: "950.000000",
      productos: ["a"],
      aparte: ["b"],
    });
    expect(
      con("DESCRIPCION", [
        gaseosa("a", "2200"),
        gaseosa("b", "950"),
        gaseosa("c", "2200"),
        gaseosa("d", "950"),
      ]),
    ).toMatchObject({
      precio: "950.000000",
      productos: ["b", "d"],
      aparte: ["a", "c"],
    });
    // Un decimal que como texto «ordena» al revés.
    expect(con("DESCRIPCION", [gaseosa("a", "10"), gaseosa("b", "9")])).toMatchObject({
      precio: "9.000000",
    });
  });

  it("Descripción con medidas (algunos o todos) cae a «En fila»", () => {
    expect(con("DESCRIPCION", [cafe("a"), cafe("b")]).forma).toBe("EN_FILA");
    expect(con("DESCRIPCION", [cafe("a"), gaseosa("b")]).forma).toBe("EN_FILA");
  });

  it("con cualquier forma elegida valen las condiciones de arriba: apagada, un solo producto, secciones distintas", () => {
    for (const forma of ["DESCRIPCION", "TABLA", "EN_FILA"] as const) {
      expect(
        formaDeFamilia(
          entrada([gaseosa("a"), gaseosa("b")], { formaElegida: forma, familiaActiva: false }),
        ),
      ).toMatchObject({ motivo: "FAMILIA_APAGADA" });
      expect(
        formaDeFamilia(
          entrada([gaseosa("a"), gaseosa("b")], { formaElegida: forma, agruparEnCarta: false }),
        ),
      ).toMatchObject({ motivo: "CARTA_APAGADA" });
      expect(con(forma, [gaseosa("a")])).toMatchObject({ motivo: "MENOS_DE_DOS" });
      expect(con(forma, [gaseosa("a"), gaseosa("b", "2200", { seccionId: OTRA })])).toMatchObject({
        motivo: "SECCIONES_DISTINTAS",
      });
    }
  });

  it("un miembro desactivado, oculto o sin precio queda fuera de la cuenta del precio más frecuente", () => {
    const r = con("DESCRIPCION", [
      gaseosa("a", "2400"),
      gaseosa("b", "2400", { activo: false }),
      gaseosa("c", "2200", { oculto: true }),
      gaseosa("d", "2200", { precio: null }),
      gaseosa("e", "2200"),
    ]);
    expect(r).toMatchObject({ precio: "2200.000000", productos: ["e"], aparte: ["a"] });
  });
});

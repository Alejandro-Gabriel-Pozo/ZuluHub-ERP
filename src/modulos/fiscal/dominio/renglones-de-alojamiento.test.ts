import { describe, expect, it } from "vitest";
import { cantidadATexto } from "../../../primitivas/cantidad/cantidad";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import { fechaDeNumeroDeDia, numeroDeDiaCivil } from "../../../primitivas/tiempo/dias";
import { calcularComprobante } from "./comprobante";
import { renglonesDeAlojamiento, type NocheDeAlojamiento } from "./renglones-de-alojamiento";

/** `dia` cuenta desde el 24/12/2026. */
const noche = (dia: number, cambios: Partial<NocheDeAlojamiento> = {}): NocheDeAlojamiento => ({
  habitacionId: "h1",
  noche: fechaDeNumeroDeDia(numeroDeDiaCivil(2026, 12, 24) + dia),
  tipoVendido: "Doble",
  incluidos: ["Desayuno"],
  importe: importeDesdeTexto(ARS, "100.00"),
  alicuota: "21",
  noDormida: false,
  precioDeLista: null,
  ...cambios,
});
const pesos = (monto: string) => importeDesdeTexto(ARS, monto);

function armar(noches: readonly NocheDeAlojamiento[], mostrarDescuento = false) {
  const r = renglonesDeAlojamiento(noches, { mostrarDescuento });
  if (!r.ok) throw new Error(r.error.codigo);
  return r.valor;
}
const resumen = (noches: readonly NocheDeAlojamiento[]) =>
  armar(noches).renglones.map((r) => [
    r.descripcion,
    cantidadATexto(r.cantidad),
    precioUnitarioATexto(r.precioUnitario),
  ]);
const textos = (noches: readonly NocheDeAlojamiento[]) =>
  armar(noches).renglones.map((r) => r.descripcion);
const codigo = (noches: readonly NocheDeAlojamiento[]) => {
  const r = renglonesDeAlojamiento(noches, { mostrarDescuento: false });
  return r.ok ? "ok" : r.error;
};

describe("renglones del alojamiento: el texto", () => {
  it("una habitación, dos noches seguidas: un renglón", () => {
    expect(resumen([noche(1), noche(0)])).toEqual([
      ["Noche de alojamiento, habitación doble, del 24/12 al 26/12/2026, con desayuno", "2", "100"],
    ]);
  });

  it("dos habitaciones iguales: cantidad = habitaciones × noches", () => {
    const dos = [0, 1].flatMap((d) => [noche(d), noche(d, { habitacionId: "h2" })]);
    expect(textos(dos)).toEqual([
      "Noche de alojamiento, 2 habitaciones dobles, del 24/12 al 26/12/2026, con desayuno",
    ]);
    expect(cantidadATexto(armar(dos).renglones[0]!.cantidad)).toBe("4");
  });

  it("incluidos: ninguno, dos y tres", () => {
    expect(textos([noche(0, { incluidos: [] })])).toEqual([
      "Noche de alojamiento, habitación doble, del 24/12 al 25/12/2026",
    ]);
    expect(textos([noche(0, { incluidos: ["Desayuno", "Cena"] })])[0]).toMatch(
      /, con desayuno y cena$/,
    );
    expect(textos([noche(0, { incluidos: ["Desayuno", "Almuerzo", "Cena"] })])[0]).toMatch(
      /, con desayuno, almuerzo y cena$/,
    );
  });

  it("noches no seguidas: un renglón por tramo; la noche sin cargo no sale ni entra en las fechas", () => {
    expect(textos([noche(0), noche(1, { importe: pesos("0") }), noche(2)])).toEqual([
      "Noche de alojamiento, habitación doble, del 24/12 al 25/12/2026, con desayuno",
      "Noche de alojamiento, habitación doble, del 26/12 al 27/12/2026, con desayuno",
    ]);
  });

  it("noche cobrada y no dormida: texto propio, sin incluidos, aparte", () => {
    expect(textos([noche(0, { noDormida: true })])).toEqual([
      "Noche reservada y no utilizada, habitación doble, del 24/12 al 25/12/2026",
    ]);
    expect(textos([noche(0), noche(1, { noDormida: true })])).toHaveLength(2);
  });

  it("de un año a otro van las dos fechas completas", () => {
    expect(textos([noche(7), noche(8)])[0]).toContain("del 31/12/2026 al 02/01/2027");
  });

  it("plural hasta la primera preposición", () => {
    const de = (tipoVendido: string) =>
      textos([noche(0, { tipoVendido }), noche(0, { tipoVendido, habitacionId: "h2" })])[0];
    expect(de("Suite con vista")).toContain("2 habitaciones suites con vista,");
    expect(de("Triple superior")).toContain("2 habitaciones triples superiores,");
  });

  it("nombre largo: se acorta el tipo por palabras; fechas e incluidos quedan enteros", () => {
    const tipoVendido = "Doble ".repeat(13).trim();
    const incluidos = ["Desayuno buffet con productos regionales de la zona y del valle"];
    const [texto] = textos([noche(0, { tipoVendido, incluidos })]);
    expect(texto!.length).toBeLessThanOrEqual(200);
    expect(texto).toContain("del 24/12 al 25/12/2026, con desayuno buffet");
    expect(texto).toMatch(/del valle$/);
    expect(texto).not.toContain("…");
    expect(codigo([noche(0, { incluidos: ["x".repeat(200)] })])).toEqual({
      codigo: "NOMBRE_DEL_TIPO_DEMASIADO_LARGO",
    });
  });
});

describe("renglones del alojamiento: plata y datos", () => {
  it("la suma de los renglones es el total, con precios que difieren en un centavo, en A y en B", () => {
    const noches = ["66666.67", "66666.67", "66666.66"].map((m, d) =>
      noche(d, { importe: pesos(m) }),
    );
    const armado = armar(noches);
    expect(armado.renglones.map((r) => cantidadATexto(r.cantidad))).toEqual(["2", "1"]);
    expect(importeATexto(armado.total)).toBe("200000.00");
    const calculado = calcularComprobante(
      ARS,
      armado.renglones.map((r) => ({
        cantidad: r.cantidad,
        precioUnitario: r.precioUnitario,
        alicuota: "21" as const,
      })),
      POLITICA_VIGENTE,
    );
    expect(importeATexto(calculado.total)).toBe("200000.00");
  });

  it("descuento: solo si se pide y la lista supera lo cobrado; es un dato, no cambia el total", () => {
    const noches = [noche(0, { precioDeLista: pesos("120.00") }), noche(1)];
    expect(armar(noches).renglones).toHaveLength(1);
    const conDescuento = armar(noches, true);
    expect(
      conDescuento.renglones.map((r) => r.descuentoPorNoche && importeATexto(r.descuentoPorNoche)),
    ).toEqual(["20.00", null]);
    expect(importeATexto(conDescuento.total)).toBe("200.00");
    expect(
      armar([noche(0, { precioDeLista: pesos("90.00") })], true).renglones[0]!.precioDeLista,
    ).toBeNull();
  });

  it("falta el tipo: dice cuántas noches; una sin cargo no lo pide", () => {
    expect(
      codigo([noche(0, { tipoVendido: null }), noche(1, { tipoVendido: "  " }), noche(2)]),
    ).toEqual({ codigo: "FALTA_EL_TIPO", noches: 2 });
    expect(codigo([noche(0, { tipoVendido: null, importe: pesos("0") }), noche(1)])).toBe("ok");
  });

  it("rechaza lo que no se puede facturar", () => {
    expect(codigo([])).toEqual({ codigo: "SIN_NOCHES_A_FACTURAR" });
    expect(codigo([noche(0), noche(0)])).toEqual({ codigo: "NOCHE_REPETIDA" });
    const muchas = Array.from({ length: 201 }, (_, i) => noche(i * 2));
    expect(codigo(muchas)).toEqual({ codigo: "DEMASIADOS_RENGLONES" });
  });
});

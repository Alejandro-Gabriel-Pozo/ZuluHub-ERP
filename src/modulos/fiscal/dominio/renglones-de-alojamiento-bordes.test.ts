import { describe, expect, it } from "vitest";
import { importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { fechaDeNumeroDeDia, numeroDeDiaCivil } from "../../../primitivas/tiempo/dias";
import { LIMITES_DE_COMPROBANTE } from "./comprobante-nuevo";
import {
  renglonesDeAlojamiento,
  type ConceptoDeLaNoche,
  type NocheDeAlojamiento,
} from "./renglones-de-alojamiento";

/** Los bordes del armado: orden estable, espacios de más, largo justo, topes y entradas que no se pueden facturar. */
const pesos = (monto: string): Importe => importeDesdeTexto(ARS, monto);
const dia = (n: number) => fechaDeNumeroDeDia(numeroDeDiaCivil(2026, 12, 24) + n);
const cobrado = (monto = "100.00"): ConceptoDeLaNoche => ({
  nombre: "Alojamiento",
  importe: pesos(monto),
  alicuota: "21",
  incluido: false,
});
const incluido = (nombre: string): ConceptoDeLaNoche => ({
  nombre,
  importe: pesos("0"),
  alicuota: "21",
  incluido: true,
});
const noche = (n: number, cambios: Partial<NocheDeAlojamiento> = {}): NocheDeAlojamiento => ({
  habitacionId: "h1",
  noche: dia(n),
  tipoVendido: "Doble",
  conceptos: [cobrado()],
  noDormida: false,
  precioDeLista: null,
  ...cambios,
});
const conIncluidos = (...nombres: string[]) =>
  noche(0, { conceptos: [cobrado(), ...nombres.map(incluido)] });

function armar(noches: readonly NocheDeAlojamiento[], mostrarDescuento = false) {
  const r = renglonesDeAlojamiento(noches, { mostrarDescuento });
  if (!r.ok) throw new Error(r.error.codigo);
  return r.valor.renglones;
}
const textos = (noches: readonly NocheDeAlojamiento[]) => armar(noches).map((r) => r.descripcion);
const error = (noches: readonly NocheDeAlojamiento[]) => {
  const r = renglonesDeAlojamiento(noches, { mostrarDescuento: false });
  return r.ok ? null : r.error;
};
const BASE = "Noche de alojamiento, 1 habitación tipo Doble, del 24/12 al 25/12/2026";

describe("lo incluido: orden estable y sin espacios de más", () => {
  it("la merienda va entre el almuerzo y la cena", () => {
    expect(textos([conIncluidos("Cena", "Merienda")])).toEqual([`${BASE}, con merienda y cena`]);
  });

  it("los espacios no cambian el lugar, el texto ni duplican", () => {
    expect(textos([conIncluidos("Cena", "  Desayuno  ", "Desayuno")])).toEqual([
      `${BASE}, con desayuno y cena`,
    ]);
  });

  it("el mismo nombre con otra escritura queda una vez, igual en cualquier orden de carga", () => {
    for (const nombres of [
      ["Desayuno", "DESAYUNO"],
      ["DESAYUNO", "Desayuno"],
    ]) {
      expect(textos([conIncluidos(...nombres)])).toEqual([`${BASE}, con desayuno`]);
    }
  });
});

describe("el tipo de habitación y el largo del renglón", () => {
  it("los espacios de más del nombre del tipo no llegan a la factura ni separan renglones", () => {
    const noches = [
      noche(0, { tipoVendido: "  Doble   Superior " }),
      noche(1, { tipoVendido: "  Doble   Superior " }),
    ];
    expect(textos(noches)).toEqual([
      "Noche de alojamiento, 1 habitación tipo Doble Superior, del 24/12 al 26/12/2026",
    ]);
    expect(textos([noche(0), noche(1, { tipoVendido: "Doble " })])).toHaveLength(1);
  });

  const relleno = (largoFinal: number) => "x".repeat(largoFinal - `${BASE}, con `.length);

  it("justo en el tope entra entero; si ni la primera palabra del tipo entra, no se arma", () => {
    const justo = relleno(LIMITES_DE_COMPROBANTE.descripcion);
    expect(textos([conIncluidos(justo)])[0]).toHaveLength(LIMITES_DE_COMPROBANTE.descripcion);
    expect(error([conIncluidos(`${justo}x`)])).toEqual({
      codigo: "NOMBRE_DEL_TIPO_DEMASIADO_LARGO",
    });
  });
});

describe("orden de los renglones y fechas", () => {
  it("dos tipos la misma noche salen en el mismo orden, se carguen como se carguen", () => {
    const doble = noche(0, { habitacionId: "h1" });
    const single = noche(0, { habitacionId: "h2", tipoVendido: "Single" });
    const triple = noche(0, { habitacionId: "h3", tipoVendido: "Triple" });
    const esperado = ["Doble", "Single", "Triple"];
    for (const noches of [
      [doble, single, triple],
      [triple, single, doble],
      [single, triple, doble],
    ]) {
      expect(textos(noches).map((t) => esperado.find((n) => t.includes(n)))).toEqual(esperado);
    }
  });

  it("cada renglón dice desde y hasta (el día en que termina la última noche)", () => {
    const [r] = armar([noche(0), noche(1)]);
    expect([r!.desde, r!.hasta]).toEqual([dia(0), dia(2)]);
  });

  it("las noches no utilizadas se juntan aunque tuvieran incluidos distintos", () => {
    const noches = [
      { ...conIncluidos("Desayuno"), noDormida: true },
      noche(1, { noDormida: true }),
    ];
    expect(textos(noches)).toEqual([
      "Noche reservada y no utilizada, 1 habitación tipo Doble, del 24/12 al 26/12/2026",
    ]);
  });
});

describe("topes y entradas que no se pueden facturar", () => {
  it("una lista igual a lo cobrado no es descuento ni parte el renglón", () => {
    const renglones = armar([noche(0, { precioDeLista: pesos("100.00") }), noche(1)], true);
    expect(renglones).toHaveLength(1);
    expect(renglones[0]!.precioDeLista).toBeNull();
    expect(precioUnitarioATexto(renglones[0]!.precioUnitario)).toBe("100.000000");
  });

  it("el máximo de renglones entra justo", () => {
    const noches = Array.from({ length: LIMITES_DE_COMPROBANTE.renglones }, (_, i) => noche(i * 2));
    expect(armar(noches)).toHaveLength(LIMITES_DE_COMPROBANTE.renglones);
  });

  it("sin conceptos, o con alguno negativo, es un importe inválido", () => {
    const invalido = { codigo: "IMPORTE_INVALIDO" };
    expect(error([noche(0, { conceptos: [] })])).toEqual(invalido);
    expect(error([noche(0, { conceptos: [cobrado(), cobrado("-1.00")] })])).toEqual(invalido);
  });
});

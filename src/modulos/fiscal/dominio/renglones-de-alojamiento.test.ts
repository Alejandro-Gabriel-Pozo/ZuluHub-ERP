import { describe, expect, it } from "vitest";
import { cantidadATexto } from "../../../primitivas/cantidad/cantidad";
import { importeATexto, importeDesdeTexto, type Importe } from "../../../primitivas/dinero/importe";
import type { CodigoDeAlicuota } from "./alicuota";
import { ARS } from "../../../primitivas/dinero/moneda";
import { precioUnitarioATexto } from "../../../primitivas/dinero/precio-unitario";
import { POLITICA_VIGENTE } from "../../../primitivas/dinero/redondeo";
import { fechaDeNumeroDeDia, numeroDeDiaCivil } from "../../../primitivas/tiempo/dias";
import { calcularRenglones } from "./calculo-de-renglones";
import { calcularComprobante } from "./comprobante";
import { LIMITES_DE_COMPROBANTE } from "./comprobante-nuevo";
import { precioUnitarioImpreso } from "./precio-neto-impreso";
import {
  fraseDeHabitaciones,
  renglonesDeAlojamiento,
  type ConceptoDeLaNoche,
  type NocheDeAlojamiento,
} from "./renglones-de-alojamiento";

type Cambios = Partial<NocheDeAlojamiento> & {
  importe?: Importe;
  alicuota?: CodigoDeAlicuota;
  incluidos?: readonly string[];
};
/** `dia` cuenta desde el 24/12/2026. Un alojamiento más un concepto en cero por cada incluido. */
const noche = (dia: number, cambios: Cambios = {}): NocheDeAlojamiento => {
  const {
    importe = importeDesdeTexto(ARS, "100.00"),
    alicuota = "21",
    incluidos = ["Desayuno"],
    ...resto
  } = cambios;
  return {
    habitacionId: "h1",
    noche: fechaDeNumeroDeDia(numeroDeDiaCivil(2026, 12, 24) + dia),
    tipoVendido: "Doble",
    tipoDeLaHabitacion: null,
    tipoElegido: null,
    conceptos: [
      { nombre: "Alojamiento", importe, alicuota, incluido: false },
      ...incluidos.map((nombre) => ({
        nombre,
        importe: importeDesdeTexto(ARS, "0"),
        alicuota,
        incluido: true,
      })),
    ],
    noDormida: false,
    precioDeLista: null,
    ...resto,
  };
};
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
      [
        "Noche de alojamiento, 1 habitación tipo Doble, del 24/12 al 26/12/2026, con desayuno",
        "2.0000",
        "100.000000",
      ],
    ]);
  });

  it("dos habitaciones iguales: cantidad = habitaciones × noches", () => {
    const dos = [0, 1].flatMap((d) => [noche(d), noche(d, { habitacionId: "h2" })]);
    expect(textos(dos)).toEqual([
      "Noche de alojamiento, 2 habitaciones tipo Doble, del 24/12 al 26/12/2026, con desayuno",
    ]);
    expect(cantidadATexto(armar(dos).renglones[0]!.cantidad)).toBe("4.0000");
  });

  it("incluidos: ninguno, dos y tres", () => {
    expect(textos([noche(0, { incluidos: [] })])).toEqual([
      "Noche de alojamiento, 1 habitación tipo Doble, del 24/12 al 25/12/2026",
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
      "Noche de alojamiento, 1 habitación tipo Doble, del 24/12 al 25/12/2026, con desayuno",
      "Noche de alojamiento, 1 habitación tipo Doble, del 26/12 al 27/12/2026, con desayuno",
    ]);
  });

  it("noche cobrada y no dormida: texto propio, sin incluidos, aparte", () => {
    expect(textos([noche(0, { noDormida: true })])).toEqual([
      "Noche reservada y no utilizada, 1 habitación tipo Doble, del 24/12 al 25/12/2026",
    ]);
    expect(textos([noche(0), noche(1, { noDormida: true })])).toHaveLength(2);
  });

  it("de un año a otro van las dos fechas completas", () => {
    expect(textos([noche(7), noche(8)])[0]).toContain("del 31/12/2026 al 02/01/2027");
  });

  it("la frase de la habitación: siempre con la cantidad y el nombre sin tocar", () => {
    expect(fraseDeHabitaciones(1, "Doble")).toBe("1 habitación tipo Doble");
    expect(fraseDeHabitaciones(2, "Suite con vista")).toBe("2 habitaciones tipo Suite con vista");
  });
});

describe("renglones del alojamiento: plata y datos", () => {
  it("la suma de los renglones es el total, con el reparto guardado de $200.000 en 3 noches (resto en la última, D-30)", () => {
    const noches = ["66666.66", "66666.66", "66666.68"].map((m, d) =>
      noche(d, { importe: pesos(m) }),
    );
    const armado = armar(noches);
    expect(
      armado.renglones.map((r) => [
        cantidadATexto(r.cantidad),
        precioUnitarioATexto(r.precioUnitario),
      ]),
    ).toEqual([
      ["2.0000", "66666.660000"],
      ["1.0000", "66666.680000"],
    ]);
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

  it("2 habitaciones una noche y 1 la siguiente: dos renglones, no se funden", () => {
    expect(resumen([noche(0), noche(0, { habitacionId: "h2" }), noche(1)])).toEqual([
      [
        "Noche de alojamiento, 2 habitaciones tipo Doble, del 24/12 al 25/12/2026, con desayuno",
        "2.0000",
        "100.000000",
      ],
      [
        "Noche de alojamiento, 1 habitación tipo Doble, del 25/12 al 26/12/2026, con desayuno",
        "1.0000",
        "100.000000",
      ],
    ]);
  });

  it("alícuotas distintas separan renglón", () => {
    const armado = armar([noche(0), noche(1, { alicuota: "10.5" })]);
    expect(armado.renglones.map((r) => r.alicuota)).toEqual(["21", "10.5"]);
  });

  it("$200.000 en 3 noches: letra A imprime el neto derivado y la B el precio con IVA; el total no cambia", () => {
    const noches = ["66666.66", "66666.66", "66666.68"].map((m, d) =>
      noche(d, { importe: pesos(m) }),
    );
    const datos = armar(noches).renglones.map((r) => ({
      descripcion: r.descripcion,
      cantidad: r.cantidad,
      precioUnitario: r.precioUnitario,
      descuento: null,
      alicuota: r.alicuota,
      unidad: null,
      codigo: null,
    }));
    const calculo = calcularRenglones(ARS, datos, "IVA_INCLUIDO", POLITICA_VIGENTE);
    if (!calculo.ok) throw new Error(calculo.error);
    const calculados = datos.map((d, i) => ({ ...d, importe: calculo.valor.renglones[i]! }));
    expect(calculados.map((r) => importeATexto(r.importe))).toEqual(["133333.32", "66666.68"]);
    expect(importeATexto(calculo.valor.total)).toBe("200000.00");
    expect(importeATexto(calculo.valor.neto)).toBe("165289.26");
    expect(importeATexto(calculo.valor.iva)).toBe("34710.74");
    expect(calculados.map((r) => precioUnitarioImpreso(r, true))).toEqual([
      "55096.413200",
      "55096.429800",
    ]);
    expect(calculados.map((r) => precioUnitarioImpreso(r, false))).toEqual([
      "66666.660000",
      "66666.680000",
    ]);
  });

  it("descuento: solo si se pide y la lista supera lo cobrado; es un dato, no cambia el total", () => {
    const noches = [noche(0, { precioDeLista: pesos("120.00") }), noche(1)];
    expect(armar(noches).renglones).toHaveLength(1);
    const conDescuento = armar(noches, true);
    expect(
      conDescuento.renglones.map((r) => r.descuentoPorNoche && importeATexto(r.descuentoPorNoche)),
    ).toEqual(["20.00", null]);
    expect(importeATexto(conDescuento.total)).toBe("200.00");
    const calculo = calcularRenglones(
      ARS,
      conDescuento.renglones.map((r) => ({
        cantidad: r.cantidad,
        precioUnitario: r.precioUnitario,
        descuento: null,
        alicuota: r.alicuota,
      })),
      "IVA_INCLUIDO",
      POLITICA_VIGENTE,
    );
    expect(calculo.ok && importeATexto(calculo.valor.total)).toBe("200.00");
    expect(
      armar([noche(0, { precioDeLista: pesos("90.00") })], true).renglones[0]!.precioDeLista,
    ).toBeNull();
  });

  it("varios productos en la noche: se suman; con IVA distinto no se arma y dice cuántas noches", () => {
    const concepto = (nombre: string, monto: string, alicuota: CodigoDeAlicuota) => ({
      nombre,
      importe: pesos(monto),
      alicuota,
      incluido: false,
    });
    const igual = noche(0, {
      conceptos: [concepto("Alojamiento", "90.00", "21"), concepto("Suplemento", "10.50", "21")],
    });
    expect(importeATexto(armar([igual]).total)).toBe("100.50");
    const mixta = (dia: number) =>
      noche(dia, {
        conceptos: [concepto("Alojamiento", "90.00", "21"), concepto("Desayuno", "10.00", "10.5")],
      });
    expect(codigo([mixta(0), mixta(1), noche(2)])).toEqual({
      codigo: "ALICUOTAS_DISTINTAS_EN_LA_NOCHE",
      noches: 2,
    });
    // Lo incluido en cero no genera IVA: no frena, va primero en la lista y la noche usa la alícuota de lo cobrado.
    const incluidoConOtroIva = noche(0, {
      conceptos: [
        { ...concepto("Desayuno", "0", "10.5"), incluido: true },
        concepto("Alojamiento", "90.00", "21"),
      ],
    });
    expect(armar([incluidoConOtroIva]).renglones.map((r) => r.alicuota)).toEqual(["21"]);
  });

  it("incluidos: una vez cada uno (adulto y menor) y en orden estable", () => {
    const [texto] = textos([
      noche(0, { incluidos: ["Cochera", "Cena", "desayuno", "Desayuno", "Bata"] }),
    ]);
    expect(texto).toMatch(/, con desayuno, cena, bata y cochera$/);
  });

  it("rechaza lo que no se puede facturar", () => {
    expect(codigo([])).toEqual({ codigo: "SIN_NOCHES_A_FACTURAR" });
    expect(codigo([noche(0), noche(0)])).toEqual({ codigo: "NOCHE_REPETIDA" });
    const muchas = Array.from({ length: 201 }, (_, i) => noche(i * 2));
    expect(codigo(muchas)).toEqual({ codigo: "DEMASIADOS_RENGLONES" });
  });
});

/** Los bordes del armado: orden estable, espacios de más, largo justo, topes y entradas que no se pueden facturar. */
describe("renglones del alojamiento: los bordes", () => {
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
    tipoDeLaHabitacion: null,
    tipoElegido: null,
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

    it("justo en el tope entra entero y no se informa nada", () => {
      const justo = relleno(LIMITES_DE_COMPROBANTE.descripcion);
      const r = renglonesDeAlojamiento([conIncluidos(justo)], { mostrarDescuento: false });
      expect(r.ok && r.valor.renglones[0]!.descripcion).toHaveLength(
        LIMITES_DE_COMPROBANTE.descripcion,
      );
      expect(r.ok && r.valor.nombresAcortados).toEqual([]);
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
      const noches = Array.from({ length: LIMITES_DE_COMPROBANTE.renglones }, (_, i) =>
        noche(i * 2),
      );
      expect(armar(noches)).toHaveLength(LIMITES_DE_COMPROBANTE.renglones);
    });

    it("sin conceptos, o con alguno negativo, es un importe inválido", () => {
      const invalido = { codigo: "IMPORTE_INVALIDO" };
      expect(error([noche(0, { conceptos: [] })])).toEqual(invalido);
      expect(error([noche(0, { conceptos: [cobrado(), cobrado("-1.00")] })])).toEqual(invalido);
    });
  });
});

describe("renglones del alojamiento: el tipo no traba y nunca se cambia en silencio", () => {
  const armarTodo = (
    noches: readonly NocheDeAlojamiento[],
    nombresEnEstaFactura?: ReadonlyMap<string, string>,
  ) => {
    const r = renglonesDeAlojamiento(noches, {
      mostrarDescuento: false,
      ...(nombresEnEstaFactura === undefined ? {} : { nombresEnEstaFactura }),
    });
    if (!r.ok) throw new Error(r.error.codigo);
    return r.valor;
  };

  it("vendida single y asignada doble: dice single y no avisa", () => {
    const r = armarTodo([noche(0, { tipoVendido: "Single", tipoDeLaHabitacion: "Doble" })]);
    expect(r.renglones[0]!.descripcion).toContain("habitación tipo Single,");
    expect(r.tipoTomadoDeLaHabitacion).toEqual([]);
  });

  it("sin tipo vendido usa el de la habitación de ESA noche y lo informa", () => {
    const r = armarTodo([
      noche(0, { tipoVendido: null, tipoDeLaHabitacion: "Doble" }),
      noche(1, { tipoVendido: " ", tipoDeLaHabitacion: "Triple" }),
    ]);
    expect(r.renglones.map((x) => x.descripcion)).toEqual([
      expect.stringContaining("habitación tipo Doble, del 24/12 al 25/12/2026"),
      expect.stringContaining("habitación tipo Triple, del 25/12 al 26/12/2026"),
    ]);
    expect(r.tipoTomadoDeLaHabitacion.map((n) => n.tipo)).toEqual(["Doble", "Triple"]);
    expect(r.sinTipo).toEqual([]);
  });

  it("lo elegido al facturar manda sobre lo vendido y la habitación", () => {
    const r = armarTodo([
      noche(0, { tipoVendido: "Single", tipoDeLaHabitacion: "Doble", tipoElegido: "Triple" }),
    ]);
    expect(r.renglones[0]!.descripcion).toContain("habitación tipo Triple,");
  });

  it("sin vendido ni habitación: «Noche de alojamiento» con fechas e incluidos, y lo informa", () => {
    const sin = { tipoVendido: null };
    const r = armarTodo([noche(0, sin), noche(1, sin), noche(0, { ...sin, habitacionId: "h2" })]);
    expect(r.renglones.map((x) => x.descripcion)).toContain(
      "Noche de alojamiento, del 24/12 al 25/12/2026, con desayuno",
    );
    expect(r.sinTipo).toHaveLength(3);
    const noUsada = armarTodo([noche(0, { ...sin, noDormida: true })]);
    expect(noUsada.renglones[0]!.descripcion).toBe(
      "Noche reservada y no utilizada, del 24/12 al 25/12/2026",
    );
  });

  const largo = "Doble ".repeat(13).trim();
  const incluidos = ["Desayuno buffet con productos regionales de la zona y del valle"];

  it("el nombre que no entra se acorta por palabras y se informa; fechas e incluidos quedan", () => {
    const r = armarTodo([noche(0, { tipoVendido: largo, incluidos })]);
    const texto = r.renglones[0]!.descripcion;
    expect(texto.length).toBeLessThanOrEqual(200);
    expect(texto).toContain("del 24/12 al 25/12/2026, con desayuno buffet");
    expect(texto).toMatch(/del valle$/);
    expect(r.nombresAcortados.map((n) => n.completo)).toEqual([largo]);
    expect(r.nombresAcortados[0]!.enElRenglon).toMatch(/^Doble( Doble)*$/);
  });

  it("si no entra ni una palabra del tipo, sale sin el tipo y se informa", () => {
    const enormes = ["x".repeat(130)];
    const tipo = "Suite".repeat(12);
    const r = armarTodo([noche(0, { tipoVendido: tipo, incluidos: enormes })]);
    expect(r.renglones[0]!.descripcion).toBe(
      `Noche de alojamiento, del 24/12 al 25/12/2026, con ${enormes[0]!}`,
    );
    expect(r.nombresAcortados).toEqual([{ completo: tipo, enElRenglon: null }]);
  });

  it("si ni sin el tipo entra, no se arma", () => {
    const r = renglonesDeAlojamiento([noche(0, { incluidos: ["x".repeat(200)] })], {
      mostrarDescuento: false,
    });
    expect(r).toEqual({ ok: false, error: { codigo: "RENGLON_DEMASIADO_LARGO" } });
  });

  it("el nombre acortado a mano vale para esta factura; uno inválido se rechaza", () => {
    const noches = [noche(0, { tipoVendido: largo, incluidos })];
    const r = armarTodo(noches, new Map([[largo, "Doble"]]));
    expect(r.renglones[0]!.descripcion).toContain("habitación tipo Doble, del");
    expect(r.nombresAcortados).toEqual([]);
    const mal = renglonesDeAlojamiento(noches, {
      mostrarDescuento: false,
      nombresEnEstaFactura: new Map([[largo, "  "]]),
    });
    expect(mal).toEqual({ ok: false, error: { codigo: "NOMBRE_DEL_TIPO_INVALIDO" } });
  });
});

describe("renglones del alojamiento: nombres con espacios de más y datos que no valen", () => {
  it("los espacios repetidos del tipo y los bordes de lo incluido no llegan al texto", () => {
    expect(
      textos([noche(0, { tipoVendido: "  Doble   Superior  ", incluidos: ["  Desayuno  "] })]),
    ).toStrictEqual([
      "Noche de alojamiento, 1 habitación tipo Doble Superior, del 24/12 al 25/12/2026, con desayuno",
    ]);
  });

  it("una noche sin tipo se informa con su habitación y su día", () => {
    const sinNada = noche(0, { tipoVendido: null });
    expect(armar([sinNada]).sinTipo).toStrictEqual([{ habitacionId: "h1", noche: sinNada.noche }]);
  });

  it("un importe en otra moneda no se factura", () => {
    const enDolares = { ...pesos("100.00"), moneda: "USD" } as unknown as Importe;
    expect(codigo([noche(0, { importe: enDolares })])).toStrictEqual({
      codigo: "IMPORTE_INVALIDO",
    });
  });
});

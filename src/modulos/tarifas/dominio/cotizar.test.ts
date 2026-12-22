import { describe, expect, it } from "vitest";
import {
  cotizar,
  COBRO_DE_LA_CLAVE,
  MAXIMO_DE_NOCHES,
  type ConceptoVigente,
  type PedidoDeCotizacion,
  type ReglaVigente,
  type TarifaParaCotizar,
  type ValorVigente,
} from "./cotizar";

/**
 * `cotizar` (T2 de Reservas, DEC-RES-051 a 053 y 067): el precio de cada noche y producto, puro. Grupo de mutación DINERO_EXACTO (100 %): cada regla de selección y de cálculo tiene un caso
 * que la distingue. Las fechas: el 2027-01-01 es viernes (5), el 02 sábado (6) y el 03 domingo (7).
 */

const ENERO = { id: "p-enero", desde: "2027-01-01", hasta: "2027-02-01" };
const FEBRERO = { id: "p-febrero", desde: "2027-02-01", hasta: "2027-03-01" };

const valor = (d: Partial<ValorVigente> = {}): ValorVigente => ({
  id: "v-doble",
  periodoId: ENERO.id,
  categoriaId: "doble",
  productoId: "alojamiento",
  clave: "ADULTOS",
  adultos: 2,
  armadoId: null,
  importe: "70000.00",
  ...d,
});

const regla = (d: Partial<ReglaVigente> = {}): ReglaVigente => ({
  id: "r-sabado",
  periodoId: ENERO.id,
  cuando: "DIA_DE_SEMANA",
  diaDeSemana: 6,
  productoId: "alojamiento",
  categoriaId: null,
  clave: null,
  adultos: null,
  armadoId: null,
  tipo: "PORCENTAJE",
  valor: "15",
  ...d,
});

const concepto = (d: Partial<ConceptoVigente> = {}): ConceptoVigente => ({
  productoId: "alojamiento",
  rol: "BASE",
  cobro: "POR_CANTIDAD_DE_ADULTOS",
  incluido: false,
  ...d,
});

/** Cada producto con precio, como concepto BASE de la forma de su clave: lo que las pruebas de precios no necesitan repetir. */
const conceptosDe = (valores: readonly ValorVigente[]): ConceptoVigente[] => [
  ...new Map(
    valores.map((v) => {
      const cobro = COBRO_DE_LA_CLAVE[v.clave];
      return [`${v.productoId}|${cobro}`, concepto({ productoId: v.productoId, cobro })] as const;
    }),
  ).values(),
];

const tarifa = (d: Partial<TarifaParaCotizar> = {}): TarifaParaCotizar => ({
  id: "t-rack",
  pausada: false,
  redondeo: "1000",
  periodos: [ENERO, FEBRERO],
  valores: [valor()],
  conceptos: conceptosDe(d.valores ?? [valor()]),
  reglas: [],
  ...d,
});

const pedido = (d: Partial<PedidoDeCotizacion> = {}): PedidoDeCotizacion => ({
  categoriaId: "doble",
  entrada: "2027-01-04",
  salida: "2027-01-07",
  adultos: 2,
  menores: 0,
  armadoId: null,
  feriados: [],
  ...d,
});

/** Los renglones en forma corta: noche, producto, cantidad, unitario, importe, regla y origen. */
const corto = (t: TarifaParaCotizar, p: PedidoDeCotizacion) => {
  const r = cotizar(t, p);
  if (!r.ok) return r.error;
  return {
    total: r.valor.total,
    renglones: r.valor.renglones.map((x) => [
      x.noche,
      x.productoId,
      x.cantidad,
      x.importeUnitario,
      x.importe,
      x.reglaId,
      x.origen,
    ]),
  };
};

describe("cotizar: la base", () => {
  it("un renglón por noche con el valor del tipo y la ocupación; el día de salida no se cobra", () => {
    const r = cotizar(tarifa(), pedido());
    expect(r.ok && r.valor).toEqual({
      total: "210000.00",
      renglones: ["2027-01-04", "2027-01-05", "2027-01-06"].map((noche) => ({
        noche,
        productoId: "alojamiento",
        clave: "ADULTOS",
        cantidad: 1,
        importeUnitario: "70000.00",
        importe: "70000.00",
        periodoId: ENERO.id,
        valorId: "v-doble",
        reglaId: null,
        origen: "BASE",
      })),
    });
  });

  it("cruza dos períodos: cada noche toma el valor de su período", () => {
    const t = tarifa({
      valores: [valor(), valor({ id: "v-feb", periodoId: FEBRERO.id, importe: "90000.00" })],
    });
    const r = cotizar(t, pedido({ entrada: "2027-01-31", salida: "2027-02-02" }));
    expect(r.ok && r.valor.renglones.map((x) => [x.noche, x.valorId, x.periodoId])).toEqual([
      ["2027-01-31", "v-doble", ENERO.id],
      ["2027-02-01", "v-feb", FEBRERO.id],
    ]);
    expect(r.ok && r.valor.total).toBe("160000.00");
  });

  it("la cantidad de adultos elige el valor: 1 adulto 130 y 2 adultos 140 son dos precios totales (D-11)", () => {
    const t = tarifa({
      valores: [
        valor({ id: "v-1", adultos: 1, importe: "130.00" }),
        valor({ id: "v-2", importe: "140.00" }),
      ],
    });
    expect(corto(t, pedido({ adultos: 1, salida: "2027-01-05" }))).toEqual({
      total: "130.00",
      renglones: [["2027-01-04", "alojamiento", 1, "130.00", "130.00", null, "BASE"]],
    });
    expect(corto(t, pedido({ adultos: 2, salida: "2027-01-05" }))).toEqual({
      total: "140.00",
      renglones: [["2027-01-04", "alojamiento", 1, "140.00", "140.00", null, "BASE"]],
    });
  });

  it("un régimen: un renglón por producto y por noche, ordenados por producto", () => {
    const t = tarifa({
      valores: [valor({ id: "v-desayuno", productoId: "desayuno", importe: "8000.00" }), valor()],
    });
    expect(corto(t, pedido({ salida: "2027-01-05" }))).toEqual({
      total: "78000.00",
      renglones: [
        ["2027-01-04", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"],
        ["2027-01-04", "desayuno", 1, "8000.00", "8000.00", null, "BASE"],
      ],
    });
  });

  it("menores: el valor por menor × menores, con su producto; sin menores no aparece", () => {
    const t = tarifa({
      valores: [
        valor(),
        valor({
          id: "v-menor",
          productoId: "suplemento",
          clave: "MENOR",
          adultos: null,
          importe: "15000.50",
        }),
      ],
    });
    expect(corto(t, pedido({ menores: 3, salida: "2027-01-05" }))).toEqual({
      total: "115001.50",
      renglones: [
        ["2027-01-04", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"],
        ["2027-01-04", "suplemento", 3, "15000.50", "45001.50", null, "BASE"],
      ],
    });
    expect(corto(t, pedido({ menores: 0, salida: "2027-01-05" }))).toEqual({
      total: "70000.00",
      renglones: [["2027-01-04", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"]],
    });
  });

  it("varios productos por menor salen ordenados por producto", () => {
    const t = tarifa({
      valores: [
        valor(),
        valor({ id: "m-z", productoId: "z-cuna", clave: "MENOR", adultos: null, importe: "1.00" }),
        valor({
          id: "m-a",
          productoId: "a-suplemento",
          clave: "MENOR",
          adultos: null,
          importe: "2.00",
        }),
      ],
    });
    const r = cotizar(t, pedido({ menores: 1, salida: "2027-01-05" }));
    expect(r.ok && r.valor.renglones.map((x) => x.productoId)).toEqual([
      "alojamiento",
      "a-suplemento",
      "z-cuna",
    ]);
  });
});

describe("cotizar: nunca inventa un precio (SIN_VALOR con todas las noches)", () => {
  it("sin período: nombra cada noche que cae fuera", () => {
    const t = tarifa({ periodos: [ENERO] });
    expect(cotizar(t, pedido({ entrada: "2027-01-31", salida: "2027-02-03" }))).toEqual({
      ok: false,
      error: {
        codigo: "SIN_VALOR",
        noches: [
          { noche: "2027-02-01", motivo: "SIN_PERIODO" },
          { noche: "2027-02-02", motivo: "SIN_PERIODO" },
        ],
      },
    });
  });

  it("el período empieza en su «desde» y termina antes de su «hasta»", () => {
    const t = tarifa({ periodos: [{ id: ENERO.id, desde: "2027-01-02", hasta: "2027-01-03" }] });
    const r = cotizar(t, pedido({ entrada: "2027-01-01", salida: "2027-01-04" }));
    expect(!r.ok && r.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [
        { noche: "2027-01-01", motivo: "SIN_PERIODO" },
        { noche: "2027-01-03", motivo: "SIN_PERIODO" },
      ],
    });
  });

  it("un tipo sin valores en el período, o con valores solo en otro período", () => {
    const sinTipo = cotizar(tarifa(), pedido({ categoriaId: "suite", salida: "2027-01-05" }));
    expect(!sinTipo.ok && sinTipo.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-04", motivo: "SIN_VALOR_PARA_EL_TIPO" }],
    });
    const enOtro = cotizar(
      tarifa({ valores: [valor({ periodoId: FEBRERO.id })] }),
      pedido({ salida: "2027-01-05" }),
    );
    expect(!enOtro.ok && enOtro.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-04", motivo: "SIN_VALOR_PARA_EL_TIPO" }],
    });
  });

  it("solo valores por menor no alcanzan para cotizar la habitación", () => {
    const t = tarifa({ valores: [valor({ clave: "MENOR", adultos: null })] });
    const r = cotizar(t, pedido({ menores: 1, salida: "2027-01-05" }));
    expect(!r.ok && r.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-04", motivo: "SIN_CONCEPTO_BASE" }],
    });
  });

  it("falta la ocupación pedida (en cualquiera de los productos del régimen)", () => {
    const soloDoble = cotizar(tarifa(), pedido({ adultos: 3, salida: "2027-01-05" }));
    expect(!soloDoble.ok && soloDoble.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-04", motivo: "SIN_VALOR_PARA_LA_OCUPACION" }],
    });
    const t = tarifa({
      valores: [
        valor({ id: "a1", adultos: 1 }),
        valor({ id: "a2" }),
        valor({ id: "d2", productoId: "desayuno" }),
      ],
    });
    const r = cotizar(t, pedido({ adultos: 1, salida: "2027-01-05" }));
    expect(!r.ok && r.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-04", motivo: "SIN_VALOR_PARA_LA_OCUPACION" }],
    });
  });

  it("con menores y sin valor por menor (DEC-RES-051)", () => {
    const r = cotizar(tarifa(), pedido({ menores: 1, salida: "2027-01-05" }));
    expect(!r.ok && r.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-04", motivo: "SIN_VALOR_PARA_MENORES" }],
    });
  });

  it("un valor por menor de otro tipo no sirve", () => {
    const t = tarifa({
      valores: [valor(), valor({ id: "m", categoriaId: "suite", clave: "MENOR", adultos: null })],
    });
    const r = cotizar(t, pedido({ menores: 1, salida: "2027-01-05" }));
    expect(!r.ok && r.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-04", motivo: "SIN_VALOR_PARA_MENORES" }],
    });
  });

  it("junta las noches que fallan por motivos distintos", () => {
    const t = tarifa({
      periodos: [ENERO, { id: "p-feb2", desde: "2027-02-01", hasta: "2027-02-02" }],
    });
    const r = cotizar(t, pedido({ entrada: "2027-01-31", salida: "2027-02-03" }));
    expect(!r.ok && r.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [
        { noche: "2027-02-01", motivo: "SIN_VALOR_PARA_EL_TIPO" },
        { noche: "2027-02-02", motivo: "SIN_PERIODO" },
      ],
    });
  });
});

describe("cotizar: reglas por día y feriado (DEC-RES-052 y 053)", () => {
  // Sábado 2027-01-02, viernes 01 y domingo 03.
  const finde = pedido({ entrada: "2027-01-01", salida: "2027-01-04" });

  it("el porcentaje del sábado redondea al paso de la tarifa (mitad sube) y no toca los otros días", () => {
    expect(corto(tarifa({ reglas: [regla()] }), finde)).toEqual({
      total: "221000.00",
      renglones: [
        ["2027-01-01", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"],
        ["2027-01-02", "alojamiento", 1, "81000.00", "81000.00", "r-sabado", "DIA_DE_SEMANA"],
        ["2027-01-03", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"],
      ],
    });
    // Con paso 100 el 15 % queda exacto (80.500).
    const r = cotizar(tarifa({ reglas: [regla()], redondeo: "100" }), finde);
    expect(r.ok && r.valor.renglones[1]?.importe).toBe("80500.00");
  });

  it("el feriado le gana al día de la semana, y solo vale en una fecha que es feriado", () => {
    const reglas = [
      regla(),
      regla({
        id: "r-feriado",
        cuando: "FERIADO",
        diaDeSemana: null,
        tipo: "SUMA_FIJA",
        valor: "5000",
      }),
    ];
    expect(corto(tarifa({ reglas }), { ...finde, feriados: ["2027-01-02", "2027-01-03"] })).toEqual(
      {
        total: "220000.00",
        renglones: [
          ["2027-01-01", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"],
          ["2027-01-02", "alojamiento", 1, "75000.00", "75000.00", "r-feriado", "FERIADO"],
          ["2027-01-03", "alojamiento", 1, "75000.00", "75000.00", "r-feriado", "FERIADO"],
        ],
      },
    );
    // Un feriado sin regla de feriado deja mandar al día de la semana.
    const r = cotizar(tarifa({ reglas: [regla()] }), { ...finde, feriados: ["2027-01-02"] });
    expect(r.ok && r.valor.renglones[1]?.reglaId).toBe("r-sabado");
  });

  it("la más específica gana: tipo > ocupación > cantidad de adultos", () => {
    const general = regla({ id: "general", valor: "10" });
    const deOcupacion = regla({ id: "ocupacion", clave: "ADULTOS", valor: "20" });
    const deAdultos = regla({ id: "adultos", clave: "ADULTOS", adultos: 2, valor: "30" });
    const delTipo = regla({ id: "tipo", categoriaId: "doble", valor: "40" });
    const sabado = pedido({ entrada: "2027-01-02", salida: "2027-01-03" });
    const gana = (reglas: ReglaVigente[]) => {
      const r = cotizar(tarifa({ reglas }), sabado);
      return r.ok ? r.valor.renglones[0]?.reglaId : r.error;
    };
    expect(gana([general, deOcupacion])).toBe("ocupacion");
    expect(gana([deOcupacion, general])).toBe("ocupacion");
    expect(gana([deOcupacion, deAdultos])).toBe("adultos");
    expect(gana([deAdultos, deOcupacion])).toBe("adultos");
    expect(gana([deAdultos, delTipo])).toBe("tipo");
    expect(gana([delTipo, deAdultos])).toBe("tipo");
    expect(gana([general, deOcupacion, deAdultos, delTipo])).toBe("tipo");
  });

  it("una regla solo alcanza su período, su producto, su tipo, su ocupación y su cantidad de adultos", () => {
    const sabado = pedido({ entrada: "2027-01-02", salida: "2027-01-03" });
    const ninguna = (r: ReglaVigente) => {
      const c = cotizar(tarifa({ reglas: [r] }), sabado);
      return c.ok ? c.valor.renglones[0]?.origen : c.error;
    };
    expect(ninguna(regla({ periodoId: FEBRERO.id }))).toBe("BASE");
    expect(ninguna(regla({ productoId: "desayuno" }))).toBe("BASE");
    expect(ninguna(regla({ categoriaId: "suite" }))).toBe("BASE");
    expect(ninguna(regla({ clave: "MENOR" }))).toBe("BASE");
    expect(ninguna(regla({ clave: "ADULTOS", adultos: 1 }))).toBe("BASE");
    expect(ninguna(regla({ diaDeSemana: 7 }))).toBe("BASE");
    expect(ninguna(regla({ categoriaId: "doble", clave: "ADULTOS", adultos: 2 }))).toBe(
      "DIA_DE_SEMANA",
    );
  });

  it("una regla de menor varía el suplemento por menor y no la habitación", () => {
    const t = tarifa({
      valores: [
        valor(),
        valor({
          id: "v-menor",
          productoId: "alojamiento",
          clave: "MENOR",
          adultos: null,
          importe: "10000.00",
        }),
      ],
      reglas: [regla({ clave: "MENOR", valor: "50", tipo: "PORCENTAJE" })],
    });
    expect(corto(t, pedido({ entrada: "2027-01-02", salida: "2027-01-03", menores: 2 }))).toEqual({
      total: "100000.00",
      renglones: [
        ["2027-01-02", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"],
        ["2027-01-02", "alojamiento", 2, "15000.00", "30000.00", "r-sabado", "DIA_DE_SEMANA"],
      ],
    });
  });

  it("suma fija y reemplazo son exactos; −100 % deja la noche en cero", () => {
    const sabado = pedido({ entrada: "2027-01-02", salida: "2027-01-03" });
    const unitario = (r: ReglaVigente) => {
      const c = cotizar(tarifa({ reglas: [r] }), sabado);
      return c.ok ? c.valor.renglones[0]?.importeUnitario : c.error;
    };
    expect(unitario(regla({ tipo: "SUMA_FIJA", valor: "1234.56" }))).toBe("71234.56");
    expect(unitario(regla({ tipo: "SUMA_FIJA", valor: "-70000" }))).toBe("0.00");
    expect(
      unitario(
        regla({
          tipo: "REEMPLAZO",
          valor: "55555.55",
          categoriaId: "doble",
          clave: "ADULTOS",
          adultos: 2,
        }),
      ),
    ).toBe("55555.55");
    expect(unitario(regla({ valor: "-100" }))).toBe("0.00");
  });

  it("una noche que da negativa no se cotiza (REGLA_NEGATIVA), aunque la otra noche esté bien", () => {
    const r = cotizar(
      tarifa({ reglas: [regla({ tipo: "SUMA_FIJA", valor: "-70000.01" })] }),
      pedido({ entrada: "2027-01-01", salida: "2027-01-03" }),
    );
    expect(!r.ok && r.error).toEqual({
      codigo: "SIN_VALOR",
      noches: [{ noche: "2027-01-02", motivo: "REGLA_NEGATIVA" }],
    });
  });

  it("una regla imposible (fuera de lo que admite la base) no se usa para cotizar: lanza", () => {
    expect(() =>
      cotizar(
        tarifa({ reglas: [regla({ valor: "1000.01" })] }),
        pedido({ entrada: "2027-01-02", salida: "2027-01-03" }),
      ),
    ).toThrow("regla r-sabado");
  });
});

describe("cotizar: lo que se rechaza antes de mirar precios", () => {
  it("una tarifa pausada no se cotiza", () => {
    expect(cotizar(tarifa({ pausada: true }), pedido())).toEqual({
      ok: false,
      error: { codigo: "TARIFA_PAUSADA" },
    });
  });

  it("personas fuera de 1 a 99 adultos y 0 a 99 menores", () => {
    for (const [adultos, menores] of [
      [0, 0],
      [100, 0],
      [1, -1],
      [1, 100],
      [1.5, 0],
      [1, 0.5],
      [Number.NaN, 0],
    ] as const) {
      expect(cotizar(tarifa(), pedido({ adultos, menores }))).toEqual({
        ok: false,
        error: { codigo: "PERSONAS_INVALIDAS" },
      });
    }
    const valores = [
      valor({ id: "v99", adultos: 99, importe: "1.00" }),
      valor({ id: "m", productoId: "s", clave: "MENOR", adultos: null, importe: "1.00" }),
    ];
    const r = cotizar(
      tarifa({ valores }),
      pedido({ adultos: 99, menores: 99, salida: "2027-01-05" }),
    );
    expect(r.ok && r.valor.total).toBe("100.00");
    const uno = cotizar(
      tarifa({ valores: [valor({ adultos: 1, importe: "1.00" })] }),
      pedido({ adultos: 1, salida: "2027-01-05" }),
    );
    expect(uno.ok && uno.valor.total).toBe("1.00");
  });

  it("noches: al menos una, fechas válidas y hasta el máximo de una estadía", () => {
    for (const [entrada, salida] of [
      ["2027-01-04", "2027-01-04"],
      ["2027-01-05", "2027-01-04"],
      ["2027-02-30", "2027-03-02"],
      ["2027-01-04", "mañana"],
    ] as const) {
      expect(cotizar(tarifa(), pedido({ entrada, salida }))).toEqual({
        ok: false,
        error: { codigo: "RANGO_DE_NOCHES_INVALIDO" },
      });
    }
    expect(MAXIMO_DE_NOCHES).toBe(366);
    const anio = { id: "p-anio", desde: "2027-01-01", hasta: "2028-01-03" };
    const t = tarifa({
      periodos: [anio],
      valores: [valor({ periodoId: anio.id, importe: "1.00" })],
    });
    const justo = cotizar(t, pedido({ entrada: "2027-01-01", salida: "2028-01-02" }));
    expect(justo.ok && justo.valor.renglones.length).toBe(366);
    expect(cotizar(t, pedido({ entrada: "2027-01-01", salida: "2028-01-03" }))).toEqual({
      ok: false,
      error: { codigo: "RANGO_DE_NOCHES_INVALIDO" },
    });
  });

  it("cruza el 29 de febrero y el fin de año sin perder ni repetir noches", () => {
    const t = tarifa({
      periodos: [{ id: "p", desde: "2027-12-01", hasta: "2028-04-01" }],
      valores: [valor({ periodoId: "p", importe: "1.00" })],
    });
    const fin = cotizar(t, pedido({ entrada: "2027-12-30", salida: "2028-01-02" }));
    expect(fin.ok && fin.valor.renglones.map((x) => x.noche)).toEqual([
      "2027-12-30",
      "2027-12-31",
      "2028-01-01",
    ]);
    const bisiesto = cotizar(t, pedido({ entrada: "2028-02-28", salida: "2028-03-01" }));
    expect(bisiesto.ok && bisiesto.valor.renglones.map((x) => x.noche)).toEqual([
      "2028-02-28",
      "2028-02-29",
    ]);
  });

  it("da lo mismo con la zona horaria de la máquina en UTC o en Tokio (fechas civiles)", () => {
    const previa = process.env["TZ"];
    const con = (tz: string) => {
      process.env["TZ"] = tz;
      return JSON.stringify(
        cotizar(
          tarifa({ reglas: [regla()] }),
          pedido({ entrada: "2027-01-01", salida: "2027-01-04" }),
        ),
      );
    };
    try {
      expect(con("UTC")).toBe(con("Asia/Tokyo"));
    } finally {
      if (previa === undefined) delete process.env["TZ"];
      else process.env["TZ"] = previa;
    }
  });
});

describe("cotizar: conceptos (DEC-RES-067)", () => {
  const sabado = pedido({ entrada: "2027-01-02", salida: "2027-01-03" });
  const lunes = pedido({ salida: "2027-01-05" });
  const habitacion = concepto();
  const desayuno = concepto({
    productoId: "desayuno",
    rol: "ADICIONAL",
    cobro: "POR_PERSONA_ADULTA",
  });
  const delDesayuno = valor({
    id: "v-d",
    productoId: "desayuno",
    clave: "ADULTO",
    adultos: null,
    importe: "5000.00",
  });
  const sinTarifa = (t: TarifaParaCotizar, p: PedidoDeCotizacion) => {
    const r = cotizar(t, p);
    return !r.ok && r.error.codigo === "SIN_VALOR" ? r.error.noches.map((n) => n.motivo) : r;
  };
  const armada = (armadoId: string, importe: string) =>
    valor({ id: `v-${armadoId}`, clave: "ARMADO", adultos: null, armadoId, importe });
  const porArmado = (d: Partial<TarifaParaCotizar> = {}) =>
    tarifa({
      conceptos: [concepto({ cobro: "POR_ARMADO" })],
      valores: [armada("single", "60000.00"), armada("doble-armado", "70000.00")],
      ...d,
    });

  it("por armado: el precio es el del armado, con cualquier cantidad de adultos", () => {
    const de = (armadoId: string, adultos: number) =>
      corto(porArmado(), { ...lunes, armadoId, adultos });
    expect(de("doble-armado", 1)).toMatchObject({ total: "70000.00" });
    expect(de("doble-armado", 2)).toMatchObject({ total: "70000.00" });
    expect(de("single", 1)).toMatchObject({ total: "60000.00" });
  });

  it("por armado: sin armado, o sin precio para ese armado, no hay tarifa", () => {
    expect(sinTarifa(porArmado(), lunes)).toEqual(["SIN_ARMADO"]);
    expect(sinTarifa(porArmado(), { ...lunes, armadoId: "triple" })).toEqual([
      "SIN_VALOR_PARA_LA_OCUPACION",
    ]);
    expect(sinTarifa(porArmado({ valores: [] }), lunes)).toEqual(["SIN_VALOR_PARA_EL_TIPO"]);
  });

  it("el armado del pedido solo filtra los precios por armado: los demás siguen contando", () => {
    const t = tarifa({
      conceptos: [habitacion, desayuno, concepto({ productoId: "cuna", cobro: "POR_MENOR" })],
      valores: [
        valor(),
        delDesayuno,
        valor({ id: "m", productoId: "cuna", clave: "MENOR", adultos: null, importe: "1000.00" }),
      ],
    });
    // Los tres precios tienen `armadoId` nulo y el pedido trae uno.
    expect(corto(t, { ...lunes, armadoId: "doble-armado", menores: 1 })).toMatchObject({
      total: "81000.00",
    });
  });

  it("por persona adulta: se multiplica por los adultos", () => {
    const t = tarifa({ conceptos: [habitacion, desayuno], valores: [valor(), delDesayuno] });
    expect(corto(t, lunes)).toEqual({
      total: "80000.00",
      renglones: [
        ["2027-01-04", "alojamiento", 1, "70000.00", "70000.00", null, "BASE"],
        ["2027-01-04", "desayuno", 2, "5000.00", "10000.00", null, "BASE"],
      ],
    });
  });

  it("un adicional que la tarifa cobra y no tiene precio para el tipo deja la noche sin tarifa, nunca se cotiza sin él", () => {
    const t = tarifa({
      conceptos: [habitacion, desayuno],
      valores: [valor(), { ...delDesayuno, categoriaId: "suite" }],
    });
    expect(sinTarifa(t, lunes)).toEqual(["SIN_VALOR_PARA_EL_TIPO"]);
  });

  it("lo que la noche no pide no necesita precio: un adicional por menor sin menores, o un producto que no es concepto", () => {
    const delMenor = concepto({ productoId: "cuna", rol: "ADICIONAL", cobro: "POR_MENOR" });
    expect(corto(tarifa({ conceptos: [habitacion, delMenor] }), lunes)).toMatchObject({
      total: "70000.00",
    });
    expect(corto(tarifa({ conceptos: [habitacion] }), lunes)).toMatchObject({ total: "70000.00" });
    const conMenor = tarifa({
      conceptos: [habitacion, concepto({ productoId: "suplemento", cobro: "POR_MENOR" }), delMenor],
      valores: [
        valor(),
        valor({ id: "m", productoId: "suplemento", clave: "MENOR", adultos: null }),
      ],
    });
    expect(sinTarifa(conMenor, { ...lunes, menores: 1 })).toEqual(["SIN_VALOR_PARA_MENORES"]);
  });

  it("un adicional con precio para otra cantidad de adultos deja la noche sin tarifa", () => {
    const t = tarifa({
      conceptos: [habitacion, concepto({ productoId: "cena", rol: "ADICIONAL" })],
      valores: [valor(), valor({ id: "c", productoId: "cena", adultos: 1 })],
    });
    expect(sinTarifa(t, lunes)).toEqual(["SIN_VALOR_PARA_LA_OCUPACION"]);
  });

  it("si falta el precio de UNO de los conceptos base, no se cobra ninguno", () => {
    const t = tarifa({ conceptos: [habitacion, concepto({ productoId: "tasa" })] });
    expect(sinTarifa(t, lunes)).toEqual(["SIN_VALOR_PARA_EL_TIPO"]);
  });

  it("sin concepto base de la habitación no se cobra un adicional solo", () => {
    const t = tarifa({ conceptos: [desayuno], valores: [valor(), delDesayuno] });
    expect(sinTarifa(t, lunes)).toEqual(["SIN_CONCEPTO_BASE"]);
  });

  it("lo cargado de un producto que no es concepto, o de otra forma de cobro, no se cobra", () => {
    const t = tarifa({ conceptos: [habitacion], valores: [valor(), delDesayuno] });
    expect(corto(t, lunes)).toMatchObject({ total: "70000.00" });
    const otraForma = tarifa({ conceptos: [concepto({ cobro: "POR_PERSONA_ADULTA" })] });
    expect(sinTarifa(otraForma, lunes)).toEqual(["SIN_VALOR_PARA_EL_TIPO"]);
  });

  it("lo incluido figura con importe cero y no suma, sin necesitar precio", () => {
    const t = tarifa({ conceptos: [habitacion, { ...desayuno, incluido: true }] });
    const r = cotizar(t, lunes);
    expect(r.ok && r.valor.total).toBe("70000.00");
    expect(r.ok && r.valor.renglones[1]).toEqual({
      noche: "2027-01-04",
      productoId: "desayuno",
      clave: "INCLUIDO",
      cantidad: 2,
      importeUnitario: "0.00",
      importe: "0.00",
      periodoId: ENERO.id,
      valorId: null,
      reglaId: null,
      origen: "BASE",
    });
  });

  it("lo incluido que no es por persona figura una vez; lo del menor, por menor y solo si hay menores", () => {
    const t = tarifa({
      conceptos: [
        habitacion,
        { ...desayuno, cobro: "POR_CANTIDAD_DE_ADULTOS", incluido: true },
        concepto({ productoId: "cuna", cobro: "POR_MENOR" }),
        concepto({ productoId: "desayuno", rol: "ADICIONAL", cobro: "POR_MENOR", incluido: true }),
      ],
      valores: [
        valor(),
        valor({ id: "m", productoId: "cuna", clave: "MENOR", adultos: null, importe: "0.00" }),
      ],
    });
    const de = (menores: number) => {
      const r = cotizar(t, { ...lunes, menores });
      return r.ok && r.valor.renglones.map((x) => [x.productoId, x.clave, x.cantidad, x.importe]);
    };
    expect(de(3)).toEqual([
      ["alojamiento", "ADULTOS", 1, "70000.00"],
      ["desayuno", "INCLUIDO", 1, "0.00"],
      ["cuna", "MENOR", 3, "0.00"],
      ["desayuno", "MENOR_INCLUIDO", 3, "0.00"],
    ]);
    expect(de(0)).toEqual([
      ["alojamiento", "ADULTOS", 1, "70000.00"],
      ["desayuno", "INCLUIDO", 1, "0.00"],
    ]);
  });

  it("con menores hace falta un base por menor: un adicional por menor no alcanza", () => {
    const t = tarifa({
      conceptos: [
        habitacion,
        concepto({ productoId: "cuna", rol: "ADICIONAL", cobro: "POR_MENOR" }),
      ],
      valores: [valor(), valor({ id: "m", productoId: "cuna", clave: "MENOR", adultos: null })],
    });
    expect(sinTarifa(t, { ...lunes, menores: 1 })).toEqual(["SIN_VALOR_PARA_MENORES"]);
  });

  it("una regla con armado solo alcanza ese armado y le gana a la del tipo", () => {
    const delTipo = regla({ id: "tipo", categoriaId: "doble", clave: "ARMADO", valor: "10" });
    const delArmado = regla({
      id: "armado",
      categoriaId: "doble",
      clave: "ARMADO",
      armadoId: "single",
      valor: "20",
    });
    const gana = (armadoId: string, reglas: ReglaVigente[]) => {
      const r = cotizar(porArmado({ reglas }), { ...sabado, armadoId });
      return r.ok && r.valor.renglones[0]?.reglaId;
    };
    expect(gana("single", [delTipo, delArmado])).toBe("armado");
    expect(gana("single", [delArmado, delTipo])).toBe("armado");
    expect(gana("doble-armado", [delTipo, delArmado])).toBe("tipo");
    expect(gana("doble-armado", [delArmado])).toBe(null);
  });
});

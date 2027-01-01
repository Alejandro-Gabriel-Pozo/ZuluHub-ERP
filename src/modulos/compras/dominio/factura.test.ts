import { describe, expect, it } from "vitest";
import {
  camposDeHuellaDeFactura,
  leerFactura,
  leerPercepciones,
  razonSocialDeLaParte,
  repartirConciliacionDeAtajo,
  tributosDeLaPantalla,
} from "./factura";

const linea = (extra: Record<string, unknown> = {}) => ({
  renglon: 1,
  cantidadFacturada: "2000",
  precioNeto: "1",
  alicuota: "21",
  ...extra,
});
const factura = (extra: Record<string, unknown> = {}) => ({
  tipo: "FACTURA_A",
  puntoDeVenta: 5,
  numero: 123,
  fecha: "2026-10-10",
  lineas: [linea()],
  totalSegunFactura: "2420.00",
  ...extra,
});

describe("leerFactura", () => {
  it("D6: solo lee facturas: las seis notas (crédito y débito, A, B y C) son TIPO_DE_COMPROBANTE_INVALIDO y las tres facturas pasan", () => {
    for (const tipo of ["FACTURA_A", "FACTURA_B", "FACTURA_C"]) {
      expect(leerFactura(factura({ tipo }))).toMatchObject({ ok: true, valor: { tipo } });
    }
    for (const tipo of [
      "NOTA_CREDITO_A",
      "NOTA_CREDITO_B",
      "NOTA_CREDITO_C",
      "NOTA_DEBITO_A",
      "NOTA_DEBITO_B",
      "NOTA_DEBITO_C",
    ]) {
      expect(leerFactura(factura({ tipo }))).toEqual({
        ok: false,
        error: "TIPO_DE_COMPROBANTE_INVALIDO",
      });
    }
  });

  it("lee una factura completa y completa lo opcional con null", () => {
    const r = leerFactura(factura());
    expect(r).toEqual({
      ok: true,
      valor: {
        tipo: "FACTURA_A",
        puntoDeVenta: 5,
        numero: 123,
        fecha: "2026-10-10",
        vencimientoDePago: null,
        lineas: [{ renglon: 1, cantidadFacturada: "2000", precioNeto: "1", alicuota: "21" }],
        percepciones: [],
        totalSegunFactura: "2420.00",
        cuitDelProveedor: null,
        condicionIva: null,
      },
    });
  });
  it("conserva el vencimiento, las percepciones, el CUIT y la condición cuando vienen; una línea sin alícuota es null", () => {
    const r = leerFactura(
      factura({
        vencimientoDePago: "2026-11-10",
        percepciones: [{ tipo: "PERCEPCION_IVA", importe: "10.00" }],
        cuitDelProveedor: "30-12345678-9",
        condicionIva: "MONOTRIBUTO",
        moneda: "ARS",
        lineas: [linea({ alicuota: undefined })],
      }),
    );
    expect(r.ok && r.valor).toMatchObject({
      vencimientoDePago: "2026-11-10",
      percepciones: [{ tipo: "PERCEPCION_IVA", importe: "10.00", descripcion: null }],
      cuitDelProveedor: "30-12345678-9",
      condicionIva: "MONOTRIBUTO",
    });
    expect(r.ok && r.valor.lineas[0]?.alicuota).toBeNull();
  });
  it("acepta null explícito en lo opcional", () => {
    const r = leerFactura(
      factura({
        vencimientoDePago: null,
        percepciones: null,
        cuitDelProveedor: null,
        condicionIva: null,
        lineas: [linea({ alicuota: null })],
      }),
    );
    expect(r.ok && r.valor).toMatchObject({
      vencimientoDePago: null,
      percepciones: [],
      cuitDelProveedor: null,
      condicionIva: null,
    });
    expect(r.ok && r.valor.lineas[0]?.alicuota).toBeNull();
  });
  it("rechaza un tipo que no es de los nueve", () => {
    for (const tipo of ["FACTURA_Z", "", 5, undefined, "factura_a"]) {
      expect(leerFactura(factura({ tipo }))).toEqual({
        ok: false,
        error: "TIPO_DE_COMPROBANTE_INVALIDO",
      });
    }
  });
  it("rechaza el punto de venta y el número fuera de rango, no enteros o no numéricos", () => {
    for (const puntoDeVenta of [0, 99999, 1.5, "5", null, undefined]) {
      expect(leerFactura(factura({ puntoDeVenta }))).toEqual({
        ok: false,
        error: "PUNTO_DE_VENTA_INVALIDO",
      });
    }
    for (const numero of [0, 100000000, 1.5, "5", null, undefined]) {
      expect(leerFactura(factura({ numero }))).toEqual({
        ok: false,
        error: "NUMERO_DE_COMPROBANTE_INVALIDO",
      });
    }
    expect(leerFactura(factura({ puntoDeVenta: 99998, numero: 99999999 })).ok).toBe(true);
  });
  it("rechaza una fecha o un vencimiento que no son fechas civiles", () => {
    const engano = { toString: () => "2026-10-10" };
    for (const fecha of ["2026-02-30", "", null, undefined, 20261010, engano]) {
      expect(leerFactura(factura({ fecha }))).toEqual({ ok: false, error: "FECHA_INVALIDA" });
    }
    for (const vencimientoDePago of ["x", "2026-13-01", 5, engano]) {
      expect(leerFactura(factura({ vencimientoDePago }))).toEqual({
        ok: false,
        error: "FECHA_INVALIDA",
      });
    }
  });
  it("solo acepta pesos", () => {
    for (const moneda of ["USD", "", null, 1]) {
      expect(leerFactura(factura({ moneda }))).toEqual({ ok: false, error: "MONEDA_NO_SOPORTADA" });
    }
  });
  it("pide al menos una línea y no más de 9999", () => {
    for (const lineas of [[], undefined, null, "x", {}]) {
      expect(leerFactura(factura({ lineas }))).toEqual({ ok: false, error: "LINEAS_REQUERIDAS" });
    }
    expect(leerFactura(factura({ lineas: new Array(10_000).fill(linea()) }))).toEqual({
      ok: false,
      error: "RENGLONES_INVALIDOS",
    });
    expect(leerFactura(factura({ lineas: new Array(9_999).fill(linea()) })).ok).toBe(true);
  });
  it("rechaza una línea con cualquier campo de forma inválida", () => {
    const engano = { toString: () => "2" };
    for (const mala of [
      { renglon: 0 },
      { renglon: 1.5 },
      { renglon: "1" },
      { renglon: undefined },
      { cantidadFacturada: 2 },
      { cantidadFacturada: engano },
      { precioNeto: 1 },
      { alicuota: 21 },
    ]) {
      expect(leerFactura(factura({ lineas: [linea(mala)] }))).toEqual({
        ok: false,
        error: "RENGLONES_INVALIDOS",
      });
    }
    for (const cruda of [null, 3, "x", []]) {
      expect(leerFactura(factura({ lineas: [cruda] }))).toEqual({
        ok: false,
        error: "RENGLONES_INVALIDOS",
      });
    }
  });
  it("rechaza un total, unas percepciones, un CUIT o una condición que no son texto", () => {
    expect(leerFactura(factura({ totalSegunFactura: 2420 }))).toEqual({
      ok: false,
      error: "TOTAL_INVALIDO",
    });
    expect(leerFactura(factura({ totalSegunFactura: undefined }))).toEqual({
      ok: false,
      error: "TOTAL_INVALIDO",
    });
    expect(leerFactura(factura({ percepciones: 10 }))).toEqual({
      ok: false,
      error: "TRIBUTO_INVALIDO",
    });
    expect(leerFactura(factura({ percepciones: "10.00" }))).toEqual({
      ok: false,
      error: "TRIBUTO_INVALIDO",
    });
    expect(leerFactura(factura({ cuitDelProveedor: 30123456789 }))).toEqual({
      ok: false,
      error: "CUIT_INVALIDO",
    });
    expect(leerFactura(factura({ condicionIva: 5 }))).toEqual({
      ok: false,
      error: "CUIT_INVALIDO",
    });
  });
  it("lo que no es un objeto es una factura sin tipo", () => {
    for (const v of [null, undefined, 3, "x", []]) {
      expect(leerFactura(v)).toEqual({ ok: false, error: "TIPO_DE_COMPROBANTE_INVALIDO" });
    }
  });
});

describe("leerFactura: período", () => {
  it("sin período no trae la clave; con AAAA-MM trae el primer día del mes; null y vacío son «no hay»", () => {
    const sin = leerFactura(factura());
    expect(sin.ok && "periodo" in sin.valor).toBe(false);
    for (const vacio of [null, ""]) {
      const r = leerFactura(factura({ periodo: vacio }));
      expect(r.ok && "periodo" in r.valor).toBe(false);
    }
    expect(leerFactura(factura({ periodo: "2026-12" }))).toMatchObject({
      ok: true,
      valor: { periodo: "2026-12-01" },
    });
  });

  it("un período mal formado es PERIODO_INVALIDO", () => {
    for (const malo of ["2026-13", "2026-12-01", "dic", 202612]) {
      expect(leerFactura(factura({ periodo: malo }))).toEqual({
        ok: false,
        error: "PERIODO_INVALIDO",
      });
    }
  });
});

describe("leerFactura: motivo del cambio de condición de IVA (COM-03b)", () => {
  it("sin motivo no trae la clave; null y vacío son «no vino»; un motivo válido se recorta", () => {
    const sin = leerFactura(factura());
    expect(sin.ok && "motivoDeCondicionDistinta" in sin.valor).toBe(false);
    for (const vacio of [null, ""]) {
      const r = leerFactura(factura({ motivoDeCondicionDistinta: vacio }));
      expect(r.ok && "motivoDeCondicionDistinta" in r.valor).toBe(false);
    }
    expect(
      leerFactura(factura({ motivoDeCondicionDistinta: "  Pasó a monotributo  " })),
    ).toMatchObject({
      ok: true,
      valor: { motivoDeCondicionDistinta: "Pasó a monotributo" },
    });
  });
  it("un motivo que no es válido es MOTIVO_REQUERIDO", () => {
    for (const malo of ["   ", "123", "dos\nlíneas", "a".repeat(501), 7]) {
      expect(leerFactura(factura({ motivoDeCondicionDistinta: malo }))).toEqual({
        ok: false,
        error: "MOTIVO_REQUERIDO",
      });
    }
  });
  it("el motivo entra a la huella SOLO si vino, distinguible del período: sin él la huella es la de siempre", () => {
    const campos = (extra: Record<string, unknown> = {}) => {
      const r = leerFactura(factura(extra));
      if (!r.ok) throw new Error("factura de prueba inválida");
      return camposDeHuellaDeFactura(r.valor);
    };
    const sin = campos();
    const con = campos({ motivoDeCondicionDistinta: "Cambio de condición" });
    expect(con.slice(0, sin.length)).toEqual(sin);
    expect(con).toHaveLength(sin.length + 1);
    expect(con.at(-1)).toBe("motivo-de-condicion:Cambio de condición");
    const conPeriodo = campos({ periodo: "2026-12" });
    expect(conPeriodo).not.toEqual(con);
  });
});

describe("camposDeHuellaDeFactura", () => {
  const leida = leerFactura(
    factura({
      vencimientoDePago: "2026-11-10",
      percepciones: [{ tipo: "PERCEPCION_IVA", importe: "5" }],
      cuitDelProveedor: "30",
      condicionIva: "MONOTRIBUTO",
    }),
  );
  if (!leida.ok) throw new Error("factura de prueba inválida");
  it("aplana todos los campos en un orden fijo", () => {
    expect(camposDeHuellaDeFactura(leida.valor)).toEqual([
      "FACTURA_A",
      5,
      123,
      "2026-10-10",
      "2026-11-10",
      '[["PERCEPCION_IVA","5",null]]',
      "2420.00",
      "30",
      "MONOTRIBUTO",
      '[[1,"2000","1","21"]]',
    ]);
  });

  it("el período entra al final SOLO si se informó: sin él la huella es la de siempre", () => {
    const con = leerFactura(factura({ periodo: "2026-12" }));
    if (!con.ok) throw new Error("factura de prueba inválida");
    expect(camposDeHuellaDeFactura(con.valor)).toEqual([
      ...camposDeHuellaDeFactura(leida.valor).slice(0, 2),
      123,
      "2026-10-10",
      null,
      null,
      "2420.00",
      null,
      null,
      '[[1,"2000","1","21"]]',
      "2026-12-01",
    ]);
  });
});

describe("tributosDeLaPantalla", () => {
  it("cada percepción es un tributo de su tipo; sin percepciones no hay tributos", () => {
    expect(
      tributosDeLaPantalla([
        { tipo: "PERCEPCION_IVA", importe: "12.50", descripcion: null },
        { tipo: "OTRO_TRIBUTO", importe: "3", descripcion: "Tasa" },
      ]),
    ).toEqual([
      { tipo: "PERCEPCION_IVA", importe: "12.50" },
      { tipo: "OTRO_TRIBUTO", importe: "3", descripcion: "Tasa" },
    ]);
    expect(tributosDeLaPantalla([])).toEqual([]);
  });
});

describe("leerPercepciones", () => {
  it("ausente, null o lista vacía no es nada", () => {
    for (const v of [undefined, null, []]) expect(leerPercepciones(v)).toEqual([]);
  });

  it("lee una por tipo y las deja en el orden fijo de los tipos, venga como venga", () => {
    const r = leerPercepciones([
      { tipo: "OTRO_TRIBUTO", importe: "1.50", descripcion: "Tasa vial" },
      { tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "20" },
      { tipo: "PERCEPCION_IVA", importe: "5.25", descripcion: null },
    ]);
    expect(r).toEqual([
      { tipo: "PERCEPCION_IVA", importe: "5.25", descripcion: null },
      { tipo: "PERCEPCION_INGRESOS_BRUTOS", importe: "20", descripcion: null },
      { tipo: "OTRO_TRIBUTO", importe: "1.50", descripcion: "Tasa vial" },
    ]);
  });

  it("acepta los seis tipos que se cargan, uno por cada uno", () => {
    const tipos = [
      "PERCEPCION_IVA",
      "PERCEPCION_OTROS_NACIONALES",
      "PERCEPCION_INGRESOS_BRUTOS",
      "PERCEPCION_MUNICIPAL",
      "IMPUESTO_INTERNO",
    ];
    const r = leerPercepciones([
      ...tipos.map((tipo) => ({ tipo, importe: "1" })),
      { tipo: "OTRO_TRIBUTO", importe: "1", descripcion: "x" },
    ]);
    expect(r?.map((p) => p.tipo)).toEqual([...tipos, "OTRO_TRIBUTO"]);
  });

  it("rechaza lo que no está permitido", () => {
    const malas: unknown[] = [
      "10.00",
      10,
      {},
      [null],
      ["x"],
      [{ tipo: "PERCEPCION_SIN_CLASIFICAR", importe: "1" }],
      [{ tipo: "OTRA", importe: "1" }],
      [{ importe: "1" }],
      [{ tipo: "PERCEPCION_IVA" }],
      [{ tipo: "PERCEPCION_IVA", importe: 1 }],
      [{ tipo: "PERCEPCION_IVA", importe: "-1" }],
      [{ tipo: "PERCEPCION_IVA", importe: "abc" }],
      [{ tipo: "PERCEPCION_IVA", importe: "1", base: "100" }],
      [{ tipo: "PERCEPCION_IVA", importe: "1", descripcion: "x" }],
      [{ tipo: "OTRO_TRIBUTO", importe: "1" }],
      [{ tipo: "OTRO_TRIBUTO", importe: "1", descripcion: "" }],
      [{ tipo: "OTRO_TRIBUTO", importe: "1", descripcion: 5 }],
      [
        { tipo: "PERCEPCION_IVA", importe: "1" },
        { tipo: "PERCEPCION_IVA", importe: "2" },
      ],
    ];
    for (const m of malas) expect(leerPercepciones(m), JSON.stringify(m)).toBeNull();
  });

  it("un importe en cero es «no hay» y se descarta; lo demás de esa fila igual tiene que ser válido y su tipo cuenta como usado", () => {
    expect(
      leerPercepciones([
        { tipo: "PERCEPCION_IVA", importe: "0" },
        { tipo: "PERCEPCION_MUNICIPAL", importe: "0.00" },
        { tipo: "OTRO_TRIBUTO", importe: "0.00" },
        { tipo: "IMPUESTO_INTERNO", importe: "4" },
      ]),
    ).toEqual([{ tipo: "IMPUESTO_INTERNO", importe: "4", descripcion: null }]);
    expect(
      leerPercepciones([{ tipo: "PERCEPCION_IVA", importe: "0", descripcion: "x" }]),
    ).toBeNull();
    expect(
      leerPercepciones([
        { tipo: "PERCEPCION_IVA", importe: "0" },
        { tipo: "PERCEPCION_IVA", importe: "5" },
      ]),
    ).toBeNull();
  });

  it("no pasa de seis", () => {
    const siete = Array.from({ length: 7 }, () => ({ tipo: "PERCEPCION_IVA", importe: "1" }));
    expect(leerPercepciones(siete)).toBeNull();
  });
});

describe("huella de las percepciones", () => {
  const huella = (percepciones: unknown) => {
    const r = leerFactura(factura({ percepciones }));
    if (!r.ok) throw new Error("factura de prueba inválida");
    return camposDeHuellaDeFactura(r.valor);
  };
  it("sin percepciones la huella es la de siempre (null en su lugar)", () => {
    expect(huella([])[5]).toBeNull();
    expect(huella(undefined)).toEqual(huella(null));
  });
  it("el orden en que llegan no cambia la huella; cambiar un importe o un tipo sí", () => {
    const a = { tipo: "PERCEPCION_IVA", importe: "5" };
    const b = { tipo: "PERCEPCION_MUNICIPAL", importe: "2" };
    expect(huella([a, b])).toEqual(huella([b, a]));
    expect(huella([a, b])).not.toEqual(huella([a, { ...b, importe: "3" }]));
    expect(huella([a])).not.toEqual(huella([{ ...a, tipo: "IMPUESTO_INTERNO" }]));
  });
});

describe("repartirConciliacionDeAtajo", () => {
  const recibidas = new Map([
    [1, "2000.0000"],
    [2, "10.0000"],
  ]);
  it("asigna lo facturado cuando entró todo", () => {
    expect(
      repartirConciliacionDeAtajo([{ renglon: 1, cantidadFacturada: "2000" }], recibidas),
    ).toEqual({
      ok: true,
      valor: [{ lineaDeFactura: 1, renglon: 1, cantidad: "2000.0000" }],
    });
  });
  it("si la factura dice más de lo recibido, asigna lo recibido; si dice menos, lo facturado", () => {
    expect(
      repartirConciliacionDeAtajo([{ renglon: 2, cantidadFacturada: "15" }], recibidas),
    ).toEqual({
      ok: true,
      valor: [{ lineaDeFactura: 1, renglon: 2, cantidad: "10.0000" }],
    });
    expect(
      repartirConciliacionDeAtajo([{ renglon: 2, cantidadFacturada: "4.5" }], recibidas),
    ).toEqual({
      ok: true,
      valor: [{ lineaDeFactura: 1, renglon: 2, cantidad: "4.5000" }],
    });
  });
  it("varias líneas del mismo renglón comparten su saldo en orden; lo que no entra no genera asignación", () => {
    expect(
      repartirConciliacionDeAtajo(
        [
          { renglon: 2, cantidadFacturada: "6" },
          { renglon: 1, cantidadFacturada: "1" },
          { renglon: 2, cantidadFacturada: "6" },
          { renglon: 2, cantidadFacturada: "1" },
        ],
        recibidas,
      ),
    ).toEqual({
      ok: true,
      valor: [
        { lineaDeFactura: 1, renglon: 2, cantidad: "6.0000" },
        { lineaDeFactura: 2, renglon: 1, cantidad: "1.0000" },
        { lineaDeFactura: 3, renglon: 2, cantidad: "4.0000" },
      ],
    });
  });
  it("un renglón que no existe, o una cantidad inválida, se rechaza", () => {
    expect(
      repartirConciliacionDeAtajo([{ renglon: 3, cantidadFacturada: "1" }], recibidas),
    ).toEqual({ ok: false, error: "RENGLONES_INVALIDOS" });
    for (const cantidadFacturada of ["0", "-1", "x", ""]) {
      expect(repartirConciliacionDeAtajo([{ renglon: 1, cantidadFacturada }], recibidas)).toEqual({
        ok: false,
        error: "CANTIDAD_INVALIDA",
      });
    }
    expect(
      repartirConciliacionDeAtajo([{ renglon: 1, cantidadFacturada: "1" }], new Map([[1, "0"]])),
    ).toEqual({ ok: false, error: "CANTIDAD_INVALIDA" });
  });
  it("sin líneas no hay asignaciones", () => {
    expect(repartirConciliacionDeAtajo([], recibidas)).toEqual({ ok: true, valor: [] });
  });
});

describe("razonSocialDeLaParte", () => {
  it("une nombre y apellido, o usa el que hay", () => {
    expect(razonSocialDeLaParte("Ana", "López")).toBe("Ana López");
    expect(razonSocialDeLaParte("Distribuidora Sur", null)).toBe("Distribuidora Sur");
    expect(razonSocialDeLaParte(null, "López")).toBe("López");
    expect(razonSocialDeLaParte("", "López")).toBe("López");
  });
  it("sin nada, un texto válido; y se corta a 200 caracteres sin partir ninguno", () => {
    expect(razonSocialDeLaParte(null, null)).toBe("Sin nombre");
    expect(razonSocialDeLaParte("", "")).toBe("Sin nombre");
    expect(Array.from(razonSocialDeLaParte("a".repeat(150), "b".repeat(100)))).toHaveLength(200);
    expect(razonSocialDeLaParte("a".repeat(200), null)).toBe("a".repeat(200));
    expect(Array.from(razonSocialDeLaParte("😀".repeat(201), null))).toHaveLength(200);
  });
});

describe("leerFactura: el motivo de la diferencia, el IVA impreso, los dólares y lo confirmado", () => {
  const BASE = {
    tipo: "FACTURA_A",
    puntoDeVenta: 5,
    numero: 123,
    fecha: "2026-10-10",
    vencimientoDePago: null,
    lineas: [linea()],
    percepciones: [],
    totalSegunFactura: "2420.00",
    cuitDelProveedor: null,
    condicionIva: null,
  };
  const impreso = { alicuota: "21", importe: "420.01" };

  it("sin ellos (ausentes o nulos) no aparece ninguna clave de más", () => {
    expect(leerFactura(factura())).toStrictEqual({ ok: true, valor: BASE });
    expect(
      leerFactura(
        factura({
          motivoDeLaDiferencia: null,
          ivaImpreso: null,
          enDolares: null,
          confirmado: null,
        }),
      ),
    ).toStrictEqual({ ok: true, valor: BASE });
  });

  it("con ellos salen leídos", () => {
    expect(
      leerFactura(
        factura({
          motivoDeLaDiferencia: "así vino",
          ivaImpreso: { importes: [impreso] },
          enDolares: { totalOriginal: "10", cotizacion: "242" },
          confirmado: { diferencia: "1.00" },
        }),
      ),
    ).toStrictEqual({
      ok: true,
      valor: {
        ...BASE,
        motivoDeLaDiferencia: "así vino",
        ivaImpreso: { importes: [impreso], motivo: null },
        enDolares: { totalOriginal: "10.00", cotizacion: "242.000000" },
        confirmado: { diferencia: "1.00" },
      },
    });
  });

  it.each([
    [{ motivoDeLaDiferencia: "   " }, "MOTIVO_REQUERIDO"],
    [{ ivaImpreso: { importes: "x" } }, "IVA_IMPRESO_INVALIDO"],
    [{ enDolares: { totalOriginal: "10" } }, "TOTAL_INVALIDO"],
    [{ confirmado: { otra: "1" } }, "RENGLONES_INVALIDOS"],
  ])("%j se rechaza con %s", (cambios, error) => {
    expect(leerFactura(factura(cambios))).toStrictEqual({ ok: false, error });
  });

  it("la huella suma el motivo de la diferencia, lo impreso y los dólares, en ese orden", () => {
    const leida = leerFactura(
      factura({
        motivoDeLaDiferencia: "así vino",
        ivaImpreso: { importes: [impreso] },
        enDolares: { totalOriginal: "10", cotizacion: "242" },
      }),
    );
    if (!leida.ok) throw new Error(leida.error);
    const sin = leerFactura(factura());
    if (!sin.ok) throw new Error(sin.error);
    expect(camposDeHuellaDeFactura(leida.valor)).toStrictEqual([
      ...camposDeHuellaDeFactura(sin.valor),
      "motivo-de-diferencia:así vino",
      'iva-impreso:[[["21","420.01"]],null]',
      "en-dolares:10.00@242.000000",
    ]);
    expect(camposDeHuellaDeFactura(sin.valor)).toHaveLength(10);
  });

  it("las percepciones que no son una lista, o son más que los tipos, se rechazan", () => {
    expect(leerPercepciones("x")).toBeNull();
    expect(leerPercepciones({ length: 1 })).toBeNull();
    const cero = { tipo: "PERCEPCION_IVA", importe: "0" };
    expect(leerPercepciones(Array.from({ length: 7 }, () => cero))).toBeNull();
  });
});

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { importeDesdeTexto, importeATexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  MAXIMO_DE_LINEAS_DE_UNA_DEVOLUCION,
  ORIGENES_DEVOLUBLES,
  claveDeAnulacionDeLinea,
  claveDeLinea,
  decidirDevolucion,
  devolucionRespaldadaPorNota,
  devolucionIdDe,
  huellaDeLaDevolucion,
  huellaDeLaDevolucionDeUnIngreso,
  type LineaDeDevolucion,
  validarLineasDeDevolucion,
} from "./devolucion";

const ars = (monto: string) => ({ moneda: "ARS", monto });
const imp = (monto: string) => importeDesdeTexto(ARS, monto);
const linea = (medio: string, monto: string, cuenta: string | null = null) => ({
  medioDePagoId: medio,
  cuentaDeCobroId: cuenta,
  importe: ars(monto),
});

describe("decidirDevolucion", () => {
  it("acepta de 1 a 10 líneas que no superan lo devolvible y devuelve el total exacto", () => {
    const r = decidirDevolucion({
      devolvible: imp("10000.00"),
      lineas: [linea("m1", "4000.00"), linea("m2", "6000.00", "c1")],
    });
    expect(r.ok && importeATexto(r.valor.total)).toBe("10000.00");
  });
  it("sin líneas o con más de las permitidas es LINEAS_INVALIDAS", () => {
    expect(decidirDevolucion({ devolvible: imp("100.00"), lineas: [] })).toEqual({
      ok: false,
      error: "LINEAS_INVALIDAS",
    });
    const muchas = Array.from({ length: MAXIMO_DE_LINEAS_DE_UNA_DEVOLUCION + 1 }, (_, i) =>
      linea(`m${i}`, "1.00"),
    );
    expect(decidirDevolucion({ devolvible: imp("100.00"), lineas: muchas })).toEqual({
      ok: false,
      error: "LINEAS_INVALIDAS",
    });
    expect(decidirDevolucion({ devolvible: imp("100.00"), lineas: muchas.slice(0, 10) }).ok).toBe(
      true,
    );
  });
  it("un importe cero, negativo, con tres decimales, en otra moneda o sobre el tope se rechaza", () => {
    for (const malo of ["0.00", "-1.00", "1.001", "1e3", "1000000000.00"]) {
      expect(
        decidirDevolucion({ devolvible: imp("999999999.99"), lineas: [linea("m1", malo)] }),
      ).toEqual({ ok: false, error: "IMPORTE_INVALIDO" });
    }
    expect(
      decidirDevolucion({
        devolvible: imp("100.00"),
        lineas: [
          { medioDePagoId: "m1", cuentaDeCobroId: null, importe: { moneda: "USD", monto: "1.00" } },
        ],
      }),
    ).toEqual({ ok: false, error: "MONEDA_NO_SOPORTADA" });
  });
  it("el mismo par (medio, cuenta) dos veces es LINEA_REPETIDA; el mismo medio con otra cuenta no", () => {
    expect(
      decidirDevolucion({
        devolvible: imp("100.00"),
        lineas: [linea("m1", "1.00", "c1"), linea("m1", "2.00", "c1")],
      }),
    ).toEqual({ ok: false, error: "LINEA_REPETIDA" });
    expect(
      decidirDevolucion({
        devolvible: imp("100.00"),
        lineas: [linea("m1", "1.00", "c1"), linea("m1", "2.00", "c2"), linea("m1", "3.00")],
      }).ok,
    ).toBe(true);
  });
  it("superar lo devolvible por un centavo es DEVOLUCION_SUPERA_LO_COBRADO; justo lo devolvible entra", () => {
    expect(
      decidirDevolucion({ devolvible: imp("10000.00"), lineas: [linea("m1", "10000.01")] }),
    ).toEqual({ ok: false, error: "DEVOLUCION_SUPERA_LO_COBRADO" });
    expect(
      decidirDevolucion({ devolvible: imp("10000.00"), lineas: [linea("m1", "10000.00")] }).ok,
    ).toBe(true);
    expect(decidirDevolucion({ devolvible: imp("0.00"), lineas: [linea("m1", "0.01")] })).toEqual({
      ok: false,
      error: "DEVOLUCION_SUPERA_LO_COBRADO",
    });
  });
});

describe("huella de la devolución de un ingreso (T1a)", () => {
  const base = {
    ingresoId: "ing",
    cajaId: "caja",
    linea: { medioDePagoId: "m1", cuentaDeCobroId: "c1", importe: imp("10.50") },
    motivo: "Se cancela la reserva",
  };
  const esperada = (campos: readonly string[]) =>
    createHash("sha256").update(JSON.stringify(campos)).digest("hex");
  it("es el hash de sus campos con su propia etiqueta, el importe como texto decimal y la cuenta vacía cuando no hay", () => {
    expect(huellaDeLaDevolucionDeUnIngreso(base)).toBe(
      esperada([
        "caja.devolucion_de_un_ingreso",
        "ing",
        "caja",
        "m1",
        "c1",
        "10.50",
        "Se cancela la reserva",
      ]),
    );
    expect(
      huellaDeLaDevolucionDeUnIngreso({ ...base, linea: { ...base.linea, cuentaDeCobroId: null } }),
    ).toBe(
      esperada([
        "caja.devolucion_de_un_ingreso",
        "ing",
        "caja",
        "m1",
        "",
        "10.50",
        "Se cancela la reserva",
      ]),
    );
  });
  it("no coincide con la de una devolución de cobranza con los mismos datos", () => {
    expect(huellaDeLaDevolucionDeUnIngreso(base)).not.toBe(
      huellaDeLaDevolucion({
        cobranzaId: "ing",
        sesionId: "caja",
        lineas: [base.linea],
        motivo: base.motivo,
      }),
    );
  });
});

describe("huella, clave de línea e id del pedido", () => {
  const lineas: LineaDeDevolucion[] = [
    { medioDePagoId: "m2", cuentaDeCobroId: "c1", importe: imp("6.00") },
    { medioDePagoId: "m1", cuentaDeCobroId: null, importe: imp("4.00") },
  ];
  const base = { cobranzaId: "cb", sesionId: "s", lineas, motivo: "Error de cobro" };
  it("el orden de las líneas no cambia la huella; cualquier otro dato sí", () => {
    const h = huellaDeLaDevolucion(base);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDeLaDevolucion({ ...base, lineas: [...lineas].reverse() })).toBe(h);
    for (const otro of [
      { cobranzaId: "cx" },
      { sesionId: "sx" },
      { motivo: "Otro" },
      { lineas: [lineas[0] as LineaDeDevolucion] },
      {
        lineas: [
          lineas[0] as LineaDeDevolucion,
          { ...(lineas[1] as LineaDeDevolucion), importe: imp("4.01") },
        ],
      },
      {
        lineas: [
          lineas[0] as LineaDeDevolucion,
          { ...(lineas[1] as LineaDeDevolucion), cuentaDeCobroId: "c9" },
        ],
      },
    ]) {
      expect(huellaDeLaDevolucion({ ...base, ...otro })).not.toBe(h);
    }
  });
  it("la clave de línea es determinística, distinta por orden y por pedido, y tiene la forma de la base", () => {
    const k = claveDeLinea("clave-del-pedido-0001", 1);
    expect(k).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    expect(claveDeLinea("clave-del-pedido-0001", 1)).toBe(k);
    expect(claveDeLinea("clave-del-pedido-0001", 2)).not.toBe(k);
    expect(claveDeLinea("clave-del-pedido-0002", 1)).not.toBe(k);
  });
  it("el id del pedido es un uuid determinístico distinto por clave", () => {
    const id = devolucionIdDe("clave-del-pedido-0001");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(devolucionIdDe("clave-del-pedido-0001")).toBe(id);
    expect(devolucionIdDe("clave-del-pedido-0002")).not.toBe(id);
  });
  it("los orígenes devolubles son solo la cobranza de ticket", () => {
    expect([...ORIGENES_DEVOLUBLES]).toEqual(["ventas.cobranza_de_ticket"]);
  });
});

describe("validarLineasDeDevolucion", () => {
  it("valida solo la forma: no mira lo devolvible, así una repetición ya hecha no falla por el tope", () => {
    const r = validarLineasDeDevolucion([linea("m1", "999999.00")]);
    expect(r.ok && importeATexto(r.valor.total)).toBe("999999.00");
  });
  it("rechaza sin líneas, con demasiadas, repetidas, en cero, en otra moneda o con tres decimales", () => {
    expect(validarLineasDeDevolucion([])).toEqual({ ok: false, error: "LINEAS_INVALIDAS" });
    expect(validarLineasDeDevolucion([linea("m1", "1.00"), linea("m1", "2.00")])).toEqual({
      ok: false,
      error: "LINEA_REPETIDA",
    });
    for (const monto of ["0.00", "10.005", "-1.00"]) {
      expect(validarLineasDeDevolucion([linea("m1", monto)]).ok, monto).toBe(false);
    }
    expect(
      validarLineasDeDevolucion([
        { ...linea("m1", "1.00"), importe: { moneda: "USD", monto: "1.00" } },
      ]).ok,
    ).toBe(false);
  });
  it("el mismo medio con otra cuenta no es una línea repetida", () => {
    expect(validarLineasDeDevolucion([linea("m1", "1.00"), linea("m1", "2.00", "c1")]).ok).toBe(
      true,
    );
  });
});

describe("claveDeAnulacionDeLinea", () => {
  it("es determinística, cambia con el pedido y con el orden, tiene la forma de las claves de la base y no choca con la de devolver", () => {
    const k = claveDeAnulacionDeLinea("clave-de-anular-0001", 1);
    expect(k).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
    expect(claveDeAnulacionDeLinea("clave-de-anular-0001", 1)).toBe(k);
    expect(claveDeAnulacionDeLinea("clave-de-anular-0001", 2)).not.toBe(k);
    expect(claveDeAnulacionDeLinea("clave-de-anular-0002", 1)).not.toBe(k);
    expect(claveDeAnulacionDeLinea("clave-de-anular-0001", 1)).not.toBe(
      claveDeLinea("clave-de-anular-0001", 1),
    );
  });
});

const AVISO_DE_HUELLA =
  "Cambiar el orden o las marcas de la huella rompe la idempotencia de lo ya guardado: una repetición pasaría a ser CLAVE_REUTILIZADA.";

describe("valores exactos que la base y los reintentos dependen de que no cambien", () => {
  const sha = (partes: readonly unknown[]) =>
    createHash("sha256").update(JSON.stringify(partes)).digest("hex");

  it("la huella es el sha256 de la lista marcada con el nombre del acto, con las líneas ordenadas por (medio, cuenta)", () => {
    const lineas: LineaDeDevolucion[] = [
      { medioDePagoId: "a", cuentaDeCobroId: "b", importe: imp("2.00") },
      { medioDePagoId: "a", cuentaDeCobroId: "a", importe: imp("1.00") },
    ];
    const esperada = sha([
      "caja.devolucion_de_un_cobro",
      "cb",
      "s",
      JSON.stringify([
        ["a", "a", "1.00"],
        ["a", "b", "2.00"],
      ]),
      "Error de cobro",
    ]);
    const pedido = { cobranzaId: "cb", sesionId: "s", motivo: "Error de cobro" };
    // Las dos órdenes de entrada dan la misma huella: el desempate usa el separador «|» de los dos lados.
    expect(huellaDeLaDevolucion({ ...pedido, lineas }), AVISO_DE_HUELLA).toBe(esperada);
    expect(
      huellaDeLaDevolucion({ ...pedido, lineas: [...lineas].reverse() }),
      AVISO_DE_HUELLA,
    ).toBe(esperada);
  });
  it("una línea sin cuenta ordena como cuenta vacía y se escribe con cuenta vacía", () => {
    const lineas: LineaDeDevolucion[] = [
      { medioDePagoId: "m1", cuentaDeCobroId: "c1", importe: imp("3.00") },
      { medioDePagoId: "m1", cuentaDeCobroId: null, importe: imp("4.50") },
    ];
    const esperada = sha([
      "caja.devolucion_de_un_cobro",
      "cb",
      "s",
      JSON.stringify([
        ["m1", "", "4.50"],
        ["m1", "c1", "3.00"],
      ]),
      "Motivo",
    ]);
    const pedido = { cobranzaId: "cb", sesionId: "s", motivo: "Motivo" };
    expect(huellaDeLaDevolucion({ ...pedido, lineas }), AVISO_DE_HUELLA).toBe(esperada);
    expect(
      huellaDeLaDevolucion({ ...pedido, lineas: [...lineas].reverse() }),
      AVISO_DE_HUELLA,
    ).toBe(esperada);
  });
  it("las claves y el id derivados de una clave de pedido son siempre los mismos", () => {
    expect(claveDeLinea("clave-del-pedido-0001", 1)).toBe(
      "dev_ce9ae25e35c6036c4acdd275089d624ce2a29b9bcf4880eae8ef8faf98e9e894",
    );
    expect(claveDeAnulacionDeLinea("clave-del-pedido-0001", 1)).toBe(
      "deva_68dca130ed293db41e18a6d1b38d243ea1b6e8e5745e250f502d05690bfb09f7",
    );
    expect(devolucionIdDe("clave-del-pedido-0001")).toBe("6a8c365f-1267-5be4-b87f-adab34a51625");
  });
  it("el límite de líneas es 10", () => {
    expect(MAXIMO_DE_LINEAS_DE_UNA_DEVOLUCION).toBe(10);
  });
});

describe("devolucionRespaldadaPorNota (C2: ¿las notas de crédito autorizadas respaldan esta devolución?)", () => {
  const r = (facturado: boolean, acreditado: string, yaDevuelto: string, esta: string) =>
    devolucionRespaldadaPorNota({
      facturado,
      acreditadoFirme: imp(acreditado),
      yaDevueltoConRespaldo: imp(yaDevuelto),
      estaDevolucion: imp(esta),
    });

  it("un ticket que no está facturado no necesita nota, sea cual sea el importe", () => {
    expect(r(false, "0.00", "0.00", "999999.99")).toBe(true);
  });

  it("facturado sin nota: no hay respaldo ni para un centavo", () => {
    expect(r(true, "0.00", "0.00", "0.01")).toBe(false);
  });

  it("el borde exacto: lo acreditado alcanza, un centavo más no (contando lo ya devuelto)", () => {
    expect(r(true, "3000.00", "0.00", "3000.00")).toBe(true);
    expect(r(true, "3000.00", "0.00", "3000.01")).toBe(false);
    expect(r(true, "3000.00", "2999.99", "0.01")).toBe(true);
    expect(r(true, "3000.00", "2999.99", "0.02")).toBe(false);
  });

  it("lo ya devuelto con respaldo ocupa el respaldo, y con la nota de más sobra margen", () => {
    expect(r(true, "5000.00", "4000.00", "1000.00")).toBe(true);
    expect(r(true, "5000.00", "4000.01", "1000.00")).toBe(false);
  });
});

describe("huellaDeLaDevolucion con la excepción sin nota de crédito (C2)", () => {
  const base = {
    cobranzaId: "c1",
    sesionId: "s1",
    lineas: [{ medioDePagoId: "m1", cuentaDeCobroId: null, importe: imp("10.00") }],
    motivo: "Motivo",
  };

  it("sin la excepción (ausente o false) la huella es la de siempre: lo ya guardado se sigue reconociendo", () => {
    expect(huellaDeLaDevolucion({ ...base, sinNotaDeCredito: false })).toBe(
      huellaDeLaDevolucion(base),
    );
  });

  it("con la excepción la huella es otra: la misma clave con y sin la excepción no es una repetición", () => {
    expect(huellaDeLaDevolucion({ ...base, sinNotaDeCredito: true })).not.toBe(
      huellaDeLaDevolucion(base),
    );
  });
});

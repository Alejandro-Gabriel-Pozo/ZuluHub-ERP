import type { Ambiente } from "./comprobante-nuevo";
import { describe, expect, it } from "vitest";
import { importeATexto, importeDesdeTexto } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  TIPOS_DE_COMPROBANTE,
  claseDeComprobante,
  type TipoDeComprobante,
} from "./comprobante-emitido";
import {
  CUENTA_COMO_ACREDITADA,
  CUENTA_COMO_ACREDITADA_FIRME,
  MOTIVOS_DE_NO_VIGENCIA,
  acreditacionDe,
  acreditadoPor,
  etiquetaDeAcreditacion,
  excesoDeAcreditacion,
  facturacionDeFacturas,
  enTramiteQueCubre,
  faltaAcreditar,
  motivoDeNoVigencia,
  type NotaParaAcreditar,
} from "./acreditacion";
import {
  ESTADOS_DE_COMPROBANTE_ARCA,
  type EstadoDeComprobanteArca,
} from "./estados-de-comprobante";

const importe = (texto: string) => importeDesdeTexto(ARS, texto);

const nota = (
  total: string,
  estado: EstadoDeComprobanteArca = "AUTORIZADO",
  tipo: NotaParaAcreditar["tipo"] = "NOTA_CREDITO_B",
): NotaParaAcreditar => ({ tipo, estado, total: importe(total) });

const etiqueta = (total: string, ...notas: NotaParaAcreditar[]) =>
  acreditacionDe("FACTURA_B", importe(total), notas, CUENTA_COMO_ACREDITADA)?.etiqueta;
const cifra = (total: string, ...notas: NotaParaAcreditar[]) => {
  const a = acreditacionDe("FACTURA_B", importe(total), notas, CUENTA_COMO_ACREDITADA);
  return a === null ? null : importeATexto(a.acreditado);
};

describe("lo acreditado de una factura", () => {
  it("sin notas: cero y NINGUNA", () => {
    expect(cifra("121.00")).toBe("0.00");
    expect(etiqueta("121.00")).toBe("NINGUNA");
  });

  it("una nota por menos del total: PARCIAL", () => {
    expect(cifra("121.00", nota("60.50"))).toBe("60.50");
    expect(etiqueta("121.00", nota("60.50"))).toBe("PARCIAL");
  });

  it("un centavo menos que el total sigue PARCIAL; el total exacto es TOTAL; un centavo más, TOTAL", () => {
    expect(etiqueta("121.00", nota("120.99"))).toBe("PARCIAL");
    expect(etiqueta("121.00", nota("121.00"))).toBe("TOTAL");
    expect(etiqueta("121.00", nota("121.01"))).toBe("TOTAL");
    expect(cifra("121.00", nota("121.01"))).toBe("121.01");
  });

  it("un centavo acreditado ya no es NINGUNA", () => {
    expect(etiqueta("121.00", nota("0.01"))).toBe("PARCIAL");
  });

  it("sin tope: pasarse del total es TOTAL y la cifra es la suma, sin recortar", () => {
    expect(etiqueta("100.00", nota("100.00"), nota("50.00"))).toBe("TOTAL");
    expect(cifra("100.00", nota("100.00"), nota("50.00"))).toBe("150.00");
  });

  it("varias notas suman exacto, con decimales: 33.33 + 33.33 + 33.33 no llega a 100.00", () => {
    const tres = [nota("33.33"), nota("33.33"), nota("33.33")];
    expect(cifra("100.00", ...tres)).toBe("99.99");
    expect(etiqueta("100.00", ...tres)).toBe("PARCIAL");
    expect(etiqueta("100.00", ...tres, nota("0.01"))).toBe("TOTAL");
  });

  it("la suma de 0.10 diez veces es exactamente 1.00 (no hay coma flotante)", () => {
    const diez = Array.from({ length: 10 }, () => nota("0.10"));
    expect(cifra("1.00", ...diez)).toBe("1.00");
    expect(etiqueta("1.00", ...diez)).toBe("TOTAL");
  });

  it("las notas parciales de a pedazos llegan al total cuando suman el total", () => {
    expect(etiqueta("121.00", nota("60.50"), nota("60.49"))).toBe("PARCIAL");
    expect(etiqueta("121.00", nota("60.50"), nota("60.50"))).toBe("TOTAL");
  });

  it("las pendientes cuentan (D-15): validando, esperando y confirmando suman como las autorizadas", () => {
    for (const estado of ["PENDIENTE", "EN_VALIDACION", "INCIERTO"] as const) {
      expect(cifra("100.00", nota("40.00", estado)), estado).toBe("40.00");
      expect(etiqueta("100.00", nota("40.00", estado)), estado).toBe("PARCIAL");
      expect(etiqueta("100.00", nota("100.00", estado)), estado).toBe("TOTAL");
    }
    expect(cifra("100.00", nota("40.00", "AUTORIZADO"), nota("30.00", "EN_VALIDACION"))).toBe(
      "70.00",
    );
  });

  it("las rechazadas y las descartadas no cuentan: si ARCA rechaza una, deja de contar", () => {
    for (const estado of ["RECHAZADO", "DESCARTADO"] as const) {
      expect(cifra("100.00", nota("100.00", estado)), estado).toBe("0.00");
      expect(etiqueta("100.00", nota("100.00", estado)), estado).toBe("NINGUNA");
    }
    expect(
      cifra("100.00", nota("40.00"), nota("60.00", "RECHAZADO"), nota("9.00", "DESCARTADO")),
    ).toBe("40.00");
  });

  it("una nota en CONFLICTO cuenta como pendiente (pregunta abierta al dueño)", () => {
    expect(cifra("100.00", nota("25.00", "CONFLICTO"))).toBe("25.00");
  });

  it("toda nota cuenta o no según la tabla, para cada estado que existe", () => {
    for (const estado of ESTADOS_DE_COMPROBANTE_ARCA) {
      expect(cifra("100.00", nota("10.00", estado)), estado).toBe(
        CUENTA_COMO_ACREDITADA[estado] ? "10.00" : "0.00",
      );
    }
    expect(Object.keys(CUENTA_COMO_ACREDITADA).sort()).toEqual(
      [...ESTADOS_DE_COMPROBANTE_ARCA].sort(),
    );
  });

  it("una nota de débito que cita a la factura no acredita nada", () => {
    expect(cifra("100.00", nota("100.00", "AUTORIZADO", "NOTA_DEBITO_B"))).toBe("0.00");
    expect(cifra("100.00", nota("30.00"), nota("500.00", "AUTORIZADO", "NOTA_DEBITO_B"))).toBe(
      "30.00",
    );
  });

  it("solo cuentan las notas de crédito, de cualquier letra; una factura citada no cuenta", () => {
    for (const tipo of TIPOS_DE_COMPROBANTE) {
      const cuenta = claseDeComprobante(tipo) === "NOTA_CREDITO";
      expect(cifra("100.00", nota("10.00", "AUTORIZADO", tipo)), tipo).toBe(
        cuenta ? "10.00" : "0.00",
      );
    }
  });

  it("una nota de débito recibe etiqueta como una factura; una nota de crédito en sí, ninguna", () => {
    const notas = [nota("100.00")];
    for (const tipo of TIPOS_DE_COMPROBANTE) {
      const r = acreditacionDe(tipo, importe("100.00"), notas, CUENTA_COMO_ACREDITADA);
      if (claseDeComprobante(tipo) === "NOTA_CREDITO") expect(r, tipo).toBeNull();
      else expect(r?.etiqueta, tipo).toBe("TOTAL");
    }
  });

  it("una sola función para el cálculo y la etiqueta: la etiqueta sale de la cifra y el total", () => {
    expect(etiquetaDeAcreditacion(importe("10.00"), importe("0.00"))).toBe("NINGUNA");
    expect(etiquetaDeAcreditacion(importe("10.00"), importe("9.99"))).toBe("PARCIAL");
    expect(etiquetaDeAcreditacion(importe("10.00"), importe("10.00"))).toBe("TOTAL");
    expect(importeATexto(acreditadoPor([], importe("10.00"), CUENTA_COMO_ACREDITADA))).toBe("0.00");
  });
});

describe("qué estado de una nota cuenta como acreditado FIRME (DD-2 de E1)", () => {
  it("solo AUTORIZADO cuenta; la otra tabla (D-15) sigue contando las pendientes", () => {
    for (const estado of ESTADOS_DE_COMPROBANTE_ARCA) {
      expect(CUENTA_COMO_ACREDITADA_FIRME[estado], estado).toBe(estado === "AUTORIZADO");
    }
    expect(CUENTA_COMO_ACREDITADA.EN_VALIDACION).toBe(true);
    expect(CUENTA_COMO_ACREDITADA.PENDIENTE).toBe(true);
  });

  it("cada tabla cubre exactamente los estados del comprobante", () => {
    for (const tabla of [CUENTA_COMO_ACREDITADA, CUENTA_COMO_ACREDITADA_FIRME]) {
      expect(Object.keys(tabla).sort()).toEqual([...ESTADOS_DE_COMPROBANTE_ARCA].sort());
    }
  });

  it("la misma nota total pendiente acredita con una tabla y no con la otra", () => {
    const notas = [nota("100.00", "EN_VALIDACION")];
    const con = (cuenta: typeof CUENTA_COMO_ACREDITADA) => cuentaDe(cuenta, notas);
    expect(con(CUENTA_COMO_ACREDITADA)).toBe("TOTAL");
    expect(con(CUENTA_COMO_ACREDITADA_FIRME)).toBe("NINGUNA");
  });
});

const cuentaDe = (cuenta: typeof CUENTA_COMO_ACREDITADA, notas: readonly NotaParaAcreditar[]) =>
  acreditacionDe("FACTURA_B", importe("100.00"), notas, cuenta)?.etiqueta;

describe("si un comprobante sigue valiendo (D-F-1)", () => {
  const vigencia = (
    estado: EstadoDeComprobanteArca,
    notas: readonly NotaParaAcreditar[] = [],
    tipo: NotaParaAcreditar["tipo"] = "FACTURA_B",
    ambientes: Readonly<{ ambiente: Ambiente; ambienteDelPuntoDeVenta: Ambiente }> = {
      ambiente: "PRODUCCION",
      ambienteDelPuntoDeVenta: "PRODUCCION",
    },
  ) => motivoDeNoVigencia({ tipo, estado, total: importe("100.00"), ...ambientes }, notas);

  it("VFCP-1: un comprobante del ambiente que su punto de venta ya dejó no vale, en cualquier estado que no sea ya no vigente por sí mismo", () => {
    const pruebasConElPuntoEnProduccion = {
      ambiente: "HOMOLOGACION",
      ambienteDelPuntoDeVenta: "PRODUCCION",
    } as const;
    for (const estado of [
      "PENDIENTE",
      "EN_VALIDACION",
      "INCIERTO",
      "CONFLICTO",
      "AUTORIZADO",
    ] as const) {
      expect(vigencia(estado, [], "FACTURA_B", pruebasConElPuntoEnProduccion), estado).toBe(
        "DE_OTRO_AMBIENTE",
      );
    }
    // El estado propio manda: un rechazado sigue siendo «rechazado», no «de otro ambiente».
    expect(vigencia("RECHAZADO", [], "FACTURA_B", pruebasConElPuntoEnProduccion)).toBe("RECHAZADO");
  });

  it("VFCP-1: lo que no cambia: producción con producción y homologación con homologación siguen vigentes; producción con el punto de venta en homologación (que no ocurre) no vale", () => {
    expect(vigencia("AUTORIZADO")).toBeNull();
    expect(
      vigencia("AUTORIZADO", [], "FACTURA_B", {
        ambiente: "HOMOLOGACION",
        ambienteDelPuntoDeVenta: "HOMOLOGACION",
      }),
    ).toBeNull();
    expect(
      vigencia("AUTORIZADO", [], "FACTURA_B", {
        ambiente: "PRODUCCION",
        ambienteDelPuntoDeVenta: "HOMOLOGACION",
      }),
    ).toBe("DE_OTRO_AMBIENTE");
  });

  it("DESCARTADO y RECHAZADO salen del estado, con notas o sin ellas", () => {
    expect(vigencia("DESCARTADO")).toBe("DESCARTADO");
    expect(vigencia("RECHAZADO")).toBe("RECHAZADO");
    expect(vigencia("DESCARTADO", [nota("100.00")])).toBe("DESCARTADO");
  });

  it("los que están en camino a ARCA y los autorizados sin notas son vigentes", () => {
    for (const estado of [
      "PENDIENTE",
      "EN_VALIDACION",
      "INCIERTO",
      "CONFLICTO",
      "AUTORIZADO",
    ] as const) {
      expect(vigencia(estado), estado).toBeNull();
    }
  });

  it("una nota de crédito AUTORIZADA por el total la deja no vigente; por un centavo menos, no", () => {
    expect(vigencia("AUTORIZADO", [nota("100.00")])).toBe("ACREDITADO_TOTAL");
    expect(vigencia("AUTORIZADO", [nota("100.01")])).toBe("ACREDITADO_TOTAL");
    expect(vigencia("AUTORIZADO", [nota("99.99")])).toBeNull();
  });

  it("varias notas autorizadas que suman el total también", () => {
    expect(vigencia("AUTORIZADO", [nota("60.00"), nota("40.00")])).toBe("ACREDITADO_TOTAL");
  });

  it("una nota total SIN autorizar no la deja no vigente (si ARCA la rechaza, valdría y se habría emitido otra)", () => {
    for (const estado of [
      "PENDIENTE",
      "EN_VALIDACION",
      "INCIERTO",
      "CONFLICTO",
      "RECHAZADO",
      "DESCARTADO",
    ] as const) {
      expect(vigencia("AUTORIZADO", [nota("100.00", estado)]), estado).toBeNull();
    }
  });

  it("una nota de débito citada no acredita; una nota de crédito en sí es vigente", () => {
    expect(vigencia("AUTORIZADO", [nota("100.00", "AUTORIZADO", "NOTA_DEBITO_B")])).toBeNull();
    expect(vigencia("AUTORIZADO", [nota("100.00")], "NOTA_CREDITO_B")).toBeNull();
  });

  it("los motivos son los cuatro del contrato", () => {
    expect(MOTIVOS_DE_NO_VIGENCIA).toEqual([
      "DESCARTADO",
      "RECHAZADO",
      "ACREDITADO_TOTAL",
      "DE_OTRO_AMBIENTE",
    ]);
  });
});

describe("facturacionDeFacturas (C2: ¿el ticket está facturado y cuánto tiene acreditado en firme?)", () => {
  const factura = (
    total: string,
    notas: NotaParaAcreditar[] = [],
    estado: EstadoDeComprobanteArca = "AUTORIZADO",
    ambiente: Ambiente = "PRODUCCION",
  ) => ({
    tipo: "FACTURA_B" as const,
    estado,
    total: importe(total),
    ambiente,
    ambienteDelPuntoDeVenta: "PRODUCCION" as Ambiente,
    notas,
  });
  const f = (...facturas: ReturnType<typeof factura>[]) => {
    const r = facturacionDeFacturas(facturas, ARS);
    return { facturado: r.facturado, acreditado: importeATexto(r.acreditadoFirme) };
  };

  it("sin facturas: no está facturado y no hay acreditado", () => {
    expect(f()).toEqual({ facturado: false, acreditado: "0.00" });
  });

  it("una factura autorizada sin notas: facturado, acreditado cero", () => {
    expect(f(factura("1000.00"))).toEqual({ facturado: true, acreditado: "0.00" });
  });

  it("solo cuentan las notas AUTORIZADAS: una pendiente, en validación, incierta, en conflicto o rechazada no alcanza", () => {
    const notas = [
      nota("100.00", "AUTORIZADO"),
      nota("200.00", "PENDIENTE"),
      nota("300.00", "EN_VALIDACION"),
      nota("400.00", "INCIERTO"),
      nota("500.00", "CONFLICTO"),
      nota("600.00", "RECHAZADO"),
      nota("700.00", "DESCARTADO"),
    ];
    expect(f(factura("5000.00", notas))).toEqual({ facturado: true, acreditado: "100.00" });
  });

  it("una nota de débito que cita la factura no acredita nada", () => {
    expect(f(factura("1000.00", [nota("300.00", "AUTORIZADO", "NOTA_DEBITO_B")]))).toEqual({
      facturado: true,
      acreditado: "0.00",
    });
  });

  it("una factura acreditada por completo SIGUE siendo facturada (su plata se devuelve con sus notas)", () => {
    expect(f(factura("1000.00", [nota("1000.00")]))).toEqual({
      facturado: true,
      acreditado: "1000.00",
    });
  });

  it("una factura descartada, rechazada o de otro ambiente NO cuenta como facturada ni suma sus notas", () => {
    expect(f(factura("1000.00", [nota("1000.00")], "DESCARTADO"))).toEqual({
      facturado: false,
      acreditado: "0.00",
    });
    expect(f(factura("1000.00", [nota("1000.00")], "RECHAZADO"))).toEqual({
      facturado: false,
      acreditado: "0.00",
    });
    expect(f(factura("1000.00", [nota("1000.00")], "AUTORIZADO", "HOMOLOGACION"))).toEqual({
      facturado: false,
      acreditado: "0.00",
    });
  });

  it("una factura pendiente de ARCA ya cuenta como facturada (falla cerrado: pide la nota)", () => {
    expect(f(factura("1000.00", [], "PENDIENTE"))).toEqual({ facturado: true, acreditado: "0.00" });
  });

  it("una factura reemitida: suma lo acreditado de las dos y solo las vigentes para el «facturado»", () => {
    expect(
      f(
        factura("1000.00", [nota("1000.00")]),
        factura("1000.00", [nota("250.50")]),
        factura("900.00", [nota("900.00")], "DESCARTADO"),
      ),
    ).toEqual({ facturado: true, acreditado: "1250.50" });
  });
});

describe("faltaAcreditar: lo que la pantalla propone acreditar (dueño, 28/12/2026)", () => {
  const ars = (monto: string) => importeDesdeTexto(ARS, monto);
  const factura = {
    total: ars("1000.00"),
    alicuotas: [
      { alicuota: "21", total: ars("700.00") },
      { alicuota: "10.5", total: ars("300.00") },
    ],
  };
  const nota = (
    total: string,
    alicuotas: readonly (readonly [string, string])[] = [],
    estado: EstadoDeComprobanteArca = "AUTORIZADO",
    tipo: TipoDeComprobante = "NOTA_CREDITO_B",
  ) => ({
    tipo,
    estado,
    total: ars(total),
    alicuotas: alicuotas.map(([alicuota, t]) => ({ alicuota, total: ars(t) })),
  });
  const firmes = (f: typeof factura, n: ReturnType<typeof nota>[]) =>
    faltaAcreditar(f, n, CUENTA_COMO_ACREDITADA_FIRME);
  const falta = (total: string, a21: string, a105: string) => ({
    total: ars(total),
    alicuotas: [
      { alicuota: "21", total: ars(a21) },
      { alicuota: "10.5", total: ars(a105) },
    ],
  });

  it("sin notas no propone nada distinto", () => {
    expect(firmes(factura, [])).toBeNull();
  });
  it("una y dos notas parciales, por alícuota", () => {
    const primera = nota("400.00", [["21", "400.00"]]);
    expect(firmes(factura, [primera])).toEqual(falta("600.00", "300.00", "300.00"));
    expect(firmes(factura, [primera, nota("100.00", [["10.5", "100.00"]])])).toEqual(
      falta("500.00", "300.00", "200.00"),
    );
  });
  it.each([
    "PENDIENTE",
    "EN_VALIDACION",
    "INCIERTO",
    "CONFLICTO",
    "RECHAZADO",
    "DESCARTADO",
  ] as const)("una nota %s no cuenta", (estado) => {
    expect(firmes(factura, [nota("400.00", [["21", "400.00"]], estado)])).toBeNull();
  });
  it("una nota de débito no cuenta", () => {
    expect(firmes(factura, [nota("400.00", [], "AUTORIZADO", "NOTA_DEBITO_B")])).toBeNull();
  });
  it("sin alícuotas (letra C) va por el total", () => {
    expect(firmes({ total: ars("1000.00"), alicuotas: [] }, [nota("400.00")])).toEqual({
      total: ars("600.00"),
      alicuotas: [],
    });
  });
  it("una alícuota acreditada de más queda en cero, sin negativos", () => {
    expect(firmes(factura, [nota("800.00", [["21", "800.00"]])])).toEqual(
      falta("200.00", "0.00", "300.00"),
    );
  });
  it.each(["1000.00", "1400.00"])("acreditada por %s no propone nada: queda como hoy", (total) => {
    expect(firmes(factura, [nota(total, [["21", total]])])).toBeNull();
  });
});

describe("excesoDeAcreditacion: el tope al emitir (dueño, 29/12/2026)", () => {
  const exceso = (nueva: string, ...notas: NotaParaAcreditar[]) =>
    excesoDeAcreditacion(importe("121.00"), notas, importe(nueva));
  const supera = (enTramite: string | null, falta: string) => ({
    codigo: "NOTA_SUPERA_LO_FACTURADO",
    enTramite,
    falta,
  });

  it("hasta el total entra, justo incluido; un centavo más no", () => {
    expect(exceso("121.00")).toBeNull();
    expect(exceso("121.01")).toEqual(supera(null, "121.00"));
    expect(exceso("60.50", nota("60.50"))).toBeNull();
    expect(exceso("60.51", nota("60.50"))).toEqual(supera(null, "60.50"));
  });

  it.each(["PENDIENTE", "EN_VALIDACION", "INCIERTO", "CONFLICTO"] as const)(
    "%s cuenta y se informa como en trámite, sin lo autorizado",
    (estado) => {
      expect(exceso("0.01", nota("21.00"), nota("100.00", estado))).toEqual(
        supera("100.00", "0.00"),
      );
    },
  );

  it.each(["RECHAZADO", "DESCARTADO"] as const)("%s libera su importe", (estado) => {
    expect(exceso("121.00", nota("121.00", estado))).toBeNull();
  });

  it("una nota de débito no ocupa lugar", () => {
    expect(exceso("121.00", nota("50.00", "AUTORIZADO", "NOTA_DEBITO_B"))).toBeNull();
  });
});

describe("sobre una factura cuentan también las notas en trámite (dueño, 29/12/2026)", () => {
  const factura = { total: importe("121.00"), alicuotas: [] };
  const conDesglose = (total: string, estado: EstadoDeComprobanteArca) => ({
    ...nota(total, estado),
    alicuotas: [],
  });

  it.each(["PENDIENTE", "EN_VALIDACION", "INCIERTO", "CONFLICTO"] as const)(
    "una nota %s se resta de lo que se propone",
    (estado) => {
      expect(
        faltaAcreditar(factura, [conDesglose("21.00", estado)], CUENTA_COMO_ACREDITADA),
      ).toEqual({ total: importe("100.00"), alicuotas: [] });
    },
  );

  it("sin resto y con algo en trámite dice cuánto; con resto, o todo autorizado, o rechazado, no", () => {
    const total = importe("121.00");
    expect(enTramiteQueCubre("FACTURA_B", total, [nota("121.00", "PENDIENTE")])).toBe("121.00");
    expect(enTramiteQueCubre("FACTURA_B", total, [nota("21.00"), nota("100.00", "INCIERTO")])).toBe(
      "100.00",
    );
    expect(enTramiteQueCubre("FACTURA_B", total, [nota("120.99", "PENDIENTE")])).toBeNull();
    expect(enTramiteQueCubre("FACTURA_B", total, [nota("121.00")])).toBeNull();
    expect(enTramiteQueCubre("FACTURA_B", total, [nota("121.00", "RECHAZADO")])).toBeNull();
    // Sobre una nota de débito no hay tope: tampoco este aviso.
    expect(enTramiteQueCubre("NOTA_DEBITO_B", total, [nota("121.00", "PENDIENTE")])).toBeNull();
  });
});

describe("excesoDeAcreditacion: el tope al emitir (dueño, 29/12/2026)", () => {
  const exceso = (nueva: string, ...notas: NotaParaAcreditar[]) =>
    excesoDeAcreditacion(importe("121.00"), notas, importe(nueva));
  const supera = (enTramite: string | null, falta: string) => ({
    codigo: "NOTA_SUPERA_LO_FACTURADO",
    enTramite,
    falta,
  });

  it("hasta el total entra, justo incluido; un centavo más no", () => {
    expect(exceso("121.00")).toBeNull();
    expect(exceso("121.01")).toEqual(supera(null, "121.00"));
    expect(exceso("60.50", nota("60.50"))).toBeNull();
    expect(exceso("60.51", nota("60.50"))).toEqual(supera(null, "60.50"));
  });

  it.each(["PENDIENTE", "EN_VALIDACION", "INCIERTO", "CONFLICTO"] as const)(
    "%s cuenta y se informa como en trámite, sin lo autorizado",
    (estado) => {
      expect(exceso("0.01", nota("21.00"), nota("100.00", estado))).toEqual(
        supera("100.00", "0.00"),
      );
    },
  );

  it.each(["RECHAZADO", "DESCARTADO"] as const)("%s libera su importe", (estado) => {
    expect(exceso("121.00", nota("121.00", estado))).toBeNull();
  });

  it("una nota de débito no ocupa lugar", () => {
    expect(exceso("121.00", nota("50.00", "AUTORIZADO", "NOTA_DEBITO_B"))).toBeNull();
  });
});

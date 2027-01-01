import { describe, expect, it } from "vitest";
import {
  CANTIDAD_MAXIMA_DE_BILLETES,
  DENOMINACIONES_DE_BILLETES,
} from "../../src/modulos/caja/publico";
import type { AccionesDeLaPantallaDeCaja } from "../../apps/web/ui/plantillas/caja/lista-de-caja";
import {
  botonesDeLaCaja,
  cabeceraDeJornada,
  diferenciaDe,
  efectivoEsperado,
  estadoDeLaCaja,
  fechaParaMostrar,
  importeDeLaCajaParaMostrar,
  limitarElTexto,
  lineaDeMovimiento,
  puedeAbrir,
  resumenDeLaUltimaSesion,
  rotuloDelMovimiento,
  rotuloDeLaCuenta,
  rotuloDelMedio,
  sumaDeImportes,
  textoDelEfectivo,
  tonoDeLaDiferencia,
  totalesPorMedio,
  type MovimientoDeLaCaja,
  type UltimaSesionDeLaCaja,
} from "../../apps/web/ui/plantillas/caja/modelo-de-la-caja";
import {
  CONTEO_EN_BLANCO,
  claveDeLinea,
  conBilletes,
  conConformeAlternado,
  conConformeGeneral,
  conContado,
  conMonedas,
  diferenciaDeUnMedio,
  diferenciaDelEfectivo,
  etiquetaDeBillete,
  reglaDeBilletes,
  subtotalDeBilletes,
  totalContadoDelEfectivo,
  vistaDelConteo,
  type ConteoDeLaCaja,
} from "../../apps/web/ui/plantillas/caja/modelo-de-conteo-de-caja";
import {
  armarElPedidoDeApertura,
  armarElPedidoDeCancelacion,
  armarElPedidoDeCierre,
  armarElPedidoDeDeclaracion,
  armarElPedidoDeSesion,
} from "../../apps/web/ui/plantillas/caja/pedidos-de-caja";

/**
 * Los modelos de vista de la pantalla «Caja» del mostrador (maqueta `caja.html`) y los pedidos de sus acciones, con los textos reales del catálogo: estados, cabecera, efectivo esperado,
 * líneas de movimientos (solo lectura), resumen de la última sesión, botones apagados por permisos, conteo de billetes, total contado, diferencias, «Conforme» y el pedido de cierre.
 */
const ARS = (monto: string) => ({ moneda: "ARS", monto });
const efectivo = (esperado: string) => ({
  medioDePagoId: "m-ef",
  medioTipo: "EFECTIVO",
  medioNombre: null,
  cuentaDeCobroId: null,
  cuentaNombre: null,
  esperado: ARS(esperado),
});
const debito = (esperado: string) => ({
  medioDePagoId: "m-de",
  medioTipo: "TARJETA_DEBITO",
  medioNombre: null,
  cuentaDeCobroId: "c-1",
  cuentaNombre: "Posnet 1",
  esperado: ARS(esperado),
});
const qr = (esperado: string) => ({
  medioDePagoId: "m-qr",
  medioTipo: "QR",
  medioNombre: null,
  cuentaDeCobroId: null,
  cuentaNombre: null,
  esperado: ARS(esperado),
});
const movimiento = (cambios: Partial<MovimientoDeLaCaja> = {}): MovimientoDeLaCaja => ({
  id: "mv1",
  clase: "EGRESO_MANUAL",
  nombre: "EGRESO_MANUAL",
  medioTipo: "EFECTIVO",
  medioNombre: null,
  cuentaNombre: null,
  importe: ARS("-2500.00"),
  motivo: "Compra de hielo",
  anuladoPor: null,
  ...cambios,
});

describe("rótulos y formato", () => {
  it("el nombre de cada movimiento sale del catálogo; uno desconocido no se muestra crudo (sale vacío)", () => {
    expect(rotuloDelMovimiento("FONDO_INICIAL")).toBe("Fondo inicial");
    expect(rotuloDelMovimiento("COBRO")).toBe("Cobro");
    expect(rotuloDelMovimiento("ANULACION")).toBe("Anulación");
    expect(rotuloDelMovimiento("INGRESO_MANUAL")).toBe("Ingreso manual");
    expect(rotuloDelMovimiento("AJUSTE")).toBe("Ajuste");
    expect(rotuloDelMovimiento("EGRESO_MANUAL")).toBe("Egreso manual");
    expect(rotuloDelMovimiento("PAGO_A_PROVEEDOR")).toBe("Pago a proveedor");
    expect(rotuloDelMovimiento("SALIDA_DE_DINERO")).toBe("Salida de dinero");
    expect(rotuloDelMovimiento("DEVOLUCION")).toBe("Devolución");
    expect(rotuloDelMovimiento("OTRA")).toBe("");
    expect(rotuloDelMovimiento("toString")).toBe("");
  });

  it("el medio se lee por su nombre propio o, sin él, por el de su tipo; la cuenta solo la llevan los que no son efectivo", () => {
    expect(rotuloDelMedio("TARJETA_DEBITO", null)).toBe("Tarjeta de débito");
    expect(rotuloDelMedio("TARJETA_DEBITO", "")).toBe("Tarjeta de débito");
    expect(rotuloDelMedio("TARJETA_DEBITO", "Débito Visa")).toBe("Débito Visa");
    expect(rotuloDeLaCuenta("EFECTIVO", "Caja")).toBeNull();
    expect(rotuloDeLaCuenta("QR", null)).toBe("Sin cuenta");
    expect(rotuloDeLaCuenta("QR", "")).toBe("Sin cuenta");
    expect(rotuloDeLaCuenta("TARJETA_DEBITO", "Posnet 1")).toBe("Posnet 1");
  });

  it("los importes salen con el formato es-AR y las fechas por texto, sin correrse de día", () => {
    expect(importeDeLaCajaParaMostrar(ARS("1500000.00"))).toBe("$ 1.500.000,00");
    expect(importeDeLaCajaParaMostrar(ARS("-2500.00"))).toBe("-$ 2.500,00");
    expect(fechaParaMostrar("2026-11-09")).toBe("09/11/2026");
    expect(fechaParaMostrar("2026-01-01")).toBe("01/01/2026");
    expect(cabeceraDeJornada("2026-11-09", "06:00")).toBe("Jornada 09/11/2026 · Corte 06:00");
  });

  it("el estado: sin sesión «Cerrada»; con sesión, abierta o en cierre, «Abierta»", () => {
    expect(estadoDeLaCaja("SIN_SESION")).toEqual({ texto: "Cerrada", tono: "aviso" });
    expect(estadoDeLaCaja("ABIERTA")).toEqual({ texto: "Abierta", tono: "exito" });
    expect(estadoDeLaCaja("EN_CIERRE")).toEqual({ texto: "Abierta", tono: "exito" });
  });

  it("limita el texto al largo que dice su dato y valida lo mínimo para abrir", () => {
    expect(limitarElTexto("abcdef", 3)).toBe("abc");
    expect(limitarElTexto("ab", 3)).toBe("ab");
    expect(limitarElTexto("abc", 3)).toBe("abc");
    expect(puedeAbrir("0.00")).toBe(true);
    expect(puedeAbrir("")).toBe(false);
  });
});

describe("efectivo esperado", () => {
  it("suma exacta de las líneas de efectivo, sin perder centavos", () => {
    expect(sumaDeImportes([ARS("0.10"), ARS("0.20")])).toBe("0.30");
    expect(sumaDeImportes([])).toBe("0.00");
    expect(sumaDeImportes([ARS("999999999999.99"), ARS("0.01")])).toBe("1000000000000.00");
    expect(efectivoEsperado([efectivo("15000.00"), debito("52300.00"), efectivo("100.50")])).toBe(
      "15100.50",
    );
    expect(efectivoEsperado([debito("52300.00")])).toBe("0.00");
    expect(textoDelEfectivo([efectivo("18400.00"), debito("52300.00")])).toBe(
      "Efectivo: $ 18.400,00",
    );
  });
});

describe("botones apagados por permisos y por estado", () => {
  const todo: AccionesDeLaPantallaDeCaja = {
    abrir: true,
    iniciarCierre: true,
    cancelarCierre: true,
    cerrar: true,
  };
  const nada: AccionesDeLaPantallaDeCaja = {
    abrir: false,
    iniciarCierre: false,
    cancelarCierre: false,
    cerrar: false,
  };
  it("abrir solo sin sesión; cerrar con la caja abierta o en cierre", () => {
    expect(botonesDeLaCaja("SIN_SESION", todo)).toEqual({ abrir: true, cerrar: false });
    expect(botonesDeLaCaja("ABIERTA", todo)).toEqual({ abrir: false, cerrar: true });
    expect(botonesDeLaCaja("EN_CIERRE", todo)).toEqual({ abrir: false, cerrar: true });
  });

  it("sin permiso todo apagado; cada botón mira su acción", () => {
    for (const estado of ["SIN_SESION", "ABIERTA", "EN_CIERRE"]) {
      expect(botonesDeLaCaja(estado, nada)).toEqual({ abrir: false, cerrar: false });
    }
    expect(botonesDeLaCaja("ABIERTA", { ...todo, iniciarCierre: false }).cerrar).toBe(false);
    expect(botonesDeLaCaja("SIN_SESION", { ...todo, abrir: false }).abrir).toBe(false);
  });
});

describe("líneas de movimientos (solo lectura)", () => {
  it("una línea trae su clase, el medio, el motivo y el importe; sin botón de anular", () => {
    expect(
      lineaDeMovimiento(movimiento({ clase: "COBRO", nombre: "COBRO", motivo: "Mesa 4" })),
    ).toEqual({
      id: "mv1",
      clase: "Cobro",
      anulado: false,
      motivo: "Mesa 4",
      rubro: null,
      delIngreso: null,
      detalle: "Efectivo",
      importe: "-$ 2.500,00",
    });
  });

  it("un egreso se muestra por su nombre (pago a proveedor, salida de dinero, devolución, egreso manual), nunca por la clase interna", () => {
    const nombres = (
      ["PAGO_A_PROVEEDOR", "SALIDA_DE_DINERO", "DEVOLUCION", "EGRESO_MANUAL"] as const
    ).map((nombre) => lineaDeMovimiento(movimiento({ clase: "EGRESO_MANUAL", nombre })).clase);
    expect(nombres).toEqual([
      "Pago a proveedor",
      "Salida de dinero",
      "Devolución",
      "Egreso manual",
    ]);
    for (const n of nombres) expect(n).not.toMatch(/[A-Z]_[A-Z]/);
  });

  it("marca el anulado, lleva la cuenta de un medio que no es efectivo y el motivo si hay", () => {
    const l = lineaDeMovimiento(
      movimiento({
        clase: "COBRO",
        nombre: "COBRO",
        medioTipo: "TARJETA_DEBITO",
        cuentaNombre: "Posnet 1",
        importe: ARS("52300.00"),
        motivo: null,
        anuladoPor: "mv9",
      }),
    );
    expect(l).toMatchObject({
      clase: "Cobro",
      anulado: true,
      motivo: null,
      detalle: "Tarjeta de débito · Posnet 1",
      importe: "$ 52.300,00",
    });
    expect(lineaDeMovimiento(movimiento({ medioTipo: "QR", cuentaNombre: null })).detalle).toBe(
      "QR · Sin cuenta",
    );
    expect(lineaDeMovimiento(movimiento({ medioNombre: "Billetera" })).detalle).toBe("Billetera");
  });
});

describe("resumen de la última sesión", () => {
  const ultima: UltimaSesionDeLaCaja = {
    observacion: "Faltaron 100 pesos de vuelto",
    arqueo: [
      {
        ...efectivo("50900.00"),
        contado: ARS("50800.00"),
        conforme: false,
        diferencia: ARS("-100.00"),
      },
      { ...debito("52300.00"), contado: ARS("52300.00"), conforme: false, diferencia: ARS("0.00") },
      { ...qr("9500.00"), contado: null, conforme: true, diferencia: null },
      {
        ...debito("1.00"),
        medioDePagoId: "m-cr",
        cuentaDeCobroId: null,
        cuentaNombre: null,
        contado: null,
        conforme: false,
        diferencia: null,
      },
    ],
  };

  it("una fila por medio y cuenta: lo contado o «Conforme», el esperado y la diferencia solo si no es conforme", () => {
    const r = resumenDeLaUltimaSesion(ultima);
    expect(r.observacion).toBe("Faltaron 100 pesos de vuelto");
    expect(r.filas).toEqual([
      {
        clave: "m-ef|",
        titulo: "Efectivo",
        cuenta: null,
        principal: "$ 50.800,00",
        secundaria: "Esperado $\u00a050.900,00 · Diferencia -$\u00a0100,00",
        tonoDeLaDiferencia: "peligro",
      },
      {
        clave: "m-de|c-1",
        titulo: "Tarjeta de débito",
        cuenta: "Posnet 1",
        principal: "$ 52.300,00",
        secundaria: "Esperado $\u00a052.300,00 · Diferencia $\u00a00,00",
        tonoDeLaDiferencia: null,
      },
      {
        clave: "m-qr|",
        titulo: "QR",
        cuenta: "Sin cuenta",
        principal: "Conforme",
        secundaria: "Esperado $\u00a09.500,00",
        tonoDeLaDiferencia: null,
      },
      {
        clave: "m-cr|",
        titulo: "Tarjeta de débito",
        cuenta: "Sin cuenta",
        principal: "Sin declarar",
        secundaria: "Esperado $\u00a01,00",
        tonoDeLaDiferencia: null,
      },
    ]);
  });

  it("sin observación no hay texto", () => {
    expect(resumenDeLaUltimaSesion({ ...ultima, observacion: null }).observacion).toBeNull();
    expect(resumenDeLaUltimaSesion({ ...ultima, observacion: "" }).observacion).toBeNull();
  });
});

describe("diferencias", () => {
  it("contado menos esperado, exacto; sin contado no hay diferencia", () => {
    expect(diferenciaDe("50.10", "50.30")).toBe("-0.20");
    expect(diferenciaDe("100.00", "50.00")).toBe("50.00");
    expect(diferenciaDe(null, "50.00")).toBeNull();
  });

  it("falta en rojo, sobra en aviso, cero y nada sin tono", () => {
    expect(tonoDeLaDiferencia("-0.01")).toBe("peligro");
    expect(tonoDeLaDiferencia("0.01")).toBe("aviso");
    expect(tonoDeLaDiferencia("0.00")).toBeNull();
    expect(tonoDeLaDiferencia(null)).toBeNull();
  });
});

describe("conteo de billetes y total contado", () => {
  const conteo: ConteoDeLaCaja = {
    sesionId: "s1",
    lineas: [
      { ...efectivo("18400.00"), contarConBilletes: true },
      { ...debito("52300.00"), contarConBilletes: false },
      { ...qr("9500.00"), contarConBilletes: false },
    ],
    denominaciones: [20000, 10000, 2000, 1000, 500, 200, 100],
    cantidadMaximaDeBilletes: 99999,
  };

  it("la vista trae el esperado del efectivo, los billetes con su rótulo y una fila por cada otro medio", () => {
    const v = vistaDelConteo(conteo);
    expect(v.efectivo).toEqual({ esperado: "18400.00", esperadoParaMostrar: "$\u00a018.400,00" });
    expect(v.billetes.map((b) => b.etiqueta)).toEqual([
      "$ 20.000",
      "$ 10.000",
      "$ 2.000",
      "$ 1.000",
      "$ 500",
      "$ 200",
      "$ 100",
    ]);
    expect(v.reglaDeBilletes).toEqual({ decimales: 0, enterosMaximos: 5 });
    expect(v.otros).toEqual([
      {
        clave: "m-de|c-1",
        medioDePagoId: "m-de",
        cuentaDeCobroId: "c-1",
        titulo: "Tarjeta de débito",
        cuenta: "Posnet 1",
        esperado: "52300.00",
        esperadoParaMostrar: "$\u00a052.300,00",
      },
      {
        clave: "m-qr|",
        medioDePagoId: "m-qr",
        cuentaDeCobroId: null,
        titulo: "QR",
        cuenta: "Sin cuenta",
        esperado: "9500.00",
        esperadoParaMostrar: "$\u00a09.500,00",
      },
    ]);
  });

  it("las denominaciones y el tope reales del dominio caben en la regla de la pantalla", () => {
    expect(DENOMINACIONES_DE_BILLETES.length).toBeGreaterThan(0);
    expect(reglaDeBilletes(CANTIDAD_MAXIMA_DE_BILLETES).enterosMaximos).toBe(
      String(CANTIDAD_MAXIMA_DE_BILLETES).length,
    );
    expect(reglaDeBilletes(9).enterosMaximos).toBe(1);
    expect(etiquetaDeBillete(20000)).toBe("$ 20.000");
  });

  it("subtotal de una denominación: exacto y vacío si no se escribió cantidad", () => {
    expect(subtotalDeBilletes(20000, "2")).toBe("40000.00");
    expect(subtotalDeBilletes(100, "0")).toBe("0.00");
    expect(subtotalDeBilletes(20000, "99999")).toBe("1999980000.00");
    expect(subtotalDeBilletes(100, "")).toBeNull();
    expect(subtotalDeBilletes(100, "x")).toBeNull();
  });

  it("total contado: billetes más monedas; lo no escrito suma cero; sin nada escrito no hay total", () => {
    const d = conteo.denominaciones;
    expect(totalContadoDelEfectivo(d, {}, "")).toBeNull();
    expect(totalContadoDelEfectivo(d, { "20000": "" }, "")).toBeNull();
    expect(
      totalContadoDelEfectivo(d, { "20000": "2", "2000": "5", "500": "1", "100": "3" }, ""),
    ).toBe("50800.00");
    expect(totalContadoDelEfectivo(d, {}, "12.50")).toBe("12.50");
    expect(totalContadoDelEfectivo(d, { "100": "1" }, "0.35")).toBe("100.35");
    expect(totalContadoDelEfectivo(d, { "100": "0" }, "")).toBe("0.00");
    expect(totalContadoDelEfectivo(d, { "20000": "2", "10": "9" }, "")).toBe("40000.00");
    expect(totalContadoDelEfectivo(d, { "20000": "x", "500": "2" }, "")).toBe("1000.00");
  });

  it("un total fuera del rango del dinero no rompe la pantalla: no se muestra", () => {
    expect(totalContadoDelEfectivo([100], { "100": "99999" }, "9999999999999999.99")).toBeNull();
  });

  it("la diferencia del efectivo: vacía sin total, con signo y tono si hay", () => {
    expect(diferenciaDelEfectivo(null, "18400.00")).toEqual({ texto: "", tono: null });
    expect(diferenciaDelEfectivo("18300.00", "18400.00")).toEqual({
      texto: "-$\u00a0100,00",
      tono: "peligro",
    });
    expect(diferenciaDelEfectivo("18500.00", "18400.00")).toEqual({
      texto: "$\u00a0100,00",
      tono: "aviso",
    });
    expect(diferenciaDelEfectivo("18400.00", "18400.00")).toEqual({
      texto: "$\u00a00,00",
      tono: null,
    });
  });

  it("la diferencia de un medio: «Conforme», «Sin declarar» o contado menos esperado", () => {
    const fila = vistaDelConteo(conteo).otros[0]!;
    expect(diferenciaDeUnMedio(fila, "", true)).toEqual({ texto: "Conforme", tono: null });
    expect(diferenciaDeUnMedio(fila, "52300.00", true)).toEqual({ texto: "Conforme", tono: null });
    expect(diferenciaDeUnMedio(fila, "", false)).toEqual({ texto: "Sin declarar", tono: null });
    expect(diferenciaDeUnMedio(fila, "52300.00", false)).toEqual({
      texto: "$\u00a00,00",
      tono: null,
    });
    expect(diferenciaDeUnMedio(fila, "18400.00", false)).toEqual({
      texto: "-$\u00a033.900,00",
      tono: "peligro",
    });
  });
});

describe("estado del conteo: «Conforme» y «Conforme general»", () => {
  const filas = vistaDelConteo({
    sesionId: "s1",
    lineas: [
      { ...debito("1.00"), contarConBilletes: false },
      { ...qr("2.00"), contarConBilletes: false },
    ],
    denominaciones: [100],
    cantidadMaximaDeBilletes: 99999,
  }).otros;
  const [a, b] = filas as [(typeof filas)[number], (typeof filas)[number]];

  it("escribir billetes y monedas", () => {
    expect(CONTEO_EN_BLANCO.monedas).toBe("");
    expect(conBilletes(CONTEO_EN_BLANCO, 100, "3").billetes).toEqual({ "100": "3" });
    expect(conMonedas(CONTEO_EN_BLANCO, "5.00").monedas).toBe("5.00");
    expect(claveDeLinea("m", null)).toBe("m|");
    expect(claveDeLinea("m", "c")).toBe("m|c");
  });

  it("declarar un total saca el «conforme» de esa línea; borrar el total lo deja como está", () => {
    const conforme = conConformeAlternado(CONTEO_EN_BLANCO, a.clave);
    expect(conforme.conformes[a.clave]).toBe(true);
    const declarado = conContado(conforme, a.clave, "1.00");
    expect(declarado.conformes[a.clave]).toBe(false);
    expect(declarado.contados[a.clave]).toBe("1.00");
    const borrado = conContado(conConformeAlternado(CONTEO_EN_BLANCO, a.clave), a.clave, "");
    expect(borrado.conformes[a.clave]).toBe(true);
  });

  it("«Conforme» alterna y vacía el total; volver a tocarlo lo desmarca sin tocar lo escrito", () => {
    const con = conConformeAlternado(conContado(CONTEO_EN_BLANCO, a.clave, "1.00"), a.clave);
    expect(con.conformes[a.clave]).toBe(true);
    expect(con.contados[a.clave]).toBe("");
    const sin = conConformeAlternado(conContado(con, b.clave, "2.00"), a.clave);
    expect(sin.conformes[a.clave]).toBe(false);
    expect(sin.contados[b.clave]).toBe("2.00");
  });

  it("«Conforme general» marca las líneas sin total declarado y deja las declaradas", () => {
    const e = conConformeGeneral(conContado(CONTEO_EN_BLANCO, b.clave, "2.00"), filas);
    expect(e.conformes[a.clave]).toBe(true);
    expect(e.conformes[b.clave]).toBe(false);
    expect(conConformeGeneral(CONTEO_EN_BLANCO, filas).conformes).toEqual({
      [a.clave]: true,
      [b.clave]: true,
    });
  });
});

describe("pedidos de las acciones", () => {
  it("abrir y la sesión llevan solo lo que la frontera lee", () => {
    expect(armarElPedidoDeApertura("k1", "caja1", "15000.00")).toEqual({
      claveDeIdempotencia: "k1",
      cajaId: "caja1",
      fondoInicial: "15000.00",
    });
    expect(armarElPedidoDeSesion("s1")).toEqual({ sesionId: "s1" });
  });

  const filas = vistaDelConteo({
    sesionId: "s1",
    lineas: [
      { ...debito("1.00"), contarConBilletes: false },
      { ...qr("2.00"), contarConBilletes: false },
    ],
    denominaciones: [20000, 100],
    cantidadMaximaDeBilletes: 99999,
  }).otros;
  const [a, b] = filas as [(typeof filas)[number], (typeof filas)[number]];

  it("cierre: solo los billetes con cantidad, las monedas y los medios declarados; el resto conforme", () => {
    const estado = {
      billetes: { "20000": "2", "100": "" },
      monedas: "5.50",
      contados: { [a.clave]: "52300.00" },
      conformes: { [b.clave]: true },
    };
    expect(armarElPedidoDeCierre("s1", [20000, 100], filas, estado, "obs")).toEqual({
      sesionId: "s1",
      conteo: { billetes: [{ denominacion: 20000, cantidad: 2 }], monedas: "5.50" },
      otros: [{ medioDePagoId: "m-de", cuentaDeCobroId: "c-1", contado: "52300.00" }],
      conformeGeneral: true,
      observacion: "obs",
    });
  });

  it("cierre: sin nada en el efectivo va `conteo: null`; con billetes en cero va el conteo; sin monedas viajan vacías", () => {
    const vacio = armarElPedidoDeCierre(
      "s1",
      [20000, 100],
      filas,
      { billetes: {}, monedas: "", contados: {}, conformes: {} },
      "",
    );
    expect(vacio.conteo).toBeNull();
    const conCero = armarElPedidoDeCierre(
      "s1",
      [20000, 100],
      filas,
      { billetes: { "100": "0" }, monedas: "", contados: {}, conformes: {} },
      "",
    );
    expect(conCero.conteo).toEqual({ billetes: [{ denominacion: 100, cantidad: 0 }], monedas: "" });
    const soloMonedas = armarElPedidoDeCierre(
      "s1",
      [20000, 100],
      filas,
      { billetes: {}, monedas: "1.00", contados: {}, conformes: {} },
      "",
    );
    expect(soloMonedas.conteo).toEqual({ billetes: [], monedas: "1.00" });
  });

  it("cierre: «conforme general» solo si TODA línea sin total quedó conforme; una que no, y el servidor lo rechaza", () => {
    const base = { billetes: { "100": "1" }, monedas: "" };
    const unaSinResolver = armarElPedidoDeCierre(
      "s1",
      [100],
      filas,
      { ...base, contados: {}, conformes: { [a.clave]: true } },
      "",
    );
    expect(unaSinResolver.conformeGeneral).toBe(false);
    expect(unaSinResolver.otros).toEqual([]);
    const todasDeclaradas = armarElPedidoDeCierre(
      "s1",
      [100],
      filas,
      { ...base, contados: { [a.clave]: "1.00", [b.clave]: "2.00" }, conformes: {} },
      "",
    );
    expect(todasDeclaradas.conformeGeneral).toBe(false);
    expect(todasDeclaradas.otros).toHaveLength(2);
    const conformeYDeclarado = armarElPedidoDeCierre(
      "s1",
      [100],
      filas,
      { ...base, contados: { [a.clave]: "1.00" }, conformes: { [a.clave]: true, [b.clave]: true } },
      "",
    );
    expect(conformeYDeclarado.otros).toEqual([]);
    expect(conformeYDeclarado.conformeGeneral).toBe(true);
    const sinLineas = armarElPedidoDeCierre(
      "s1",
      [100],
      [],
      { ...base, contados: {}, conformes: {} },
      "",
    );
    expect(sinLineas.conformeGeneral).toBe(false);
  });
});

describe("totales por medio de la sesión", () => {
  it("con solo efectivo, o sin líneas, no hay totales: el efectivo ya está arriba", () => {
    expect(totalesPorMedio([])).toEqual([]);
    expect(totalesPorMedio([efectivo("1500.00")])).toEqual([]);
    expect(totalesPorMedio([efectivo("1.00"), efectivo("2.00")])).toEqual([]);
  });

  it("con otro medio, una fila por línea (también la del efectivo): clave de medio y cuenta, rótulo con la cuenta y lo esperado", () => {
    expect(totalesPorMedio([efectivo("1500.00"), debito("250.50"), qr("10.00")])).toEqual([
      { clave: "m-ef:", rotulo: "Efectivo", importe: "$ 1.500,00" },
      { clave: "m-de:c-1", rotulo: "Tarjeta de débito · Posnet 1", importe: "$ 250,50" },
      { clave: "m-qr:", rotulo: "QR · Sin cuenta", importe: "$ 10,00" },
    ]);
  });
});

describe("la línea de un ingreso de dinero", () => {
  const linea = (ingreso: unknown) =>
    lineaDeMovimiento(
      movimiento({ clase: "COBRO", nombre: "INGRESO_DE_DINERO", ingreso } as never),
    );

  it("lleva «concepto · quién pagó» con lo que haya; el importe es el mismo con o sin esos datos", () => {
    expect(linea({ concepto: "Venta de leña", quienPago: "Juan" }).delIngreso).toBe(
      "Venta de leña · Juan",
    );
    expect(linea({ concepto: null, quienPago: "Juan" }).delIngreso).toBe("Juan");
    expect(linea({ concepto: "Seña", quienPago: null }).delIngreso).toBe("Seña");
    for (const nada of [null, undefined, { concepto: null, quienPago: null }]) {
      expect(linea(nada).delIngreso).toBeNull();
    }
    expect(linea({ concepto: "Seña", quienPago: "Juan" }).importe).toBe(linea(null).importe);
  });
});

describe("conteo ciego: lo esperado sin confirmar y los pedidos de salir y de confirmar", () => {
  const ciego = (linea: ReturnType<typeof efectivo>, contarConBilletes: boolean) => ({
    ...linea,
    esperado: null,
    contarConBilletes,
  });
  const vista = vistaDelConteo({
    sesionId: "s1",
    lineas: [ciego(efectivo("1.00"), true), ciego(debito("1.00"), false)],
    denominaciones: [1000, 100],
    cantidadMaximaDeBilletes: 99999,
  });
  const fila = vista.otros[0]!;

  it("sin lo esperado no hay nada que mostrar ni que restar", () => {
    expect(vista.efectivo).toStrictEqual({ esperado: null, esperadoParaMostrar: null });
    expect(fila.esperado).toBeNull();
    expect(fila.esperadoParaMostrar).toBeNull();
    expect(diferenciaDelEfectivo("100.00", null)).toStrictEqual({ texto: "", tono: null });
    expect(diferenciaDeUnMedio(fila, "100.00", false)).toStrictEqual({
      texto: "Sin declarar",
      tono: null,
    });
  });

  it("basta una línea de efectivo sin lo esperado para no mostrar ninguna suma", () => {
    const mixta = vistaDelConteo({
      sesionId: "s1",
      lineas: [
        { ...efectivo("1.00"), contarConBilletes: true },
        ciego({ ...efectivo("1.00"), medioDePagoId: "otro" }, true),
      ],
      denominaciones: [100],
      cantidadMaximaDeBilletes: 99999,
    });
    expect(mixta.efectivo).toStrictEqual({ esperado: null, esperadoParaMostrar: null });
  });

  it("en la caja abierta no se muestra el efectivo ni los totales por medio", () => {
    const sinVer = (l: ReturnType<typeof efectivo>) => ({ ...l, esperado: null });
    const lineas = [sinVer(efectivo("1.00")), sinVer(debito("1.00"))];
    expect(efectivoEsperado(lineas)).toBeNull();
    expect(textoDelEfectivo(lineas)).toBeNull();
    expect(totalesPorMedio(lineas)).toStrictEqual([]);
    expect(efectivoEsperado([efectivo("1.00"), sinVer(efectivo("2.00"))])).toBeNull();
  });

  const escrito = {
    ...CONTEO_EN_BLANCO,
    billetes: { "1000": "2", "100": "" },
    contados: { [fila.clave]: "40.00" },
  };
  const declarado = {
    conteo: { billetes: [{ denominacion: 1000, cantidad: 2 }], monedas: "" },
    otros: [{ medioDePagoId: "m-de", cuentaDeCobroId: "c-1", contado: "40.00" }],
  };

  it("«Confirmar conteo» lleva lo contado y cuántos había, sin «conforme» ni observación", () => {
    expect(armarElPedidoDeDeclaracion("s1", [1000, 100], vista.otros, escrito, 3)).toStrictEqual({
      sesionId: "s1",
      ...declarado,
      declaracionesVistas: 3,
    });
  });

  it("salir lleva lo contado si había algo: billetes, monedas solas o un medio solo; sin nada, solo la sesión", () => {
    const salir = (estado: typeof CONTEO_EN_BLANCO) =>
      armarElPedidoDeCancelacion("s1", [1000, 100], vista.otros, estado);
    expect(salir(escrito)).toStrictEqual({ sesionId: "s1", contado: declarado });
    expect(salir(CONTEO_EN_BLANCO)).toStrictEqual({ sesionId: "s1" });
    expect(salir({ ...CONTEO_EN_BLANCO, monedas: "5" })).toStrictEqual({
      sesionId: "s1",
      contado: { conteo: { billetes: [], monedas: "5" }, otros: [] },
    });
    expect(salir({ ...CONTEO_EN_BLANCO, contados: { [fila.clave]: "40.00" } })).toStrictEqual({
      sesionId: "s1",
      contado: { conteo: null, otros: declarado.otros },
    });
  });
});

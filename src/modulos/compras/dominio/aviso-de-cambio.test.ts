import { describe, expect, it } from "vitest";
import {
  armarAvisoDeCambio,
  estadoDePagoDeLaLinea,
  lineaDelCambio,
  situacionDeLaLinea,
  type DatosDelAviso,
  type SituacionDeUnaLinea,
} from "./aviso-de-cambio";

const LINEA: SituacionDeUnaLinea = {
  pedido: 10_000n,
  anulada: false,
  pago: null,
  acreditado: 0n,
  pendiente: 10_000n,
};
const situacion = (cambios: Partial<SituacionDeUnaLinea>) =>
  situacionDeLaLinea({ ...LINEA, ...cambios });

describe("lo pagado y lo que falta de una línea del pedido", () => {
  const estado = (cambios: Partial<SituacionDeUnaLinea>) =>
    estadoDePagoDeLaLinea({ ...LINEA, ...cambios });

  it("sin pagos, con un pago parcial y pagada entera: lo pagado y lo pendiente suman lo pedido", () => {
    expect(estado({})).toEqual({ pagado: 0n, pendiente: 10_000n });
    expect(estado({ pendiente: 4_000n })).toEqual({ pagado: 6_000n, pendiente: 4_000n });
    expect(estado({ pendiente: 0n })).toEqual({ pagado: 10_000n, pendiente: 0n });
    expect(estado({ pago: { id: "p", esDelPedido: true }, pendiente: 0n })).toEqual({
      pagado: 10_000n,
      pendiente: 0n,
    });
  });

  it("si lo que falta bajó por una anulación o una nota de crédito, no dice «pagado»", () => {
    expect(estado({ anulada: true, pendiente: 0n })).toBeNull();
    expect(estado({ acreditado: 3_000n, pendiente: 7_000n })).toBeNull();
    // Con pago directo tampoco: pagó lo que quedaba después de la nota (antes o después del pago se ve igual).
    expect(
      estado({ pago: { id: "p", esDelPedido: true }, acreditado: 1_000n, pendiente: 0n }),
    ).toBeNull();
    // Una nota que no llegó a tocar lo pedido no esconde nada.
    expect(estado({ acreditado: 1_000n, pendiente: 12_000n })).toEqual({
      pagado: 0n,
      pendiente: 10_000n,
    });
  });
});

describe("qué cambió en una factura ya pedida", () => {
  it("sin cambios no avisa y queda lo pedido, aunque se deba más", () => {
    expect(situacion({})).toEqual({ queda: 10_000n, cambio: null });
    expect(situacion({ pendiente: 25_000n })).toEqual({ queda: 10_000n, cambio: null });
    expect(situacion({ pendiente: 4_000n })).toEqual({ queda: 4_000n, cambio: null });
  });

  it("anulada: no queda nada, gane lo que gane lo demás", () => {
    expect(
      situacion({ anulada: true, pago: { id: "p", esDelPedido: true }, acreditado: 1n }),
    ).toEqual({ queda: 0n, cambio: { tipo: "ANULADA", firma: "ANULADA" } });
  });

  it("pagada entera: avisa solo si el pago no es el del pedido", () => {
    expect(situacion({ pago: { id: "p1", esDelPedido: true } })).toEqual({
      queda: 0n,
      cambio: null,
    });
    expect(situacion({ pago: { id: "p1", esDelPedido: false } })).toEqual({
      queda: 0n,
      cambio: { tipo: "PAGADA", firma: "PAGO:p1" },
    });
  });

  it("pago a cuenta por fuera: parcial o total según lo que quede, con los pagos y lo acreditado en la firma", () => {
    expect(
      situacion({ pagosACuentaPorFuera: ["a", "b"], pendiente: 3_000n, acreditado: 500n }),
    ).toEqual({
      queda: 3_000n,
      cambio: { tipo: "PAGADA_PARCIAL", firma: "CUENTA:a,b:500" },
    });
    expect(situacion({ pagosACuentaPorFuera: ["a"], pendiente: 0n })).toEqual({
      queda: 0n,
      cambio: { tipo: "PAGADA", firma: "CUENTA:a:0" },
    });
    expect(situacion({ pagosACuentaPorFuera: ["a"], pendiente: 1n }).cambio?.tipo).toBe(
      "PAGADA_PARCIAL",
    );
  });

  it("pago a cuenta que no baja lo que hay que pagar: no avisa", () => {
    expect(situacion({ pagosACuentaPorFuera: ["a"], pendiente: 10_000n })).toEqual({
      queda: 10_000n,
      cambio: null,
    });
    expect(situacion({ pagosACuentaPorFuera: ["a"], pendiente: 10_001n }).cambio).toBeNull();
  });

  it("nota de crédito: parcial o total; si no baja lo pedido, no avisa", () => {
    expect(situacion({ acreditado: 7_000n, pendiente: 3_000n })).toEqual({
      queda: 3_000n,
      cambio: { tipo: "NOTA_PARCIAL", firma: "NOTA:7000" },
    });
    expect(situacion({ acreditado: 10_000n, pendiente: 0n })).toEqual({
      queda: 0n,
      cambio: { tipo: "NOTA_TOTAL", firma: "NOTA:10000" },
    });
    expect(situacion({ acreditado: 9_999n, pendiente: 1n }).cambio?.tipo).toBe("NOTA_PARCIAL");
    expect(situacion({ acreditado: 1n, pendiente: 10_000n }).cambio).toBeNull();
    expect(situacion({ acreditado: 1n, pendiente: 12_000n })).toEqual({
      queda: 10_000n,
      cambio: null,
    });
    expect(situacion({ acreditado: 0n, pendiente: 3_000n }).cambio).toBeNull();
  });
});

const AVISO: DatosDelAviso = {
  tipo: "ANULADA",
  numeroDeFactura: "0005-00001187",
  importe: "1500.00",
  nuevo: "250.50",
  etiquetaDelPedido: "PP-000007",
  total: "3000.00",
  quedaAlgo: true,
};

describe("el primer renglón del aviso, palabra por palabra", () => {
  it.each([
    ["ANULADA", "No pagues la factura 0005-00001187, de $ 1.500,00: fue anulada."],
    [
      "NOTA_PARCIAL",
      "Cambió el monto de la factura 0005-00001187: ahora hay que pagar $ 250,50, no $ 1.500,00, por una nota de crédito.",
    ],
    ["NOTA_TOTAL", "No pagues la factura 0005-00001187: quedó cubierta por una nota de crédito."],
    ["PAGADA", "No pagues la factura 0005-00001187, de $ 1.500,00: ya se pagó por otro medio."],
    [
      "PAGADA_PARCIAL",
      "Cambió el monto de la factura 0005-00001187: ahora hay que pagar $ 250,50, no $ 1.500,00, porque ya se pagó una parte por otro medio.",
    ],
  ] as const)("%s", (tipo, esperado) => {
    expect(lineaDelCambio({ ...AVISO, tipo })).toBe(esperado);
  });

  it("sin número de factura no queda un espacio colgando", () => {
    expect(lineaDelCambio({ ...AVISO, tipo: "NOTA_TOTAL", numeroDeFactura: null })).toBe(
      "No pagues la factura: quedó cubierta por una nota de crédito.",
    );
  });

  it("un importe que no se puede mostrar no sale a medias", () => {
    expect(() => lineaDelCambio({ ...AVISO, importe: "1e3" })).toThrow(
      "el importe del aviso no se puede mostrar",
    );
  });
});

describe("el correo del aviso", () => {
  it("con algo por pagar dice en cuánto queda el pedido; texto y HTML completos", () => {
    const a = armarAvisoDeCambio(AVISO);
    const primera = "No pagues la factura 0005-00001187, de $ 1.500,00: fue anulada.";
    const cierre =
      "El pedido PP-000007 queda en $ 3.000,00. Si ya hiciste la transferencia, respondé este correo con el comprobante.";
    expect(a.texto).toBe(`${primera}\n\n${cierre}\n`);
    expect(a.html).toBe(
      `<p style="font-weight:bold;border:3px solid #000;padding:12px;background:#fff;color:#000">${primera}</p><p>${cierre}</p>`,
    );
  });

  it("sin nada por pagar lo dice", () => {
    expect(armarAvisoDeCambio({ ...AVISO, quedaAlgo: false }).texto).toContain(
      "\n\nNo queda nada por pagar en este pedido. Si ya hiciste la transferencia, respondé este correo con el comprobante.\n",
    );
  });

  it("en el HTML, lo que viene de los datos va escapado", () => {
    const a = armarAvisoDeCambio({ ...AVISO, numeroDeFactura: "<b>&</b>" });
    expect(a.html).toContain("&lt;b&gt;&amp;&lt;/b&gt;");
    expect(a.html).not.toContain("<b>");
    expect(a.texto).toContain("<b>&</b>");
  });
});

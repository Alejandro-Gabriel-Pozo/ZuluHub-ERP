import { importeParaMostrar } from "../../../primitivas/dinero/importe-para-mostrar";

/**
 * EL AVISO A ADMINISTRACIÓN DE QUE CAMBIÓ UNA FACTURA YA PEDIDA (dueño, 25/12/2026). Qué cambió sale de comparar lo pedido con lo que hoy se debe; los textos son los del dueño, palabra por palabra. El primer
 * renglón va destacado. Puro: sin reloj, sin azar, sin I/O. Los importes van en centavos (`bigint`) y el texto decimal solo para mostrar.
 */
export type TipoDeCambio = "ANULADA" | "NOTA_PARCIAL" | "NOTA_TOTAL" | "PAGADA" | "PAGADA_PARCIAL";

export type SituacionDeUnaLinea = Readonly<{
  /** Lo pedido de esa factura. */
  pedido: bigint;
  anulada: boolean;
  /** El pago vigente de la factura, si lo hay. `esDelPedido`: el camino normal, no avisa. */
  pago: Readonly<{ id: string; esDelPedido: boolean }> | null;
  /** Los pagos a cuenta vigentes que imputaron la factura y se declararon fuera del pedido. */
  pagosACuentaPorFuera?: readonly string[];
  /** Lo acreditado por notas de crédito vigentes. */
  acreditado: bigint;
  /** Lo que se debe hoy de la factura (0 si nada). */
  pendiente: bigint;
}>;

export type ResultadoDeUnaLinea = Readonly<{
  /** Lo que queda por pagar de esta línea del pedido. */
  queda: bigint;
  /** El cambio a avisar, o `null`. `firma` identifica ESE cambio: el mismo no se avisa dos veces. */
  cambio: Readonly<{ tipo: TipoDeCambio; firma: string }> | null;
}>;

export function situacionDeLaLinea(s: SituacionDeUnaLinea): ResultadoDeUnaLinea {
  if (s.anulada) return { queda: 0n, cambio: { tipo: "ANULADA", firma: "ANULADA" } };
  if (s.pago !== null) {
    return {
      queda: 0n,
      cambio: s.pago.esDelPedido ? null : { tipo: "PAGADA", firma: `PAGO:${s.pago.id}` },
    };
  }
  const queda = s.pendiente < s.pedido ? s.pendiente : s.pedido;
  const porFuera = s.pagosACuentaPorFuera ?? [];
  if (porFuera.length > 0 && s.pendiente < s.pedido) {
    return {
      queda,
      cambio: {
        tipo: s.pendiente <= 0n ? "PAGADA" : "PAGADA_PARCIAL",
        firma: `CUENTA:${porFuera.join(",")}:${s.acreditado.toString()}`,
      },
    };
  }
  if (s.acreditado > 0n && s.pendiente < s.pedido) {
    return {
      queda,
      cambio: {
        tipo: s.pendiente <= 0n ? "NOTA_TOTAL" : "NOTA_PARCIAL",
        firma: `NOTA:${s.acreditado.toString()}`,
      },
    };
  }
  return { queda, cambio: null };
}

/**
 * Cuánto se pagó y cuánto falta de lo pedido de una factura, para mostrar en el pedido (dueño, 25/12/2026: «Muestra pagado y pendiente»). «Pendiente» es el mismo «queda» del aviso de cambios. `null` cuando lo que falta bajó
 * por algo que no es un pago (factura anulada o nota de crédito): decir «Pagado» sería falso, y ese cambio ya lo explica el aviso.
 */
export function estadoDePagoDeLaLinea(
  s: SituacionDeUnaLinea,
): Readonly<{ pagado: bigint; pendiente: bigint }> | null {
  if (s.anulada) return null;
  const { queda } = situacionDeLaLinea(s);
  // También con un pago directo: ese pago paga lo que queda DESPUÉS de la nota, así que «pagado todo lo pedido» sería falso.
  if (s.acreditado > 0n && s.pendiente < s.pedido) return null;
  return { pagado: s.pedido - queda, pendiente: queda };
}

export type DatosDelAviso = Readonly<{
  tipo: TipoDeCambio;
  /** «0005-00001187», o `null` si la factura no tiene número. */
  numeroDeFactura: string | null;
  /** Lo pedido de la factura (texto decimal). */
  importe: string;
  /** Lo que ahora hay que pagar de la factura (texto decimal). */
  nuevo: string;
  etiquetaDelPedido: string;
  /** Lo que queda por pagar del pedido entero (texto decimal). */
  total: string;
  quedaAlgo: boolean;
}>;

const pesos = (texto: string): string => {
  const mostrado = importeParaMostrar(texto);
  if (!mostrado.ok) throw new RangeError("el importe del aviso no se puede mostrar");
  return `$ ${mostrado.valor}`;
};

/** El primer renglón, que también se lee en la pantalla del pedido. */
export function lineaDelCambio(
  d: Pick<DatosDelAviso, "tipo" | "numeroDeFactura" | "importe" | "nuevo">,
): string {
  const factura = `la factura ${d.numeroDeFactura ?? ""}`.trimEnd();
  switch (d.tipo) {
    case "ANULADA":
      return `No pagues ${factura}, de ${pesos(d.importe)}: fue anulada.`;
    case "NOTA_PARCIAL":
      return `Cambió el monto de ${factura}: ahora hay que pagar ${pesos(d.nuevo)}, no ${pesos(d.importe)}, por una nota de crédito.`;
    case "NOTA_TOTAL":
      return `No pagues ${factura}: quedó cubierta por una nota de crédito.`;
    case "PAGADA":
      return `No pagues ${factura}, de ${pesos(d.importe)}: ya se pagó por otro medio.`;
    case "PAGADA_PARCIAL":
      return `Cambió el monto de ${factura}: ahora hay que pagar ${pesos(d.nuevo)}, no ${pesos(d.importe)}, porque ya se pagó una parte por otro medio.`;
  }
}

const escaparHtml = (t: string): string =>
  t.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** El texto y su versión con el primer renglón destacado (estilos en línea; se lee impreso en blanco y negro). El asunto lo pone quien envía: el mismo del pedido. */
export function armarAvisoDeCambio(d: DatosDelAviso): Readonly<{ texto: string; html: string }> {
  const primera = lineaDelCambio(d);
  const cierre = `${
    d.quedaAlgo
      ? `El pedido ${d.etiquetaDelPedido} queda en ${pesos(d.total)}.`
      : "No queda nada por pagar en este pedido."
  } Si ya hiciste la transferencia, respondé este correo con el comprobante.`;
  return {
    texto: `${primera}\n\n${cierre}\n`,
    html: `<p style="font-weight:bold;border:3px solid #000;padding:12px;background:#fff;color:#000">${escaparHtml(primera)}</p><p>${escaparHtml(cierre)}</p>`,
  };
}

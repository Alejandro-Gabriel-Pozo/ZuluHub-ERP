import { importeParaMostrar } from "../../../primitivas/dinero/importe-para-mostrar";
import {
  importeCero,
  importeDesdeTexto,
  importeATexto,
  sumar,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { cuitParaMostrar } from "../../../primitivas/identificacion-fiscal/cuit";
import { htmlDelPedido } from "./mensaje-del-pedido-html";

/**
 * EL CORREO DEL PEDIDO DE PAGO A ADMINISTRACIÓN (0196; maqueta v3 aprobada por el dueño el 25/12/2026, DEC-COM-267). Función pura: arma UNA sola vez el contenido y de él salen el asunto, el texto simple y el HTML, así los tres
 * dicen lo mismo. El total del asunto y el de «Total a pagar» es la suma de las filas; si no coincide con el total guardado del pedido, no se arma nada (nunca sale un correo con importes que no cierran).
 * Los importes salen con `importeParaMostrar` (texto a texto, nunca `number`). Sin reloj ni azar.
 */
export type FacturaDelMensaje = Readonly<{
  /** «Factura A», «Nota de débito B»…: el nombre que ya usa el sistema para el tipo. */
  nombreDelTipo: string;
  puntoDeVenta: number | null;
  numero: number | null;
  /** Las sucursales de la factura, con lo que de ESTE pedido le toca a cada una. Con una sola, el importe no se muestra. */
  sucursales: readonly Readonly<{ sucursal: string; importe: string }>[];
  /** Lo que se pide pagar de esta factura (texto decimal). */
  importe: string;
  /** El total de la factura (texto decimal): si se pide menos, el correo dice que es un saldo. */
  totalDeLaFactura: string;
  /** Si viaja al menos un archivo de esta factura. */
  tieneArchivo: boolean;
}>;

export type DatosDelMensaje = Readonly<{
  numeroDelPedido: number;
  proveedor: Readonly<{ razonSocial: string }>;
  facturas: readonly FacturaDelMensaje[];
  /** El total guardado del pedido (texto decimal). */
  total: string;
  nota: string | null;
  /** 0281: a dónde transferir, o `null` si no hay una cuenta confirmada y sin problema (entonces «CBU pendiente»). */
  cuenta: CuentaDelMensaje | null;
}>;

export type CuentaDelMensaje = Readonly<{
  titular: string;
  cuit: string;
  banco: string;
  cbu: string;
  alias: string | null;
}>;

/** Lo que dice el correo, ya en palabras: de acá salen el texto simple y el HTML. */
export type ContenidoDelPedido = Readonly<{
  proveedor: string;
  pedido: string;
  filas: readonly Readonly<{
    /** «A 0005-00001187»; para lo que no es factura, con su nombre («Nota de débito A …»). */
    corto: string;
    /** «Factura A 0005-00001187». */
    completo: string;
    /** Una sucursal: solo el nombre. Varias: una entrada por sucursal, con su importe. */
    sucursales: readonly string[];
    importe: string;
    /** «Saldo de una factura de $ X», o `null` si se pide entera. */
    saldo: string | null;
  }>[];
  total: string;
  /** `null`: «CBU pendiente», sin titular, banco ni alias. */
  cuenta: readonly string[] | null;
  /** El renglón del CBU, destacado; `null` junto con `cuenta`. */
  cbu: string | null;
  alias: string | null;
  nota: string | null;
  adjuntos: Readonly<{ frase: string; faltan: readonly string[] }> | null;
}>;

export type MensajeDelPedido = Readonly<{ asunto: string; texto: string; html: string }>;

/**
 * El nombre del tipo de comprobante como se lee en el correo: «Factura A», «Nota de débito B». Un tipo que no figura (o `null`: comprobantes viejos sin tipo) se dice «Comprobante»; los pedidos solo llevan facturas y
 * notas de débito (una nota de crédito no se pide: lo rechaza el caso de uso).
 */
export function nombreDelTipoDeComprobante(tipo: string | null): string {
  const m = /^(FACTURA|NOTA_DEBITO)_([ABC])$/.exec(tipo ?? "");
  if (m === null) return "Comprobante";
  return `${m[1] === "FACTURA" ? "Factura" : "Nota de débito"} ${m[2] ?? ""}`;
}

/** `PP-000123`: el número que ve la gente. */
export const etiquetaDelPedido = (numero: number): string =>
  `PP-${String(numero).padStart(6, "0")}`;

const BLANCOS = /\s+/g;
const limpio = (texto: string): string => texto.replace(BLANCOS, " ").trim();

const dinero = (texto: string): string => {
  const mostrado = importeParaMostrar(texto);
  // Un importe que no se puede mostrar es un defecto de quien arma los datos: el texto no sale a medias.
  if (!mostrado.ok) throw new RangeError("el importe del pedido no se puede mostrar");
  return `$ ${mostrado.valor}`;
};

/** El número de la factura, o nada si no lo trae (la fila omite ese pedazo: cero palabras nuevas). */
const numeroDeFactura = (f: FacturaDelMensaje): string | null =>
  f.puntoDeVenta === null || f.numero === null
    ? null
    : `${String(f.puntoDeVenta).padStart(4, "0")}-${String(f.numero).padStart(8, "0")}`;

const ES_FACTURA = /^Factura ([ABC])$/;

/** Cómo se nombra una factura: corto (en la tabla, donde la columna ya dice «Factura») y completo. */
export const rotuloDeFactura = (
  f: Pick<FacturaDelMensaje, "nombreDelTipo" | "puntoDeVenta" | "numero">,
): Readonly<{ corto: string; completo: string }> => {
  const nombre = limpio(f.nombreDelTipo);
  const numero = numeroDeFactura(f as FacturaDelMensaje);
  if (numero === null) return { corto: nombre, completo: nombre };
  const letra = ES_FACTURA.exec(nombre)?.[1];
  return {
    corto: letra === undefined ? `${nombre} ${numero}` : `${letra} ${numero}`,
    completo: `${nombre} ${numero}`,
  };
};

/** LA suma del correo: la única de donde salen el asunto y el «Total a pagar». */
const totalDeLasFilas = (d: DatosDelMensaje): string => {
  const suma = d.facturas.reduce(
    (acumulado, f) => sumar(acumulado, importeDesdeTexto(ARS, f.importe)),
    importeCero(ARS),
  );
  if (suma.unidades !== importeDesdeTexto(ARS, d.total).unidades) {
    throw new RangeError("las filas del correo no suman el total del pedido");
  }
  return dinero(importeATexto(suma));
};

/** La frase de los adjuntos (maqueta v3). Sin ningún archivo no se dice nada: no hay frase aprobada para ese caso. */
const adjuntosDe = (facturas: readonly FacturaDelMensaje[]): ContenidoDelPedido["adjuntos"] => {
  const con = facturas.filter((f) => f.tieneArchivo).length;
  const todas = facturas.length;
  if (con === 0) return null;
  if (con === todas) {
    return {
      frase: todas === 1 ? "Se adjunta la factura." : `Se adjuntan ${String(todas)} facturas.`,
      faltan: [],
    };
  }
  const verbo = con === 1 ? "Se adjunta" : "Se adjuntan";
  return {
    frase: `${verbo} ${String(con)} de ${String(todas)} facturas. Faltan los archivos de estas facturas:`,
    faltan: facturas.filter((f) => !f.tieneArchivo).map((f) => rotuloDeFactura(f).corto),
  };
};

const contenidoDe = (d: DatosDelMensaje): ContenidoDelPedido => {
  const c = d.cuenta;
  return {
    proveedor: limpio(d.proveedor.razonSocial),
    pedido: etiquetaDelPedido(d.numeroDelPedido),
    filas: d.facturas.map((f) => ({
      ...rotuloDeFactura(f),
      sucursales:
        f.sucursales.length === 1
          ? [limpio(f.sucursales[0]?.sucursal ?? "")]
          : f.sucursales.map((s) => `${limpio(s.sucursal)} ${dinero(s.importe)}`),
      importe: dinero(f.importe),
      saldo:
        importeDesdeTexto(ARS, f.importe).unidades <
        importeDesdeTexto(ARS, f.totalDeLaFactura).unidades
          ? `Saldo de una factura de ${dinero(f.totalDeLaFactura)}`
          : null,
    })),
    total: totalDeLasFilas(d),
    cuenta:
      c === null
        ? null
        : [
            `Titular: ${limpio(c.titular)}`,
            `CUIT: ${cuitParaMostrar(c.cuit)}`,
            `Banco: ${limpio(c.banco)}`,
          ],
    cbu: c === null ? null : `CBU: ${c.cbu}`,
    alias: c === null || c.alias === null ? null : `Alias: ${c.alias}`,
    nota: d.nota === null ? null : limpio(d.nota),
    adjuntos: adjuntosDe(d.facturas),
  };
};

const SALUDO = "Hola. Solicitamos el pago por transferencia de estas facturas:";
const CIERRE =
  "Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo, el certificado de retención.";

/** Las palabras fijas del correo, una sola vez para el texto y el HTML. */
export const PALABRAS_DEL_CORREO = {
  titulo: "Solicitud de pago",
  saludo: SALUDO,
  factura: "Factura",
  sucursal: "Sucursal",
  monto: "Monto",
  total: "Total a pagar",
  datos: "Datos para la transferencia",
  pendiente: "CBU pendiente",
  nota: "Nota:",
  cierre: CIERRE,
} as const;

const textoDelPedido = (c: ContenidoDelPedido): string => {
  const p = PALABRAS_DEL_CORREO;
  const lineas = [p.titulo.toUpperCase(), c.proveedor, c.pedido, "", p.saludo, ""];
  for (const f of c.filas) {
    lineas.push(`${f.completo} · ${f.sucursales.join(" / ")} · ${f.importe}`);
    if (f.saldo !== null) lineas.push(`  (${f.saldo})`);
  }
  lineas.push(`${p.total}: ${c.total}`, "");
  if (c.cuenta === null || c.cbu === null) lineas.push(p.pendiente);
  else lineas.push(p.datos, ...c.cuenta, c.cbu, ...(c.alias === null ? [] : [c.alias]));
  if (c.nota !== null) lineas.push("", `${p.nota} ${c.nota}`);
  if (c.adjuntos !== null) lineas.push("", c.adjuntos.frase, ...c.adjuntos.faltan);
  lineas.push("", p.cierre, "");
  return lineas.join("\n");
};

export function armarMensajeDelPedido(d: DatosDelMensaje): MensajeDelPedido {
  const c = contenidoDe(d);
  return {
    asunto: `${PALABRAS_DEL_CORREO.titulo} ${c.pedido} · ${c.proveedor} · ${c.total}`,
    texto: textoDelPedido(c),
    html: htmlDelPedido(c, PALABRAS_DEL_CORREO),
  };
}

import { importeParaMostrar } from "../../../primitivas/dinero/importe-para-mostrar";

/**
 * EL CORREO DEL PEDIDO DE PAGO A ADMINISTRACIÓN (0196, DEC-COM-196). Función pura: arma el asunto y el texto con las palabras de la maqueta aprobada («Pedido de pago · <proveedor> · <sucursales>», «Hola. Se pide pagar por
 * transferencia estas facturas de <proveedor> (CUIT …):», una línea por factura, «Total», «Le toca a cada sucursal», «Nota», «Pedido PP-000123. Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo,
 * los certificados de retención.»). Los importes salen con `importeParaMostrar` (texto a texto, nunca `number`). Desde 0281 lleva a dónde transferir. Sin reloj ni azar.
 */
export type FacturaDelMensaje = Readonly<{
  /** «Factura A», «Nota de débito B»…: el nombre que ya usa el sistema para el tipo. */
  nombreDelTipo: string;
  puntoDeVenta: number | null;
  numero: number | null;
  /** `AAAA-MM-DD` o `null`. */
  fecha: string | null;
  /** Solo si la factura se reparte entre varias sucursales: cada una con su porcentaje (`"50.00"`). */
  reparto: readonly Readonly<{ sucursal: string; porcentaje: string }>[] | null;
  /** Lo que se pide pagar de esta factura (texto decimal). */
  importe: string;
}>;

export type DatosDelMensaje = Readonly<{
  numeroDelPedido: number;
  proveedor: Readonly<{ razonSocial: string; cuit: string | null }>;
  facturas: readonly FacturaDelMensaje[];
  total: string;
  /** Lo que le toca a cada sucursal, en el orden fijo del reparto. */
  porSucursal: readonly Readonly<{ sucursal: string; total: string }>[];
  nota: string | null;
  archivos: readonly string[];
  /** 0281: a dónde transferir, o `null` si el proveedor no tiene cuenta cargada. */
  cuenta: CuentaDelMensaje | null;
}>;

export type CuentaDelMensaje = Readonly<{
  titular: string;
  cuit: string;
  banco: string;
  cbu: string;
  alias: string | null;
  confirmada: boolean;
}>;

/** El bloque de la cuenta (dueño, 25/12/2026): sin cuenta dice «CBU pendiente»; sin confirmar lo dice arriba; el alias solo si está. */
const lineasDeLaCuenta = (c: CuentaDelMensaje | null): readonly string[] => {
  if (c === null) return ["CBU pendiente"];
  return [
    ...(c.confirmada ? [] : ["CBU sin confirmar"]),
    `Titular: ${limpio(c.titular)} · CUIT ${c.cuit}`,
    `Banco: ${limpio(c.banco)}`,
    `CBU: ${c.cbu}`,
    ...(c.alias === null ? [] : [`Alias: ${c.alias}`]),
  ];
};

export type MensajeDelPedido = Readonly<{ asunto: string; texto: string }>;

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

/** «A», «A y B», «A, B y C». */
const enumeracion = (partes: readonly string[]): string => {
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes[partes.length - 1] ?? ""}`;
};

const fechaCorta = (aaaaMmDd: string | null): string | null => {
  if (aaaaMmDd === null) return null;
  const [a = "", m = "", d = ""] = aaaaMmDd.split("-");
  return `${d}/${m}/${a}`;
};

/** El número de la factura, o nada si no lo trae (la línea omite ese pedazo: cero palabras nuevas). */
const numeroDeFactura = (f: FacturaDelMensaje): string | null =>
  f.puntoDeVenta === null || f.numero === null
    ? null
    : `${String(f.puntoDeVenta).padStart(4, "0")}-${String(f.numero).padStart(8, "0")}`;

const lineaDeFactura = (f: FacturaDelMensaje): string => {
  const reparto =
    f.reparto === null
      ? null
      : `repartida ${f.reparto
          .map(
            (r) => `${limpio(r.sucursal)} ${r.porcentaje.replace(/\.00$/, "").replace(".", ",")} %`,
          )
          .join(", ")}`;
  const tipoYNumero = [limpio(f.nombreDelTipo), numeroDeFactura(f)]
    .filter((x): x is string => x !== null)
    .join(" ");
  return [tipoYNumero, fechaCorta(f.fecha), reparto, dinero(f.importe)]
    .filter((x): x is string => x !== null)
    .join(" · ");
};

export function armarMensajeDelPedido(d: DatosDelMensaje): MensajeDelPedido {
  const proveedor = limpio(d.proveedor.razonSocial);
  const sucursales = enumeracion(d.porSucursal.map((p) => limpio(p.sucursal)));
  const cuit = d.proveedor.cuit === null ? "" : ` (CUIT ${d.proveedor.cuit})`;
  const lineas = [
    "Hola.",
    "",
    `Se pide pagar por transferencia estas facturas de ${proveedor}${cuit}:`,
    "",
    ...d.facturas.map(lineaDeFactura),
    "",
    `Total: ${dinero(d.total)}`,
    "",
    `Le toca a cada sucursal: ${d.porSucursal.map((p) => `${limpio(p.sucursal)} ${dinero(p.total)}`).join(" · ")}`,
    "",
    ...lineasDeLaCuenta(d.cuenta),
  ];
  if (d.nota !== null) lineas.push("", `Nota: ${limpio(d.nota)}`);
  if (d.archivos.length > 0) lineas.push("", d.archivos.map(limpio).join(", "));
  lineas.push(
    "",
    `Pedido ${etiquetaDelPedido(d.numeroDelPedido)}. Al pagar, respondé este correo con el comprobante de la transferencia y, si hubo, los certificados de retención.`,
    "",
  );
  return {
    asunto: `Pedido de pago · ${proveedor}${sucursales === "" ? "" : ` · ${sucursales}`}`,
    texto: lineas.join("\n"),
  };
}

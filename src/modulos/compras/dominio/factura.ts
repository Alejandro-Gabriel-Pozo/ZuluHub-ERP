import { camposDeHuellaEnDolares, leerEnDolares, type EnDolares } from "./en-dolares";
import {
  camposDeHuellaDelIvaImpreso,
  leerIvaImpreso,
  type EntradaDeIvaImpreso,
} from "./iva-impreso";
import { fechaCivilDesdeTexto } from "../../../primitivas/tiempo/fecha-civil";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  TIPOS_DE_TRIBUTO_QUE_SE_CARGAN,
  claseDeTipoDeComprobante,
  esNumeroDeComprobanteValido,
  esPuntoDeVentaValido,
  esTipoDeComprobanteDeProveedor,
  type EntradaDeTributo,
  type TipoDeComprobanteDeProveedor,
  type TipoDeTributoQueSeCarga,
} from "./comprobante";
import { leerCantidadPositiva, leerImporte, textoDeCantidad } from "./decimal";
import type { CampoDeHuella } from "./huella";
import { leerMotivoDeCondicion } from "./condicion-del-periodo";
import { leerMotivoDeLaDiferencia } from "./diferencia-del-total";
import { leerPeriodo } from "./periodo";
import { leerConfirmaciones, type ConfirmacionesDeCarga } from "./confirmaciones-de-carga";

/**
 * Lo puro de la factura que viaja con la compra (N2, E9 §3.5): leer lo que manda la pantalla como lista de PERMITIDOS, aplanarlo para la huella, la percepción
 * única de la pantalla aprobada (un tributo sin clasificar), el reparto de la conciliación atajo y la razón social copiada. Las cuentas (neto, IVA, totales)
 * son de `calcularComprobante`. Sin reloj ni azar.
 *
 * SUPUESTO (E9-T9, DEC-0303): la cantidad y el precio de cada línea de la factura vienen EN LA UNIDAD BASE del producto (la misma en que se guarda lo recibido), para que
 * lo asignado, lo recibido y lo facturado se comparen sin convertir. La pantalla convertirá lo que imprime el papel; costo de revertir: medio (una capa de conversión).
 */
export type LineaDeFacturaPedida = Readonly<{
  /** El renglón de la compra (desde 1) al que corresponde. */
  renglon: number;
  cantidadFacturada: string;
  precioNeto: string;
  alicuota: string | null;
}>;

/** Una percepción o tributo de la factura (PERCEP-1): el tipo, el importe como texto decimal y, solo en «otro tributo», su descripción. */
export type PercepcionPedida = Readonly<{
  tipo: TipoDeTributoQueSeCarga;
  importe: string;
  descripcion: string | null;
}>;

export type FacturaPedida = Readonly<{
  tipo: TipoDeComprobanteDeProveedor;
  puntoDeVenta: number;
  numero: number;
  fecha: string;
  vencimientoDePago: string | null;
  lineas: readonly LineaDeFacturaPedida[];
  /** Las percepciones de la factura, una por tipo y en el orden fijo de `TIPOS_DE_TRIBUTO_QUE_SE_CARGAN`; vacía si no hay. */
  percepciones: readonly PercepcionPedida[];
  totalSegunFactura: string;
  cuitDelProveedor: string | null;
  condicionIva: string | null;
  /** El mes de IVA elegido (`AAAA-MM-01`); ausente = el mes de la fecha del comprobante. Solo lo trae lo que informó la persona. */
  periodo?: string;
  /** El motivo del cambio de condición de IVA (COM-03b): solo lo trae lo que informó la persona; el servidor decide si corresponde (el control de la condición del período). */
  motivoDeCondicionDistinta?: string;
  /** El motivo de la diferencia con el total del papel (COM-02): solo lo trae lo que informó la persona; el servidor decide si corresponde (el tope de la diferencia). */
  motivoDeLaDiferencia?: string;
  /** El IVA tal como está impreso, por alícuota; solo si la persona lo escribió. */
  ivaImpreso?: EntradaDeIvaImpreso;
  /** La factura estaba en dólares: el total original y la cotización (los importes cargados van en pesos). */
  enDolares?: EnDolares;
  /** Lo que la persona confirmó tras un aviso; no entra en la huella. */
  confirmado?: ConfirmacionesDeCarga;
}>;

export type ErrorDeFactura =
  | "IVA_IMPRESO_INVALIDO"
  | "TIPO_DE_COMPROBANTE_INVALIDO"
  | "PUNTO_DE_VENTA_INVALIDO"
  | "NUMERO_DE_COMPROBANTE_INVALIDO"
  | "FECHA_INVALIDA"
  | "MONEDA_NO_SOPORTADA"
  | "LINEAS_REQUERIDAS"
  | "RENGLONES_INVALIDOS"
  | "TOTAL_INVALIDO"
  | "CUIT_INVALIDO"
  | "TRIBUTO_INVALIDO"
  | "PERIODO_INVALIDO"
  | "MOTIVO_REQUERIDO";

/** El tope de líneas de una factura: el de renglones de una compra (cada línea apunta a un renglón). */
const MAXIMO_DE_LINEAS_DE_UNA_FACTURA = 9_999;

const comoRegistro = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

/** Un texto opcional: ausente o `null` es `null`; un texto es el texto; otra cosa es inválida (`undefined`). */
function textoOpcional(valor: unknown): string | null | undefined {
  if (valor === undefined || valor === null) return null;
  return typeof valor === "string" ? valor : undefined;
}

export const esFechaCivil = (valor: unknown): valor is string =>
  typeof valor === "string" && fechaCivilDesdeTexto(valor).ok;

export function leerFactura(valor: unknown): Resultado<FacturaPedida, ErrorDeFactura> {
  const f = comoRegistro(valor);
  const tipo = f["tipo"];
  // `includes` compara con `===`: lo que no es un texto de la lista no pasa, sin mirar el tipo antes.
  if (!esTipoDeComprobanteDeProveedor(tipo as string)) return err("TIPO_DE_COMPROBANTE_INVALIDO");
  // «Comprar y recibir» es recibir mercadería: solo entra una factura. Una nota de crédito o de débito no es una recepción y, cargada así, sumaría stock que no llegó (D6, DEC-0411, SUPUESTO).
  if (claseDeTipoDeComprobante(tipo as TipoDeComprobanteDeProveedor) !== "FACTURA") {
    return err("TIPO_DE_COMPROBANTE_INVALIDO");
  }
  // `Number.isInteger` ya rechaza todo lo que no es un número entero: no hace falta mirar el tipo antes.
  if (!esPuntoDeVentaValido(f["puntoDeVenta"] as number)) return err("PUNTO_DE_VENTA_INVALIDO");
  if (!esNumeroDeComprobanteValido(f["numero"] as number)) {
    return err("NUMERO_DE_COMPROBANTE_INVALIDO");
  }
  if (!esFechaCivil(f["fecha"])) return err("FECHA_INVALIDA");
  const vencimiento = f["vencimientoDePago"] ?? null;
  if (vencimiento !== null && !esFechaCivil(vencimiento)) return err("FECHA_INVALIDA");
  const moneda = f["moneda"];
  if (moneda !== undefined && moneda !== "ARS") return err("MONEDA_NO_SOPORTADA");
  const lineas = f["lineas"];
  if (!Array.isArray(lineas) || lineas.length === 0) return err("LINEAS_REQUERIDAS");
  if (lineas.length > MAXIMO_DE_LINEAS_DE_UNA_FACTURA) return err("RENGLONES_INVALIDOS");
  const leidas: LineaDeFacturaPedida[] = [];
  for (const crudo of lineas as unknown[]) {
    const l = comoRegistro(crudo);
    const alicuota = textoOpcional(l["alicuota"]);
    const renglon = l["renglon"];
    if (
      !Number.isInteger(renglon) ||
      (renglon as number) < 1 ||
      typeof l["cantidadFacturada"] !== "string" ||
      typeof l["precioNeto"] !== "string" ||
      alicuota === undefined
    ) {
      return err("RENGLONES_INVALIDOS");
    }
    leidas.push({
      renglon: renglon as number,
      cantidadFacturada: l["cantidadFacturada"],
      precioNeto: l["precioNeto"],
      alicuota,
    });
  }
  const cuit = textoOpcional(f["cuitDelProveedor"]);
  const condicion = textoOpcional(f["condicionIva"]);
  if (typeof f["totalSegunFactura"] !== "string") return err("TOTAL_INVALIDO");
  const percepciones = leerPercepciones(f["percepciones"]);
  if (percepciones === null) return err("TRIBUTO_INVALIDO");
  if (cuit === undefined || condicion === undefined) return err("CUIT_INVALIDO");
  const periodo = leerPeriodo(f["periodo"]);
  if (periodo === undefined) return err("PERIODO_INVALIDO");
  const motivo = leerMotivoDeCondicion(f["motivoDeCondicionDistinta"]);
  if (motivo === undefined) return err("MOTIVO_REQUERIDO");
  const motivoDif = leerMotivoDeLaDiferencia(f["motivoDeLaDiferencia"]);
  if (motivoDif === undefined) return err("MOTIVO_REQUERIDO");
  const ivaImpreso = leerIvaImpreso(f["ivaImpreso"]);
  if (ivaImpreso === undefined) return err("IVA_IMPRESO_INVALIDO");
  const enDolares = leerEnDolares(f["enDolares"]);
  if (enDolares === undefined) return err("TOTAL_INVALIDO");
  const confirmado = leerConfirmaciones(f["confirmado"]);
  if (confirmado === undefined) return err("RENGLONES_INVALIDOS");
  return ok({
    tipo: tipo as TipoDeComprobanteDeProveedor,
    puntoDeVenta: f["puntoDeVenta"] as number,
    numero: f["numero"] as number,
    fecha: f["fecha"],
    vencimientoDePago: vencimiento,
    lineas: leidas,
    percepciones,
    totalSegunFactura: f["totalSegunFactura"],
    cuitDelProveedor: cuit,
    condicionIva: condicion,
    ...(periodo === null ? {} : { periodo }),
    ...(motivo === null ? {} : { motivoDeCondicionDistinta: motivo }),
    ...(motivoDif === null ? {} : { motivoDeLaDiferencia: motivoDif }),
    ...(ivaImpreso === null ? {} : { ivaImpreso }),
    ...(enDolares === null ? {} : { enDolares }),
    ...(confirmado === null ? {} : { confirmado }),
  });
}

const CAMPOS_DE_UNA_PERCEPCION: readonly string[] = ["tipo", "importe", "descripcion"];

/**
 * Lee las percepciones que manda la pantalla como LISTA DE PERMITIDOS, cerrada (PERCEP-1): ausente o `null` es «no hay»; una lista con a lo sumo una por tipo, el tipo de los que se cargan (no «sin clasificar»), el importe un decimal en pesos (texto, nunca número) mayor que
 * cero; uno en cero es «no hay» y se descarta, y la descripción solo en «otro tributo» (y obligatoria ahí; su largo y su forma los comprueba `calcularComprobante`). Un campo de más, un tipo repetido o cualquier otra cosa es inválida (`null`). Sale ordenada por el orden fijo de los tipos:
 * el mismo pedido en otro orden es el mismo pedido (huella) y el reparto del gasto nombra cada una por su posición.
 */
export function leerPercepciones(valor: unknown): readonly PercepcionPedida[] | null {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor) || valor.length > TIPOS_DE_TRIBUTO_QUE_SE_CARGAN.length) return null;
  const leidas: PercepcionPedida[] = [];
  const vistos = new Set<unknown>();
  for (const crudo of valor as unknown[]) {
    const p = comoRegistro(crudo);
    if (!Object.keys(p).every((campo) => CAMPOS_DE_UNA_PERCEPCION.includes(campo))) return null;
    const tipo = p["tipo"];
    if (!(TIPOS_DE_TRIBUTO_QUE_SE_CARGAN as readonly unknown[]).includes(tipo)) return null;
    if (vistos.has(tipo)) return null;
    vistos.add(tipo);
    const importe = p["importe"];
    if (typeof importe !== "string") return null;
    const unidades = leerImporte(importe);
    if (unidades === null || unidades < 0n) return null;
    // Un importe en cero es «no hay» (como hoy): se descarta, pero lo demás de esa fila igual tiene que ser válido.
    const descripcion = textoOpcional(p["descripcion"]);
    if (descripcion === undefined) return null;
    const hayDescripcion = descripcion !== null && descripcion.trim() !== "";
    if (tipo === "OTRO_TRIBUTO" ? !hayDescripcion && unidades > 0n : descripcion !== null)
      return null;
    if (unidades === 0n) continue;
    leidas.push({
      tipo: tipo as TipoDeTributoQueSeCarga,
      importe,
      descripcion: hayDescripcion ? descripcion : null,
    });
  }
  return leidas.sort(
    (a, b) =>
      TIPOS_DE_TRIBUTO_QUE_SE_CARGAN.indexOf(a.tipo) -
      TIPOS_DE_TRIBUTO_QUE_SE_CARGAN.indexOf(b.tipo),
  );
}

/** La factura aplanada en campos para la huella del pedido (el orden de los campos es parte de la huella). El período y el motivo del cambio de condición entran SOLO si la persona los informó, y las percepciones solo si hay (sin ellas el campo sigue siendo `null`): lo ya guardado sin período ni percepciones sigue dando la misma huella. */
export function camposDeHuellaDeFactura(f: FacturaPedida): readonly CampoDeHuella[] {
  return [
    f.tipo,
    f.puntoDeVenta,
    f.numero,
    f.fecha,
    f.vencimientoDePago,
    f.percepciones.length === 0
      ? null
      : JSON.stringify(f.percepciones.map((p) => [p.tipo, p.importe, p.descripcion])),
    f.totalSegunFactura,
    f.cuitDelProveedor,
    f.condicionIva,
    JSON.stringify(f.lineas.map((l) => [l.renglon, l.cantidadFacturada, l.precioNeto, l.alicuota])),
    ...(f.periodo === undefined ? [] : [f.periodo]),
    // El motivo entra SOLO si la persona lo informó, con un rótulo que lo distingue del período: lo ya guardado sin motivo sigue dando la misma huella.
    ...(f.motivoDeCondicionDistinta === undefined
      ? []
      : [`motivo-de-condicion:${f.motivoDeCondicionDistinta}`]),
    ...(f.motivoDeLaDiferencia === undefined
      ? []
      : [`motivo-de-diferencia:${f.motivoDeLaDiferencia}`]),
    ...camposDeHuellaDelIvaImpreso(f.ivaImpreso),
    ...camposDeHuellaEnDolares(f.enDolares),
  ];
}

/** Las percepciones ya leídas como tributos del comprobante (la descripción solo en «otro tributo»): lo que recibe `calcularComprobante`. Una regla, un lugar: la usan el alta, la cotización y el gasto. */
export function tributosDeLaPantalla(
  percepciones: readonly PercepcionPedida[],
): readonly EntradaDeTributo[] {
  return percepciones.map((p) =>
    p.descripcion === null
      ? { tipo: p.tipo, importe: p.importe }
      : { tipo: p.tipo, importe: p.importe, descripcion: p.descripcion },
  );
}

export type AsignacionDeAtajo = Readonly<{
  /** La línea de la factura (desde 1, en el orden en que vinieron). */
  lineaDeFactura: number;
  renglon: number;
  cantidad: string;
}>;

/**
 * La conciliación ATAJO de una compra con factura (E9 §3.3: los atajos colapsan, no omiten): cada línea de la factura se asigna al renglón que dice, por lo que
 * ENTRÓ (lo asignado nunca supera lo recibido ni lo facturado, `compras.md D-43`). Si la factura dice más de lo recibido se asigna lo recibido; varias líneas del
 * mismo renglón comparten su saldo en orden. Lo que no se puede asignar (saldo cero) no genera asignación. Un renglón que no existe es `RENGLONES_INVALIDOS`.
 */
export function repartirConciliacionDeAtajo(
  lineas: readonly Pick<LineaDeFacturaPedida, "renglon" | "cantidadFacturada">[],
  recibidasPorRenglon: ReadonlyMap<number, string>,
): Resultado<readonly AsignacionDeAtajo[], "RENGLONES_INVALIDOS" | "CANTIDAD_INVALIDA"> {
  const restante = new Map<number, bigint>();
  for (const [renglon, recibida] of recibidasPorRenglon) {
    const unidades = leerCantidadPositiva(recibida);
    if (unidades === null) return err("CANTIDAD_INVALIDA");
    restante.set(renglon, unidades);
  }
  const asignaciones: AsignacionDeAtajo[] = [];
  for (const [i, linea] of lineas.entries()) {
    const saldo = restante.get(linea.renglon);
    if (saldo === undefined) return err("RENGLONES_INVALIDOS");
    const facturada = leerCantidadPositiva(linea.cantidadFacturada);
    if (facturada === null) return err("CANTIDAD_INVALIDA");
    // Stryker disable next-line EqualityOperator: con la factura igual al saldo da lo mismo
    const cantidad = facturada < saldo ? facturada : saldo;
    if (cantidad === 0n) continue;
    restante.set(linea.renglon, saldo - cantidad);
    asignaciones.push({
      lineaDeFactura: i + 1,
      renglon: linea.renglon,
      cantidad: textoDeCantidad(cantidad),
    });
  }
  return ok(asignaciones);
}

/** Lo máximo de la razón social (la copia que queda en la factura): el de la columna. */
const MAXIMO_DE_LA_RAZON_SOCIAL = 200;

/** La razón social que se copia a la factura: nombre y apellido de la parte, cortada al largo de la columna (por caracteres, sin partir uno). */
export function razonSocialDeLaParte(nombre: string | null, apellido: string | null): string {
  const texto = [nombre, apellido].filter((p): p is string => p !== null && p !== "").join(" ");
  return texto === ""
    ? "Sin nombre"
    : Array.from(texto).slice(0, MAXIMO_DE_LA_RAZON_SOCIAL).join("");
}

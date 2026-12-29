import {
  importeDesdeTexto,
  importeATexto,
  restar,
  sumar,
} from "../../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../../src/primitivas/dinero/moneda";
import { hayEfectivo, esUnMedioDePago, type FilaDeMedio } from "../pago/modelo-de-pago";

/**
 * El modelo de vista de la cuenta del proveedor (Compras CP-2c-1: «Pagar a cuenta» y «Registrar anticipo»). Puro: sin React ni servidor. Lo único que CALCULA la pantalla es la previsualización de lo que la ficha pide
 * mostrar en vivo (el resumen «Se cancela de la deuda» / «Saldo a favor») y el reparto en partes iguales del anticipo, con enteros (BigInt) y las primitivas de dinero, nunca con `number`. La cuenta definitiva (cuánto
 * cancela cada factura, el excedente, que los porcentajes sumen 100, la caja abierta, el alcance) la hace el SERVIDOR bajo el bloqueo del proveedor: acá solo se decide cuándo el botón se puede tocar. La lista de tipos de
 * retención se declara acá (la interfaz no importa los módulos) y `test/web/modelo-de-cuenta.test.ts` falla si difiere de la del dominio. Previene: un tipo que la pantalla ofrece y el servidor rechaza, o una suma hecha con
 * decimales flotantes que no cierra al centavo.
 */

export const TIPOS_DE_RETENCION_PARA_ELEGIR = [
  "GANANCIAS",
  "IVA",
  "INGRESOS_BRUTOS",
  "SUSS",
  "OTRA",
] as const;
export type TipoDeRetencionParaElegir = (typeof TIPOS_DE_RETENCION_PARA_ELEGIR)[number];

export const esUnTipoDeRetencion = (valor: string): valor is TipoDeRetencionParaElegir =>
  (TIPOS_DE_RETENCION_PARA_ELEGIR as readonly string[]).includes(valor);

/** Una retención escrita en el panel: todo texto del campo (importe canónico o vacío). Solo el tipo y el importe obligan; «Otra» pide además su descripción. */
export type FilaDeRetencion = Readonly<{
  id: number;
  tipo: string;
  importe: string;
  descripcion: string;
  numero: string;
  fecha: string;
  regimen: string;
  base: string;
  alicuota: string;
  referencia: string;
}>;

export const retencionEnBlanco = (id: number): FilaDeRetencion => ({
  id,
  tipo: "",
  importe: "",
  descripcion: "",
  numero: "",
  fecha: "",
  regimen: "",
  base: "",
  alicuota: "",
  referencia: "",
});

/** Cómo se aplica el pago a las facturas: «La más antigua primero» (el servidor reparte) o «Elegir facturas» (cada una con su importe). */
export type ModoDeAplicacion = "ANTIGUA" | "ELEGIR";

/** Una factura abierta del proveedor con lo que se le aplica en este pago (`elegida` y `importe` solo cuentan en el modo «Elegir facturas»). */
export type FilaDeFacturaAbierta = Readonly<{
  comprobanteId: string;
  pendiente: string;
  elegida: boolean;
  importe: string;
}>;

/** Un importe canónico (`"1234.50"`) como valor exacto; vacío o inválido es `null` (nunca 0 inventado). */
function importeDe(texto: string) {
  if (texto.trim() === "") return null;
  try {
    return importeDesdeTexto(ARS, texto);
  } catch {
    return null;
  }
}

const CERO = importeDesdeTexto(ARS, "0");

/** Suma exacta de importes escritos; los vacíos o inválidos no suman. */
export function sumaDeImportes(textos: readonly string[]): string {
  let total = CERO;
  for (const t of textos) {
    const i = importeDe(t);
    if (i !== null) total = sumar(total, i);
  }
  return importeATexto(total);
}

export type ResumenDelPago = Readonly<{
  /** Lo transferido (suma de los medios) más las retenciones: todo cancela deuda igual (decisión del dueño, 04/12/2026). */
  total: string;
  /** Lo que se aplica a las facturas: nunca más que lo pagado ni más que lo que se pide cancelar. */
  seCancela: string;
  /** Lo que sobra: queda como saldo a favor del proveedor. `"0.00"` si no sobra. */
  saldoAFavor: string;
}>;

/**
 * La previsualización del pago: `total` = medios + retenciones. Con «La más antigua primero» se cancela hasta la deuda abierta (suma de lo pendiente); con «Elegir facturas», hasta lo que se puso en cada factura elegida.
 * Lo que sobra es saldo a favor. Es una vista previa: el servidor vuelve a hacer la cuenta y es el que manda.
 */
export function resumenDelPago(
  p: Readonly<{
    modo: ModoDeAplicacion;
    filas: readonly FilaDeMedio[];
    retenciones: readonly FilaDeRetencion[];
    facturas: readonly FilaDeFacturaAbierta[];
  }>,
): ResumenDelPago {
  const total = importeDesdeTexto(
    ARS,
    sumaDeImportes([...p.filas.map((f) => f.importe), ...p.retenciones.map((r) => r.importe)]),
  );
  const aplicable = importeDesdeTexto(
    ARS,
    p.modo === "ANTIGUA"
      ? sumaDeImportes(p.facturas.map((f) => f.pendiente))
      : sumaDeImportes(p.facturas.filter((f) => f.elegida).map((f) => f.importe)),
  );
  const seCancela = total.unidades < aplicable.unidades ? total : aplicable;
  return {
    total: importeATexto(total),
    seCancela: importeATexto(seCancela),
    saldoAFavor: importeATexto(restar(total, seCancela)),
  };
}

export const esPositivo = (texto: string): boolean => {
  const i = importeDe(texto);
  return i !== null && i.unidades > 0n;
};

/** La advertencia «Faltan datos del certificado»: solo con tipo e importe puestos y alguno de número, fecha, régimen, base o alícuota en blanco. La referencia no cuenta. No bloquea. */
export const faltanDatosDelCertificado = (r: FilaDeRetencion): boolean =>
  r.tipo !== "" &&
  r.importe !== "" &&
  [r.numero, r.fecha, r.regimen, r.base, r.alicuota].some((x) => x.trim() === "");

/** Una retención se puede enviar: tipo de la lista, importe mayor que cero y, con «Otra», su descripción. */
export const retencionLista = (r: FilaDeRetencion): boolean =>
  esUnTipoDeRetencion(r.tipo) &&
  esPositivo(r.importe) &&
  (r.tipo !== "OTRA" || r.descripcion.trim() !== "");

export type PagoACuentaEscrito = Readonly<{
  fecha: string;
  modo: ModoDeAplicacion;
  filas: readonly FilaDeMedio[];
  retenciones: readonly FilaDeRetencion[];
  facturas: readonly FilaDeFacturaAbierta[];
  cajaId: string;
  motivoDeCaja: string;
}>;

/** Los medios y, con efectivo, la caja y el motivo: lo común de pagar y de anticipar. */
function mediosListos(p: Pick<PagoACuentaEscrito, "fecha" | "filas" | "cajaId" | "motivoDeCaja">) {
  if (p.fecha === "") return false;
  const medios = p.filas.map((f) => f.medio);
  if (!medios.every(esUnMedioDePago) || new Set(medios).size !== medios.length) return false;
  if (!p.filas.every((f) => esPositivo(f.importe))) return false;
  return !hayEfectivo(p.filas) || (p.cajaId !== "" && p.motivoDeCaja.trim() !== "");
}

/**
 * El pago a cuenta se puede enviar: fecha, al menos un medio con su importe (cada uno distinto, mayor que cero), las retenciones que haya completas, caja y motivo con efectivo y, con «Elegir facturas», al menos una factura
 * elegida con importe. Que lo aplicado no pase de lo pendiente o de lo pagado lo decide el servidor.
 */
export function pagoACuentaListo(p: PagoACuentaEscrito): boolean {
  if (!mediosListos(p) || !p.retenciones.every(retencionLista)) return false;
  if (p.modo === "ANTIGUA") return true;
  const elegidas = p.facturas.filter((f) => f.elegida);
  return elegidas.length > 0 && elegidas.every((f) => esPositivo(f.importe));
}

/** El anticipo se puede enviar: lo de los medios y el reparto por sucursal cerrando en 100. */
export function anticipoListo(
  p: Pick<PagoACuentaEscrito, "fecha" | "filas" | "retenciones" | "cajaId" | "motivoDeCaja"> &
    Readonly<{ reparto: readonly FilaDeReparto[] }>,
): boolean {
  return mediosListos(p) && p.retenciones.every(retencionLista) && repartoCierraEnCien(p.reparto);
}

/** Una fila del reparto del anticipo: una sucursal (`""` = «Sin sucursal», administración central) con su porcentaje (texto del campo). */
export type FilaDeReparto = Readonly<{ sucursalId: string; porcentaje: string }>;

const CIEN_EN_CENTESIMAS = 10_000n;

/** Un porcentaje escrito (hasta 2 decimales, sin ceros de relleno) en centésimas de punto; vacío o inválido es `null`. */
function centesimasDe(texto: string): bigint | null {
  const limpio = texto.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(limpio)) return null;
  const [enteros = "0", decimales = ""] = limpio.split(".");
  return BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0"));
}

const comoTexto = (centesimas: bigint): string => {
  const enteros = centesimas / 100n;
  const decimales = (centesimas % 100n).toString().padStart(2, "0").replace(/0$/, "");
  return decimales === "" || decimales === "0"
    ? enteros.toString()
    : `${enteros.toString()}.${decimales}`;
};

/** La suma de los porcentajes escritos en centésimas (lo vacío o inválido no suma). */
export function sumaDePorcentajesEnCentesimas(filas: readonly FilaDeReparto[]): bigint {
  return filas.reduce((total, f) => total + (centesimasDe(f.porcentaje) ?? 0n), 0n);
}

/** El reparto cierra en 100 y cada fila tiene un porcentaje mayor que cero y válido. La misma regla la vuelve a comprobar el servidor. */
export function repartoCierraEnCien(filas: readonly FilaDeReparto[]): boolean {
  if (filas.length === 0) return false;
  const centesimas = filas.map((f) => centesimasDe(f.porcentaje));
  if (centesimas.some((c) => c === null || c <= 0n)) return false;
  return sumaDePorcentajesEnCentesimas(filas) === CIEN_EN_CENTESIMAS;
}

/**
 * El reparto por defecto: cien por ciento en partes iguales entre las `cantidad` filas y el sobrante de centésimas a la PRIMERA (3: 33,34 / 33,33 / 33,33). Cero filas, ninguno; el texto es canónico
 * (hasta 2 decimales, sin ceros de relleno: `"50"`, `"33.34"`).
 */
export function repartoEnPartesIguales(cantidad: number): readonly string[] {
  if (!Number.isInteger(cantidad) || cantidad <= 0) return [];
  const n = BigInt(cantidad);
  const base = CIEN_EN_CENTESIMAS / n;
  const sobrante = CIEN_EN_CENTESIMAS % n;
  return Array.from({ length: cantidad }, (_, i) => comoTexto(i === 0 ? base + sobrante : base));
}

export type FacturaAbiertaParaElegir = Readonly<{
  comprobanteId: string;
  /** Los pagos a cuenta que ya tenía imputados al leerla. */
  pagosImputados?: readonly string[] | undefined;
  /** El nombre ya armado («Factura A 0001-00000123»). */
  nombre: string;
  /** El vencimiento ya con formato; `null` si no tiene. */
  vence: string | null;
  /** Lo que falta pagar, texto decimal canónico. */
  pendiente: string;
  /** Tiene diferencias sin resolver (lo decide el servidor): se avisa, no se frena. */
  conDiferencias: boolean;
}>;

/**
 * ¿Se avisa que se va a pagar una factura con diferencias sin resolver? Eligiendo facturas, si alguna de las tildadas las tiene. Con «La más antigua primero» el reparto lo hace el servidor y la pantalla no lo copia: avisa si
 * alguna abierta las tiene (puede avisar de más; límite aceptado, DEC-COM-229).
 */
export function avisaDiferencias(
  modo: ModoDeAplicacion,
  facturas: readonly Readonly<{ comprobanteId: string; conDiferencias: boolean }>[],
  elegidas: Readonly<Record<string, Readonly<{ elegida: boolean }> | undefined>>,
): boolean {
  return facturas.some(
    (f) => f.conDiferencias && (modo === "ANTIGUA" || elegidas[f.comprobanteId]?.elegida === true),
  );
}

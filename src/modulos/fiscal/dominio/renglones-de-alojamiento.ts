import { cantidadDesdeTexto, type Cantidad } from "../../../primitivas/cantidad/cantidad";
import {
  importeATexto,
  importeCero,
  restar,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import {
  precioUnitarioDesdeTexto,
  type PrecioUnitario,
} from "../../../primitivas/dinero/precio-unitario";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { fechaDeNumeroDeDia, numeroDeDia } from "../../../primitivas/tiempo/dias";
import type { FechaCivil } from "../../../primitivas/tiempo/fecha-civil";
import { fechaParaMostrar } from "../../../primitivas/tiempo/fecha-para-mostrar";
import type { CodigoDeAlicuota } from "./alicuota";
import { LIMITES_DE_COMPROBANTE } from "./comprobante-nuevo";

/**
 * LOS RENGLONES DE LA FACTURA DEL ALOJAMIENTO (PR 2; especificación v3.1 del dueño, DEC-FIS-058). Puro: recibe las noches ya cargadas, una por habitación y noche, y devuelve el texto, la cantidad (noches × habitaciones),
 * el precio por noche (IVA incluido) y los datos del renglón. NO reparte plata: usa el importe de cada noche, así la suma de los renglones es la suma de las noches al centavo.
 *  - Va en un renglón cada tramo de noches SEGUIDAS con igual tipo, precio, alícuota, incluidos, clase (dormida o no) y cantidad de habitaciones. Una noche sin cargo (importe 0) no sale.
 *  - Las fechas y el tipo no se cortan con «…»: si el texto no entra, se acorta el nombre del tipo por palabras enteras; si ni así entra, no se arma (`NOMBRE_DEMASIADO_LARGO`).
 *  - El precio de lista y el descuento son datos del renglón (nunca una línea negativa) y solo si se pide mostrarlos y la lista supera lo cobrado.
 */

/** Una noche de una habitación, tal como está cargada. */
export type NocheDeAlojamiento = Readonly<{
  /** La habitación (o estadía) a la que corresponde: distingue dos habitaciones iguales la misma noche. */
  habitacionId: string;
  noche: FechaCivil;
  /** El tipo VENDIDO (no el de la habitación física); `null` si no quedó guardado. */
  tipoVendido: string | null;
  /** Los nombres de lo incluido, en el orden en que se muestran («Desayuno», «Cena»). */
  incluidos: readonly string[];
  /** ARS, con IVA incluido. Cero es una noche sin cargo. */
  importe: Importe;
  alicuota: CodigoDeAlicuota | null;
  /** Cobrada y no dormida: texto propio. */
  noDormida: boolean;
  /** El precio de la tarifa guardado al fijar el precio; `null` si no había tarifa. */
  precioDeLista: Importe | null;
}>;

export type RenglonDeAlojamiento = Readonly<{
  descripcion: string;
  cantidad: Cantidad;
  precioUnitario: PrecioUnitario;
  alicuota: CodigoDeAlicuota | null;
  desde: FechaCivil;
  /** El día en que termina la última noche. */
  hasta: FechaCivil;
  /** Solo cuando se muestra el descuento. */
  precioDeLista: Importe | null;
  descuentoPorNoche: Importe | null;
}>;

export type ErrorDeRenglonesDeAlojamiento =
  | Readonly<{ codigo: "FALTA_EL_TIPO"; noches: number }>
  | Readonly<{ codigo: "NOMBRE_DEL_TIPO_DEMASIADO_LARGO" }>
  | Readonly<{ codigo: "SIN_NOCHES_A_FACTURAR" }>
  | Readonly<{ codigo: "NOCHE_REPETIDA" }>
  | Readonly<{ codigo: "IMPORTE_INVALIDO" }>
  | Readonly<{ codigo: "DEMASIADOS_RENGLONES" }>;

export type RenglonesDeAlojamiento = Readonly<{
  renglones: readonly RenglonDeAlojamiento[];
  total: Importe;
}>;

const PREPOSICIONES = new Set(["a", "al", "con", "de", "del", "en", "para", "por", "sin", "y"]);

/** «doble» → «dobles», «suite con vista» → «suites con vista»: se pluraliza hasta la primera preposición; siglas y números quedan igual. */
function plural(nombre: string): string {
  const palabras = nombre.split(" ");
  const corte = palabras.findIndex((p) => PREPOSICIONES.has(p.toLocaleLowerCase("es-AR")));
  return palabras
    .map((p, i) => {
      if ((corte >= 0 && i >= corte) || !/^\p{L}*\p{Ll}$/u.test(p) || p.endsWith("s")) return p;
      if (/[aeiouáéó]$/u.test(p)) return `${p}s`;
      if (p.endsWith("z")) return `${p.slice(0, -1)}ces`;
      return `${p}es`;
    })
    .join(" ");
}

const conMinuscula = (texto: string): string =>
  texto.charAt(0).toLocaleLowerCase("es-AR") + texto.slice(1);

/** «con desayuno», «con desayuno y cena», «con desayuno, almuerzo y cena»; vacío sin incluidos. */
function fraseDeIncluidos(incluidos: readonly string[]): string {
  if (incluidos.length === 0) return "";
  const nombres = incluidos.map(conMinuscula);
  const ultimo = nombres[nombres.length - 1] as string;
  const primeros = nombres.slice(0, -1);
  return `, con ${primeros.length === 0 ? ultimo : `${primeros.join(", ")} y ${ultimo}`}`;
}

/** «del 24/12 al 26/12/2026»; con años distintos, las dos fechas completas. */
function fraseDeFechas(desde: FechaCivil, hasta: FechaCivil): string {
  const inicio = fechaParaMostrar(desde);
  const fin = fechaParaMostrar(hasta);
  return `del ${inicio.slice(6) === fin.slice(6) ? inicio.slice(0, 5) : inicio} al ${fin}`;
}

type Tramo = Readonly<{
  modelo: NocheDeAlojamiento & Readonly<{ tipoVendido: string }>;
  lista: Importe | null;
  habitaciones: number;
  primera: number;
  noches: number;
}>;

function descripcionDe(tramo: Tramo): string | null {
  const { modelo, habitaciones } = tramo;
  const desde = fechaDeNumeroDeDia(tramo.primera);
  const hasta = fechaDeNumeroDeDia(tramo.primera + tramo.noches);
  const inicio = modelo.noDormida ? "Noche reservada y no utilizada" : "Noche de alojamiento";
  const incluidos = modelo.noDormida ? "" : fraseDeIncluidos(modelo.incluidos);
  const palabras = modelo.tipoVendido.trim().split(/\s+/);
  for (let largo = palabras.length; largo > 0; largo -= 1) {
    const tipo = conMinuscula(palabras.slice(0, largo).join(" "));
    const habitacion =
      habitaciones === 1 ? `habitación ${tipo}` : `${habitaciones} habitaciones ${plural(tipo)}`;
    const texto = `${inicio}, ${habitacion}, ${fraseDeFechas(desde, hasta)}${incluidos}`;
    if (texto.length <= LIMITES_DE_COMPROBANTE.descripcion) return texto;
  }
  return null;
}

/** Los tramos de noches seguidas con los mismos datos y la misma cantidad de habitaciones. */
function tramosDe(
  noches: readonly (NocheDeAlojamiento & Readonly<{ tipoVendido: string }>)[],
  mostrarDescuento: boolean,
): Tramo[] {
  const grupos = new Map<
    string,
    { modelo: Tramo["modelo"]; lista: Importe | null; porNoche: Map<number, number> }
  >();
  for (const n of noches) {
    const lista =
      mostrarDescuento && n.precioDeLista !== null && n.precioDeLista.unidades > n.importe.unidades
        ? n.precioDeLista
        : null;
    const clave = JSON.stringify([
      n.noDormida,
      n.tipoVendido.trim(),
      n.noDormida ? [] : n.incluidos,
      importeATexto(n.importe),
      n.alicuota,
      lista === null ? null : importeATexto(lista),
    ]);
    const grupo = grupos.get(clave) ?? { modelo: n, lista, porNoche: new Map() };
    const dia = numeroDeDia(n.noche);
    grupo.porNoche.set(dia, (grupo.porNoche.get(dia) ?? 0) + 1);
    grupos.set(clave, grupo);
  }
  const tramos: Tramo[] = [];
  for (const [, { modelo, lista, porNoche }] of [...grupos].sort(([a], [b]) => (a < b ? -1 : 1))) {
    let actual: Tramo | null = null;
    for (const [dia, habitaciones] of [...porNoche].sort(([a], [b]) => a - b)) {
      if (
        actual !== null &&
        actual.habitaciones === habitaciones &&
        actual.primera + actual.noches === dia
      ) {
        actual = { ...actual, noches: actual.noches + 1 };
        tramos[tramos.length - 1] = actual;
      } else {
        actual = { modelo, lista, habitaciones, primera: dia, noches: 1 };
        tramos.push(actual);
      }
    }
  }
  // El orden de la factura: por fecha; a igual fecha, primero las dormidas (el orden de las claves ya es estable).
  return tramos.sort(
    (a, b) => a.primera - b.primera || Number(a.modelo.noDormida) - Number(b.modelo.noDormida),
  );
}

export function renglonesDeAlojamiento(
  noches: readonly NocheDeAlojamiento[],
  opciones: Readonly<{ mostrarDescuento: boolean }>,
): Resultado<RenglonesDeAlojamiento, ErrorDeRenglonesDeAlojamiento> {
  const vistas = new Set<string>();
  for (const n of noches) {
    const clave = JSON.stringify([n.habitacionId, n.noche]);
    if (vistas.has(clave)) return err({ codigo: "NOCHE_REPETIDA" });
    vistas.add(clave);
    if (n.importe.moneda !== ARS || n.importe.unidades < 0n) {
      return err({ codigo: "IMPORTE_INVALIDO" });
    }
  }
  const cobradas = noches.filter((n) => n.importe.unidades > 0n);
  if (cobradas.length === 0) return err({ codigo: "SIN_NOCHES_A_FACTURAR" });
  const conTipo = cobradas.flatMap((n) =>
    n.tipoVendido === null || n.tipoVendido.trim() === ""
      ? []
      : [{ ...n, tipoVendido: n.tipoVendido }],
  );
  if (conTipo.length < cobradas.length) {
    return err({ codigo: "FALTA_EL_TIPO", noches: cobradas.length - conTipo.length });
  }
  const tramos = tramosDe(conTipo, opciones.mostrarDescuento);
  if (tramos.length > LIMITES_DE_COMPROBANTE.renglones) {
    return err({ codigo: "DEMASIADOS_RENGLONES" });
  }
  const renglones: RenglonDeAlojamiento[] = [];
  for (const tramo of tramos) {
    const descripcion = descripcionDe(tramo);
    if (descripcion === null) return err({ codigo: "NOMBRE_DEL_TIPO_DEMASIADO_LARGO" });
    renglones.push({
      descripcion,
      cantidad: cantidadDesdeTexto(String(tramo.habitaciones * tramo.noches)),
      precioUnitario: precioUnitarioDesdeTexto(importeATexto(tramo.modelo.importe)),
      alicuota: tramo.modelo.alicuota,
      desde: fechaDeNumeroDeDia(tramo.primera),
      hasta: fechaDeNumeroDeDia(tramo.primera + tramo.noches),
      precioDeLista: tramo.lista,
      descuentoPorNoche: tramo.lista === null ? null : restar(tramo.lista, tramo.modelo.importe),
    });
  }
  const total = cobradas.reduce((suma, n) => sumar(suma, n.importe), importeCero(ARS));
  return ok({ renglones, total });
}

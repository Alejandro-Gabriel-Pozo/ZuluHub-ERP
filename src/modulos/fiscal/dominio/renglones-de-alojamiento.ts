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
import { nombreDeTipoDeHabitacionDesdeTexto } from "../../../primitivas/texto/nombre-de-tipo-de-habitacion";
import type { CodigoDeAlicuota } from "./alicuota";
import { LIMITES_DE_COMPROBANTE } from "./comprobante-nuevo";

/**
 * LOS RENGLONES DE LA FACTURA DEL ALOJAMIENTO (PR 2; especificación v3.1 del dueño, DEC-FIS-058; la frase de la habitación es DEC-FIS-059). Puro: recibe las noches ya cargadas, una por habitación y noche, y devuelve el texto, la cantidad (noches × habitaciones),
 * el precio por noche (IVA incluido) y los datos del renglón. NO reparte plata: usa el importe de cada noche, así la suma de los renglones es la suma de las noches al centavo.
 *  - Va en un renglón cada tramo de noches SEGUIDAS con igual tipo, precio, alícuota, incluidos, clase (dormida o no) y cantidad de habitaciones. Una noche sin cargo (importe 0) no sale.
 *  - El tipo sale de lo que eligió quien factura; si no, del vendido; si no, del de la habitación ocupada ESA noche; si no hay ninguno, el renglón va sin tipo. No traba: se informa de dónde salió (DEC-FIS-082).
 *  - Las fechas, la cantidad y lo incluido no se cortan: si el texto no entra, se acorta el nombre del tipo por palabras enteras, o se saca, y se informa (`nombresAcortados`): nunca en silencio. Solo si ni sin el tipo entra, no se arma.
 *  - El precio de lista y el descuento son datos del renglón (nunca una línea negativa) y solo si se pide mostrarlos y la lista supera lo cobrado.
 */

/** Un producto cargado en la noche. */
export type ConceptoDeLaNoche = Readonly<{
  /** El nombre del producto; solo se escribe en la factura si va incluido. */
  nombre: string;
  /** ARS, con IVA incluido. Lo incluido va en cero. */
  importe: Importe;
  alicuota: CodigoDeAlicuota | null;
  incluido: boolean;
}>;

/** Una noche de una habitación, tal como está cargada. */
export type NocheDeAlojamiento = Readonly<{
  /** La habitación (o estadía) a la que corresponde: distingue dos habitaciones iguales la misma noche. */
  habitacionId: string;
  noche: FechaCivil;
  /** El tipo VENDIDO (no el de la habitación física); `null` si no quedó guardado. */
  tipoVendido: string | null;
  /** El tipo de la habitación ocupada ESA noche; `null` si no tenía habitación. Solo sirve para armar la factura: no es el tipo vendido. */
  tipoDeLaHabitacion: string | null;
  /** El que eligió quien factura en el momento; manda sobre los dos anteriores. */
  tipoElegido: string | null;
  /** Los productos de esa habitación y noche (alojamiento, desayuno, suplemento…): la noche vale la suma. */
  conceptos: readonly ConceptoDeLaNoche[];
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
  /** Ni sacando el nombre del tipo entra el renglón (la lista de incluidos es demasiado larga). */
  | Readonly<{ codigo: "RENGLON_DEMASIADO_LARGO" }>
  /** El nombre escrito a mano para esta factura no es un nombre de tipo válido. */
  | Readonly<{ codigo: "NOMBRE_DEL_TIPO_INVALIDO" }>
  | Readonly<{ codigo: "SIN_NOCHES_A_FACTURAR" }>
  | Readonly<{ codigo: "NOCHE_REPETIDA" }>
  | Readonly<{ codigo: "IMPORTE_INVALIDO" }>
  /** Cierra ante la duda (DEC-FIS-060): no elige ni promedia un IVA. */
  | Readonly<{ codigo: "ALICUOTAS_DISTINTAS_EN_LA_NOCHE"; noches: number }>
  | Readonly<{ codigo: "DEMASIADOS_RENGLONES" }>;

export type NocheSinTipoPropio = Readonly<{ habitacionId: string; noche: FechaCivil }>;

export type RenglonesDeAlojamiento = Readonly<{
  renglones: readonly RenglonDeAlojamiento[];
  total: Importe;
  /** Noches cuyo tipo se tomó de la habitación porque no quedó el vendido: antes de emitir se avisa. */
  tipoTomadoDeLaHabitacion: readonly (NocheSinTipoPropio & Readonly<{ tipo: string }>)[];
  /** Noches que salen sin tipo: antes de emitir se avisa y se puede elegir. */
  sinTipo: readonly NocheSinTipoPropio[];
  /** Nombres que no entraron enteros: cómo quedaron en el renglón, o `null` si se sacaron. */
  nombresAcortados: readonly Readonly<{ completo: string; enElRenglon: string | null }>[];
}>;

export type OpcionesDeRenglonesDeAlojamiento = Readonly<{
  mostrarDescuento: boolean;
  /** Para ESTA factura: el nombre acortado a mano de un tipo (clave: el nombre completo). No cambia la ficha ni la tarifa. */
  nombresEnEstaFactura?: ReadonlyMap<string, string>;
}>;

const conMinuscula = (texto: string): string =>
  texto.charAt(0).toLocaleLowerCase("es-AR") + texto.slice(1);

/**
 * La frase de la habitación, en UN lugar para TODOS los renglones (alojamiento, noche no utilizada y, después, promoción y saldo): «1 habitación tipo Doble», «2 habitaciones tipo Doble».
 * El nombre del tipo no se toca (ni plural ni minúscula): es texto libre (DEC-FIS-059, del dueño).
 */
export const fraseDeHabitaciones = (cantidad: number, tipo: string): string =>
  `${cantidad} ${cantidad === 1 ? "habitación" : "habitaciones"} tipo ${tipo}`;

/** Los que generan IVA: lo que va en cero (lo incluido) no decide la alícuota de la noche (DEC-FIS-060). */
const conPlata = (conceptos: readonly ConceptoDeLaNoche[]): ConceptoDeLaNoche[] =>
  conceptos.filter((c) => c.importe.unidades > 0n);

/** El orden de las comidas del ejemplo aprobado («con desayuno, almuerzo y cena»); lo que no es una comida va después, por nombre. La tarifa no guarda un orden. */
const ORDEN_DE_COMIDAS = ["desayuno", "almuerzo", "merienda", "cena"];
const enComparacion = (nombre: string): string => nombre.trim().toLocaleLowerCase("es-AR");
const lugarDe = (nombre: string): number => {
  const lugar = ORDEN_DE_COMIDAS.indexOf(enComparacion(nombre));
  return lugar < 0 ? ORDEN_DE_COMIDAS.length : lugar;
};

/** Los nombres de lo incluido, una vez cada uno (el de adulto y el de menor se llaman igual) y en orden estable. */
function incluidosDe(conceptos: readonly ConceptoDeLaNoche[]): string[] {
  const nombres = new Map<string, string>();
  for (const c of [...conceptos].sort((a, b) => (a.nombre < b.nombre ? -1 : 1))) {
    if (c.incluido) nombres.set(enComparacion(c.nombre), c.nombre.trim());
  }
  return [...nombres.values()].sort(
    (a, b) => lugarDe(a) - lugarDe(b) || enComparacion(a).localeCompare(enComparacion(b), "es-AR"),
  );
}

/** «con desayuno», «con desayuno y cena», «con desayuno, almuerzo y cena»; vacío sin incluidos. */
function fraseDeIncluidos(incluidos: readonly string[]): string {
  if (incluidos.length === 0) return "";
  const nombres = incluidos.map(conMinuscula);
  const ultimo = nombres[nombres.length - 1] as string;
  const primeros = nombres.slice(0, -1);
  return `, con ${primeros.length === 0 ? ultimo : `${primeros.join(", ")} y ${ultimo}`}`;
}

/** «del 24/12 al 26/12/2026»; con años distintos, las dos fechas completas. */
export function fraseDeFechas(desde: FechaCivil, hasta: FechaCivil): string {
  const inicio = fechaParaMostrar(desde);
  const fin = fechaParaMostrar(hasta);
  return `del ${inicio.slice(6) === fin.slice(6) ? inicio.slice(0, 5) : inicio} al ${fin}`;
}

/** La noche ya resuelta: un importe, una alícuota y los incluidos en orden. */
type NocheResuelta = Readonly<{
  noche: FechaCivil;
  /** El nombre que va a la factura; `null` si la noche sale sin tipo. */
  tipo: string | null;
  incluidos: readonly string[];
  importe: Importe;
  alicuota: CodigoDeAlicuota | null;
  noDormida: boolean;
  precioDeLista: Importe | null;
}>;

type Tramo = Readonly<{
  modelo: NocheResuelta;
  lista: Importe | null;
  habitaciones: number;
  primera: number;
  noches: number;
}>;

/** El texto del renglón y cuánto del nombre del tipo quedó (`null`: se sacó); `null` si ni sin el tipo entra. */
function descripcionDe(tramo: Tramo): Readonly<{ texto: string; tipo: string | null }> | null {
  const { modelo, habitaciones } = tramo;
  const desde = fechaDeNumeroDeDia(tramo.primera);
  const hasta = fechaDeNumeroDeDia(tramo.primera + tramo.noches);
  const inicio = modelo.noDormida ? "Noche reservada y no utilizada" : "Noche de alojamiento";
  const incluidos = modelo.noDormida ? "" : fraseDeIncluidos(modelo.incluidos);
  const palabras = modelo.tipo === null ? [] : modelo.tipo.split(/\s+/);
  for (let largo = palabras.length; largo >= 0; largo -= 1) {
    const tipo = largo === 0 ? null : palabras.slice(0, largo).join(" ");
    const habitacion = tipo === null ? "" : `, ${fraseDeHabitaciones(habitaciones, tipo)}`;
    const texto = `${inicio}${habitacion}, ${fraseDeFechas(desde, hasta)}${incluidos}`;
    if (texto.length <= LIMITES_DE_COMPROBANTE.descripcion) return { texto, tipo };
  }
  return null;
}

/** El tipo de la noche y de dónde sale: lo elegido, lo vendido o la habitación; sin ninguno, sin tipo. */
function tipoDeLaNoche(
  n: NocheDeAlojamiento,
): Readonly<{ tipo: string | null; deLaHabitacion: boolean }> {
  const limpio = (t: string | null) => {
    const sinBlancos = (t ?? "").trim().replace(/\s+/g, " ");
    return sinBlancos === "" ? null : sinBlancos;
  };
  const propio = limpio(n.tipoElegido) ?? limpio(n.tipoVendido);
  if (propio !== null) return { tipo: propio, deLaHabitacion: false };
  const deLaHabitacion = limpio(n.tipoDeLaHabitacion);
  return { tipo: deLaHabitacion, deLaHabitacion: deLaHabitacion !== null };
}

/** Los tramos de noches seguidas con los mismos datos y la misma cantidad de habitaciones. */
function tramosDe(noches: readonly NocheResuelta[], mostrarDescuento: boolean): Tramo[] {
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
      n.tipo,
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
    // Solo se alarga un tramo abierto por este mismo grupo.
    const propios = tramos.length;
    for (const [dia, habitaciones] of [...porNoche].sort(([a], [b]) => a - b)) {
      const previo = tramos.length > propios ? tramos.at(-1) : undefined;
      if (previo?.habitaciones === habitaciones && previo.primera + previo.noches === dia) {
        tramos[tramos.length - 1] = { ...previo, noches: previo.noches + 1 };
      } else {
        tramos.push({ modelo, lista, habitaciones, primera: dia, noches: 1 });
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
  opciones: OpcionesDeRenglonesDeAlojamiento,
): Resultado<RenglonesDeAlojamiento, ErrorDeRenglonesDeAlojamiento> {
  const vistas = new Set<string>();
  const cobradas: (NocheDeAlojamiento & Readonly<{ importe: Importe }>)[] = [];
  for (const n of noches) {
    const clave = JSON.stringify([n.habitacionId, n.noche]);
    if (vistas.has(clave)) return err({ codigo: "NOCHE_REPETIDA" });
    vistas.add(clave);
    if (
      n.conceptos.length === 0 ||
      n.conceptos.some((c) => c.importe.moneda !== ARS || c.importe.unidades < 0n)
    ) {
      return err({ codigo: "IMPORTE_INVALIDO" });
    }
    const importe = n.conceptos.reduce((suma, c) => sumar(suma, c.importe), importeCero(ARS));
    if (importe.unidades > 0n) cobradas.push({ ...n, importe });
  }
  if (cobradas.length === 0) return err({ codigo: "SIN_NOCHES_A_FACTURAR" });
  const mixtas = cobradas.filter(
    (n) => new Set(conPlata(n.conceptos).map((c) => c.alicuota)).size > 1,
  );
  if (mixtas.length > 0) {
    return err({ codigo: "ALICUOTAS_DISTINTAS_EN_LA_NOCHE", noches: mixtas.length });
  }
  const aMano = new Map<string, string>();
  for (const [completo, escrito] of opciones.nombresEnEstaFactura ?? []) {
    const nombre = nombreDeTipoDeHabitacionDesdeTexto(escrito);
    if (!nombre.ok) return err({ codigo: "NOMBRE_DEL_TIPO_INVALIDO" });
    aMano.set(completo, nombre.valor);
  }
  const tipoTomadoDeLaHabitacion: (NocheSinTipoPropio & { tipo: string })[] = [];
  const sinTipo: NocheSinTipoPropio[] = [];
  const resueltas: NocheResuelta[] = cobradas.map((n) => {
    const { tipo, deLaHabitacion } = tipoDeLaNoche(n);
    const quien = { habitacionId: n.habitacionId, noche: n.noche };
    if (tipo === null) sinTipo.push(quien);
    else if (deLaHabitacion) tipoTomadoDeLaHabitacion.push({ ...quien, tipo });
    return {
      noche: n.noche,
      tipo: tipo === null ? null : (aMano.get(tipo) ?? tipo),
      incluidos: incluidosDe(n.conceptos),
      importe: n.importe,
      alicuota: conPlata(n.conceptos)[0]?.alicuota ?? null,
      noDormida: n.noDormida,
      precioDeLista: n.precioDeLista,
    };
  });
  const tramos = tramosDe(resueltas, opciones.mostrarDescuento);
  if (tramos.length > LIMITES_DE_COMPROBANTE.renglones) {
    return err({ codigo: "DEMASIADOS_RENGLONES" });
  }
  const renglones: RenglonDeAlojamiento[] = [];
  const acortados = new Map<string, string | null>();
  for (const tramo of tramos) {
    const descripcion = descripcionDe(tramo);
    if (descripcion === null) return err({ codigo: "RENGLON_DEMASIADO_LARGO" });
    const { tipo } = tramo.modelo;
    if (tipo !== null && descripcion.tipo !== tipo) acortados.set(tipo, descripcion.tipo);
    renglones.push({
      descripcion: descripcion.texto,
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
  const nombresAcortados = [...acortados].map(([completo, enElRenglon]) => ({
    completo,
    enElRenglon,
  }));
  return ok({ renglones, total, tipoTomadoDeLaHabitacion, sinTipo, nombresAcortados });
}

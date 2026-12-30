import { cantidadParaMostrar } from "../../../primitivas/cantidad/cantidad-para-mostrar";
import {
  importeParaMostrar,
  precioUnitarioParaMostrar,
} from "../../../primitivas/dinero/importe-para-mostrar";
import {
  columnasDelPapel,
  envolver,
  SEPARADOR,
  sangrado,
  type EstiloDeLinea,
  type LineaDePapel,
  type ModeloDePapel,
  type PapelEnMm,
} from "../../../primitivas/papel/modelo-de-papel";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";

/**
 * LA PRECUENTA EN EL PAPEL (dueño, 25/12/2026, plan B; DEC-VEN-150). Función pura que arma el MODELO del papel desde la FOTO guardada al imprimir (nunca desde el catálogo ni desde la cuenta viva). No es un comprobante: no lleva
 * número, y arriba y abajo dice «No válido como factura». El total va destacado (letra grande). Un importe NUNCA se corta: si no entra al lado del nombre, va entero en su propio renglón, a la derecha; el nombre es el que se parte.
 * Previene: un importe partido en dos renglones, que se lee como otro número.
 */
export const TEXTOS_DE_LA_PRECUENTA = {
  noValido: "No válido como factura",
  reimpresion: "Reimpresión",
  /** Dueño, 25/12/2026 (noche): en vez de «Reimpresión» cuando la cuenta cambió, para no confundir los dos papeles (DEC-VEN-152). */
  reemplaza: "Reemplaza a la cuenta",
  deLas: (hora: string) => `de las ${hora}.`,
  atiende: "Atiende",
  total: "Total",
  pagado: "Pagado",
  faltaPagar: "Falta pagar",
  /** Dueño, 26/12/2026: la parte cargada a la cuenta de un cliente no está pagada ni falta pagarla en la mesa (DEC-VEN-157). */
  cuentaCorriente: "Cuenta corriente",
  /** Dueño, 26/12/2026: igual que «Cuenta corriente», en su renglón (DEC-VEN-162). */
  cargadoALaHabitacion: (habitacion: string) => `Cargado a la habitación ${habitacion}`,
  cadaUno: "c/u",
} as const;

export type LineaDeLaFoto = Readonly<{
  /** Texto decimal exacto. */
  cantidad: string;
  unidadDeVenta: string;
  descripcion: string;
  /** La medida, las opciones o los platos de la promoción. */
  detalle: readonly string[];
  /** Texto decimal; `null` cuando «c/u» no corresponde (la parte de un plato compartido). */
  precioUnitario: string | null;
  importe: string;
}>;

/** Lo que se guarda de cada impresión. */
export type FotoDePrecuenta = Readonly<{
  rotulo: string;
  /** La persona que abrió la cuenta (su id); el nombre lo pone quien arma el papel. */
  atendidaPor: string;
  /** Una sola sin título; una mesa dividida impresa entera trae una por cuenta, con su título («Cuenta 1»). */
  partes: readonly Readonly<{ titulo: string | null; lineas: readonly LineaDeLaFoto[] }>[];
  /** Textos decimales. */
  total: string;
  pagado: string;
  /** `total - pagado - aCuenta - aHabitaciones`, calculado con dinero exacto al imprimir. */
  falta: string;
  /** Lo cargado a cuenta corriente; no está si no hay nada (ni en las fotos guardadas antes). */
  aCuenta?: string;
  /** Lo cargado a cada habitación; no está si no hay nada (ni en las fotos guardadas antes). */
  aHabitaciones?: readonly Readonly<{ habitacion: string; importe: string }>[];
  /** `true` si la impresión anterior de la cuenta decía lo mismo (mismos renglones y total): el papel sale «Reimpresión». Lo decide quien guarda. */
  reimpresion?: boolean;
  /** La hora («21:40», de Argentina) de la impresión anterior cuando decía OTRA cosa; `null` si es la primera o la cuenta es la misma. Lo decide quien guarda. */
  reemplazaALasDe?: string | null;
}>;

/** Lo que además necesita el papel: se resuelve al armarlo. */
export type EncabezadoDeLaPrecuenta = Readonly<{
  local: string;
  /** Ya formateada en la zona de la sucursal. */
  fechaYHora: string;
  /** El nombre cargado de quien atiende; `null` si no tiene: el renglón no sale (nunca se deriva de su correo). */
  atiende: string | null;
}>;

export type ErrorDelPapelDeLaPrecuenta = "CANTIDAD_NO_MOSTRABLE" | "IMPORTE_NO_MOSTRABLE";

const centrado = (texto: string, columnas: number, estilo: EstiloDeLinea): LineaDePapel[] =>
  envolver(texto, columnas, estilo).map((l) => ({
    ...l,
    texto: `${" ".repeat(Math.max(0, Math.floor((columnas - l.texto.length) / 2)))}${l.texto}`,
  }));

/** Izquierda y derecha en un renglón; si no entran, la izquierda se parte y la derecha queda ENTERA en el suyo, pegada al margen derecho. */
function dosColumnas(
  izquierda: string,
  derecha: string,
  columnas: number,
  estilo: EstiloDeLinea,
): LineaDePapel[] {
  const lugar = columnas - derecha.length - 1;
  if (izquierda.length <= lugar) {
    return [{ texto: `${izquierda.padEnd(lugar)} ${derecha}`, estilo }];
  }
  return [...envolver(izquierda, columnas, estilo), { texto: derecha.padStart(columnas), estilo }];
}

/** «Reemplaza a la cuenta de las 21:40.» en un renglón si entra; si no, se corta SIEMPRE antes de «de las». */
function reemplaza(hora: string, columnas: number): LineaDePapel[] {
  const partes = [TEXTOS_DE_LA_PRECUENTA.reemplaza, TEXTOS_DE_LA_PRECUENTA.deLas(hora)];
  const juntas = partes.join(" ");
  return (juntas.length <= columnas ? [juntas] : partes).flatMap((t) =>
    centrado(t, columnas, "NEGRITA"),
  );
}

export function documentoDePrecuenta(
  foto: FotoDePrecuenta,
  encabezado: EncabezadoDeLaPrecuenta,
  opciones: Readonly<{ reimpresion: boolean; ancho: PapelEnMm }>,
): Resultado<ModeloDePapel, ErrorDelPapelDeLaPrecuenta> {
  const columnas = columnasDelPapel(opciones.ancho);
  const noValido = centrado(TEXTOS_DE_LA_PRECUENTA.noValido, columnas, "NEGRITA");
  const lineas: LineaDePapel[] = [
    ...centrado(encabezado.local, columnas, "NEGRITA"),
    ...dosColumnas(foto.rotulo, encabezado.fechaYHora, columnas, "NORMAL"),
    ...(encabezado.atiende === null
      ? []
      : envolver(`${TEXTOS_DE_LA_PRECUENTA.atiende}: ${encabezado.atiende}`, columnas, "NORMAL")),
    ...noValido,
    ...(opciones.reimpresion
      ? centrado(TEXTOS_DE_LA_PRECUENTA.reimpresion, columnas, "NEGRITA")
      : []),
    ...(typeof foto.reemplazaALasDe === "string" ? reemplaza(foto.reemplazaALasDe, columnas) : []),
    SEPARADOR,
  ];
  for (const parte of foto.partes) {
    if (parte.titulo !== null) lineas.push(...envolver(parte.titulo, columnas, "NEGRITA"));
    for (const l of parte.lineas) {
      const cantidad = cantidadParaMostrar(l.cantidad, { unidadDeVenta: l.unidadDeVenta });
      if (!cantidad.ok) return err("CANTIDAD_NO_MOSTRABLE");
      const importe = importeParaMostrar(l.importe);
      if (!importe.ok) return err("IMPORTE_NO_MOSTRABLE");
      lineas.push(
        ...dosColumnas(`${cantidad.valor} ${l.descripcion}`, importe.valor, columnas, "NORMAL"),
      );
      for (const d of l.detalle) lineas.push(...sangrado(d, columnas));
      if (l.precioUnitario !== null) {
        const unitario = precioUnitarioParaMostrar(l.precioUnitario);
        if (!unitario.ok) return err("IMPORTE_NO_MOSTRABLE");
        // Con más de dos decimales de verdad no hay «c/u»: el importe del renglón sale igual.
        if (unitario.valor !== null) {
          lineas.push(...sangrado(`${unitario.valor} ${TEXTOS_DE_LA_PRECUENTA.cadaUno}`, columnas));
        }
      }
    }
  }
  const total = importeParaMostrar(foto.total);
  const pagado = importeParaMostrar(foto.pagado);
  const falta = importeParaMostrar(foto.falta);
  const aCuenta = importeParaMostrar(foto.aCuenta ?? "0");
  if (!total.ok || !pagado.ok || !falta.ok || !aCuenta.ok) return err("IMPORTE_NO_MOSTRABLE");
  // La letra grande ocupa el doble: entra la mitad de columnas.
  lineas.push(
    SEPARADOR,
    ...dosColumnas(TEXTOS_DE_LA_PRECUENTA.total, total.valor, columnas / 2, "GRANDE"),
  );
  const hayPagado = /[1-9]/.test(foto.pagado);
  const hayACuenta = /[1-9]/.test(foto.aCuenta ?? "0");
  if (hayPagado) {
    lineas.push(...dosColumnas(TEXTOS_DE_LA_PRECUENTA.pagado, pagado.valor, columnas, "NORMAL"));
  }
  if (hayACuenta) {
    lineas.push(
      ...dosColumnas(TEXTOS_DE_LA_PRECUENTA.cuentaCorriente, aCuenta.valor, columnas, "NORMAL"),
    );
  }
  for (const h of foto.aHabitaciones ?? []) {
    const importe = importeParaMostrar(h.importe);
    if (!importe.ok) return err("IMPORTE_NO_MOSTRABLE");
    const rotulo = TEXTOS_DE_LA_PRECUENTA.cargadoALaHabitacion(h.habitacion);
    lineas.push(...dosColumnas(rotulo, importe.valor, columnas, "NORMAL"));
  }
  if (hayPagado || hayACuenta || foto.aHabitaciones !== undefined) {
    lineas.push(
      ...dosColumnas(TEXTOS_DE_LA_PRECUENTA.faltaPagar, falta.valor, columnas, "NEGRITA"),
    );
  }
  lineas.push(SEPARADOR, ...noValido);
  return ok({ ancho: opciones.ancho, lineas });
}

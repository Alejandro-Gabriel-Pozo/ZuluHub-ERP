import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  calcularDesglose,
  importeATextoDeCentavos,
  LINEAS_MAXIMAS_POR_COMPROBANTE,
} from "../../../../../src/primitivas/comprobante-fiscal/desglose";
import type { TipoDeComprobanteFiscal } from "../../../../../src/primitivas/comprobante-fiscal/tipos-de-comprobante";

/**
 * El modelo de la pantalla «Cargar comprobante» (CVC-3c-2; ficha 3c §2). Puro: sin React ni servidor. Dice qué se ofrece y calcula la VISTA de los totales con la misma función exacta que usa el servidor
 * (`desglose.ts` de las primitivas: centavos enteros, IVA por alícuota, la mitad sube): la pantalla nunca suma con `number`. El servidor vuelve a calcular todo y rechaza si el total no coincide, así que esta
 * vista es ayuda, no autoridad. Carga FACTURAS y NOTAS de crédito y de débito (A, B y C); una nota hereda punto y letra de la factura que corrige.
 */

export type LetraDeLaCarga = "A" | "B" | "C";
/** Lo que se carga: la factura o una nota sobre ella. El tipo completo sale de la clase y la letra (`FACTURA_A`, `NOTA_CREDITO_B`, `NOTA_DEBITO_C`). */
export type ClaseDeLaCarga = "FACTURA" | "NOTA_CREDITO" | "NOTA_DEBITO";
export const CLASES_DE_LA_CARGA: readonly ClaseDeLaCarga[] = [
  "FACTURA",
  "NOTA_CREDITO",
  "NOTA_DEBITO",
];

/** Una factura que una nota puede corregir, con lo que todavía se puede acreditar (lo calcula el servidor; la pantalla no resta). */
export type FacturaParaLaNota = Readonly<{
  id: string;
  tipo: string;
  puntoId: string;
  puntoNumero: number;
  numero: number;
  total: string;
  saldo: string;
  receptorNombre: string | null;
  receptorDocumento: string | null;
}>;

/** Lo que devuelve la búsqueda de facturas: el error ya traducido, o las candidatas. */
export type ResultadoDeLaBusqueda = Readonly<{
  error: ErrorPublico | null;
  facturas: readonly FacturaParaLaNota[];
}>;

/** Lo que el servidor ofrece para cargar en la sucursal elegida (`leerLosDatosParaCargar`): estructural, sin importar la composición. */
export type DatosDeLaCarga = Readonly<{
  sucursal: Readonly<{ id: string; nombre: string }>;
  fecha: string;
  puntos: readonly Readonly<{
    id: string;
    numero: number;
    letrasPermitidas: readonly LetraDeLaCarga[];
    siguientes: readonly Readonly<{ tipo: string; numero: number | null }>[];
  }>[];
  conceptos: readonly Readonly<{ id: string; nombre: string; alicuotaPorDefecto: string }>[];
  medios: readonly Readonly<{ id: string; tipo: string; nombre: string | null }>[];
}>;

export type RenglonDeLaCarga = Readonly<{
  /** Identifica el renglón en pantalla (no viaja): para que quitar uno no mueva lo escrito en los otros. */
  clave: number;
  conceptoId: string;
  alicuota: string;
  importe: string;
}>;

/**
 * Corregir una factura (CVC-3d-2b) es el mismo formulario precargado con lo que dice el comprobante: el cobro NO se toca (el servidor conserva el del anterior, DEC-CVC-020) y se pide el motivo. `null`: es una carga.
 */
export type ValoresInicialesDeLaCarga = Readonly<{
  puntoId: string;
  letra: string;
  fecha: string;
  numero: string;
  renglones: readonly RenglonDeLaCarga[];
  documento: string;
  nombre: string;
  cae: string;
  /** El cliente que tenía y si quedó «a cuenta» (entonces al corregir se puede cambiar). */
  cliente: Readonly<{ id: string; nombre: string; documento: string | null }> | null;
  aCuenta: boolean;
}>;
/** Los textos que suma corregir: el rótulo del motivo y su ayuda («Queda registrado quién, cuándo y por qué…»). */
export type TextosDeLaCorreccion = Readonly<{ motivo: string; ayuda: string }>;
/** El valor del cobro mientras se corrige: no es un medio, no se elige (el servidor lo conserva). */
export const COBRO_CONSERVADO = "CONSERVAR";

/** La opción de cobro que no es un medio: el comprobante queda «Pendiente de cobro» (a cuenta, DEC-CVC-015). */
export const COBRO_PENDIENTE = "PENDIENTE";

export type TotalesDeLaCarga = Readonly<{
  neto: string;
  noGravado: string;
  exento: string;
  iva: string;
  total: string;
}>;

export const tipoDeLaCarga = (
  clase: ClaseDeLaCarga,
  letra: LetraDeLaCarga,
): TipoDeComprobanteFiscal => `${clase}_${letra}`;

/** La letra de una factura (`FACTURA_A` es «A»): la que hereda la nota que la corrige. */
export const letraDelTipo = (tipo: string): LetraDeLaCarga | "" =>
  /^[A-Z_]+_([ABC])$/.exec(tipo)?.[1] === undefined ? "" : (tipo.slice(-1) as LetraDeLaCarga);

/** Las letras que se ofrecen para un punto: solo las permitidas del emisor a la fecha (vacías si no se pudo verificar: no se ofrece ninguna). */
export function letrasDelPunto(datos: DatosDeLaCarga, puntoId: string): readonly LetraDeLaCarga[] {
  return datos.puntos.find((p) => p.id === puntoId)?.letrasPermitidas ?? [];
}

/** El número que se sugiere para la factura de esa letra en ese punto (`null` si no hay nada que sugerir). */
export function numeroSugerido(
  datos: DatosDeLaCarga,
  puntoId: string,
  letra: LetraDeLaCarga,
  clase: ClaseDeLaCarga = "FACTURA",
): number | null {
  const tipo = tipoDeLaCarga(clase, letra);
  return (
    datos.puntos.find((p) => p.id === puntoId)?.siguientes.find((s) => s.tipo === tipo)?.numero ??
    null
  );
}

/** Un renglón en blanco con el concepto elegido (si se pasa) y su alícuota por defecto. */
export function renglonNuevo(
  datos: DatosDeLaCarga,
  clave: number,
  conceptoId = datos.conceptos[0]?.id ?? "",
): RenglonDeLaCarga {
  const concepto = datos.conceptos.find((c) => c.id === conceptoId);
  return { clave, conceptoId, alicuota: concepto?.alicuotaPorDefecto ?? "21", importe: "" };
}

export const sePuedeAgregarUnRenglon = (renglones: readonly RenglonDeLaCarga[]): boolean =>
  renglones.length < LINEAS_MAXIMAS_POR_COMPROBANTE;

/** Los totales que se muestran: salen de calcular el desglose con lo escrito. `null` mientras algún renglón no esté completo o no sea válido (no se muestra un total a medias). */
export function totalesDeLaCarga(
  letra: LetraDeLaCarga,
  renglones: readonly RenglonDeLaCarga[],
  clase: ClaseDeLaCarga = "FACTURA",
): TotalesDeLaCarga | null {
  if (renglones.some((r) => r.conceptoId === "" || r.importe === "")) return null;
  const desglose = calcularDesglose(
    tipoDeLaCarga(clase, letra),
    renglones.map((r) => ({ conceptoId: r.conceptoId, alicuota: r.alicuota, importe: r.importe })),
  );
  if (!desglose.ok) return null;
  const d = desglose.valor;
  return {
    neto: importeATextoDeCentavos(d.netoGravadoEnCentavos),
    noGravado: importeATextoDeCentavos(d.noGravadoEnCentavos),
    exento: importeATextoDeCentavos(d.exentoEnCentavos),
    iva: importeATextoDeCentavos(d.ivaEnCentavos),
    total: importeATextoDeCentavos(d.totalEnCentavos),
  };
}

/** Lo mínimo para ofrecer «Guardar»: un punto, una letra permitida, una fecha, un número entero positivo, un cobro elegido, los totales calculables y, en la letra A, el documento del receptor (SUPUESTO P-2 de la ficha, DEC-CVC-047: el servidor exige el CUIT). El servidor valida todo lo demás. */
export function sePuedeGuardarLaCarga(
  estado: Readonly<{
    puntoId: string;
    letra: string;
    fecha: string;
    numero: string;
    cobro: string;
    documento: string;
    clase: ClaseDeLaCarga;
    /** La factura elegida (vacía si no se eligió). */
    factura: string;
    totales: TotalesDeLaCarga | null;
  }>,
): boolean {
  return (
    estado.puntoId !== "" &&
    estado.letra !== "" &&
    estado.fecha !== "" &&
    /^[1-9]\d*$/.test(estado.numero) &&
    estado.cobro !== "" &&
    (estado.letra !== "A" || estado.documento.trim() !== "") &&
    // La nota de crédito corrige una factura: sin ella el servidor la rechaza (la de débito puede ir sin factura).
    (estado.clase !== "NOTA_CREDITO" || estado.factura !== "") &&
    estado.totales !== null
  );
}

/** Lo que devuelve la acción de carga: el error ya traducido, o el comprobante guardado. */
export type ResultadoDeLaCarga = Readonly<{
  error: ErrorPublico | null;
  guardado: Readonly<{ id: string }> | null;
}>;

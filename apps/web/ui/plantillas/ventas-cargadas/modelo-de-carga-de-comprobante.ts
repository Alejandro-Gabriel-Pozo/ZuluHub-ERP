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
 * vista es ayuda, no autoridad. Esta primera versión carga FACTURAS A, B y C; las notas llegan con 3c-3.
 */

export type LetraDeLaCarga = "A" | "B" | "C";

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

/** La opción de cobro que no es un medio: el comprobante queda «Pendiente de cobro» (a cuenta, DEC-CVC-015). */
export const COBRO_PENDIENTE = "PENDIENTE";

export type TotalesDeLaCarga = Readonly<{
  neto: string;
  noGravado: string;
  exento: string;
  iva: string;
  total: string;
}>;

export const tipoDeLaFactura = (letra: LetraDeLaCarga): TipoDeComprobanteFiscal =>
  `FACTURA_${letra}`;

/** Las letras que se ofrecen para un punto: solo las permitidas del emisor a la fecha (vacías si no se pudo verificar: no se ofrece ninguna). */
export function letrasDelPunto(datos: DatosDeLaCarga, puntoId: string): readonly LetraDeLaCarga[] {
  return datos.puntos.find((p) => p.id === puntoId)?.letrasPermitidas ?? [];
}

/** El número que se sugiere para la factura de esa letra en ese punto (`null` si no hay nada que sugerir). */
export function numeroSugerido(
  datos: DatosDeLaCarga,
  puntoId: string,
  letra: LetraDeLaCarga,
): number | null {
  const tipo = tipoDeLaFactura(letra);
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
): TotalesDeLaCarga | null {
  if (renglones.some((r) => r.conceptoId === "" || r.importe === "")) return null;
  const desglose = calcularDesglose(
    tipoDeLaFactura(letra),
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
    estado.totales !== null
  );
}

/** Lo que devuelve la acción de carga: el error ya traducido, o el comprobante guardado. */
export type ResultadoDeLaCarga = Readonly<{
  error: ErrorPublico | null;
  guardado: Readonly<{ id: string }> | null;
}>;

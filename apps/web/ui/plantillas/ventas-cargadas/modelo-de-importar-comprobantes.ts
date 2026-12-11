import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";

/**
 * El modelo de la pantalla del importador de ARCA (CVC-7c). Puro: sin React ni servidor. Los tipos son ESTRUCTURALES (la pantalla no importa el módulo ni la composición): lo que la frontera de 7b-3 entrega, con solo números,
 * textos y códigos (nunca el documento ni el nombre de un cliente). Decide qué grupos se importan, si hay algo nuevo y cuántas filas con problema se ven de entrada.
 */

export type ErrorDeArchivoDeLaPantalla = Readonly<{
  codigo: string;
  faltan?: readonly string[] | undefined;
  sobran?: readonly string[] | undefined;
}>;

export type EstadoDelPuntoImportado =
  "DE_LA_SUCURSAL" | "DE_OTRA_SUCURSAL" | "NO_REGISTRADO" | "INACTIVO";

export type FilaConProblemaDeLaPantalla = Readonly<{ filaDeOrigen: number; motivo: string }>;

export type GrupoDeLaVistaPrevia = Readonly<{
  puntoDeVenta: number;
  estado: EstadoDelPuntoImportado;
  nuevas: number;
  yaCargadas: number;
  conProblemas: readonly FilaConProblemaDeLaPantalla[];
  filasDelArchivo: number;
  confirmado: Readonly<{ nuevas: number; yaCargadas: number }> | null;
}>;

export type VistaPreviaDeLaPantalla =
  | Readonly<{ archivo: "RECHAZADO"; error: ErrorDeArchivoDeLaPantalla }>
  | Readonly<{
      archivo: "LEIDO";
      importacionId: string;
      grupos: readonly GrupoDeLaVistaPrevia[];
      conProblemasDelArchivo: readonly FilaConProblemaDeLaPantalla[];
    }>;

/** Lo que devuelve «Ver vista previa»: el error ya traducido por la plataforma, o la vista previa. */
export type ResultadoDeSubir = Readonly<{
  error: ErrorPublico | null;
  vista: VistaPreviaDeLaPantalla | null;
}>;

export type LoteDelResultado = Readonly<{
  puntoDeVenta: number;
  nuevas: number;
  yaCargadas: number;
  /** `true`: el lote no se pudo confirmar (los otros siguen confirmados y se puede reintentar). */
  fallo: boolean;
}>;

/** Lo que devuelve «Confirmar importación»: el error general, o el resultado de cada lote (uno por punto de venta). */
export type ResultadoDeConfirmar = Readonly<{
  error: ErrorPublico | null;
  lotes: readonly LoteDelResultado[];
}>;

/** Cuántas filas con problema se ven por grupo antes de «Ver las {n} restantes» (SUPUESTO S-3 de la ficha 7c: la maqueta muestra cuatro). */
export const FILAS_CON_PROBLEMA_VISIBLES = 4;

/** Los grupos de los puntos de la sucursal: lo único que se confirma. */
export const gruposDeLaSucursal = (
  grupos: readonly GrupoDeLaVistaPrevia[],
): readonly GrupoDeLaVistaPrevia[] => grupos.filter((g) => g.estado === "DE_LA_SUCURSAL");

/** ¿Hay algo nuevo para confirmar? (solo cuentan los puntos de la sucursal) */
export const hayAlgoNuevo = (grupos: readonly GrupoDeLaVistaPrevia[]): boolean =>
  gruposDeLaSucursal(grupos).some((g) => g.nuevas > 0);

/** Las filas con problema del archivo entero: las que el lector no pudo interpretar más las de cada punto de la sucursal. */
export const totalDeProblemas = (
  vista: Extract<VistaPreviaDeLaPantalla, { archivo: "LEIDO" }>,
): number =>
  vista.conProblemasDelArchivo.length +
  gruposDeLaSucursal(vista.grupos).reduce((suma, g) => suma + g.conProblemas.length, 0);

/** El número del punto de venta como se escribe siempre: cinco dígitos. */
export const puntoEnCincoDigitos = (numero: number): string => String(numero).padStart(5, "0");

/** Las filas que se ven y las que quedan detrás de «Ver las {n} restantes». */
export function partirLasFilas(
  filas: readonly FilaConProblemaDeLaPantalla[],
  desplegado: boolean,
): Readonly<{ visibles: readonly FilaConProblemaDeLaPantalla[]; restantes: number }> {
  if (desplegado || filas.length <= FILAS_CON_PROBLEMA_VISIBLES) {
    return { visibles: filas, restantes: 0 };
  }
  return {
    visibles: filas.slice(0, FILAS_CON_PROBLEMA_VISIBLES),
    restantes: filas.length - FILAS_CON_PROBLEMA_VISIBLES,
  };
}

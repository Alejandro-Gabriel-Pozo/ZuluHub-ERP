import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import { entradaDeExportarCompras } from "./entradas-de-compras";

/**
 * Por qué se rechazó el período que pide el Libro IVA o el gasto por rubro, para decirlo en vez de «no está permitida» (DEC-PAN-138). La regla no está acá: la decide el caso de uso
 * (`PERIODO_INVALIDO`, después del permiso) sobre los meses de calendario que toca el pedido; acá solo se le pone nombre, con los códigos que ya tienen ese texto aprobado
 * (cada texto tiene un solo código: por eso llevan el prefijo de otro módulo). Previene: un período largo o al revés contado como falta de permiso.
 */

/** Los tres motivos que la persona corrige cambiando las fechas: la pantalla conserva el formulario con lo elegido. */
const MOTIVOS_DEL_PERIODO: ReadonlySet<string> = new Set([
  "COMPRAS_FECHA_INVALIDA",
  "VENTAS_PERIODO_INVERTIDO",
  "STOCK_EXPORTACION_PERIODO_LARGO",
]);

export const esRechazoDelPeriodo = (codigo: string): boolean => MOTIVOS_DEL_PERIODO.has(codigo);

/** De un período con las dos fechas bien escritas que el caso de uso rechazó: al revés o, si no, demasiado largo. */
export const motivoDelPeriodo = ({ desde, hasta }: Readonly<{ desde: string; hasta: string }>) =>
  desde > hasta ? "VENTAS_PERIODO_INVERTIDO" : "STOCK_EXPORTACION_PERIODO_LARGO";

/** Con las dos fechas presentes y alguna mal escrita, ese es el motivo; si no, sigue el pedido. */
export function conLaFechaMalEscrita<D>(
  crudo: unknown,
  seguir: () => Promise<Respuesta<D>>,
): Promise<Respuesta<D>> {
  const dada = (clave: string) => {
    const valor = (crudo as Readonly<Record<string, unknown>> | null)?.[clave];
    return typeof valor === "string" && valor !== "";
  };
  return dada("desde") && dada("hasta") && !entradaDeExportarCompras(crudo).ok
    ? Promise.resolve({ ok: false, error: errorDeCodigo("COMPRAS_FECHA_INVALIDA") })
    : seguir();
}

import type { DatosDelCertificado } from "./retencion";

/**
 * Completar los datos del certificado de una retención (Compras CP-2a-2; decisión S4 del dueño): se agrega una VERSIÓN nueva (nada se edita) con lo que se informó sobre los datos vigentes; nunca cambia el tipo ni el importe.
 * Lo que no se informa queda como estaba. Pisar un dato que ya estaba informado exige un motivo; completar uno que faltaba no. Puro: sin reloj ni azar.
 */
export const CAMPOS_DEL_CERTIFICADO = [
  "numeroDeCertificado",
  "fechaDelCertificado",
  "regimenOCodigo",
  "base",
  "alicuota",
  "referencia",
] as const satisfies readonly (keyof DatosDelCertificado)[];

/** Los cinco que cuentan para decir que una retención está completa (la referencia no cuenta). */
export const CAMPOS_QUE_COMPLETAN = [
  "numeroDeCertificado",
  "fechaDelCertificado",
  "regimenOCodigo",
  "base",
  "alicuota",
] as const satisfies readonly (keyof DatosDelCertificado)[];

export type CombinacionDeDatos = Readonly<{
  /** Los datos que quedan vigentes con la versión nueva. */
  datos: DatosDelCertificado;
  /** ¿Algún dato informado ya tenía otro valor? Entonces la versión exige motivo. */
  pisaUnoInformado: boolean;
  /** ¿Cambia algo respecto de lo vigente? Si no, no se escribe. */
  cambia: boolean;
}>;

export function combinarLosDatos(
  vigentes: DatosDelCertificado,
  nuevos: DatosDelCertificado,
): CombinacionDeDatos {
  const datos: Record<string, string | null> = {};
  let pisa = false;
  let cambia = false;
  for (const campo of CAMPOS_DEL_CERTIFICADO) {
    const antes = vigentes[campo];
    const informado = nuevos[campo];
    if (informado === null || informado === antes) {
      datos[campo] = antes;
      continue;
    }
    cambia = true;
    if (antes !== null) pisa = true;
    datos[campo] = informado;
  }
  return { datos: datos as unknown as DatosDelCertificado, pisaUnoInformado: pisa, cambia };
}

/** Una retención está incompleta si le falta alguno de los cinco datos (mirando los vigentes). */
export const estaIncompleta = (datos: DatosDelCertificado): boolean =>
  CAMPOS_QUE_COMPLETAN.some((campo) => datos[campo] === null);

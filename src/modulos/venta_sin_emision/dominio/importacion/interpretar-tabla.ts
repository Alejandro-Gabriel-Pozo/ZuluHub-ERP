import { err, ok, type Resultado } from "../../../../primitivas/resultado/resultado";
import { compararEncabezado, type CampoDelArchivo } from "./encabezados";
import {
  interpretarFila,
  type FilaConProblema,
  type FilaDeComprobanteImportado,
} from "./fila-importada";
import type { ErrorDeArchivo, TablaDeCeldas } from "./tabla";
import type { FormatoDeArchivo } from "./valores-de-arca";

/**
 * De una tabla de celdas (la que entrega el lector del CSV o del Excel) a las filas del modelo interno (CVC-7a; brief PR-CVC-7 §3 y §3b). Nada se escribe en ninguna parte: es lectura pura.
 * - Excel: la fila 1 es el TÍTULO «Mis Comprobantes Emitidos - CUIT <11 dígitos>» y la 2 el encabezado. El CUIT del título se lee SOLO para compararlo con el de la empresa activa y no se guarda: si no se puede
 *   leer de forma inequívoca, o no coincide, el archivo se rechaza entero (nace cerrado: el reporte de otra empresa nunca entra). El rechazo NO dice ni el CUIT del archivo ni el de la empresa, ni se lo manda al log.
 * - CSV: el encabezado es la fila 1 (no trae CUIT: ese control no existe para el CSV; su barrera es la sucursal activa y el punto registrado, en 7b).
 * - Encabezado ESTRICTO: el conjunto exacto de nombres de su formato (orden libre). Si no coincide se rechaza entero diciendo qué falta y qué sobra: no se adivina ni se importa parcialmente.
 * - Cada fila de datos se interpreta sola; la que no se entiende queda en «Con problemas» con su motivo. Un (punto de venta, tipo, número) repetido DENTRO del archivo deja la primera y manda las demás a «Con problemas».
 * Previene: subir el reporte de otra empresa, un archivo de otro formato leído corrido una columna, o una fila rara que tumba (o contamina) a las demás. Chequeo: `interpretar-tabla.test.ts`.
 */

export type ResultadoDeLaInterpretacion = Readonly<{
  formato: FormatoDeArchivo;
  filas: readonly FilaDeComprobanteImportado[];
  conProblemas: readonly FilaConProblema[];
}>;

const TITULO_DEL_EXCEL = /^Mis Comprobantes Emitidos\s*-\s*CUIT\s*(\d{11})$/;

export function interpretarTabla(
  tabla: TablaDeCeldas,
  formato: FormatoDeArchivo,
  cuitDeLaEmpresa: string,
): Resultado<ResultadoDeLaInterpretacion, ErrorDeArchivo> {
  let indiceDelEncabezado = 0;
  if (formato === "EXCEL") {
    const titulo = tabla[0]?.[0] ?? null;
    const m = titulo === null ? null : TITULO_DEL_EXCEL.exec(titulo.normalize("NFC").trim());
    if (m === null || (tabla[0] ?? []).slice(1).some((c) => c !== null)) {
      return err({ codigo: "TITULO_ILEGIBLE" });
    }
    if (m[1] !== cuitDeLaEmpresa) return err({ codigo: "ARCHIVO_DE_OTRO_CUIT" });
    indiceDelEncabezado = 1;
  }
  const encabezado = tabla[indiceDelEncabezado];
  if (encabezado === undefined || encabezado.every((c) => c === null)) {
    return err({ codigo: "SIN_ENCABEZADO" });
  }
  const comparacion = compararEncabezado(encabezado, formato);
  if (!comparacion.coincide) {
    return err({
      codigo: "ENCABEZADO_NO_COINCIDE",
      faltan: comparacion.faltan,
      sobran: comparacion.sobran,
    });
  }

  const filas: FilaDeComprobanteImportado[] = [];
  const conProblemas: FilaConProblema[] = [];
  const vistas = new Set<string>();
  const anchoDelEncabezado = encabezado.length;
  for (let i = indiceDelEncabezado + 1; i < tabla.length; i += 1) {
    const celdas = tabla[i] ?? [];
    if (celdas.every((c) => c === null)) continue;
    const filaDeOrigen = i + 1;
    if (celdas.slice(anchoDelEncabezado).some((c) => c !== null)) {
      conProblemas.push({ filaDeOrigen, motivo: "FILA_MAL_FORMADA" });
      continue;
    }
    const porCampo = new Map<CampoDelArchivo, string | null>();
    for (const [campo, posicion] of comparacion.posicionPorCampo) {
      const celda = celdas[posicion] ?? null;
      porCampo.set(campo, celda === null ? null : celda.trim() || null);
    }
    const fila = interpretarFila(filaDeOrigen, porCampo, formato);
    if (!fila.ok) {
      conProblemas.push({ filaDeOrigen, motivo: fila.error });
      continue;
    }
    const clave = `${fila.valor.puntoDeVenta}|${fila.valor.tipo}|${fila.valor.numero}`;
    if (vistas.has(clave)) {
      conProblemas.push({ filaDeOrigen, motivo: "REPETIDA_EN_EL_ARCHIVO" });
      continue;
    }
    vistas.add(clave);
    filas.push(fila.valor);
  }
  return ok({ formato, filas, conProblemas });
}

/** ¿Es un .xlsx (un ZIP, firma `PK\x03\x04`) o un CSV? Se decide por el CONTENIDO, no por la extensión ni el tipo que declara quien sube. Un .xls viejo (OLE) o cualquier otra cosa se trata como CSV y falla ahí. */
export function formatoPorContenido(bytes: Uint8Array): FormatoDeArchivo {
  const esZip =
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;
  return esZip ? "EXCEL" : "CSV";
}

import { createHash } from "node:crypto";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  ErrorDeArchivo,
  FilaConProblema,
  FilaDeComprobanteImportado,
  SalidaDeConfirmarUnLote,
  SalidaDeLaVistaPrevia,
} from "../modulos/venta_sin_emision/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { leerArchivoDeComprobantes } from "./importacion-de-comprobantes";
import {
  entradaDeConfirmarLoteDelArchivo,
  entradaDeImportarArchivo,
} from "./entradas-de-venta-sin-emision";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import type { DependenciasDeVentaSinEmisionWeb } from "./venta-sin-emision-web";

/**
 * IMPORTAR comprobantes de ARCA desde la web (CVC-7b-3): la frontera de la vista previa y de confirmar un lote. La persona sube el archivo (Excel o CSV); el servidor decide TODO lo demás: el permiso
 * (`ventas_cargadas.importar`: gerente y administrador; se pide ANTES de leer el archivo), la sucursal de trabajo y su alcance, el CUIT contra el que se compara el título del Excel (los emisores activos de
 * la EMPRESA, nunca lo que mande el navegador), el sha256 (se calcula del archivo que llega) y el resto lo decide el caso de uso dentro de su transacción. Un archivo que no se puede leer (formato, columnas,
 * CUIT de otra empresa, demasiado grande) NO es un fallo del sistema: sale como `RECHAZADO` con su motivo y no escribe nada. El archivo no se guarda; confirmar un lote vuelve a recibirlo y compara su sha256.
 * Lo que sale a la pantalla son solo números, textos y códigos (nunca bigint, documentos ni nombres de clientes).
 * Previene: un archivo de otra empresa leído como propio, un operador que importa, el CUIT o el sha256 decididos por el navegador y datos de clientes que viajan de vuelta. Chequeo: `test/integracion/importacion-web.test.ts`.
 */

export type VistaPreviaParaLaPantalla =
  | Readonly<{ archivo: "RECHAZADO"; error: ErrorDeArchivo }>
  | (Readonly<{ archivo: "LEIDO" }> & SalidaDeLaVistaPrevia);

export type LoteConfirmadoParaLaPantalla =
  | Readonly<{ archivo: "RECHAZADO"; error: ErrorDeArchivo }>
  | (Readonly<{ archivo: "LEIDO" }> & SalidaDeConfirmarUnLote);

const sha256De = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

type Leido = Readonly<{
  sha256: string;
  filas: readonly FilaDeComprobanteImportado[];
  conProblemas: readonly FilaConProblema[];
}>;

/** Lee el archivo con el CUIT de alguno de los emisores activos de la empresa (el título del Excel dice de cuál es); en un CSV el CUIT no se mira. */
function leerElArchivo(
  bytes: Uint8Array,
  cuits: readonly string[],
): Resultado<Leido, ErrorDeArchivo> {
  const sha256 = sha256De(bytes);
  let ultimo: ErrorDeArchivo = { codigo: "ARCHIVO_DE_OTRO_CUIT" };
  for (const cuit of cuits.length === 0 ? [""] : cuits) {
    const r = leerArchivoDeComprobantes(bytes, cuit);
    if (r.ok) return ok({ sha256, filas: r.valor.filas, conProblemas: r.valor.conProblemas });
    ultimo = r.error;
    if (r.error.codigo !== "ARCHIVO_DE_OTRO_CUIT") return r;
  }
  return err(ultimo);
}

export function previsualizarElArchivoDeComprobantes(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<VistaPreviaParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeImportarArchivo,
    async (entrada): Promise<Resultado<VistaPreviaParaLaPantalla, unknown>> => {
      // Primero el permiso (la consulta lo exige): sin él no se lee ni un byte del archivo.
      const cuits = await d.consultas().cuitsParaImportar(contexto);
      if (!cuits.ok) return cuits;
      const leido = leerElArchivo(entrada.archivo, cuits.valor);
      if (!leido.ok) return ok({ archivo: "RECHAZADO", error: leido.error });
      const vista = await d.casosDeUso().previsualizarImportacion(contexto, {
        sucursalElegida: entrada.sucursalElegida,
        sha256: leido.valor.sha256,
        filas: leido.valor.filas,
        filasConProblemas: leido.valor.conProblemas,
      });
      return vista.ok ? ok({ archivo: "LEIDO", ...vista.valor }) : vista;
    },
    (salida) => salida,
  );
}

export function confirmarUnLoteDelArchivoDeComprobantes(
  d: DependenciasDeVentaSinEmisionWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<LoteConfirmadoParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeConfirmarLoteDelArchivo,
    async (entrada): Promise<Resultado<LoteConfirmadoParaLaPantalla, unknown>> => {
      const cuits = await d.consultas().cuitsParaImportar(contexto);
      if (!cuits.ok) return cuits;
      const leido = leerElArchivo(entrada.archivo, cuits.valor);
      if (!leido.ok) return ok({ archivo: "RECHAZADO", error: leido.error });
      const lote = await d.casosDeUso().confirmarUnLoteDeImportacion(contexto, {
        sucursalElegida: entrada.sucursalElegida,
        importacionId: entrada.importacionId,
        sha256: leido.valor.sha256,
        puntoDeVenta: entrada.puntoDeVenta,
        filas: leido.valor.filas.filter((f) => f.puntoDeVenta === entrada.puntoDeVenta),
      });
      return lote.ok ? ok({ archivo: "LEIDO", ...lote.valor }) : lote;
    },
    (salida) => salida,
  );
}

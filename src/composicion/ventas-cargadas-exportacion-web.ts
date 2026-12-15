import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EscritorDePlanilla } from "../puertos/escritor-de-planilla";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeExportarComprobantes } from "./entradas-de-venta-sin-emision";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import {
  hojaDeLaExportacionDeComprobantes,
  nombreDelArchivoDeComprobantes,
} from "./ventas-cargadas-exportacion-textos";
import type { Web } from "./web";

/**
 * La exportación del subdiario de los comprobantes cargados para la ruta de descarga (CVC-5). Junta el caso de uso (que lee todo en UNA transacción serializable, audita y devuelve las filas) con el
 * escritor del archivo (`.xlsx` o `.csv`, el mismo puerto) y los textos del catálogo. Del pedido solo se leen la sucursal elegida, las dos fechas y el formato (lista de permitidos); la empresa, quién pide y el
 * permiso (`ventas_cargadas.exportar`) los decide el servidor. Todo rechazo de negocio sale como el genérico. Nunca devuelve un archivo a medias: o sale entero o sale el error.
 * Previene: que un error de la exportación llegue crudo al navegador y un archivo parcial que parece completo. Chequeo: `test/integracion/ventas-cargadas-exportacion-web.test.ts`.
 */

export type DependenciasDeLaExportacionDeComprobantes = Readonly<{
  casos: () => Pick<ReturnType<Web["casosDeUsoDeVentaSinEmision"]>, "exportarComprobantesCargados">;
  escritorDeExcel: EscritorDePlanilla;
  escritorDeCsv: EscritorDePlanilla;
  respuesta: DependenciasDeRespuesta;
}>;

export type ArchivoDeComprobantes = Readonly<{
  nombre: string;
  formato: "xlsx" | "csv";
  contenido: Uint8Array;
}>;

export function exportarLosComprobantesCargados(
  d: DependenciasDeLaExportacionDeComprobantes,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ArchivoDeComprobantes>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeExportarComprobantes,
    async (entrada) => {
      const r = await d.casos().exportarComprobantesCargados(contexto, {
        sucursalElegida: entrada.sucursalElegida,
        desde: entrada.desde,
        hasta: entrada.hasta,
      });
      if (!r.ok) return r;
      const formato = entrada.formato ?? "xlsx";
      const escritor = formato === "csv" ? d.escritorDeCsv : d.escritorDeExcel;
      const contenido = await escritor.escribir([hojaDeLaExportacionDeComprobantes(r.valor.filas)]);
      return ok({ desde: r.valor.desde, hasta: r.valor.hasta, formato, contenido });
    },
    ({ desde, hasta, formato, contenido }) => ({
      nombre: nombreDelArchivoDeComprobantes(desde, hasta, formato),
      formato,
      contenido,
    }),
  );
}

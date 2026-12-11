import "server-only";
import { revalidatePath } from "next/cache";
import {
  confirmarUnLoteDelArchivoDeComprobantes,
  previsualizarElArchivoDeComprobantes,
  type VistaPreviaParaLaPantalla,
} from "../../../src/composicion/importacion-web";
import type {
  LoteDelResultado,
  ResultadoDeConfirmar,
  ResultadoDeSubir,
  VistaPreviaDeLaPantalla,
} from "../ui/plantillas/ventas-cargadas/modelo-de-importar-comprobantes";
import { RUTA_DE_VENTAS_CARGADAS } from "../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { conLaEmpresa } from "./con-la-empresa";
import { dependencias } from "./ventas-cargadas";

/**
 * El importador de ARCA de las pantallas (CVC-7c): finas a propósito (ADR-015, punto 2). La empresa y quién actúa salen de la SESIÓN; el permiso `ventas_cargadas.importar`, la sucursal de trabajo (la que valida el
 * servidor), el CUIT, el sha256, la revalidación y la atomicidad por lote los decide `src/composicion/importacion-web.ts` y el caso de uso. Del formulario solo sale el archivo (los bytes tal cual: no se lee en el
 * navegador ni se guarda). Subir NO escribe comprobantes. Confirmar vuelve a recibir el archivo y confirma UN lote por cada punto de la sucursal que tenga filas nuevas, cada uno en su transacción: uno que falla no
 * deshace los otros y se puede volver a confirmar (confirmar un lote ya confirmado no escribe de nuevo).
 * Previene: confirmar filas que el navegador alteró (el servidor las vuelve a leer del archivo y compara su sha256), un lote a medias y un doble clic que duplica. Chequeo: `test/web/importacion-de-comprobantes.test.ts`.
 */

/** Los bytes del archivo del formulario, o `null` si no hay un archivo. El tope de tamaño lo aplica la entrada cerrada de la frontera antes de interpretar nada. */
async function bytesDelArchivo(datos: FormData): Promise<Uint8Array | null> {
  const archivo = datos.get("archivo");
  if (!(archivo instanceof File)) return null;
  return new Uint8Array(await archivo.arrayBuffer());
}

const aLaPantalla = (v: VistaPreviaParaLaPantalla): VistaPreviaDeLaPantalla =>
  v.archivo === "RECHAZADO"
    ? { archivo: "RECHAZADO", error: v.error }
    : {
        archivo: "LEIDO",
        importacionId: v.importacionId,
        grupos: v.grupos,
        conProblemasDelArchivo: v.conProblemasDelArchivo,
      };

/** «Ver vista previa»: lee el archivo y agrupa por punto de venta; no escribe comprobantes. */
export async function subirElReporteDeLaPantalla(
  sucursalElegida: string | null,
  datos: FormData,
): Promise<ResultadoDeSubir> {
  const archivo = await bytesDelArchivo(datos);
  const respuesta = await conLaEmpresa((contexto) =>
    previsualizarElArchivoDeComprobantes(dependencias, contexto, {
      sucursalElegida: sucursalElegida ?? undefined,
      archivo,
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error, vista: null };
  return { error: null, vista: aLaPantalla(respuesta.dato) };
}

/** «Confirmar importación»: un lote por punto de la sucursal con filas nuevas; el resultado dice cuál falló. */
export async function confirmarLaImportacionDeLaPantalla(
  sucursalElegida: string | null,
  datos: FormData,
): Promise<ResultadoDeConfirmar> {
  const archivo = await bytesDelArchivo(datos);
  const vista = await conLaEmpresa((contexto) =>
    previsualizarElArchivoDeComprobantes(dependencias, contexto, {
      sucursalElegida: sucursalElegida ?? undefined,
      archivo,
    }),
  );
  if (!vista.ok) return { error: vista.error, lotes: [] };
  if (vista.dato.archivo === "RECHAZADO") return { error: null, lotes: [] };
  const { importacionId, grupos } = vista.dato;
  const lotes: LoteDelResultado[] = [];
  for (const grupo of grupos) {
    if (grupo.estado !== "DE_LA_SUCURSAL" || grupo.nuevas === 0) continue;
    const r = await conLaEmpresa((contexto) =>
      confirmarUnLoteDelArchivoDeComprobantes(dependencias, contexto, {
        sucursalElegida: sucursalElegida ?? undefined,
        importacionId,
        puntoDeVenta: grupo.puntoDeVenta,
        archivo,
      }),
    );
    lotes.push(
      r.ok && r.dato.archivo === "LEIDO"
        ? {
            puntoDeVenta: grupo.puntoDeVenta,
            nuevas: r.dato.nuevas,
            yaCargadas: r.dato.yaCargadas,
            fallo: false,
          }
        : { puntoDeVenta: grupo.puntoDeVenta, nuevas: 0, yaCargadas: 0, fallo: true },
    );
  }
  revalidatePath(RUTA_DE_VENTAS_CARGADAS);
  return { error: null, lotes };
}

import "server-only";
import { revalidatePath } from "next/cache";
import {
  guardarLaPlantilla,
  proponerElTitular,
  verLaPlantilla,
  type ImagenElegida,
} from "../../../src/composicion/plantilla-de-presupuesto-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeHoja } from "../ui/patrones/HojaDeAccionConMotivo.cliente";
import { RUTA_DE_LA_PLANTILLA } from "../ui/plantillas/presupuestos/rutas-de-presupuestos";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/**
 * El servidor de «Plantilla del documento» (P4a). La empresa y la persona las pone `conLaEmpresa`. Del archivo salen solo los bytes: el tipo y el tope los mira el servidor en el contenido.
 */
const dependencias = {
  casosDeUso: web.casosDeUsoDePresupuestos,
  consultas: web.consultasDePresupuestos,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Lo que la página deja fijado para este guardado. */
export type FijadoPorLaPagina = Readonly<{
  claveDeGuardado: string;
  versionEsperada: number;
  firmaId: string | null;
}>;

export const cargarLaPlantilla = (contexto: ContextoOperativo) =>
  verLaPlantilla(dependencias, contexto);

export const cargarElTitularPropuesto = (contexto: ContextoOperativo, hayPlantilla: boolean) =>
  proponerElTitular(dependencias, contexto, hayPlantilla);

async function imagenElegida(datos: FormData, campo: string): Promise<ImagenElegida | null> {
  const archivo = datos.get(campo);
  // Sin elegir nada llega un archivo vacío (su nombre depende del navegador y del servidor): vacío es «no se eligió».
  if (!(archivo instanceof File) || archivo.size === 0) return null;
  return { id: crypto.randomUUID(), bytes: new Uint8Array(await archivo.arrayBuffer()) };
}

export async function guardarLaPlantillaDeLaHoja(
  fijado: FijadoPorLaPagina,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  const firma = await imagenElegida(datos, "firma");
  const campos = Object.fromEntries(
    [...datos.entries()].filter(([, valor]) => typeof valor === "string"),
  );
  const respuesta = await conLaEmpresa(async (contexto) => {
    const hecho = await guardarLaPlantilla(
      dependencias,
      contexto,
      { ...fijado, datos: campos },
      firma,
    );
    if (hecho.ok) return hecho;
    // Guardar exige configurar la plantilla y, si cambia un dato de cobro o de firma, ese permiso.
    const acciones = [
      "presupuestos.configurar_documento",
      "presupuestos.cambiar_datos_de_cobro",
    ] as const;
    return {
      ok: false as const,
      error: await errorConElPermisoQueFalta(contexto, hecho.error, acciones),
    };
  });
  if (!respuesta.ok) return { estado: "ERROR", error: respuesta.error };
  revalidatePath(RUTA_DE_LA_PLANTILLA);
  return { estado: "HECHO", ruta: RUTA_DE_LA_PLANTILLA };
}

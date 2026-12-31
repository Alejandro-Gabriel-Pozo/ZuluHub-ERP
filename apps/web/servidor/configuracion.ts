import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  cambiarUnaFuncion,
  verLaConfiguracion,
  type DependenciasDeConfiguracionWeb,
} from "../../../src/composicion/configuracion-web";
import { RUTA_DE_LA_CONFIGURACION } from "../ui/plantillas/configuracion/rutas-de-configuracion";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «Configuración». La empresa y la persona las pone `conLaEmpresa`; del navegador viene qué función y cómo se la quiere. */
const dependencias: DependenciasDeConfiguracionWeb = {
  configuracion: web.configuracionDeLaEmpresa,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Qué permiso pedir cuando no se tiene (DEC-PAN-138): al entrar y si se perdió con la pantalla abierta. */
const nombrandoElPermiso = async <T>(
  contexto: ContextoOperativo,
  hecho: Respuesta<T>,
): Promise<Respuesta<T>> =>
  hecho.ok
    ? hecho
    : {
        ok: false,
        error: await errorConElPermisoQueFalta(contexto, hecho.error, [
          "reservas.configurar_cobro_de_senas",
        ]),
      };

export async function cargarLaConfiguracion(contexto: ContextoOperativo) {
  return nombrandoElPermiso(contexto, await verLaConfiguracion(dependencias, contexto));
}

export function cambiarLaFuncion(pedido: unknown) {
  return conLaEmpresa(async (contexto): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> => {
    const hecho = await cambiarUnaFuncion(dependencias, contexto, pedido);
    // Con éxito o sin él, la pantalla muestra cómo quedó.
    revalidatePath(RUTA_DE_LA_CONFIGURACION);
    return nombrandoElPermiso(contexto, hecho);
  });
}

import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  guardarElSitio,
  mostrarElAlojamiento,
  publicarElSitio,
  verElSitio,
  type DependenciasDeSitioWeb,
} from "../../../src/composicion/sitio-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DEL_SITIO } from "../ui/plantillas/sitio/modelo-de-sitio";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";

/** La lectura y las dos acciones de «Sitio». Finas a propósito (ADR-015): resuelven quién actúa y llaman a `src/composicion/sitio-web.ts`. */
const dependencias: DependenciasDeSitioWeb = {
  casosDeUso: web.casosDeUsoDePortal,
  consultas: web.consultasDePortal,
  respuesta: dependenciasDeSesion.respuesta,
};

export const cargarElSitio = (contexto: ContextoOperativo) => verElSitio(dependencias, contexto);

/** La clave de UN gesto de guardar: la fija la página al abrirse (es el `id` del sitio si todavía no existe). */
export const nuevaClaveDeSitio = (): string => crypto.randomUUID();

const campoDe = (datos: FormData, nombre: string): string | undefined => {
  const valor = datos.get(nombre);
  return typeof valor === "string" ? valor : undefined;
};

/** Vuelve a pedir la página, con éxito o sin él: así se ve lo que quedó guardado. */
function seQuedaEnLaPantalla<D>(respuesta: Respuesta<D>): ResultadoDeAccion {
  revalidatePath(RUTA_DEL_SITIO);
  return respuesta.ok ? { error: null } : { error: respuesta.error };
}

export async function guardarElSitioDeLaEmpresa(
  ligado: Readonly<{ sitioId: string; versionEsperada: number | null }>,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return seQuedaEnLaPantalla(
    await conLaEmpresa((contexto) =>
      guardarElSitio(dependencias, contexto, {
        ...ligado,
        encabezado: campoDe(datos, "encabezado"),
        tituloDeSucursales: campoDe(datos, "tituloDeSucursales"),
        texto: campoDe(datos, "texto"),
      }),
    ),
  );
}

export async function publicarElSitioDeLaEmpresa(
  ligado: Readonly<{ publicado: boolean; versionEsperada: number }>,
): Promise<ResultadoDeAccion> {
  return seQuedaEnLaPantalla(
    await conLaEmpresa((contexto) => publicarElSitio(dependencias, contexto, ligado)),
  );
}

export async function mostrarElAlojamientoDeLaEmpresa(
  ligado: Readonly<{ mostrar: boolean; versionEsperada: number }>,
): Promise<ResultadoDeAccion> {
  return seQuedaEnLaPantalla(
    await conLaEmpresa((contexto) => mostrarElAlojamiento(dependencias, contexto, ligado)),
  );
}

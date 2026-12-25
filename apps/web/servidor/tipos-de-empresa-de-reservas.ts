import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  crearElTipoDeEmpresa,
  darDeBajaElTipoDeEmpresa,
  editarElTipoDeEmpresa,
} from "../../../src/composicion/reservas-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_TIPOS_DE_HABITACION } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependencias } from "./reservas";

/**
 * El servidor de la sección «Tipos de la empresa» de «Tipos de habitación» (plan B' de Tarifas, B1). Es del catálogo de la EMPRESA: la empresa y la persona las pone `conLaEmpresa` y no hay
 * sucursal. Del formulario solo se lee el nombre; la versión y la clave de creación las liga la página con `.bind`. Con éxito se vuelve a pedir la pantalla.
 */
async function enLaEmpresa(
  hacer: (contexto: ContextoOperativo) => Promise<Respuesta<unknown>>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(hacer);
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_TIPOS_DE_HABITACION);
  return { error: null };
}

export function darDeAltaElTipoDeEmpresa(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa((contexto) =>
    crearElTipoDeEmpresa(dependencias, contexto, {
      claveDeCreacion,
      nombre: textoDe(datos, "nombre"),
    }),
  );
}

export function guardarElTipoDeEmpresa(
  tipoDeEmpresaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa((contexto) =>
    editarElTipoDeEmpresa(dependencias, contexto, {
      tipoDeEmpresaId,
      versionEsperada,
      nombre: textoDe(datos, "nombre"),
    }),
  );
}

export function quitarElTipoDeEmpresa(
  tipoDeEmpresaId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa((contexto) =>
    darDeBajaElTipoDeEmpresa(dependencias, contexto, { tipoDeEmpresaId, versionEsperada }),
  );
}

import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  crearElGrupo,
  darDeBajaElGrupo,
  editarElGrupo,
  verLosGrupos,
  type DependenciasDeGruposWeb,
  type GruposParaLaPantalla,
} from "../../../src/composicion/grupos-de-sucursales-web";
import { RUTA_DE_GRUPOS } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/** El servidor de «Grupos de sucursales». La empresa y la persona salen de la sesión; el id, la versión y la clave de creación los liga la página con `.bind`. */
const dependencias: DependenciasDeGruposWeb = {
  casosDeUso: web.casosDeUsoDeGrupos,
  consultas: web.consultasDeGrupos,
  sucursales: web.consultasDeEmpresas,
  respuesta: dependenciasDeSesion.respuesta,
};

export function cargarLosGrupos(
  contexto: ContextoOperativo,
): Promise<Respuesta<GruposParaLaPantalla>> {
  return verLosGrupos(dependencias, contexto);
}

async function enLaEmpresa(
  hacer: (contexto: ContextoOperativo) => Promise<Respuesta<unknown>>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(hacer);
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_GRUPOS);
  return { error: null };
}

export function darDeAltaElGrupo(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa((contexto) =>
    crearElGrupo(dependencias, contexto, {
      claveDeCreacion,
      nombre: textoDe(datos, "nombre"),
      sucursales: datos.getAll("sucursales"),
    }),
  );
}

export function guardarElGrupo(
  grupoId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa((contexto) =>
    editarElGrupo(dependencias, contexto, {
      grupoId,
      versionEsperada,
      nombre: textoDe(datos, "nombre"),
      sucursales: datos.getAll("sucursales"),
    }),
  );
}

export function bajarElGrupo(grupoId: string, versionEsperada: number): Promise<ResultadoDeAccion> {
  return enLaEmpresa((contexto) =>
    darDeBajaElGrupo(dependencias, contexto, { grupoId, versionEsperada }),
  );
}

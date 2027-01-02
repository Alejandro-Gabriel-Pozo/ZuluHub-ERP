import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cambiarElProfesional,
  crearElProfesional,
  verLosProfesionales,
  type DependenciasDeTurnosWeb,
  type ProfesionalesParaLaPantalla,
} from "../../../src/composicion/turnos-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { RUTA_DE_PROFESIONALES } from "../ui/plantillas/turnos/rutas-de-turnos";
import type { ResultadoDeAccion } from "./acciones";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { web } from "./composicion";
import { sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/**
 * El servidor de las pantallas de Turnos. La empresa y la persona las pone `conLaEmpresa` y la sucursal es la de trabajo: del formulario solo se leen los campos de cada acción, por nombre (la clave
 * de creación, el id y la versión los liga la página con `.bind`).
 */

const dependencias: DependenciasDeTurnosWeb = {
  casosDeUso: web.casosDeUsoDeReservas,
  consultas: web.consultasDeReservas,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLosProfesionales(
  contexto: ContextoOperativo,
): Promise<Respuesta<ProfesionalesParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLosProfesionales(dependencias, contexto, sucursal.dato) : sucursal;
}

async function enLaSucursal(
  hacer: (contexto: ContextoOperativo, sucursalId: string) => Promise<Respuesta<unknown>>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    return sucursal.ok ? hacer(contexto, sucursal.dato) : sucursal;
  });
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_PROFESIONALES);
  return { error: null };
}

export function darDeAltaElProfesional(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    crearElProfesional(dependencias, contexto, sucursalId, {
      claveDeCreacion,
      nombre: textoDe(datos, "nombre"),
      personaId: textoDe(datos, "personaId"),
    }),
  );
}

export function guardarElProfesional(
  recursoId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    cambiarElProfesional(dependencias, contexto, sucursalId, {
      recursoId,
      versionEsperada,
      nombre: textoDe(datos, "nombre"),
      personaId: textoDe(datos, "personaId"),
      bajaDesde: textoDe(datos, "bajaDesde"),
    }),
  );
}

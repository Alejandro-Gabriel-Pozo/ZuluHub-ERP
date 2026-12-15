import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  cambiarElEstadoDeLaCama as cambiarElEstadoDeLaCamaWeb,
  cambiarElEstadoDelArmado as cambiarElEstadoDelArmadoWeb,
  crearElArmado,
  crearLaCama,
  editarElArmado,
  editarLaCama,
  verLasCamas,
  verLosArmados,
  type ArmadosParaLaPantalla,
  type CamasParaLaPantalla,
} from "../../../src/composicion/armados-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  RUTA_DE_ARMADOS,
  RUTA_DE_CAMAS,
  RUTA_DE_HABITACIONES,
} from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe, textosDe } from "./formularios-de-caja";
import { dependencias } from "./reservas";

/**
 * El servidor de las pantallas «Armados» y «Camas» de Reservas (maqueta v3 del dueño; DEC-RES-040). Son del catálogo de la EMPRESA: la empresa y la persona las pone `conLaEmpresa` y no hay
 * sucursal. Del formulario solo se leen los campos de cada acción, por nombre: la empresa o la versión que mande el navegador no se miran (la versión y la clave de creación las liga la página con
 * `.bind`). Con éxito, las pantallas que muestran lo cambiado se vuelven a pedir (`revalidatePath`) y el formulario queda sin error. Chequeo: `test/integracion/armados-web.test.ts` (con la base real).
 */

/** Los armados (activos y desactivados) con las camas que ofrecen y en cuántas habitaciones se admiten, y el catálogo de camas. */
export function cargarLosArmados(
  contexto: ContextoOperativo,
): Promise<Respuesta<ArmadosParaLaPantalla>> {
  return verLosArmados(dependencias, contexto);
}

/** Las camas del catálogo (activas y desactivadas). */
export function cargarLasCamas(
  contexto: ContextoOperativo,
): Promise<Respuesta<CamasParaLaPantalla>> {
  return verLasCamas(dependencias, contexto);
}

/** Corre la acción en la empresa; con éxito vuelve a pedir las `rutas` y deja el formulario sin error. */
async function enLaEmpresa(
  hacer: (contexto: ContextoOperativo) => Promise<Respuesta<unknown>>,
  rutas: readonly string[],
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(hacer);
  if (!respuesta.ok) return { error: respuesta.error };
  for (const ruta of rutas) revalidatePath(ruta);
  return { error: null };
}

/** Un armado cambia lo que se ve en «Armados» y en la lista de armados de cada habitación («Habitaciones»); una cama, en «Camas» y en las camas de cada armado. */
const POR_UN_ARMADO = [RUTA_DE_ARMADOS, RUTA_DE_HABITACIONES] as const;
const POR_UNA_CAMA = [RUTA_DE_CAMAS, RUTA_DE_ARMADOS] as const;

/** Alta de un armado con las camas que ofrece (las que eligió la ventana); la clave de creación la fija la página. */
export function darDeAltaElArmado(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa(
    (contexto) =>
      crearElArmado(dependencias, contexto, {
        claveDeCreacion,
        nombre: textoDe(datos, "nombre"),
        plazas: textoDe(datos, "plazas"),
        camaIds: textosDe(datos, "camaIds"),
      }),
    POR_UN_ARMADO,
  );
}

export function guardarElArmado(
  armadoId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa(
    (contexto) =>
      editarElArmado(dependencias, contexto, {
        armadoId,
        versionEsperada,
        nombre: textoDe(datos, "nombre"),
        camaIds: textosDe(datos, "camaIds"),
      }),
    POR_UN_ARMADO,
  );
}

/** Activa (`activo: true`) o desactiva (`activo: false`) el armado. */
export function cambiarElEstadoDelArmado(
  armadoId: string,
  versionEsperada: number,
  activo: boolean,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa(
    (contexto) =>
      cambiarElEstadoDelArmadoWeb(dependencias, contexto, { armadoId, versionEsperada }, activo),
    POR_UN_ARMADO,
  );
}

export function darDeAltaLaCama(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa(
    (contexto) =>
      crearLaCama(dependencias, contexto, {
        claveDeCreacion,
        nombre: textoDe(datos, "nombre"),
        descripcion: textoDe(datos, "descripcion"),
      }),
    POR_UNA_CAMA,
  );
}

export function guardarLaCama(
  camaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa(
    (contexto) =>
      editarLaCama(dependencias, contexto, {
        camaId,
        versionEsperada,
        nombre: textoDe(datos, "nombre"),
        descripcion: textoDe(datos, "descripcion"),
      }),
    POR_UNA_CAMA,
  );
}

/** Activa (`activa: true`) o desactiva (`activa: false`) la cama. */
export function cambiarElEstadoDeLaCama(
  camaId: string,
  versionEsperada: number,
  activa: boolean,
): Promise<ResultadoDeAccion> {
  return enLaEmpresa(
    (contexto) =>
      cambiarElEstadoDeLaCamaWeb(dependencias, contexto, { camaId, versionEsperada }, activa),
    POR_UNA_CAMA,
  );
}

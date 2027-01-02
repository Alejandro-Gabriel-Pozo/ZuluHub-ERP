import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  atenderLaConsulta,
  cargarLaConsulta,
  crearElClienteDeLaConsulta,
  descartarLaConsulta,
  leerLaBandeja,
  leerLaConsulta,
  leerLasFichasParecidas,
  type DependenciasDeConsultasWeb,
} from "../../../src/composicion/consultas-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { ResultadoDeHoja } from "../ui/patrones/HojaDeAccionConMotivo.cliente";
import {
  RUTA_DE_CONSULTAS,
  RUTA_DE_LA_CONSULTA,
  rutaDeLaConsulta,
} from "../ui/plantillas/consultas/rutas-de-consultas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * «Consultas» de alojamiento: las lecturas de sus páginas y lo que hacen sus acciones. La empresa y quién actúa salen de
 * la SESIÓN; el permiso, el alcance y la versión los decide el servidor en su transacción. El id del alta y la versión
 * que se vio los liga la página con `.bind` (doble toque = una sola vez; pantalla vieja = se avisa).
 */
const dependencias: DependenciasDeConsultasWeb = {
  casosDeUso: web.casosDeUsoDeReservas,
  consultas: web.consultasDeReservas,
  respuesta: dependenciasDeSesion.respuesta,
};

export const nuevoIdDeConsulta = (): string => crypto.randomUUID();

export const cargarLaBandeja = (contexto: ContextoOperativo, descartadas: boolean) =>
  leerLaBandeja(dependencias, contexto, descartadas);
export const cargarUnaConsulta = (contexto: ContextoOperativo, consultaId: string) =>
  leerLaConsulta(dependencias, contexto, consultaId);
export const cargarLasFichasParecidas = (contexto: ContextoOperativo, consultaId: string) =>
  leerLasFichasParecidas(dependencias, contexto, consultaId);

/** Si sale bien vuelve a pedir la página; si no, también (lo que cambió se ve) y devuelve el error. */
async function hacer(
  volverA: string | null,
  trabajo: (contexto: ContextoOperativo) => Promise<Respuesta<null>>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(trabajo);
  revalidatePath(RUTA_DE_CONSULTAS);
  revalidatePath(RUTA_DE_LA_CONSULTA);
  if (!respuesta.ok) return { error: respuesta.error };
  if (volverA !== null) redirect(volverA);
  return { error: null };
}

export const altaDeConsulta = (id: string, sucursalId: string, datos: FormData) =>
  hacer(rutaDeLaConsulta(id), (contexto) =>
    cargarLaConsulta(dependencias, contexto, {
      id,
      sucursalId,
      nombre: textoDe(datos, "nombre"),
      telefono: textoDe(datos, "telefono"),
      email: textoDe(datos, "email"),
      entrada: textoDe(datos, "entrada"),
      salida: textoDe(datos, "salida"),
      adultos: textoDe(datos, "adultos"),
      menores: textoDe(datos, "menores"),
      mensaje: textoDe(datos, "mensaje"),
    }),
  );

export const atenderConsulta = (consultaId: string, version: number) =>
  hacer(null, (contexto) => atenderLaConsulta(dependencias, contexto, { consultaId, version }));

export async function descartarConsultaDeAlojamiento(
  consultaId: string,
  version: number,
  datos: FormData,
): Promise<ResultadoDeHoja> {
  const r = await hacer(null, (contexto) =>
    descartarLaConsulta(dependencias, contexto, {
      consultaId,
      version,
      motivo: textoDe(datos, "motivo"),
    }),
  );
  return r.error === null
    ? { estado: "HECHO", ruta: rutaDeLaConsulta(consultaId) }
    : { estado: "ERROR", error: r.error };
}

export const crearClienteDeLaConsulta = (consultaId: string, datos: FormData) =>
  hacer(null, (contexto) =>
    crearElClienteDeLaConsulta(dependencias, contexto, {
      consultaId,
      ...(datos.has("eleccion") ? { eleccion: textoDe(datos, "eleccion") } : {}),
    }),
  );

import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  cambiarElEstadoDeLaTarifa as cambiarElEstadoDeLaTarifaWeb,
  crearLaTarifa,
  editarLaTarifa,
  verLasTarifas,
  verLaTarifa,
  verLosProductosParaTarifas,
  type DependenciasDeTarifasWeb,
  type ListaDeTarifasParaLaPantalla,
  type ProductoParaElegir,
  type TarifaParaLaPantalla,
} from "../../../src/composicion/tarifas-web";
import { RUTA_DE_LA_TARIFA, RUTA_DE_TARIFAS } from "../ui/plantillas/reservas/rutas-de-reservas";
import type { ResultadoDeAccion } from "./acciones";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { textoDe } from "./formularios-de-caja";
import { sucursalDeTrabajo } from "./reservas";
import { dependenciasDeSesion } from "./sesion";

/**
 * El servidor de la pantalla «Tarifas». La empresa y la persona las pone `conLaEmpresa`; la sucursal, la efectiva del dispositivo (`""` si ninguna: la composición cierra). Del formulario solo
 * se leen los campos de cada acción; el id, la versión y las claves de creación los liga la página con `.bind`. Con éxito se vuelven a pedir la lista y la ficha.
 */
export const dependenciasDeTarifas: DependenciasDeTarifasWeb = {
  casosDeUso: web.casosDeUsoDeTarifas,
  consultas: web.consultasDeTarifas,
  catalogo: web.consultasDeCatalogo,
  respuesta: dependenciasDeSesion.respuesta,
};

export async function cargarLasTarifas(
  contexto: ContextoOperativo,
): Promise<Respuesta<ListaDeTarifasParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLasTarifas(dependenciasDeTarifas, contexto, sucursal.dato) : sucursal;
}

export async function cargarLaTarifa(
  contexto: ContextoOperativo,
  tarifaId: string,
): Promise<Respuesta<TarifaParaLaPantalla>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok
    ? verLaTarifa(dependenciasDeTarifas, contexto, sucursal.dato, tarifaId)
    : sucursal;
}

export function cargarLosProductosParaTarifas(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly ProductoParaElegir[]>> {
  return verLosProductosParaTarifas(dependenciasDeTarifas, contexto);
}

async function enLaSucursal(
  hacer: (contexto: ContextoOperativo, sucursalId: string) => Promise<Respuesta<unknown>>,
): Promise<ResultadoDeAccion> {
  const respuesta = await conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDeTrabajo(contexto);
    return sucursal.ok ? hacer(contexto, sucursal.dato) : sucursal;
  });
  if (!respuesta.ok) return { error: respuesta.error };
  revalidatePath(RUTA_DE_TARIFAS);
  revalidatePath(RUTA_DE_LA_TARIFA);
  return { error: null };
}

export function darDeAltaLaTarifa(
  claveDeCreacion: string,
  claveDelConcepto: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    crearLaTarifa(dependenciasDeTarifas, contexto, sucursalId, {
      claveDeCreacion,
      claveDelConcepto,
      nombre: textoDe(datos, "nombre"),
      redondeo: textoDe(datos, "redondeo"),
      productoId: textoDe(datos, "productoId"),
      cobro: textoDe(datos, "cobro"),
    }),
  );
}

export function guardarLaTarifa(
  tarifaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    editarLaTarifa(dependenciasDeTarifas, contexto, sucursalId, {
      tarifaId,
      versionEsperada,
      nombre: textoDe(datos, "nombre"),
      redondeo: textoDe(datos, "redondeo"),
    }),
  );
}

export function cambiarElEstadoDeTarifa(
  tarifaId: string,
  versionEsperada: number,
  activa: boolean,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    cambiarElEstadoDeLaTarifaWeb(
      dependenciasDeTarifas,
      contexto,
      sucursalId,
      { tarifaId, versionEsperada },
      activa,
    ),
  );
}

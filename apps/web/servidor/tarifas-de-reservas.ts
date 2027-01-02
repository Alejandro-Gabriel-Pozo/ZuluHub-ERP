import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import {
  agregarElConcepto,
  agregarLaTemporada,
  cambiarElEstadoDeLaTarifa as cambiarElEstadoDeLaTarifaWeb,
  cargarLosPrecios,
  crearLaTarifa,
  darDeBajaLaTemporada,
  editarLaTarifa,
  quitarElConcepto,
  verLasTarifas,
  verLaTarifa,
  verLosProductosParaTarifas,
  type DependenciasDeTarifasWeb,
  type ListaDeTarifasParaLaPantalla,
  type ProductoParaElegir,
  type FichaDeTarifaParaLaPantalla,
} from "../../../src/composicion/tarifas-web";
import {
  agregarElFeriado,
  darDeBajaElFeriado,
  verLosFeriados,
  type FeriadoParaLaPantalla,
} from "../../../src/composicion/feriados-de-tarifas-web";
import {
  desvincularLaSucursal,
  vincularLasSucursales,
} from "../../../src/composicion/acciones-de-vinculos-web";
import { agregarLaRegla, quitarLaRegla } from "../../../src/composicion/reglas-de-tarifas-web";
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
  reservas: web.consultasDeReservas,
  sucursales: web.consultasDeEmpresas,
  grupos: web.consultasDeGrupos,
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
): Promise<Respuesta<FichaDeTarifaParaLaPantalla>> {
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

export function darDeAltaElConcepto(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    agregarElConcepto(dependenciasDeTarifas, contexto, sucursalId, {
      claveDeCreacion,
      tarifaId,
      versionEsperada,
      productoId: textoDe(datos, "productoId"),
      rol: textoDe(datos, "rol"),
      cobro: textoDe(datos, "cobro"),
      incluido: textoDe(datos, "incluido"),
    }),
  );
}

export function sacarElConcepto(
  tarifaId: string,
  versionEsperada: number,
  conceptoId: string,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    quitarElConcepto(dependenciasDeTarifas, contexto, sucursalId, {
      tarifaId,
      versionEsperada,
      conceptoId,
    }),
  );
}

export function darDeAltaLaTemporada(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    agregarLaTemporada(dependenciasDeTarifas, contexto, sucursalId, {
      claveDeCreacion,
      tarifaId,
      versionEsperada,
      desde: textoDe(datos, "desde"),
      hasta: textoDe(datos, "hasta"),
    }),
  );
}

export function bajarLaTemporada(
  tarifaId: string,
  versionEsperada: number,
  temporadaId: string,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    darDeBajaLaTemporada(dependenciasDeTarifas, contexto, sucursalId, {
      tarifaId,
      versionEsperada,
      temporadaId,
    }),
  );
}

export function guardarLosPrecios(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  temporadaId: string,
  cambios: unknown,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    cargarLosPrecios(dependenciasDeTarifas, contexto, sucursalId, {
      claveDeCreacion,
      tarifaId,
      versionEsperada,
      temporadaId,
      cambios,
    }),
  );
}

export async function cargarLosFeriados(
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly FeriadoParaLaPantalla[]>> {
  const sucursal = await sucursalDeTrabajo(contexto);
  return sucursal.ok ? verLosFeriados(dependenciasDeTarifas, contexto, sucursal.dato) : sucursal;
}

export function darDeAltaElFeriado(
  claveDeCreacion: string,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    agregarElFeriado(dependenciasDeTarifas, contexto, sucursalId, {
      claveDeCreacion,
      fecha: textoDe(datos, "fecha"),
      nombre: textoDe(datos, "nombre"),
    }),
  );
}

export function bajarElFeriado(feriadoId: string): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    darDeBajaElFeriado(dependenciasDeTarifas, contexto, sucursalId, { feriadoId }),
  );
}

/** Lo que la página liga a cada acción de reglas: la clave de la vista, la tarifa, la versión que se vio y la temporada. */
export type LigadoDeRegla = Readonly<{
  claveDeCreacion: string;
  tarifaId: string;
  versionEsperada: number;
  temporadaId: string;
}>;

export function darDeAltaLaRegla(
  ligado: LigadoDeRegla,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    agregarLaRegla(dependenciasDeTarifas, contexto, sucursalId, {
      ...ligado,
      cuando: textoDe(datos, "cuando"),
      diaDeSemana: textoDe(datos, "diaDeSemana"),
      productoId: textoDe(datos, "productoId"),
      categoriaId: textoDe(datos, "categoriaId"),
      ocupacion: textoDe(datos, "ocupacion"),
      tipo: textoDe(datos, "tipo"),
      valor: textoDe(datos, "valor"),
    }),
  );
}

export function sacarLaRegla(
  ligado: LigadoDeRegla,
  combinacion: unknown,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    quitarLaRegla(dependenciasDeTarifas, contexto, sucursalId, { ...ligado, combinacion }),
  );
}

export function darDeAltaLosVinculos(
  claveDeCreacion: string,
  tarifaId: string,
  versionEsperada: number,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    vincularLasSucursales(dependenciasDeTarifas, contexto, sucursalId, {
      claveDeCreacion,
      tarifaId,
      versionEsperada,
      sucursales: datos.getAll("sucursales"),
    }),
  );
}

export function sacarElVinculo(
  tarifaId: string,
  miembroId: string,
  versionEsperada: number,
): Promise<ResultadoDeAccion> {
  return enLaSucursal((contexto, sucursalId) =>
    desvincularLaSucursal(dependenciasDeTarifas, contexto, sucursalId, {
      tarifaId,
      miembroId,
      versionEsperada,
    }),
  );
}

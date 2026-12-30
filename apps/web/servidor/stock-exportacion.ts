import "server-only";
import { headers } from "next/headers";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import { crearEscritorDePlanilla } from "../../../src/composicion/escritor-de-planilla";
import {
  exportarLasExistencias,
  exportarLosMovimientos,
  type ArchivoDeStock,
  type DependenciasDeExportacionDeStock,
} from "../../../src/composicion/stock-exportacion-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { dependenciasDeSesion } from "./sesion";
import { laSucursalDeStock } from "./stock";
import { sucursalesParaElegir } from "./sucursal-elegida";

/**
 * Las descargas de stock a Excel (`/stock/valorizado/exportar` y `/stock/movimientos/exportar`): resuelven QUIÉN y DÓNDE (sesión, origen propio, empresa y la sucursal elegida en el
 * dispositivo y validada contra el alcance; nunca lo que diga el navegador) y llaman a `src/composicion/stock-exportacion-web.ts`. El permiso lo decide el caso de uso. Se rechaza todo
 * pedido que no salga de esta misma aplicación (`Sec-Fetch-Site`): la descarga deja un registro de auditoría y lleva datos de la empresa. Chequeo: `test/web/stock-exportacion-descarga.test.ts`.
 */

async function nombresDeLasSucursales(
  contexto: ContextoOperativo,
): Promise<ReadonlyMap<string, string>> {
  const lista = await sucursalesParaElegir(contexto);
  return new Map(lista.ok ? lista.dato.map((s) => [s.id, s.nombre] as const) : []);
}

const dependencias: DependenciasDeExportacionDeStock = {
  casos: () => web.casosDeUsoDeStock(),
  consultasDeIdentidad: () => web.consultasDeIdentidad(),
  sucursales: nombresDeLasSucursales,
  escritor: crearEscritorDePlanilla(),
  respuesta: dependenciasDeSesion.respuesta,
};

/** Desde esta misma aplicación: un clic en un enlace del sitio (`same-origin`) o la dirección tipeada o marcada (`none`). Lo demás, incluida la ausencia del dato, se rechaza. */
const ORIGENES_PERMITIDOS: ReadonlySet<string> = new Set(["same-origin", "none"]);

async function conLaSucursal(
  descargar: (
    contexto: ContextoOperativo,
    sucursalId: string,
  ) => Promise<Respuesta<ArchivoDeStock>>,
): Promise<Respuesta<ArchivoDeStock>> {
  const origen = (await headers()).get("sec-fetch-site");
  if (origen === null || !ORIGENES_PERMITIDOS.has(origen)) {
    return { ok: false, error: errorDeCodigo("SIN_PERMISO") };
  }
  return conLaEmpresa(async (contexto) => {
    const sucursal = await laSucursalDeStock(contexto);
    return sucursal.ok ? descargar(contexto, sucursal.dato) : sucursal;
  });
}

export const exportarElArchivoDeExistencias = (): Promise<Respuesta<ArchivoDeStock>> =>
  conLaSucursal((contexto, sucursalId) =>
    exportarLasExistencias(dependencias, contexto, sucursalId),
  );

export const exportarElArchivoDeMovimientos = (
  parametros: unknown,
): Promise<Respuesta<ArchivoDeStock>> =>
  conLaSucursal((contexto, sucursalId) =>
    exportarLosMovimientos(dependencias, contexto, sucursalId, parametros),
  );

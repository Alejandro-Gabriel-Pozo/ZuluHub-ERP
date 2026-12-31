import "server-only";
import { headers } from "next/headers";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  exportarLaCajaDelDia,
  type ArchivoDeLaCaja,
  type DependenciasDeExportacionDeLaCaja,
} from "../../../src/composicion/caja-del-dia-exportacion-web";
import { crearEscritorDePlanilla } from "../../../src/composicion/escritor-de-planilla";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalDelPedido, sucursalesParaElegir } from "./sucursal-elegida";

/**
 * La descarga de la caja del día a Excel (`/caja/cierre-del-dia/exportar`): resuelve QUIÉN y DÓNDE (sesión, origen propio, empresa y la sucursal elegida en el dispositivo y validada; nunca
 * «todas», nunca lo que diga el navegador). El permiso lo decide el caso de uso. Se rechaza todo pedido que no salga de esta misma aplicación (`Sec-Fetch-Site`): la descarga deja un
 * registro de auditoría y lleva la plata del día. Chequeo: `test/web/caja-del-dia-descarga.test.ts`.
 */

async function nombresDeLasSucursales(
  contexto: ContextoOperativo,
): Promise<ReadonlyMap<string, string>> {
  const lista = await sucursalesParaElegir(contexto);
  return new Map(lista.ok ? lista.dato.map((s) => [s.id, s.nombre] as const) : []);
}

const dependencias: DependenciasDeExportacionDeLaCaja = {
  casos: () => web.casosDeUsoDeCaja(),
  consultasDeIdentidad: () => web.consultasDeIdentidad(),
  sucursales: nombresDeLasSucursales,
  escritor: crearEscritorDePlanilla(),
  respuesta: dependenciasDeSesion.respuesta,
};

/** Desde esta misma aplicación: un clic en un enlace del sitio (`same-origin`) o la dirección tipeada o marcada (`none`). Lo demás, incluida la ausencia del dato, se rechaza. */
const ORIGENES_PERMITIDOS: ReadonlySet<string> = new Set(["same-origin", "none"]);

export async function exportarElArchivoDeLaCaja(
  fecha: string | undefined,
): Promise<Respuesta<ArchivoDeLaCaja>> {
  const origen = (await headers()).get("sec-fetch-site");
  if (origen === null || !ORIGENES_PERMITIDOS.has(origen)) {
    return { ok: false, error: errorDeCodigo("SIN_PERMISO") };
  }
  return conLaEmpresa(async (contexto) => {
    const sucursal = await sucursalDelPedido(contexto);
    if (!sucursal.ok) return sucursal;
    if (sucursal.dato.efectiva === "") {
      return { ok: false, error: errorDeCodigo("CIERRE_ACCION_NO_PERMITIDA") };
    }
    const archivo = await exportarLaCajaDelDia(
      dependencias,
      contexto,
      sucursal.dato.efectiva,
      fecha,
    );
    // El rechazo por permiso dice cuál falta, para saber a quién pedírselo (DEC-PAN-138).
    return archivo.ok
      ? archivo
      : {
          ok: false,
          error: await errorConElPermisoQueFalta(contexto, archivo.error, [
            "cajas.exportar",
            "cajas.ver",
          ]),
        };
  });
}

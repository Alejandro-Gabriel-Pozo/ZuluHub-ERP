import "server-only";
import { headers } from "next/headers";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import { crearEscritorDePlanilla } from "../../../src/composicion/escritor-de-planilla";
import {
  cargarElLibroIva,
  exportarElLibroIva,
  type ArchivoDelLibroIva,
  type DependenciasDelLibroIvaWeb,
} from "../../../src/composicion/libro-iva-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { LibroIvaParaLaPantalla } from "../ui/plantillas/compras/libro-iva/modelo-del-libro-iva";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";

// Qué rechazos conservan el formulario: la pantalla lo pregunta por acá (solo el servidor de la app importa la composición).
export { esRechazoDelPeriodo } from "../../../src/composicion/periodo-de-compras";

/**
 * El Libro IVA Compras para la página (`/compras/libro-iva`) y para la descarga (`/compras/libro-iva/exportar`): resuelven QUIÉN y DÓNDE (sesión y empresa elegida, nunca lo que diga el navegador) y llaman a
 * `src/composicion/libro-iva-web.ts`, donde se prueba todo lo demás. Cada consulta exige `compras.exportar` y `costos.ver` adentro, con alcance sobre todas las sucursales. La descarga rechaza todo pedido que no salga
 * de esta misma aplicación (`Sec-Fetch-Site`): es un archivo con importes de la empresa y un sitio ajeno no tiene por qué pedirlo. Previene: descargas disparadas desde otro sitio. Chequeo: `test/web/libro-iva-descarga.test.ts`.
 */

const dependencias: DependenciasDelLibroIvaWeb = {
  consultas: web.consultasDeCompras,
  escritor: crearEscritorDePlanilla(),
  respuesta: dependenciasDeSesion.respuesta,
};

/** El libro del período de la dirección (`desde` y `hasta`, las dos obligatorias) para la pantalla. */
export function cargarElLibroDeLaPantalla(
  contexto: ContextoOperativo,
  parametros: unknown,
): Promise<Respuesta<LibroIvaParaLaPantalla>> {
  return conElPermisoNombrado(contexto, cargarElLibroIva(dependencias, contexto, parametros));
}

/** El rechazo por permiso nombra cuál falta (DEC-PAN-138), en la pantalla y en la descarga: las dos acciones que pide la consulta. */
async function conElPermisoNombrado<D>(
  contexto: ContextoOperativo,
  pedido: Promise<Respuesta<D>>,
): Promise<Respuesta<D>> {
  const respuesta = await pedido;
  return respuesta.ok
    ? respuesta
    : {
        ...respuesta,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, [
          "compras.exportar",
          "costos.ver",
        ]),
      };
}

/** Desde esta misma aplicación: un clic en un enlace del sitio (`same-origin`) o la dirección tipeada o marcada (`none`). Lo demás, incluida la ausencia del dato, se rechaza. */
const ORIGENES_PERMITIDOS: ReadonlySet<string> = new Set(["same-origin", "none"]);

export async function exportarElArchivoDelLibroIva(
  parametros: unknown,
): Promise<Respuesta<ArchivoDelLibroIva>> {
  const origen = (await headers()).get("sec-fetch-site");
  if (origen === null || !ORIGENES_PERMITIDOS.has(origen)) {
    return { ok: false, error: errorDeCodigo("SIN_PERMISO") };
  }
  return conLaEmpresa((contexto) =>
    conElPermisoNombrado(contexto, exportarElLibroIva(dependencias, contexto, parametros)),
  );
}

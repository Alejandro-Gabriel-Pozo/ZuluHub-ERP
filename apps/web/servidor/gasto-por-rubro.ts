import "server-only";
import { headers } from "next/headers";
import { errorDeCodigo, type Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import { crearEscritorDePlanilla } from "../../../src/composicion/escritor-de-planilla";
import {
  cargarElGastoPorRubro,
  exportarElGastoPorRubro,
  type ArchivoDelGastoPorRubro,
  type DependenciasDelGastoPorRubroWeb,
} from "../../../src/composicion/gasto-por-rubro-web";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type { GastoPorRubroParaLaPantalla } from "../ui/plantillas/compras/gasto-por-rubro/modelo-del-gasto-por-rubro";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { dependenciasDeSesion } from "./sesion";
import { sucursalesParaElegir } from "./sucursal-elegida";

// Qué rechazos conservan el formulario: la pantalla lo pregunta por acá (solo el servidor de la app importa la composición).
export { esRechazoDelPeriodo } from "../../../src/composicion/periodo-de-compras";

/**
 * El informe «Gasto por rubro y sucursal» para la página (`/compras/gasto-por-rubro`) y para la descarga (`/compras/gasto-por-rubro/exportar`): resuelven QUIÉN y DÓNDE (sesión y empresa elegida, nunca lo que diga el navegador) y llaman
 * a `src/composicion/gasto-por-rubro-web.ts`, donde se prueba todo lo demás. Cada consulta exige `gastos.ver` y `costos.ver` adentro (la descarga suma `compras.exportar`) y filtra por el alcance de sucursales de quien mira. La descarga
 * rechaza todo pedido que no salga de esta misma aplicación (`Sec-Fetch-Site`): es un archivo con importes de la empresa y un sitio ajeno no tiene por qué pedirlo. Previene: descargas disparadas desde otro sitio.
 * Chequeo: `test/web/gasto-por-rubro-descarga.test.ts`.
 */

/** Las sucursales con su nombre (las que el alcance de la persona deja ver). Sin poder leerlas, ninguna: nunca se inventa un nombre. */
async function nombresDeLasSucursales(
  contexto: ContextoOperativo,
): Promise<ReadonlyMap<string, string>> {
  const lista = await sucursalesParaElegir(contexto);
  return new Map(lista.ok ? lista.dato.map((s) => [s.id, s.nombre] as const) : []);
}

const dependencias: DependenciasDelGastoPorRubroWeb = {
  consultas: web.consultasDeCompras,
  sucursales: nombresDeLasSucursales,
  escritor: crearEscritorDePlanilla(),
  respuesta: dependenciasDeSesion.respuesta,
};

/** El informe del período de la dirección (`desde` y `hasta`, las dos obligatorias) para la pantalla. */
export function cargarElGastoPorRubroDeLaPantalla(
  contexto: ContextoOperativo,
  parametros: unknown,
): Promise<Respuesta<GastoPorRubroParaLaPantalla>> {
  return conElPermisoNombrado(
    contexto,
    cargarElGastoPorRubro(dependencias, contexto, parametros),
    VER_EL_INFORME,
  );
}

/** Lo que pide la consulta; la descarga suma exportar compras. */
const VER_EL_INFORME = ["gastos.ver", "costos.ver"] as const;
const BAJAR_EL_INFORME = [...VER_EL_INFORME, "compras.exportar"] as const;

/** El rechazo por permiso nombra cuál falta (DEC-PAN-138), en la pantalla y en la descarga. */
async function conElPermisoNombrado<D>(
  contexto: ContextoOperativo,
  pedido: Promise<Respuesta<D>>,
  acciones: Parameters<typeof errorConElPermisoQueFalta>[2],
): Promise<Respuesta<D>> {
  const respuesta = await pedido;
  return respuesta.ok
    ? respuesta
    : {
        ...respuesta,
        error: await errorConElPermisoQueFalta(contexto, respuesta.error, acciones),
      };
}

/** Desde esta misma aplicación: un clic en un enlace del sitio (`same-origin`) o la dirección tipeada o marcada (`none`). Lo demás, incluida la ausencia del dato, se rechaza. */
const ORIGENES_PERMITIDOS: ReadonlySet<string> = new Set(["same-origin", "none"]);

export async function exportarElArchivoDelGastoPorRubro(
  parametros: unknown,
): Promise<Respuesta<ArchivoDelGastoPorRubro>> {
  const origen = (await headers()).get("sec-fetch-site");
  if (origen === null || !ORIGENES_PERMITIDOS.has(origen)) {
    return { ok: false, error: errorDeCodigo("SIN_PERMISO") };
  }
  return conLaEmpresa((contexto) =>
    conElPermisoNombrado(
      contexto,
      exportarElGastoPorRubro(dependencias, contexto, parametros),
      BAJAR_EL_INFORME,
    ),
  );
}

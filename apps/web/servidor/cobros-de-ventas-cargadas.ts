import "server-only";
import { revalidatePath } from "next/cache";
import type { Respuesta } from "../../../src/capacidades/experiencia/respuesta";
import {
  desvincularCobroDeUnComprobante,
  leerLosCobrosParaVincular,
  vincularCobrosDelComprobante,
  type DependenciasDeCobrosDelComprobanteWeb,
} from "../../../src/composicion/cobros-del-comprobante-web";
import type { ClaveAccion } from "../../../src/capacidades/modulos/catalogo";
import type { ContextoOperativo } from "../../../src/contexto/contexto";
import type {
  Cubierto,
  FiltroDelSelector,
  PaginaDeCobros,
  ResultadoDeCobros,
  ResultadoDeVinculo,
} from "../ui/plantillas/ventas-cargadas/modelo-de-cobros";
import {
  RUTA_DE_VENTAS_CARGADAS,
  rutaDelComprobanteCargado,
} from "../ui/plantillas/ventas-cargadas/rutas-de-ventas-cargadas";
import { web } from "./composicion";
import { conLaEmpresa } from "./con-la-empresa";
import { errorConElPermisoQueFalta } from "./permisos-de-la-persona";
import { textosDe } from "./formularios-de-caja";
import { dependenciasDeSesion } from "./sesion";

/**
 * El selector de cobros (CVC-3): la lectura y las dos escrituras para las acciones. Finas (ADR-015, punto 2): la empresa y quién actúa salen de la SESIÓN; el comprobante y la sucursal los liga la página con
 * `bind`; el permiso, el alcance y el importe disponible los decide el servidor dentro de su transacción. Repetir un vínculo o una desvinculación no duplica.
 */
const dependencias: DependenciasDeCobrosDelComprobanteWeb = {
  casosDeUso: web.casosDeUsoDeVentaSinEmision,
  consultas: web.consultasDeVentaSinEmision,
  respuesta: dependenciasDeSesion.respuesta,
};

/** Los cobros de la sucursal ligada; un filtro vacío no viaja. Leer NO escribe. */
export async function buscarLosCobrosDeLaPantalla(
  sucursalId: string,
  filtro: FiltroDelSelector,
  despuesDe: PaginaDeCobros["siguiente"],
): Promise<ResultadoDeCobros> {
  const escritos = Object.fromEntries(Object.entries(filtro).filter(([, v]) => v !== ""));
  const respuesta = await conLaEmpresa((contexto) =>
    leerLosCobrosParaVincular(dependencias, contexto, {
      ...escritos,
      sucursalId,
      ...(despuesDe === null ? {} : { despuesDe }),
    }),
  );
  if (!respuesta.ok) return { error: respuesta.error, cobros: [], siguiente: null };
  return { error: null, ...respuesta.dato };
}

/** La escritura con la empresa de la sesión; un rechazo por permiso sale con el nombre del que falta (DEC-PAN-138). */
const escribir = (
  accion: ClaveAccion,
  correr: (contexto: ContextoOperativo) => Promise<Respuesta<unknown>>,
) =>
  conLaEmpresa(async (contexto) => {
    const respuesta = await correr(contexto);
    return respuesta.ok
      ? respuesta
      : {
          ...respuesta,
          error: await errorConElPermisoQueFalta(contexto, respuesta.error, [accion]),
        };
  });

const refrescar = (comprobanteId: string): void => {
  revalidatePath(rutaDelComprobanteCargado(comprobanteId));
  revalidatePath(RUTA_DE_VENTAS_CARGADAS);
};

export async function vincularLosCobrosDeLaPantalla(
  comprobanteId: string,
  cobros: readonly Cubierto[],
): Promise<ResultadoDeVinculo> {
  const respuesta = await escribir("ventas_cargadas.vincular_cobros", (contexto) =>
    vincularCobrosDelComprobante(dependencias, contexto, { comprobanteId, cobros }),
  );
  // También ante un rechazo: otra persona pudo cambiar lo que se está mirando.
  refrescar(comprobanteId);
  return { error: respuesta.ok ? null : respuesta.error };
}

export async function desvincularElCobroDeLaPantalla(
  comprobanteId: string,
  cobroId: string,
  motivo: string,
): Promise<ResultadoDeVinculo> {
  const respuesta = await escribir("ventas_cargadas.corregir", (contexto) =>
    desvincularCobroDeUnComprobante(dependencias, contexto, { comprobanteId, cobroId, motivo }),
  );
  refrescar(comprobanteId);
  return { error: respuesta.ok ? null : respuesta.error };
}

/**
 * El cobro que dice el formulario: un medio, «Pendiente de cobro», los cobros de caja elegidos (cada uno llega como «id|importe»; el servidor valida todo) o, al corregir sin tocarlo, conservar el del anterior.
 */
export const cobroDelFormulario = (medio: string, datos: FormData) =>
  medio === "PENDIENTE"
    ? { tipo: "A_CUENTA" }
    : medio === "CONSERVAR"
      ? { tipo: "CONSERVAR" }
      : medio === "COBROS"
        ? {
            tipo: "COBROS",
            cobros: textosDe(datos, "cobroElegido").map((par) => {
              const [cobroId = "", importeCubierto = ""] = par.split("|");
              return { cobroId, importeCubierto };
            }),
          }
        : { tipo: "MEDIO", medioDePagoId: medio };

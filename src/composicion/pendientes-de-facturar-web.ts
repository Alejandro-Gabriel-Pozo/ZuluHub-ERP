import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { EstadiasPendientes } from "../modulos/reservas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { accionDeWeb } from "./accion-de-web";
import {
  listarEstadiasPendientes,
  type DependenciasDeEstadiasPendientes,
} from "./estadias-pendientes-de-facturar";
import {
  entradaDePendientesDeFacturar,
  type EntradaWebDePendientes,
} from "./entradas-de-facturar-tickets";
import {
  listarPendientesDeFacturar,
  type DependenciasDeFacturarTicketsWeb,
  type PendientesDeFacturarParaLaPantalla,
} from "./facturar-tickets-web";

/**
 * «Pendientes de facturar» completa: las ventas sin factura y, cuando se terminan, las estadías y señas de la misma sucursal. La composición es el único lugar donde se juntan Ventas y Reservas.
 * Primero las ventas y después las estadías (DEC-FIS-120); cada tramo tiene su cursor. Quien ve las ventas pero no puede emitir no ve las estadías (falla cerrado).
 */
export type DependenciasDePendientesDeFacturarWeb = DependenciasDeFacturarTicketsWeb &
  Readonly<{
    estadias: () => DependenciasDeEstadiasPendientes;
  }>;

export type TodoLoPendienteParaLaPantalla = PendientesDeFacturarParaLaPantalla &
  Readonly<{
    estadias: EstadiasPendientes["estadias"];
    siguienteDeEstadias: EstadiasPendientes["siguiente"];
    /** Las estadías y señas no se pudieron mirar por falta de permiso: la pantalla lo dice y no afirma que no hay nada. */
    estadiasSinPermiso?: true;
  }>;

/** Rechazos del guard que dejan la lista sin estadías en vez de sin pantalla. */
const SIN_ESTADIAS: ReadonlySet<unknown> = new Set([
  "SIN_PERMISO",
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
]);

type EntradaDeTodo = EntradaWebDePendientes & Readonly<{ sucursalId: string }>;

export async function listarTodoLoPendiente(
  d: DependenciasDePendientesDeFacturarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<TodoLoPendienteParaLaPantalla>> {
  const entrada = entradaDePendientesDeFacturar(crudo);
  const enLasEstadias = entrada.ok && entrada.valor.despuesDeEstadia !== undefined;
  let ventas: PendientesDeFacturarParaLaPantalla = { tickets: [], siguiente: null };
  if (!enLasEstadias) {
    const leidas = await listarPendientesDeFacturar(d, contexto, crudo);
    if (!leidas.ok) return leidas;
    ventas = leidas.dato;
  }
  return accionDeWeb(
    d.respuesta,
    crudo,
    (c) => {
      const forma = entradaDePendientesDeFacturar(c);
      if (!forma.ok) return forma;
      // Sin sucursal no hay estadías que listar: nunca «todas».
      return forma.valor.sucursalId === undefined
        ? err({ codigo: "FISCAL_DATOS_INVALIDOS", campo: "sucursalId" } as const)
        : ok(forma.valor as EntradaDeTodo);
    },
    async (e): Promise<Resultado<EstadiasPendientes & { sinPermiso?: true }, unknown>> => {
      const vacio = ok({ estadias: [], siguiente: null });
      if (ventas.siguiente !== null) return vacio;
      const r = await listarEstadiasPendientes(d.estadias(), contexto, {
        sucursalId: e.sucursalId,
        despuesDe: e.despuesDeEstadia,
      });
      if (!r.ok && r.error === "SIN_PERMISO") {
        return ok({ estadias: [], siguiente: null, sinPermiso: true });
      }
      return !r.ok && SIN_ESTADIAS.has(r.error) ? vacio : r;
    },
    (s) => ({
      ...ventas,
      estadias: s.estadias,
      siguienteDeEstadias: s.siguiente,
      ...(s.sinPermiso === true ? { estadiasSinPermiso: true as const } : {}),
    }),
  );
}

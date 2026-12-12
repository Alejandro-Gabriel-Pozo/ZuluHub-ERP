import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { CasosDeUsoDeSalon, ConsultasDeSalon } from "../modulos/salon/publico";
import { err } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { leerElPedidoDeGuardarElPlano } from "./entradas-del-plano";
import { traducirErrorDeSalon } from "./errores-de-salon";

/**
 * La pantalla «Armar el salón» (etapa 2 del plano vivo; maqueta aprobada «Armar el salón», 11 y 12/12/2026): leer el plano de la sucursal (las mesas con su lugar, su versión y si tienen una cuenta abierta, y las
 * figuras activas) y guardarlo. Vive acá, y no en `apps/web`, para probarse con la base real sin levantar Next (igual que `mesas-web.ts`).
 *
 * Reglas que cumple (cada una con su prueba en `test/integracion/plano-web.test.ts`):
 *  - **El permiso es del caso de uso y de la consulta.** Ver exige `mesas.ver`; guardar, `mesas.editar` (el de armar las mesas: gerente y administrador). Acá no se decide ningún permiso.
 *  - **La sucursal la pone el servidor** (`sucursalId` llega ya resuelta por `apps/web/servidor/salon.ts`, nunca del pedido): vacía cierra con el genérico; nunca se asume «todas».
 *  - **Repetir no duplica y dos editores no se pisan.** Cada figura y cada mesa nueva lleva el id que mandó la pantalla; cada cambio de lo ya guardado lleva la versión que se vio.
 *  - **Nada de más sale.** Lista blanca campo por campo; `conCuenta` dice si la mesa está ocupada, sin el detalle de la cuenta ni del mozo.
 *  - **Todo resultado sale por el camino común** (`aRespuesta`, ADR-016, con `traducirErrorDeSalon`: los rechazos del plano salen como el genérico «Esta acción no está permitida»).
 */

export type DependenciasDePlanoWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeSalon, "guardarElPlano">;
  consultas: () => Pick<ConsultasDeSalon, "figurasDelPlano" | "listarMesas" | "mapaDeMesas">;
  respuesta: DependenciasDeRespuesta;
}>;

export type FiguraParaElPlano = Readonly<{
  id: string;
  tipo: string;
  columna: number;
  fila: number;
  ancho: number;
  alto: number;
  version: number;
}>;

export type MesaParaElPlano = Readonly<{
  id: string;
  numero: number;
  forma: string;
  tamano: string;
  columna: number;
  fila: number;
  version: number;
  /** El estado de la mesa en la operación (`LIBRE`, `EN_PEDIDO`, `OCUPADA`, `UNIDA`). */
  estado: string;
  /** Tiene una cuenta abierta, unida o dividida: no se puede mover, renumerar ni quitar. */
  conCuenta: boolean;
}>;

export type PlanoParaLaPantalla = Readonly<{
  mesas: readonly MesaParaElPlano[];
  figuras: readonly FiguraParaElPlano[];
}>;

export type PlanoGuardado = Readonly<{
  figuras: readonly Readonly<{ figuraId: string; version: number; yaExistia: boolean }>[];
  mesas: readonly Readonly<{ mesaId: string; version: number; yaExistia: boolean }>[];
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

const conError = (error: unknown, d: DependenciasDePlanoWeb): Respuesta<never> => ({
  ok: false,
  error: errorAPublico(traducirErrorDeSalon(error), d.respuesta),
});

/** El plano de la sucursal de trabajo: las mesas activas y las figuras activas. Es una LECTURA. Sin sucursal, el genérico. */
export async function verElPlano(
  d: DependenciasDePlanoWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<PlanoParaLaPantalla>> {
  if (sucursalId === "") return { ok: false, error: GENERICO };
  try {
    const mesas = await d
      .consultas()
      .listarMesas(contexto, { sucursalId, incluirInactivas: false });
    if (!mesas.ok) return conError(mesas.error, d);
    const mapa = await d.consultas().mapaDeMesas(contexto, { sucursalId, filtro: "TODAS" });
    if (!mapa.ok) return conError(mapa.error, d);
    const figuras = await d.consultas().figurasDelPlano(contexto, { sucursalId });
    if (!figuras.ok) return conError(figuras.error, d);
    const estados = new Map(mapa.valor.map((m) => [m.mesaId, m.estado] as const));
    return {
      ok: true,
      dato: {
        mesas: mesas.valor.map((m) => ({
          id: m.id,
          numero: m.numero,
          forma: m.forma,
          tamano: m.tamano,
          columna: m.columna,
          fila: m.fila,
          version: m.version,
          estado: estados.get(m.id) ?? "LIBRE",
          conCuenta: (estados.get(m.id) ?? "LIBRE") !== "LIBRE",
        })),
        figuras: figuras.valor.map((f) => ({
          id: f.id,
          tipo: f.tipo,
          columna: f.columna,
          fila: f.fila,
          ancho: f.ancho,
          alto: f.alto,
          version: f.version,
        })),
      },
    };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

/** Guarda el plano: todo lo que cambió, o nada. Sin sucursal, o con un pedido mal formado, el genérico. */
export async function guardarElPlano(
  d: DependenciasDePlanoWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<PlanoGuardado>> {
  if (sucursalId === "") return { ok: false, error: GENERICO };
  const pedido = leerElPedidoDeGuardarElPlano(crudo);
  if (!pedido.ok) return { ok: false, error: GENERICO };
  try {
    const guardado = await d
      .casosDeUso()
      .guardarElPlano(contexto, { sucursalId, cambios: pedido.valor.cambios });
    return aRespuesta(
      guardado.ok ? guardado : err(traducirErrorDeSalon(guardado.error)),
      d.respuesta,
      (salida) => ({ figuras: salida.figuras, mesas: salida.mesas }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

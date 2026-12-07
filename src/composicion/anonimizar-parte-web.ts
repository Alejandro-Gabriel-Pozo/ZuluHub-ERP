import { errorDeCodigo, type ErrorPublico } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  MOTIVOS_DE_IMPEDIMENTO,
  type ImpedimentoDeAnonimizacion,
  type MotivoDeImpedimento,
} from "../modulos/clientes/publico";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeAnonimizarParte } from "./entradas-de-directorio";
import { accionDeClientes } from "./errores-de-clientes";
import type { Web } from "./web";

/**
 * «Anonimizar» a una persona desde la ficha del directorio (DEC-CLI-001, 06/12/2026): la puerta de la web al caso de uso `anonimizarParte`. Finas a propósito (ADR-015): la empresa y la
 * persona salen del contexto del servidor, el permiso (solo el gerente) y todo lo demás lo decide el caso de uso dentro de su transacción, y esta capa solo traduce el resultado a lo que la
 * pantalla muestra:
 *  - `HECHA`: anonimizada (repetir el pedido también es `HECHA`: el caso de uso no escribe de nuevo).
 *  - `IMPEDIDA`: los MOTIVOS por los que no se puede (sin repetir y sin datos de la persona ni de la operación); no cambió nada.
 *  - `ERROR`: cualquier otra cosa, ya traducida a un código público (sin permiso, persona ajena, pedido mal formado: el genérico).
 * Falla cerrado: sin TODAS las fuentes de impedimento exigidas registradas (`ANONIMIZACION_DISPONIBLE`), no se anonimiza aunque llegue el pedido (condición del dueño: nunca el botón primero).
 */

export type DependenciasDeAnonimizarWeb = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeClientes"]>, "anonimizarParte">;
  respuesta: DependenciasDeRespuesta;
  /** Si todas las fuentes de impedimento exigidas están registradas (`ANONIMIZACION_DISPONIBLE` de la composición). */
  anonimizacionDisponible: boolean;
}>;

export type ResultadoDeAnonimizarLaParte =
  | Readonly<{ estado: "HECHA" }>
  | Readonly<{ estado: "IMPEDIDA"; motivos: readonly MotivoDeImpedimento[] }>
  | Readonly<{ estado: "ERROR"; error: ErrorPublico }>;

type Salida =
  | Readonly<{ tipo: "HECHA" }>
  | Readonly<{ tipo: "IMPEDIDA"; motivos: readonly MotivoDeImpedimento[] }>;

/** Los motivos de los impedimentos, en el orden de la lista cerrada y sin repetir (una orden pedida y otra en borrador son UN solo «operaciones pendientes»). */
function motivosDe(
  impedimentos: readonly ImpedimentoDeAnonimizacion[],
): readonly MotivoDeImpedimento[] {
  return MOTIVOS_DE_IMPEDIMENTO.filter((motivo) => impedimentos.some((i) => i.motivo === motivo));
}

const esImpedida = (
  error: unknown,
): error is Readonly<{
  error: "ANONIMIZACION_IMPEDIDA";
  impedimentos: readonly ImpedimentoDeAnonimizacion[];
}> =>
  typeof error === "object" &&
  error !== null &&
  (error as { error?: unknown }).error === "ANONIMIZACION_IMPEDIDA";

export async function anonimizarLaParte(
  d: DependenciasDeAnonimizarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<ResultadoDeAnonimizarLaParte> {
  if (!d.anonimizacionDisponible) {
    return { estado: "ERROR", error: errorDeCodigo("CLIENTES_ACCION_NO_PERMITIDA") };
  }
  const respuesta = await accionDeClientes(
    d.respuesta,
    crudo,
    entradaDeAnonimizarParte,
    async (entrada) => {
      const hecho = await d.casosDeUso().anonimizarParte(contexto, entrada);
      if (hecho.ok) return ok<Salida>({ tipo: "HECHA" });
      if (esImpedida(hecho.error)) {
        return ok<Salida>({ tipo: "IMPEDIDA", motivos: motivosDe(hecho.error.impedimentos) });
      }
      return hecho;
    },
    (salida) => salida,
  );
  if (!respuesta.ok) return { estado: "ERROR", error: respuesta.error };
  return respuesta.dato.tipo === "HECHA"
    ? { estado: "HECHA" }
    : { estado: "IMPEDIDA", motivos: respuesta.dato.motivos };
}

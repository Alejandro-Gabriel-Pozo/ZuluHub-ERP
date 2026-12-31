import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type {
  crearConfiguracionDeLaEmpresa,
  InterruptorParaConfigurar,
} from "../modulos/empresas/publico";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  errorAPublico,
  type DependenciasDeRespuesta,
} from "./a-respuesta";

/**
 * La pantalla «Configuración»: las funciones que la persona puede encender o apagar (DEC-RES-156). El permiso de cada una y el tope del plan los decide el caso de uso; acá se valida la forma de lo que llega
 * del navegador. «Cambió desde que la leíste» sale con su texto; lo demás, con el genérico.
 */
export type DependenciasDeConfiguracionWeb = Readonly<{
  configuracion: () => Pick<
    ReturnType<typeof crearConfiguracionDeLaEmpresa>,
    "cambiarInterruptor" | "interruptoresDeLaEmpresa"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

const generico = (): Respuesta<never> => ({
  ok: false,
  error: errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA"),
});

const traducir = (error: unknown): unknown => {
  if (error === "VERSION_DESACTUALIZADA") return errorDeCodigo("FISCAL_VERSION_DESACTUALIZADA");
  const sinPlan = typeof error === "object" && error !== null && "perilla" in error;
  return sinPlan || error === "INTERRUPTOR_DESCONOCIDO"
    ? errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA")
    : error;
};

export async function verLaConfiguracion(
  d: DependenciasDeConfiguracionWeb,
  contexto: ContextoOperativo,
): Promise<Respuesta<readonly InterruptorParaConfigurar[]>> {
  try {
    const leido = await d.configuracion().interruptoresDeLaEmpresa(contexto);
    if (!leido.ok) return { ok: false, error: errorAPublico(leido.error, d.respuesta) };
    // Quien no puede configurar ninguna no entra a la pantalla.
    return leido.valor.length === 0
      ? { ok: false, error: errorDeCodigo("SIN_PERMISO") }
      : { ok: true, dato: leido.valor };
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

const esPedido = (
  p: unknown,
): p is Readonly<{ clave: string; encendido: boolean; numeroVisto: number }> => {
  if (typeof p !== "object" || p === null) return false;
  const { clave, encendido, numeroVisto } = p as Record<string, unknown>;
  return (
    typeof clave === "string" &&
    typeof encendido === "boolean" &&
    typeof numeroVisto === "number" &&
    Number.isSafeInteger(numeroVisto) &&
    numeroVisto >= 0
  );
};

export async function cambiarUnaFuncion(
  d: DependenciasDeConfiguracionWeb,
  contexto: ContextoOperativo,
  pedido: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  if (!esPedido(pedido)) return generico();
  try {
    const hecho = await d.configuracion().cambiarInterruptor(contexto, {
      clave: pedido.clave,
      encendido: pedido.encendido,
      numeroVisto: pedido.numeroVisto,
    });
    return aRespuesta(
      hecho.ok ? hecho : errDelRechazo(d.respuesta, "empresas", hecho.error, traducir),
      d.respuesta,
      ({ yaEstaba }) => ({ yaEstaba }),
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

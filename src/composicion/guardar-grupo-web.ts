import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { ErrorDeGuardarGrupoDeOpciones } from "../modulos/catalogo/publico";
import { errorAPublico, type DependenciasDeRespuesta } from "./a-respuesta";
import { armarLaEntradaDeAlta, armarLaEntradaDeGuardar } from "./entrada-de-guardar-grupo";
import type { PedidoDeGrupo } from "./entradas-de-opciones";
import { traducirErrorDeCatalogo } from "./errores-de-catalogo";
import type { Web } from "./web";

/**
 * El guardado de un grupo común (alta o edición; la variante no) en la solapa «Opciones» (DEC-CAT-024): lee lo que hace falta, arma la entrada de la acción atómica y traduce el error a lo que ve la pantalla.
 * Todo el permiso y la transacción son de la acción del módulo; acá no se decide nada de eso.
 */

export type DependenciasDelGuardado = Readonly<{
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeCatalogo"]>, "guardarGrupoDeOpciones">;
  consultas: () => Pick<ReturnType<Web["consultasDeCatalogo"]>, "opcionesParaLaPantalla">;
  respuesta: DependenciasDeRespuesta;
}>;

const GENERICO = errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA");

/** El error de la acción atómica de «Guardar» tal como sale a la pantalla: la descripción inválida bajo su campo, que otra persona cambió las opciones o la ficha, y el resto del catálogo como siempre. */
function errorDeGuardarUnGrupo(
  error: ErrorDeGuardarGrupoDeOpciones,
  respuesta: DependenciasDeRespuesta,
): ReturnType<typeof errorAPublico> {
  if (error.codigo === "DESCRIPCION_DE_OPCION_INVALIDA") {
    return errorAPublico(
      {
        codigo: "CATALOGO_DESCRIPCION_LARGA",
        ...(error.opcion === undefined ? {} : { campo: `descripcion_${error.opcion}` }),
      },
      respuesta,
    );
  }
  if (error.codigo === "OPCIONES_DESACTUALIZADAS" || error.codigo === "VERSION_DESACTUALIZADA")
    return errorAPublico({ codigo: "CATALOGO_OPCIONES_DESACTUALIZADAS" }, respuesta);
  return errorAPublico(traducirErrorDeCatalogo(error.codigo), respuesta);
}

/** Guarda un grupo (el alta de uno nuevo o la edición de uno que existe; no la variante) con la acción atómica: arma la entrada (ids estables de las filas nuevas) y escribe todo o nada. */
export async function guardarConLaAccionAtomica(
  d: DependenciasDelGuardado,
  contexto: ContextoOperativo,
  pedido: PedidoDeGrupo,
): Promise<Respuesta<Readonly<{ productoId: string }>>> {
  let entrada;
  if (pedido.grupoId === null) {
    entrada = armarLaEntradaDeAlta(pedido);
    if (entrada === "NO_ES_UN_ALTA") return { ok: false, error: GENERICO };
  } else {
    const leida = await d
      .consultas()
      .opcionesParaLaPantalla(contexto, { productoId: pedido.productoId });
    if (!leida.ok)
      return { ok: false, error: errorAPublico(traducirErrorDeCatalogo(leida.error), d.respuesta) };
    entrada = armarLaEntradaDeGuardar(
      leida.valor.grupos.find((g) => g.id === pedido.grupoId),
      pedido,
    );
    if (entrada === "GRUPO_NO_EDITABLE") return { ok: false, error: GENERICO };
  }
  const guardado = await d.casosDeUso().guardarGrupoDeOpciones(contexto, entrada);
  if (!guardado.ok) return { ok: false, error: errorDeGuardarUnGrupo(guardado.error, d.respuesta) };
  return { ok: true, dato: { productoId: pedido.productoId } };
}

import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { MiembroDeLista } from "../modulos/identidad/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeEditarNombreDeUsuario, entradaDeFichaDeUsuario } from "./entradas-de-usuarios";
import { accionDeUsuarios } from "./errores-de-usuarios";
import type { Web } from "./web";

/**
 * El «Nombre para mostrar» en la ficha de una persona (DEC-IDE-017): lo que dibuja el campo y el guardado. La empresa y quien actúa salen de la sesión; del navegador viajan el texto escrito, y
 * (ligados por el servidor) el id de la persona y la versión que vio. El permiso (`usuarios.editar_nombre`), el alcance y la forma los impone el caso de uso: acá no se decide nada.
 */
export type DependenciasDeNombreDeUsuarioWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "listarMiembros">;
  casosDeUso: () => Pick<ReturnType<Web["casosDeUsoDeIdentidad"]>, "editarNombreParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

export type NombreDeUsuarioParaLaPantalla = Readonly<{ nombre: string; version: number }>;

/** Lo que dibuja el campo de la ficha (`usuarios.ver`). `null` si la persona no está activa (no hay campo). `crudo`: `{ personaId }`, el de la dirección. */
export function editorDeNombreDeUsuario(
  d: DependenciasDeNombreDeUsuarioWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<NombreDeUsuarioParaLaPantalla | null>> {
  return accionDeUsuarios(
    d.respuesta,
    crudo,
    entradaDeFichaDeUsuario,
    async (entrada): Promise<Resultado<MiembroDeLista, unknown>> => {
      const miembros = await d.consultas().listarMiembros(contexto);
      if (!miembros.ok) return miembros;
      const miembro = miembros.valor.find((m) => m.personaId === entrada.personaId);
      return miembro === undefined ? err("MEMBRESIA_NO_ENCONTRADA") : ok(miembro);
    },
    (m) => (m.activo ? { nombre: m.nombreParaMostrar ?? "", version: m.version } : null),
  );
}

/** Guarda el nombre (vacío lo borra). `crudo`: `{ personaId, nombre, version }`. */
export function editarNombreDeUsuario(
  d: DependenciasDeNombreDeUsuarioWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ cambiado: boolean }>>> {
  return accionDeUsuarios(
    d.respuesta,
    crudo,
    entradaDeEditarNombreDeUsuario,
    (entrada) => d.casosDeUso().editarNombreParaMostrar(contexto, entrada),
    (salida) => ({ cambiado: salida.cambiado }),
  );
}

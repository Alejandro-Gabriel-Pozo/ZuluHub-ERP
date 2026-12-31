import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { TipoParaRevisar } from "../modulos/revision/publico";
import { personaId } from "../primitivas/identificadores/marca";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { personasDe, type DependenciasDeAnulacionesWeb } from "./anulaciones-web";
import { entradaDeParaRevisar } from "./entradas-de-para-revisar";
import { accionDeCobrar } from "./errores-de-cobrar";
import type { Web } from "./web";

/**
 * «Para revisar» para la pantalla. Solo lee. El permiso (`para_revisar.ver`) y el alcance de la sucursal los decide la consulta. Todo sale campo
 * por campo (lista de permitidos), los instantes en ISO UTC y, en lugar del id de la persona, su nombre para mostrar (o `null` si identidad no
 * deja ver las personas).
 */
export type DependenciasDeParaRevisarWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeRevision"]>, "paraRevisar">;
  consultasDeIdentidad: DependenciasDeAnulacionesWeb["consultasDeIdentidad"];
  respuesta: DependenciasDeRespuesta;
}>;

export type ParaRevisarEnLaPantalla = Readonly<{
  filas: readonly Readonly<{
    id: string;
    tipo: TipoParaRevisar;
    persona: string | null;
    cuando: string;
    detalle: string | null;
    ticket: number | null;
  }>[];
  siguiente: string | null;
}>;

export function paraRevisarParaLaPantalla(
  d: DependenciasDeParaRevisarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ParaRevisarEnLaPantalla>> {
  return accionDeCobrar(
    d.respuesta,
    crudo,
    entradaDeParaRevisar,
    async (entrada) => {
      const pagina = await d.consultas().paraRevisar(contexto, entrada);
      if (!pagina.ok) return pagina;
      const personas = await personasDe(d, contexto, [
        ...new Set(pagina.valor.filas.flatMap((f) => f.actorPersonaId ?? [])),
      ]);
      if (!personas.ok) return personas;
      return ok({
        pagina: pagina.valor,
        personaDe: (id: string | null) =>
          id === null ? null : (personas.valor.get(personaId(id)) ?? null),
      });
    },
    ({ pagina, personaDe }) => ({
      filas: pagina.filas.map((f) => ({
        id: f.id,
        tipo: f.tipo,
        persona: personaDe(f.actorPersonaId),
        cuando: f.cuando.toISOString(),
        detalle: f.detalle,
        ticket: f.ticket,
      })),
      siguiente: pagina.siguiente,
    }),
  );
}

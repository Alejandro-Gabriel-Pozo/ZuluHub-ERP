import { errorDeCodigo, type Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import type { TipoParaRevisar } from "../modulos/revision/publico";
import { personaId } from "../primitivas/identificadores/marca";
import { ok } from "../primitivas/resultado/resultado";
import {
  aRespuesta,
  aRespuestaDeExcepcion,
  errDelRechazo,
  type DependenciasDeRespuesta,
} from "./a-respuesta";
import { personasDe, type DependenciasDeAnulacionesWeb } from "./anulaciones-web";
import { entradaDeMarcarRevisada, entradaDeParaRevisar } from "./entradas-de-para-revisar";
import { accionDeCobrar, traducirErrorDeCobrar } from "./errores-de-cobrar";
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
    importe: Readonly<{ moneda: "ARS"; monto: string }> | null;
    comprobante: Readonly<{ tipo: string; puntoDeVenta: number; numero: number }> | null;
    numeroDeRevision: number;
    /** Quién la marcó, si está revisada (`revisada` lo dice aunque no se pueda nombrar). */
    revisada: boolean;
    revisadaPor: string | null;
    /** La hizo quien mira: no la puede marcar ni desmarcar (8b). */
    propia: boolean;
  }>[];
  siguiente: string | null;
  pendientes: Readonly<{ deOtros: number; propias: number; hayMas: boolean }>;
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
        ...new Set(
          pagina.valor.filas.flatMap((f) =>
            [f.actorPersonaId, f.revisadaPor].filter((p) => p !== null),
          ),
        ),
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
        importe: f.importe === null ? null : { moneda: "ARS" as const, monto: f.importe },
        comprobante: f.comprobante,
        numeroDeRevision: f.numeroDeRevision,
        revisada: f.revisadaPor !== null,
        revisadaPor: personaDe(f.revisadaPor),
        propia: f.actorPersonaId !== null && f.actorPersonaId === contexto.personaId,
      })),
      siguiente: pagina.siguiente,
      pendientes: {
        deOtros: pagina.pendientes.deOtros,
        propias: pagina.pendientes.propias,
        hayMas: pagina.pendientes.hayMas,
      },
    }),
  );
}

export type DependenciasDeMarcarWeb = Readonly<{
  casos: () => Pick<ReturnType<Web["casosDeUsoDeRevision"]>, "marcarRevisada">;
  respuesta: DependenciasDeRespuesta;
}>;

/** Lo que la persona puede entender de un rechazo: que otro la cambió mientras la miraba. Lo demás, como cualquier acción. */
const traducirErrorDeMarcar = (error: unknown): unknown => {
  if (error === "LA_MARCA_CAMBIO") return { codigo: "FISCAL_VERSION_DESACTUALIZADA" };
  if (error === "SIN_MAS_CAMBIOS") return { codigo: "VENTAS_REVISION_SIN_MAS_CAMBIOS" };
  return traducirErrorDeCobrar(error);
};

export async function marcarRevisadaDesdeLaPantalla(
  d: DependenciasDeMarcarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<null>> {
  const entrada = entradaDeMarcarRevisada(crudo);
  if (!entrada.ok) return { ok: false, error: errorDeCodigo("CAJA_ACCION_NO_PERMITIDA") };
  try {
    const resultado = await d.casos().marcarRevisada(contexto, entrada.valor);
    return aRespuesta(
      resultado.ok
        ? resultado
        : errDelRechazo(d.respuesta, "revision", resultado.error, traducirErrorDeMarcar),
      d.respuesta,
      () => null,
    );
  } catch (excepcion) {
    return aRespuestaDeExcepcion(excepcion, d.respuesta);
  }
}

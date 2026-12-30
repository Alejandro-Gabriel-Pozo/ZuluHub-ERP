import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { personaId } from "../primitivas/identificadores/marca";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { personasDe, type DependenciasDeAnulacionesWeb } from "./anulaciones-web";
import { entradaDeInformeDeAnulaciones } from "./entradas-de-anulaciones";
import { accionDeCobrar } from "./errores-de-cobrar";
import type { Web } from "./web";

/**
 * El reporte de cortesías de ventas para la pantalla. Solo lee. El permiso (`informe_de_cortesias.ver`), el alcance, el período y el tope los decide la consulta. Los ids de persona NO salen: en su lugar va el nombre con el correo, igual que en
 * «Anulaciones» (DEC-IDE-017). La entrada (sucursal y dos fechas) es la misma que la de ese informe.
 */
export type DependenciasDeCortesiasDeVentasWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "informeDeCortesias">;
  consultasDeIdentidad: DependenciasDeAnulacionesWeb["consultasDeIdentidad"];
  respuesta: DependenciasDeRespuesta;
}>;

export type CortesiasDeVentasParaLaPantalla = Readonly<{
  porPersona: readonly Readonly<{ dia: string; persona: string | null; cortesias: number }>[];
  detalle: readonly Readonly<{
    cuando: string;
    persona: string | null;
    producto: string;
    cantidad: string;
    ticket: number;
  }>[];
}>;

export function cortesiasDeVentasParaLaPantalla(
  d: DependenciasDeCortesiasDeVentasWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CortesiasDeVentasParaLaPantalla>> {
  return accionDeCobrar(
    d.respuesta,
    crudo,
    entradaDeInformeDeAnulaciones,
    async (entrada) => {
      const informe = await d.consultas().informeDeCortesias(contexto, entrada);
      if (!informe.ok) return informe;
      const personas = await personasDe(d, contexto, [
        ...new Set(informe.valor.porPersona.map((p) => p.quien)),
      ]);
      if (!personas.ok) return personas;
      return ok({
        informe: informe.valor,
        personaDe: (id: string) => personas.valor.get(personaId(id)) ?? null,
      });
    },
    ({ informe, personaDe }) => ({
      porPersona: informe.porPersona.map((p) => ({
        dia: p.dia,
        persona: personaDe(p.quien),
        cortesias: p.cortesias,
      })),
      detalle: informe.detalle.map((c) => ({
        cuando: c.cuando.toISOString(),
        persona: personaDe(c.quien),
        producto: c.producto,
        cantidad: c.cantidad,
        ticket: c.ticket,
      })),
    }),
  );
}

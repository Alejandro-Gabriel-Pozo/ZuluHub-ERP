import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { MAXIMO_DE_PERSONAS_POR_CONSULTA } from "../modulos/identidad/publico";
import { personaId } from "../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../primitivas/tiempo/fecha-civil";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { entradaDeInformeDeAnulaciones } from "./entradas-de-anulaciones";
import { accionDeCobrar } from "./errores-de-cobrar";
import type { Web } from "./web";

/**
 * El informe de anulaciones para la pantalla (DEC-IDE-015). Solo lee. El permiso (`informe_de_anulaciones.ver`), el alcance de la sucursal pedida, el tope del período y el de filas los decide la consulta; todo rechazo de negocio sale
 * como el genérico. Todo sale campo por campo (lista de permitidos), los importes como texto decimal con moneda (ADR-006) y los instantes en ISO UTC (la pantalla los muestra en hora de Argentina). Los ids de persona NO salen: en su
 * lugar va el correo (`personasParaMostrar`); si identidad no deja ver las personas, va `null` y no se inventa un nombre.
 */

export type DependenciasDeAnulacionesWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "informeDeAnulaciones">;
  consultasDeIdentidad: () => Pick<ReturnType<Web["consultasDeIdentidad"]>, "personasParaMostrar">;
  respuesta: DependenciasDeRespuesta;
}>;

type Importe = Readonly<{ moneda: "ARS"; monto: string }>;
const pesos = (monto: string): Importe => ({ moneda: "ARS", monto });

export type AnulacionesParaLaPantalla = Readonly<{
  detalle: readonly Readonly<{
    tipo: "PRODUCTO" | "CUENTA" | "TICKET";
    persona: string | null;
    cuando: string;
    producto: string | null;
    cantidad: string | null;
    importe: Importe;
    motivo: string;
    mesa: number | null;
    ticket: number | null;
    enviada: boolean | null;
    quePaso: "VOLVIO_O_NO_SE_PREPARO" | "SE_PERDIO" | "SIN_DATO" | null;
  }>[];
  porPersona: readonly Readonly<{
    tipo: "PRODUCTO" | "CUENTA" | "TICKET";
    persona: string | null;
    anulaciones: number;
    importe: Importe;
  }>[];
  porProducto: readonly Readonly<{
    tipo: "PRODUCTO" | "CUENTA" | "TICKET";
    producto: string;
    cantidad: string;
    importe: Importe;
  }>[];
}>;

/** Cuántos días se muestran sin pedir otra cosa, contando hoy. */
const DIAS_POR_DEFECTO = 30;

/** El período aplicado: lo que vino en la dirección y, por lo que falte, los últimos 30 días según la fecha de Argentina. No valida nada: eso es de la consulta. */
export function periodoDeAnulaciones(
  contexto: ContextoOperativo,
  pedido: Readonly<{ desde?: string | undefined; hasta?: string | undefined }>,
): Readonly<{ desde: string; hasta: string }> {
  const hoy = hoyEnArgentina(contexto.ahora);
  const inicio = hoy.ok ? sumarDiasCiviles(hoy.valor, 1 - DIAS_POR_DEFECTO) : null;
  return {
    desde: pedido.desde || (inicio?.ok ? inicio.valor : ""),
    hasta: pedido.hasta || (hoy.ok ? hoy.valor : ""),
  };
}

const MOTIVOS_DE_RECHAZO: ReadonlySet<string> = new Set([
  "MODULO_EN_DESARROLLO",
  "MODULO_NO_ACTIVO",
  "MODULO_EN_SOLO_LECTURA",
  "SIN_CAPACIDAD",
  "SIN_PERMISO",
]);

async function correosDe(
  d: DependenciasDeAnulacionesWeb,
  contexto: ContextoOperativo,
  ids: readonly string[],
): Promise<Resultado<ReadonlyMap<string, string>, unknown>> {
  const correos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += MAXIMO_DE_PERSONAS_POR_CONSULTA) {
    const r = await d
      .consultasDeIdentidad()
      .personasParaMostrar(contexto, { ids: ids.slice(i, i + MAXIMO_DE_PERSONAS_POR_CONSULTA) });
    if (!r.ok) {
      // Sin permiso para ver personas, sale sin correo; cualquier otro fallo (base, entrada) no se esconde.
      if (typeof r.error === "string" && MOTIVOS_DE_RECHAZO.has(r.error)) return ok(new Map());
      return err(r.error);
    }
    for (const [id, correo] of r.valor) correos.set(id, correo);
  }
  return ok(correos);
}

/** El informe de una sucursal en un período (`sucursalId`, `desde`, `hasta`). */
export function anulacionesParaLaPantalla(
  d: DependenciasDeAnulacionesWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<AnulacionesParaLaPantalla>> {
  return accionDeCobrar(
    d.respuesta,
    crudo,
    entradaDeInformeDeAnulaciones,
    async (entrada) => {
      const informe = await d.consultas().informeDeAnulaciones(contexto, entrada);
      if (!informe.ok) return informe;
      // En «Por persona» están todas las personas del detalle (una vez por tipo de anulación).
      const correos = await correosDe(d, contexto, [
        ...new Set(informe.valor.porPersona.map((p) => p.quien)),
      ]);
      if (!correos.ok) return correos;
      return ok({
        informe: informe.valor,
        correoDe: (id: string) => correos.valor.get(personaId(id)) ?? null,
      });
    },
    ({ informe, correoDe }) => ({
      detalle: informe.detalle.map((a) => ({
        tipo: a.tipo,
        persona: correoDe(a.quien),
        cuando: a.cuando.toISOString(),
        producto: a.producto,
        cantidad: a.cantidad,
        importe: pesos(a.importe),
        motivo: a.motivo,
        mesa: a.mesa,
        ticket: a.ticket,
        enviada: a.enviada,
        quePaso: a.quePaso,
      })),
      porPersona: informe.porPersona.map((p) => ({
        tipo: p.tipo,
        persona: correoDe(p.quien),
        anulaciones: p.anulaciones,
        importe: pesos(p.importe),
      })),
      porProducto: informe.porProducto.map((p) => ({
        tipo: p.tipo,
        producto: p.producto,
        cantidad: p.cantidad,
        importe: pesos(p.importe),
      })),
    }),
  );
}

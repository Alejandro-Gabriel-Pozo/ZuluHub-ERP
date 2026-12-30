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
 * lugar va el nombre para mostrar con el correo, o el correo solo si no tiene nombre (DEC-IDE-017); si identidad no deja ver las personas, va `null` y no se inventa un nombre.
 */

export type DependenciasDeAnulacionesWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeVentas"]>, "informeDeAnulaciones">;
  consultasDeIdentidad: () => Pick<
    ReturnType<Web["consultasDeIdentidad"]>,
    "personasParaMostrar" | "nombresDePersonas"
  >;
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
    cuentaMostrada: boolean;
    aCuentaCorriente: boolean;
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

/** Cómo se nombra a cada persona: «Nombre (correo)», o el correo solo. */
export async function personasDe(
  d: Pick<DependenciasDeAnulacionesWeb, "consultasDeIdentidad">,
  contexto: ContextoOperativo,
  ids: readonly string[],
): Promise<Resultado<ReadonlyMap<string, string>, unknown>> {
  const personas = new Map<string, string>();
  const identidad = d.consultasDeIdentidad();
  for (let i = 0; i < ids.length; i += MAXIMO_DE_PERSONAS_POR_CONSULTA) {
    const pedido = { ids: ids.slice(i, i + MAXIMO_DE_PERSONAS_POR_CONSULTA) };
    const correos = await identidad.personasParaMostrar(contexto, pedido);
    const nombres = correos.ok ? await identidad.nombresDePersonas(contexto, pedido) : correos;
    if (!correos.ok || !nombres.ok) {
      const error = !correos.ok ? correos.error : nombres.ok ? null : nombres.error;
      // Sin permiso para ver personas, sale sin ellas; cualquier otro fallo (base, entrada) no se esconde.
      if (typeof error === "string" && MOTIVOS_DE_RECHAZO.has(error)) return ok(new Map());
      return err(error);
    }
    for (const [id, correo] of correos.valor) {
      const nombre = nombres.valor.get(id);
      personas.set(id, nombre === undefined ? correo : `${nombre} (${correo})`);
    }
  }
  return ok(personas);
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
      detalle: informe.detalle.map((a) => ({
        tipo: a.tipo,
        persona: personaDe(a.quien),
        cuando: a.cuando.toISOString(),
        producto: a.producto,
        cantidad: a.cantidad,
        importe: pesos(a.importe),
        motivo: a.motivo,
        mesa: a.mesa,
        ticket: a.ticket,
        enviada: a.enviada,
        quePaso: a.quePaso,
        cuentaMostrada: a.cuentaMostrada,
        aCuentaCorriente: a.aCuentaCorriente,
      })),
      porPersona: informe.porPersona.map((p) => ({
        tipo: p.tipo,
        persona: personaDe(p.quien),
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

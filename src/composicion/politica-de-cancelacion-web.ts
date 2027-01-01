import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  DESTINOS_DE_LO_NO_DEVUELTO,
  LARGO_MAXIMO_DEL_TEXTO_DE_CANCELACION,
  MAXIMO_DE_HORAS_DE_UN_TRAMO,
  MAXIMO_DE_TRAMOS,
  POLITICA_DE_CANCELACION_DE_FABRICA,
  type armarCargarPoliticaDeCancelacion,
  type ConsultasDeReservas,
  type DestinoDeLoNoDevuelto,
} from "../modulos/reservas/publico";
import { err, ok, type Resultado } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { identificador, leer } from "./entradas-de-facturacion-lectura";
import { accionDeReservas, traducirErrorDeReservas } from "./errores-de-reservas";

/**
 * La pantalla «Política de cancelación» (0313): ver la vigente de la sucursal de trabajo y guardar una versión nueva. En la pantalla el aviso se escribe en DÍAS y el servidor lo guarda en horas
 * (SUPUESTO (DEC-RES-161)). La sucursal la pone el servidor (la del dispositivo); el permiso es del caso de uso y de la consulta. Sin ninguna cargada se muestra la de fábrica, que no se guarda.
 */
export type DependenciasDePoliticaDeCancelacionWeb = Readonly<{
  consultas: () => Pick<ConsultasDeReservas, "verPoliticaDeCancelacion">;
  casos: () => Readonly<{
    cargarPoliticaDeCancelacion: ReturnType<typeof armarCargarPoliticaDeCancelacion>;
  }>;
  respuesta: DependenciasDeRespuesta;
}>;

export const DIAS_MAXIMOS_DE_UN_TRAMO = Math.floor(MAXIMO_DE_HORAS_DE_UN_TRAMO / 24);

export type TramoEnDias = Readonly<{
  dias: number;
  porcentaje: number;
  destino: DestinoDeLoNoDevuelto;
}>;

export type PoliticaParaLaPantalla = Readonly<{
  /** La sucursal de la que es: la pantalla la devuelve al guardar, para no guardar en otra si se cambió en otra pestaña. */
  sucursalId: string;
  /** `null`: nadie cargó ninguna; lo que se muestra es la de fábrica. */
  politicaId: string | null;
  texto: string;
  tramos: readonly TramoEnDias[];
  /** Los topes del servidor, para que la pantalla no los escriba de nuevo. */
  diasMaximos: number;
  tramosMaximos: number;
  largoMaximoDelTexto: number;
}>;

const traducir = (error: unknown): unknown => {
  if (error === "VERSION_DESACTUALIZADA") return { codigo: "RESERVAS_POLITICA_CAMBIO" };
  if (error === "OTRA_SUCURSAL") return { codigo: "RESERVAS_POLITICA_OTRA_SUCURSAL" };
  return traducirErrorDeReservas(error);
};

const formaDeVer = z.strictObject({});
const formaDeGuardar = z.strictObject({
  /** El id de la versión nueva: uno por intento de la pantalla (idempotencia). */
  clave: identificador,
  anteriorId: identificador.nullable(),
  /** La sucursal que la pantalla mostraba. No elige dónde se guarda: tiene que coincidir con la activa. */
  sucursalId: identificador,
  texto: z.string(),
  tramos: z
    .array(
      z.strictObject({
        dias: z.number().int().min(0).max(DIAS_MAXIMOS_DE_UN_TRAMO),
        porcentaje: z.number().int().min(0).max(100),
        destino: z.enum(DESTINOS_DE_LO_NO_DEVUELTO),
      }),
    )
    .min(1)
    .max(MAXIMO_DE_TRAMOS),
});

export function verPolitica(
  d: DependenciasDePoliticaDeCancelacionWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<PoliticaParaLaPantalla>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    {},
    (c) => leer(formaDeVer, c),
    () => d.consultas().verPoliticaDeCancelacion(contexto, { sucursalId }),
    (p): PoliticaParaLaPantalla => ({
      sucursalId,
      politicaId: p.politicaId,
      texto: p.texto ?? "",
      diasMaximos: DIAS_MAXIMOS_DE_UN_TRAMO,
      tramosMaximos: MAXIMO_DE_TRAMOS,
      largoMaximoDelTexto: LARGO_MAXIMO_DEL_TEXTO_DE_CANCELACION,
      tramos: (p.politicaId === null ? POLITICA_DE_CANCELACION_DE_FABRICA : p.tramos).map((t) => ({
        dias: t.horasAntes / 24,
        porcentaje: t.porcentajeQueSeDevuelve,
        destino: t.destinoDeLoNoDevuelto,
      })),
    }),
    traducir,
  );
}

export function guardarPolitica(
  d: DependenciasDePoliticaDeCancelacionWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ politicaId: string }>>> {
  return accionDeReservas(
    d.respuesta,
    sucursalId,
    crudo,
    (c) => leer(formaDeGuardar, c),
    async (e): Promise<Resultado<Readonly<{ politicaId: string }>, unknown>> => {
      if (e.sucursalId.toLowerCase() !== sucursalId.toLowerCase()) return err("OTRA_SUCURSAL");
      const r = await d.casos().cargarPoliticaDeCancelacion(contexto, {
        id: e.clave,
        sucursalId,
        anteriorId: e.anteriorId,
        texto: e.texto,
        tramos: e.tramos.map((t) => ({
          horasAntes: t.dias * 24,
          porcentajeQueSeDevuelve: t.porcentaje,
          destinoDeLoNoDevuelto: t.destino,
        })),
      });
      return r.ok ? ok({ politicaId: r.valor.politicaId }) : r;
    },
    (s) => s,
    traducir,
  );
}

import type { Respuesta } from "../capacidades/experiencia/respuesta";
import { interpretarImporteTipeado } from "../capacidades/experiencia/importe-tipeado";
import type { ContextoOperativo } from "../contexto/contexto";
import {
  MAYOR_NUMERO_DE_TICKET,
  type CobroParaVincular,
} from "../modulos/venta_sin_emision/publico";
import { centavosDeUnImporte } from "../primitivas/comprobante-fiscal/desglose";
import { ok } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  entradaDeCobrosParaVincular,
  entradaDeDesvincularCobro,
  entradaDeVincularCobros,
} from "./entradas-de-cobros-de-venta-cargada";
import { accionDeVentaSinEmision } from "./errores-de-venta-sin-emision";
import type { Web } from "./web";

/**
 * El selector «Elegir cobros» (CVC-3): los cobros de caja que se pueden vincular a un comprobante cargado, vincularlos y desvincular uno. La empresa y quién actúa salen de la sesión; el permiso
 * (`ventas_cargadas.vincular_cobros` para vincular, `ventas_cargadas.corregir` para desvincular), la sucursal y el importe disponible los deciden el servidor y la base dentro de su transacción. Vincular y
 * desvincular son idempotentes por estado (`yaEstaba`): el doble clic y el reintento no duplican. Leer NO escribe.
 * Chequeo: `test/integracion/cobros-del-comprobante-web.test.ts`.
 */

export type DependenciasDeCobrosDelComprobanteWeb = Readonly<{
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeVentaSinEmision"]>,
    "vincularCobrosAlComprobante" | "desvincularCobroDelComprobante"
  >;
  consultas: () => Pick<ReturnType<Web["consultasDeVentaSinEmision"]>, "cobrosParaVincular">;
  respuesta: DependenciasDeRespuesta;
}>;

export type CobroParaLaPantalla = Readonly<{
  cobroId: string;
  tipo: "TICKET" | "INGRESO_DE_DINERO" | "OTRO";
  ticketNumero: number | null;
  caja: string;
  /** Instante en ISO UTC (la pantalla lo muestra en hora de Argentina). */
  registradoEn: string;
  medioTipo: string | null;
  medioNombre: string | null;
  importe: string;
  /** Cuánto se puede vincular hoy; `null` si ya está en un comprobante. */
  disponible: string | null;
  vinculadoA: Readonly<{ comprobanteId: string; puntoNumero: number; numero: number }> | null;
}>;

export type CobrosParaLaPantalla = Readonly<{
  cobros: readonly CobroParaLaPantalla[];
  siguiente: Readonly<{ registradoEn: string; id: string }> | null;
}>;

const aCobro = (c: CobroParaVincular): CobroParaLaPantalla => ({
  cobroId: c.cobroId,
  tipo: c.tipo,
  ticketNumero: c.ticketNumero,
  caja: c.caja,
  registradoEn: c.registradoEn.toISOString(),
  medioTipo: c.medioTipo,
  medioNombre: c.medioNombre,
  importe: c.importe,
  disponible: c.disponible,
  vinculadoA:
    c.vinculadoA === null
      ? null
      : {
          comprobanteId: c.vinculadoA.comprobanteId,
          puntoNumero: c.vinculadoA.puntoNumero,
          numero: c.vinculadoA.numero,
        },
});

/** Lo escrito en «Buscar por número o importe»: solo dígitos es las dos cosas; con coma o puntos, un importe como se escribe en Argentina. `null`: no se entiende, no coincide nada. */
export function busquedaEscrita(
  escrito: string,
): Readonly<{ ticketNumero?: number; importe?: string }> | undefined | null {
  const texto = escrito.trim().replace(/^\$\s*/, "");
  if (texto === "") return undefined;
  if (!/^[\d.,]+$/.test(texto)) return null;
  const numero = /^\d+$/.test(texto) ? Number(texto) : null;
  const { canonico } = interpretarImporteTipeado(texto);
  const importe = centavosDeUnImporte(canonico) === null ? null : canonico;
  const ticket = numero !== null && numero >= 1 && numero <= MAYOR_NUMERO_DE_TICKET ? numero : null;
  if (ticket === null && importe === null) return null;
  return {
    ...(ticket === null ? {} : { ticketNumero: ticket }),
    ...(importe === null ? {} : { importe }),
  };
}

export function leerLosCobrosParaVincular(
  d: DependenciasDeCobrosDelComprobanteWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<CobrosParaLaPantalla>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeCobrosParaVincular,
    async (entrada) => {
      const buscar = busquedaEscrita(entrada.buscar ?? "");
      if (buscar === null) return ok({ filas: [], siguiente: null });
      return d.consultas().cobrosParaVincular(contexto, {
        sucursalId: entrada.sucursalId,
        tipo: entrada.tipo,
        desde: entrada.desde,
        hasta: entrada.hasta,
        buscar,
        cobroIds: entrada.cobroIds,
        despuesDe:
          entrada.despuesDe === undefined
            ? undefined
            : {
                registradoEn: new Date(entrada.despuesDe.registradoEn),
                id: entrada.despuesDe.id,
              },
      });
    },
    (pagina) => ({
      cobros: pagina.filas.map(aCobro),
      siguiente:
        pagina.siguiente === null
          ? null
          : {
              registradoEn: pagina.siguiente.registradoEn.toISOString(),
              id: pagina.siguiente.id,
            },
    }),
  );
}

export function vincularCobrosDelComprobante(
  d: DependenciasDeCobrosDelComprobanteWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeVincularCobros,
    (entrada) => d.casosDeUso().vincularCobrosAlComprobante(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaEstaba }),
  );
}

export function desvincularCobroDeUnComprobante(
  d: DependenciasDeCobrosDelComprobanteWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ yaEstaba: boolean }>>> {
  return accionDeVentaSinEmision(
    d.respuesta,
    crudo,
    entradaDeDesvincularCobro,
    (entrada) => d.casosDeUso().desvincularCobroDelComprobante(contexto, entrada),
    (salida) => ({ yaEstaba: salida.yaEstaba }),
  );
}

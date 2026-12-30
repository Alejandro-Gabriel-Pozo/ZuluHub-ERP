import { z } from "zod";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { ContextoOperativo } from "../contexto/contexto";
import { ok, type Resultado } from "../primitivas/resultado/resultado";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import { leer, type ErrorDeEntrada } from "./entradas-de-facturacion-lectura";
import { accionDeStock } from "./errores-de-stock";
import type { Web } from "./web";

/**
 * «Ventas sin descontar» (DEC-STK-030) para la pantalla: la lista (stock dice qué quedó sin descontar; ventas, de qué ticket) y las dos acciones que la vacían. La sucursal la pone el servidor. Cuando
 * «Descontar» sigue sin poder por la receta o el depósito, NO es un error: la respuesta dice el motivo para mostrarlo y no se escribió nada.
 */

export type DependenciasDeSinDescontarWeb = Readonly<{
  consultas: () => Pick<ReturnType<Web["consultasDeStock"]>, "pendientesDeDescontar">;
  tickets: () => Pick<
    ReturnType<Web["consultaDePlatosCompartidosAnulados"]>,
    "ticketsDeLosEjemplares"
  >;
  casosDeUso: () => Pick<
    ReturnType<Web["casosDeUsoDeStock"]>,
    "descontarPendiente" | "ajustarPendiente"
  >;
  respuesta: DependenciasDeRespuesta;
}>;

export type FilaSinDescontar = Readonly<{
  id: string;
  /** AAAA-MM-DD. */
  fecha: string;
  ticket: Readonly<{ id: string; numero: number }> | null;
  nombre: string | null;
  cantidad: string;
  motivo: string;
  sePuedeDescontar: boolean;
  /** AAAA-MM-DDTHH:MM:SS.sssZ del conteo posterior a la venta, o `null`. */
  conteoPosterior: string | null;
}>;

export type SinDescontarParaLaPantalla = Readonly<{
  filas: readonly FilaSinDescontar[];
  hayMas: boolean;
}>;

const sinNada = z.object({}).strict();
const vacia = (crudo: unknown): Resultado<Record<string, never>, ErrorDeEntrada> => {
  const leida = leer(sinNada, crudo);
  return leida.ok ? ok({}) : leida;
};

export function ventasSinDescontar(
  d: DependenciasDeSinDescontarWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
): Promise<Respuesta<SinDescontarParaLaPantalla>> {
  return accionDeStock<
    Record<string, never>,
    SinDescontarParaLaPantalla,
    SinDescontarParaLaPantalla
  >(
    d.respuesta,
    {},
    vacia,
    async () => {
      const r = await d.consultas().pendientesDeDescontar(contexto, { sucursalId });
      if (!r.ok) return r;
      const tickets = await d.tickets().ticketsDeLosEjemplares(contexto, {
        ejemplares: r.valor.filas
          .filter((f) => f.entidad === "ejemplar_de_ticket")
          .map((f) => f.entidadId),
      });
      if (!tickets.ok) return tickets;
      const porEjemplar = new Map(tickets.valor.map((t) => [t.ejemplarId, t] as const));
      return ok({
        hayMas: r.valor.hayMas,
        filas: r.valor.filas.map((f) => {
          const t = f.entidad === "ejemplar_de_ticket" ? porEjemplar.get(f.entidadId) : undefined;
          return {
            id: f.id,
            fecha: f.fecha,
            ticket: t === undefined ? null : { id: t.ticketId, numero: t.numero },
            nombre: f.nombre,
            cantidad: f.cantidad,
            motivo: f.motivo,
            sePuedeDescontar: f.sePuedeDescontar,
            conteoPosterior: f.conteoPosterior?.toISOString() ?? null,
          };
        }),
      });
    },
    (salida) => salida,
  );
}

const forma = z
  .object({ pendienteId: z.string().max(19), confirmar: z.literal("1").optional() })
  .strict();
type EntradaDeResolver = Readonly<{ pendienteId: string; confirmar?: "1" | undefined }>;
const entradaDeResolver = (crudo: unknown): Resultado<EntradaDeResolver, ErrorDeEntrada> => {
  const leida = leer(forma, crudo);
  return leida.ok ? ok(leida.valor) : leida;
};

/** Los rechazos de «Descontar» que la persona puede corregir: se devuelven como el motivo a mostrar. */
const MOTIVOS_AL_DESCONTAR: Readonly<Record<string, string>> = {
  DEPOSITO_NO_ENCONTRADO: "SIN_DEPOSITO_DE_VENTA",
  DIMENSION_DISTINTA: "DIMENSION_DISTINTA",
  CONVERSION_NO_EXACTA: "CONVERSION_NO_EXACTA",
  RECETA_DEMASIADO_ANIDADA: "RECETA_DEMASIADO_ANIDADA",
};

export type ResultadoDeDescontar = Readonly<{ motivo: string | null }>;

export function descontarUnaVentaPendiente(
  d: DependenciasDeSinDescontarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<ResultadoDeDescontar>> {
  return accionDeStock<EntradaDeResolver, ResultadoDeDescontar, ResultadoDeDescontar>(
    d.respuesta,
    crudo,
    entradaDeResolver,
    async (entrada) => {
      const r = await d.casosDeUso().descontarPendiente(contexto, {
        pendienteId: entrada.pendienteId,
        ...(entrada.confirmar === "1" ? { confirmaciones: ["stock.existencia_negativa"] } : {}),
      });
      if (r.ok) return ok({ motivo: null });
      const motivo = typeof r.error === "string" ? MOTIVOS_AL_DESCONTAR[r.error] : undefined;
      return motivo === undefined ? r : ok({ motivo });
    },
    (salida) => salida,
  );
}

export function ajustarUnaVentaPendiente(
  d: DependenciasDeSinDescontarWeb,
  contexto: ContextoOperativo,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ hecho: true }>>> {
  return accionDeStock<EntradaDeResolver, null, Readonly<{ hecho: true }>>(
    d.respuesta,
    crudo,
    entradaDeResolver,
    async (entrada) => {
      const r = await d
        .casosDeUso()
        .ajustarPendiente(contexto, { pendienteId: entrada.pendienteId });
      return r.ok ? ok(null) : r;
    },
    () => ({ hecho: true }),
  );
}

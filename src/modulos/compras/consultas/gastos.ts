import {
  fichaDeGastoDentro,
  listarGastosDentro,
  type EntradaDeListarGastos,
  type FichaDeGasto,
  type GastoDeLista,
} from "../casos-de-uso/lectura-de-gastos";
import type { PaginaDe } from "../casos-de-uso/lectura-separada";
import { esUuid } from "../persistencia/filas";
import { err } from "../../../primitivas/resultado/resultado";
import { type Lector, type RDeConsulta } from "./comun";

export type { EntradaDeListarGastos, FichaDeGasto, GastoDeLista };

export function armarConsultasDeGastos(leer: Lector) {
  return {
    /**
     * Los gastos de la empresa con su estado («A pagar» o «Anulado»), del más nuevo al más viejo, paginados por cursor (guard `gastos.ver`; hasta GS-3, solo con alcance sobre TODAS las sucursales). Con `conImportes`
     * exige además `costos.ver`: sin ella la lista sale sin importes.
     */
    listarGastos(
      contexto: Parameters<Lector>[0],
      entrada: EntradaDeListarGastos = {},
    ): Promise<RDeConsulta<PaginaDe<GastoDeLista>>> {
      const conImportes = entrada.conImportes === true;
      return leer(contexto, conImportes ? ["gastos.ver", "costos.ver"] : ["gastos.ver"], (tx) =>
        listarGastosDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** La ficha de un gasto (guard `gastos.ver`; con `conImportes`, además `costos.ver`); `null` si no existe, es de otra empresa o no es un gasto. */
    fichaDeGasto(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteId: string; conImportes?: boolean }>,
    ): Promise<RDeConsulta<FichaDeGasto | null>> {
      if (!esUuid(entrada.comprobanteId)) return Promise.resolve(err("IDENTIFICADOR_INVALIDO"));
      const conImportes = entrada.conImportes === true;
      return leer(contexto, conImportes ? ["gastos.ver", "costos.ver"] : ["gastos.ver"], (tx) =>
        fichaDeGastoDentro(tx, contexto, entrada),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Los rubros ACTIVOS para elegir en un gasto, por nombre (guard `gastos.registrar`: quien carga un gasto elige el rubro sin necesitar administrarlos). */
    listarRubrosParaGasto(
      contexto: Parameters<Lector>[0],
    ): Promise<RDeConsulta<readonly Readonly<{ id: string; nombre: string }>[]>> {
      return leer(contexto, ["gastos.registrar"], async (tx) =>
        (await tx.rubrosDeGasto.listar(contexto.empresaId, false)).map((r) => ({
          id: r.id,
          nombre: r.nombre,
        })),
      );
    },
  };
}

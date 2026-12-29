import type { ContextoOperativo } from "../../../contexto/contexto";
import { productosParaExplotar } from "../casos-de-uso/lectura-de-venta";
import { insumoSinCobertura } from "../casos-de-uso/cobertura-de-venta";
import type { InsumoSinCoberturaLeido } from "../persistencia/lecturas-de-cobertura-de-consumo";
import { esUuid } from "../persistencia/filas";
import { type Lector, type RDeConsulta } from "./comun";
import { DECLARACIONES_DE_CONSULTAS } from "./declaraciones";

/**
 * LOS AVISOS DE «SIN ARTÍCULO NI RECETA» (DEC-STK-026), declarados UNA vez. Dos lecturas, las dos solo avisan: no cambian qué descuenta una venta ni frenan nada.
 *  - `coberturaDeInsumos`: al CARGAR el consumo de una opción, cuáles de esos insumos no tienen hoy artículo activo ni receta vigente (la CENTRAL: supuesto, no mira las propias por sucursal).
 *  - `coberturaDeUnaVenta`: al VENDER, los insumos de esa venta (por el ejemplar del ticket) que no descontaron nada, tal como los registró el cierre.
 * Quién las ve lo decide `declaraciones.ts` (una sola línea cada una; `stock.ver_cobertura_de_consumo`: gerente y administrador, DEC-STK-027).
 */
export type EntradaDeCoberturaDeInsumos = Readonly<{ productoIds: readonly string[] }>;
export type EntradaDeCoberturaDeUnaVenta = Readonly<{ ejemplarId: string }>;
export type InsumoSinCobertura = InsumoSinCoberturaLeido &
  /** Presente en lo que no se pudo descontar por depósito o receta (no en el insumo «sin artículo ni receta»). */
  Readonly<{ motivo?: string }>;

/** Los insumos de una carga son pocos (las líneas de las opciones de un grupo): se acota para que un pedido enorme no lea de más. */
const MAXIMO_DE_INSUMOS = 200;

export function armarConsultasDeCoberturaDeConsumo(leer: Lector) {
  return {
    coberturaDeInsumos: (
      contexto: ContextoOperativo,
      entrada: EntradaDeCoberturaDeInsumos,
    ): Promise<RDeConsulta<readonly string[]>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.coberturaDeInsumos.accion,
        async (tx): Promise<readonly string[]> => {
          const ids = [
            ...new Set(
              Array.isArray(entrada.productoIds)
                ? entrada.productoIds.filter(
                    (id): id is string => typeof id === "string" && esUuid(id),
                  )
                : [],
            ),
          ].slice(0, MAXIMO_DE_INSUMOS);
          if (ids.length === 0) return [];
          const leidos = await productosParaExplotar(tx, contexto, ids, null);
          // Un id que no es un producto de la empresa no figura: no se avisa de lo que no existe.
          return ids.filter((id) => {
            const insumo = leidos.get(id);
            return insumo !== undefined && insumoSinCobertura(insumo);
          });
        },
      ),
    coberturaDeUnaVenta: (
      contexto: ContextoOperativo,
      entrada: EntradaDeCoberturaDeUnaVenta,
    ): Promise<RDeConsulta<readonly InsumoSinCobertura[]>> =>
      leer(
        contexto,
        DECLARACIONES_DE_CONSULTAS.coberturaDeUnaVenta.accion,
        async (tx, alcance): Promise<readonly InsumoSinCobertura[]> => {
          const sinReceta = await tx.coberturaDeConsumoDeStock.deUnEjemplar(contexto.empresaId, {
            alcance,
            ejemplarId: entrada.ejemplarId,
          });
          const noDescontados = await tx.coberturaDeConsumoDeStock.noDescontados(
            contexto.empresaId,
            { alcance, entidad: "ejemplar_de_ticket", entidadId: entrada.ejemplarId },
          );
          return [
            ...sinReceta,
            ...noDescontados.map((r) => ({
              insumoId: r.productoId,
              nombre: r.nombre,
              motivo: r.motivo,
            })),
          ];
        },
      ),
  };
}
